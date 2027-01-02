import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, getAuthConfig, verifySessionToken } from '@/lib/auth';

/**
 * 全局访问保护（Next.js 16 Proxy，原 Middleware）。
 * 开启条件：环境变量 ASKDATA_ACCESS_PASSWORD 已设置。
 * 未设置时完全不拦截，便于本地演示与单测。
 */
const PUBLIC_PATHS = ['/login', '/api/auth/login', '/api/auth/logout', '/api/auth/status'];

function isPublic(pathname: string): boolean {
  return (
    PUBLIC_PATHS.includes(pathname) ||
    pathname.startsWith('/share/') ||
    pathname === '/api/share'
  );
}

export function proxy(request: NextRequest) {
  const cfg = getAuthConfig();
  if (!cfg.required) return NextResponse.next();

  const { pathname, search } = request.nextUrl;
  if (isPublic(pathname)) return NextResponse.next();

  const token = request.cookies.get(SESSION_COOKIE)?.value;
  if (verifySessionToken(token, cfg.secret)) return NextResponse.next();

  // API 请求返回 401 JSON，页面请求跳转向登录页
  if (pathname.startsWith('/api/')) {
    return NextResponse.json(
      { ok: false, code: 'UNAUTHORIZED', error: '需要访问口令，请先登录' },
      { status: 401 }
    );
  }
  const loginUrl = new URL('/login', request.url);
  loginUrl.searchParams.set('next', pathname + search);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  // 排除 Next 静态资源与图标，避免登录页资源被拦截
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
