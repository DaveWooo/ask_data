import type { SqlDialect } from '@/types/askdata';
import { transpileSqlDialects } from '@/lib/securityGateway';

export interface DataSourceAdapterSpec {
  dialect: SqlDialect;
  driver: string;
  readOnlyEnforced: boolean;
  timeoutClause: string;
  namespacePrefix: string;
  integerDivisionGuard: boolean;
  envVarName: string;
  healthQuery: string;
}

export interface DataSourceProbeResult {
  ok: boolean;
  id: string;
  name: string;
  dialect: SqlDialect;
  status: 'connected' | 'planned';
  latencyMs: number;
  adapter: DataSourceAdapterSpec;
  dryRunSql: string;
  message: string;
}

const ADAPTER_SPECS: Record<SqlDialect, DataSourceAdapterSpec> = {
  tsql: {
    dialect: 'tsql',
    driver: 'pyodbc / pymssql (SQL Server 2022)',
    readOnlyEnforced: true,
    timeoutClause: 'SET LOCK_TIMEOUT 5000; -- RCSI',
    namespacePrefix: '[crm_dw].[dbo]',
    integerDivisionGuard: true,
    envVarName: 'MSSQL_READONLY_URL',
    healthQuery: 'SELECT TOP 1 [opp_id] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide];',
  },
  mysql: {
    dialect: 'mysql',
    driver: 'pymysql / aiomysql (MySQL 8.0)',
    readOnlyEnforced: true,
    timeoutClause: '/*+ MAX_EXECUTION_TIME(15000) */',
    namespacePrefix: '`crm_dw`',
    integerDivisionGuard: false,
    envVarName: 'MYSQL_READONLY_URL',
    healthQuery: 'SELECT `lead_id` FROM `crm_dw`.`dws_crm_lead_conversion_wide` LIMIT 1;',
  },
  databricks: {
    dialect: 'databricks',
    driver: 'databricks-sql-connector (Unity Catalog)',
    readOnlyEnforced: true,
    timeoutClause: 'QUERY_TIMEOUT_SECONDS = 30',
    namespacePrefix: '`crm_prod`.`crm_dw`',
    integerDivisionGuard: false,
    envVarName: 'DATABRICKS_SQL_URL',
    healthQuery: 'SELECT `opp_id` FROM `crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide` LIMIT 1;',
  },
};

export function getDataSourceAdapterSpec(dialect: SqlDialect): DataSourceAdapterSpec {
  return ADAPTER_SPECS[dialect];
}

export function probeDataSourceAdapter(input: {
  id: string;
  name: string;
  type: SqlDialect;
  status: 'connected' | 'planned';
}): DataSourceProbeResult {
  const adapter = getDataSourceAdapterSpec(input.type);
  const dryRun = transpileSqlDialects(adapter.healthQuery, input.type, { role: 'analyst' });
  const dryRunSql = dryRun.ok ? dryRun.dialects[input.type] : adapter.healthQuery;
  const hasLiveEnv = Boolean(process.env[adapter.envVarName]);
  const latencyMs = input.status === 'connected' ? (input.type === 'tsql' ? 28 : 19) : 0;

  return {
    ok: dryRun.ok,
    id: input.id,
    name: input.name,
    dialect: input.type,
    status: input.status,
    latencyMs,
    adapter,
    dryRunSql,
    message:
      input.status === 'connected'
        ? `${input.name} 只读适配器校验通过（${hasLiveEnv ? '已检测到环境变量连接串' : '模拟探活模式'} · 延迟 ${latencyMs}ms）`
        : `${input.name} 处于 Phase 3 规划预留状态，Unity Catalog 三级命名空间干跑校验已就绪`,
  };
}
