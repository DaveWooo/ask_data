import { describe, expect, it } from 'vitest';
import { buildMetaSchemaDdl, getWorkbenchState, listCollections } from '@/lib/workbenchStore';
import {
  buildUpsertSql,
  RelationalMetaDbAdapter,
  resolveMetaDbConfig,
  type MetaDbExecutor,
} from '@/lib/metaDbDriver';
import {
  callPythonAnalytics,
  callPythonSandboxExecute,
  validateSandboxCodeBasic,
} from '@/lib/pythonSandboxClient';
import { GET as dbGet, POST as dbPost } from '@/app/api/workbench/db/route';
import { POST as analyticsPost } from '@/app/api/analytics/run/route';
import { POST as sandboxPost } from '@/app/api/sandbox/execute/route';

function createMockExecutor() {
  const executed: Array<{ sql: string; params?: Record<string, unknown> | unknown[] }> = [];
  const store = {
    datasources: [] as Array<Record<string, unknown>>,
    table_meta: [] as Array<Record<string, unknown>>,
    metrics: [] as Array<Record<string, unknown>>,
    collections: [] as Array<Record<string, unknown>>,
    agents_skills: [] as Array<Record<string, unknown>>,
  };

  const toObj = (cols: string[], params?: Record<string, unknown> | unknown[]) => {
    if (!params) return {};
    if (!Array.isArray(params)) return { ...params };
    const out: Record<string, unknown> = {};
    cols.forEach((c, i) => {
      out[c] = params[i];
    });
    return out;
  };

  const executor: MetaDbExecutor = {
    query: async (sql, params) => {
      executed.push({ sql, params });
      const upper = sql.trim().toUpperCase();
      if (upper.startsWith('SELECT')) {
        if (sql.includes('askdata_datasources')) return { rows: store.datasources };
        if (sql.includes('askdata_table_meta')) return { rows: store.table_meta };
        if (sql.includes('askdata_metrics')) return { rows: store.metrics };
        if (sql.includes('askdata_collections')) return { rows: store.collections };
        if (sql.includes('askdata_agents_skills')) return { rows: store.agents_skills };
      }
      if (sql.includes('askdata_datasources') && !upper.startsWith('CREATE') && !upper.startsWith('IF OBJECT_ID')) {
        store.datasources.push(toObj(['id', 'name', 'engine', 'protection', 'status', 'description', 'updated_at'], params));
      } else if (sql.includes('askdata_table_meta') && !upper.startsWith('CREATE') && !upper.startsWith('IF OBJECT_ID')) {
        store.table_meta.push(
          toObj(['ds_id', 'table_name', 'manual_remark', 'db_remark', 'ai_remark', 'effective_remark', 'remark_src', 'fields_json', 'updated_at'], params)
        );
      } else if (sql.includes('askdata_metrics') && !upper.startsWith('CREATE') && !upper.startsWith('IF OBJECT_ID')) {
        store.metrics.push(
          toObj(['id', 'code', 'name', 'domain', 'status', 'mgmt_open', 'exec_open', 'definition', 'sqls_json', 'updated_at'], params)
        );
      } else if (sql.includes('askdata_collections') && !upper.startsWith('CREATE') && !upper.startsWith('IF OBJECT_ID')) {
        store.collections.push(
          toObj(['id', 'name', 'source_table', 'source_name', 'engine', 'sync_mode', 'schedule', 'row_count', 'last_sync_at', 'status'], params)
        );
      } else if (sql.includes('askdata_agents_skills') && !upper.startsWith('CREATE') && !upper.startsWith('IF OBJECT_ID')) {
        store.agents_skills.push(toObj(['kind', 'id', 'name', 'scope', 'payload_json', 'updated_at'], params));
      }
      return { rows: [] };
    },
  };

  return { executor, executed };
}

describe('v0.22.0: relational metadata DB driver & FastAPI/Python sandbox integration', () => {
  it('generates 5-table DDL and dialect-appropriate upserts for mssql, mysql, and postgres', () => {
    for (const d of ['mssql', 'mysql', 'postgres'] as const) {
      const ddls = buildMetaSchemaDdl(d);
      expect(ddls.length).toBe(5);
      expect(buildUpsertSql(d, 'datasources').length).toBeGreaterThan(20);
    }
    expect(buildUpsertSql('mssql', 'metrics')).toContain('MERGE dbo.askdata_metrics');
    expect(buildUpsertSql('mysql', 'metrics')).toContain('ON DUPLICATE KEY UPDATE');
    expect(buildUpsertSql('postgres', 'metrics')).toContain('ON CONFLICT (id) DO UPDATE');
    expect(resolveMetaDbConfig({ ASKDATA_META_DB_ENGINE: 'postgresql' }).engine).toBe('postgres');
    expect(resolveMetaDbConfig({}).engine).toBe('json');
  });

  it('RelationalMetaDbAdapter ensures schema, saves, and loads workbench across all 3 dialects', async () => {
    const wb = getWorkbenchState();
    const cols = listCollections();

    for (const dialect of ['mssql', 'mysql', 'postgres'] as const) {
      const { executor, executed } = createMockExecutor();
      const adapter = new RelationalMetaDbAdapter(dialect, executor);
      const schemaRes = await adapter.ensureSchema();
      expect(schemaRes.statements).toBe(5);

      const stats = await adapter.saveWorkbench(wb, cols);
      expect(stats.datasources).toBe(wb.dataSources.length);
      expect(stats.metrics).toBe(wb.metrics.length);
      expect(stats.collections).toBe(cols.length);

      const loaded = await adapter.loadWorkbench();
      expect(loaded.dataSources.length).toBe(wb.dataSources.length);
      expect(loaded.metrics.length).toBe(wb.metrics.length);
      expect(loaded.agents.length).toBe(wb.agents.length);
      expect(loaded.skills.length).toBe(wb.skills.length);
      expect(executed.length).toBeGreaterThan(10);
    }
  });

  it('/api/workbench/db exposes DDL preview and guards unconfigured JSON mode', async () => {
    const prev = process.env.ASKDATA_META_DB_ENGINE;
    delete process.env.ASKDATA_META_DB_ENGINE;
    try {
      const getRes = await dbGet();
      const getJson = (await getRes.json()) as {
        activeBackend: string;
        ddl: { mssql: string[]; mysql: string[]; postgres: string[] };
      };
      expect(getJson.activeBackend).toBe('json');
      expect(getJson.ddl.postgres.length).toBe(5);

      const postRes = await dbPost(
        new Request('http://localhost:8086/api/workbench/db', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'init_schema' }),
        })
      );
      expect(postRes.status).toBe(400);
      const postJson = (await postRes.json()) as { code?: string };
      expect(postJson.code).toBe('META_DB_NOT_CONFIGURED');
    } finally {
      if (prev !== undefined) process.env.ASKDATA_META_DB_ENGINE = prev;
    }
  });

  it('pythonSandboxClient proxies analytics & Python scripts and blocks unsafe code', async () => {
    expect(validateSandboxCodeBasic('import os\nos.listdir(".")').ok).toBe(false);
    expect(validateSandboxCodeBasic('result = [r for r in rows]').ok).toBe(true);

    const mockAnalyticsFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ ok: true, operator: 'funnel', result: { stages: [] } }), { status: 200 });
    const pyRes = await callPythonAnalytics(
      { operator: 'funnel', stages: [] },
      { baseUrl: 'http://127.0.0.1:8000', fetchImpl: mockAnalyticsFetch }
    );
    expect(pyRes.ok).toBe(true);

    const blocked = await callPythonSandboxExecute({
      code: 'import subprocess\nsubprocess.run(["ls"])',
      rows: [{ a: 1 }],
    });
    expect(blocked.ok).toBe(false);
    expect(blocked.code).toBe('SANDBOX_POLICY_BLOCKED');

    const mockExecFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({
          ok: true,
          stdout: 'sum=10\n',
          columns: ['total'],
          rows: [{ total: 10 }],
          summary: 'ok',
          latency_ms: 25,
        }),
        { status: 200 }
      );
    const liveExec = await callPythonSandboxExecute(
      { code: 'result = [{"total": sum(r["a"] for r in rows)}]', rows: [{ a: 4 }, { a: 6 }] },
      { baseUrl: 'http://127.0.0.1:8000', fetchImpl: mockExecFetch }
    );
    expect(liveExec.ok).toBe(true);
    expect(liveExec.engine).toBe('fastapi-python');
    expect(liveExec.rows[0].total).toBe(10);
  });

  it('/api/analytics/run and /api/sandbox/execute handle fallback and policy blocks cleanly', async () => {
    const funnelRes = await analyticsPost(
      new Request('http://localhost:8086/api/analytics/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operator: 'funnel' }),
      })
    );
    const funnelJson = (await funnelRes.json()) as { ok: boolean; engine: string };
    expect(funnelJson.ok).toBe(true);
    expect(['fastapi-python', 'ts-fallback']).toContain(funnelJson.engine);

    const badSbRes = await sandboxPost(
      new Request('http://localhost:8086/api/sandbox/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'eval("1+1")', rows: [] }),
      })
    );
    expect(badSbRes.status).toBe(403);

    const okSbRes = await sandboxPost(
      new Request('http://localhost:8086/api/sandbox/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: 'summary = "ok"',
          rows: [{ region: 'CN_EAST', amt: 100 }],
          columns: ['region', 'amt'],
        }),
      })
    );
    expect(okSbRes.status).toBe(200);
    const okSbJson = (await okSbRes.json()) as { ok: boolean; rows: Array<Record<string, unknown>> };
    expect(okSbJson.ok).toBe(true);
    expect(okSbJson.rows.length).toBe(1);
  });
});
