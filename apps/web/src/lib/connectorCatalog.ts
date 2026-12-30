import type { SqlDialect } from '@/types/askdata';

export type ConnectorEngine = 'mysql' | 'mssql';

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
