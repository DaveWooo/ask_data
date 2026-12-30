import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('GitHub Pages deployment workflow', () => {
  it('exists and defines CI test gates + Pages deployment on main', () => {
    const workflowPath = path.resolve(process.cwd(), '../../.github/workflows/deploy-pages.yml');
    expect(fs.existsSync(workflowPath)).toBe(true);

    const content = fs.readFileSync(workflowPath, 'utf8');
    expect(content).toContain('branches: ["main"]');
    expect(content).toContain('pnpm test');
    expect(content).toContain('pnpm run lint');
    expect(content).toContain('pytest -v tests');
    expect(content).toContain('actions/deploy-pages@v4');
    expect(content).toContain('docs/prototype/index.html');
    expect(content).toContain('.nojekyll');
  });

  it('has the static prototype entry file ready for Pages hosting', () => {
    const indexPath = path.resolve(process.cwd(), '../../docs/prototype/index.html');
    expect(fs.existsSync(indexPath)).toBe(true);
    const stat = fs.statSync(indexPath);
    expect(stat.size).toBeGreaterThan(10000);
  });
});
