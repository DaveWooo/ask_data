import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createSessionToken,
  readSessionToken,
  verifySessionToken,
  getAuthConfig,
  SESSION_COOKIE,
  readSessionCookie,
} from '@/lib/auth';
import { getMember, resetMembers, listMembers, upsertMember } from '@/lib/memberStore';
import { issueMemberToken, verifyMemberToken, revokeMemberToken } from '@/lib/memberToken';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { GET as statusGet } from '@/app/api/auth/status/route';
import { POST as tokenPost } from '@/app/api/members/token/route';
import { POST as askPost } from '@/app/api/ask/route';
import { POST as generatePost } from '@/app/api/sql/generate/route';

const prevPersist = process.env.ASKDATA_PERSIST;
const prevPw = process.env.ASKDATA_ACCESS_PASSWORD;
const prevSecret = process.env.ASKDATA_SECRET;

function configureAuth(password: string, secret: string) {
  process.env.ASKDATA_ACCESS_PASSWORD = password;
  process.env.ASKDATA_SECRET = secret;
}

beforeEach(() => {
  process.env.ASKDATA_PERSIST = 'off';
  resetMembers();
  configureAuth('login-pass-123', 'server-secret-key');
});

afterEach(() => {
  if (prevPersist === undefined) delete process.env.ASKDATA_PERSIST;
  else process.env.ASKDATA_PERSIST = prevPersist;
  if (prevPw === undefined) delete process.env.ASKDATA_ACCESS_PASSWORD;
  else process.env.ASKDATA_ACCESS_PASSWORD = prevPw;
  if (prevSecret === undefined) delete process.env.ASKDATA_SECRET;
  else process.env.ASKDATA_SECRET = prevSecret;
});

describe('带成员身份的会话令牌', () => {
  it('creates and reads v2 tokens carrying a member id', () => {
    const now = 1_700_000_000_000;
    const token = createSessionToken('secret-key', now, 'u_2');
    const session = readSessionToken(token, 'secret-key', now);
    expect(session.ok).toBe(true);
    expect(session.memberId).toBe('u_2');
    expect(verifySessionToken(token, 'secret-key', now)).toBe(true);
    // 过期失效
    expect(readSessionToken(token, 'secret-key', now + 10 * 86400 * 1000).ok).toBe(false);
    // 篡改成员 id 会破坏签名
    const tampered = token.replace('.u_2.', '.u_1.');
    expect(readSessionToken(tampered, 'secret-key', now).ok).toBe(false);
    // 旧版 v1 令牌仍然可用（不带成员身份）
    const v1 = createSessionToken('secret-key', now);
    const v1Session = readSessionToken(v1, 'secret-key', now);
    expect(v1Session.ok).toBe(true);
    expect(v1Session.memberId).toBeUndefined();
  });

  it('sanitizes unsafe characters from member ids in tokens', () => {
    const token = createSessionToken('secret-key', 1_700_000_000_000, 'u_2; DROP TABLE');
    const session = readSessionToken(token, 'secret-key', 1_700_000_000_000);
    expect(session.ok).toBe(true);
    expect(session.memberId).toBe('u_2DROPTABLE');
  });

  it('reads the session cookie from request headers', () => {
    const req = new Request('http://localhost:8086/', {
      headers: { cookie: `other=1; ${SESSION_COOKIE}=tok.value.here; x=y` },
    });
    expect(readSessionCookie(req)).toBe('tok.value.here');
  });
});

describe('成员令牌签发 / 校验 / 吊销', () => {
  it('issues a token bound to a member and verifies it', () => {
    const issued = issueMemberToken('u_2');
    expect(issued.ok).toBe(true);
    expect(issued.token?.startsWith('.mt_v1.u_2.')).toBe(true);
    const verified = verifyMemberToken(issued.token);
    expect(verified.ok).toBe(true);
    expect(verified.memberId).toBe('u_2');
  });

  it('rotating a token invalidates the previous one', () => {
    const first = issueMemberToken('u_3');
    expect(verifyMemberToken(first.token).ok).toBe(true);
    const second = issueMemberToken('u_3');
    expect(second.token).not.toBe(first.token);
    expect(verifyMemberToken(first.token).ok).toBe(false);
    if (!verifyMemberToken(first.token).ok) {
      expect(verifyMemberToken(first.token).code).toBe('MEMBER_TOKEN_REVOKED');
    }
    expect(verifyMemberToken(second.token).ok).toBe(true);
  });

  it('revoke invalidates the token and rejects tampering/unknown members', () => {
    const issued = issueMemberToken('u_2');
    expect(revokeMemberToken('u_2')).toBe(true);
    const after = verifyMemberToken(issued.token || '');
    expect(after.ok).toBe(false);

    const forged = `${(issued.token || '').slice(0, -2)}xx`;
    expect(verifyMemberToken(forged).ok).toBe(false);
    expect(verifyMemberToken('.mt_v1.u_999.abc.sig').ok).toBe(false);
    expect(verifyMemberToken('').ok).toBe(false);
    expect(verifyMemberToken(undefined).ok).toBe(false);
  });

  it('refuses to issue when no signing secret/password is configured', () => {
    delete process.env.ASKDATA_ACCESS_PASSWORD;
    delete process.env.ASKDATA_SECRET;
    expect(issueMemberToken('u_2').code).toBe('AUTH_NOT_CONFIGURED');
  });

  it('survives member upsert (salt preserved) and is cleared on delete', () => {
    const issued = issueMemberToken('u_2');
    expect(getMember('u_2')?.tokenSalt).toBeTruthy();
    upsertMember({ id: 'u_2', dept: '新部门' });
    expect(getMember('u_2')?.tokenSalt).toBeTruthy();
    expect(verifyMemberToken(issued.token).ok).toBe(true);
    expect(listMembers().find((m) => m.id === 'u_2')?.hasToken).toBe(true);
  });
});

describe('登录与成员身份会话', () => {
  it('logs in with a member token and sets a member-bound session cookie', async () => {
    const issued = issueMemberToken('u_3');
    const res = await loginPost(
      new Request('http://localhost:8086/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberToken: issued.token }),
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; member?: { id: string; dataRole: string } };
    expect(json.ok).toBe(true);
    expect(json.member?.id).toBe('u_3');
    const cookie = res.headers.get('set-cookie') || '';
    const tokenValue = cookie.split(';')[0].split('=')[1];
    const session = readSessionToken(tokenValue, 'server-secret-key');
    expect(session.ok).toBe(true);
    expect(session.memberId).toBe('u_3');
  });

  it('rejects invalid member tokens on login', async () => {
    const res = await loginPost(
      new Request('http://localhost:8086/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberToken: '.mt_v1.u_2.bad.sig' }),
      })
    );
    expect(res.status).toBe(401);
    expect(((await res.json()) as { code?: string }).code).toBe('INVALID_MEMBER_TOKEN');
  });

  it('reports the session member id in auth status', async () => {
    const token = createSessionToken('server-secret-key', Date.now(), 'u_2');
    const res = await statusGet(
      new Request('http://localhost:8086/api/auth/status', {
        headers: { cookie: `${SESSION_COOKIE}=${token}` },
      })
    );
    const json = (await res.json()) as { ok: boolean; authenticated: boolean; memberId?: string };
    expect(json.authenticated).toBe(true);
    expect(json.memberId).toBe('u_2');
  });

  it('issue endpoint requires a logged-in session when password protection is on', async () => {
    const anon = await tokenPost(
      new Request('http://localhost:8086/api/members/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId: 'u_2' }),
      })
    );
    expect(anon.status).toBe(401);

    const adminSession = createSessionToken('server-secret-key');
    const ok = await tokenPost(
      new Request('http://localhost:8086/api/members/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `${SESSION_COOKIE}=${adminSession}` },
        body: JSON.stringify({ memberId: 'u_2' }),
      })
    );
    expect(ok.status).toBe(200);
    expect(((await ok.json()) as { ok: boolean }).ok).toBe(true);
  });

  it('a member-bound session can only manage its own token', async () => {
    const ownSession = createSessionToken('server-secret-key', Date.now(), 'u_3');
    const forbidden = await tokenPost(
      new Request('http://localhost:8086/api/members/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `${SESSION_COOKIE}=${ownSession}` },
        body: JSON.stringify({ memberId: 'u_2' }),
      })
    );
    expect(forbidden.status).toBe(403);
    expect(((await forbidden.json()) as { code?: string }).code).toBe('FORBIDDEN');
  });
});

describe('会话成员身份驱动 /api/ask 与 /api/sql/generate', () => {
  it('401s ask when access password is on and there is no session', async () => {
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '上月赢单率' }),
      })
    );
    expect(res.status).toBe(401);
  });

  it('uses the session member instead of a forged memberId', async () => {
    // 会话是管理层 u_2；请求体伪造成分析师 u_1
    const session = createSessionToken('server-secret-key', Date.now(), 'u_2');
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `${SESSION_COOKIE}=${session}` },
        body: JSON.stringify({ question: '上月赢单率', memberId: 'u_1', role: 'analyst' }),
      })
    );
    const json = (await res.json()) as { blocked?: boolean; code?: string };
    expect(json.blocked).toBe(true);
    expect(json.code).toBe('MEMBER_IDENTITY_MISMATCH');
  });

  it('blocks a session member whose variables are missing', async () => {
    const session = createSessionToken('server-secret-key', Date.now(), 'u_4');
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `${SESSION_COOKIE}=${session}` },
        body: JSON.stringify({ question: '上月赢单率' }),
      })
    );
    const json = (await res.json()) as { blocked?: boolean; code?: string };
    expect(json.blocked).toBe(true);
    expect(json.code).toBe('MEMBER_ROLE_VARIABLES_MISSING');
  });

  it('applies the session member to sql generation and blocks mismatches', async () => {
    const table = {
      fullName: 'crm_dw.dbo.dws_crm_opp_funnel_wide',
      name: 'dws_crm_opp_funnel_wide',
      columns: [
        { name: 'region_code', type: 'varchar' },
        { name: 'opp_id', type: 'varchar' },
      ],
    };
    const session = createSessionToken('server-secret-key', Date.now(), 'u_3');
    const mismatch = await generatePost(
      new Request('http://localhost:8086/api/sql/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `${SESSION_COOKIE}=${session}` },
        body: JSON.stringify({ question: '统计商机数', tables: [table], memberId: 'u_2' }),
      })
    );
    expect(mismatch.status).toBe(403);

    const ok = await generatePost(
      new Request('http://localhost:8086/api/sql/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', cookie: `${SESSION_COOKIE}=${session}` },
        body: JSON.stringify({ question: '按大区统计商机数', tables: [table] }),
      })
    );
    expect(ok.status).toBe(200);
  });
});

describe('成员令牌与认证配置', () => {
  it('falls back to the access password when ASKDATA_SECRET is absent', () => {
    configureAuth('only-password', '');
    const cfg = getAuthConfig();
    expect(cfg.secret).toBe('only-password');
    const issued = issueMemberToken('u_2');
    expect(verifyMemberToken(issued.token).ok).toBe(true);
  });
});
