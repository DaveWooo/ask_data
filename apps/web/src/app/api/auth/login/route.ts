import { NextResponse } from 'next/server';
import {
  SESSION_COOKIE,
  createSessionToken,
  getAuthConfig,
  isSecureRequest,
  sessionCookieOptions,
  verifyPassword,
} from '@/lib/auth';

/** POST /api/auth/login —— 校验访问口令并签发会话 Cookie */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { password?: string };
    const cfg = getAuthConfig();
    if (!cfg.required) {
      return NextResponse.json({ ok: true, required: false, message: '当前部署未设置访问口令' });
    }
    if (!verifyPassword(body.password || '', cfg.password)) {
      return NextResponse.json(
        { ok: false, required: true, code: 'INVALID_PASSWORD', error: '访问口令不正确' },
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
