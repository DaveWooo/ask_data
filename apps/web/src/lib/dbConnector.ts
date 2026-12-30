import type { Role, SqlDialect } from '@/types/askdata';
import {
  buildFallbackSchemaLineage,
  type LineageEdge,
  type LineageNode,
  type SchemaLineageSnapshot,
  type TableColumnSchema,
  type TableSchemaInfo,
} from '@/lib/connectorCatalog';
import {
  injectRowLevelSecurity,
  validateReadOnlySql,
  validateTableAndColumnPolicy,
} from '@/lib/securityGateway';

export type ConnectorEngine = 'mysql' | 'mssql';

export interface DbConnectorConfig {
  id?: string;
  name?: string;
  engine: ConnectorEngine;
  host: string;
  port: number;
  user: string;
  password: string;
  databases: string[];
  encrypt?: boolean;
  trustServerCertificate?: boolean;
}

export interface SanitizedDbConnectorConfig {
  id?: string;
  name?: string;
  engine: ConnectorEngine;
  host: string;
  port: number;
  user: string;
  password: '******';
  databases: string[];
  encrypt: boolean;
  trustServerCertificate: boolean;
}

export interface ConnectorCatalogItem {
  id: string;
  category: 'file' | 'database' | 'bigdata';
  name: string;
  subtitle: string;
  engine?: ConnectorEngine | 'databricks' | 'excel';
  defaultPort?: number;
  supported: boolean;
}

export interface CollectionTableItem {
  id: string;
  name: string;
  sourceTable: string;
  sourceName: string;
  engine: SqlDialect;
  syncMode: '增量' | '全量';
  schedule: string;
  rowCount: number;
  lastSyncAt: string;
  status: 'normal' | 'syncing' | 'warning';
}

export interface DbConnectionTestResult {
  ok: boolean;
  engine: ConnectorEngine;
  latencyMs: number;
  serverVersion?: string;
  tables: string[];
  message: string;
  code?: string;
}

export interface DbQueryResult {
  ok: boolean;
  engine: ConnectorEngine;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  latencyMs: number;
  executedSql?: string;
  code?: string;
  error?: string;
}

export const CONNECTOR_CATALOG: ConnectorCatalogItem[] = [
  { id: 'excel', category: 'file', name: 'Excel / CSV', subtitle: '.xlsx / .xls / .csv', engine: 'excel', supported: true },
  { id: 'workbook', category: 'file', name: '工作簿', subtitle: '多 Sheet 联合导入', supported: false },
  { id: 'mysql', category: 'database', name: 'MySQL', subtitle: '5.7 / 8.0 只读连接器', engine: 'mysql', defaultPort: 3306, supported: true },
  { id: 'mssql', category: 'database', name: 'SQL Server', subtitle: '2012 / 2016 / 2022 只读连接器', engine: 'mssql', defaultPort: 1433, supported: true },
  { id: 'postgres', category: 'database', name: 'PostgreSQL', subtitle: '9 / 14 / 15 / 16', supported: false },
  { id: 'oracle', category: 'database', name: 'Oracle', subtitle: '18c / 12c', supported: false },
  { id: 'tidb', category: 'database', name: 'TiDB', subtitle: '8.1.0', supported: false },
  { id: 'oceanbase', category: 'database', name: 'OceanBase', subtitle: '4.2.2', supported: false },
  { id: 'databricks', category: 'bigdata', name: 'Databricks SQL', subtitle: 'Unity Catalog 湖仓', engine: 'databricks', defaultPort: 443, supported: true },
  { id: 'clickhouse', category: 'bigdata', name: 'ClickHouse', subtitle: '22.12+', supported: false },
  { id: 'doris', category: 'bigdata', name: 'Doris', subtitle: '3.0.5', supported: false },
  { id: 'starrocks', category: 'bigdata', name: 'StarRocks', subtitle: '3.x', supported: false },
];

export const DEFAULT_COLLECTION_TABLES: CollectionTableItem[] = [
  {
    id: 'col_opp',
    name: '商机漏斗主题采集宽表',
    sourceTable: 'crm_dw.dbo.dws_crm_opp_funnel_wide',
    sourceName: 'SQL Server 2022 CRM主只读库',
    engine: 'tsql',
    syncMode: '增量',
    schedule: '每天 02:00',
    rowCount: 48620,
    lastSyncAt: '2026-12-30 02:04',
    status: 'normal',
  },
  {
    id: 'col_lead',
    name: '市场线索转化采集宽表',
    sourceTable: 'crm_dw.dws_crm_lead_conversion_wide',
    sourceName: 'MySQL 8.0 市场线索库',
    engine: 'mysql',
    syncMode: '增量',
    schedule: '每小时 15 分',
    rowCount: 182450,
    lastSyncAt: '2026-12-30 10:15',
    status: 'normal',
  },
  {
    id: 'col_life',
    name: '客户生命周期与 NDR 宽表',
    sourceTable: 'crm_dw.dbo.dws_crm_customer_lifecycle_wide',
    sourceName: 'SQL Server 2022 CRM主只读库',
    engine: 'tsql',
    syncMode: '全量',
    schedule: '每周一 03:00',
    rowCount: 12840,
    lastSyncAt: '2026-12-28 03:11',
    status: 'normal',
  },
  {
    id: 'col_act',
    name: '销售跟进行为督办宽表',
    sourceTable: 'crm_dw.dbo.dws_crm_sales_activity_wide',
    sourceName: 'SQL Server 2022 CRM主只读库',
    engine: 'tsql',
    syncMode: '增量',
    schedule: '每天 06:00',
    rowCount: 315900,
    lastSyncAt: '2026-12-29 06:08',
    status: 'warning',
  },
];

export function validateConnectorConfig(cfg: Partial<DbConnectorConfig>): {
  ok: boolean;
  code?: string;
  error?: string;
} {
  if (cfg.engine !== 'mysql' && cfg.engine !== 'mssql') {
    return { ok: false, code: 'UNSUPPORTED_ENGINE', error: '仅支持 mysql 或 mssql 数据连接器' };
  }
  const host = (cfg.host || '').trim();
  if (!host) {
    return { ok: false, code: 'EMPTY_HOST', error: '主机地址不能为空' };
  }
  const port = Number(cfg.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: false, code: 'INVALID_PORT', error: '端口号必须为 1~65535 之间的整数' };
  }
  if (!(cfg.user || '').trim()) {
    return { ok: false, code: 'EMPTY_USER', error: '用户名不能为空' };
  }
  return { ok: true };
}

export function sanitizeConnectorDto(cfg: DbConnectorConfig): SanitizedDbConnectorConfig {
  return {
    id: cfg.id,
    name: cfg.name,
    engine: cfg.engine,
    host: cfg.host.trim(),
    port: Number(cfg.port),
    user: cfg.user.trim(),
    password: '******',
    databases: Array.isArray(cfg.databases) ? cfg.databases.filter(Boolean) : [],
    encrypt: Boolean(cfg.encrypt),
    trustServerCertificate: cfg.trustServerCertificate ?? true,
  };
}

function buildSafeReadOnlySql(
  sql: string,
  engine: ConnectorEngine,
  role: Role,
  rls?: { rlsField?: string; rlsOp?: string; rlsValue?: string; requireRoleVars?: boolean }
): { ok: true; sql: string } | { ok: false; code: string; error: string } {
  const ro = validateReadOnlySql(sql);
  if (!ro.ok) {
    return { ok: false, code: ro.code || 'INVALID_SQL', error: ro.reason || '只读校验失败' };
  }
  const pol = validateTableAndColumnPolicy(sql, role);
  if (!pol.ok) {
    return { ok: false, code: pol.code || 'POLICY_DENIED', error: pol.reason || '策略拦截' };
  }
  const dialect: SqlDialect = engine === 'mssql' ? 'tsql' : 'mysql';
  let safeSql = sql.trim().replace(/;+\s*$/, '');
  if (rls && (rls.rlsField || rls.requireRoleVars)) {
    const rlsRes = injectRowLevelSecurity(safeSql, { ...rls, role, dialect });
    if (!rlsRes.ok) {
      return { ok: false, code: rlsRes.code || 'RLS_BLOCKED', error: rlsRes.reason || 'RLS 拦截' };
    }
    safeSql = rlsRes.sql.replace(/;+\s*$/, '');
  }
  if (engine === 'mssql') {
    if (!/\bSELECT\s+TOP\s+\d+\b/i.test(safeSql)) {
      safeSql = safeSql.replace(/(\bSELECT\s+)/i, '$1TOP 1000 ');
    }
    safeSql = `SET LOCK_TIMEOUT 5000; ${safeSql};`;
  } else {
    if (!/\bLIMIT\s+\d+\b/i.test(safeSql)) {
      safeSql = `${safeSql} LIMIT 1000`;
    }
    if (!/MAX_EXECUTION_TIME/i.test(safeSql)) {
      safeSql = safeSql.replace(/(\bSELECT\s+)/i, '$1/*+ MAX_EXECUTION_TIME(15000) */ ');
    }
    safeSql = `${safeSql};`;
  }
  return { ok: true, sql: safeSql };
}

export async function testDbConnection(cfg: DbConnectorConfig): Promise<DbConnectionTestResult> {
  const check = validateConnectorConfig(cfg);
  if (!check.ok) {
    return {
      ok: false,
      engine: cfg.engine,
      latencyMs: 0,
      tables: [],
      code: check.code,
      message: check.error || '连接参数校验失败',
    };
  }

  const start = Date.now();
  const dbName = cfg.databases?.[0];

  if (cfg.engine === 'mysql') {
    try {
      const mysql = await import('mysql2/promise');
      const conn = await mysql.createConnection({
        host: cfg.host.trim(),
        port: Number(cfg.port),
        user: cfg.user.trim(),
        password: cfg.password || '',
        database: dbName || undefined,
        connectTimeout: 5000,
      });
      try {
        const [verRows] = await conn.query('SELECT VERSION() AS ver');
        const version = Array.isArray(verRows) && verRows[0] ? String((verRows[0] as { ver?: string }).ver || '') : 'MySQL';
        const [tblRows] = await conn.query(
          dbName
            ? 'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? LIMIT 100'
            : 'SELECT CONCAT(TABLE_SCHEMA, ".", TABLE_NAME) AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA NOT IN ("mysql","information_schema","performance_schema","sys") LIMIT 100',
          dbName ? [dbName] : []
        );
        const tables = Array.isArray(tblRows)
          ? tblRows.map((r) => String((r as { name?: string }).name || '')).filter(Boolean)
          : [];
        return {
          ok: true,
          engine: 'mysql',
          latencyMs: Date.now() - start,
          serverVersion: version,
          tables,
          message: `MySQL 连接成功（版本 ${version}，发现 ${tables.length} 张表）`,
        };
      } finally {
        await conn.end().catch(() => {});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '连接失败';
      return {
        ok: false,
        engine: 'mysql',
        latencyMs: Date.now() - start,
        tables: [],
        code: 'CONNECT_FAILED',
        message: `MySQL 连接失败：${msg.replace(cfg.password || '\u0000', '***')}`,
      };
    }
  }

  // SQL Server (mssql)
  try {
    const mssql = await import('mssql');
    const pool = new mssql.ConnectionPool({
      server: cfg.host.trim(),
      port: Number(cfg.port),
      user: cfg.user.trim(),
      password: cfg.password || '',
      database: dbName || 'master',
      options: {
        encrypt: Boolean(cfg.encrypt),
        trustServerCertificate: cfg.trustServerCertificate ?? true,
        readOnlyIntent: true,
      },
      connectionTimeout: 5000,
      requestTimeout: 8000,
    });
    await pool.connect();
    try {
      const verRes = await pool.request().query('SELECT @@VERSION AS ver');
      const rawVer = String(verRes.recordset?.[0]?.ver || 'SQL Server');
      const shortVer = rawVer.split('\n')[0].trim();
      const tblRes = await pool
        .request()
        .query("SELECT TOP 100 TABLE_SCHEMA + '.' + TABLE_NAME AS name FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE IN ('BASE TABLE','VIEW')");
      const tables = (tblRes.recordset || [])
        .map((r: { name?: string }) => String(r.name || ''))
        .filter(Boolean);
      return {
        ok: true,
        engine: 'mssql',
        latencyMs: Date.now() - start,
        serverVersion: shortVer,
        tables,
        message: `SQL Server 连接成功（发现 ${tables.length} 张表/视图）`,
      };
    } finally {
      await pool.close().catch(() => {});
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '连接失败';
    return {
      ok: false,
      engine: 'mssql',
      latencyMs: Date.now() - start,
      tables: [],
      code: 'CONNECT_FAILED',
      message: `SQL Server 连接失败：${msg.replace(cfg.password || '\u0000', '***')}`,
    };
  }
}

export async function executeReadOnlyDbQuery(
  cfg: DbConnectorConfig,
  sql: string,
  opts: {
    role?: Role;
    rlsField?: string;
    rlsOp?: string;
    rlsValue?: string;
    requireRoleVars?: boolean;
  } = {}
): Promise<DbQueryResult> {
  const role: Role = opts.role || 'analyst';
  const cfgCheck = validateConnectorConfig(cfg);
  if (!cfgCheck.ok) {
    return {
      ok: false,
      engine: cfg.engine,
      columns: [],
      rows: [],
      rowCount: 0,
      latencyMs: 0,
      code: cfgCheck.code,
      error: cfgCheck.error,
    };
  }

  const safe = buildSafeReadOnlySql(sql, cfg.engine, role, opts);
  if (!safe.ok) {
    return {
      ok: false,
      engine: cfg.engine,
      columns: [],
      rows: [],
      rowCount: 0,
      latencyMs: 0,
      code: safe.code,
      error: safe.error,
    };
  }

  const start = Date.now();
  const dbName = cfg.databases?.[0];

  if (cfg.engine === 'mysql') {
    try {
      const mysql = await import('mysql2/promise');
      const conn = await mysql.createConnection({
        host: cfg.host.trim(),
        port: Number(cfg.port),
        user: cfg.user.trim(),
        password: cfg.password || '',
        database: dbName || undefined,
        connectTimeout: 5000,
      });
      try {
        const [rows] = await conn.query(safe.sql);
        const list = Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : [];
        const columns = list.length > 0 ? Object.keys(list[0]) : [];
        return {
          ok: true,
          engine: 'mysql',
          columns,
          rows: list,
          rowCount: list.length,
          latencyMs: Date.now() - start,
          ...(role === 'analyst' ? { executedSql: safe.sql } : {}),
        };
      } finally {
        await conn.end().catch(() => {});
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '查询执行失败';
      return {
        ok: false,
        engine: 'mysql',
        columns: [],
        rows: [],
        rowCount: 0,
        latencyMs: Date.now() - start,
        code: 'QUERY_FAILED',
        error: msg.replace(cfg.password || '\u0000', '***'),
      };
    }
  }

  try {
    const mssql = await import('mssql');
    const pool = new mssql.ConnectionPool({
      server: cfg.host.trim(),
      port: Number(cfg.port),
      user: cfg.user.trim(),
      password: cfg.password || '',
      database: dbName || 'master',
      options: {
        encrypt: Boolean(cfg.encrypt),
        trustServerCertificate: cfg.trustServerCertificate ?? true,
        readOnlyIntent: true,
      },
      connectionTimeout: 5000,
      requestTimeout: 10000,
    });
    await pool.connect();
    try {
      const res = await pool.request().query(safe.sql);
      const list = (res.recordset || []) as Array<Record<string, unknown>>;
      const columns = list.length > 0 ? Object.keys(list[0]) : [];
      return {
        ok: true,
        engine: 'mssql',
        columns,
        rows: list,
        rowCount: list.length,
        latencyMs: Date.now() - start,
        ...(role === 'analyst' ? { executedSql: safe.sql } : {}),
      };
    } finally {
      await pool.close().catch(() => {});
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '查询执行失败';
    return {
      ok: false,
      engine: 'mssql',
      columns: [],
      rows: [],
      rowCount: 0,
      latencyMs: Date.now() - start,
      code: 'QUERY_FAILED',
      error: msg.replace(cfg.password || '\u0000', '***'),
    };
  }
}

export async function syncSchemaAndLineage(
  cfg: DbConnectorConfig,
  selectedTables: string[] = []
): Promise<SchemaLineageSnapshot> {
  const check = validateConnectorConfig(cfg);
  if (!check.ok) {
    return buildFallbackSchemaLineage(cfg.engine, selectedTables);
  }

  const dbName = cfg.databases?.[0];
  const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const filterSet = new Set(selectedTables.map((t) => t.split('.').pop()?.toLowerCase() || t.toLowerCase()));

  if (cfg.engine === 'mysql') {
    try {
      const mysql = await import('mysql2/promise');
      const conn = await mysql.createConnection({
        host: cfg.host.trim(),
        port: Number(cfg.port),
        user: cfg.user.trim(),
        password: cfg.password || '',
        database: dbName || undefined,
        connectTimeout: 5000,
      });
      try {
        const [colRows] = await conn.query(
          dbName
            ? 'SELECT TABLE_SCHEMA AS sch, TABLE_NAME AS tbl, COLUMN_NAME AS col, DATA_TYPE AS dtype, IS_NULLABLE AS nul, COLUMN_KEY AS ckey, COLUMN_COMMENT AS cmt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? ORDER BY TABLE_NAME, ORDINAL_POSITION LIMIT 500'
            : 'SELECT TABLE_SCHEMA AS sch, TABLE_NAME AS tbl, COLUMN_NAME AS col, DATA_TYPE AS dtype, IS_NULLABLE AS nul, COLUMN_KEY AS ckey, COLUMN_COMMENT AS cmt FROM information_schema.COLUMNS WHERE TABLE_SCHEMA NOT IN ("mysql","information_schema","performance_schema","sys") ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION LIMIT 500',
          dbName ? [dbName] : []
        );
        const [fkRows] = await conn.query(
          dbName
            ? 'SELECT TABLE_SCHEMA AS sch, TABLE_NAME AS tbl, COLUMN_NAME AS col, REFERENCED_TABLE_SCHEMA AS rsch, REFERENCED_TABLE_NAME AS rtbl FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL LIMIT 200'
            : 'SELECT TABLE_SCHEMA AS sch, TABLE_NAME AS tbl, COLUMN_NAME AS col, REFERENCED_TABLE_SCHEMA AS rsch, REFERENCED_TABLE_NAME AS rtbl FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_NAME IS NOT NULL LIMIT 200',
          dbName ? [dbName] : []
        );
        const tableMap = new Map<string, TableColumnSchema[]>();
        for (const r of (Array.isArray(colRows) ? colRows : []) as Array<Record<string, unknown>>) {
          const tblName = String(r.tbl || '');
          if (filterSet.size > 0 && !filterSet.has(tblName.toLowerCase())) continue;
          const full = `${String(r.sch || '')}.${tblName}`;
          const list = tableMap.get(full) || [];
          list.push({
            name: String(r.col || ''),
            dataType: String(r.dtype || '').toUpperCase(),
            nullable: String(r.nul || 'YES') === 'YES',
            key: r.ckey === 'PRI' ? 'PK' : r.ckey === 'MUL' ? 'FK' : '',
            comment: String(r.cmt || ''),
          });
          tableMap.set(full, list);
        }
        const tables: TableSchemaInfo[] = Array.from(tableMap.entries()).map(([table, columns]) => ({
          table,
          tableType: 'BASE TABLE',
          columns,
        }));
        const nodes: LineageNode[] = tables.map((t) => ({
          id: t.table,
          label: t.table.split('.').pop() || t.table,
          layer: t.table.includes('dws_') ? 'dws' : t.table.includes('dwd_') ? 'dwd' : 'raw',
          engine: 'MySQL',
        }));
        const edges: LineageEdge[] = [];
        for (const r of (Array.isArray(fkRows) ? fkRows : []) as Array<Record<string, unknown>>) {
          const from = `${String(r.rsch || '')}.${String(r.rtbl || '')}`;
          const to = `${String(r.sch || '')}.${String(r.tbl || '')}`;
          edges.push({ from, to, relation: 'fk', via: String(r.col || '') });
        }
        if (tables.length === 0) {
          return buildFallbackSchemaLineage('mysql', selectedTables);
        }
        return {
          ok: true,
          engine: 'mysql',
          mode: 'live',
          syncedAt: now,
          tables,
          nodes,
          edges,
          message: `已从 MySQL 实时同步 ${tables.length} 张表结构与 ${edges.length} 条外键血缘关系`,
        };
      } finally {
        await conn.end().catch(() => {});
      }
    } catch {
      const fb = buildFallbackSchemaLineage('mysql', selectedTables);
      return {
        ...fb,
        message: `MySQL 实时连接不可达，已生成表结构与血缘预览快照（${fb.tables.length} 张表，${fb.edges.length} 条依赖边）`,
      };
    }
  }

  // SQL Server (mssql)
  try {
    const mssql = await import('mssql');
    const pool = new mssql.ConnectionPool({
      server: cfg.host.trim(),
      port: Number(cfg.port),
      user: cfg.user.trim(),
      password: cfg.password || '',
      database: dbName || 'master',
      options: {
        encrypt: Boolean(cfg.encrypt),
        trustServerCertificate: cfg.trustServerCertificate ?? true,
        readOnlyIntent: true,
      },
      connectionTimeout: 5000,
      requestTimeout: 8000,
    });
    await pool.connect();
    try {
      const colRes = await pool
        .request()
        .query("SELECT TOP 500 TABLE_SCHEMA AS sch, TABLE_NAME AS tbl, COLUMN_NAME AS col, DATA_TYPE AS dtype, IS_NULLABLE AS nul FROM INFORMATION_SCHEMA.COLUMNS ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION");
      const fkRes = await pool
        .request()
        .query("SELECT TOP 200 OBJECT_SCHEMA_NAME(fk.referenced_object_id) AS rsch, OBJECT_NAME(fk.referenced_object_id) AS rtbl, OBJECT_SCHEMA_NAME(fk.parent_object_id) AS sch, OBJECT_NAME(fk.parent_object_id) AS tbl, COL_NAME(fkc.parent_object_id, fkc.parent_column_id) AS col FROM sys.foreign_keys fk JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id");

      const tableMap = new Map<string, TableColumnSchema[]>();
      for (const r of (colRes.recordset || []) as Array<Record<string, unknown>>) {
        const tblName = String(r.tbl || '');
        if (filterSet.size > 0 && !filterSet.has(tblName.toLowerCase())) continue;
        const full = `${dbName || 'crm_dw'}.${String(r.sch || 'dbo')}.${tblName}`;
        const list = tableMap.get(full) || [];
        list.push({
          name: String(r.col || ''),
          dataType: String(r.dtype || '').toUpperCase(),
          nullable: String(r.nul || 'YES') === 'YES',
        });
        tableMap.set(full, list);
      }
      const tables: TableSchemaInfo[] = Array.from(tableMap.entries()).map(([table, columns]) => ({
        table,
        tableType: 'BASE TABLE',
        columns,
      }));
      if (tables.length === 0) {
        return buildFallbackSchemaLineage('mssql', selectedTables);
      }
      const nodes: LineageNode[] = tables.map((t) => ({
        id: t.table,
        label: t.table.split('.').pop() || t.table,
        layer: t.table.includes('dws_') ? 'dws' : t.table.includes('dwd_') ? 'dwd' : 'raw',
        engine: 'SQL Server',
      }));
      const edges: LineageEdge[] = ((fkRes.recordset || []) as Array<Record<string, unknown>>).map((r) => ({
        from: `${dbName || 'crm_dw'}.${String(r.rsch || 'dbo')}.${String(r.rtbl || '')}`,
        to: `${dbName || 'crm_dw'}.${String(r.sch || 'dbo')}.${String(r.tbl || '')}`,
        relation: 'fk' as const,
        via: String(r.col || ''),
      }));
      return {
        ok: true,
        engine: 'mssql',
        mode: 'live',
        syncedAt: now,
        tables,
        nodes,
        edges,
        message: `已从 SQL Server 实时同步 ${tables.length} 张表结构与 ${edges.length} 条外键血缘关系`,
      };
    } finally {
      await pool.close().catch(() => {});
    }
  } catch {
    const fb = buildFallbackSchemaLineage('mssql', selectedTables);
    return {
      ...fb,
      message: `SQL Server 实时连接不可达，已生成表结构与血缘预览快照（${fb.tables.length} 张表，${fb.edges.length} 条依赖边）`,
    };
  }
}
