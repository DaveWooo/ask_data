import { NextResponse } from 'next/server';
import {
  deleteConnection,
  listConnections,
  registerConnection,
  validateRegistrationInput,
} from '@/lib/connectionStore';
import { testDbConnection, type DbConnectorConfig } from '@/lib/dbConnector';

/**
 * 数据源连接登记与查询（密码仅存服务端内存，不返回客户端）。
 * GET    /api/connections        -> 列出已登记连接（已脱敏）
 * POST   /api/connections        -> 登记连接（test=true 时先做连通性测试）
 * DELETE /api/connections?id=    -> 删除连接
 */
export async function GET() {
  return NextResponse.json({ ok: true, connections: listConnections() });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      name?: string;
      engine?: string;
      host?: string;
      port?: number | string;
      user?: string;
      password?: string;
      databases?: string[];
      encrypt?: boolean;
      trustServerCertificate?: boolean;
      test?: boolean;
    };
    const check = validateRegistrationInput(body);
    if (!check.ok) {
      return NextResponse.json({ ok: false, error: check.error }, { status: 400 });
    }
    const cfg: DbConnectorConfig = {
      engine: check.engine,
      host: check.host,
      port: check.port,
      user: check.user,
      password: body.password || '',
      databases: Array.isArray(body.databases) ? body.databases.filter(Boolean) : [],
      encrypt: Boolean(body.encrypt),
      trustServerCertificate: body.trustServerCertificate ?? true,
    };

    let testResult: { ok: boolean; message: string; serverVersion?: string } | undefined;
    if (body.test) {
      const t = await testDbConnection(cfg);
      testResult = { ok: t.ok, message: t.message, serverVersion: t.serverVersion };
      if (!t.ok) {
        return NextResponse.json(
          { ok: false, error: t.message, connection: null, testResult: t },
          { status: 400 }
        );
      }
    }

    const conn = registerConnection({
      name: body.name,
      engine: check.engine,
      host: check.host,
      port: check.port,
      user: check.user,
      password: body.password || '',
      databases: cfg.databases,
      encrypt: cfg.encrypt,
      trustServerCertificate: cfg.trustServerCertificate,
    });

    return NextResponse.json({ ok: true, connection: conn, testResult });
  } catch {
    return NextResponse.json({ ok: false, error: '连接登记请求参数无效' }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id') || '';
  if (!id) {
    return NextResponse.json({ ok: false, error: '缺少连接 id' }, { status: 400 });
  }
  const deleted = deleteConnection(id);
  return NextResponse.json({ ok: deleted, message: deleted ? '已删除连接' : '连接不存在' });
}
