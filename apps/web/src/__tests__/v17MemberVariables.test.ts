import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  getMember,
  listMembers,
  missingVarsFor,
  resetMembers,
  resolveMemberRls,
  roleFromDataRole,
  upsertMember,
  deleteMember,
} from '@/lib/memberStore';
import { GET as membersGet, POST as membersPost, DELETE as membersDelete } from '@/app/api/members/route';
import { POST as askPost } from '@/app/api/ask/route';
import { POST as generatePost } from '@/app/api/sql/generate/route';
import { clearConnections, registerConnection } from '@/lib/connectionStore';
import { clearSemanticStore } from '@/lib/semanticStore';
import { clearFileDatasets } from '@/lib/fileImport';

const TABLE = {
  fullName: 'crm_dw.dbo.dws_crm_opp_funnel_wide',
  name: 'dws_crm_opp_funnel_wide',
  remark: '商机漏斗宽表',
  columns: [
    { name: 'region_code', type: 'varchar', remark: '大区' },
    { name: 'channel_name', type: 'varchar', remark: '渠道' },
    { name: 'owner_user_id', type: 'varchar', remark: '负责人' },
    { name: 'opp_id', type: 'varchar', remark: '商机' },
  ],
};

const prevPersist = process.env.ASKDATA_PERSIST;

beforeEach(() => {
  process.env.ASKDATA_PERSIST = 'off';
  resetMembers();
  clearConnections();
  clearSemanticStore();
  clearFileDatasets();
});

afterEach(() => {
  if (prevPersist === undefined) delete process.env.ASKDATA_PERSIST;
  else process.env.ASKDATA_PERSIST = prevPersist;
});

describe('成员角色变量存储', () => {
  it('seeds built-in members and reports missing variables per data role', () => {
    const members = listMembers();
    expect(members.length).toBeGreaterThanOrEqual(4);
    const zhou = members.find((m) => m.id === 'u_4');
    expect(zhou?.dataRole).toBe('管理层');
    expect(zhou?.missing).toBe(true);
    expect(zhou?.missingVars).toEqual(['region']);
    const li = members.find((m) => m.id === 'u_3');
    expect(li?.missing).toBe(false);
    expect(li?.varsLabel).toContain('user_id = u_1028');
    // 分析师不需要变量
    expect(missingVarsFor({ dataRole: '数据分析师', variables: {} })).toEqual([]);
  });

  it('maps data roles to internal roles', () => {
    expect(roleFromDataRole('管理层')).toBe('management');
    expect(roleFromDataRole('执行层')).toBe('execution');
    expect(roleFromDataRole('数据分析师')).toBe('analyst');
    expect(roleFromDataRole('未知')).toBe('analyst');
  });

  it('upserts members and resolves RLS values from variables', () => {
    const created = upsertMember({
      id: 'u_new',
      name: '新成员',
      dept: '华南',
      projRole: '项目成员 (MEMBER)',
      dataRole: '管理层',
      variables: { region: 'CN_SOUTH' },
    });
    expect(created.ok).toBe(true);
    expect(getMember('u_new')?.variables.region).toEqual(['CN_SOUTH']);
    const decision = resolveMemberRls('u_new');
    expect(decision.ok).toBe(true);
    expect(decision.role).toBe('management');
    expect(decision.rlsValue).toBe('CN_SOUTH');

    // 缺变量时给出明确错误码
    const noVar = resolveMemberRls('u_4');
    expect(noVar.ok).toBe(false);
    expect(noVar.code).toBe('MEMBER_ROLE_VARIABLES_MISSING');
    expect(noVar.missingVars).toEqual(['region']);

    expect(resolveMemberRls('missing_member').code).toBe('MEMBER_NOT_FOUND');
    expect(deleteMember('u_new')).toBe(true);
    expect(deleteMember('u_new')).toBe(false);
  });

  it('handles multi-value variables and rejects empty names', () => {
    const multi = upsertMember({
      id: 'u_multi',
      name: '多区域经理',
      dataRole: '管理层',
      variables: { region: ['CN_EAST', 'CN_SOUTH'] },
    });
    expect(multi.ok).toBe(true);
    expect(getMember('u_multi')?.variables.region).toEqual(['CN_EAST', 'CN_SOUTH']);
    expect(resolveMemberRls('u_multi').rlsValue).toBe('CN_EAST');
    expect(upsertMember({ id: 'u_empty', name: '   ' }).code).toBe('EMPTY_NAME');
  });

  it('exposes members API filter resolution and reset', async () => {
    const list = await membersGet(new Request('http://localhost:8086/api/members'));
    const listJson = (await list.json()) as { ok: boolean; total: number; members: Array<{ id: string }> };
    expect(listJson.ok).toBe(true);
    expect(listJson.total).toBeGreaterThanOrEqual(4);

    const resolved = await membersGet(new Request('http://localhost:8086/api/members?id=u_2'));
    const resolvedJson = (await resolved.json()) as { ok: boolean; decision: { rlsValue: string } };
    expect(resolvedJson.ok).toBe(true);
    expect(resolvedJson.decision.rlsValue).toBe('CN_EAST');

    const missing = await membersGet(new Request('http://localhost:8086/api/members?id=u_4'));
    expect(missing.status).toBe(400);
    const missingJson = (await missing.json()) as { decision: { code: string } };
    expect(missingJson.decision.code).toBe('MEMBER_ROLE_VARIABLES_MISSING');

    const updated = await membersPost(
      new Request('http://localhost:8086/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: 'u_4', variables: { region: ['CN_SOUTH'] } }),
      })
    );
    expect(((await updated.json()) as { ok: boolean }).ok).toBe(true);
    expect(resolveMemberRls('u_4').ok).toBe(true);

    const del = await membersDelete(new Request('http://localhost:8086/api/members?id=u_4', { method: 'DELETE' }));
    expect(((await del.json()) as { ok: boolean }).ok).toBe(true);

    const reset = await membersPost(
      new Request('http://localhost:8086/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reset: true }),
      })
    );
    expect(((await reset.json()) as { ok: boolean }).ok).toBe(true);
    expect(listMembers().length).toBeGreaterThanOrEqual(4);
  });
});

describe('成员变量参与 /api/ask 的 RLS 决策', () => {
  it('blocks restricted members missing required variables with MEMBER_ROLE_VARIABLES_MISSING', async () => {
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '查一下上月赢单率',
          memberId: 'u_4',
          role: 'analyst',
        }),
      })
    );
    const json = (await res.json()) as { blocked: boolean; code?: string };
    expect(json.blocked).toBe(true);
    expect(json.code).toBe('MEMBER_ROLE_VARIABLES_MISSING');
  });

  it('overrides client role with the member data role', async () => {
    // u_2 是管理层（mgmtOpen 指标才可查）；客户端谎称 analyst 也不能拿到全量调试视图
    const conn = registerConnection({
      engine: 'mssql',
      host: '127.0.0.1',
      port: 1,
      user: 'ro',
      password: 'pw',
      databases: ['crm_dw'],
    });
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '按大区统计商机数',
          role: 'analyst',
          memberId: 'u_2',
          connectionId: conn.id,
          tables: [TABLE],
        }),
      })
    );
    const json = (await res.json()) as { blocked: boolean; code?: string; traceSteps?: Array<{ detail: string }> };
    // 由于数据库不可达，live 链路会失败，但不应放行成分析师全量结果
    const scopeText = JSON.stringify(json);
    expect(json.blocked).toBe(true);
    expect(scopeText).not.toContain('分析师全量调试模式');
  });

  it('returns MEMBER_NOT_FOUND for unknown member id', async () => {
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '赢单率', memberId: 'u_does_not_exist' }),
      })
    );
    const json = (await res.json()) as { blocked: boolean; code?: string };
    expect(json.blocked).toBe(true);
    expect(json.code).toBe('MEMBER_NOT_FOUND');
  });

  it('passes member variables into NL2SQL generation route', async () => {
    const res = await generatePost(
      new Request('http://localhost:8086/api/sql/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '按大区统计商机数',
          dialect: 'tsql',
          role: 'analyst',
          memberId: 'u_2',
          tables: [TABLE],
        }),
      })
    );
    const json = (await res.json()) as { ok: boolean; sql?: string };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.sql).toBeTruthy();

    const missing = await generatePost(
      new Request('http://localhost:8086/api/sql/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '按大区统计商机数',
          dialect: 'tsql',
          memberId: 'u_4',
          tables: [TABLE],
        }),
      })
    );
    expect(missing.status).toBe(400);
    expect(((await missing.json()) as { code?: string }).code).toBe('MEMBER_ROLE_VARIABLES_MISSING');
  });
});


describe('项目导出与导入包含成员角色变量', () => {
  it('exports members with variables and imports them as new member records', async () => {
    const { buildProjectExport, importProjectBundle } = await import('@/lib/projectExport');
    const bundle = buildProjectExport('crm');
    expect(bundle.members.length).toBeGreaterThanOrEqual(4);
    const mgr = bundle.members.find((m) => m.dataRole === '管理层');
    expect(mgr?.variables.region).toBeTruthy();

    const before = listMembers().length;
    const res = importProjectBundle(bundle);
    expect(res.ok).toBe(true);
    expect(res.imported.members).toBeGreaterThanOrEqual(4);
    expect(listMembers().length).toBeGreaterThan(before + 3);
    // 导入的成员拥有独立的 id，原成员不被覆盖
    expect(getMember('u_1')).toBeTruthy();
  });
});
