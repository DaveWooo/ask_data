import { INITIAL_STATE } from '@/data/seed';
import { DEFAULT_COLLECTION_TABLES, type CollectionTableItem } from '@/lib/connectorCatalog';
import { readJsonFile, writeJsonFile } from '@/lib/persistence';
import type {
  AgentItem,
  AuditLogItem,
  BusinessDoc,
  ChatTurn,
  DataSourceItem,
  FeedbackItem,
  FieldMeta,
  MetricItem,
  ModelGroup,
  SkillItem,
  TableMeta,
} from '@/types/askdata';

const WORKBENCH_FILE = 'workbench.json';
const COLLECTIONS_FILE = 'collections.json';
const MAX_REMARK_LEN = 255;
const MAX_AUDIT_LOGS = 500;

export interface ProjectJoinRequest {
  id: string;
  userId: string;
  name: string;
  dept: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface ProjectInviteLink {
  id: string;
  token: string;
  url: string;
  projRole: string;
  dataRole: string;
  status: 'active' | 'revoked';
  createdAt: string;
}

export interface ProjectSettings {
  name: string;
  allowDiscovery: boolean;
  joinRequests: ProjectJoinRequest[];
  inviteLinks: ProjectInviteLink[];
}

export interface WorkbenchState {
  dataSources: DataSourceItem[];
  tableMeta: Record<string, TableMeta>;
  metrics: MetricItem[];
  agents: AgentItem[];
  skills: SkillItem[];
  docs: BusinessDoc[];
  auditLogs: AuditLogItem[];
  feedbacks: FeedbackItem[];
  modelGroups?: ModelGroup[];
  projectSettings?: ProjectSettings;
  publicShareLinks?: Record<string, boolean>;
  sharedChats?: Record<string, ChatTurn>;
}

interface WorkbenchStoreHolder {
  state: WorkbenchState;
  collections: CollectionTableItem[];
}

const GLOBAL_KEY = '__askdata_workbench_store__';

function defaultProjectSettings(): ProjectSettings {
  return {
    name: 'CRM 增长分析',
    allowDiscovery: false,
    joinRequests: [],
    inviteLinks: [],
  };
}

function cloneSeedWorkbench(): WorkbenchState {
  return {
    dataSources: structuredClone(INITIAL_STATE.dataSources),
    tableMeta: structuredClone(INITIAL_STATE.tableMeta),
    metrics: structuredClone(INITIAL_STATE.metrics),
    agents: structuredClone(INITIAL_STATE.agents),
    skills: structuredClone(INITIAL_STATE.skills),
    docs: structuredClone(INITIAL_STATE.docs),
    auditLogs: structuredClone(INITIAL_STATE.auditLogs),
    feedbacks: structuredClone(INITIAL_STATE.feedbacks),
    modelGroups: structuredClone(INITIAL_STATE.modelGroups),
    projectSettings: defaultProjectSettings(),
    publicShareLinks: structuredClone(INITIAL_STATE.publicShareLinks || {}),
    sharedChats: {},
  };
}

function cloneSeedCollections(): CollectionTableItem[] {
  return structuredClone(DEFAULT_COLLECTION_TABLES);
}

function hydrateFromDisk(): WorkbenchStoreHolder {
  const seedState = cloneSeedWorkbench();
  const seedCollections = cloneSeedCollections();
  if (process.env.ASKDATA_PERSIST === 'off') {
    return { state: seedState, collections: seedCollections };
  }
  const wbDisk = readJsonFile<{ state?: Partial<WorkbenchState> }>({ fileName: WORKBENCH_FILE });
  const colDisk = readJsonFile<{ collections?: CollectionTableItem[] }>({ fileName: COLLECTIONS_FILE });
  const state: WorkbenchState = wbDisk?.state
    ? {
        dataSources: Array.isArray(wbDisk.state.dataSources) ? wbDisk.state.dataSources : seedState.dataSources,
        tableMeta: wbDisk.state.tableMeta && typeof wbDisk.state.tableMeta === 'object' ? wbDisk.state.tableMeta : seedState.tableMeta,
        metrics: Array.isArray(wbDisk.state.metrics) ? wbDisk.state.metrics : seedState.metrics,
        agents: Array.isArray(wbDisk.state.agents) ? wbDisk.state.agents : seedState.agents,
        skills: Array.isArray(wbDisk.state.skills) ? wbDisk.state.skills : seedState.skills,
        docs: Array.isArray(wbDisk.state.docs) ? wbDisk.state.docs : seedState.docs,
        auditLogs: Array.isArray(wbDisk.state.auditLogs) ? wbDisk.state.auditLogs : seedState.auditLogs,
        feedbacks: Array.isArray(wbDisk.state.feedbacks) ? wbDisk.state.feedbacks : seedState.feedbacks,
        modelGroups: Array.isArray(wbDisk.state.modelGroups) && wbDisk.state.modelGroups.length > 0
          ? wbDisk.state.modelGroups
          : seedState.modelGroups,
        projectSettings: wbDisk.state.projectSettings && typeof wbDisk.state.projectSettings === 'object'
          ? {
              name: String(wbDisk.state.projectSettings.name || 'CRM 增长分析'),
              allowDiscovery: Boolean(wbDisk.state.projectSettings.allowDiscovery),
              joinRequests: Array.isArray(wbDisk.state.projectSettings.joinRequests) ? wbDisk.state.projectSettings.joinRequests : [],
              inviteLinks: Array.isArray(wbDisk.state.projectSettings.inviteLinks) ? wbDisk.state.projectSettings.inviteLinks : [],
            }
          : defaultProjectSettings(),
        publicShareLinks:
          wbDisk.state.publicShareLinks && typeof wbDisk.state.publicShareLinks === 'object'
            ? wbDisk.state.publicShareLinks
            : seedState.publicShareLinks,
        sharedChats:
          wbDisk.state.sharedChats && typeof wbDisk.state.sharedChats === 'object'
            ? wbDisk.state.sharedChats
            : {},
      }
    : seedState;
  const collections = Array.isArray(colDisk?.collections) && colDisk.collections.length > 0 ? colDisk.collections : seedCollections;
  return { state, collections };
}

function getHolder(): WorkbenchStoreHolder {
  const g = globalThis as unknown as Record<string, WorkbenchStoreHolder | undefined>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = hydrateFromDisk();
  }
  return g[GLOBAL_KEY]!;
}

function persistWorkbench(): boolean {
  if (process.env.ASKDATA_PERSIST === 'off') return false;
  return writeJsonFile(
    { fileName: WORKBENCH_FILE },
    { version: 1, savedAt: new Date().toISOString(), state: getHolder().state }
  );
}

function persistCollections(): boolean {
  if (process.env.ASKDATA_PERSIST === 'off') return false;
  return writeJsonFile(
    { fileName: COLLECTIONS_FILE },
    { version: 1, savedAt: new Date().toISOString(), collections: getHolder().collections }
  );
}

export function getWorkbenchState(): WorkbenchState {
  return structuredClone(getHolder().state);
}

export function patchWorkbenchState(patch: Partial<WorkbenchState>): WorkbenchState {
  const holder = getHolder();
  const next: WorkbenchState = {
    dataSources: Array.isArray(patch.dataSources) ? patch.dataSources : holder.state.dataSources,
    tableMeta: patch.tableMeta && typeof patch.tableMeta === 'object' ? patch.tableMeta : holder.state.tableMeta,
    metrics: Array.isArray(patch.metrics) ? patch.metrics : holder.state.metrics,
    agents: Array.isArray(patch.agents) ? patch.agents : holder.state.agents,
    skills: Array.isArray(patch.skills) ? patch.skills : holder.state.skills,
    docs: Array.isArray(patch.docs) ? patch.docs : holder.state.docs,
    auditLogs: Array.isArray(patch.auditLogs) ? patch.auditLogs : holder.state.auditLogs,
    feedbacks: Array.isArray(patch.feedbacks) ? patch.feedbacks : holder.state.feedbacks,
    modelGroups: Array.isArray(patch.modelGroups) && patch.modelGroups.length > 0
      ? patch.modelGroups
      : holder.state.modelGroups,
    publicShareLinks:
      patch.publicShareLinks && typeof patch.publicShareLinks === 'object'
        ? patch.publicShareLinks
        : holder.state.publicShareLinks,
    sharedChats:
      patch.sharedChats && typeof patch.sharedChats === 'object'
        ? patch.sharedChats
        : holder.state.sharedChats,
  };
  holder.state = next;
  persistWorkbench();
  return structuredClone(next);
}

export function appendAuditLog(entry: AuditLogItem): AuditLogItem {
  const holder = getHolder();
  const nextLogs = [entry, ...holder.state.auditLogs].slice(0, MAX_AUDIT_LOGS);
  holder.state = {
    ...holder.state,
    auditLogs: nextLogs,
  };
  persistWorkbench();
  return structuredClone(entry);
}

export function resolveActiveModelSlot(
  slot: 'fast' | 'omni' | 'agent'
): {
  groupId: string;
  groupName: string;
  protocol: 'OpenAI' | 'Anthropic';
  baseUrl: string;
  privacyMode: string;
  modelId: string;
} | null {
  const groups = getHolder().state.modelGroups || [];
  const active = groups.find((g) => g.isDefault) || groups[0];
  if (!active) return null;
  const routeId = active.routes?.[slot] || active.models.find((m) => m.enabled)?.id || active.models[0]?.id;
  if (!routeId) return null;
  return {
    groupId: active.id,
    groupName: active.name,
    protocol: active.protocol,
    baseUrl: active.baseUrl,
    privacyMode: active.privacy,
    modelId: routeId,
  };
}

export function resetWorkbenchState(): WorkbenchState {
  const holder = getHolder();
  holder.state = cloneSeedWorkbench();
  holder.collections = cloneSeedCollections();
  persistWorkbench();
  persistCollections();
  return structuredClone(holder.state);
}

export function clearWorkbenchStore(): void {
  const holder = getHolder();
  holder.state = cloneSeedWorkbench();
  holder.collections = cloneSeedCollections();
}

export function computeEffectiveRemark(
  manual?: string,
  db?: string,
  ai?: string
): { remark: string; src: '人工' | '库注释' | 'AI' } {
  const trimLen = (s?: string) => (s || '').trim().slice(0, MAX_REMARK_LEN);
  const m = trimLen(manual);
  if (m) return { remark: m, src: '人工' };
  const d = trimLen(db);
  if (d) return { remark: d, src: '库注释' };
  const a = trimLen(ai);
  return { remark: a, src: 'AI' };
}

export function mergeResyncedTableMeta(
  existing: TableMeta,
  incomingFields: FieldMeta[],
  incomingDbRemark?: string
): TableMeta {
  const manualTbl = existing.manualRemark ?? (existing.remarkSrc === '人工' ? existing.remark : undefined);
  const dbTbl = incomingDbRemark ?? existing.dbRemark ?? (existing.remarkSrc === '库注释' ? existing.remark : undefined);
  const aiTbl = existing.aiRemark ?? (existing.remarkSrc === 'AI' ? existing.remark : undefined);
  const effTbl = computeEffectiveRemark(manualTbl, dbTbl, aiTbl);

  const prevByName = new Map(existing.fields.map((f) => [f.name.toLowerCase(), f]));
  const mergedFields: FieldMeta[] = incomingFields.map((inc) => {
    const prev = prevByName.get(inc.name.toLowerCase());
    if (!prev) {
      const eff = computeEffectiveRemark(inc.manualComment, inc.dbComment ?? inc.remark, inc.aiComment);
      return { ...inc, remark: eff.remark, src: eff.src };
    }
    const manualComment = prev.manualComment ?? (prev.src === '人工' ? prev.remark : undefined);
    const dbComment = inc.dbComment ?? (inc.src === '库注释' ? inc.remark : prev.dbComment);
    const aiComment = prev.aiComment ?? (prev.src === 'AI' ? prev.remark : inc.aiComment);
    const eff = computeEffectiveRemark(manualComment, dbComment, aiComment);
    return {
      ...prev,
      type: inc.type,
      manualComment,
      dbComment,
      aiComment,
      remark: eff.remark,
      src: eff.src,
      mask: prev.mask,
      hidden: prev.hidden,
      aiIndex: prev.aiIndex,
      indexedCnt: prev.indexedCnt,
      sampleValues: prev.sampleValues,
    };
  });

  return {
    ...existing,
    manualRemark: manualTbl,
    dbRemark: dbTbl,
    aiRemark: aiTbl,
    remark: effTbl.remark,
    remarkSrc: effTbl.src,
    fields: mergedFields,
  };
}

export function deleteDatasourceSafely(
  dsId: string
): { ok: true } | { ok: false; code: 'NOT_FOUND' | 'DATASOURCE_IN_USE'; agents?: string[]; error: string } {
  const holder = getHolder();
  const ds = holder.state.dataSources.find((d) => d.id === dsId);
  if (!ds) {
    return { ok: false, code: 'NOT_FOUND', error: '未找到指定数据源' };
  }
  const boundAgents = holder.state.agents
    .filter((a) => a.sources.includes(ds.id) || a.sources.includes(ds.name))
    .map((a) => a.name);
  if (boundAgents.length > 0) {
    return {
      ok: false,
      code: 'DATASOURCE_IN_USE',
      agents: boundAgents,
      error: `数据源「${ds.name}」正被智能体引用（${boundAgents.join('、')}），请先解绑后再删除`,
    };
  }
  const nextTableMeta: Record<string, TableMeta> = {};
  for (const [tblName, tm] of Object.entries(holder.state.tableMeta)) {
    if (tm.dsId !== dsId) nextTableMeta[tblName] = tm;
  }
  holder.state = {
    ...holder.state,
    dataSources: holder.state.dataSources.filter((d) => d.id !== dsId),
    tableMeta: nextTableMeta,
  };
  persistWorkbench();
  return { ok: true };
}

export function deleteSkillById(
  skillId: string
): { ok: true; unmountedAgents: string[] } | { ok: false; code: 'NOT_FOUND'; error: string } {
  const holder = getHolder();
  const exists = holder.state.skills.some((s) => s.id === skillId);
  if (!exists) {
    return { ok: false, code: 'NOT_FOUND', error: '未找到指定技能' };
  }
  const unmountedAgents = holder.state.agents
    .filter((a) => a.skills.includes(skillId))
    .map((a) => a.name);
  holder.state = {
    ...holder.state,
    skills: holder.state.skills.filter((s) => s.id !== skillId),
    agents: holder.state.agents.map((a) =>
      a.skills.includes(skillId) ? { ...a, skills: a.skills.filter((id) => id !== skillId) } : a
    ),
  };
  persistWorkbench();
  return { ok: true, unmountedAgents };
}

export function deleteAgentById(
  agentId: string
): { ok: true } | { ok: false; code: 'NOT_FOUND'; error: string } {
  const holder = getHolder();
  const exists = holder.state.agents.some((a) => a.id === agentId);
  if (!exists) {
    return { ok: false, code: 'NOT_FOUND', error: '未找到指定智能体' };
  }
  holder.state = {
    ...holder.state,
    agents: holder.state.agents.filter((a) => a.id !== agentId),
  };
  persistWorkbench();
  return { ok: true };
}

export function buildMetaSchemaDdl(dialect: 'mssql' | 'mysql' | 'postgres'): string[] {
  if (dialect === 'postgres') {
    return [
      `CREATE TABLE IF NOT EXISTS askdata_datasources (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  engine VARCHAR(32) NOT NULL,
  protection VARCHAR(500),
  status VARCHAR(32) NOT NULL,
  description VARCHAR(500),
  updated_at VARCHAR(64) NOT NULL
);`,
      `CREATE TABLE IF NOT EXISTS askdata_table_meta (
  ds_id VARCHAR(64) NOT NULL,
  table_name VARCHAR(255) NOT NULL,
  manual_remark VARCHAR(255),
  db_remark VARCHAR(255),
  ai_remark VARCHAR(255),
  effective_remark VARCHAR(255),
  remark_src VARCHAR(16) NOT NULL,
  fields_json TEXT NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  PRIMARY KEY (ds_id, table_name)
);`,
      `CREATE TABLE IF NOT EXISTS askdata_metrics (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(128) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  domain VARCHAR(128) NOT NULL,
  status VARCHAR(32) NOT NULL,
  mgmt_open BOOLEAN NOT NULL DEFAULT FALSE,
  exec_open BOOLEAN NOT NULL DEFAULT FALSE,
  definition TEXT,
  sqls_json TEXT NOT NULL,
  updated_at VARCHAR(64) NOT NULL
);`,
      `CREATE TABLE IF NOT EXISTS askdata_collections (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  source_table VARCHAR(255) NOT NULL,
  source_name VARCHAR(200) NOT NULL,
  engine VARCHAR(32) NOT NULL,
  sync_mode VARCHAR(32) NOT NULL,
  schedule VARCHAR(128),
  row_count BIGINT NOT NULL DEFAULT 0,
  last_sync_at VARCHAR(64),
  status VARCHAR(32) NOT NULL
);`,
      `CREATE TABLE IF NOT EXISTS askdata_agents_skills (
  kind VARCHAR(16) NOT NULL,
  id VARCHAR(64) NOT NULL,
  name VARCHAR(200) NOT NULL,
  scope VARCHAR(32),
  payload_json TEXT NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  PRIMARY KEY (kind, id)
);`,
    ];
  }
  if (dialect === 'mssql') {
    return [
      `IF OBJECT_ID('dbo.askdata_datasources', 'U') IS NULL
CREATE TABLE dbo.askdata_datasources (
  id NVARCHAR(64) PRIMARY KEY,
  name NVARCHAR(200) NOT NULL,
  engine NVARCHAR(32) NOT NULL,
  protection NVARCHAR(500) NULL,
  status NVARCHAR(32) NOT NULL,
  description NVARCHAR(500) NULL,
  updated_at NVARCHAR(64) NOT NULL
);`,
      `IF OBJECT_ID('dbo.askdata_table_meta', 'U') IS NULL
CREATE TABLE dbo.askdata_table_meta (
  ds_id NVARCHAR(64) NOT NULL,
  table_name NVARCHAR(255) NOT NULL,
  manual_remark NVARCHAR(255) NULL,
  db_remark NVARCHAR(255) NULL,
  ai_remark NVARCHAR(255) NULL,
  effective_remark NVARCHAR(255) NULL,
  remark_src NVARCHAR(16) NOT NULL,
  fields_json NVARCHAR(MAX) NOT NULL,
  updated_at NVARCHAR(64) NOT NULL,
  PRIMARY KEY (ds_id, table_name)
);`,
      `IF OBJECT_ID('dbo.askdata_metrics', 'U') IS NULL
CREATE TABLE dbo.askdata_metrics (
  id NVARCHAR(64) PRIMARY KEY,
  code NVARCHAR(128) NOT NULL UNIQUE,
  name NVARCHAR(200) NOT NULL,
  domain NVARCHAR(128) NOT NULL,
  status NVARCHAR(32) NOT NULL,
  mgmt_open BIT NOT NULL DEFAULT 0,
  exec_open BIT NOT NULL DEFAULT 0,
  definition NVARCHAR(MAX) NULL,
  sqls_json NVARCHAR(MAX) NOT NULL,
  updated_at NVARCHAR(64) NOT NULL
);`,
      `IF OBJECT_ID('dbo.askdata_collections', 'U') IS NULL
CREATE TABLE dbo.askdata_collections (
  id NVARCHAR(64) PRIMARY KEY,
  name NVARCHAR(200) NOT NULL,
  source_table NVARCHAR(255) NOT NULL,
  source_name NVARCHAR(200) NOT NULL,
  engine NVARCHAR(32) NOT NULL,
  sync_mode NVARCHAR(32) NOT NULL,
  schedule NVARCHAR(128) NULL,
  row_count BIGINT NOT NULL DEFAULT 0,
  last_sync_at NVARCHAR(64) NULL,
  status NVARCHAR(32) NOT NULL
);`,
      `IF OBJECT_ID('dbo.askdata_agents_skills', 'U') IS NULL
CREATE TABLE dbo.askdata_agents_skills (
  kind NVARCHAR(16) NOT NULL,
  id NVARCHAR(64) NOT NULL,
  name NVARCHAR(200) NOT NULL,
  scope NVARCHAR(32) NULL,
  payload_json NVARCHAR(MAX) NOT NULL,
  updated_at NVARCHAR(64) NOT NULL,
  PRIMARY KEY (kind, id)
);`,
    ];
  }
  return [
    `CREATE TABLE IF NOT EXISTS askdata_datasources (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  engine VARCHAR(32) NOT NULL,
  protection VARCHAR(500) NULL,
  status VARCHAR(32) NOT NULL,
  description VARCHAR(500) NULL,
  updated_at VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
    `CREATE TABLE IF NOT EXISTS askdata_table_meta (
  ds_id VARCHAR(64) NOT NULL,
  table_name VARCHAR(255) NOT NULL,
  manual_remark VARCHAR(255) NULL,
  db_remark VARCHAR(255) NULL,
  ai_remark VARCHAR(255) NULL,
  effective_remark VARCHAR(255) NULL,
  remark_src VARCHAR(16) NOT NULL,
  fields_json LONGTEXT NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  PRIMARY KEY (ds_id, table_name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
    `CREATE TABLE IF NOT EXISTS askdata_metrics (
  id VARCHAR(64) PRIMARY KEY,
  code VARCHAR(128) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  domain VARCHAR(128) NOT NULL,
  status VARCHAR(32) NOT NULL,
  mgmt_open TINYINT(1) NOT NULL DEFAULT 0,
  exec_open TINYINT(1) NOT NULL DEFAULT 0,
  definition TEXT NULL,
  sqls_json LONGTEXT NOT NULL,
  updated_at VARCHAR(64) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
    `CREATE TABLE IF NOT EXISTS askdata_collections (
  id VARCHAR(64) PRIMARY KEY,
  name VARCHAR(200) NOT NULL,
  source_table VARCHAR(255) NOT NULL,
  source_name VARCHAR(200) NOT NULL,
  engine VARCHAR(32) NOT NULL,
  sync_mode VARCHAR(32) NOT NULL,
  schedule VARCHAR(128) NULL,
  row_count BIGINT NOT NULL DEFAULT 0,
  last_sync_at VARCHAR(64) NULL,
  status VARCHAR(32) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
    `CREATE TABLE IF NOT EXISTS askdata_agents_skills (
  kind VARCHAR(16) NOT NULL,
  id VARCHAR(64) NOT NULL,
  name VARCHAR(200) NOT NULL,
  scope VARCHAR(32) NULL,
  payload_json LONGTEXT NOT NULL,
  updated_at VARCHAR(64) NOT NULL,
  PRIMARY KEY (kind, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;`,
  ];
}

export function listCollections(): CollectionTableItem[] {
  return structuredClone(getHolder().collections);
}

export function registerCollection(input: {
  name?: string;
  sourceTable?: string;
  sourceName?: string;
  engine?: 'tsql' | 'mysql' | 'databricks';
  syncMode?: '增量' | '全量';
  schedule?: string;
}): CollectionTableItem {
  const holder = getHolder();
  const item: CollectionTableItem = {
    id: `col_${Date.now()}_${holder.collections.length + 1}`,
    name: (input.name || '').trim() || '新建采集宽表',
    sourceTable: (input.sourceTable || '').trim() || 'crm_dw.dbo.dws_crm_custom_wide',
    sourceName: (input.sourceName || '').trim() || 'SQL Server 2022 CRM主只读库',
    engine: input.engine === 'mysql' || input.engine === 'databricks' ? input.engine : 'tsql',
    syncMode: input.syncMode === '全量' ? '全量' : '增量',
    schedule: (input.schedule || '').trim() || '每天 02:00',
    rowCount: 0,
    lastSyncAt: '待首次采集',
    status: 'normal',
  };
  holder.collections = [item, ...holder.collections];
  persistCollections();
  return structuredClone(item);
}

export function syncCollections(collectionId?: string): {
  collectionId: string;
  name: string;
  syncedAt: string;
  rowCount: number;
  status: 'normal';
} {
  const holder = getHolder();
  const syncedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const found =
    holder.collections.find((c) => c.id === collectionId) || holder.collections[0];
  const nextRows = found.rowCount + 128;
  holder.collections = holder.collections.map((c) =>
    c.id === found.id ? { ...c, rowCount: nextRows, lastSyncAt: syncedAt, status: 'normal' } : c
  );
  persistCollections();
  return {
    collectionId: found.id,
    name: found.name,
    syncedAt,
    rowCount: nextRows,
    status: 'normal',
  };
}

export function getProjectSettings(): ProjectSettings {
  const holder = getHolder();
  if (!holder.state.projectSettings) {
    holder.state.projectSettings = defaultProjectSettings();
  }
  return structuredClone(holder.state.projectSettings);
}

export function updateProjectSettings(
  patch: Partial<Pick<ProjectSettings, 'name' | 'allowDiscovery'>>
): ProjectSettings {
  const holder = getHolder();
  const current = holder.state.projectSettings || defaultProjectSettings();
  const next: ProjectSettings = {
    ...current,
    ...(typeof patch.name === 'string' && patch.name.trim() ? { name: patch.name.trim().slice(0, 64) } : {}),
    ...(typeof patch.allowDiscovery === 'boolean' ? { allowDiscovery: patch.allowDiscovery } : {}),
  };
  holder.state = { ...holder.state, projectSettings: next };
  persistWorkbench();
  return structuredClone(next);
}

export function createProjectInviteLink(input: {
  projRole: string;
  dataRole: string;
}): ProjectInviteLink {
  const holder = getHolder();
  const current = holder.state.projectSettings || defaultProjectSettings();
  const token = `inv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const invite: ProjectInviteLink = {
    id: `invlink_${Date.now()}_${current.inviteLinks.length + 1}`,
    token,
    url: `/login?invite=${token}`,
    projRole: input.projRole.trim() || '成员',
    dataRole: input.dataRole.trim() || '管理层（仅已开放指标）',
    status: 'active',
    createdAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
  };
  holder.state = {
    ...holder.state,
    projectSettings: {
      ...current,
      inviteLinks: [invite, ...current.inviteLinks],
    },
  };
  persistWorkbench();
  return structuredClone(invite);
}

export function revokeProjectInviteLink(
  inviteId: string
): { ok: true } | { ok: false; code: 'NOT_FOUND'; error: string } {
  const holder = getHolder();
  const current = holder.state.projectSettings || defaultProjectSettings();
  if (!current.inviteLinks.some((i) => i.id === inviteId)) {
    return { ok: false, code: 'NOT_FOUND', error: '未找到指定邀请链接' };
  }
  holder.state = {
    ...holder.state,
    projectSettings: {
      ...current,
      inviteLinks: current.inviteLinks.map((i) =>
        i.id === inviteId ? { ...i, status: 'revoked' as const } : i
      ),
    },
  };
  persistWorkbench();
  return { ok: true };
}

export function resolveProjectJoinRequest(
  requestId: string,
  decision: 'approve' | 'reject'
): { ok: true } | { ok: false; code: 'NOT_FOUND'; error: string } {
  const holder = getHolder();
  const current = holder.state.projectSettings || defaultProjectSettings();
  if (!current.joinRequests.some((r) => r.id === requestId)) {
    return { ok: false, code: 'NOT_FOUND', error: '未找到指定加入申请' };
  }
  holder.state = {
    ...holder.state,
    projectSettings: {
      ...current,
      joinRequests: current.joinRequests.map((r) =>
        r.id === requestId ? { ...r, status: decision === 'approve' ? 'approved' : 'rejected' } : r
      ),
    },
  };
  persistWorkbench();
  return { ok: true };
}

