import { NextResponse } from 'next/server';
import { sanitizeConnectorDto, testDbConnection, type DbConnectorConfig } from '@/lib/dbConnector';
import { getConnection } from '@/lib/connectionStore';

interface TestBody {
  connectionId?: string;
  name?: string;
  engine?: 'mysql' | 'mssql';
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databases?: string[];
  encrypt?: boolean;
  trustServerCertificate?: boolean;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as TestBody;
    let cfg: DbConnectorConfig;
    if (body.connectionId) {
      const conn = getConnection(body.connectionId);
      if (!conn) {
        return NextResponse.json({ ok: false, message: '连接已失效，请重新登记数据源' }, { status: 404 });
      }
      cfg = {
        engine: conn.engine,
        host: conn.host,
        port: conn.port,
        user: conn.user,
        password: conn.password,
        databases: conn.databases,
        encrypt: conn.encrypt,
        trustServerCertificate: conn.trustServerCertificate,
      };
    } else {
      const engine = body.engine === 'mssql' ? 'mssql' : 'mysql';
      cfg = {
        engine,
        host: body.host || '',
        port: Number(body.port) || (engine === 'mssql' ? 1433 : 3306),
        user: body.user || '',
        password: body.password || '',
        databases: Array.isArray(body.databases) ? body.databases.filter(Boolean) : [],
        encrypt: Boolean(body.encrypt),
        trustServerCertificate: body.trustServerCertificate ?? true,
      };
    }
    const result = await testDbConnection(cfg);
    return NextResponse.json(
      { ...result, connector: sanitizeConnectorDto(cfg) },
      { status: result.ok ? 200 : 400 }
    );
  } catch {
    return NextResponse.json({ ok: false, message: '连接测试参数无效' }, { status: 400 });
  }
}
