import { afterEach, describe, expect, it } from 'vitest';
import {
  SESSION_COOKIE,
  createSessionToken,
  getAuthConfig,
  isSecureRequest,
  sessionCookieOptions,
  verifyPassword,
  verifySessionToken,
} from '@/lib/auth';
import { POST as loginPost } from '@/app/api/auth/login/route';
import { POST as logoutPost } from '@/app/api/auth/logout/route';
import { GET as statusGet } from '@/app/api/auth/status/route';
import { proxy } from '@/proxy';
import { NextRequest } from 'next/server';

const prevPw = process.env.ASKDATA_ACCESS_PASSWORD;
const prevSecret = process.env.ASKDATA_SECRET;

afterEach(() => {
  if (prevPw === undefined) delete process.env.ASKDATA_ACCESS_PASSWORD;
  else process.env.ASKDATA_ACCESS_PASSWORD = prevPw;
  if (prevSecret === undefined) delete process.env.ASKDATA_SECRET;
  else process.env.ASKDATA_SECRET = prevSecret;
});

function setAuth(pw: string, secret?: string) {
  if (pw) process.env.ASKDATA_ACCESS_PASSWORD = pw;
  else delete process.env.ASKDATA_ACCESS_PASSWORD;
  if (secret) process.env.ASKDATA_SECRET = secret;
  else delete process.env.ASKDATA_SECRET;
}

describe('auth config and tokens', () => {
  it('is open when no access password is configured', () => {
    setAuth('');
    expect(getAuthConfig().required).toBe(false);
    expect(getAuthConfig().secret).toBe('');
  });

  it('derives the signing secret from the password when ASKDATA_SECRET is absent', () => {
    setAuth('hunter2-password');
    const cfg = getAuthConfig();
    expect(cfg.required).toBe(true);
    expect(cfg.secret).toBe('hunter2-password');
  });

  it('compares passwords in constant time semantics and accepts only the exact value', () => {
    expect(verifyPassword('abc', 'abc')).toBe(true);
    expect(verifyPassword('abc', 'abd')).toBe(false);
    expect(verifyPassword('', '')).toBe(true);
  });

  it('issues and verifies HMAC session tokens with expiry', () => {
    const now = 1_700_000_000_000;
    const token = createSessionToken('secret-key', now);
    expect(verifySessionToken(token, 'secret-key', now)).toBe(true);
    // 过期后失效
    expect(verifySessionToken(token, 'secret-key', now + 10 * 24 * 60 * 60 * 1000)).toBe(false);
    // 篡改签名失效
    expect(verifySessionToken(`${token}x`, 'secret-key', now)).toBe(false);
    // 不同密钥失效
    expect(verifySessionToken(token, 'other-key', now)).toBe(false);
    expect(verifySessionToken(undefined, 'secret-key', now)).toBe(false);
    expect(verifySessionToken('garbage', 'secret-key', now)).toBe(false);
  });

  it('marks cookies secure behind TLS and on https requests', () => {
    expect(isSecureRequest({ url: 'https://x/abc', headers: new Headers() })).toBe(true);
    expect(isSecureRequest({ url: 'http://x/abc', headers: new Headers({ 'x-forwarded-proto': 'https' }) })).toBe(true);
    expect(isSecureRequest({ url: 'http://x/abc', headers: new Headers() })).toBe(false);
    expect(sessionCookieOptions(true)).toMatchObject({ httpOnly: true, sameSite: 'lax', secure: true, path: '/' });
  });
});

describe('auth API routes', () => {
  it('logs in with the right password and sets the session cookie', async () => {
    setAuth('secret-pass');
    const ok = await loginPost(
      new Request('http://localhost:8086/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'secret-pass' }),
      })
    );
    expect(ok.status).toBe(200);
    const okJson = (await ok.json()) as { ok: boolean; required: boolean };
    expect(okJson.ok).toBe(true);
    expect(okJson.required).toBe(true);
    const cookie = ok.headers.get('set-cookie') || '';
    expect(cookie).toContain(SESSION_COOKIE);
    expect(cookie.toLowerCase()).toContain('httponly');

    const bad = await loginPost(
      new Request('http://localhost:8086/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong' }),
      })
    );
    expect(bad.status).toBe(401);
    expect(((await bad.json()) as { code?: string }).code).toBe('INVALID_PASSWORD');
  });

  it('is a no-op when no access password is configured', async () => {
    setAuth('');
    const res = await loginPost(
      new Request('http://localhost:8086/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: '' }),
      })
    );
    expect(res.status).toBe(200);
    expect(((await res.json()) as { required?: boolean }).required).toBe(false);
  });

  it('reports status by cookie and clears the cookie on logout', async () => {
    setAuth('secret-pass');
    const noCookie = await statusGet(new Request('http://localhost:8086/api/auth/status'));
    expect(((await noCookie.json()) as { authenticated: boolean }).authenticated).toBe(false);

    setAuth('');
    const open = await statusGet(new Request('http://localhost:8086/api/auth/status'));
    const openJson = (await open.json()) as { required: boolean; authenticated: boolean };
    expect(openJson.required).toBe(false);
    expect(openJson.authenticated).toBe(true);

    const out = await logoutPost();
    expect(out.status).toBe(200);
    expect(out.headers.get('set-cookie') || '').toContain('Max-Age=0');
  });
});

describe('proxy access protection', () => {
  it('passes requests through when access password is not configured', () => {
    setAuth('');
    const req = new NextRequest('http://localhost:8086/settings/connections');
    const res = proxy(req);
    expect(res.headers.get('location')).toBeNull();
    expect(res.status).toBe(200);
  });

  it('redirects pages to /login and answers 401 for APIs when unauthenticated', () => {
    setAuth('secret-pass');
    const pageReq = new NextRequest('http://localhost:8086/settings/connections');
    const pageRes = proxy(pageReq);
    expect(pageRes.status).toBe(307);
    expect(pageRes.headers.get('location')).toContain('/login?next=%2Fsettings%2Fconnections');

    const apiReq = new NextRequest('http://localhost:8086/api/ask');
    const apiRes = proxy(apiReq);
    expect(apiRes.status).toBe(401);
  });

  it('allows the login page and auth endpoints without a session', () => {
    setAuth('secret-pass');
    for (const path of ['/login', '/api/auth/login', '/api/auth/logout', '/api/auth/status']) {
      const res = proxy(new NextRequest(`http://localhost:8086${path}`));
      expect(res.status).not.toBe(401);
      expect(res.status).not.toBe(307);
    }
  });

  it('allows requests carrying a valid session cookie', () => {
    setAuth('secret-pass');
    const token = createSessionToken('secret-pass');
    const req = new NextRequest('http://localhost:8086/settings/connections', {
      headers: { cookie: `${SESSION_COOKIE}=${token}` },
    });
    const res = proxy(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('location')).toBeNull();
  });
});
