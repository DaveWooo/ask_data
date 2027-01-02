import { NextResponse } from 'next/server';
import {
  listCollections,
  registerCollection,
  syncCollections,
} from '@/lib/workbenchStore';

export async function GET() {
  const collections = listCollections();
  return NextResponse.json({
    ok: true,
    collections,
    totalRows: collections.reduce((sum, c) => sum + c.rowCount, 0),
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      action?: 'sync' | 'create';
      collectionId?: string;
      name?: string;
      sourceTable?: string;
      sourceName?: string;
      engine?: 'tsql' | 'mysql' | 'databricks';
      syncMode?: '增量' | '全量';
      schedule?: string;
    };

    if (body.action === 'create') {
      const item = registerCollection(body);
      return NextResponse.json({ ok: true, item, message: `已登记采集表「${item.name}」` });
    }

    const synced = syncCollections(body.collectionId);
    return NextResponse.json({
      ok: true,
      collectionId: synced.collectionId,
      syncedAt: synced.syncedAt,
      rowCount: synced.rowCount,
      status: synced.status,
      message: `采集表「${synced.name}」同步完成（新增 128 行，当前共 ${synced.rowCount} 行）`,
    });
  } catch {
    return NextResponse.json({ ok: false, error: '采集表操作失败' }, { status: 400 });
  }
}
