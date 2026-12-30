import { NextResponse } from 'next/server';
import {
  sanitizeConnectorDto,
  testDbConnection,
  type DbConnectorConfig,
} from '@/lib/dbConnector';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<DbConnectorConfig>;
    const cfg: DbConnectorConfig = {
      id: body.id,
      name: body.name,
      engine: body.engine === 'mssql' ? 'mssql' : 'mysql',
      host: body.host || '',
      port: Number(body.port || (body.engine === 'mssql' ? 1433 : 3306)),
      user: body.user || '',
      password: body.password || '',
      databases: Array.isArray(body.databases)
        ? body.databases
        : typeof body.databases === 'string'
        ? String(body.databases)
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
      encrypt: Boolean(body.encrypt),
      trustServerCertificate: body.trustServerCertificate ?? true,
    };

    const result = await testDbConnection(cfg);
    return NextResponse.json(
      {
        ...result,
        connector: sanitizeConnectorDto(cfg),
      },
      { status: result.ok ? 200 : result.code === 'CONNECT_FAILED' ? 502 : 400 }
    );
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', message: '连接测试参数无效' }, { status: 400 });
  }
}
