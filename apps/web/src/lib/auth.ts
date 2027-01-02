/**
 * 访问口令保护（公开部署防未授权访问）。
 *
 * - 通过环境变量 ASKDATA_ACCESS_PASSWORD 开启；未设置时保持开放（本地演示/单元测试）。
 * - 会话 Cookie 为 HMAC 签名的短期令牌（默认 7 天），服务端无状态校验，重启不掉线。
 * - 会话可携带成员身份（邀请登录时签发），服务端据此决定数据权限，客户端不可伪造。
 * - 签名密钥优先用 ASKDATA_SECRET，否则由访问口令派生。
 */

import crypto from 'node:crypto';

export const SESSION_COOKIE = 'askdata_session';
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

export interface AuthConfig {
  required: boolean;
  password: string;
  secret: string;
}

export function getAuthConfig(env: NodeJS.ProcessEnv = process.env): AuthConfig {
  const password = (env.ASKDATA_ACCESS_PASSWORD || '').trim();
  const secret = (env.ASKDATA_SECRET || '').trim() || password;
  return { required: password.length > 0, password, secret };
}

/** 定长比较，避免口令比较的时序侧信道 */
export function verifyPassword(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(String(input ?? '')).digest();
  const b = crypto.createHash('sha256').update(String(expected ?? '')).digest();
  return crypto.timingSafeEqual(a, b);
}

function sign(payload: string, secret: string): string {
  const key = crypto.createHash('sha256').update(secret).digest();
  return crypto.createHmac('sha256', key).update(payload).digest('base64url');
}

/**
 * 生成会话令牌：
 * - 无成员身份：v1.<过期时间戳>.<签名>
 * - 带成员身份：v2.<过期时间戳>.<成员id>.<签名>（成员 id 只允许安全字符）
 */
export function createSessionToken(
  secret: string,
  nowMs: number = Date.now(),
  memberId?: string
): string {
  const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  if (memberId) {
    const safeMember = String(memberId).replace(/[^A-Za-z0-9_-]/g, '');
    if (!safeMember) return createSessionToken(secret, nowMs);
    const payload = `v2.${exp}.${safeMember}`;
    return `${payload}.${sign(payload, secret)}`;
  }
  const payload = `v1.${exp}`;
  return `${payload}.${sign(payload, secret)}`;
}

export interface SessionPayload {
  ok: boolean;
  memberId?: string;
  expiresAt?: number;
}

/** 解析会话令牌：校验签名、版本与过期时间，返回其中携带的成员身份 */
export function readSessionToken(
  token: string | undefined | null,
  secret: string,
  nowMs: number = Date.now()
): SessionPayload {
  if (!token || !secret) return { ok: false };
  const parts = token.split('.');
  if (parts.length < 3) return { ok: false };
  const version = parts[0];
  const sig = parts[parts.length - 1];
  const payload = parts.slice(0, -1).join('.');
  let exp: number;
  let memberId: string | undefined;
  if (version === 'v1' && parts.length === 3) {
    exp = Number(parts[1]);
  } else if (version === 'v2' && parts.length === 4) {
    exp = Number(parts[1]);
    memberId = parts[2];
  } else {
    return { ok: false };
  }
  if (!Number.isFinite(exp) || exp * 1000 <= nowMs) return { ok: false };
  const expected = sign(payload, secret);
  const a = Buffer.from(expected);
  const b = Buffer.from(sig);
  const sigOk = a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!sigOk) return { ok: false };
  return { ok: true, memberId, expiresAt: exp };
}

export function verifySessionToken(token: string | undefined | null, secret: string, nowMs: number = Date.now()): boolean {
  return readSessionToken(token, secret, nowMs).ok;
}

/** 从请求头 Cookie 中读取会话令牌 */
export function readSessionCookie(req: Request): string | undefined {
  const cookieHeader = req.headers.get('cookie') || '';
  return cookieHeader
    .split(';')
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
}

export function sessionCookieOptions(secure: boolean) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    path: '/',
    maxAge: SESSION_TTL_SECONDS,
  };
}

/** 判断当前请求是否为 HTTPS（含反向代理转发的 x-forwarded-proto） */
export function isSecureRequest(req: { url: string; headers: Headers }): boolean {
  const forwarded = (req.headers.get('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  if (forwarded) return forwarded === 'https';
  return req.url.startsWith('https://');
}
