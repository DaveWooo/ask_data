/**
 * 文件数据集的只读查询引擎（内存执行）。
 *
 * 用户上传 CSV/Excel 后，可以直接用只读 SQL 查询这些表。
 * 为了不引入额外的 SQL 引擎依赖，这里实现一个受限但足够常用的子集：
 *   SELECT <列/聚合/别名> FROM <表> [WHERE <简单条件>] [GROUP BY <列>] [ORDER BY <列/别名> [ASC|DESC]] [LIMIT n] [TOP n]
 *
 * 支持：
 * - 聚合函数：COUNT(*) / COUNT(col) / SUM(col) / AVG(col) / MIN(col) / MAX(col)
 * - 条件：= != <> > >= < <= LIKE（% 与 _ 通配）、IN (...) 、IS NULL / IS NOT NULL、AND / OR、括号
 * - 列在 WHERE 条件上的函数（分析人员常写 YEAR/DATE_FORMAT 等）不做求值，会给出明确错误
 */

import type { ParsedTable } from '@/lib/fileImport';
import { validateNoSelectStar, validateReadOnlySql } from '@/lib/securityGateway';

export interface FileQueryResult {
  ok: boolean;
  code?: string;
  error?: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  latencyMs: number;
}

type Scalar = string | number | boolean | null;

const AGG_RE = /^(COUNT|SUM|AVG|MIN|MAX)\s*\(\s*(\*|[\w`[\]]+)\s*\)$/i;

function normIdent(raw: string): string {
  return raw.trim().replace(/^[`[]|[`\]]$/g, '').replace(/^`|`$/g, '');
}

function toNumber(v: Scalar): number | null {
  if (v === null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[¥$,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

function compare(a: Scalar, b: Scalar): number {
  const na = toNumber(a);
  const nb = toNumber(b);
  if (na !== null && nb !== null) return na - nb;
  return String(a ?? '').localeCompare(String(b ?? ''));
}

function likeToRegExp(pattern: string): RegExp {
  let out = '^';
  for (const ch of pattern) {
    if (ch === '%') out += '.*';
    else if (ch === '_') out += '.';
    else out += ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`${out}$`, 'i');
}

type Cond = (row: Record<string, Scalar>) => boolean;

function splitTopLevel(input: string, sep: RegExp): string[] {
  const parts: string[] = [];
  let depth = 0;
  let inQuote = false;
  let cur = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === "'") {
      inQuote = !inQuote;
      cur += ch;
      continue;
    }
    if (!inQuote) {
      if (ch === '(') depth++;
      if (ch === ')') depth--;
    }
    const rest = input.slice(i + 1);
    if (!inQuote && depth === 0) {
      const m = rest.match(sep);
      if (m && m.index === 0 && cur.length >= 0) {
        // handle separator at current boundary
      }
    }
    if (!inQuote && depth === 0 && sep.source) {
      const slice = input.slice(i);
      const m = slice.match(sep);
      if (m && m.index === 0) {
        parts.push(cur);
        cur = '';
        i += m[0].length - 1;
        continue;
      }
    }
    cur += ch;
  }
  parts.push(cur);
  return parts.map((p) => p.trim()).filter((p) => p !== '');
}

/** 找到不在括号内、不在引号内的顶层关键字位置 */
function findTopLevelKeyword(sql: string, keyword: RegExp): { index: number; match: string } | null {
  let depth = 0;
  let inQuote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'") {
      inQuote = !inQuote;
      continue;
    }
    if (inQuote) continue;
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (depth !== 0) continue;
    const m = sql.slice(i).match(keyword);
    if (m && m.index === 0) {
      const before = i === 0 ? ' ' : sql[i - 1];
      if (/[\s,)]/.test(before)) {
        return { index: i, match: m[0] };
      }
    }
  }
  return null;
}

function parseWhere(whereSql: string, columns: string[]): { ok: true; cond: Cond } | { ok: false; error: string } {
  const expression = whereSql.trim();
  if (!expression) return { ok: true, cond: () => true };

  // 去掉最外层括号
  let inner = expression;
  if (inner.startsWith('(') && inner.endsWith(')')) {
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === '(') depth++;
      else if (inner[i] === ')') depth--;
      if (depth === 0 && i < inner.length - 1) {
        wrapsAll = false;
        break;
      }
    }
    if (wrapsAll) inner = inner.slice(1, -1).trim();
  }

  // 顶层 OR 优先级最低
  const orParts = splitTopLevel(inner, /\s+or\s+/i);
  if (orParts.length > 1) {
    const conds = orParts.map((p) => parseWhere(p, columns));
    if (conds.some((c) => !c.ok)) {
      const bad = conds.find((c) => !c.ok);
      return { ok: false, error: !bad || bad.ok ? '无效条件' : bad.error };
    }
    const fns = conds.map((c) => (c as { ok: true; cond: Cond }).cond);
    return { ok: true, cond: (row) => fns.some((fn) => fn(row)) };
  }
  const andParts = splitTopLevel(inner, /\s+and\s+/i);
  if (andParts.length > 1) {
    const conds = andParts.map((p) => parseWhere(p, columns));
    if (conds.some((c) => !c.ok)) {
      const bad = conds.find((c) => !c.ok);
      return { ok: false, error: !bad || bad.ok ? '无效条件' : bad.error };
    }
    const fns = conds.map((c) => (c as { ok: true; cond: Cond }).cond);
    return { ok: true, cond: (row) => fns.every((fn) => fn(row)) };
  }

  // 单一条件
  const nullCheck = inner.match(/^(.*?)\s+is\s+(not\s+)?null$/i);
  if (nullCheck) {
    const col = normIdent(nullCheck[1]);
    if (!columns.includes(col)) return { ok: false, error: `条件中的字段「${col}」不存在` };
    const not = Boolean(nullCheck[2]);
    return {
      ok: true,
      cond: (row) => (row[col] == null || row[col] === '' ? !not : not),
    };
  }

  const inMatch = inner.match(/^(.*?)\s+in\s*\((.*)\)$/i);
  if (inMatch) {
    const col = normIdent(inMatch[1]);
    if (!columns.includes(col)) return { ok: false, error: `条件中的字段「${col}」不存在` };
    const vals = splitTopLevel(inMatch[2], /,/).map((v) => v.replace(/^'|'$/g, '').trim());
    return {
      ok: true,
      cond: (row) => vals.includes(String(row[col] ?? '').trim()),
    };
  }

  const cmp = inner.match(/^(.*?)\s*(=|!=|<>|>=|<=|>|<|like)\s*(.*)$/i);
  if (!cmp) {
    // 布尔字段直接写 where is_valid_lead
    const col = normIdent(inner);
    if (columns.includes(col)) {
      return {
        ok: true,
        cond: (row) => {
          const v = String(row[col] ?? '').toLowerCase();
          return v === '1' || v === 'true' || v === '是';
        },
      };
    }
    return { ok: false, error: `无法解析 WHERE 条件：${inner}` };
  }
  const col = normIdent(cmp[1]);
  if (!columns.includes(col)) return { ok: false, error: `条件中的字段「${col}」不存在` };
  const op = cmp[2].toLowerCase();
  const rawVal = cmp[3].trim().replace(/^'|'$/g, '');
  const numVal = toNumber(rawVal);

  return {
    ok: true,
    cond: (row) => {
      const value = row[col];
      if (op === 'like') {
        return likeToRegExp(rawVal).test(String(value ?? ''));
      }
      if (op === '=' || op === '!=' || op === '<>') {
        const eq = value == null ? rawVal === '' : String(value) === rawVal || (numVal !== null && toNumber(value) === numVal);
        return op === '=' ? eq : !eq;
      }
      const c = compare(value, numVal !== null ? numVal : rawVal);
      if (op === '>') return c > 0;
      if (op === '>=') return c >= 0;
      if (op === '<') return c < 0;
      return c <= 0;
    },
  };
}

interface SelectItem {
  expr: string;
  alias: string;
  agg?: 'COUNT' | 'SUM' | 'AVG' | 'MIN' | 'MAX';
  aggArg?: string;
  column?: string;
}

function parseSelectList(selectSql: string): { ok: true; items: SelectItem[] } | { ok: false; error: string } {
  const pieces = splitTopLevel(selectSql, /,/);
  const items: SelectItem[] = [];
  for (const piece of pieces) {
    const raw = piece.trim();
    if (!raw) continue;
    // 别名：expr AS alias 或 expr alias
    let expr = raw;
    let alias = '';
    const asMatch = raw.match(/^(.*?)\s+as\s+([`[\w]+)$/i);
    if (asMatch) {
      expr = asMatch[1].trim();
      alias = normIdent(asMatch[2]);
    } else {
      const simple = raw.match(/^([`[\w.]+)\s+([`[\w]+)$/);
      if (simple && !raw.includes('(')) {
        expr = simple[1];
        alias = normIdent(simple[2]);
      }
    }
    const agg = expr.match(AGG_RE);
    if (agg) {
      const fn = agg[1].toUpperCase() as NonNullable<SelectItem['agg']>;
      const arg = agg[2];
      items.push({
        expr: raw,
        alias: alias || `${fn.toLowerCase()}_${arg === '*' ? 'all' : normIdent(arg)}`,
        agg: fn,
        aggArg: arg,
        column: arg === '*' ? undefined : normIdent(arg),
      });
    } else {
      const col = normIdent(expr);
      items.push({ expr: raw, alias: alias || col, column: col });
    }
  }
  return { ok: true, items };
}

function computeAgg(agg: NonNullable<SelectItem['agg']>, rows: Array<Record<string, Scalar>>, col?: string): Scalar {
  if (agg === 'COUNT') {
    if (!col) return rows.length;
    return rows.filter((r) => r[col] != null && r[col] !== '').length;
  }
  const nums = rows
    .map((r) => (col ? toNumber(r[col]) : null))
    .filter((n): n is number => n !== null);
  if (nums.length === 0) return null;
  if (agg === 'SUM') return Math.round(nums.reduce((a, b) => a + b, 0) * 100) / 100;
  if (agg === 'AVG') return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
  if (agg === 'MIN') return Math.min(...nums);
  if (agg === 'MAX') return Math.max(...nums);
  return null;
}

/** 对文件表执行受限只读 SQL */
export function queryFileDataset(table: ParsedTable, rawSql: string): FileQueryResult {
  const started = Date.now();
  const fail = (code: string, error: string): FileQueryResult => ({
    ok: false,
    code,
    error,
    columns: [],
    rows: [],
    rowCount: 0,
    latencyMs: Date.now() - started,
  });

  const sql = (rawSql || '').trim().replace(/;\s*$/, '');
  if (!sql) return fail('EMPTY_SQL', 'SQL 不能为空');

  const readOnly = validateReadOnlySql(sql);
  if (!readOnly.ok) return fail(readOnly.code || 'INVALID_SQL', readOnly.reason || '仅允许只读查询');
  const noStar = validateNoSelectStar(sql);
  if (!noStar.ok) return fail(noStar.code || 'SELECT_STAR_BLOCKED', noStar.reason || '请显式列出字段');

  const selectMatch = sql.match(/^select\s+([\s\S]*?)\s+from\s+([`[\w.]+)([\s\S]*)$/i);
  if (!selectMatch) return fail('UNSUPPORTED_SQL', '仅支持 SELECT ... FROM 单表查询');
  const [, selectPart, tableRef, rest] = selectMatch;

  const tableName = normIdent(tableRef).split('.').pop() || tableRef;
  if (tableName.toLowerCase() !== table.name.toLowerCase()) {
    return fail('TABLE_NOT_FOUND', `表「${tableRef}」不在当前文件数据集中（可用表：${table.name}）`);
  }

  let tail = rest || '';
  let whereSql = '';
  let groupByCol: string | null = null;
  let limit: number | null = null;

  const limitM = tail.match(/\blimit\s+(\d+)\b/i);
  if (limitM) {
    limit = Math.min(100000, Number(limitM[1]));
    tail = tail.replace(limitM[0], ' ');
  }
  const orderIdx = findTopLevelKeyword(tail, /\border\s+by\b/i);
  let orderSql = '';
  if (orderIdx) {
    orderSql = tail.slice(orderIdx.index + orderIdx.match.length);
    tail = tail.slice(0, orderIdx.index);
  }
  const groupIdx = findTopLevelKeyword(tail, /\bgroup\s+by\b/i);
  if (groupIdx) {
    groupByCol = normIdent(
      tail
        .slice(groupIdx.index + groupIdx.match.length)
        .trim()
        .split(/\s+/)[0] || ''
    );
    tail = tail.slice(0, groupIdx.index);
  }
  const whereIdx = findTopLevelKeyword(tail, /\bwhere\b/i);
  if (whereIdx) {
    whereSql = tail.slice(whereIdx.index + whereIdx.match.length);
    tail = tail.slice(0, whereIdx.index);
  }
  if (tail.trim() && !/^\s*$/.test(tail)) {
    return fail('UNSUPPORTED_SQL', `不支持的 SQL 片段：${tail.trim().slice(0, 60)}`);
  }

  const columns = table.headers;
  const parsedWhere = parseWhere(whereSql, columns);
  if (!parsedWhere.ok) return fail('INVALID_WHERE', parsedWhere.error);
  const parsedSelect = parseSelectList(selectPart);
  if (!parsedSelect.ok) return fail('INVALID_SELECT', parsedSelect.error);
  const items = parsedSelect.items;
  if (items.length === 0) return fail('EMPTY_SELECT', 'SELECT 列表不能为空');

  // 字段存在性校验
  for (const it of items) {
    if (it.column && !columns.includes(it.column)) {
      return fail('COLUMN_NOT_FOUND', `字段「${it.column}」不存在（可用字段：${columns.join(', ')}）`);
    }
  }
  if (groupByCol && !columns.includes(groupByCol)) {
    return fail('COLUMN_NOT_FOUND', `GROUP BY 字段「${groupByCol}」不存在`);
  }

  const hasAgg = items.some((it) => it.agg);
  const allRows: Array<Record<string, Scalar>> = table.rows.map((r) => {
    const rec: Record<string, Scalar> = {};
    columns.forEach((c, i) => {
      rec[c] = (r[i] ?? '') as Scalar;
    });
    return rec;
  });
  const filtered = allRows.filter(parsedWhere.cond);

  let resultRows: Array<Record<string, unknown>> = [];
  if (hasAgg || groupByCol) {
    const groups = new Map<string, Array<Record<string, Scalar>>>();
    if (groupByCol) {
      for (const row of filtered) {
        const key = String(row[groupByCol] ?? '');
        const list = groups.get(key) || [];
        list.push(row);
        groups.set(key, list);
      }
    } else {
      groups.set('__all__', filtered);
    }
    for (const [, rows] of groups) {
      const out: Record<string, unknown> = {};
      for (const it of items) {
        if (it.agg) {
          out[it.alias] = computeAgg(it.agg, rows, it.column);
        } else if (it.column) {
          out[it.alias] = groupByCol ? rows[0]?.[it.column] ?? null : rows[0]?.[it.column] ?? null;
        }
      }
      resultRows.push(out);
    }
  } else {
    resultRows = filtered.map((row) => {
      const out: Record<string, unknown> = {};
      for (const it of items) out[it.alias] = it.column ? row[it.column] : null;
      return out;
    });
  }

  if (orderSql) {
    const om = orderSql.trim().match(/^([`[\w]+)(?:\s+(asc|desc))?/i);
    if (om) {
      const col = normIdent(om[1]);
      const desc = (om[2] || '').toLowerCase() === 'desc';
      resultRows.sort((a, b) => {
        const c = compare((a[col] ?? null) as Scalar, (b[col] ?? null) as Scalar);
        return desc ? -c : c;
      });
    }
  }
  if (limit !== null) resultRows = resultRows.slice(0, limit);

  const outColumns = items.map((it) => it.alias);
  return {
    ok: true,
    columns: outColumns,
    rows: resultRows,
    rowCount: resultRows.length,
    latencyMs: Date.now() - started,
  };
}
