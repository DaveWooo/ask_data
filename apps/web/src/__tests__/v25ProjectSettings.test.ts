import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearWorkbenchStore,
  createProjectInviteLink,
  getProjectSettings,
  revokeProjectInviteLink,
  updateProjectSettings,
} from '@/lib/workbenchStore';
import { getBreadcrumbSegments } from '@/lib/navigation';
import { GET as settingsGet, PATCH as settingsPatch, POST as settingsPost } from '@/app/api/project/settings/route';

describe('v0.25.0: project settings persistence, invites, discovery & safe project delete', () => {
  beforeEach(() => {
    clearWorkbenchStore();
  });

  it('persists project name, discovery toggle, and invite link lifecycle', () => {
    const initial = getProjectSettings();
    expect(initial.name).toBe('CRM 增长分析');
    expect(initial.allowDiscovery).toBe(false);

    const updated = updateProjectSettings({ name: '华东销售智能体项目', allowDiscovery: true });
    expect(updated.name).toBe('华东销售智能体项目');
    expect(updated.allowDiscovery).toBe(true);

    const inv = createProjectInviteLink({ projRole: '成员', dataRole: '管理层（仅已开放指标）' });
    expect(inv.status).toBe('active');
    expect(getProjectSettings().inviteLinks.length).toBe(1);

    const rev = revokeProjectInviteLink(inv.id);
    expect(rev.ok).toBe(true);
    expect(getProjectSettings().inviteLinks[0].status).toBe('revoked');

    const badRev = revokeProjectInviteLink('inv_missing');
    expect(badRev.ok).toBe(false);
  });

  it('supports GET/PATCH/POST /api/project/settings and guards delete_project confirmation name', async () => {
    const getRes = await settingsGet();
    const getJson = (await getRes.json()) as { ok: boolean; settings: { name: string } };
    expect(getJson.ok).toBe(true);
    expect(getJson.settings.name).toBe('CRM 增长分析');

    const patchRes = await settingsPatch(
      new Request('http://localhost:8086/api/project/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'CRM 增长中心', allowDiscovery: true }),
      })
    );
    const patchJson = (await patchRes.json()) as { ok: boolean; settings: { name: string; allowDiscovery: boolean } };
    expect(patchJson.ok).toBe(true);
    expect(patchJson.settings.name).toBe('CRM 增长中心');
    expect(patchJson.settings.allowDiscovery).toBe(true);

    const createInvRes = await settingsPost(
      new Request('http://localhost:8086/api/project/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'create_invite', projRole: '管理员', dataRole: '数据分析师' }),
      })
    );
    expect(createInvRes.status).toBe(200);

    const badDelete = await settingsPost(
      new Request('http://localhost:8086/api/project/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_project', confirmName: '错误名称' }),
      })
    );
    expect(badDelete.status).toBe(400);

    const okDelete = await settingsPost(
      new Request('http://localhost:8086/api/project/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_project', confirmName: 'CRM 增长中心' }),
      })
    );
    expect(okDelete.status).toBe(200);
    expect(getProjectSettings().name).toBe('CRM 增长分析');
  });

  it('registers /settings/project breadcrumb in navigation', () => {
    const segs = getBreadcrumbSegments('/settings/project');
    expect(segs.some((s) => s.label === '项目设置')).toBe(true);
  });
});
