import { NextResponse } from 'next/server';
import {
  buildValueIndexForField,
  deleteValueIndex,
  listValueIndexes,
  resolveValueIndexHints,
} from '@/lib/semanticStore';

/**
 * AI 索引（字段值索引）接口，对齐 AskTable「AI 索引」。
 * GET    /api/indexes?dataset=&question=  列出索引；带 question 时返回值匹配提示
 * POST   /api/indexes                     用一组值构建字段索引（只接受字符串字段，去重数上限 50000）
 * DELETE /api/indexes?dataset=&table=&column=  删除索引
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const dataset = url.searchParams.get('dataset') || undefined;
  const question = url.searchParams.get('question') || '';
  const indexes = listValueIndexes(dataset);
  if (question) {
    return NextResponse.json({ ok: true, hints: resolveValueIndexHints(question, dataset), total: indexes.length });
  }
  return NextResponse.json({ ok: true, indexes, total: indexes.length });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      dataset?: string;
      table?: string;
      column?: string;
      type?: string;
      values?: unknown[];
    };
    const values = Array.isArray(body.values) ? body.values.map((v) => String(v ?? '')) : [];
    if (values.length === 0) {
      return NextResponse.json(
        { ok: false, code: 'EMPTY_VALUES', error: '请提供要索引的字段值（来自数据画像采样）' },
        { status: 400 }
      );
    }
    const res = buildValueIndexForField({
      dataset: body.dataset || '',
      table: body.table || '',
      column: body.column || '',
      type: body.type,
      values,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', error: '索引构建请求参数无效' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const dataset = url.searchParams.get('dataset') || '';
  const table = url.searchParams.get('table') || '';
  const column = url.searchParams.get('column') || '';
  if (!dataset || !table || !column) {
    return NextResponse.json({ ok: false, error: '缺少 dataset / table / column' }, { status: 400 });
  }
  const deleted = deleteValueIndex(dataset, table, column);
  return NextResponse.json({ ok: deleted, message: deleted ? '已删除字段值索引' : '索引不存在' });
}
