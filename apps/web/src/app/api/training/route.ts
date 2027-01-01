import { NextResponse } from 'next/server';
import {
  addTrainingSample,
  deleteTrainingSample,
  listTrainingSamples,
  recallTrainingSamples,
  setTrainingSampleEnabled,
} from '@/lib/semanticStore';

/**
 * 训练集（Golden SQL 问题-SQL 样本）接口，对齐 AskTable「训练集」。
 * GET    /api/training?dataset=&question=   列出样本；带 question 时返回相似样本召回
 * POST   /api/training                     新增样本（保存前校验只读 / 禁 SELECT * / 表名带 schema / 问题不重复）
 * PATCH  /api/training                     启用或停用样本
 * DELETE /api/training?id=                 删除样本
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const dataset = url.searchParams.get('dataset') || undefined;
  const question = url.searchParams.get('question') || '';
  const samples = listTrainingSamples(dataset);
  if (question) {
    return NextResponse.json({
      ok: true,
      samples: recallTrainingSamples(question, dataset, 3),
      total: samples.length,
    });
  }
  return NextResponse.json({ ok: true, samples, total: samples.length });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      dataset?: string;
      question?: string;
      sql?: string;
      dialect?: string;
      enabled?: boolean;
      source?: 'manual' | 'feedback';
    };
    const res = addTrainingSample({
      dataset: body.dataset || '',
      question: body.question || '',
      sql: body.sql || '',
      dialect: body.dialect,
      enabled: body.enabled,
      source: body.source,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', error: '训练集请求参数无效' }, { status: 400 });
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as { id?: string; enabled?: boolean };
    if (!body.id) {
      return NextResponse.json({ ok: false, error: '缺少样本 id' }, { status: 400 });
    }
    const sample = setTrainingSampleEnabled(body.id, body.enabled !== false);
    if (!sample) {
      return NextResponse.json({ ok: false, error: '训练样本不存在' }, { status: 404 });
    }
    return NextResponse.json({ ok: true, sample });
  } catch {
    return NextResponse.json({ ok: false, error: '训练集请求参数无效' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id') || '';
  if (!id) {
    return NextResponse.json({ ok: false, error: '缺少样本 id' }, { status: 400 });
  }
  const deleted = deleteTrainingSample(id);
  return NextResponse.json({ ok: deleted, message: deleted ? '已删除训练样本' : '训练样本不存在' });
}
