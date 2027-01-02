import { NextResponse } from 'next/server';
import { getAuthConfig, readSessionCookie, readSessionToken } from '@/lib/auth';

/** GET /api/auth/status —— 是否需要口令、当前会话是否有效 */
export async function GET(req: Request) {
  const cfg = getAuthConfig();
  const session = readSessionToken(readSessionCookie(req), cfg.secret);
  const authenticated = !cfg.required || session.ok;
  return NextResponse.json({
    ok: true,
    required: cfg.required,
    authenticated,
    memberId: session.ok ? session.memberId : undefined,
  });
}
