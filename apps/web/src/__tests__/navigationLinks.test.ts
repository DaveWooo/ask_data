import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getBreadcrumbSegments } from '@/lib/navigation';

function collectFiles(dir: string, predicate: (filePath: string) => boolean): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectFiles(full, predicate));
    } else if (predicate(full)) {
      out.push(full);
    }
  }
  return out;
}

function getAppRoutePatterns(): string[] {
  const appDir = path.resolve(process.cwd(), 'src/app');
  const pages = collectFiles(appDir, (p) => p.endsWith(`${path.sep}page.tsx`));
  return pages.map((p) => {
    const rel = path.relative(appDir, p).replace(/\\/g, '/');
    const withoutPage = rel === 'page.tsx' ? '' : rel.replace(/\/page\.tsx$/, '');
    return withoutPage ? `/${withoutPage}` : '/';
  });
}

function matchesRoutePattern(target: string, patterns: string[]): boolean {
  const clean = target.split('?')[0].split('#')[0] || '/';
  return patterns.some((pat) => {
    if (pat === clean) return true;
    const regexStr = `^${pat.replace(/\[[^\]]+\]/g, '[^/]+')}$`;
    return new RegExp(regexStr).test(clean);
  });
}

describe('navigation & cross-page link integrity', () => {
  it('returns clickable breadcrumb segments for all major route patterns', () => {
    const cases: Array<[string, string | undefined]> = [
      ['/', '/'],
      ['/chat/c_winrate', '/'],
      ['/agents/a_funnel', '/agents'],
      ['/dashboard', '/'],
      ['/canvas', '/'],
      ['/skills', '/'],
      ['/automations', '/'],
      ['/settings/datasources/ds_mssql', '/settings/datasources'],
      ['/settings/metrics/m_win_rate', '/settings/metrics'],
      ['/settings/models', '/settings/metrics'],
      ['/settings/members', '/settings/roles'],
      ['/settings/roles', '/settings/policies'],
      ['/settings/policies/pol_mgmt', '/settings/policies'],
    ];
    for (const [pathname, expectedFirstHref] of cases) {
      const segs = getBreadcrumbSegments(pathname);
      expect(segs.length).toBeGreaterThanOrEqual(2);
      expect(segs[0].href).toBe(expectedFirstHref);
    }
  });

  it('has zero broken static internal href/router.push/navGo links across all pages and components', () => {
    const patterns = getAppRoutePatterns();
    expect(patterns.length).toBeGreaterThanOrEqual(17);

    const scanRoots = [
      path.resolve(process.cwd(), 'src/app'),
      path.resolve(process.cwd(), 'src/components'),
    ];
    const sourceFiles = scanRoots.flatMap((r) => collectFiles(r, (p) => /\.tsx$/.test(p)));
    const linkRe = /(?:href=["'](\/[^"']*)["']|router\.push\(['"](\/[^'"]*)['"]\)|navGo\(['"](\/[^'"]*)['"]\))/g;

    const broken: string[] = [];
    for (const file of sourceFiles) {
      const content = fs.readFileSync(file, 'utf8');
      let m: RegExpExecArray | null;
      while ((m = linkRe.exec(content)) !== null) {
        const target = m[1] || m[2] || m[3];
        if (!target || target.startsWith('/api/')) continue;
        if (!matchesRoutePattern(target, patterns)) {
          broken.push(`${path.relative(process.cwd(), file)} -> ${target}`);
        }
      }
    }

    expect(broken).toEqual([]);
  });

  it('ensures every static non-dynamic page is referenced by navigation links', () => {
    const patterns = getAppRoutePatterns().filter((p) => !p.includes('['));
    const scanRoots = [
      path.resolve(process.cwd(), 'src/app'),
      path.resolve(process.cwd(), 'src/components'),
    ];
    const sourceFiles = scanRoots.flatMap((r) => collectFiles(r, (p) => /\.tsx$/.test(p)));
    const combined = sourceFiles.map((f) => fs.readFileSync(f, 'utf8')).join('\n');

    const unreachable = patterns.filter((route) => {
      if (route === '/') return false;
      return !combined.includes(`'${route}'`) && !combined.includes(`"${route}"`) && !combined.includes(`\`${route}`);
    });

    expect(unreachable).toEqual([]);
  });
});
