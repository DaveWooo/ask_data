import { beforeEach, describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { extractViewDependencies } from '@/lib/dbConnector';
import { clearFileDatasets } from '@/lib/fileImport';
import { GET as filesGet, POST as filesPost } from '@/app/api/files/route';
import { POST as askPost } from '@/app/api/ask/route';
import { GET as shareGet } from '@/app/api/share/route';
import {
  clearWorkbenchStore,
  getWorkbenchState,
  patchWorkbenchState,
} from '@/lib/workbenchStore';
import { proxy } from '@/proxy';

describe('v0.20.0 Excel NL2SQL ask loop, SQL Server view lineage & public read-only share', () => {
  beforeEach(() => {
    clearWorkbenchStore();
    clearFileDatasets();
  });

  it('extracts SQL Server view table dependencies while ignoring comments and CTE aliases', () => {
    const sql = `
      /* multi-line comment FROM ignored_comment_tbl */
      -- single-line comment JOIN ignored_line_tbl
      WITH base_cte AS (
        SELECT opp_id, lead_id FROM [crm_dw].[dbo].[ods_crm_opportunity]
      ),
      stage_cte AS (
        SELECT opp_id FROM dbo.ods_crm_stage_history
      )
      SELECT b.opp_id
      FROM base_cte b
      JOIN stage_cte s ON b.opp_id = s.opp_id
      LEFT JOIN crm_dw.dbo.dim_channel c ON b.opp_id = c.channel_id;
    `;
    const deps = extractViewDependencies(sql);
    expect(deps).toContain('dbo.ods_crm_opportunity');
    expect(deps).toContain('dbo.ods_crm_stage_history');
    expect(deps).toContain('dbo.dim_channel');
    expect(deps).not.toContain('base_cte');
    expect(deps).not.toContain('stage_cte');
    expect(deps).not.toContain('ignored_comment_tbl');
    expect(deps).not.toContain('ignored_line_tbl');
  });

  it('imports 2-sheet sample .xlsx, runs real SQL via /api/ask, blocks hidden cols & strips SQL for non-analysts', async () => {
    // 1. Fetch built-in 2-sheet sample workbook
    const sampleRes = await filesGet(new Request('http://localhost:8086/api/files?sample=xlsx'));
    const sampleJson = (await sampleRes.json()) as {
      ok: boolean;
      fileName: string;
      format: 'xlsx';
      content: string;
    };
    expect(sampleRes.status).toBe(200);
    expect(sampleJson.ok).toBe(true);
    expect(sampleJson.content.length).toBeGreaterThan(100);

    // 2. Upload workbook into FileDataset registry
    const uploadRes = await filesPost(
      new Request('http://localhost:8086/api/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fileName: sampleJson.fileName,
          format: 'xlsx',
          content: sampleJson.content,
        }),
      })
    );
    const uploadJson = (await uploadRes.json()) as {
      ok: boolean;
      dataset: {
        id: string;
        tables: Array<{ name: string; rowCount: number }>;
        piiColumns: string[];
        schema: Array<{ dsId: string; remark: string; remarkSrc: '人工' | '库注释' | 'AI'; fields: Array<{ name: string; type: string; semType: string; remark: string; src: '人工' | '库注释' | 'AI'; aiIndex: boolean; indexedCnt: number; mask: '未启用' | '手机号' | '邮箱' | '人名' | '身份证号' | '银行卡号'; hidden: boolean }> }>;
      };
    };
    expect(uploadRes.status).toBe(200);
    expect(uploadJson.ok).toBe(true);
    expect(uploadJson.dataset.tables.length).toBe(2);
    expect(uploadJson.dataset.piiColumns).toContain('contact_phone');
    expect(uploadJson.dataset.piiColumns).toContain('contact_email');

    // 3. Query aggregation over opp_sample as management (SQL must be stripped)
    const aggRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '按 channel_name 汇总 opp_sample 的 amount_cny',
          role: 'management',
          fileDatasetId: uploadJson.dataset.id,
        }),
      })
    );
    const aggJson = (await aggRes.json()) as Record<string, unknown> & {
      blocked: boolean;
      columns: string[];
      data: { rows: Array<Array<string | number>> };
      chartSpec: { kind: string } | null;
      metadataUsed: { tables: string[] };
    };
    expect(aggRes.status).toBe(200);
    expect(aggJson.blocked).toBe(false);
    expect(aggJson.metadataUsed.tables[0]).toBe('opp_sample');
    expect(aggJson.columns).toContain('channel_name');
    expect(aggJson.data.rows.length).toBeGreaterThanOrEqual(3);
    expect(aggJson.chartSpec).not.toBeNull();
    expect('sql' in aggJson).toBe(false);
    expect('sourceTable' in aggJson).toBe(false);
    expect('debugMeta' in aggJson).toBe(false);

    // 4. Query detail rows as analyst & verify PII masking + SQL present
    const detRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '查看 opp_sample 明细',
          role: 'analyst',
          fileDatasetId: uploadJson.dataset.id,
        }),
      })
    );
    const detJson = (await detRes.json()) as {
      blocked: boolean;
      sql: string;
      columns: string[];
      data: { rows: Array<Array<string | number>> };
    };
    expect(detJson.blocked).toBe(false);
    expect(detJson.sql).not.toContain('*');
    const phoneIdx = detJson.columns.indexOf('contact_phone');
    expect(phoneIdx).toBeGreaterThanOrEqual(0);
    expect(String(detJson.data.rows[0][phoneIdx])).toContain('****');

    // 5. Mark amount_cny hidden in workbenchStore and confirm explicit ask is blocked
    const wb = getWorkbenchState();
    const oppSchema = uploadJson.dataset.schema[0];
    patchWorkbenchState({
      tableMeta: {
        ...wb.tableMeta,
        opp_sample: {
          ...oppSchema,
          fields: oppSchema.fields.map((f) => (f.name === 'amount_cny' ? { ...f, hidden: true } : f)),
        },
      },
    });
    const hidRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '查询 opp_sample 的 amount_cny',
          role: 'analyst',
          fileDatasetId: uploadJson.dataset.id,
        }),
      })
    );
    const hidJson = (await hidRes.json()) as { blocked: boolean; code: string };
    expect(hidJson.blocked).toBe(true);
    expect(hidJson.code).toBe('HIDDEN_COLUMN_BLOCKED');
  });

  it('enforces public share toggle on /api/share, strips SQL, and bypasses auth proxy for /share/* & /api/share', async () => {
    // 1. Disabled share link returns 404 SHARE_DISABLED
    const offRes = await shareGet(new Request('http://localhost:8086/api/share?id=c_winrate'));
    const offJson = (await offRes.json()) as { ok: boolean; code: string };
    expect(offRes.status).toBe(404);
    expect(offJson.code).toBe('SHARE_DISABLED');

    // 2. Enable publicShareLinks for c_winrate with a chat containing sensitive fields
    patchWorkbenchState({
      publicShareLinks: { c_winrate: true, dashboard: true },
      sharedChats: {
        c_winrate: {
          id: 'c_winrate',
          title: '赢单率分析',
          question: '华东大区赢单率如何',
          metricCode: 'opp_win_rate',
          latency: '0.8s',
          chart: 'win_rate',
          savedTableId: null,
          addedToDash: false,
          summary: '已脱敏结论',
          feedback: null,
          ...({ sql: 'SELECT secret FROM internal_tbl', debugMeta: { leak: true } } as Record<string, unknown>),
        },
      },
    });

    const onRes = await shareGet(new Request('http://localhost:8086/api/share?id=c_winrate'));
    const onJson = (await onRes.json()) as { ok: boolean; kind: string; chat: Record<string, unknown> };
    expect(onRes.status).toBe(200);
    expect(onJson.ok).toBe(true);
    expect(onJson.kind).toBe('chat');
    expect('sql' in onJson.chat).toBe(false);
    expect('debugMeta' in onJson.chat).toBe(false);

    // 3. Dashboard share returns ok
    const dashRes = await shareGet(new Request('http://localhost:8086/api/share?id=dashboard'));
    expect(dashRes.status).toBe(200);

    // 4. Auth proxy permits /share/* and /api/share without session cookie even when password is set
    const prevPw = process.env.ASKDATA_ACCESS_PASSWORD;
    process.env.ASKDATA_ACCESS_PASSWORD = 'test-password-123';
    try {
      for (const path of ['/share/c_winrate', '/api/share']) {
        const pRes = proxy(new NextRequest(`http://localhost:8086${path}`));
        expect(pRes.status).not.toBe(401);
        expect(pRes.status).not.toBe(307);
      }
    } finally {
      if (prevPw === undefined) delete process.env.ASKDATA_ACCESS_PASSWORD;
      else process.env.ASKDATA_ACCESS_PASSWORD = prevPw;
    }
  });
});
