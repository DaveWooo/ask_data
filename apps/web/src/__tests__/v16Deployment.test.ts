import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(process.cwd(), '../..');

describe('生产部署文件', () => {
  it('提供多阶段 Dockerfile 与 standalone 产物配置', () => {
    const dockerfile = fs.readFileSync(path.join(root, 'Dockerfile'), 'utf8');
    expect(dockerfile).toContain('FROM node:22-bookworm AS builder');
    expect(dockerfile).toContain('pnpm run build');
    expect(dockerfile).toContain('.next/standalone');
    expect(dockerfile).toContain('ASKDATA_DATA_DIR');
    expect(dockerfile).toContain('ASKDATA_ACCESS_PASSWORD');
    expect(dockerfile).toContain('HEALTHCHECK');
    expect(dockerfile).toContain('USER node');

    const nextConfig = fs.readFileSync(path.join(root, 'apps/web/next.config.ts'), 'utf8');
    expect(nextConfig).toContain("output: 'standalone'");
  });

  it('提供 docker-compose 与持久化卷、口令与模型环境变量', () => {
    const compose = fs.readFileSync(path.join(root, 'docker-compose.yml'), 'utf8');
    expect(compose).toContain('askdata-web');
    expect(compose).toContain('restart: unless-stopped');
    expect(compose).toContain('8086:8086');
    expect(compose).toContain('ASKDATA_ACCESS_PASSWORD');
    expect(compose).toContain('ASKDATA_SECRET');
    expect(compose).toContain('ASKDATA_DATA_DIR');
    expect(compose).toContain('askdata-data:/app/.askdata');
    expect(compose).toContain('LLM_BASE_URL');
  });

  it('提供 systemd 单元与环境变量示例', () => {
    const unit = fs.readFileSync(path.join(root, 'deploy/askdata-web.service'), 'utf8');
    expect(unit).toContain('[Unit]');
    expect(unit).toContain('WorkingDirectory=/opt/askdata/apps/web');
    expect(unit).toContain('EnvironmentFile=-/etc/askdata/web.env');
    expect(unit).toContain('Restart=always');
    expect(unit).toContain('ExecStart=/usr/bin/node server.js');

    const envExample = fs.readFileSync(path.join(root, 'deploy/askdata-web.env.example'), 'utf8');
    expect(envExample).toContain('ASKDATA_ACCESS_PASSWORD');
    expect(envExample).toContain('ASKDATA_SECRET');
    expect(envExample).toContain('ASKDATA_DATA_DIR');
  });

  it('网关与登录页存在，且 proxy 明确排除静态资源', () => {
    const proxy = fs.readFileSync(path.join(root, 'apps/web/src/proxy.ts'), 'utf8');
    expect(proxy).toContain('UNAUTHORIZED');
    expect(proxy).toContain("matcher: ['/((?!_next/static|_next/image|favicon.ico).*)']");
    expect(fs.existsSync(path.join(root, 'apps/web/src/app/login/page.tsx'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'apps/web/src/app/api/auth/login/route.ts'))).toBe(true);
  });
});

describe('生产启动脚本与 standalone 静态资源', () => {
  it('start-prod.sh 会复制 .next/static 与 public，并在 standalone 目录启动', () => {
    const script = fs.readFileSync(path.join(root, 'scripts/start-prod.sh'), 'utf8');
    expect(script).toContain('cp -r "$WEB/.next/static" "$STANDALONE/.next/static"');
    expect(script).toContain('cp -r "$WEB/public" "$STANDALONE/public"');
    expect(script).toContain('cd "$STANDALONE"');
    expect(script).toContain('exec node server.js');
    expect(script).toContain('pnpm run build');
  });
});

describe('systemd 用户服务安装脚本', () => {
  it('install-user-service.sh 生成 600 环境文件与 standalone 启动单元', () => {
    const script = fs.readFileSync(path.join(root, 'deploy/install-user-service.sh'), 'utf8');
    expect(script).toContain('ASKDATA_ACCESS_PASSWORD');
    expect(script).toContain('ASKDATA_SECRET');
    expect(script).toContain('chmod 600');
    expect(script).toContain('scripts/start-prod.sh');
    expect(script).toContain('EnvironmentFile=');
    expect(script).toContain('systemctl --user restart ask-data.service');
    expect(script).toContain('--no-auth');
    const start = fs.readFileSync(path.join(root, 'scripts/start-prod.sh'), 'utf8');
    expect(start).toContain('.npm-global/bin');
  });
});
