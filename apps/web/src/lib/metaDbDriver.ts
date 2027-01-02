import { buildMetaSchemaDdl, type WorkbenchState } from '@/lib/workbenchStore';
import type { CollectionTableItem } from '@/lib/connectorCatalog';
import type { AgentItem, DataSourceItem, MetricItem, SkillItem, TableMeta } from '@/types/askdata';

export type MetaDbEngine = 'json' | 'mssql' | 'mysql' | 'postgres';

export interface MetaDbConfig {
  engine: MetaDbEngine;
  host?: string;
  port?: number;
  user?: string;
  password?: string;
  database?: string;
  connectionString?: string;
  encrypt?: boolean;
  trustServerCertificate?: boolean;
}

export interface MetaDbQueryResult {
  rows: Array<Record<string, unknown>>;
  rowCount?: number;
}

export interface MetaDbExecutor {
  query: (sql: string, params?: Record<string, unknown> | unknown[]) => Promise<MetaDbQueryResult>;
  close?: () => Promise<void>;
}

export interface MetaDbSyncStats {
  datasources: number;
  tables: number;
  metrics: number;
  collections: number;
  agentsAndSkills: number;
}

export function resolveMetaDbConfig(env: Record<string, string | undefined> = process.env): MetaDbConfig {
  const raw = (env.ASKDATA_META_DB_ENGINE || 'json').trim().toLowerCase();
  const engine: MetaDbEngine =
    raw === 'mssql' || raw === 'sqlserver'
      ? 'mssql'
      : raw === 'mysql'
      ? 'mysql'
      : raw === 'postgres' || raw === 'postgresql' || raw === 'pg'
      ? 'postgres'
      : 'json';

  if (engine === 'json') {
    return { engine: 'json' };
  }

  const defaultPort = engine === 'mssql' ? 1433 : engine === 'mysql' ? 3306 : 5432;
  const parsedPort = Number(env.ASKDATA_META_DB_PORT);
  return {
    engine,
    host: env.ASKDATA_META_DB_HOST?.trim() || '127.0.0.1',
    port: Number.isFinite(parsedPort) && parsedPort > 0 ? parsedPort : defaultPort,
    user: env.ASKDATA_META_DB_USER?.trim() || undefined,
    password: env.ASKDATA_META_DB_PASSWORD || undefined,
    database: env.ASKDATA_META_DB_NAME?.trim() || 'askdata_meta',
    connectionString: env.ASKDATA_META_DB_URL?.trim() || undefined,
    encrypt: env.ASKDATA_META_DB_ENCRYPT === 'true',
    trustServerCertificate: env.ASKDATA_META_DB_TRUST_CERT !== 'false',
  };
}

function nowIso(): string {
  return new Date().toISOString();
}

export function buildUpsertSql(
  dialect: 'mssql' | 'mysql' | 'postgres',
  table: 'datasources' | 'table_meta' | 'metrics' | 'collections' | 'agents_skills'
): string {
  if (dialect === 'mssql') {
    switch (table) {
      case 'datasources':
        return `MERGE dbo.askdata_datasources AS t
USING (SELECT @id AS id) AS s ON t.id = s.id
WHEN MATCHED THEN UPDATE SET name=@name, engine=@engine, protection=@protection, status=@status, description=@description, updated_at=@updated_at
WHEN NOT MATCHED THEN INSERT (id, name, engine, protection, status, description, updated_at) VALUES (@id, @name, @engine, @protection, @status, @description, @updated_at);`;
      case 'table_meta':
        return `MERGE dbo.askdata_table_meta AS t
USING (SELECT @ds_id AS ds_id, @table_name AS table_name) AS s ON t.ds_id = s.ds_id AND t.table_name = s.table_name
WHEN MATCHED THEN UPDATE SET manual_remark=@manual_remark, db_remark=@db_remark, ai_remark=@ai_remark, effective_remark=@effective_remark, remark_src=@remark_src, fields_json=@fields_json, updated_at=@updated_at
WHEN NOT MATCHED THEN INSERT (ds_id, table_name, manual_remark, db_remark, ai_remark, effective_remark, remark_src, fields_json, updated_at) VALUES (@ds_id, @table_name, @manual_remark, @db_remark, @ai_remark, @effective_remark, @remark_src, @fields_json, @updated_at);`;
      case 'metrics':
        return `MERGE dbo.askdata_metrics AS t
USING (SELECT @id AS id) AS s ON t.id = s.id
WHEN MATCHED THEN UPDATE SET code=@code, name=@name, domain=@domain, status=@status, mgmt_open=@mgmt_open, exec_open=@exec_open, definition=@definition, sqls_json=@sqls_json, updated_at=@updated_at
WHEN NOT MATCHED THEN INSERT (id, code, name, domain, status, mgmt_open, exec_open, definition, sqls_json, updated_at) VALUES (@id, @code, @name, @domain, @status, @mgmt_open, @exec_open, @definition, @sqls_json, @updated_at);`;
      case 'collections':
        return `MERGE dbo.askdata_collections AS t
USING (SELECT @id AS id) AS s ON t.id = s.id
WHEN MATCHED THEN UPDATE SET name=@name, source_table=@source_table, source_name=@source_name, engine=@engine, sync_mode=@sync_mode, schedule=@schedule, row_count=@row_count, last_sync_at=@last_sync_at, status=@status
WHEN NOT MATCHED THEN INSERT (id, name, source_table, source_name, engine, sync_mode, schedule, row_count, last_sync_at, status) VALUES (@id, @name, @source_table, @source_name, @engine, @sync_mode, @schedule, @row_count, @last_sync_at, @status);`;
      case 'agents_skills':
        return `MERGE dbo.askdata_agents_skills AS t
USING (SELECT @kind AS kind, @id AS id) AS s ON t.kind = s.kind AND t.id = s.id
WHEN MATCHED THEN UPDATE SET name=@name, scope=@scope, payload_json=@payload_json, updated_at=@updated_at
WHEN NOT MATCHED THEN INSERT (kind, id, name, scope, payload_json, updated_at) VALUES (@kind, @id, @name, @scope, @payload_json, @updated_at);`;
    }
  }

  if (dialect === 'mysql') {
    switch (table) {
      case 'datasources':
        return `INSERT INTO askdata_datasources (id, name, engine, protection, status, description, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE name=VALUES(name), engine=VALUES(engine), protection=VALUES(protection), status=VALUES(status), description=VALUES(description), updated_at=VALUES(updated_at)`;
      case 'table_meta':
        return `INSERT INTO askdata_table_meta (ds_id, table_name, manual_remark, db_remark, ai_remark, effective_remark, remark_src, fields_json, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE manual_remark=VALUES(manual_remark), db_remark=VALUES(db_remark), ai_remark=VALUES(ai_remark), effective_remark=VALUES(effective_remark), remark_src=VALUES(remark_src), fields_json=VALUES(fields_json), updated_at=VALUES(updated_at)`;
      case 'metrics':
        return `INSERT INTO askdata_metrics (id, code, name, domain, status, mgmt_open, exec_open, definition, sqls_json, updated_at)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE code=VALUES(code), name=VALUES(name), domain=VALUES(domain), status=VALUES(status), mgmt_open=VALUES(mgmt_open), exec_open=VALUES(exec_open), definition=VALUES(definition), sqls_json=VALUES(sqls_json), updated_at=VALUES(updated_at)`;
      case 'collections':
        return `INSERT INTO askdata_collections (id, name, source_table, source_name, engine, sync_mode, schedule, row_count, last_sync_at, status)
VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE name=VALUES(name), source_table=VALUES(source_table), source_name=VALUES(source_name), engine=VALUES(engine), sync_mode=VALUES(sync_mode), schedule=VALUES(schedule), row_count=VALUES(row_count), last_sync_at=VALUES(last_sync_at), status=VALUES(status)`;
      case 'agents_skills':
        return `INSERT INTO askdata_agents_skills (kind, id, name, scope, payload_json, updated_at)
VALUES (?, ?, ?, ?, ?, ?)
ON DUPLICATE KEY UPDATE name=VALUES(name), scope=VALUES(scope), payload_json=VALUES(payload_json), updated_at=VALUES(updated_at)`;
    }
  }

  // PostgreSQL
  switch (table) {
    case 'datasources':
      return `INSERT INTO askdata_datasources (id, name, engine, protection, status, description, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7)
ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, engine=EXCLUDED.engine, protection=EXCLUDED.protection, status=EXCLUDED.status, description=EXCLUDED.description, updated_at=EXCLUDED.updated_at`;
    case 'table_meta':
      return `INSERT INTO askdata_table_meta (ds_id, table_name, manual_remark, db_remark, ai_remark, effective_remark, remark_src, fields_json, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
ON CONFLICT (ds_id, table_name) DO UPDATE SET manual_remark=EXCLUDED.manual_remark, db_remark=EXCLUDED.db_remark, ai_remark=EXCLUDED.ai_remark, effective_remark=EXCLUDED.effective_remark, remark_src=EXCLUDED.remark_src, fields_json=EXCLUDED.fields_json, updated_at=EXCLUDED.updated_at`;
    case 'metrics':
      return `INSERT INTO askdata_metrics (id, code, name, domain, status, mgmt_open, exec_open, definition, sqls_json, updated_at)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (id) DO UPDATE SET code=EXCLUDED.code, name=EXCLUDED.name, domain=EXCLUDED.domain, status=EXCLUDED.status, mgmt_open=EXCLUDED.mgmt_open, exec_open=EXCLUDED.exec_open, definition=EXCLUDED.definition, sqls_json=EXCLUDED.sqls_json, updated_at=EXCLUDED.updated_at`;
    case 'collections':
      return `INSERT INTO askdata_collections (id, name, source_table, source_name, engine, sync_mode, schedule, row_count, last_sync_at, status)
VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name, source_table=EXCLUDED.source_table, source_name=EXCLUDED.source_name, engine=EXCLUDED.engine, sync_mode=EXCLUDED.sync_mode, schedule=EXCLUDED.schedule, row_count=EXCLUDED.row_count, last_sync_at=EXCLUDED.last_sync_at, status=EXCLUDED.status`;
    case 'agents_skills':
      return `INSERT INTO askdata_agents_skills (kind, id, name, scope, payload_json, updated_at)
VALUES ($1, $2, $3, $4, $5, $6)
ON CONFLICT (kind, id) DO UPDATE SET name=EXCLUDED.name, scope=EXCLUDED.scope, payload_json=EXCLUDED.payload_json, updated_at=EXCLUDED.updated_at`;
  }
}

export class RelationalMetaDbAdapter {
  constructor(
    public readonly dialect: 'mssql' | 'mysql' | 'postgres',
    private readonly executor: MetaDbExecutor
  ) {}

  async ensureSchema(): Promise<{ dialect: string; statements: number }> {
    const ddls = buildMetaSchemaDdl(this.dialect);
    for (const ddl of ddls) {
      await this.executor.query(ddl);
    }
    return { dialect: this.dialect, statements: ddls.length };
  }

  async saveWorkbench(state: WorkbenchState, collections: CollectionTableItem[] = []): Promise<MetaDbSyncStats> {
    const updatedAt = nowIso();
    const stats: MetaDbSyncStats = {
      datasources: 0,
      tables: 0,
      metrics: 0,
      collections: 0,
      agentsAndSkills: 0,
    };

    const dsSql = buildUpsertSql(this.dialect, 'datasources');
    for (const ds of state.dataSources) {
      const params =
        this.dialect === 'mssql'
          ? {
              id: ds.id,
              name: ds.name,
              engine: ds.type,
              protection: ds.protection || null,
              status: ds.status,
              description: ds.desc || null,
              updated_at: updatedAt,
            }
          : [ds.id, ds.name, ds.type, ds.protection || null, ds.status, ds.desc || null, updatedAt];
      await this.executor.query(dsSql, params);
      stats.datasources++;
    }

    const tblSql = buildUpsertSql(this.dialect, 'table_meta');
    for (const [tableName, meta] of Object.entries(state.tableMeta)) {
      const fieldsJson = JSON.stringify(meta.fields || []);
      const params =
        this.dialect === 'mssql'
          ? {
              ds_id: meta.dsId,
              table_name: tableName,
              manual_remark: meta.manualRemark || null,
              db_remark: meta.dbRemark || null,
              ai_remark: meta.aiRemark || null,
              effective_remark: meta.remark || null,
              remark_src: meta.remarkSrc,
              fields_json: fieldsJson,
              updated_at: updatedAt,
            }
          : [
              meta.dsId,
              tableName,
              meta.manualRemark || null,
              meta.dbRemark || null,
              meta.aiRemark || null,
              meta.remark || null,
              meta.remarkSrc,
              fieldsJson,
              updatedAt,
            ];
      await this.executor.query(tblSql, params);
      stats.tables++;
    }

    const metricSql = buildUpsertSql(this.dialect, 'metrics');
    for (const m of state.metrics) {
      const sqlsJson = JSON.stringify(m.sqls || {});
      const mgmtOpen = this.dialect === 'postgres' ? Boolean(m.mgmtOpen) : m.mgmtOpen ? 1 : 0;
      const execOpen = this.dialect === 'postgres' ? Boolean(m.execOpen) : m.execOpen ? 1 : 0;
      const params =
        this.dialect === 'mssql'
          ? {
              id: m.id,
              code: m.code,
              name: m.name,
              domain: m.domain,
              status: m.status,
              mgmt_open: mgmtOpen,
              exec_open: execOpen,
              definition: m.definition || null,
              sqls_json: sqlsJson,
              updated_at: updatedAt,
            }
          : [m.id, m.code, m.name, m.domain, m.status, mgmtOpen, execOpen, m.definition || null, sqlsJson, updatedAt];
      await this.executor.query(metricSql, params);
      stats.metrics++;
    }

    const colSql = buildUpsertSql(this.dialect, 'collections');
    for (const c of collections) {
      const params =
        this.dialect === 'mssql'
          ? {
              id: c.id,
              name: c.name,
              source_table: c.sourceTable,
              source_name: c.sourceName,
              engine: c.engine,
              sync_mode: c.syncMode,
              schedule: c.schedule || null,
              row_count: c.rowCount,
              last_sync_at: c.lastSyncAt || null,
              status: c.status,
            }
          : [c.id, c.name, c.sourceTable, c.sourceName, c.engine, c.syncMode, c.schedule || null, c.rowCount, c.lastSyncAt || null, c.status];
      await this.executor.query(colSql, params);
      stats.collections++;
    }

    const asSql = buildUpsertSql(this.dialect, 'agents_skills');
    for (const ag of state.agents) {
      const payload = JSON.stringify(ag);
      const params =
        this.dialect === 'mssql'
          ? { kind: 'agent', id: ag.id, name: ag.name, scope: ag.shareScope || null, payload_json: payload, updated_at: updatedAt }
          : ['agent', ag.id, ag.name, ag.shareScope || null, payload, updatedAt];
      await this.executor.query(asSql, params);
      stats.agentsAndSkills++;
    }
    for (const sk of state.skills) {
      const payload = JSON.stringify(sk);
      const params =
        this.dialect === 'mssql'
          ? { kind: 'skill', id: sk.id, name: sk.name, scope: sk.scope || null, payload_json: payload, updated_at: updatedAt }
          : ['skill', sk.id, sk.name, sk.scope || null, payload, updatedAt];
      await this.executor.query(asSql, params);
      stats.agentsAndSkills++;
    }

    return stats;
  }

  async loadWorkbench(): Promise<{
    dataSources: DataSourceItem[];
    tableMeta: Record<string, TableMeta>;
    metrics: MetricItem[];
    collections: CollectionTableItem[];
    agents: AgentItem[];
    skills: SkillItem[];
  }> {
    const tblPrefix = this.dialect === 'mssql' ? 'dbo.' : '';
    const [dsRes, metaRes, metricRes, colRes, asRes] = await Promise.all([
      this.executor.query(`SELECT id, name, engine, protection, status, description FROM ${tblPrefix}askdata_datasources`),
      this.executor.query(
        `SELECT ds_id, table_name, manual_remark, db_remark, ai_remark, effective_remark, remark_src, fields_json FROM ${tblPrefix}askdata_table_meta`
      ),
      this.executor.query(
        `SELECT id, code, name, domain, status, mgmt_open, exec_open, definition, sqls_json FROM ${tblPrefix}askdata_metrics`
      ),
      this.executor.query(
        `SELECT id, name, source_table, source_name, engine, sync_mode, schedule, row_count, last_sync_at, status FROM ${tblPrefix}askdata_collections`
      ),
      this.executor.query(`SELECT kind, id, name, scope, payload_json FROM ${tblPrefix}askdata_agents_skills`),
    ]);

    const dataSources: DataSourceItem[] = dsRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      type: (r.engine as DataSourceItem['type']) || 'tsql',
      status: r.status === 'planned' ? 'planned' : 'connected',
      protection: String(r.protection || ''),
      tables: 0,
      desc: String(r.description || ''),
    }));

    const tableMeta: Record<string, TableMeta> = {};
    for (const r of metaRes.rows) {
      const tName = String(r.table_name);
      let fields: TableMeta['fields'] = [];
      try {
        fields = JSON.parse(String(r.fields_json || '[]')) as TableMeta['fields'];
      } catch {
        fields = [];
      }
      tableMeta[tName] = {
        dsId: String(r.ds_id),
        remark: String(r.effective_remark || ''),
        remarkSrc: (r.remark_src as TableMeta['remarkSrc']) || '库注释',
        manualRemark: r.manual_remark ? String(r.manual_remark) : undefined,
        dbRemark: r.db_remark ? String(r.db_remark) : undefined,
        aiRemark: r.ai_remark ? String(r.ai_remark) : undefined,
        fields,
      };
    }

    // Backfill datasource table counts from loaded tableMeta
    for (const ds of dataSources) {
      ds.tables = Object.values(tableMeta).filter((tm) => tm.dsId === ds.id).length;
    }

    const metrics: MetricItem[] = metricRes.rows.map((r) => {
      let sqls: MetricItem['sqls'] = { tsql: '', mysql: '', databricks: '' };
      try {
        sqls = JSON.parse(String(r.sqls_json || '{}')) as MetricItem['sqls'];
      } catch {
        // leave empty sql map
      }
      return {
        id: String(r.id),
        code: String(r.code),
        name: String(r.name),
        domain: String(r.domain),
        status: (r.status as MetricItem['status']) || 'draft',
        mgmtOpen: Boolean(Number(r.mgmt_open ?? 0) || r.mgmt_open === true),
        execOpen: Boolean(Number(r.exec_open ?? 0) || r.exec_open === true),
        owner: 'CRM 数据团队',
        updatedAt: String(r.updated_at || ''),
        definition: String(r.definition || ''),
        sqls,
        audit: [],
      };
    });

    const collections: CollectionTableItem[] = colRes.rows.map((r) => ({
      id: String(r.id),
      name: String(r.name),
      sourceTable: String(r.source_table),
      sourceName: String(r.source_name),
      engine: (r.engine as CollectionTableItem['engine']) || 'tsql',
      syncMode: r.sync_mode === '全量' ? '全量' : '增量',
      schedule: String(r.schedule || ''),
      rowCount: Number(r.row_count || 0),
      lastSyncAt: String(r.last_sync_at || ''),
      status: r.status === 'warning' ? 'warning' : 'normal',
    }));

    const agents: AgentItem[] = [];
    const skills: SkillItem[] = [];
    for (const r of asRes.rows) {
      try {
        const parsed = JSON.parse(String(r.payload_json || '{}'));
        if (r.kind === 'agent') agents.push(parsed as AgentItem);
        if (r.kind === 'skill') skills.push(parsed as SkillItem);
      } catch {
        // skip corrupt row
      }
    }

    return { dataSources, tableMeta, metrics, collections, agents, skills };
  }

  async close(): Promise<void> {
    if (this.executor.close) await this.executor.close();
  }
}

export async function createLiveMetaDbAdapter(config: MetaDbConfig): Promise<RelationalMetaDbAdapter> {
  if (config.engine === 'json') {
    throw new Error('META_DB_ENGINE_IS_JSON');
  }

  if (config.engine === 'mssql') {
    const mssql = await import('mssql');
    const pool = await new mssql.default.ConnectionPool({
      server: config.host || '127.0.0.1',
      port: config.port || 1433,
      user: config.user,
      password: config.password,
      database: config.database,
      options: {
        encrypt: Boolean(config.encrypt),
        trustServerCertificate: config.trustServerCertificate !== false,
      },
      connectionTimeout: 8000,
      requestTimeout: 15000,
    }).connect();

    return new RelationalMetaDbAdapter('mssql', {
      query: async (sqlText, params) => {
        const req = pool.request();
        if (params && !Array.isArray(params)) {
          for (const [k, v] of Object.entries(params)) {
            req.input(k, v as never);
          }
        }
        const res = await req.query(sqlText);
        return { rows: (res.recordset || []) as Array<Record<string, unknown>> };
      },
      close: async () => {
        await pool.close();
      },
    });
  }

  if (config.engine === 'mysql') {
    const mysql = await import('mysql2/promise');
    const pool = mysql.createPool({
      host: config.host || '127.0.0.1',
      port: config.port || 3306,
      user: config.user,
      password: config.password,
      database: config.database,
      waitForConnections: true,
      connectionLimit: 4,
      connectTimeout: 8000,
    });

    return new RelationalMetaDbAdapter('mysql', {
      query: async (sqlText, params) => {
        const [rows] = await pool.execute(sqlText, Array.isArray(params) ? (params as never[]) : []);
        return { rows: Array.isArray(rows) ? (rows as Array<Record<string, unknown>>) : [] };
      },
      close: async () => {
        await pool.end();
      },
    });
  }

  // PostgreSQL optional dynamic import so builds remain lean when `pg` isn't installed
  let pgMod: { Pool?: new (opts: Record<string, unknown>) => { query: (sql: string, vals?: unknown[]) => Promise<{ rows: Array<Record<string, unknown>> }>; end: () => Promise<void> } };
  try {
    const moduleName = 'pg';
    pgMod = (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ moduleName)) as typeof pgMod;
  } catch {
    throw new Error('PG_DRIVER_NOT_INSTALLED: 请先安装 optional dependency `pg` 后启用 PostgreSQL 元数据持久化');
  }
  if (!pgMod.Pool) {
    throw new Error('PG_DRIVER_INVALID');
  }
  const pool = new pgMod.Pool(
    config.connectionString
      ? { connectionString: config.connectionString, connectionTimeoutMillis: 8000 }
      : {
          host: config.host || '127.0.0.1',
          port: config.port || 5432,
          user: config.user,
          password: config.password,
          database: config.database,
          connectionTimeoutMillis: 8000,
        }
  );
  return new RelationalMetaDbAdapter('postgres', {
    query: async (sqlText, params) => {
      const res = await pool.query(sqlText, Array.isArray(params) ? params : undefined);
      return { rows: res.rows || [] };
    },
    close: async () => {
      await pool.end();
    },
  });
}
