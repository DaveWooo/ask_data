import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearWorkbenchStore,
  deleteAgentById,
  deleteSkillById,
  getWorkbenchState,
} from '@/lib/workbenchStore';
import { POST as workbenchPost } from '@/app/api/workbench/route';

describe('v0.24.0: delete skill (auto-unmount) & delete agent flows', () => {
  beforeEach(() => {
    clearWorkbenchStore();
  });

  it('deleteSkillById deletes skill and unmounts it from all bound agents', () => {
    const before = getWorkbenchState();
    const target = before.skills.find((s) =>
      before.agents.some((a) => a.skills.includes(s.id))
    );
    expect(target).toBeDefined();

    const res = deleteSkillById(target!.id);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.unmountedAgents.length).toBeGreaterThan(0);
    }

    const after = getWorkbenchState();
    expect(after.skills.some((s) => s.id === target!.id)).toBe(false);
    expect(after.agents.some((a) => a.skills.includes(target!.id))).toBe(false);

    const missing = deleteSkillById('sk_not_exists');
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.code).toBe('NOT_FOUND');
  });

  it('deleteAgentById removes agent and returns NOT_FOUND when absent', () => {
    const before = getWorkbenchState();
    const target = before.agents[0];
    expect(target).toBeDefined();

    const res = deleteAgentById(target.id);
    expect(res.ok).toBe(true);
    expect(getWorkbenchState().agents.some((a) => a.id === target.id)).toBe(false);

    const missing = deleteAgentById('ag_not_exists');
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.code).toBe('NOT_FOUND');
  });

  it('POST /api/workbench supports delete_skill and delete_agent with 400/404 validation', async () => {
    const missingParam = await workbenchPost(
      new Request('http://localhost:8086/api/workbench', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_skill' }),
      })
    );
    expect(missingParam.status).toBe(400);

    const notFoundAgent = await workbenchPost(
      new Request('http://localhost:8086/api/workbench', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_agent', agentId: 'ag_none' }),
      })
    );
    expect(notFoundAgent.status).toBe(404);

    const before = getWorkbenchState();
    const skId = before.skills[0].id;
    const delSkillRes = await workbenchPost(
      new Request('http://localhost:8086/api/workbench', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_skill', skillId: skId }),
      })
    );
    expect(delSkillRes.status).toBe(200);
    const delSkillJson = (await delSkillRes.json()) as { ok: boolean; unmountedAgents: string[] };
    expect(delSkillJson.ok).toBe(true);
    expect(Array.isArray(delSkillJson.unmountedAgents)).toBe(true);

    const agId = getWorkbenchState().agents[0].id;
    const delAgentRes = await workbenchPost(
      new Request('http://localhost:8086/api/workbench', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_agent', agentId: agId }),
      })
    );
    expect(delAgentRes.status).toBe(200);
    expect(getWorkbenchState().agents.some((a) => a.id === agId)).toBe(false);
  });
});
