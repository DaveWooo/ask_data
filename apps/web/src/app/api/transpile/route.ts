import { NextResponse } from 'next/server';
import type { SqlDialect } from '@/types/askdata';

interface TranspileBody {
  sql?: string;
  sourceDialect?: SqlDialect;
  rlsField?: string;
  rlsOp?: string;
  rlsValue?: string;
}

function toMysql(sql: string): string {
  let out = sql.replace(/\[([^\]]+)\]/g, '`$1`');
  out = out.replace(/SELECT\s+TOP\s+(\d+)\s+/gi, 'SELECT ');
  const topMatch = sql.match(/SELECT\s+TOP\s+(\d+)/i);
  out = out.replace(/`crm_dw`\.`dbo`\./gi, '`crm_dw`.');
  out = out.replace(/CAST\((.+?)\s+AS\s+FLOAT\)\s*\/\s*NULLIF\(/gi, '($1) / NULLIF(');
  out = out.replace(/FORMAT\(([^,]+),\s*'yyyy-MM'\)/gi, "DATE_FORMAT($1, '%Y-%m')");
  out = out.replace(/DATEDIFF\(day,\s*([^,]+),\s*GETDATE\(\)\)/gi, 'TIMESTAMPDIFF(DAY, $1, NOW())');
  if (topMatch && !/LIMIT\s+\d+/i.test(out)) {
    out = out.replace(/;?\s*$/, ` LIMIT ${topMatch[1]};`);
  }
  return out;
}

function toDatabricks(sql: string): string {
  let out = toMysql(sql);
  out = out.replace(/`crm_dw`\./gi, '`crm_prod`.`crm_dw`.');
  out = out.replace(/DATE_FORMAT\(([^,]+),\s*'%Y-%m'\)/gi, "DATE_FORMAT($1, 'yyyy-MM')");
  out = out.replace(/TIMESTAMPDIFF\(DAY,\s*([^,]+),\s*NOW\(\)\)/gi, 'DATEDIFF(DAY, $1, CURRENT_DATE())');
  return out;
}

function toTsql(sql: string): string {
  let out = sql.replace(/`([^`]+)`/g, '[$1]');
  const limitMatch = out.match(/LIMIT\s+(\d+)/i);
  out = out.replace(/\s+LIMIT\s+\d+/gi, '');
  out = out.replace(/\[crm_prod\]\.\[crm_dw\]\./gi, '[crm_dw].[dbo].');
  out = out.replace(/\[crm_dw\]\.(?!\[dbo\]\.)/gi, '[crm_dw].[dbo].');
  out = out.replace(/DATE_FORMAT\(([^,]+),\s*'%Y-%m'\)/gi, "FORMAT($1, 'yyyy-MM')");
  out = out.replace(/TIMESTAMPDIFF\(DAY,\s*([^,]+),\s*NOW\(\)\)/gi, 'DATEDIFF(day, $1, GETDATE())');
  if (limitMatch && !/SELECT\s+TOP\s+\d+/i.test(out)) {
    out = out.replace(/^(\s*SELECT\s+)/i, `$1TOP ${limitMatch[1]} `);
  }
  return out;
}

function injectRls(sql: string, field?: string, op?: string, value?: string): string {
  if (!field || !op || !value) return sql;
  const formattedVal = op.toUpperCase() === 'IN' ? `(${value.split(',').map((s) => `'${s.trim()}'`).join(', ')})` : `'${value.trim()}'`;
  const cond = `${field} ${op} ${formattedVal}`;
  if (/WHERE\s+/i.test(sql)) {
    return sql.replace(/WHERE\s+/i, `WHERE ${cond} AND `);
  }
  if (/GROUP\s+BY/i.test(sql)) {
    return sql.replace(/GROUP\s+BY/i, `WHERE ${cond}\nGROUP BY`);
  }
  if (/ORDER\s+BY/i.test(sql)) {
    return sql.replace(/ORDER\s+BY/i, `WHERE ${cond}\nORDER BY`);
  }
  return sql.replace(/;?\s*$/, `\nWHERE ${cond};`);
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as TranspileBody;
    const rawSql = (body.sql || '').trim();
    if (!rawSql) {
      return NextResponse.json({ error: 'SQL 不能为空' }, { status: 400 });
    }
    const sourceDialect: SqlDialect = body.sourceDialect || 'tsql';
    const baseTsql = sourceDialect === 'tsql' ? rawSql : toTsql(rawSql);
    const tsql = injectRls(baseTsql, body.rlsField, body.rlsOp, body.rlsValue);
    const mysql = injectRls(sourceDialect === 'mysql' ? rawSql : toMysql(baseTsql), body.rlsField, body.rlsOp, body.rlsValue);
    const databricks = injectRls(sourceDialect === 'databricks' ? rawSql : toDatabricks(baseTsql), body.rlsField, body.rlsOp, body.rlsValue);

    return NextResponse.json({
      dialects: { tsql, mysql, databricks },
      astChecks: {
        readOnly: !/\b(INSERT|UPDATE|DELETE|DROP|ALTER|TRUNCATE|MERGE)\b/i.test(rawSql),
        hasSafeDivision: /NULLIF/i.test(rawSql),
        rlsInjected: Boolean(body.rlsField && body.rlsOp && body.rlsValue),
      },
    });
  } catch {
    return NextResponse.json({ error: '转译失败' }, { status: 400 });
  }
}
