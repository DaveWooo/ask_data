/**
 * 成员访问令牌（成员身份登录凭据）。
 *
 * 与共享访问口令不同，成员令牌绑定到具体成员：用它登录后，会话 Cookie 携带成员 id，
 * 服务端按该成员的数据角色与角色变量决定 RLS，客户端无法通过请求体参数伪造成员身份。
 *
 * 令牌格式：.mt_v1.<成员id>.<随机盐>.<签名>，签名密钥用 ASKDATA_SECRET（未配置时用 ASKDATA_ACCESS_PASSWORD）。
 * 校验时会核对成员记录中的 tokenSalt / revoked，支持轮换与吊销。
 */

import crypto from 'node:crypto';
import { getAuthConfig } from '@/lib/auth';
import { getMember, rotateMemberToken, verifyMemberSalt } from '@/lib/memberStore';

function signingKey(secret: string): Buffer {
  return crypto.createHash('sha256').update(secret).digest();
}

function sign(token: string, secret: string): string {
  return crypto.createHmac('sha256', signingKey(secret)).update(token).digest('base64url');
}

export interface MemberTokenVersion {
  ok: boolean;
  memberId?: string;
  code?: string;
  error?: string;
}

/** 校验成员令牌：签名、格式与成员侧 salt / 吊销状态 */
export function verifyMemberToken(raw: string | undefined | null): MemberTokenVersion {
  const cfg = getAuthConfig();
  const secret = cfg.secret || cfg.password;
  if (!raw || !secret) return { ok: false, code: 'INVALID_MEMBER_TOKEN', error: '成员令牌缺失或服务端未配置签名密钥' };
  const parts = raw.split('.');
  if (parts.length !== 5 || parts[0] !== '' || parts[1] !== 'mt_v1') {
    return { ok: false, code: 'INVALID_MEMBER_TOKEN', error: '成员令牌格式无效' };
  }
  const memberId = parts[2];
  const salt = parts[3];
  const givenSig = parts[4];
  const payload = parts.slice(0, 4).join('.');
  const expected = sign(payload, secret);
  const a = Buffer.from(expected);
  const b = Buffer.from(givenSig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return { ok: false, code: 'INVALID_MEMBER_TOKEN', error: '成员令牌签名校验失败' };
  }
  const member = getMember(memberId);
  if (!member) return { ok: false, code: 'MEMBER_NOT_FOUND', error: '成员不存在或已被删除' };
  if (!verifyMemberSalt(memberId, salt)) {
    return { ok: false, code: 'MEMBER_TOKEN_REVOKED', error: '成员令牌已轮换或吊销，请重新签发' };
  }
  return { ok: true, memberId };
}

export interface IssuedMemberToken {
  ok: boolean;
  token?: string;
  memberId?: string;
  code?: string;
  error?: string;
}

/** 为成员签发（或重新签发）访问令牌；每次签发都会轮换 salt，旧令牌立即失效 */
export function issueMemberToken(memberId: string): IssuedMemberToken {
  const cfg = getAuthConfig();
  const secret = cfg.secret || cfg.password;
  if (!secret) {
    return { ok: false, code: 'AUTH_NOT_CONFIGURED', error: '请先配置 ASKDATA_ACCESS_PASSWORD 或 ASKDATA_SECRET 后再签发成员令牌' };
  }
  const member = getMember(memberId);
  if (!member) return { ok: false, code: 'MEMBER_NOT_FOUND', error: '成员不存在' };
  const salt = rotateMemberToken(memberId);
  if (!salt) return { ok: false, code: 'MEMBER_NOT_FOUND', error: '成员不存在' };
  const payload = `.mt_v1.${memberId}.${salt}`;
  return { ok: true, token: `${payload}.${sign(payload, secret)}`, memberId };
}

/** 吊销成员令牌（清除 salt）；成员不存在返回 false */
export function revokeMemberToken(memberId: string): boolean {
  if (!getMember(memberId)) return false;
  rotateMemberToken(memberId, true);
  return true;
}
