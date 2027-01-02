import { NextResponse } from 'next/server';
import {
  createProjectInviteLink,
  getProjectSettings,
  resetWorkbenchState,
  resolveProjectJoinRequest,
  revokeProjectInviteLink,
  updateProjectSettings,
} from '@/lib/workbenchStore';

export async function GET() {
  return NextResponse.json({
    ok: true,
    settings: getProjectSettings(),
  });
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      allowDiscovery?: boolean;
    };
    const settings = updateProjectSettings(body);
    return NextResponse.json({ ok: true, settings });
  } catch {
    return NextResponse.json({ ok: false, error: '无效的项目设置参数' }, { status: 400 });
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: 'create_invite' | 'revoke_invite' | 'resolve_request' | 'delete_project';
      projRole?: string;
      dataRole?: string;
      inviteId?: string;
      requestId?: string;
      decision?: 'approve' | 'reject';
      confirmName?: string;
    };

    if (body.action === 'create_invite') {
      const invite = createProjectInviteLink({
        projRole: body.projRole || '成员',
        dataRole: body.dataRole || '管理层（仅已开放指标）',
      });
      return NextResponse.json({ ok: true, invite, settings: getProjectSettings() });
    }

    if (body.action === 'revoke_invite') {
      if (!body.inviteId) {
        return NextResponse.json({ ok: false, error: '缺少 inviteId 参数' }, { status: 400 });
      }
      const res = revokeProjectInviteLink(body.inviteId);
      if (!res.ok) return NextResponse.json(res, { status: 404 });
      return NextResponse.json({ ok: true, settings: getProjectSettings() });
    }

    if (body.action === 'resolve_request') {
      if (!body.requestId || (body.decision !== 'approve' && body.decision !== 'reject')) {
        return NextResponse.json({ ok: false, error: '缺少有效的 requestId 或 decision' }, { status: 400 });
      }
      const res = resolveProjectJoinRequest(body.requestId, body.decision);
      if (!res.ok) return NextResponse.json(res, { status: 404 });
      return NextResponse.json({ ok: true, settings: getProjectSettings() });
    }

    if (body.action === 'delete_project') {
      const current = getProjectSettings();
      if ((body.confirmName || '').trim() !== current.name.trim()) {
        return NextResponse.json(
          { ok: false, code: 'CONFIRM_NAME_MISMATCH', error: '输入的项目名称与当前项目不一致，已取消删除' },
          { status: 400 }
        );
      }
      resetWorkbenchState();
      return NextResponse.json({ ok: true, settings: getProjectSettings(), message: '项目数据已重置' });
    }

    return NextResponse.json({ ok: false, error: '不支持的项目设置操作' }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: '项目设置操作失败' }, { status: 400 });
  }
}
