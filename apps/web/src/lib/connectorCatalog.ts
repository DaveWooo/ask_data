import type { FieldMeta, SqlDialect, TableMeta } from '@/types/askdata';

export type ConnectorEngine = 'mysql' | 'mssql';

export interface ConnectorCatalogItem {
  id: string;
  category: 'file' | 'database' | 'bigdata';
  name: string;
  subtitle: string;
  description?: string;
  tier?: 'free' | 'pro' | 'one';
  engine?: ConnectorEngine | 'databricks' | 'excel';
  defaultPort?: number;
  supported: boolean;
}

export interface TableColumnSchema {
  name: string;
  dataType: string;
  nullable: boolean;
  key?: 'PK' | 'FK' | '';
  comment?: string;
}

export interface LineageNode {
  id: string;
  label: string;
  layer: 'raw' | 'dwd' | 'dws' | 'metric';
  engine?: string;
  rowCount?: number;
}

export interface LineageEdge {
  from: string;
  to: string;
  relation: 'fk' | 'etl' | 'view' | 'metric';
  via?: string;
}

export interface TableSchemaInfo {
  table: string;
  tableType: 'BASE TABLE' | 'VIEW';
  rowEstimate?: number;
  /** 表备注（数据库原生注释或人工填写） */
  comment?: string;
  columns: TableColumnSchema[];
}

/** 列的数据画像（采样统计），用于 NL2SQL 提示与语义层 AI 匹配 */
export interface ColumnProfileStat {
  column: string;
  totalRows: number;
  nullRatio: number;
  distinctCount: number | null;
  min?: number | string;
  max?: number | string;
  samples: string[];
}

export const MAX_REMARK_LENGTH = 255;

export function parseSampleCsv(csvText: string): string[][] {
  const cleaned = (csvText || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) return [];
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  return lines.map((line) => {
    const out: string[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  });
}

/**
 * 基于采样行计算列的画像：总行数、空值率、去重值数、最小/最大值与前 5 个样例值。
 * 不依赖数据库执行，便于单元测试与离线数据源复用。
 */
export function profileSampleColumns(headers: string[], rows: string[][]): ColumnProfileStat[] {
  const total = rows.length;
  return headers.map((col, idx) => {
    const values = rows.map((r) => (r[idx] ?? '').trim());
    const nonEmpty = values.filter((v) => v !== '' && v.toLowerCase() !== 'null');
    const distinct = new Set(nonEmpty);
    const numeric = nonEmpty
      .map((v) => Number(v.replace(/[¥,，\s]/g, '')))
      .filter((n) => Number.isFinite(n));
    const isNumeric = numeric.length > 0 && numeric.length >= nonEmpty.length * 0.8;
    const samples = Array.from(distinct).slice(0, 5);
    const stat: ColumnProfileStat = {
      column: col,
      totalRows: total,
      nullRatio: total > 0 ? Math.round(((total - nonEmpty.length) / total) * 1000) / 1000 : 0,
      distinctCount: distinct.size,
      samples,
    };
    if (isNumeric && numeric.length > 0) {
      stat.min = Math.min(...numeric);
      stat.max = Math.max(...numeric);
    } else if (nonEmpty.length > 0) {
      const sorted = [...nonEmpty].sort();
      stat.min = sorted[0];
      stat.max = sorted[sorted.length - 1];
    }
    return stat;
  });
}

export interface SchemaLineageSnapshot {
  ok: boolean;
  engine: ConnectorEngine | 'databricks' | 'mock';
  mode: 'live' | 'snapshot';
  syncedAt: string;
  tables: TableSchemaInfo[];
  nodes: LineageNode[];
  edges: LineageEdge[];
  message: string;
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
  // 文件
  {
    id: 'excel',
    category: 'file',
    name: 'Excel / CSV',
    subtitle: '.xlsx / .xls / .csv',
    description: '上传本地表格文件，自动解析表头并执行 PII 敏感列检测脱敏后用于分析查询。',
    tier: 'free',
    engine: 'excel',
    supported: true,
  },
  {
    id: 'workbook',
    category: 'file',
    name: '工作簿',
    subtitle: '多 Sheet 联合导入',
    description: '将多工作表自动识别为主外键关系并同步为可关联查询的数据集。',
    tier: 'one',
    supported: false,
  },
  // 数据库
  {
    id: 'mysql',
    category: 'database',
    name: 'MySQL',
    subtitle: '5.7 / 8.0 只读连接器',
    description: '直连 MySQL 只读副本，同步 information_schema 表结构、外键与视图血缘并执行只读查询。',
    tier: 'free',
    engine: 'mysql',
    defaultPort: 3306,
    supported: true,
  },
  {
    id: 'mssql',
    category: 'database',
    name: 'SQL Server',
    subtitle: '2012 / 2016 / 2022 只读连接器',
    description: '直连 SQL Server 2022 只读副本，同步表结构、外键与视图依赖血缘，支持 T-SQL 安全查询。',
    tier: 'free',
    engine: 'mssql',
    defaultPort: 1433,
    supported: true,
  },
  {
    id: 'postgres',
    category: 'database',
    name: 'PostgreSQL',
    subtitle: '9 / 14 / 15 / 16',
    description: '连接 PostgreSQL 业务库或分析库，直接同步元数据并执行自然语言查询。',
    tier: 'free',
    defaultPort: 5432,
    supported: false,
  },
  {
    id: 'polardb_mysql',
    category: 'database',
    name: 'PolarDB',
    subtitle: 'MySQL 5.7 / 8.0',
    description: '阿里云 PolarDB MySQL 兼容版，支持只读节点直连与自动血缘采集。',
    tier: 'pro',
    defaultPort: 3306,
    supported: false,
  },
  {
    id: 'polardb_pg',
    category: 'database',
    name: 'PolarDB',
    subtitle: 'PostgreSQL 14/15/16',
    description: '阿里云 PolarDB PostgreSQL 兼容版，适用于高并发分析与报表查询。',
    tier: 'pro',
    defaultPort: 5432,
    supported: false,
  },
  {
    id: 'oceanbase',
    category: 'database',
    name: 'OceanBase',
    subtitle: '4.2.2',
    description: '分布式关系型数据库，支持 MySQL/Oracle 兼容租户只读接入。',
    tier: 'pro',
    defaultPort: 2881,
    supported: false,
  },
  {
    id: 'dameng',
    category: 'database',
    name: '达梦',
    subtitle: 'DM8',
    description: '国产信创达梦 DM8 数据库连接器，规划支持元数据同步与只读查询。',
    tier: 'pro',
    defaultPort: 5236,
    supported: false,
  },
  {
    id: 'xugu',
    category: 'database',
    name: '虚谷',
    subtitle: 'V11 / V12',
    description: '虚谷分布式数据库，适合政企信创 CRM 场景规划预留。',
    tier: 'pro',
    defaultPort: 5138,
    supported: false,
  },
  {
    id: 'tidb',
    category: 'database',
    name: 'TiDB',
    subtitle: '8.1.0',
    description: 'HTAP 分布式数据库，兼容 MySQL 协议进行在线分析查询。',
    tier: 'pro',
    defaultPort: 4000,
    supported: false,
  },
  {
    id: 'oracle',
    category: 'database',
    name: 'Oracle',
    subtitle: '18c / 12c',
    description: '连接业务数据库或数仓后，可以直接询问订单、销售额等数据，按门店或月份比较结果。',
    tier: 'pro',
    defaultPort: 1521,
    supported: false,
  },
  {
    id: 'gaussdb',
    category: 'database',
    name: 'GaussDB',
    subtitle: '主备版',
    description: '华为云 GaussDB 企业级数据库只读接入预留。',
    tier: 'pro',
    defaultPort: 8000,
    supported: false,
  },
  {
    id: 'tdsql_mysql',
    category: 'database',
    name: 'TDSQL',
    subtitle: 'MySQL',
    description: '腾讯云 TDSQL MySQL 引擎只读接入预留。',
    tier: 'pro',
    defaultPort: 3306,
    supported: false,
  },
  {
    id: 'tdsql_pg',
    category: 'database',
    name: 'TDSQL',
    subtitle: 'PostgreSQL',
    description: '腾讯云 TDSQL PostgreSQL 引擎只读接入预留。',
    tier: 'pro',
    defaultPort: 5432,
    supported: false,
  },
  {
    id: 'kingbase',
    category: 'database',
    name: '金仓 KingbaseES',
    subtitle: 'V8',
    description: '人大金仓 KingbaseES V8 信创数据库接入预留。',
    tier: 'pro',
    defaultPort: 54321,
    supported: false,
  },
  {
    id: 'gbase',
    category: 'database',
    name: 'GBase 8c',
    subtitle: 'V5',
    description: '南大通用 GBase 8c 分布式分析数据库预留。',
    tier: 'pro',
    defaultPort: 15432,
    supported: false,
  },
  {
    id: 'yashandb',
    category: 'database',
    name: '崖山 YashanDB',
    subtitle: '23.2',
    description: '崖山 YashanDB 原生数据库只读接入预留。',
    tier: 'pro',
    defaultPort: 1688,
    supported: false,
  },
  {
    id: 'dap',
    category: 'database',
    name: 'DAP',
    subtitle: 'Beta',
    description: '数据访问代理连接器，支持统一只读网关接入。',
    tier: 'pro',
    supported: false,
  },
  {
    id: 'highgo',
    category: 'database',
    name: '瀚高 HighGo',
    subtitle: 'V9.0',
    description: '瀚高 HighGo 数据库只读接入预留。',
    tier: 'pro',
    defaultPort: 5866,
    supported: false,
  },
  {
    id: 'vastbase',
    category: 'database',
    name: '海量 Vastbase',
    subtitle: 'G100 V2.2 / V3.0',
    description: '海量数据 Vastbase G100 只读接入预留。',
    tier: 'pro',
    defaultPort: 5432,
    supported: false,
  },
  {
    id: 'halo',
    category: 'database',
    name: '羲和 Halo',
    subtitle: '通用',
    description: '羲和 Halo 通用数据库只读接入预留。',
    tier: 'pro',
    supported: false,
  },
  // 大数据 / 湖仓
  {
    id: 'databricks',
    category: 'bigdata',
    name: 'Databricks SQL',
    subtitle: 'Unity Catalog 湖仓',
    description: 'Phase 3 数仓升级预留连接器，启用后自动复用全部 YAML 语义指标与血缘关系。',
    tier: 'free',
    engine: 'databricks',
    defaultPort: 443,
    supported: true,
  },
  {
    id: 'clickhouse',
    category: 'bigdata',
    name: 'ClickHouse',
    subtitle: '22.12+',
    description: '高性能列存分析引擎，适合亿级 CRM 行为日志聚合。',
    tier: 'pro',
    defaultPort: 8123,
    supported: false,
  },
  {
    id: 'doris',
    category: 'bigdata',
    name: 'Doris',
    subtitle: '3.0.5',
    description: 'Apache Doris MPP 实时数仓只读接入预留。',
    tier: 'pro',
    defaultPort: 9030,
    supported: false,
  },
  {
    id: 'starrocks',
    category: 'bigdata',
    name: 'StarRocks',
    subtitle: '3.x',
    description: 'StarRocks 极速统一分析型数据库预留。',
    tier: 'pro',
    defaultPort: 9030,
    supported: false,
  },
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

export function buildFallbackSchemaLineage(
  engine: ConnectorEngine | 'databricks',
  tables: string[]
): SchemaLineageSnapshot {
  const now = new Date().toISOString().replace('T', ' ').slice(0, 16);
  const picked =
    tables.length > 0
      ? tables
      : engine === 'mysql'
        ? ['crm_dw.dws_crm_lead_conversion_wide', 'crm_dw.dim_channel_cost']
        : engine === 'databricks'
          ? ['crm_prod.crm_dw.dws_crm_opp_funnel_wide', 'crm_prod.crm_dw.dws_crm_lead_conversion_wide']
          : ['crm_dw.dbo.dws_crm_opp_funnel_wide', 'crm_dw.dbo.dws_crm_customer_lifecycle_wide'];

  const tableSchemas: TableSchemaInfo[] = picked.map((t) => {
    const short = t.split('.').pop() || t;
    if (short.includes('lead')) {
      return {
        table: t,
        tableType: 'BASE TABLE',
        rowEstimate: 182450,
        columns: [
          { name: 'lead_id', dataType: 'BIGINT', nullable: false, key: 'PK', comment: '线索唯一主键' },
          { name: 'channel_id', dataType: 'VARCHAR(32)', nullable: false, key: 'FK', comment: '关联 dim_channel_cost.channel_id' },
          { name: 'channel_name', dataType: 'VARCHAR(64)', nullable: true, comment: '投放渠道名称' },
          { name: 'is_valid_lead', dataType: 'TINYINT', nullable: false, comment: '是否有效线索（1/0）' },
          { name: 'is_mql', dataType: 'TINYINT', nullable: false, comment: '是否转化为 MQL' },
          { name: 'lead_cost', dataType: 'DECIMAL(18,2)', nullable: true, comment: '线索获客成本（元）' },
          { name: 'created_at', dataType: 'DATETIME', nullable: false, comment: '线索创建时间' },
        ],
      };
    }
    if (short.includes('channel')) {
      return {
        table: t,
        tableType: 'BASE TABLE',
        rowEstimate: 128,
        columns: [
          { name: 'channel_id', dataType: 'VARCHAR(32)', nullable: false, key: 'PK', comment: '渠道主键' },
          { name: 'channel_group', dataType: 'VARCHAR(32)', nullable: false, comment: '渠道分组（信息流/SEM/活动）' },
          { name: 'monthly_budget', dataType: 'DECIMAL(18,2)', nullable: false, comment: '月度预算' },
        ],
      };
    }
    if (short.includes('lifecycle')) {
      return {
        table: t,
        tableType: 'BASE TABLE',
        rowEstimate: 12840,
        columns: [
          { name: 'customer_id', dataType: 'BIGINT', nullable: false, key: 'PK', comment: '客户主键' },
          { name: 'region_code', dataType: 'VARCHAR(16)', nullable: false, comment: '所属大区（RLS）' },
          { name: 'arr_amount', dataType: 'DECIMAL(18,2)', nullable: false, comment: '年度经常性收入 ARR' },
          { name: 'renewal_flag', dataType: 'TINYINT', nullable: false, comment: '是否续约' },
          { name: 'ndr_ratio', dataType: 'DECIMAL(8,4)', nullable: true, comment: '净收入留存率' },
        ],
      };
    }
    return {
      table: t,
      tableType: 'BASE TABLE',
      rowEstimate: 48620,
      columns: [
        { name: 'opp_id', dataType: 'BIGINT', nullable: false, key: 'PK', comment: '商机主键' },
        { name: 'lead_id', dataType: 'BIGINT', nullable: true, key: 'FK', comment: '来源线索 ID' },
        { name: 'region_code', dataType: 'VARCHAR(16)', nullable: false, comment: '大区编码（RLS 隔离）' },
        { name: 'owner_user_id', dataType: 'VARCHAR(32)', nullable: false, comment: '负责销售 ID（RLS 隔离）' },
        { name: 'stage_code', dataType: 'VARCHAR(24)', nullable: false, comment: '漏斗阶段' },
        { name: 'is_won', dataType: 'TINYINT', nullable: false, comment: '是否赢单' },
        { name: 'amount_cny', dataType: 'DECIMAL(18,2)', nullable: false, comment: '商机金额（元）' },
        { name: 'closed_at', dataType: 'DATE', nullable: true, comment: '预计/实际关单日期' },
      ],
    };
  });

  const nodes: LineageNode[] = [];
  const edges: LineageEdge[] = [];
  const addedNodes = new Set<string>();
  const addNode = (n: LineageNode) => {
    if (!addedNodes.has(n.id)) {
      addedNodes.add(n.id);
      nodes.push(n);
    }
  };

  if (engine === 'mysql') {
    addNode({ id: 'raw_ads_lead', label: 'ods_ads_lead_raw', layer: 'raw', engine: 'MySQL', rowCount: 210400 });
    addNode({ id: 'raw_ads_spend', label: 'ods_ads_spend_daily', layer: 'raw', engine: 'MySQL', rowCount: 36500 });
    addNode({ id: 'dwd_lead_clean', label: 'dwd_crm_lead_clean', layer: 'dwd', engine: 'MySQL', rowCount: 185900 });
    addNode({ id: 'dws_lead_wide', label: 'dws_crm_lead_conversion_wide', layer: 'dws', engine: 'MySQL', rowCount: 182450 });
    addNode({ id: 'met_mql_rate', label: 'MQL 转化率', layer: 'metric' });
    addNode({ id: 'met_cpl', label: '有效线索成本 CPL', layer: 'metric' });
    edges.push(
      { from: 'raw_ads_lead', to: 'dwd_lead_clean', relation: 'etl', via: '去重与清洗' },
      { from: 'raw_ads_spend', to: 'dws_lead_wide', relation: 'etl', via: 'channel_id + dt' },
      { from: 'dwd_lead_clean', to: 'dws_lead_wide', relation: 'view', via: 'lead_id' },
      { from: 'dws_lead_wide', to: 'met_mql_rate', relation: 'metric', via: 'COUNT(is_mql)/COUNT(*)' },
      { from: 'dws_lead_wide', to: 'met_cpl', relation: 'metric', via: 'SUM(lead_cost)/COUNT(is_valid_lead)' }
    );
  } else {
    const labelPrefix = engine === 'databricks' ? 'Unity Catalog' : 'SQL Server';
    addNode({ id: 'raw_crm_opp', label: 'ods_crm_opportunity', layer: 'raw', engine: labelPrefix, rowCount: 54120 });
    addNode({ id: 'raw_crm_stage', label: 'ods_crm_stage_history', layer: 'raw', engine: labelPrefix, rowCount: 238400 });
    addNode({ id: 'raw_crm_acct', label: 'ods_crm_account', layer: 'raw', engine: labelPrefix, rowCount: 13200 });
    addNode({ id: 'dwd_opp_snap', label: 'dwd_crm_opp_snapshot', layer: 'dwd', engine: labelPrefix, rowCount: 49800 });
    addNode({ id: 'dws_opp_wide', label: 'dws_crm_opp_funnel_wide', layer: 'dws', engine: labelPrefix, rowCount: 48620 });
    addNode({ id: 'dws_life_wide', label: 'dws_crm_customer_lifecycle_wide', layer: 'dws', engine: labelPrefix, rowCount: 12840 });
    addNode({ id: 'met_win_rate', label: '商机赢单率', layer: 'metric' });
    addNode({ id: 'met_avg_cycle', label: '平均赢单周期', layer: 'metric' });
    addNode({ id: 'met_ndr', label: '客户 NDR 留存率', layer: 'metric' });
    edges.push(
      { from: 'raw_crm_opp', to: 'dwd_opp_snap', relation: 'etl', via: 'opp_id' },
      { from: 'raw_crm_stage', to: 'dwd_opp_snap', relation: 'fk', via: 'opp_id' },
      { from: 'dwd_opp_snap', to: 'dws_opp_wide', relation: 'view', via: 'opp_id' },
      { from: 'raw_crm_acct', to: 'dws_life_wide', relation: 'etl', via: 'customer_id' },
      { from: 'dws_opp_wide', to: 'met_win_rate', relation: 'metric', via: 'is_won / closed' },
      { from: 'dws_opp_wide', to: 'met_avg_cycle', relation: 'metric', via: 'DATEDIFF(created, closed)' },
      { from: 'dws_life_wide', to: 'met_ndr', relation: 'metric', via: 'SUM(arr_curr)/SUM(arr_prev)' }
    );
  }

  return {
    ok: true,
    engine,
    mode: 'snapshot',
    syncedAt: now,
    tables: tableSchemas,
    nodes,
    edges,
    message: `已生成表结构与血缘快照（${tableSchemas.length} 张表，${nodes.length} 个血缘节点，${edges.length} 条依赖边）`,
  };
}

/* ------------------------------------------------------------------ *
 * 元数据 → 语义层映射：把从数据库同步到的表结构写入 state.tableMeta，
 * 为每个字段生成可编辑的语义类型、AI 索引默认值、脱敏默认值与隐藏标记。
 * 对齐 AskTable「表与字段备注」的优先级：人工 > 数据库原生注释 > AI 生成。
 * ------------------------------------------------------------------ */

export type SemanticColumnType =
  | '主键'
  | '外键'
  | '实体'
  | '数值'
  | '货币'
  | '地理'
  | '枚举文本'
  | '文本'
  | '时间'
  | '布尔';

export function inferSemanticType(
  name: string,
  dataType: string,
  comment?: string
): SemanticColumnType {
  const n = name.toLowerCase();
  const t = (dataType || '').toUpperCase();
  if (n === 'id' || n.endsWith('_id')) return '主键';
  if (/_id$|_by$/.test(n) && !n.endsWith('user_id') && comment && /外键|关联/i.test(comment)) return '外键';
  if (/date|time|_at$|_dt$|created|updated/.test(n) || /DATE|TIME/.test(t)) return '时间';
  if (/phone|mobile|email|name|title|remark|desc|comment|url/.test(n) || /CHAR|TEXT/.test(t)) return '文本';
  if (/amount|price|cost|fee|revenue|acv|value|margin/.test(n)) return '货币';
  if (/region|province|city|district|country|area|zip|postal/.test(n)) return '地理';
  if (/code|type|status|stage|level|grade|channel|source/.test(n)) return '枚举文本';
  if (/is_|has_|flag$|bool/.test(n) || /BIT|BOOL/.test(t)) return '布尔';
  if (/cnt|count|num|qty|total|rate|ratio|score|days/.test(n) || /INT|DECIMAL|NUMERIC|FLOAT|DOUBLE/.test(t)) {
    return '数值';
  }
  return '文本';
}

export function inferMaskType(name: string): FieldMeta['mask'] {
  const n = name.toLowerCase();
  if (/phone|mobile|手机|电话/.test(n)) return '手机号';
  if (/email|邮箱/.test(n)) return '邮箱';
  if (/contact_name|联系人|姓名/.test(n)) return '人名';
  if (/id_card|identity|身份证/.test(n)) return '身份证号';
  if (/bank_card|card_no|银行卡/.test(n)) return '银行卡号';
  return '未启用';
}

/**
 * 判断字段是否默认隐藏：技术性字段（etl_/batch_/create_time 等）默认隐藏，
 * 与 AskTable「字段隐藏」的默认策略一致。
 */
export function inferFieldHidden(name: string): boolean {
  return /^(etl_|batch_|batch_id|sync_|dw_|src_)/i.test(name);
}

export function tableMetaFromSchema(
  table: TableSchemaInfo,
  dsId: string
): TableMeta {
  const fields: FieldMeta[] = table.columns.map((col) => {
    const semType = col.key === 'PK' ? '主键' : col.key === 'FK' ? '外键' : inferSemanticType(col.name, col.dataType, col.comment);
    const mask = inferMaskType(col.name);
    const comment = (col.comment || '').trim();
    return {
      name: col.name,
      type: col.dataType,
      semType,
      remark: comment || `字段 ${col.name}，暂无业务备注`,
      src: comment ? '库注释' : 'AI',
      aiIndex: /code|name|region|channel|stage|status|type/i.test(col.name),
      indexedCnt: 0,
      mask,
      hidden: inferFieldHidden(col.name),
    };
  });
  return {
    dsId,
    remark: table.comment || table.table,
    remarkSrc: table.comment ? '库注释' : 'AI',
    fields,
  };
}

export function tableMetasFromSchema(
  tables: TableSchemaInfo[],
  dsId: string
): Record<string, TableMeta> {
  const out: Record<string, TableMeta> = {};
  for (const t of tables) {
    const shortName = t.table.split('.').pop() || t.table;
    out[shortName] = tableMetaFromSchema(t, dsId);
  }
  return out;
}

export const ASKTABLE_SEMANTIC_TYPES: Array<{ group: string; options: string[] }> = [
  { group: '关系', options: ['主键', '外键', '关联ID'] },
  { group: '数值', options: ['货币', '百分比', '计数', '时长', '评分', '数值'] },
  { group: '地理', options: ['大区', '国家', '省份', '城市', '地理'] },
  { group: '文本', options: ['枚举标签', '枚举文本', '名称', '短文本', '长文本备注', '文本'] },
  { group: '时间', options: ['日期', '时间戳', '月份', '年度'] },
  { group: '实体', options: ['客户', '商机', '线索', '渠道', '销售人员', '手机号', '邮箱', '实体'] },
];
