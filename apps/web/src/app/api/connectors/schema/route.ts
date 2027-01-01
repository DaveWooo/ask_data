import { NextResponse } from 'next/server';
import { buildFallbackSchemaLineage, type ConnectorEngine } from '@/lib/connectorCatalog';
import { syncSchemaAndLineage, type DbConnectorConfig } from '@/lib/dbConnector';
import { getConnection } from '@/lib/connectionStore';

interface SchemaRequestBody {
  connectionId?: string;
  engine?: ConnectorEngine | 'databricks';
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  databases?: string[];
  tables?: string[];
  encrypt?: boolean;
  trustServerCertificate?: boolean;
  preferLive?: boolean;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as SchemaRequestBody;
    const engine = body.engine || 'mssql';
    const selectedTables = Array.isArray(body.tables) ? body.tables.filter(Boolean) : [];

    // Databricks or explicitly offline/empty host returns deterministic schema & lineage snapshot
    if (engine === 'databricks' || (!body.connectionId && !(body.host || '').trim())) {
      return NextResponse.json(buildFallbackSchemaLineage(engine, selectedTables));
    }

    let cfg: DbConnectorConfig;
    if (body.connectionId) {
      const conn = getConnection(body.connectionId);
      if (!conn) {
        return NextResponse.json(
          { ok: false, mode: 'snapshot', tables: [], nodes: [], edges: [], message: '连接已失效，请重新登记数据源' },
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
        engine: engine as ConnectorEngine,
        host: body.host || '',
        port: Number(body.port) || (engine === 'mssql' ? 1433 : 3306),
        user: body.user || '',
        password: body.password || '',
        databases: Array.isArray(body.databases) ? body.databases.filter(Boolean) : [],
        encrypt: body.encrypt,
        trustServerCertificate: body.trustServerCertificate,
      };
    }

    const result = await syncSchemaAndLineage(cfg, selectedTables);
    return NextResponse.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : '表结构与血缘同步失败';
    return NextResponse.json(
      { ok: false, mode: 'snapshot', tables: [], nodes: [], edges: [], message: msg },
      { status: 400 }
    );
  }
}
