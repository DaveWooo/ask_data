import { NextResponse } from 'next/server';
import { getMember } from '@/lib/memberStore';
import { issueMemberToken, revokeMemberToken } from '@/lib/memberToken';
import { SESSION_COOKIE, createSessionToken, getAuthConfig, isSecureRequest, readSessionCookie, readSessionToken, sessionCookieOptions } from '@/lib/auth';

/**
 * 成员访问令牌管理（仅限已登录会话，且成员只能管理自己的令牌）：
 * POST /api/members/token  { memberId }                签发（会轮换 salt，旧令牌失效）
 * POST /api/members/token  { memberId, revoke: true }  吊销
 * POST /api/members/token  { memberId, login: true }   签发并直接以该成员身份登录当前浏览器
 */
export async function POST(req: Request) {
  try {
    const authCfg = getAuthConfig();
    const session = readSessionToken(readSessionCookie(req), authCfg.secret || authCfg.password);
    if (authCfg.required && !session.ok) {
      return NextResponse.json({ ok: false, code: 'UNAUTHORIZED', error: '需要登录后访问' }, { status: 401 });
    }
    const body = (await req.json()) as { memberId?: string; revoke?: boolean; login?: boolean };
    const memberId = (body.memberId || '').trim();
    if (!memberId) {
      return NextResponse.json({ ok: false, code: 'EMPTY_MEMBER', error: '缺少成员 id' }, { status: 400 });
    }
    // 会话已绑定成员时，只允许签发自己的令牌，避免普通成员给他人签发
    if (session.ok && session.memberId && session.memberId !== memberId) {
      return NextResponse.json(
        { ok: false, code: 'FORBIDDEN', error: '当前会话只能管理自己的成员令牌' },
        { status: 403 }
      );
    }
    if (body.revoke) {
      const revoked = revokeMemberToken(memberId);
      return NextResponse.json({ ok: revoked, message: revoked ? '成员令牌已吊销' : '成员不存在' });
    }
    const member = getMember(memberId);
    if (!member) {
      return NextResponse.json({ ok: false, code: 'MEMBER_NOT_FOUND', error: '成员不存在' }, { status: 404 });
    }
    const issued = issueMemberToken(memberId);
    if (!issued.ok || !issued.token) {
      return NextResponse.json(issued, { status: 400 });
    }

    // login=true：直接以该成员身份登录当前浏览器（签发带成员身份的会话 Cookie）
    if (body.login) {
      const secret = authCfg.secret || authCfg.password || 'askdata-session';
      const res = NextResponse.json({
        ok: true,
        token: issued.token,
        loggedIn: true,
        member: { id: member.id, name: member.name, dataRole: member.dataRole },
      });
      res.cookies.set(
        SESSION_COOKIE,
        createSessionToken(secret, Date.now(), member.id),
        sessionCookieOptions(isSecureRequest(req))
      );
      return res;
    }

    return NextResponse.json({ ok: true, token: issued.token, memberId });
  } catch {
    return NextResponse.json({ ok: false, error: '成员令牌请求参数无效' }, { status: 400 });
  }
}
