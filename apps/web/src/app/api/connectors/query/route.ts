import { NextResponse } from 'next/server';
import type { Role } from '@/types/askdata';
import {
  executeReadOnlyDbQuery,
  type DbConnectorConfig,
} from '@/lib/dbConnector';
import { getConnection } from '@/lib/connectionStore';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      connectionId?: string;
      connector?: Partial<DbConnectorConfig>;
      sql?: string;
      role?: Role;
      rlsField?: string;
      rlsOp?: string;
      rlsValue?: string;
      requireRoleVars?: boolean;
    };

    const c = body.connector || {};
    let cfg: DbConnectorConfig;
    if (body.connectionId) {
      const conn = getConnection(body.connectionId);
      if (!conn) {
        return NextResponse.json(
          { ok: false, code: 'CONNECTION_NOT_FOUND', error: '连接已失效，请重新登记数据源', columns: [], rows: [] },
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
        engine: c.engine === 'mssql' ? 'mssql' : 'mysql',
        host: c.host || '',
        port: Number(c.port || (c.engine === 'mssql' ? 1433 : 3306)),
        user: c.user || '',
        password: c.password || '',
        databases: Array.isArray(c.databases) ? c.databases : [],
        encrypt: Boolean(c.encrypt),
        trustServerCertificate: c.trustServerCertificate ?? true,
      };
    }

    const result = await executeReadOnlyDbQuery(cfg, body.sql || '', {
      role: body.role || 'analyst',
      rlsField: body.rlsField,
      rlsOp: body.rlsOp,
      rlsValue: body.rlsValue,
      requireRoleVars: body.requireRoleVars,
    });

    if (!result.ok) {
      const status =
        result.code === 'TABLE_NOT_ALLOWED' ||
        result.code === 'COLUMN_DENIED' ||
        result.code === 'MEMBER_ROLE_VARIABLES_MISSING'
          ? 403
          : result.code === 'QUERY_FAILED'
          ? 502
          : 400;
      return NextResponse.json(result, { status });
    }

    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', error: '查询请求参数无效' }, { status: 400 });
  }
}
