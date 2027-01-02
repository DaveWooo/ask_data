import { NextResponse } from 'next/server';
import {
  deleteAgentById,
  deleteDatasourceSafely,
  deleteSkillById,
  getWorkbenchState,
  mergeResyncedTableMeta,
  patchWorkbenchState,
  resetWorkbenchState,
  type WorkbenchState,
} from '@/lib/workbenchStore';
import type { FieldMeta } from '@/types/askdata';

export async function GET() {
  return NextResponse.json({
    ok: true,
    state: getWorkbenchState(),
    persistEnabled: process.env.ASKDATA_PERSIST !== 'off',
  });
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as Partial<WorkbenchState>;
    const state = patchWorkbenchState(body);
    return NextResponse.json({ ok: true, state });
  } catch {
    return NextResponse.json({ ok: false, error: '无效的工作台更新载荷' }, { status: 400 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: 'reset' | 'delete_datasource' | 'delete_skill' | 'delete_agent' | 'resync_table';
      dsId?: string;
      skillId?: string;
      agentId?: string;
      tableName?: string;
      fields?: FieldMeta[];
      dbRemark?: string;
    };

    if (body.action === 'reset') {
      const state = resetWorkbenchState();
      return NextResponse.json({ ok: true, state });
    }

    if (body.action === 'delete_datasource') {
      if (!body.dsId) {
        return NextResponse.json({ ok: false, error: '缺少 dsId 参数' }, { status: 400 });
      }
      const res = deleteDatasourceSafely(body.dsId);
      if (!res.ok) {
        const status = res.code === 'DATASOURCE_IN_USE' ? 409 : 404;
        return NextResponse.json(res, { status });
      }
      return NextResponse.json({ ok: true, state: getWorkbenchState() });
    }

    if (body.action === 'delete_skill') {
      if (!body.skillId) {
        return NextResponse.json({ ok: false, error: '缺少 skillId 参数' }, { status: 400 });
      }
      const res = deleteSkillById(body.skillId);
      if (!res.ok) {
        return NextResponse.json(res, { status: 404 });
      }
      return NextResponse.json({ ok: true, unmountedAgents: res.unmountedAgents, state: getWorkbenchState() });
    }

    if (body.action === 'delete_agent') {
      if (!body.agentId) {
        return NextResponse.json({ ok: false, error: '缺少 agentId 参数' }, { status: 400 });
      }
      const res = deleteAgentById(body.agentId);
      if (!res.ok) {
        return NextResponse.json(res, { status: 404 });
      }
      return NextResponse.json({ ok: true, state: getWorkbenchState() });
    }

    if (body.action === 'resync_table') {
      const tbl = (body.tableName || '').trim();
      const state = getWorkbenchState();
      const existing = state.tableMeta[tbl];
      if (!tbl || !existing) {
        return NextResponse.json({ ok: false, error: '未找到指定表元数据' }, { status: 404 });
      }
      const merged = mergeResyncedTableMeta(
        existing,
        Array.isArray(body.fields) ? body.fields : existing.fields,
        body.dbRemark
      );
      const next = patchWorkbenchState({
        tableMeta: { ...state.tableMeta, [tbl]: merged },
      });
      return NextResponse.json({
        ok: true,
        tableMeta: merged,
        state: next,
        message: `已完成「${tbl}」无损重同步（已保留人工备注、脱敏与隐藏配置）`,
      });
    }

    return NextResponse.json({ ok: false, error: '不支持的工作台操作' }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: '工作台操作失败' }, { status: 400 });
  }
}
