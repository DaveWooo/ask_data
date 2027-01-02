/**
 * 服务端成员与角色变量登记表（对齐 AskTable「成员与角色 → 角色变量」）。
 *
 * 权限模型：
 * - 项目角色（projRole）：平台操作权限（OWNER / ADMIN / MEMBER），本仓库仅展示。
 * - 数据角色（dataRole）：决定行级过滤字段候选与可见指标范围（管理层 / 执行层 / 数据分析师）。
 * - 角色变量（variables）：决定行级过滤的实际取值（region=[CN_EAST]、user_id=u_1028）。
 *
 * 关键约束（与 AskTable 文档一致）：受限角色缺少必需变量时，查询以
 * MEMBER_ROLE_VARIABLES_MISSING 拦截，绝不降级为全量查询。
 */

import crypto from 'node:crypto';
import type { Role } from '@/types/askdata';
import { readJsonFile, writeJsonFile } from '@/lib/persistence';

const MEMBERS_FILE = 'members.json';
const GLOBAL_KEY = '__askdata_member_store__';

export type DataRoleLabel = '数据分析师' | '管理层' | '执行层';

export interface MemberRecord {
  id: string;
  name: string;
  dept: string;
  projRole: string;
  dataRole: DataRoleLabel;
  /** 角色变量：key → 值（单值或值列表），例如 { region: ['CN_EAST'] } */
  variables: Record<string, string[]>;
  /** 成员访问令牌的随机盐：轮换后旧令牌立即失效；空表示已吊销 */
  tokenSalt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PublicMember extends MemberRecord {
  /** 当前缺失的必需变量名 */
  missingVars: string[];
  /** 便于界面展示的变量文本，例如 "region = CN_EAST" */
  varsLabel: string;
  missing: boolean;
  /** 是否已签发成员访问令牌（不暴露 salt 本身） */
  hasToken?: boolean;
}

/** 数据角色 → 内部 Role 枚举 */
export function roleFromDataRole(dataRole: string): Role {
  if (dataRole === '管理层') return 'management';
  if (dataRole === '执行层') return 'execution';
  return 'analyst';
}

/** 每个数据角色必需的变量名（与 RLS 字段候选对应） */
export const REQUIRED_VARS_BY_ROLE: Record<Role, string[]> = {
  analyst: [],
  management: ['region'],
  execution: ['user_id'],
};

const DEFAULT_MEMBERS: Array<Omit<MemberRecord, 'createdAt' | 'updatedAt'>> = [
  {
    id: 'u_1',
    name: '林致远',
    dept: 'CRM 数据与报告部',
    projRole: '项目负责人 (OWNER)',
    dataRole: '数据分析师',
    variables: {},
  },
  {
    id: 'u_2',
    name: '王总监',
    dept: '华东销售大区',
    projRole: '项目管理员 (ADMIN)',
    dataRole: '管理层',
    variables: { region: ['CN_EAST'] },
  },
  {
    id: 'u_3',
    name: '李晨',
    dept: '华东直销二部',
    projRole: '项目成员 (MEMBER)',
    dataRole: '执行层',
    variables: { user_id: ['u_1028'] },
  },
  {
    id: 'u_4',
    name: '周航',
    dept: '华南销售大区',
    projRole: '项目成员 (MEMBER)',
    dataRole: '管理层',
    variables: {},
  },
];

interface MemberStoreState {
  members: Map<string, MemberRecord>;
  counter: number;
}

function getStore(): MemberStoreState {
  const g = globalThis as unknown as Record<string, MemberStoreState | undefined>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = { members: new Map(), counter: 0 };
    hydrate(g[GLOBAL_KEY]!);
  }
  return g[GLOBAL_KEY]!;
}

function hydrate(store: MemberStoreState): void {
  if (process.env.ASKDATA_PERSIST === 'off') {
    seedDefaults(store);
    return;
  }
  const saved = readJsonFile<{ members?: MemberRecord[] }>({ fileName: MEMBERS_FILE });
  if (saved && Array.isArray(saved.members) && saved.members.length > 0) {
    for (const m of saved.members) {
      if (m && m.id) store.members.set(m.id, normalizeMember(m));
    }
    return;
  }
  seedDefaults(store);
}

function seedDefaults(store: MemberStoreState): void {
  const now = new Date().toISOString();
  for (const m of DEFAULT_MEMBERS) {
    store.members.set(m.id, { ...m, createdAt: now, updatedAt: now });
  }
}

function persist(): boolean {
  if (process.env.ASKDATA_PERSIST === 'off') return false;
  return writeJsonFile(
    { fileName: MEMBERS_FILE },
    { version: 1, savedAt: new Date().toISOString(), members: Array.from(getStore().members.values()) }
  );
}

function normalizeMember(m: MemberRecord): MemberRecord {
  const variables: Record<string, string[]> = {};
  for (const [k, v] of Object.entries(m.variables || {})) {
    const list = (Array.isArray(v) ? v : [v]).map((x) => String(x ?? '').trim()).filter(Boolean);
    if (list.length > 0) variables[k] = list;
  }
  return {
    id: m.id,
    name: m.name || m.id,
    dept: m.dept || '',
    projRole: m.projRole || '项目成员 (MEMBER)',
    dataRole: m.dataRole === '管理层' || m.dataRole === '执行层' ? m.dataRole : '数据分析师',
    variables,
    tokenSalt: m.tokenSalt || '',
    createdAt: m.createdAt || new Date().toISOString(),
    updatedAt: m.updatedAt || new Date().toISOString(),
  };
}

export function missingVarsFor(member: Pick<MemberRecord, 'dataRole' | 'variables'>): string[] {
  const role = roleFromDataRole(member.dataRole);
  return REQUIRED_VARS_BY_ROLE[role].filter((name) => {
    const list = member.variables?.[name];
    return !list || list.length === 0;
  });
}

export function toPublicMember(m: MemberRecord): PublicMember {
  const missingVars = missingVarsFor(m);
  const varsLabel = Object.entries(m.variables)
    .map(([k, v]) => `${k} = ${v.join(', ')}`)
    .join('；');
  const { tokenSalt, ...rest } = m;
  return {
    ...rest,
    missingVars,
    varsLabel,
    missing: missingVars.length > 0,
    hasToken: Boolean(tokenSalt),
  };
}

export function listMembers(): PublicMember[] {
  return Array.from(getStore().members.values()).map(toPublicMember);
}

export function getMember(id: string): MemberRecord | undefined {
  return getStore().members.get(id);
}

export interface MemberUpsertInput {
  id?: string;
  name?: string;
  dept?: string;
  projRole?: string;
  dataRole?: string;
  variables?: Record<string, unknown>;
}

export interface MemberUpsertResult {
  ok: boolean;
  code?: string;
  error?: string;
  member?: PublicMember;
}

/** 新建或更新成员；变量值统一规整为字符串数组（空值剔除） */
export function upsertMember(input: MemberUpsertInput): MemberUpsertResult {
  const store = getStore();
  // 同一毫秒内连续创建时，用计数器保证成员 id 唯一
  let id = (input.id || '').trim();
  if (!id) {
    store.counter += 1;
    id = `u_${Date.now().toString(36)}_${store.counter}`;
  }
  const existing = store.members.get(id);
  const name = (input.name || existing?.name || '').trim();
  if (!name) return { ok: false, code: 'EMPTY_NAME', error: '成员姓名不能为空' };

  const dataRole: DataRoleLabel =
    input.dataRole === '管理层' || input.dataRole === '执行层'
      ? input.dataRole
      : input.dataRole === '数据分析师'
      ? '数据分析师'
      : existing?.dataRole || '数据分析师';

  const variables: Record<string, string[]> = {};
  const sourceVars = input.variables ?? {};
  for (const [k, v] of Object.entries(sourceVars)) {
    const list = (Array.isArray(v) ? v : [v]).map((x) => String(x ?? '').trim()).filter(Boolean);
    if (list.length > 0) variables[k] = list;
  }

  const now = new Date().toISOString();
  const record = normalizeMember({
    id,
    name,
    dept: (input.dept ?? existing?.dept ?? '').trim(),
    projRole: (input.projRole ?? existing?.projRole ?? '项目成员 (MEMBER)').trim(),
    dataRole,
    variables,
    tokenSalt: existing?.tokenSalt || '',
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });
  store.members.set(id, record);
  persist();
  return { ok: true, member: toPublicMember(record) };
}

export function deleteMember(id: string): boolean {
  const deleted = getStore().members.delete(id);
  if (deleted) persist();
  return deleted;
}

/** 重置为内置演示成员（仅供测试与演示重置使用） */
export function resetMembers(): void {
  const store = getStore();
  store.members.clear();
  store.counter = 0;
  seedDefaults(store);
  persist();
}

/* ------------------------- 成员访问令牌盐 ------------------------- */

/** 轮换成员令牌盐（生成新盐；revoke=true 时清空以吊销） */
export function rotateMemberToken(memberId: string, revoke = false): string | null {
  const store = getStore();
  const member = store.members.get(memberId);
  if (!member) return null;
  const salt = revoke ? '' : crypto.randomBytes(12).toString('base64url');
  member.tokenSalt = salt;
  member.updatedAt = new Date().toISOString();
  persist();
  return salt;
}

/** 校验令牌中的 salt 是否与成员当前 salt 一致（用于轮换/吊销后失效旧令牌） */
export function verifyMemberSalt(memberId: string, salt: string): boolean {
  const member = getMember(memberId);
  if (!member || !member.tokenSalt || !salt) return false;
  const a = Buffer.from(member.tokenSalt);
  const b = Buffer.from(salt);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export interface MemberRlsDecision {
  ok: boolean;
  role: Role;
  memberId: string;
  memberName?: string;
  /** 行级过滤的实际取值（来自成员变量） */
  rlsValue?: string;
  missingVars: string[];
  code?: string;
  error?: string;
}

/**
 * 解析成员的行级过滤变量：
 * - 分析师无必需变量，直接通过（返回空 rlsValue）
 * - 管理层用 region、执行层用 user_id；缺失时不放行
 */
export function resolveMemberRls(memberId: string): MemberRlsDecision {
  const member = getMember(memberId);
  if (!member) {
    return {
      ok: false,
      role: 'analyst',
      memberId,
      missingVars: [],
      code: 'MEMBER_NOT_FOUND',
      error: '成员不存在，请先在「项目成员」中登记',
    };
  }
  const role = roleFromDataRole(member.dataRole);
  const missingVars = missingVarsFor(member);
  if (missingVars.length > 0) {
    return {
      ok: false,
      role,
      memberId,
      memberName: member.name,
      missingVars,
      code: 'MEMBER_ROLE_VARIABLES_MISSING',
      error: `成员「${member.name}」缺少角色变量：${missingVars.join('、')}，已阻断受限查询`,
    };
  }
  const rlsValue = role === 'management' ? member.variables.region?.[0] : role === 'execution' ? member.variables.user_id?.[0] : undefined;
  return {
    ok: true,
    role,
    memberId,
    memberName: member.name,
    rlsValue,
    missingVars: [],
  };
}
