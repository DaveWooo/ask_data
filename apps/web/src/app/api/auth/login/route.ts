import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  createSessionToken,
  getAuthConfig,
  isSecureRequest,
  sessionCookieOptions,
  verifyPassword,
} from '@/lib/auth';
import { getMember } from '@/lib/memberStore';
import { verifyMemberToken } from '@/lib/memberToken';

/**
 * POST /api/auth/login —— 支持两种登录凭据：
 * 1. 成员令牌（memberToken）：以该成员身份签发会话，会话内携带成员 id（服务端不可伪造）
 * 2. 共享访问口令（password）：以项目管理员身份进入，不绑定具体成员
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { password?: string; memberToken?: string };
    const cfg = getAuthConfig();

    if (body.memberToken) {
      const tokenCheck = verifyMemberToken(body.memberToken);
      if (!tokenCheck.ok) {
        return NextResponse.json(
          { ok: false, code: tokenCheck.code || 'INVALID_MEMBER_TOKEN', error: tokenCheck.error || '成员令牌无效或已过期' },
          { status: 401 }
        );
      }
      const member = getMember(tokenCheck.memberId!);
      if (!member) {
        return NextResponse.json(
          { ok: false, code: 'MEMBER_NOT_FOUND', error: '成员不存在或已被删除' },
          { status: 401 }
        );
      }
      const res = NextResponse.json({ ok: true, required: cfg.required, member: { id: member.id, name: member.name, dataRole: member.dataRole } });
      res.cookies.set(
        SESSION_COOKIE,
        createSessionToken(cfg.secret || cfg.password || 'askdata-session', Date.now(), member.id),
        sessionCookieOptions(isSecureRequest(req))
      );
      return res;
    }

    if (!cfg.required) {
      return NextResponse.json({ ok: true, required: false, message: '当前部署未设置访问口令' });
    }
    if (!verifyPassword(body.password || '', cfg.password)) {
      return NextResponse.json(
        { ok: false, required: true, code: 'INVALID_PASSWORD', error: '访问口令或成员令牌不正确' },
        { status: 401 }
      );
    }
    const res = NextResponse.json({ ok: true, required: true });
    res.cookies.set(SESSION_COOKIE, createSessionToken(cfg.secret), sessionCookieOptions(isSecureRequest(req)));
    return res;
  } catch {
    return NextResponse.json({ ok: false, error: '登录请求参数无效' }, { status: 400 });
  }
}
