import { NextResponse } from 'next/server';
import type { SqlDialect } from '@/types/askdata';
import { validateAndBuildGoldenSql } from '@/lib/auditAndGolden';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      question?: string;
      sql?: string;
      dialect?: SqlDialect;
      tags?: string[];
    };
    const res = validateAndBuildGoldenSql({
      question: body.question || '',
      sql: body.sql || '',
      dialect: body.dialect,
      tags: body.tags,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', error: 'Golden SQL 校验请求无效' }, { status: 400 });
  }
}
