import { NextResponse } from 'next/server';
import { SESSION_COOKIE, getAuthConfig, verifySessionToken } from '@/lib/auth';

/** GET /api/auth/status —— 是否需要口令、当前会话是否有效 */
export async function GET(req: Request) {
  const cfg = getAuthConfig();
  const cookieHeader = req.headers.get('cookie') || '';
  const token = cookieHeader
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  const authenticated = !cfg.required || verifySessionToken(token, cfg.secret);
  return NextResponse.json({
    ok: true,
    required: cfg.required,
    authenticated,
  });
}
