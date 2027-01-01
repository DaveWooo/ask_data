import type { AuditLogItem, SqlDialect } from '@/types/askdata';
import { validateNoSelectStar, validateReadOnlySql, validateTableAndColumnPolicy } from '@/lib/securityGateway';

export interface GoldenSqlEntry {
  id: string;
  question: string;
  sql: string;
  dialect: SqlDialect;
  tags: string[];
  createdAt: string;
  validatedReadOnly: true;
}

export interface AuditExportResult {
  format: 'csv' | 'json';
  fileName: string;
  mimeType: string;
  content: string;
  count: number;
}

/**
 * Neutralize CSV formula injection (Excel / Sheets) by prefixing dangerous leading chars with a single quote.
 */
export function sanitizeCsvCell(val: string | number | undefined | null): string {
  const str = String(val ?? '');
  const safe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportAuditLogs(logs: AuditLogItem[], format: 'csv' | 'json' = 'csv'): AuditExportResult {
  const count = logs.length;
  if (format === 'json') {
    return {
      format: 'json',
      fileName: 'askdata_audit_logs.json',
      mimeType: 'application/json;charset=utf-8',
      content: JSON.stringify(
        {
          exportedAt: '2026-12-30',
          count,
          logs,
        },
        null,
        2
      ),
      count,
    };
  }

  const header = ['id', 'time', 'user', 'role', 'question', 'status', 'latency', 'steps'].join(',');
  const rows = logs.map((l) => {
    const stepsText = (l.steps || []).map((s) => `${s.name}(${s.ms})`).join(' -> ');
    return [
      sanitizeCsvCell(l.id),
      sanitizeCsvCell(l.time),
      sanitizeCsvCell(l.user),
      sanitizeCsvCell(l.role),
      sanitizeCsvCell(l.question),
      sanitizeCsvCell(l.status),
      sanitizeCsvCell(l.latency),
      sanitizeCsvCell(stepsText),
    ].join(',');
  });

  return {
    format: 'csv',
    fileName: 'askdata_audit_logs.csv',
    mimeType: 'text/csv;charset=utf-8',
    content: `\uFEFF${[header, ...rows].join('\n')}`,
    count,
  };
}

export function validateAndBuildGoldenSql(input: {
  question: string;
  sql: string;
  dialect?: SqlDialect;
  tags?: string[];
}): { ok: true; entry: GoldenSqlEntry } | { ok: false; code: string; error: string } {
  const q = (input.question || '').trim();
  const sql = (input.sql || '').trim();
  const dialect: SqlDialect =
    input.dialect === 'mysql' || input.dialect === 'databricks' ? input.dialect : 'tsql';

  if (!q) {
    return { ok: false, code: 'EMPTY_QUESTION', error: '业务问题描述不能为空' };
  }

  const readOnly = validateReadOnlySql(sql);
  if (!readOnly.ok) {
    return {
      ok: false,
      code: readOnly.code || 'INVALID_SQL',
      error: readOnly.reason || '仅允许收录通过只读校验的 SQL',
    };
  }

  // 与 AskTable「训练集」保存校验一致：禁止 SELECT *，且表名必须带 schema（表存在性由调用方按数据源元数据校验）
  const noStar = validateNoSelectStar(sql);
  if (!noStar.ok) {
    return { ok: false, code: noStar.code || 'SELECT_STAR_BLOCKED', error: noStar.reason || '训练数据 SQL 不能使用 SELECT *' };
  }
  const policy = validateTableAndColumnPolicy(sql, 'analyst', { requireSchemaQualified: true });
  if (!policy.ok) {
    return { ok: false, code: policy.code || 'POLICY_DENIED', error: policy.reason || '训练数据 SQL 必须使用 schema.table 完整表名' };
  }

  return {
    ok: true,
    entry: {
      id: `gs_${Date.now()}`,
      question: q,
      sql,
      dialect,
      tags: Array.isArray(input.tags) ? input.tags.filter(Boolean) : ['crm', dialect],
      createdAt: '2026-12-30',
      validatedReadOnly: true,
    },
  };
}
