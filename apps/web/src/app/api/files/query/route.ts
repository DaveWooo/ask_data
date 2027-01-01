import { NextResponse } from 'next/server';
import { getFileDataset } from '@/lib/fileImport';
import { queryFileDataset } from '@/lib/fileQuery';

/** POST /api/files/query —— 对上传的文件数据集执行受限只读 SQL */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { datasetId?: string; table?: string; sql?: string };
    if (!body.datasetId) {
      return NextResponse.json({ ok: false, code: 'MISSING_DATASET', error: '缺少文件数据集 id' }, { status: 400 });
    }
    const dataset = getFileDataset(body.datasetId);
    if (!dataset) {
      return NextResponse.json(
        { ok: false, code: 'DATASET_NOT_FOUND', error: '文件数据集不存在或已被清理，请重新上传' },
        { status: 404 }
      );
    }
    const tableName = body.table || dataset.tables[0]?.name;
    const table = dataset.tables.find(
      (t) => t.name.toLowerCase() === (tableName || '').toLowerCase()
    );
    if (!table) {
      return NextResponse.json(
        { ok: false, code: 'TABLE_NOT_FOUND', error: `表「${tableName}」不在该文件数据集中` },
        { status: 404 }
      );
    }
    const result = queryFileDataset(table, body.sql || '');
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', error: '文件查询请求参数无效' }, { status: 400 });
  }
}
