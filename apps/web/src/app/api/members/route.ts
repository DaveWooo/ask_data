import { NextResponse } from 'next/server';
import {
  deleteMember,
  listMembers,
  resetMembers,
  resolveMemberRls,
  upsertMember,
} from '@/lib/memberStore';

/**
 * 成员与角色变量接口（对齐 AskTable「成员与角色」）。
 * GET    /api/members                 列出成员（含缺失变量与变量文本）
 * GET    /api/members?id=             解析该成员的行级过滤取值（缺失返回 MEMBER_ROLE_VARIABLES_MISSING）
 * POST   /api/members                 新建或更新成员（变量值规整为数组）
 * DELETE /api/members?id=             删除成员
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id');
  if (id) {
    const decision = resolveMemberRls(id);
    return NextResponse.json(
      { ok: decision.ok, decision },
      { status: decision.ok ? 200 : decision.code === 'MEMBER_NOT_FOUND' ? 404 : 400 }
    );
  }
  const members = listMembers();
  return NextResponse.json({ ok: true, members, total: members.length });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      id?: string;
      name?: string;
      dept?: string;
      projRole?: string;
      dataRole?: string;
      variables?: Record<string, unknown>;
      reset?: boolean;
    };
    if (body.reset) {
      resetMembers();
      return NextResponse.json({ ok: true, reset: true, members: listMembers() });
    }
    const res = upsertMember({
      id: body.id,
      name: body.name,
      dept: body.dept,
      projRole: body.projRole,
      dataRole: body.dataRole,
      variables: body.variables,
    });
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, error: '成员请求参数无效' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id') || '';
  if (!id) return NextResponse.json({ ok: false, error: '缺少成员 id' }, { status: 400 });
  const deleted = deleteMember(id);
  return NextResponse.json({ ok: deleted, message: deleted ? '已删除成员' : '成员不存在' });
}
