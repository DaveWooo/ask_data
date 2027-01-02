/**
 * 服务端内存连接注册表。
 *
 * 设计要点（对齐 AskTable 私有部署）：
 * - 数据源密码只保存在服务端进程内存中，不下发到浏览器、不写入 localStorage / 前端 state。
 * - 前端拿到 `connectionId` 后，后续 schema 同步、画像采样、只读查询与 NL2SQL 执行都只引用该 id。
 * - 连接登记会持久化到 $ASKDATA_DATA_DIR/connections.json（默认 <cwd>/.askdata），
 *   进程重启后自动恢复；密码可用环境变量 ASKDATA_SECRET 做 AES-256-GCM 加密后落盘。
 * - 生产环境仍建议改用 MSSQL_READONLY_URL / MYSQL_READONLY_URL 环境变量。
 */

import type { ConnectorEngine } from '@/lib/connectorCatalog';
import {
  decryptSecretValue,
  encryptSecretValue,
  readJsonFile,
  resolveDataDir,
  writeJsonFile,
} from '@/lib/persistence';

const PERSIST_FILE = 'connections.json';

interface PersistedConnection {
  id: string;
  name: string;
  engine: ConnectorEngine;
  host: string;
  port: number;
  user: string;
  password: string;
  passwordEncrypted: boolean;
  databases: string[];
  encrypt: boolean;
  trustServerCertificate: boolean;
  createdAt: string;
  lastUsedAt?: string;
}

interface PersistShape {
  version: 1;
  savedAt: string;
  connections: PersistedConnection[];
}

export interface RegisteredConnection {
  id: string;
  name: string;
  engine: ConnectorEngine;
  host: string;
  port: number;
  user: string;
  password: string;
  databases: string[];
  encrypt: boolean;
  trustServerCertificate: boolean;
  createdAt: string;
  /** 最近一次被使用的时间戳（用于展示与清理） */
  lastUsedAt?: string;
}

export interface PublicConnectionInfo {
  id: string;
  name: string;
  engine: ConnectorEngine;
  host: string;
  port: number;
  user: string;
  databases: string[];
  encrypt: boolean;
  trustServerCertificate: boolean;
  passwordSet: boolean;
  createdAt: string;
}

interface ConnectionStoreState {
  connections: Map<string, RegisteredConnection>;
  counter: number;
}

const GLOBAL_KEY = '__askdata_connection_store__';

function getStore(): ConnectionStoreState {
  const g = globalThis as unknown as Record<string, ConnectionStoreState | undefined>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = { connections: new Map(), counter: 0 };
    hydrateFromDisk(g[GLOBAL_KEY]!);
  }
  return g[GLOBAL_KEY]!;
}

/** 进程启动时从磁盘恢复连接（密码按是否加密解码） */
function hydrateFromDisk(store: ConnectionStoreState): void {
  if (process.env.ASKDATA_PERSIST === 'off' || typeof process === 'undefined') return;
  const saved = readJsonFile<PersistShape>({ fileName: PERSIST_FILE });
  if (!saved || !Array.isArray(saved.connections)) return;
  for (const c of saved.connections) {
    if (!c || !c.id || !c.host) continue;
    const password = c.passwordEncrypted
      ? decryptSecretValue(c.password)
      : c.password || '';
    store.connections.set(c.id, {
      id: c.id,
      name: c.name || c.host,
      engine: c.engine === 'mysql' ? 'mysql' : 'mssql',
      host: c.host,
      port: Number(c.port) || 3306,
      user: c.user || '',
      password,
      databases: Array.isArray(c.databases) ? c.databases : [],
      encrypt: Boolean(c.encrypt),
      trustServerCertificate: c.trustServerCertificate ?? true,
      createdAt: c.createdAt || new Date().toISOString(),
      lastUsedAt: c.lastUsedAt,
    });
  }
}

function persistConnections(): boolean {
  if (process.env.ASKDATA_PERSIST === 'off') return false;
  const store = getStore();
  const list: PersistedConnection[] = Array.from(store.connections.values()).map((c) => {
    const enc = encryptSecretValue(c.password);
    return {
      id: c.id,
      name: c.name,
      engine: c.engine,
      host: c.host,
      port: c.port,
      user: c.user,
      password: enc.value,
      passwordEncrypted: enc.encrypted,
      databases: c.databases,
      encrypt: c.encrypt,
      trustServerCertificate: c.trustServerCertificate,
      createdAt: c.createdAt,
      lastUsedAt: c.lastUsedAt,
    };
  });
  return writeJsonFile({ fileName: PERSIST_FILE }, { version: 1, savedAt: new Date().toISOString(), connections: list });
}

export function getConnectionDataDir(): string {
  return resolveDataDir();
}

export function getPersistStatus(): { enabled: boolean; dir: string; file: string; encryption: 'aes-256-gcm' | 'none' } {
  return {
    enabled: process.env.ASKDATA_PERSIST !== 'off',
    dir: resolveDataDir(),
    file: PERSIST_FILE,
    encryption: process.env.ASKDATA_SECRET ? 'aes-256-gcm' : 'none',
  };
}

export function validateRegistrationInput(input: {
  engine?: string;
  host?: string;
  port?: number | string;
  user?: string;
}): { ok: true; engine: ConnectorEngine; host: string; port: number; user: string } | { ok: false; error: string } {
  if (input.engine !== 'mysql' && input.engine !== 'mssql') {
    return { ok: false, error: '仅支持 mysql 或 mssql 连接器' };
  }
  const host = (input.host || '').trim();
  if (!host) return { ok: false, error: '主机地址不能为空' };
  const port = Number(input.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return { ok: false, error: '端口号必须为 1~65535 之间的整数' };
  }
  const user = (input.user || '').trim();
  if (!user) return { ok: false, error: '用户名不能为空' };
  return { ok: true, engine: input.engine, host, port, user };
}

export function registerConnection(input: {
  name?: string;
  engine: ConnectorEngine;
  host: string;
  port: number;
  user: string;
  password?: string;
  databases?: string[];
  encrypt?: boolean;
  trustServerCertificate?: boolean;
}): PublicConnectionInfo {
  const store = getStore();
  store.counter += 1;
  const id = `conn_${Date.now().toString(36)}_${store.counter}`;
  const conn: RegisteredConnection = {
    id,
    name: (input.name || '').trim() || `${input.engine === 'mssql' ? 'SQL Server' : 'MySQL'} ${input.host}:${input.port}`,
    engine: input.engine,
    host: input.host.trim(),
    port: Number(input.port),
    user: input.user.trim(),
    password: input.password || '',
    databases: Array.isArray(input.databases) ? input.databases.filter(Boolean) : [],
    encrypt: Boolean(input.encrypt),
    trustServerCertificate: input.trustServerCertificate ?? true,
    createdAt: new Date().toISOString(),
  };
  store.connections.set(id, conn);
  persistConnections();
  return toPublicInfo(conn);
}

export function toPublicInfo(conn: RegisteredConnection): PublicConnectionInfo {
  return {
    id: conn.id,
    name: conn.name,
    engine: conn.engine,
    host: conn.host,
    port: conn.port,
    user: conn.user,
    databases: conn.databases,
    encrypt: conn.encrypt,
    trustServerCertificate: conn.trustServerCertificate,
    passwordSet: Boolean(conn.password),
    createdAt: conn.createdAt,
  };
}

export function getConnection(id: string): RegisteredConnection | undefined {
  const conn = getStore().connections.get(id);
  if (conn) conn.lastUsedAt = new Date().toISOString();
  return conn;
}

export function listConnections(): PublicConnectionInfo[] {
  return Array.from(getStore().connections.values()).map(toPublicInfo);
}

export function deleteConnection(id: string): boolean {
  const deleted = getStore().connections.delete(id);
  if (deleted) persistConnections();
  return deleted;
}

export function clearConnections(): void {
  getStore().connections.clear();
  persistConnections();
}

