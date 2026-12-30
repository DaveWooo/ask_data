import { NextResponse } from 'next/server';
import {
  DEFAULT_COLLECTION_TABLES,
  type CollectionTableItem,
} from '@/lib/dbConnector';

export async function GET() {
  return NextResponse.json({
    ok: true,
    collections: DEFAULT_COLLECTION_TABLES,
    totalRows: DEFAULT_COLLECTION_TABLES.reduce((sum, c) => sum + c.rowCount, 0),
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

    const now = new Date().toISOString().slice(0, 16).replace('T', ' ');

    if (body.action === 'create') {
      const item: CollectionTableItem = {
        id: `col_${Date.now()}`,
        name: (body.name || '').trim() || '新建采集宽表',
        sourceTable: (body.sourceTable || '').trim() || 'crm_dw.dbo.dws_crm_custom_wide',
        sourceName: (body.sourceName || '').trim() || 'SQL Server 2022 CRM主只读库',
        engine: body.engine === 'mysql' || body.engine === 'databricks' ? body.engine : 'tsql',
        syncMode: body.syncMode === '全量' ? '全量' : '增量',
        schedule: (body.schedule || '').trim() || '每天 02:00',
        rowCount: 0,
        lastSyncAt: '待首次采集',
        status: 'normal',
      };
      return NextResponse.json({ ok: true, item, message: `已登记采集表「${item.name}」` });
    }

    const found =
      DEFAULT_COLLECTION_TABLES.find((c) => c.id === body.collectionId) || DEFAULT_COLLECTION_TABLES[0];
    return NextResponse.json({
      ok: true,
      collectionId: found.id,
      syncedAt: now,
      rowCount: found.rowCount + 128,
      status: 'normal',
      message: `采集表「${found.name}」同步完成（新增 128 行，当前共 ${found.rowCount + 128} 行）`,
    });
  } catch {
    return NextResponse.json({ ok: false, error: '采集表操作失败' }, { status: 400 });
  }
}
