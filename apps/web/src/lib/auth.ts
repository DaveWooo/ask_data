/**
 * 访问口令保护（公开部署防未授权访问）。
 *
 * - 通过环境变量 ASKDATA_ACCESS_PASSWORD 开启；未设置时保持开放（本地演示/单元测试）。
 * - 会话 Cookie 为 HMAC 签名的短期令牌（默认 7 天），服务端无状态校验，重启不掉线。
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

/** 生成会话令牌：v1.<过期时间戳>.<签名> */
export function createSessionToken(secret: string, nowMs: number = Date.now()): string {
  const exp = Math.floor(nowMs / 1000) + SESSION_TTL_SECONDS;
  const payload = `v1.${exp}`;
  return `${payload}.${sign(payload, secret)}`;
}

export function verifySessionToken(token: string | undefined | null, secret: string, nowMs: number = Date.now()): boolean {
  if (!token || !secret) return false;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return false;
  const exp = Number(parts[1]);
  if (!Number.isFinite(exp) || exp * 1000 <= nowMs) return false;
  const expected = sign(`v1.${parts[1]}`, secret);
  const given = parts[2];
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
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
