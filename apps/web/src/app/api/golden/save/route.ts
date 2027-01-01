import { NextResponse } from 'next/server';
import type { SqlDialect } from '@/types/askdata';
import { validateAndBuildGoldenSql } from '@/lib/auditAndGolden';
import { addTrainingSample } from '@/lib/semanticStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      question?: string;
      sql?: string;
      dialect?: SqlDialect;
      tags?: string[];
      dataset?: string;
    };
    const res = validateAndBuildGoldenSql({
      question: body.question || '',
      sql: body.sql || '',
      dialect: body.dialect,
      tags: body.tags,
    });
    if (!res.ok) {
      return NextResponse.json(res, { status: 400 });
    }
    // 通过校验后同步写入服务端训练集（few-shot 样本）；问题重复视为已存在，不报错
    const training = addTrainingSample({
      dataset: body.dataset || 'golden',
      question: body.question || '',
      sql: body.sql || '',
      dialect: body.dialect,
      source: 'manual',
    });
    return NextResponse.json(
      {
        ...res,
        training: training.ok
          ? { ok: true, sampleId: training.sample.id }
          : { ok: false, code: training.code, message: training.error },
      },
      { status: 200 }
    );
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', error: 'Golden SQL 校验请求无效' }, { status: 400 });
  }
}
