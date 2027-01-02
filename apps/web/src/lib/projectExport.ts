/**
 * 项目导出与导入（对齐 AskTable「项目导出与导入」）。
 *
 * 导出内容：数据源连接配置、训练集（问题 + 正确 SQL）、AI 字段值索引。
 * 不包含：业务数据、对话、看板、成员与权限、上传的原始文件（与 AskTable 文档一致）。
 *
 * 注意：导出文件包含数据源账号与明文密码（AskTable 文档明确如此），应按凭证文件保管，
 * 导入后密码会由持久化层重新加密存储。
 */

import {
  getConnection,
  listConnections,
  registerConnection,
  type PublicConnectionInfo,
} from '@/lib/connectionStore';
import {
  addTrainingSample,
  buildValueIndexForField,
  listTrainingSamples,
  listValueIndexes,
} from '@/lib/semanticStore';
import { listMembers, upsertMember } from '@/lib/memberStore';

export interface ExportedConnection {
  id: string;
  name: string;
  engine: 'mysql' | 'mssql';
  host: string;
  port: number;
  user: string;
  password: string;
  databases: string[];
  encrypt: boolean;
  trustServerCertificate: boolean;
  createdAt: string;
}

export interface ExportedProject {
  version: 1;
  exportedAt: string;
  sourceProject: string;
  connections: ExportedConnection[];
  trainingSamples: Array<{
    id: string;
    dataset: string;
    question: string;
    sql: string;
    dialect: 'tsql' | 'mysql' | 'databricks';
    enabled: boolean;
    createdAt: string;
    source: 'manual' | 'feedback';
  }>;
  valueIndexes: Array<{
    dataset: string;
    table: string;
    column: string;
    totalRows: number;
    indexedValues: number;
    distinctCount: number;
    values: string[];
    builtAt: string;
  }>;
  /** 成员与角色变量（导入后生成新成员 id，不覆盖原成员） */
  members: Array<{
    id: string;
    name: string;
    dept: string;
    projRole: string;
    dataRole: string;
    variables: Record<string, string[]>;
  }>;
  warnings: string[];
}

export const PROJECT_EXPORT_WARNINGS = [
  '导出文件包含数据源连接账号与明文密码，请按凭证文件保管，勿上传到公开仓库、工单或聊天群。',
  '业务数据、对话、看板与上传文件不在导出范围内；成员以新建副本方式导入，权限按目标环境重新配置。',
];

export function buildProjectExport(sourceProject = 'askdata'): ExportedProject {
  const connections: ExportedConnection[] = [];
  for (const publicInfo of listConnections()) {
    const full = getConnection(publicInfo.id);
    if (!full) continue;
    connections.push({
      id: full.id,
      name: full.name,
      engine: full.engine,
      host: full.host,
      port: full.port,
      user: full.user,
      password: full.password,
      databases: full.databases,
      encrypt: full.encrypt,
      trustServerCertificate: full.trustServerCertificate,
      createdAt: full.createdAt,
    });
  }
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    sourceProject,
    connections,
    trainingSamples: listTrainingSamples().map((s) => ({
      id: s.id,
      dataset: s.dataset,
      question: s.question,
      sql: s.sql,
      dialect: s.dialect,
      enabled: s.enabled,
      createdAt: s.createdAt,
      source: s.source,
    })),
    valueIndexes: listValueIndexes().map((v) => ({
      dataset: v.dataset,
      table: v.table,
      column: v.column,
      totalRows: v.totalRows,
      indexedValues: v.indexedValues,
      distinctCount: v.distinctCount,
      values: v.values,
      builtAt: v.builtAt,
    })),
    members: listMembers().map((m) => ({
      id: m.id,
      name: m.name,
      dept: m.dept,
      projRole: m.projRole,
      dataRole: m.dataRole,
      variables: m.variables,
    })),
    warnings: PROJECT_EXPORT_WARNINGS,
  };
}

export interface ImportProjectResult {
  ok: boolean;
  code?: string;
  error?: string;
  newProjectId?: string;
  imported: { connections: number; trainingSamples: number; valueIndexes: number; members: number };
  skipped: string[];
}

/**
 * 导入：生成新的项目命名空间（不覆盖原项目），连接以副本形式登记，
 * 训练集与值索引的 dataset 加入新项目后缀，避免与原有数据冲突。
 */
export function importProjectBundle(bundle: Partial<ExportedProject>): ImportProjectResult {
  const newProjectId = `project_${Date.now().toString(36)}`;
  if (!bundle || bundle.version !== 1) {
    return {
      ok: false,
      code: 'UNSUPPORTED_VERSION',
      error: '仅支持 version=1 的项目导出文件',
      imported: { connections: 0, trainingSamples: 0, valueIndexes: 0, members: 0 },
      skipped: [],
    };
  }

  const skipped: string[] = [];
  const suffix = ` 副本 · ${newProjectId}`;
  let connections = 0;

  for (const c of Array.isArray(bundle.connections) ? bundle.connections : []) {
    if (!c || !c.host || !c.user) {
      skipped.push(`连接「${c?.name || '未命名'}」缺少主机或用户名`);
      continue;
    }
    registerConnection({
      name: `${c.name || '数据源'}${suffix}`,
      engine: c.engine === 'mysql' ? 'mysql' : 'mssql',
      host: c.host,
      port: Number(c.port) || (c.engine === 'mysql' ? 3306 : 1433),
      user: c.user,
      password: c.password || '',
      databases: Array.isArray(c.databases) ? c.databases : [],
      encrypt: Boolean(c.encrypt),
      trustServerCertificate: c.trustServerCertificate ?? true,
    });
    connections++;
  }

  let trainingSamples = 0;
  for (const s of Array.isArray(bundle.trainingSamples) ? bundle.trainingSamples : []) {
    const res = addTrainingSample({
      dataset: `${s.dataset || 'imported'}::${newProjectId}`,
      question: s.question || '',
      sql: s.sql || '',
      dialect: s.dialect,
      enabled: s.enabled !== false,
      source: s.source,
    });
    if (res.ok) trainingSamples++;
    else skipped.push(`训练样本「${s.question || ''}」：${res.error}`);
  }

  let valueIndexes = 0;
  for (const v of Array.isArray(bundle.valueIndexes) ? bundle.valueIndexes : []) {
    if (!v || !v.table || !v.column || !Array.isArray(v.values) || v.values.length === 0) {
      skipped.push(`值索引 ${v?.table || '?'}.${v?.column || '?'} 缺少可索引的值`);
      continue;
    }
    const res = buildValueIndexForField({
      dataset: `${v.dataset || 'imported'}::${newProjectId}`,
      table: v.table,
      column: v.column,
      values: v.values,
    });
    if (res.ok) valueIndexes++;
    else skipped.push(`值索引 ${v.table}.${v.column}：${res.error}`);
  }

  let members = 0;
  for (const m of Array.isArray(bundle.members) ? bundle.members : []) {
    if (!m || !m.name) {
      skipped.push(`成员「${m?.name || '未命名'}」缺少姓名`);
      continue;
    }
    const res = upsertMember({
      name: m.name,
      dept: m.dept,
      projRole: m.projRole,
      dataRole: m.dataRole,
      variables: m.variables,
    });
    if (res.ok) members++;
    else skipped.push(`成员「${m.name}」：${res.error}`);
  }

  return {
    ok: true,
    newProjectId,
    imported: { connections, trainingSamples, valueIndexes, members },
    skipped,
  };
}

/** 导出为可下载的结构化 JSON 文本（含格式化与换行） */
export function serializeProjectExport(bundle: ExportedProject): string {
  return JSON.stringify(bundle, null, 2);
}

export type { PublicConnectionInfo };
