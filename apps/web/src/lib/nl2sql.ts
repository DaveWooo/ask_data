import type { Role, SqlDialect } from '@/types/askdata';
import {
  validateNoSelectStar,
  validateReadOnlySql,
  validateTableAndColumnPolicy,
  stripSqlComments,
  type KnownTableMatcher,
} from '@/lib/securityGateway';
import { chatCompletion, isLlmConfigured, type LlmConfig } from '@/lib/llmClient';
import { recallTrainingSamples, resolveValueIndexHints } from '@/lib/semanticStore';

export interface SemanticColumnInfo {
  name: string;
  type?: string;
  remark?: string;
  semType?: string;
  hidden?: boolean;
  mask?: string;
}

export interface SemanticTableInfo {
  /** 完整表名，如 crm_dw.dbo.dws_crm_opp_funnel_wide 或 crm_dw.dws_crm_lead_conversion_wide */
  fullName: string;
  name: string;
  remark?: string;
  columns: SemanticColumnInfo[];
}

export interface Nl2SqlRequest {
  question: string;
  dialect: SqlDialect;
  role: Role;
  tables: SemanticTableInfo[];
  rls?: { field: string; op: string; value: string };
  /** 最近一次失败的错误原文，用于让模型修正 SQL 后重试 */
  lastError?: string;
  lastSql?: string;
  /** 所属数据源标识，用于召回训练集与字段值索引 */
  dataset?: string;
  /** 可选：单对话多轮上下文（最近 6 轮、单条 ≤240 字，避免提示词膨胀） */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface Nl2SqlSuccess {
  ok: true;
  sql: string;
  source: 'llm' | 'template';
  generatedSql: string;
  attempts: number;
}

export interface Nl2SqlFailure {
  ok: false;
  code: string;
  error: string;
}

export type Nl2SqlResult = Nl2SqlSuccess | Nl2SqlFailure;

const ROLE_LABEL: Record<Role, string> = {
  analyst: '数据分析师（可查看全部字段与 SQL）',
  management: '管理层（仅可见已开放指标，严禁泄露 SQL）',
  execution: '执行层（仅本人/团队数据，严禁泄露 SQL）',
};

function quoteIdent(name: string, dialect: SqlDialect): string {
  const clean = name.replace(/^[`[\]]|[`[\]]$/g, '');
  return dialect === 'tsql' ? `[${clean}]` : `\`${clean}\``;
}

export function buildPrompt(req: Nl2SqlRequest): string {
  // exported for 单元测试与排查提示词构建
  const lines: string[] = [];
  lines.push('你是 CRM 数据分析师，只能编写单条只读 SELECT / WITH 查询 SQL，不得包含任何写操作、DDL、分号多语句或 SELECT *。');
  lines.push(`目标数据库方言：${req.dialect === 'tsql' ? 'SQL Server / T-SQL（使用 [表名] 引号）' : req.dialect === 'mysql' ? 'MySQL 8.0（使用 `表名` 引号）' : 'Databricks SQL（使用 `库`.`schema`.`表` 三级命名空间）'}`);
  lines.push(`当前角色：${ROLE_LABEL[req.role]}`);
  if (req.rls) {
    lines.push(`行级过滤：系统会自动注入 ${req.rls.field} ${req.rls.op} ${req.rls.value}，无需在 SQL 中重复书写。`);
  }
  lines.push('');
  lines.push('## 可用的表与字段（含业务备注）');
  for (const t of req.tables) {
    lines.push(`- 表 ${t.fullName}：${t.remark || '（暂无表备注）'}`);
    for (const c of t.columns) {
      if (c.hidden) continue;
      lines.push(`    ${c.name}${c.type ? ` (${c.type})` : ''}：${c.remark || '（暂无备注）'}`);
    }
  }
  // 训练集（问题 + 正确 SQL 的 few-shot 参考）
  const samples = recallTrainingSamples(req.question, req.dataset, 3);
  if (samples.length > 0) {
    lines.push('');
    lines.push('## 历史相似问题的正确 SQL（训练集参考，注意只在结构相似时复用写法）');
    for (const s of samples) {
      lines.push(`问题：${s.question}`);
      lines.push('SQL：');
      lines.push(s.sql);
    }
  }

  // AI 值索引：把问题中的简称/口语映射到库中实际存储值
  const hints = resolveValueIndexHints(req.question, req.dataset);
  if (hints.length > 0) {
    lines.push('');
    lines.push('## 字段值索引命中（问题里的说法对应数据库实际值）');
    for (const h of hints) {
      lines.push(`- ${h.table}.${h.column}：问题命中「${h.matched.join(' / ')}」，实际存储值示例：${h.stored.join(' / ')}`);
    }
  }

  lines.push('');
  lines.push('## 生成要求');
  lines.push('1. 只输出一条 SQL 语句，用 ```sql 代码块包裹，不要输出解释。');
  lines.push('2. 表名必须写完整（如 schema.table 或 db.schema.table），禁止使用 SELECT *。');
  lines.push('3. 优先使用表中已存在的字段和备注中的口径；时间过滤请用具体日期或 BETWEEN。');
  lines.push('4. 聚合查询必须带 GROUP BY / ORDER BY，结果行数默认不超过 1000 行。');
  if (req.lastError && req.lastSql) {
    lines.push('');
    lines.push('## 上一次执行失败，请修正 SQL');
    lines.push(`上一次 SQL：${req.lastSql}`);
    lines.push(`数据库返回错误：${req.lastError}`);
    lines.push('请根据错误信息修正 SQL 后重新输出。');
  }
  if (Array.isArray(req.history) && req.history.length > 0) {
    const recent = req.history
      .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
      .slice(-6)
      .map((m) => {
        const tag = m.role === 'assistant' ? '助手' : '用户';
        return `- ${tag}：${m.content.trim().slice(0, 240)}`;
      });
    if (recent.length > 0) {
      lines.push('');
      lines.push('## 当前对话上下文（仅用于消解指代与延续维度，不得覆盖权限范围）');
      lines.push(...recent);
    }
  }
  lines.push('');
  lines.push(`用户问题：${req.question}`);
  return lines.join('\n');
}

/** 从模型输出中提取 SQL 代码块或纯文本 SQL */
export function extractSqlFromLlmContent(content: string): string {
  const text = (content || '').trim();
  if (!text) return '';
  const block = text.match(/```(?:sql|tsql|mysql|databricks)?\s*([\s\S]*?)```/i);
  if (block && block[1].trim()) return block[1].trim();
  const line = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => /^(SELECT|WITH)\b/i.test(l));
  if (line) return line;
  return text;
}

function hasChinese(str: string): boolean {
  return /[\u4e00-\u9fa5]/.test(str);
}

/**
 * 确定性本地生成器：当未配置 LLM 或 LLM 不可用时，仍然能基于语义表结构生成可执行的只读 SQL。
 * 覆盖：按时间维度聚合求和/计数、按维度分组 TOP、简单过滤。
 */
export function buildDeterministicSql(req: Nl2SqlRequest): string | null {
  const table = req.tables.find((t) => t.columns.length > 0);
  if (!table) return null;
  const q = req.question;
  const dialect = req.dialect;
  const visibleCols = table.columns.filter((c) => !c.hidden);
  const tbl = quoteTable(table.fullName, dialect);

  const findCol = (patterns: RegExp[]): SemanticColumnInfo | undefined =>
    visibleCols.find((c) => patterns.some((p) => p.test(c.name) || (c.remark ? p.test(c.remark) : false)));

  const timeCol = findCol([/date|time|dt$|month|created|close/i, /时间|日期|月份/]);
  const dateMatch = q.match(/(20\d{2})\s*[-年\/.]?\s*(\d{1,2})/);
  const whereParts: string[] = [];
  if (dateMatch && timeCol) {
    const y = dateMatch[1];
    const m = String(Number(dateMatch[2])).padStart(2, '0');
    const col = quoteIdent(timeCol.name, dialect);
    if (dialect === 'tsql') {
      whereParts.push(`FORMAT(${col}, 'yyyy-MM') = '${y}-${m}'`);
    } else if (dialect === 'mysql') {
      whereParts.push(`DATE_FORMAT(${col}, '%Y-%m') = '${y}-${m}'`);
    } else {
      whereParts.push(`DATE_FORMAT(${col}, 'yyyy-MM') = '${y}-${m}'`);
    }
  }

  // 关键词 → 布尔标记字段（如“有效” → is_valid_lead = 1）
  if (/有效/.test(q)) {
    const flag = visibleCols.find((c) => /valid/i.test(c.name) || (c.remark || '').includes('有效'));
    if (flag) whereParts.push(`${quoteIdent(flag.name, dialect)} = 1`);
  }
  if (/(已赢单|赢单)/.test(q)) {
    const stageCol = visibleCols.find((c) => /stage/i.test(c.name));
    if (stageCol) whereParts.push(`${quoteIdent(stageCol.name, dialect)} = '5'`);
  }
  if (/(只看|仅看)?进行中/.test(q)) {
    const stageCol = visibleCols.find((c) => /stage/i.test(c.name));
    if (stageCol) whereParts.push(`${quoteIdent(stageCol.name, dialect)} IN ('1','2','3','4')`);
  }

  const dimension = findCol([/region|province|city|channel|team|dept|owner|product|source|industry/i, /大区|区域|渠道|团队|部门|产品|行业/]);
  const numeric = findCol([/amount|value|cost|price|acv|revenue|fee|rate|cnt|count|num/i, /金额|成本|价格|收入|金额/]);
  const isCount = /多少|数量|几个|计数|个数|条数|count/i.test(q) || !numeric;

  const selectList: string[] = [];
  const groupBy: string[] = [];
  if (dimension) {
    selectList.push(quoteIdent(dimension.name, dialect));
    groupBy.push(quoteIdent(dimension.name, dialect));
  }
  if (isCount) {
    selectList.push(`COUNT(*) AS ${quoteIdent('record_cnt', dialect)}`);
  } else {
    selectList.push(`SUM(${quoteIdent(numeric!.name, dialect)}) AS ${quoteIdent('metric_total', dialect)}`);
    selectList.push(`COUNT(*) AS ${quoteIdent('record_cnt', dialect)}`);
  }

  let sql = `SELECT ${selectList.join(', ')} FROM ${tbl}`;
  if (whereParts.length) sql += ` WHERE ${whereParts.join(' AND ')}`;
  if (groupBy.length) sql += ` GROUP BY ${groupBy.join(', ')}`;
  if (groupBy.length && (isCount || !hasChinese(q))) sql += ' ORDER BY 2 DESC';
  sql += dialect === 'tsql' ? ';' : createLimitClause(dialect, 1000);
  return sql;
}

function createLimitClause(dialect: SqlDialect, n: number): string {
  return dialect === 'tsql' ? '' : ` LIMIT ${n};`;
}

export function quoteTable(fullName: string, dialect: SqlDialect): string {
  const parts = fullName
    .split('.')
    .map((p) => p.replace(/^[`[]|[`\]]$/g, '').trim())
    .filter(Boolean);
  return parts.map((p) => quoteIdent(p, dialect)).join('.');
}

export function knownTableMatcher(
  tables: Array<{ fullName: string; name: string }>
): KnownTableMatcher {
  const set = new Set<string>();
  for (const t of tables) {
    const parts = t.fullName.split('.').map((p) => p.toLowerCase());
    set.add(parts.join('.'));
    const name = t.name.toLowerCase();
    set.add(name);
    if (parts.length >= 2) set.add(parts.slice(-2).join('.'));
    if (parts.length >= 3) set.add(parts.slice(-3).join('.'));
  }
  return (table: string) => {
    const norm = table
      .split('.')
      .map((p) => p.replace(/[`[\]]/g, '').toLowerCase())
      .filter(Boolean)
      .join('.');
    return set.has(norm);
  };
}

/**
 * 将 SQL 生成（NL2SQL）与安全校验串起来：生成 → 只读校验 → SELECT * 拦截 → 表白名单/已知表校验。
 */
export async function generateSqlFromQuestion(
  req: Nl2SqlRequest,
  opts: { llmConfig?: LlmConfig; deadlineMs?: number } = {}
): Promise<Nl2SqlResult> {
  const validationTables = req.tables;
  const matcher = knownTableMatcher(validationTables);

  const validate = (sql: string): Nl2SqlFailure | null => {
    const readOnly = validateReadOnlySql(sql);
    if (!readOnly.ok) return { ok: false, code: readOnly.code || 'INVALID_SQL', error: readOnly.reason || 'SQL 校验失败' };
    const noStar = validateNoSelectStar(sql);
    if (!noStar.ok) return { ok: false, code: noStar.code || 'SELECT_STAR_BLOCKED', error: noStar.reason || '禁止 SELECT *' };
    const policy = validateTableAndColumnPolicy(sql, req.role, { knownTable: matcher });
    if (!policy.ok) return { ok: false, code: policy.code || 'POLICY_DENIED', error: policy.reason || '策略拦截' };
    return null;
  };

  let genSource: 'llm' | 'template' = 'template';
  let generated = '';
  let attempts = 0;

  if (isLlmConfigured() || opts.llmConfig) {
    attempts = 1;
    const res = await chatCompletion(
      [
        { role: 'system', content: '你是严谨的 SQL 生成器，只输出一条只读 SQL。' },
        { role: 'user', content: buildPrompt(req) },
      ],
      { maxTokens: 900, temperature: 0.1, deadlineMs: opts.deadlineMs },
      opts.llmConfig
    );
    if (res.ok && res.content) {
      const candidate = extractSqlFromLlmContent(res.content);
      const err = validate(candidate);
      if (!err) {
        generated = candidate;
        genSource = 'llm';
      } else if (req.role !== 'analyst') {
        // 模型生成了不合规 SQL：返回明确错误，由调用方决定是否让用户重试
        return err;
      }
    }
  }

  if (!generated) {
    const tpl = buildDeterministicSql(req);
    if (!tpl) {
      return { ok: false, code: 'NO_SEMANTIC_TABLES', error: '当前数据源没有可用的表与字段语义，无法生成 SQL' };
    }
    const err = validate(tpl);
    if (err) return err;
    generated = tpl;
  }

  // 对于非 T-SQL 方言，若模型/模板缺少 LIMIT 补一个安全上限
  if (req.dialect !== 'tsql' && !/\bLIMIT\s+\d+\b/i.test(stripSqlComments(generated))) {
    generated = generated.replace(/;\s*$/, '') + ' LIMIT 1000;';
  }
  return { ok: true, sql: generated, source: genSource, generatedSql: generated, attempts };
}

