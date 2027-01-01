import type { DialectSqlMap, FieldMeta, Role, SqlDialect } from '@/types/askdata';

export interface ValidationResult {
  ok: boolean;
  code?: string;
  reason?: string;
}

/** 一行聚合结果（列名 → 值），用于在对话结果中直接回显真实执行数据 */
export interface ResultTable {
  columns: string[];
  rows: Array<Array<string | number | null>>;
}

export interface RlsOptions {
  role?: Role;
  rlsField?: string;
  rlsOp?: string;
  rlsValue?: string;
  requireRoleVars?: boolean;
  dialect?: SqlDialect;
}

export interface RlsResult {
  ok: boolean;
  code?: string;
  reason?: string;
  sql: string;
}

export interface TranspileOptions {
  role?: Role;
  rlsField?: string;
  rlsOp?: string;
  rlsValue?: string;
  requireRoleVars?: boolean;
}

export interface TranspileSuccess {
  ok: true;
  dialects: DialectSqlMap;
  astChecks: {
    readOnly: boolean;
    tableAllowlist: boolean;
    hasSafeDivision: boolean;
    rlsInjected: boolean;
    parenthesizedWhere: boolean;
  };
}

export interface TranspileFailure {
  ok: false;
  code: string;
  error: string;
}

export type TranspileResult = TranspileSuccess | TranspileFailure;

const WRITE_OR_DDL_RE =
  /\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|MERGE|EXEC|EXECUTE|CREATE|GRANT|REVOKE|CALL)\b/i;

const SYSTEM_TABLE_RE = /\b(sys\.|information_schema\.|pg_catalog\.|xp_cmdshell)\b/i;

const DENIED_COLS_BY_ROLE: Record<Role, string[]> = {
  analyst: [],
  management: ['impl_cost', 'net_rev'],
  execution: ['impl_cost', 'net_rev', 'annual_contract_value'],
};

const SENSITIVE_DTO_KEYS = new Set([
  'sql',
  'sqls',
  'generatedSql',
  'executedSql',
  'sourceTable',
  'tableName',
  'astPlan',
  'debugMeta',
  'columnLineage',
]);

/**
 * 已知的表引用（schema）校验器。传入时，SQL 中 FROM/JOIN 引用的每张非 CTE 表必须存在于其中，
 * 表名必须写完整（schema.table 或 db.schema.table），与 AskTable「拦截不存在的表」一致。
 */
export type KnownTableMatcher = (table: string) => boolean;

const SELECT_STAR_RE = /\bSELECT\s+(?:DISTINCT\s+)?(?:\w+\.)?\*/i;

/** 拒绝 `SELECT *` / `SELECT t.*`（AskTable 文档要求只读且禁止 SELECT *） */
export function validateNoSelectStar(sql: string): ValidationResult {
  const cleaned = stripSqlComments(sql || '');
  // 仅检查最外层 SELECT（括号内子查询中的 * 已由读取列宽表约束）
  if (SELECT_STAR_RE.test(cleaned)) {
    return {
      ok: false,
      code: 'SELECT_STAR_BLOCKED',
      reason: '安全网关拦截：禁止 SELECT *，请显式列出需要查询的字段',
    };
  }
  return { ok: true };
}

export function stripSqlComments(sql: string): string {
  return sql
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .trim();
}

export function validateReadOnlySql(sql: string): ValidationResult {
  const cleaned = stripSqlComments(sql || '');
  if (!cleaned) {
    return { ok: false, code: 'EMPTY_SQL', reason: 'SQL 语句不能为空' };
  }

  // Reject multiple statements (a semicolon followed by any non-whitespace token)
  const withoutTrailingSemi = cleaned.replace(/;\s*$/, '');
  if (withoutTrailingSemi.includes(';')) {
    return {
      ok: false,
      code: 'MULTI_STATEMENT_BLOCKED',
      reason: '安全网关拦截：禁止执行多语句 SQL',
    };
  }

  if (!/^(SELECT|WITH)\b/i.test(withoutTrailingSemi)) {
    return {
      ok: false,
      code: 'NON_SELECT_BLOCKED',
      reason: '安全网关拦截：仅允许执行单条 SELECT 或 WITH ... SELECT 只读查询',
    };
  }

  if (WRITE_OR_DDL_RE.test(withoutTrailingSemi)) {
    return {
      ok: false,
      code: 'DDL_DML_BLOCKED',
      reason: '安全网关拦截：检测到写操作或 DDL/管理命令，已阻断执行',
    };
  }

  if (SYSTEM_TABLE_RE.test(withoutTrailingSemi)) {
    return {
      ok: false,
      code: 'SYSTEM_TABLE_BLOCKED',
      reason: '安全网关拦截：禁止探测系统元数据表（sys / information_schema / pg_catalog）',
    };
  }

  return { ok: true };
}

function extractCteNames(cleanedSql: string): Set<string> {
  const cteNames = new Set<string>();
  const re = /\b(?:WITH|,)\s*([`[\w]+)\s+AS\s*\(/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(cleanedSql)) !== null) {
    const raw = m[1].replace(/[`[\]]/g, '').toLowerCase();
    if (raw) cteNames.add(raw);
  }
  return cteNames;
}

interface TableRef {
  parts: string[];
  raw: string;
}

/**
 * 提取 SQL 中所有 FROM / JOIN 之后引用的表名（含任意层级子查询），跳过 CTE 名称。
 * 修复旧实现对 `FROM (subquery)` 直接 continue 造成的白名单绕过。
 */
function extractTableRefs(cleanedSql: string, cteNames: Set<string>): TableRef[] {
  const refs: TableRef[] = [];
  const tableRefRe = /\b(?:FROM|JOIN)\s+([`[\]\w.]+)/gi;
  let m: RegExpExecArray | null;
  while ((m = tableRefRe.exec(cleanedSql)) !== null) {
    const token = m[1];
    const parts = token
      .split('.')
      .map((p) => p.replace(/[`[\]]/g, '').toLowerCase())
      .filter(Boolean);
    const name = parts[parts.length - 1];
    if (!name || cteNames.has(name)) continue;
    refs.push({ parts, raw: token });
  }
  return refs;
}

export function validateTableAndColumnPolicy(
  sql: string,
  role: Role = 'analyst',
  opts: { knownTable?: KnownTableMatcher; requireSchemaQualified?: boolean } = {}
): ValidationResult {
  const cleaned = stripSqlComments(sql || '');
  const cteNames = extractCteNames(cleaned);
  const refs = extractTableRefs(cleaned, cteNames);

  // 1. 所有角色：引用的表必须真实存在（当调用方提供 schema 时）
  if (opts.knownTable) {
    for (const ref of refs) {
      if (opts.requireSchemaQualified && ref.parts.length < 2) {
        return {
          ok: false,
          code: 'TABLE_NOT_QUALIFIED',
          reason: `安全网关拦截：表「${ref.raw}」必须以 schema.table 完整书写，不依赖数据库默认路径`,
        };
      }
      if (!opts.knownTable(ref.parts.join('.'))) {
        return {
          ok: false,
          code: 'TABLE_NOT_FOUND',
          reason: `安全网关拦截：表「${ref.raw}」不在当前数据源的元数据中，已拒绝执行`,
        };
      }
    }
  }

  if (role === 'analyst') return { ok: true };

  // 2. 非分析师：校验 FROM / JOIN 表名是否在 DWS 宽表白名单内（含子查询内的表）
  for (const ref of refs) {
    const tableName = ref.parts[ref.parts.length - 1];
    if (!tableName.startsWith('dws_crm_')) {
      return {
        ok: false,
        code: 'TABLE_NOT_ALLOWED',
        reason: `表白名单拦截：当前角色不允许访问非 DWS 宽表「${tableName}」`,
      };
    }
  }

  // 3. 非分析师：校验敏感列
  const deniedCols = DENIED_COLS_BY_ROLE[role] || [];
  for (const col of deniedCols) {
    const colRe = new RegExp(`(?<![\\w])${col}(?![\\w])`, 'i');
    if (colRe.test(cleaned)) {
      return {
        ok: false,
        code: 'COLUMN_DENIED',
        reason: `列级拦截：当前角色无权访问敏感字段「${col}」`,
      };
    }
  }

  return { ok: true };
}

function quoteIdentifier(name: string, dialect: SqlDialect): string {
  const clean = name.trim().replace(/^[`[]|[`\]]$/g, '');
  return dialect === 'tsql' ? `[${clean}]` : `\`${clean}\``;
}

function escapeSqlLiteral(val: string): string {
  return val.replace(/'/g, "''");
}

export function injectRowLevelSecurity(sql: string, opts: RlsOptions = {}): RlsResult {
  const dialect: SqlDialect = opts.dialect || 'tsql';
  const role: Role = opts.role || 'analyst';

  if (opts.requireRoleVars && (role === 'management' || role === 'execution') && !opts.rlsValue?.trim()) {
    return {
      ok: false,
      code: 'MEMBER_ROLE_VARIABLES_MISSING',
      reason: '受限角色缺失必要角色变量，已阻断查询',
      sql,
    };
  }

  const rlsField = opts.rlsField?.trim();
  const rlsOp = (opts.rlsOp || '=').trim().toUpperCase();
  const rlsValue = opts.rlsValue?.trim();
  if (!rlsField || !rlsValue) {
    return { ok: true, sql };
  }

  const quotedField = quoteIdentifier(rlsField, dialect);
  const formattedVal =
    rlsOp === 'IN'
      ? `(${rlsValue
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .map((s) => `'${escapeSqlLiteral(s)}'`)
          .join(', ')})`
      : `'${escapeSqlLiteral(rlsValue)}'`;

  const rlsCond = `${quotedField} ${rlsOp} ${formattedVal}`;
  const trimmed = sql.trim().replace(/;+\s*$/, '');

  // Check for existing top-level WHERE clause
  const whereMatch = trimmed.match(/\bWHERE\b([\s\S]*?)(\bGROUP\s+BY\b|\bHAVING\b|\bORDER\s+BY\b|\bLIMIT\s+\d+\b|$)/i);
  if (whereMatch && whereMatch.index !== undefined) {
    const existingCond = whereMatch[1].trim();
    const tailKeyword = whereMatch[2] || '';
    const before = trimmed.slice(0, whereMatch.index);
    const afterStart = whereMatch.index + whereMatch[0].length - tailKeyword.length;
    const after = trimmed.slice(afterStart);
    const wrapped = `WHERE (${existingCond}) AND ${rlsCond}`;
    return {
      ok: true,
      sql: `${before}${wrapped}${tailKeyword ? (after.startsWith('\n') ? '' : ' ') : ''}${after};`,
    };
  }

  // Otherwise insert WHERE before GROUP BY / HAVING / ORDER BY / LIMIT
  const clauseMatch = trimmed.match(/\b(GROUP\s+BY|HAVING|ORDER\s+BY|LIMIT\s+\d+)\b/i);
  if (clauseMatch && clauseMatch.index !== undefined) {
    const before = trimmed.slice(0, clauseMatch.index).trimEnd();
    const after = trimmed.slice(clauseMatch.index);
    return { ok: true, sql: `${before}\nWHERE ${rlsCond}\n${after};` };
  }

  return { ok: true, sql: `${trimmed}\nWHERE ${rlsCond};` };
}

function ensureTsqlFloatDivision(sql: string): string {
  // Rewrite COUNT(...)/NULLIF( or SUM(...)/NULLIF( when NOT already wrapped in CAST(
  return sql.replace(
    /(?<!CAST\()(\b(?:COUNT|SUM)\s*\((?:[^()]|\([^()]*\))*\))\s*\/\s*(NULLIF\s*\()/gi,
    'CAST($1 AS FLOAT) / $2'
  );
}

function convertToTsql(sql: string): string {
  let out = sql.replace(/`([^`]+)`/g, '[$1]');
  const limitMatch = out.match(/\bLIMIT\s+(\d+)\b/i);
  out = out.replace(/\s+\bLIMIT\s+\d+\b/gi, '');
  out = out.replace(/\[crm_prod\]\.\[crm_dw\]\./gi, '[crm_dw].[dbo].');
  out = out.replace(/\[crm_dw\]\.(?!\[dbo\]\.)/gi, '[crm_dw].[dbo].');
  out = out.replace(
    /(\b(?:FROM|JOIN)\s+)(?!\[?crm_dw\]?\.)\[?(dws_crm_\w+)\]?/gi,
    '$1[crm_dw].[dbo].[$2]'
  );
  out = out.replace(/DATE_FORMAT\(([^,]+),\s*'%Y-%m'\)/gi, "FORMAT($1, 'yyyy-MM')");
  out = out.replace(/DATE_FORMAT\(([^,]+),\s*'yyyy-MM'\)/gi, "FORMAT($1, 'yyyy-MM')");
  out = out.replace(/TIMESTAMPDIFF\(DAY,\s*([^,]+),\s*NOW\(\)\)/gi, 'DATEDIFF(day, $1, GETDATE())');
  out = out.replace(/DATEDIFF\(DAY,\s*([^,]+),\s*CURRENT_DATE\(\)\)/gi, 'DATEDIFF(day, $1, GETDATE())');
  out = ensureTsqlFloatDivision(out);
  const limitNum = limitMatch ? limitMatch[1] : '1000';
  if (!/\bSELECT\s+TOP\s+\d+\b/i.test(out)) {
    out = out.replace(/(\bSELECT\s+)(?!TOP\b)/i, `$1TOP ${limitNum} `);
  }
  return out.trim().replace(/;?\s*$/, ';');
}

function convertToMysql(sql: string): string {
  const topMatch = sql.match(/\bSELECT\s+TOP\s+(\d+)\b/i);
  const limitMatch = sql.match(/\bLIMIT\s+(\d+)\b/i);
  let out = sql.replace(/\[([^\]]+)\]/g, '`$1`');
  out = out.replace(/\bSELECT\s+TOP\s+\d+\s+/gi, 'SELECT ');
  out = out.replace(/`crm_prod`\.`crm_dw`\./gi, '`crm_dw`.');
  out = out.replace(/`crm_dw`\.`dbo`\./gi, '`crm_dw`.');
  out = out.replace(/CAST\((.+?)\s+AS\s+FLOAT\)\s*\/\s*NULLIF\(/gi, '($1) / NULLIF(');
  out = out.replace(/FORMAT\(([^,]+),\s*'yyyy-MM'\)/gi, "DATE_FORMAT($1, '%Y-%m')");
  out = out.replace(/DATE_FORMAT\(([^,]+),\s*'yyyy-MM'\)/gi, "DATE_FORMAT($1, '%Y-%m')");
  out = out.replace(/DATEDIFF\(day,\s*([^,]+),\s*GETDATE\(\)\)/gi, 'TIMESTAMPDIFF(DAY, $1, NOW())');
  out = out.replace(/DATEDIFF\(DAY,\s*([^,]+),\s*CURRENT_DATE\(\)\)/gi, 'TIMESTAMPDIFF(DAY, $1, NOW())');
  const limitNum = topMatch ? topMatch[1] : limitMatch ? limitMatch[1] : '1000';
  if (!/\bLIMIT\s+\d+\b/i.test(out)) {
    out = out.replace(/;?\s*$/, ` LIMIT ${limitNum};`);
  } else {
    out = out.replace(/;?\s*$/, ';');
  }
  return out.trim();
}

function convertToDatabricks(sql: string): string {
  let out = convertToMysql(sql);
  out = out.replace(/`crm_dw`\./gi, '`crm_prod`.`crm_dw`.');
  out = out.replace(/DATE_FORMAT\(([^,]+),\s*'%Y-%m'\)/gi, "DATE_FORMAT($1, 'yyyy-MM')");
  out = out.replace(/TIMESTAMPDIFF\(DAY,\s*([^,]+),\s*NOW\(\)\)/gi, 'DATEDIFF(DAY, $1, CURRENT_DATE())');
  return out.trim();
}

export function transpileSqlDialects(
  rawSql: string,
  sourceDialect: SqlDialect = 'tsql',
  opts: TranspileOptions = {}
): TranspileResult {
  const role: Role = opts.role || 'analyst';
  const readOnlyCheck = validateReadOnlySql(rawSql);
  if (!readOnlyCheck.ok) {
    return { ok: false, code: readOnlyCheck.code || 'INVALID_SQL', error: readOnlyCheck.reason || 'SQL 校验未通过' };
  }

  const policyCheck = validateTableAndColumnPolicy(rawSql, role);
  if (!policyCheck.ok) {
    return { ok: false, code: policyCheck.code || 'POLICY_DENIED', error: policyCheck.reason || '策略拦截' };
  }

  const baseTsql = sourceDialect === 'tsql' ? convertToTsql(rawSql) : convertToTsql(rawSql);
  const baseMysql = convertToMysql(sourceDialect === 'mysql' ? rawSql : baseTsql);
  const baseDbx = convertToDatabricks(sourceDialect === 'databricks' ? rawSql : baseTsql);

  const tsqlRls = injectRowLevelSecurity(baseTsql, { ...opts, dialect: 'tsql' });
  if (!tsqlRls.ok) {
    return { ok: false, code: tsqlRls.code || 'RLS_FAILED', error: tsqlRls.reason || 'RLS 注入失败' };
  }
  const mysqlRls = injectRowLevelSecurity(baseMysql, { ...opts, dialect: 'mysql' });
  const dbxRls = injectRowLevelSecurity(baseDbx, { ...opts, dialect: 'databricks' });

  const tsql = tsqlRls.sql;
  const mysql = mysqlRls.sql;
  const databricks = dbxRls.sql;

  const hasDivision = /\//.test(stripSqlComments(tsql));
  const hasSafeDivision = !hasDivision || (/NULLIF/i.test(tsql) && /CAST\(|10000\.0/i.test(tsql));

  return {
    ok: true,
    dialects: { tsql, mysql, databricks },
    astChecks: {
      readOnly: true,
      tableAllowlist: true,
      hasSafeDivision,
      rlsInjected: Boolean(opts.rlsField?.trim() && opts.rlsValue?.trim()),
      parenthesizedWhere: /WHERE\s*\(/i.test(tsql),
    },
  };
}

export function maskPhone(val: string): string {
  return val.replace(/(1[3-9]\d)\d{4}(\d{4})/g, '$1****$2');
}

export function maskEmail(val: string): string {
  return val.replace(/([^\s@]+)@([^\s@]+)/g, (_full, local: string, domain: string) => {
    if (local.length <= 2) {
      return `${local[0]}***@${domain}`;
    }
    return `${local[0]}***${local[local.length - 1]}@${domain}`;
  });
}

export function maskBankCard(val: string): string {
  return val.replace(/(\d{4})\d{8,12}(\d{4})/g, '$1********$2');
}

export function maskName(val: string): string {
  const s = val.trim();
  if (s.length <= 1) return s;
  if (s.length === 2) return `${s[0]}*`;
  return `${s[0]}${'*'.repeat(Math.max(1, s.length - 2))}${s[s.length - 1]}`;
}

export function maskRowPii(
  row: Record<string, string>,
  colRules: Record<string, FieldMeta['mask']> = {}
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, val] of Object.entries(row)) {
    const raw = val ?? '';
    const explicit = colRules[key];
    if (explicit === '手机号' || (!explicit && /phone|mobile|手机|电话/i.test(key))) {
      out[key] = maskPhone(raw);
    } else if (explicit === '邮箱' || (!explicit && /email|邮箱/i.test(key))) {
      out[key] = maskEmail(raw);
    } else if (explicit === '人名' || (!explicit && /contact_name|联系人|姓名/i.test(key))) {
      out[key] = maskName(raw);
    } else if (explicit === '身份证号' || (!explicit && /id_card|identity|身份证/i.test(key))) {
      out[key] = raw.replace(/(\d{3})\d{11}(\d{4}|\d{3}[Xx])/g, '$1***********$2');
    } else if (explicit === '银行卡号' || (!explicit && /bank_card|card_no|银行卡/i.test(key))) {
      out[key] = maskBankCard(raw);
    } else {
      out[key] = raw;
    }
  }
  return out;
}

function stripRecursive(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripRecursive(item));
  }
  if (value && typeof value === 'object') {
    const cleaned: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_DTO_KEYS.has(k)) continue;
      cleaned[k] = stripRecursive(v);
    }
    return cleaned;
  }
  return value;
}

export function stripSensitiveDtoForRole<T extends Record<string, unknown>>(payload: T, role: Role): T {
  if (role === 'analyst') {
    return { ...payload };
  }
  return stripRecursive(payload) as T;
}
