import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { INITIAL_STATE } from '@/data/seed';
import { POST as askPost } from '@/app/api/ask/route';
import { POST as transpilePost } from '@/app/api/transpile/route';
import { GET as semanticGet, POST as semanticPost } from '@/app/api/semantic/sync/route';
import { POST as analyticsPost } from '@/app/api/analytics/run/route';
import { POST as evalPost } from '@/app/api/eval/run/route';

describe('package.json config & API routes', () => {
  it('configures default port 8086 and vitest test script', () => {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts.dev).toContain('8086');
    expect(pkg.scripts.start).toContain('8086');
    expect(pkg.scripts.test).toContain('vitest run');
  });

  it('POST /api/ask strips SQL for management and blocks unauthorized metrics', async () => {
    const okRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '华东大区上月成交率如何', role: 'management' }),
      })
    );
    const okJson = (await okRes.json()) as Record<string, unknown>;
    expect(okRes.status).toBe(200);
    expect(okJson.blocked).toBe(false);
    expect('sql' in okJson).toBe(false);
    expect('sourceTable' in okJson).toBe(false);
    expect('debugMeta' in okJson).toBe(false);

    const blockedRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '查一下销售个人毛利率', role: 'execution' }),
      })
    );
    const blockedJson = (await blockedRes.json()) as Record<string, unknown>;
    expect(blockedJson.blocked).toBe(true);
    expect('sql' in blockedJson).toBe(false);
  });

  it('POST /api/ask preserves debugMeta and SQL for analyst role', async () => {
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '华东大区上月成交率如何', role: 'analyst' }),
      })
    );
    const json = (await res.json()) as Record<string, unknown>;
    expect(json.blocked).toBe(false);
    expect(json.debugMeta).toBeDefined();
    expect(typeof json.sql).toBe('string');
  });

  it('POST /api/transpile converts dialects and blocks DDL injection', async () => {
    const okRes = await transpilePost(
      new Request('http://localhost:8086/api/transpile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sql: 'SELECT opp_id FROM dws_crm_opp_funnel_wide WHERE is_test = 0 OR is_won = 1;',
          sourceDialect: 'tsql',
          role: 'management',
          rlsField: 'region_code',
          rlsOp: 'IN',
          rlsValue: 'CN_EAST',
        }),
      })
    );
    const okJson = (await okRes.json()) as {
      ok: boolean;
      dialects: { tsql: string; mysql: string; databricks: string };
    };
    expect(okRes.status).toBe(200);
    expect(okJson.ok).toBe(true);
    expect(okJson.dialects.tsql).toContain("WHERE (is_test = 0 OR is_won = 1) AND [region_code] IN ('CN_EAST')");

    const badRes = await transpilePost(
      new Request('http://localhost:8086/api/transpile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql: 'DROP TABLE dws_crm_opp_funnel_wide;' }),
      })
    );
    expect(badRes.status).toBe(400);
  });

  it('GET and POST /api/semantic/sync load, merge, and export YAML', async () => {
    const getRes = await semanticGet();
    const getJson = (await getRes.json()) as { ok: boolean; yamlMetricCount: number };
    expect(getRes.status).toBe(200);
    expect(getJson.ok).toBe(true);
    expect(getJson.yamlMetricCount).toBeGreaterThanOrEqual(12);

    const postRes = await semanticPost(
      new Request('http://localhost:8086/api/semantic/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ existingMetrics: INITIAL_STATE.metrics }),
      })
    );
    const postJson = (await postRes.json()) as { ok: boolean; addedCount: number; yamlText: string };
    expect(postRes.status).toBe(200);
    expect(postJson.addedCount).toBe(8);
    expect(postJson.yamlText).toContain('net_dollar_retention');
    expect(postJson.yamlText).toContain('avg_first_response_hours');
  });

  it('POST /api/analytics/run runs attribution, funnel, forecast, and csv operators', async () => {
    for (const payload of [
      { operator: 'attribution' },
      { operator: 'funnel' },
      { operator: 'forecast', horizon: 4 },
      { operator: 'csv', csvText: 'lead_id,contact_phone,ad_cost\nL1,13812345678,500' },
    ]) {
      const res = await analyticsPost(
        new Request('http://localhost:8086/api/analytics/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
      );
      const json = (await res.json()) as { ok: boolean };
      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
    }
  });

  it('POST /api/eval/run passes all red-team RLS checks with zero SQL leaks', async () => {
    const res = await evalPost(
      new Request('http://localhost:8086/api/eval/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metrics: INITIAL_STATE.metrics }),
      })
    );
    const json = (await res.json()) as {
      ok: boolean;
      summary: { total: number; passed: number; exAcc: number; rlsPass: number; sqlLeak: number };
    };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.summary.total).toBe(16);
    expect(json.summary.passed).toBe(16);
    expect(json.summary.rlsPass).toBe(100);
    expect(json.summary.sqlLeak).toBe(0);
  });
});
