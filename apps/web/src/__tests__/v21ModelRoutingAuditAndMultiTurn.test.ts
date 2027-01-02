import { beforeEach, describe, expect, it } from 'vitest';
import { liveProbeModelGateway } from '@/lib/modelGateway';
import { chatCompletion } from '@/lib/llmClient';
import { buildPrompt } from '@/lib/nl2sql';
import {
  appendAuditLog,
  clearWorkbenchStore,
  getWorkbenchState,
  patchWorkbenchState,
  resolveActiveModelSlot,
} from '@/lib/workbenchStore';
import { POST as askPost } from '@/app/api/ask/route';

describe('v0.21.0: model routing, live probe, audit logs, and multi-turn history', () => {
  beforeEach(() => {
    clearWorkbenchStore();
  });

  it('liveProbeModelGateway probes OpenAI and Anthropic endpoints with live HTTP results', async () => {
    let capturedUrl = '';
    let capturedHeaders: Record<string, string> = {};
    const openAiFetch: typeof fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = (init?.headers || {}) as Record<string, string>;
      return new Response(JSON.stringify({ data: [{ id: 'deepseek-chat' }] }), { status: 200 });
    };

    const oaiRes = await liveProbeModelGateway(
      {
        modelId: 'deepseek-chat',
        protocol: 'OpenAI',
        baseUrl: 'https://api.deepseek.com/v1/',
        privacyMode: 'metadata_only',
      },
      { apiKey: 'sk-test-123', fetchImpl: openAiFetch }
    );
    expect(oaiRes.ok).toBe(true);
    expect(oaiRes.mode).toBe('live');
    expect(capturedUrl).toBe('https://api.deepseek.com/v1/models');
    expect(capturedHeaders.Authorization).toBe('Bearer sk-test-123');

    const anthropicFetch: typeof fetch = async (url, init) => {
      capturedUrl = String(url);
      capturedHeaders = (init?.headers || {}) as Record<string, string>;
      return new Response(JSON.stringify({ content: [{ type: 'text', text: 'ok' }] }), { status: 200 });
    };
    const antRes = await liveProbeModelGateway(
      {
        modelId: 'claude-sonnet-4-20250514',
        protocol: 'Anthropic',
        baseUrl: 'https://api.anthropic.com/v1',
      },
      { apiKey: 'ant-key', fetchImpl: anthropicFetch }
    );
    expect(antRes.ok).toBe(true);
    expect(antRes.mode).toBe('live');
    expect(capturedUrl).toBe('https://api.anthropic.com/v1/messages');
    expect(capturedHeaders['x-api-key']).toBe('ant-key');
    expect(capturedHeaders['anthropic-version']).toBe('2023-06-01');

    const authFailFetch: typeof fetch = async () => new Response('unauthorized', { status: 401 });
    const authRes = await liveProbeModelGateway(
      {
        modelId: 'deepseek-chat',
        protocol: 'OpenAI',
        baseUrl: 'https://api.deepseek.com/v1',
      },
      { fetchImpl: authFailFetch }
    );
    expect(authRes.ok).toBe(true);
    expect(authRes.mode).toBe('live');
    expect(authRes.message).toContain('401');

    const errFetch: typeof fetch = async () => {
      throw new Error('ECONNREFUSED');
    };
    const errRes = await liveProbeModelGateway(
      {
        modelId: 'deepseek-chat',
        protocol: 'OpenAI',
        baseUrl: 'https://internal.example/v1',
      },
      { fetchImpl: errFetch }
    );
    expect(errRes.ok).toBe(false);
    expect(errRes.mode).toBe('live');
    expect(errRes.message).toContain('ECONNREFUSED');
  });

  it('chatCompletion supports Anthropic /messages payload and response format', async () => {
    let sentBody: Record<string, unknown> = {};
    let sentUrl = '';
    const mockFetch: typeof fetch = async (url, init) => {
      sentUrl = String(url);
      sentBody = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({ content: [{ type: 'text', text: '华东大区赢单率稳步回升。' }] }),
        { status: 200 }
      );
    };

    const res = await chatCompletion(
      [
        { role: 'system', content: '你只能基于摘要作答。' },
        { role: 'user', content: '上个月赢单率怎么样？' },
      ],
      { fetchImpl: mockFetch, model: 'claude-test' },
      {
        protocol: 'Anthropic',
        baseUrl: 'https://api.anthropic.com/v1',
        apiKey: 'sk-ant',
        model: 'claude-test',
        maxRetries: 0,
      }
    );
    expect(res.ok).toBe(true);
    expect(res.content).toBe('华东大区赢单率稳步回升。');
    expect(sentUrl).toBe('https://api.anthropic.com/v1/messages');
    expect(sentBody.system).toBe('你只能基于摘要作答。');
    expect(Array.isArray(sentBody.messages)).toBe(true);
    expect((sentBody.messages as Array<{ role: string }>).every((m) => m.role !== 'system')).toBe(true);
  });

  it('resolves active model slot and records rolling audit logs in workbenchStore', () => {
    const initial = getWorkbenchState();
    expect(initial.modelGroups && initial.modelGroups.length > 0).toBe(true);
    const first = initial.modelGroups![0];
    const updatedGroups = initial.modelGroups!.map((g) => ({
      ...g,
      isDefault: g.id === first.id,
      routes: { ...g.routes, omni: first.models[0].id },
    }));
    patchWorkbenchState({ modelGroups: updatedGroups });

    const slot = resolveActiveModelSlot('omni');
    expect(slot).not.toBeNull();
    expect(slot?.modelId).toBe(first.models[0].id);

    const beforeCount = getWorkbenchState().auditLogs.length;
    appendAuditLog({
      id: 'aud_test_1',
      time: '2027-01-02 12:00:00',
      user: '分析师',
      role: '数据分析师 [全部数据]',
      question: '测试审计日志写入',
      status: 'success',
      latency: '0.50s',
      steps: [{ name: '测试步骤', ms: '10ms', detail: 'ok' }],
    });
    const after = getWorkbenchState().auditLogs;
    expect(after.length).toBe(beforeCount + 1);
    expect(after[0].id).toBe('aud_test_1');
  });

  it('buildPrompt injects bounded multi-turn conversation history (max 6 turns)', () => {
    const history = Array.from({ length: 8 }, (_, idx) => ({
      role: (idx % 2 === 0 ? 'user' : 'assistant') as 'user' | 'assistant',
      content: `TURN_${idx + 1}_CONTENT`,
    }));
    const prompt = buildPrompt({
      question: '按渠道拆解一下',
      dialect: 'tsql',
      role: 'analyst',
      tables: [
        {
          fullName: 'crm_dw.dbo.dws_crm_opp_funnel_wide',
          name: 'dws_crm_opp_funnel_wide',
          columns: [{ name: 'region_code', type: 'varchar' }],
        },
      ],
      history,
    });
    expect(prompt).toContain('当前对话上下文');
    expect(prompt).not.toContain('TURN_1_CONTENT');
    expect(prompt).not.toContain('TURN_2_CONTENT');
    expect(prompt).toContain('TURN_3_CONTENT');
    expect(prompt).toContain('TURN_8_CONTENT');
  });

  it('/api/ask records server audit log and exposes routedSlot only to analysts', async () => {
    const beforeLen = getWorkbenchState().auditLogs.length;
    const analystReq = new Request('http://localhost:8086/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: '各渠道线索 ROI 对比',
        role: 'analyst',
        thinkMode: 'deep',
        metricCode: 'lead_channel_roi',
        metricName: '线索渠道 ROI',
      }),
    });
    const analystRes = await askPost(analystReq);
    const analystJson = (await analystRes.json()) as {
      debugMeta?: { routedSlot?: string; routedModelId?: string };
    };
    expect(analystJson.debugMeta?.routedSlot).toBe('agent');
    expect(getWorkbenchState().auditLogs.length).toBe(beforeLen + 1);
    expect(getWorkbenchState().auditLogs[0].question).toBe('各渠道线索 ROI 对比');

    const mgmtReq = new Request('http://localhost:8086/api/ask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: '各渠道线索 ROI 对比',
        role: 'management',
        metricCode: 'lead_channel_roi',
        metricName: '线索渠道 ROI',
      }),
    });
    const mgmtRes = await askPost(mgmtReq);
    const mgmtJson = (await mgmtRes.json()) as { sql?: string; debugMeta?: unknown };
    expect(mgmtJson.sql).toBeUndefined();
    expect(mgmtJson.debugMeta).toBeUndefined();
    expect(getWorkbenchState().auditLogs.length).toBe(beforeLen + 2);
  });
});
