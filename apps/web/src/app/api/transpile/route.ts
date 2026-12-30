import { NextResponse } from 'next/server';
import type { Role, SqlDialect } from '@/types/askdata';
import { transpileSqlDialects } from '@/lib/securityGateway';

interface TranspileBody {
  sql?: string;
  sourceDialect?: SqlDialect;
  role?: Role;
  rlsField?: string;
  rlsOp?: string;
  rlsValue?: string;
  requireRoleVars?: boolean;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as TranspileBody;
    const rawSql = (body.sql || '').trim();
    if (!rawSql) {
      return NextResponse.json({ ok: false, code: 'EMPTY_SQL', error: 'SQL 不能为空' }, { status: 400 });
    }

    const result = transpileSqlDialects(rawSql, body.sourceDialect || 'tsql', {
      role: body.role || 'analyst',
      rlsField: body.rlsField,
      rlsOp: body.rlsOp,
      rlsValue: body.rlsValue,
      requireRoleVars: body.requireRoleVars,
    });

    if (!result.ok) {
      const status =
        result.code === 'TABLE_NOT_ALLOWED' ||
        result.code === 'COLUMN_DENIED' ||
        result.code === 'MEMBER_ROLE_VARIABLES_MISSING'
          ? 403
          : 400;
      return NextResponse.json(result, { status });
    }

    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', error: '转译请求参数无效' }, { status: 400 });
  }
}
