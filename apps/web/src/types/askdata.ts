export type Role = 'execution' | 'management' | 'analyst';
export type SqlDialect = 'tsql' | 'mysql' | 'databricks';
export type MetricStatus = 'draft' | 'verified' | 'published';
export type ThinkMode = 'fast' | 'deep';
export type ThemeMode = 'light' | 'dark';
export type SkillScope = 'both' | 'chat' | 'dashboard';
export type ShareScope = 'private' | 'members' | 'project';
export type PersonaVariant =
  | 'funnel'
  | 'roi'
  | 'finance'
  | 'market'
  | 'ops'
  | 'growth'
  | 'exec'
  | 'alert'
  | 'quality';

export interface DynamicChartSpec {
  kind: 'line' | 'bar' | 'pie' | 'scatter' | 'waterfall';
  title: string;
  xKey: string;
  yKeys: Array<{ key: string; label: string }>;
}

export interface MetadataUsedSummary {
  tables: string[];
  columns: string[];
  docs: string[];
  valueMatches: string[];
  trainingHits: number;
  skillUsed?: string | null;
}

export interface CollectionTableRecord {
  id: string;
  tableName: string;
  businessLabel: string;
  engine: 'mssql' | 'mysql';
  database: string;
  rowEstimate: number;
  syncMode: 'incremental' | 'full';
  status: 'synced' | 'pending';
  lastSyncedAt: string;
  targetMetrics: string[];
}

export interface DialectSqlMap {
  tsql: string;
  mysql: string;
  databricks: string;
}

export interface AuditEntry {
  time: string;
  actor: string;
  action: string;
  note: string;
}

export interface MetricItem {
  id: string;
  code: string;
  name: string;
  domain: string;
  status: MetricStatus;
  mgmtOpen: boolean;
  execOpen: boolean;
  owner: string;
  updatedAt: string;
  definition: string;
  sqls: DialectSqlMap;
  audit: AuditEntry[];
}

export interface AgentCapabilities {
  python: boolean;
  chart: boolean;
  clarify: boolean;
  zeroRow: boolean;
}

export interface AgentItem {
  id: string;
  name: string;
  avatar: PersonaVariant;
  desc: string;
  owner: string;
  updated: string;
  scopeLabel: string;
  isMine: boolean;
  shareScope?: ShareScope;
  sharedMembers?: string[];
  sources: string[];
  capabilities: AgentCapabilities;
  skills: string[];
  domainKnowledge: string;
  preference: string;
}

export interface AgentTemplate {
  key: PersonaVariant;
  name: string;
  desc: string;
}

export interface SkillItem {
  id: string;
  name: string;
  tag: string;
  scope?: SkillScope;
  owner?: string;
  isTemplate?: boolean;
  updated: string;
  desc: string;
  prompt: string;
}

export interface AutomationItem {
  id: string;
  kind: 'schedule' | 'monitor';
  name: string;
  agent: string;
  cron: string;
  target: string;
  identity: string;
  enabled: boolean;
  desc: string;
}

export interface DataSourceItem {
  id: string;
  name: string;
  type: SqlDialect;
  status: 'connected' | 'planned';
  protection: string;
  tables: number;
  desc: string;
}

export interface FieldMeta {
  name: string;
  type: string;
  semType: string;
  remark: string;
  src: '人工' | '库注释' | 'AI';
  manualComment?: string;
  dbComment?: string;
  aiComment?: string;
  aiIndex: boolean;
  indexedCnt: number;
  sampleValues?: string[];
  mask: '未启用' | '手机号' | '邮箱' | '人名' | '身份证号' | '银行卡号';
  hidden: boolean;
}

export interface TableMeta {
  dsId: string;
  remark: string;
  remarkSrc: '人工' | '库注释' | 'AI';
  manualRemark?: string;
  dbRemark?: string;
  aiRemark?: string;
  fields: FieldMeta[];
}

export interface SavedTableVersion {
  v: string;
  time: string;
  rows: number;
  note: string;
}

export interface SavedTable {
  id: string;
  name: string;
  source: string;
  agent: string;
  rows: number;
  owner: string;
  schedule: string;
  status: 'normal' | 'warning';
  versions: SavedTableVersion[];
}

export type WidgetKind = 'waterfall' | 'funnel' | 'forecast' | 'roi' | 'actions' | 'win_rate';

export interface DashboardWidget {
  id: string;
  title: string;
  subtitle: string;
  kind: WidgetKind;
  tableId: string;
}

export interface CopilotMessage {
  from: 'ai' | 'user';
  text: string;
}

export interface CanvasNode {
  id: string;
  kind: 'data' | 'python' | 'chart';
  title: string;
  meta: string;
  col: number;
  sql: DialectSqlMap;
  py: string;
  cols: string[];
  rows: string[][];
  log: string;
}

export interface BusinessDoc {
  id: string;
  agentId?: string;
  title: string;
  description?: string;
  keywords?: string[];
  updated: string;
  content: string;
}

export interface EvalSummary {
  lastRun: string;
  total: number;
  exAcc: number;
  rlsPass: number;
  sqlLeak: number;
  running: boolean;
}

export interface EvalCase {
  id: string;
  question: string;
  metric: string;
  dialect: SqlDialect;
  rlsCheck: string;
  result: 'pass' | 'blocked_ok';
}

export interface AuditLogStep {
  name: string;
  ms: string;
  detail: string;
}

export interface AuditLogItem {
  id: string;
  agentId?: string;
  chatId?: string;
  executedSql?: string;
  time: string;
  user: string;
  role: string;
  question: string;
  status: 'success' | 'blocked';
  latency: string;
  steps: AuditLogStep[];
}

export interface FeedbackItem {
  id: string;
  chatId?: string;
  agentId?: string;
  sql?: string;
  executedSql?: string;
  dsId?: string;
  type: 'up' | 'down';
  status: 'open' | 'resolved';
  user: string;
  time: string;
  question: string;
  comment: string;
  hint: string;
}

export interface RoleItem {
  id: string;
  name: string;
  code: string;
  members: number;
  policies: string[];
  sqlAccess: string;
  allowedTables: string[];
  deniedCols: string[];
  rowFilter: string;
}

export interface PolicyItem {
  id: string;
  name: string;
  effect: 'allow' | 'deny';
  sources: string[];
  created: string;
  updated: string;
  tableRule: string;
  rlsField: string;
  rlsOp: string;
  rlsVar: string;
  masking: Record<string, boolean>;
}

export interface MemberItem {
  id: string;
  name: string;
  dept: string;
  projRole: string;
  dataRole: string;
  vars: string;
  missing: boolean;
}

export interface ModelEntry {
  id: string;
  label: string;
  enabled: boolean;
  ctx: number;
  provider: string;
  fastTier: string;
  deepTier: string;
  reasoningContent: boolean;
}

export interface ModelGroup {
  id: string;
  name: string;
  isDefault: boolean;
  protocol: 'OpenAI' | 'Anthropic';
  baseUrl: string;
  privacy: string;
  models: ModelEntry[];
  routes: {
    fast: string;
    omni: string;
    agent: string;
  };
}

export interface ChatTurn {
  id: string;
  title: string;
  question: string;
  metricCode: string;
  latency: string;
  chart: 'win_rate' | 'roi' | 'blocked';
  savedTableId: string | null;
  addedToDash: boolean;
  summary: string;
  feedback: 'up' | 'down' | null;
  skillUsed?: string | null;
  thinkMode?: ThinkMode;
  traceSteps?: AuditLogStep[];
  /** 服务端真实返回的聚合结果集（列与行），用于结果区表格/导出/保存 */
  resultColumns?: string[];
  resultRows?: Array<Array<string | number | null>>;
  resultNote?: string;
  rowCount?: number;
  agentId?: string;
  fileDatasetId?: string;
  chartSpec?: DynamicChartSpec | null;
  metadataUsed?: MetadataUsedSummary;
  clarifyOptions?: string[];
  assumptionNote?: string;
}

export interface ModalPayload {
  type:
    | 'create_agent'
    | 'create_policy'
    | 'pick_datasource'
    | 'pick_agent_datasource'
    | 'pick_skills'
    | 'create_role'
    | 'create_metric'
    | 'create_skill'
    | 'create_automation'
    | 'create_model_group'
    | 'model_options'
    | 'share'
    | 'table_history'
    | 'fill_var'
    | 'add_canvas_node'
    | 'import_project'
    | 'import_excel';
  data?: Record<string, string>;
}

export interface AskDataState {
  role: Role;
  theme: ThemeMode;
  thinkMode: ThinkMode;
  selectedDialect: SqlDialect;
  publicShareLinks: Record<string, boolean>;
  dashboardRefreshFreq: 'hourly' | 'daily' | 'weekly';
  reportTemplate: 'funnel' | 'roi';
  dashboardWidgets: DashboardWidget[];
  dashboardCopilotMsgs: CopilotMessage[];
  savedTables: SavedTable[];
  canvasName: string;
  canvasNodes: CanvasNode[];
  agents: AgentItem[];
  docs: BusinessDoc[];
  evalSummary: EvalSummary;
  evalCases: EvalCase[];
  auditLogs: AuditLogItem[];
  feedbacks: FeedbackItem[];
  skills: SkillItem[];
  automations: AutomationItem[];
  dataSources: DataSourceItem[];
  tableMeta: Record<string, TableMeta>;
  metrics: MetricItem[];
  roles: RoleItem[];
  policies: PolicyItem[];
  members: MemberItem[];
  modelGroups: ModelGroup[];
  chats: ChatTurn[];
  /** 数据源 id -> 服务端连接登记 id（密码只保存在服务端内存） */
  connections?: Record<string, string>;
}
