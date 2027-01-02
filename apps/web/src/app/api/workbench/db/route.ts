import { NextResponse } from 'next/server';
import {
  buildMetaSchemaDdl,
  getWorkbenchState,
  listCollections,
  patchWorkbenchState,
} from '@/lib/workbenchStore';
import { createLiveMetaDbAdapter, resolveMetaDbConfig } from '@/lib/metaDbDriver';

export async function GET() {
  const cfg = resolveMetaDbConfig();
  const ddlDialect = cfg.engine === 'json' ? 'mssql' : cfg.engine;
  return NextResponse.json({
    ok: true,
    activeBackend: cfg.engine,
    configured: cfg.engine !== 'json',
    database: cfg.database || null,
    host: cfg.host || null,
    port: cfg.port || null,
    ddl: {
      mssql: buildMetaSchemaDdl('mssql'),
      mysql: buildMetaSchemaDdl('mysql'),
      postgres: buildMetaSchemaDdl('postgres'),
    },
    activeDdlCount: buildMetaSchemaDdl(ddlDialect).length,
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { action?: 'init_schema' | 'push' | 'pull' };
    const cfg = resolveMetaDbConfig();
    if (cfg.engine === 'json') {
      return NextResponse.json(
        {
          ok: false,
          code: 'META_DB_NOT_CONFIGURED',
          error: '未配置 ASKDATA_META_DB_ENGINE（支持 mssql / mysql / postgres），当前使用本地原子 JSON 持久化。',
        },
        { status: 400 }
      );
    }

    const adapter = await createLiveMetaDbAdapter(cfg);
    try {
      if (body.action === 'init_schema') {
        const res = await adapter.ensureSchema();
        return NextResponse.json({ ok: true, action: 'init_schema', ...res });
      }
      if (body.action === 'push') {
        await adapter.ensureSchema();
        const stats = await adapter.saveWorkbench(getWorkbenchState(), listCollections());
        return NextResponse.json({ ok: true, action: 'push', engine: cfg.engine, stats });
      }
      if (body.action === 'pull') {
        const loaded = await adapter.loadWorkbench();
        patchWorkbenchState({
          dataSources: loaded.dataSources,
          tableMeta: loaded.tableMeta,
          metrics: loaded.metrics,
          agents: loaded.agents,
          skills: loaded.skills,
        });
        return NextResponse.json({
          ok: true,
          action: 'pull',
          engine: cfg.engine,
          counts: {
            datasources: loaded.dataSources.length,
            tables: Object.keys(loaded.tableMeta).length,
            metrics: loaded.metrics.length,
            collections: loaded.collections.length,
            agents: loaded.agents.length,
            skills: loaded.skills.length,
          },
        });
      }
      return NextResponse.json({ ok: false, error: '不支持的元数据库操作，仅支持 init_schema / push / pull' }, { status: 400 });
    } finally {
      await adapter.close();
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '元数据库操作失败';
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
