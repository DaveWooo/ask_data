import { beforeEach, describe, expect, it } from 'vitest';
import {
  GET as wbGet,
  PATCH as wbPatch,
  POST as wbPost,
} from '@/app/api/workbench/route';
import { GET as colGet, POST as colPost } from '@/app/api/collections/route';
import { POST as askPost } from '@/app/api/ask/route';
import { GET as skillGet, POST as skillPost } from '@/app/api/skills/assist/route';
import {
  buildMetaSchemaDdl,
  clearWorkbenchStore,
  computeEffectiveRemark,
  getWorkbenchState,
  patchWorkbenchState,
} from '@/lib/workbenchStore';

describe('v0.19.0 workbench persistence, metadata-aware /api/ask & skills lifecycle', () => {
  beforeEach(() => {
    clearWorkbenchStore();
  });

  it('persists workbench state, enforces 3-tier remarks, non-destructive resync, DDL builders & safe delete', async () => {
    // 1. Dual-engine DDL builders produce 5 tables each
    const mssqlDdl = buildMetaSchemaDdl('mssql');
    const mysqlDdl = buildMetaSchemaDdl('mysql');
    expect(mssqlDdl.length).toBe(5);
    expect(mysqlDdl.length).toBe(5);
    expect(mssqlDdl.some((s) => s.includes('dbo.askdata_metrics'))).toBe(true);
    expect(mysqlDdl.some((s) => s.includes('askdata_collections'))).toBe(true);

    // 2. 3-tier remark priority (人工 > 库注释 > AI) and 255-char cap
    expect(computeEffectiveRemark('人工说明', '库说明', 'AI说明')).toEqual({ remark: '人工说明', src: '人工' });
    expect(computeEffectiveRemark('', '库说明', 'AI说明')).toEqual({ remark: '库说明', src: '库注释' });
    expect(computeEffectiveRemark('', '', 'AI说明')).toEqual({ remark: 'AI说明', src: 'AI' });
    expect(computeEffectiveRemark('x'.repeat(300), 'db', 'ai').remark.length).toBe(255);

    // 3. PATCH /api/workbench persists metric open switches
    const cur = getWorkbenchState();
    const patchedMetrics = cur.metrics.map((m) =>
      m.code === 'lead_channel_roi' ? { ...m, status: 'published' as const, mgmtOpen: true } : m
    );
    const patchRes = await wbPatch(
      new Request('http://localhost:8086/api/workbench', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ metrics: patchedMetrics }),
      })
    );
    expect(patchRes.status).toBe(200);
    const getJson = (await (await wbGet()).json()) as {
      ok: boolean;
      state: { metrics: Array<{ code: string; mgmtOpen: boolean }> };
    };
    expect(getJson.ok).toBe(true);
    expect(getJson.state.metrics.find((m) => m.code === 'lead_channel_roi')?.mgmtOpen).toBe(true);

    // 4. Non-destructive single-table resync preserves manual remark, mask, hidden & aiIndex
    const resyncRes = await wbPost(
      new Request('http://localhost:8086/api/workbench', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resync_table',
          tableName: 'dws_crm_opp_funnel_wide',
          dbRemark: '来自 SQL Server MS_Description 的新表备注',
          fields: [
            {
              name: 'contact_phone',
              type: 'nvarchar(32)',
              semType: '实体',
              remark: '新库字段注释',
              src: '库注释',
              dbComment: '新库字段注释',
              aiIndex: false,
              indexedCnt: 0,
              mask: '未启用',
              hidden: false,
            },
            {
              name: 'new_sync_col',
              type: 'int',
              semType: '数值',
              remark: '新增物理字段',
              src: '库注释',
              dbComment: '新增物理字段',
              aiIndex: false,
              indexedCnt: 0,
              mask: '未启用',
              hidden: false,
            },
          ],
        }),
      })
    );
    const resyncJson = (await resyncRes.json()) as {
      ok: boolean;
      tableMeta: {
        remarkSrc: string;
        fields: Array<{ name: string; type: string; src: string; mask: string }>;
      };
    };
    expect(resyncRes.status).toBe(200);
    expect(resyncJson.ok).toBe(true);
    expect(resyncJson.tableMeta.remarkSrc).toBe('人工');
    const phoneField = resyncJson.tableMeta.fields.find((f) => f.name === 'contact_phone');
    expect(phoneField?.type).toBe('nvarchar(32)');
    expect(phoneField?.src).toBe('人工');
    expect(phoneField?.mask).toBe('手机号');
    expect(resyncJson.tableMeta.fields.some((f) => f.name === 'new_sync_col')).toBe(true);

    // 5. Safe datasource deletion returns 409 DATASOURCE_IN_USE when bound by an agent
    const delRes = await wbPost(
      new Request('http://localhost:8086/api/workbench', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_datasource', dsId: 'ds_mssql' }),
      })
    );
    const delJson = (await delRes.json()) as { ok: boolean; code: string };
    expect(delRes.status).toBe(409);
    expect(delJson.ok).toBe(false);
    expect(delJson.code).toBe('DATASOURCE_IN_USE');

    // 6. Collections API persists created collection items
    await colPost(
      new Request('http://localhost:8086/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create', name: '持久化测试采集表', engine: 'mysql' }),
      })
    );
    const colsJson = (await (await colGet()).json()) as { collections: Array<{ name: string }> };
    expect(colsJson.collections.some((c) => c.name === '持久化测试采集表')).toBe(true);
  });

  it('reads live workbench metadata, doc keywords, Value Index & agent capability switches in /api/ask', async () => {
    const st = getWorkbenchState();

    // Closing opp_win_rate for management immediately blocks /api/ask
    patchWorkbenchState({
      metrics: st.metrics.map((m) => (m.code === 'opp_win_rate' ? { ...m, mgmtOpen: false } : m)),
    });
    const blockedRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '华东大区上月成交率如何', role: 'management' }),
      })
    );
    const blockedJson = (await blockedRes.json()) as { blocked: boolean };
    expect(blockedJson.blocked).toBe(true);

    // Re-open, hide impl_cost, seed sampleValues & doc keyword, add capability test agents
    const oppMeta = st.tableMeta.dws_crm_opp_funnel_wide;
    patchWorkbenchState({
      metrics: st.metrics.map((m) => (m.code === 'opp_win_rate' ? { ...m, mgmtOpen: true } : m)),
      tableMeta: {
        ...st.tableMeta,
        dws_crm_opp_funnel_wide: {
          ...oppMeta,
          fields: oppMeta.fields.map((f) =>
            f.name === 'impl_cost'
              ? { ...f, hidden: true }
              : f.name === 'customer_name'
              ? { ...f, aiIndex: true, sampleValues: ['VIP尊享集团'] }
              : f
          ),
        },
      },
      docs: [
        {
          id: 'doc_polaris',
          title: '北极星转化口径手册',
          keywords: ['北极星转化'],
          content: '北极星转化以首单签约为准',
          updated: '2026-12-30',
        },
        ...st.docs,
      ],
      agents: [
        ...st.agents,
        {
          id: 'ag_no_chart',
          name: '无图直出助手',
          avatar: 'roi',
          desc: '关闭澄清与图表',
          owner: '林致远',
          updated: '刚刚',
          scopeLabel: '全部角色',
          isMine: true,
          sources: ['ds_mssql'],
          skills: [],
          domainKnowledge: '',
          preference: '',
          capabilities: { clarify: false, python: false, chart: false, zeroRow: true },
        },
        {
          id: 'ag_empty_ds',
          name: '未绑库助手',
          avatar: 'funnel',
          desc: '无数据源',
          owner: '林致远',
          updated: '刚刚',
          scopeLabel: '全部角色',
          isMine: true,
          sources: [],
          skills: [],
          domainKnowledge: '',
          preference: '',
          capabilities: { clarify: true, python: true, chart: true, zeroRow: true },
        },
      ],
    });

    // Hidden column skipped, sampleValue matched, doc keyword matched
    const metaRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '分析 VIP尊享集团 的北极星转化与赢单率趋势',
          role: 'analyst',
          agentId: 'a_funnel',
        }),
      })
    );
    const metaJson = (await metaRes.json()) as {
      blocked: boolean;
      metadataUsed: { columns: string[]; docs: string[]; valueMatches: string[] };
      chartSpec: { kind: string } | null;
      debugMeta: { hiddenSkipped: string[] };
    };
    expect(metaJson.blocked).toBe(false);
    expect(metaJson.metadataUsed.columns).not.toContain('impl_cost');
    expect(metaJson.debugMeta.hiddenSkipped).toContain('impl_cost');
    expect(metaJson.metadataUsed.valueMatches.some((v) => v.includes('VIP尊享集团'))).toBe(true);
    expect(metaJson.metadataUsed.docs).toContain('北极星转化口径手册');
    expect(metaJson.chartSpec).not.toBeNull();

    // clarify: true triggers options on vague question
    const clarifyRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '看看最近表现', role: 'analyst', agentId: 'a_funnel' }),
      })
    );
    const clarifyJson = (await clarifyRes.json()) as { needsClarification?: boolean; clarifyOptions?: string[] };
    expect(clarifyJson.needsClarification).toBe(true);
    expect((clarifyJson.clarifyOptions || []).length).toBeGreaterThanOrEqual(2);

    // clarify: false & chart: false runs with assumptionNote and chartSpec: null
    const noChartRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '看看最近表现', role: 'analyst', agentId: 'ag_no_chart' }),
      })
    );
    const noChartJson = (await noChartRes.json()) as {
      blocked: boolean;
      chartSpec: unknown;
      assumptionNote?: string;
    };
    expect(noChartJson.blocked).toBe(false);
    expect(noChartJson.chartSpec).toBeNull();
    expect(noChartJson.assumptionNote).toContain('用户澄清');

    // Empty datasource agent blocked cleanly
    const emptyRes = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '华东大区上月成交率如何', role: 'analyst', agentId: 'ag_empty_ds' }),
      })
    );
    const emptyJson = (await emptyRes.json()) as { blocked: boolean; code: string };
    expect(emptyJson.blocked).toBe(true);
    expect(emptyJson.code).toBe('AGENT_NO_DATASOURCE');
  });

  it('serves 11 official skill templates and enforces extraction sanitization & mounted-agent polishing', async () => {
    const tplJson = (await (await skillGet()).json()) as {
      ok: boolean;
      templates: Array<{ prompt: string }>;
    };
    expect(tplJson.ok).toBe(true);
    expect(tplJson.templates.length).toBe(11);
    expect(
      tplJson.templates.every((t) => (t.prompt.includes('## 用途') && t.prompt.includes('## 步骤')) || (t.prompt.startsWith('你是') && t.prompt.includes('1. **')))
    ).toBe(true);

    // Reject unbound chat extraction
    const badRes = await skillPost(
      new Request('http://localhost:8086/api/skills/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'extract_from_chat', question: '赢单率 26.8%' }),
      })
    );
    const badJson = (await badRes.json()) as { ok: boolean; code: string };
    expect(badRes.status).toBe(400);
    expect(badJson.code).toBe('CHAT_NOT_BOUND_TO_AGENT');

    // Bound chat extraction strips literal numbers, CN_EAST & u_1028
    const okRes = await skillPost(
      new Request('http://localhost:8086/api/skills/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'extract_from_chat',
          agentId: 'a_funnel',
          question: 'CN_EAST u_1028 上月赢单率 26.8% 金额 128万元',
          summary: '2026-11 华东大区下降 4.2pt',
        }),
      })
    );
    const okJson = (await okRes.json()) as { ok: boolean; skill: { id: string; prompt: string } };
    expect(okRes.status).toBe(200);
    expect(okJson.skill.prompt).not.toContain('26.8%');
    expect(okJson.skill.prompt).not.toContain('128万元');
    expect(okJson.skill.prompt).not.toContain('CN_EAST');
    expect(okJson.skill.prompt).not.toContain('u_1028');

    // Unmounted skill polish rejected
    const rejRes = await skillPost(
      new Request('http://localhost:8086/api/skills/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'polish_skill', skillId: okJson.skill.id, instruction: '补充同比提醒' }),
      })
    );
    const rejJson = (await rejRes.json()) as { ok: boolean; code: string };
    expect(rejRes.status).toBe(400);
    expect(rejJson.code).toBe('SKILL_NOT_MOUNTED');

    // Mount skill onto a_funnel and polish succeeds
    const st = getWorkbenchState();
    patchWorkbenchState({
      agents: st.agents.map((a) =>
        a.id === 'a_funnel' ? { ...a, skills: [...a.skills, okJson.skill.id] } : a
      ),
    });
    const polRes = await skillPost(
      new Request('http://localhost:8086/api/skills/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'polish_skill', skillId: okJson.skill.id, instruction: '补充同比提醒' }),
      })
    );
    const polJson = (await polRes.json()) as { ok: boolean; skill: { prompt: string } };
    expect(polRes.status).toBe(200);
    expect(polJson.ok).toBe(true);
    expect(polJson.skill.prompt).toContain('补充同比提醒');

    // Extract from dashboard strips numbers
    const dashRes = await skillPost(
      new Request('http://localhost:8086/api/skills/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'extract_from_dashboard',
          template: 'roi',
          widgetTitles: ['华东渠道 ROI 18.4%', 'Top3 转化漏斗'],
        }),
      })
    );
    const dashJson = (await dashRes.json()) as { ok: boolean; skill: { prompt: string } };
    expect(dashRes.status).toBe(200);
    expect(dashJson.ok).toBe(true);
    expect(dashJson.skill.prompt).not.toContain('18.4%');
  });
});
