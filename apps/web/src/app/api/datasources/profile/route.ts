import { NextResponse } from 'next/server';
import { profileTableColumns, type DbConnectorConfig } from '@/lib/dbConnector';
import { getConnection } from '@/lib/connectionStore';

interface ProfileBody {
  connectionId?: string;
  engine?: 'mysql' | 'mssql';
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databases?: string[];
  encrypt?: boolean;
  trustServerCertificate?: boolean;
  table?: { schema?: string; name?: string };
  maxRows?: number;
  rls?: { rlsField?: string; rlsOp?: string; rlsValue?: string };
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ProfileBody;
    const engine = body.engine === 'mssql' ? 'mssql' : 'mysql';
    const tableName = body.table?.name || '';
    if (!tableName) {
      return NextResponse.json(
        { ok: false, columns: [], message: '缺少要采样的表名' },
        { status: 400 }
      );
    }
    let cfg: DbConnectorConfig;
    if (body.connectionId) {
      const conn = getConnection(body.connectionId);
      if (!conn) {
        return NextResponse.json(
          { ok: false, columns: [], message: '连接已失效，请重新登记数据源' },
          { status: 404 }
        );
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
    const result = await profileTableColumns(
      cfg,
      { schema: body.table?.schema, name: tableName },
      { maxRows: body.maxRows ?? 100, rls: body.rls }
    );
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, columns: [], message: '画像请求参数无效' }, { status: 400 });
  }
}
