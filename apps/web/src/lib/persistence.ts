/**
 * 服务进程内的轻量持久化：把连接登记、训练集、字段值索引写入 JSON 文件，
 * 进程重启后自动恢复，避免每次重启都重新登记连接与重建样本。
 *
 * 设计：
 * - 写入采用「写临时文件 + rename」原子替换，避免半截文件。
 * - 写入失败不影响内存态（记录日志），保证接口不因磁盘问题而失败。
 * - 密码使用可选的环境变量 ASKDATA_SECRET 做 AES-256-GCM 加密后落盘；
 *   未配置密钥时以明文落盘（文件权限 0600），并在返回值中标注 encryption: 'none'。
 * - 默认目录：$ASKDATA_DATA_DIR 或 <cwd>/.askdata；文件不可写时自动关闭持久化。
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export interface PersistFileOptions {
  /** 文件名（相对 dataDir） */
  fileName: string;
  dataDir?: string;
}

export const DEFAULT_DATA_DIR_NAME = '.askdata';

export function resolveDataDir(): string {
  const fromEnv = process.env.ASKDATA_DATA_DIR?.trim();
  if (fromEnv) return fromEnv;
  return path.resolve(process.cwd(), DEFAULT_DATA_DIR_NAME);
}

function ensureDir(dir: string): boolean {
  try {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    return true;
  } catch {
    return false;
  }
}

/** 读取 JSON 文件；不存在或损坏时返回 null（损坏时会把坏文件重命名备份） */
export function readJsonFile<T>(opts: PersistFileOptions): T | null {
  const dir = opts.dataDir || resolveDataDir();
  const file = path.join(/*turbopackIgnore: true*/ dir, opts.fileName);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ file)) return null;
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ file, 'utf8');
    const parsed = JSON.parse(raw) as T;
    return parsed;
  } catch {
    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ file)) {
        fs.renameSync(/*turbopackIgnore: true*/ file, `${file}.corrupt-${Date.now()}`);
      }
    } catch {
      // ignore backup failure
    }
    return null;
  }
}

/** 原子写入 JSON 文件；成功返回 true */
export function writeJsonFile(opts: PersistFileOptions, data: unknown): boolean {
  const dir = opts.dataDir || resolveDataDir();
  if (!ensureDir(dir)) return false;
  const file = path.join(/*turbopackIgnore: true*/ dir, opts.fileName);
  const tmp = `${file}.tmp-${process.pid}-${Date.now()}`;
  try {
    fs.writeFileSync(/*turbopackIgnore: true*/ tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(/*turbopackIgnore: true*/ tmp, /*turbopackIgnore: true*/ file);
    try {
      fs.chmodSync(/*turbopackIgnore: true*/ file, 0o600);
    } catch {
      // best effort
    }
    return true;
  } catch {
    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ tmp)) fs.rmSync(/*turbopackIgnore: true*/ tmp, { force: true });
    } catch {
      // ignore cleanup failure
    }
    return false;
  }
}

export function deleteJsonFile(opts: PersistFileOptions): void {
  const dir = opts.dataDir || resolveDataDir();
  const file = path.join(/*turbopackIgnore: true*/ dir, opts.fileName);
  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ file)) fs.rmSync(/*turbopackIgnore: true*/ file, { force: true });
  } catch {
    // ignore
  }
}

/* ------------------------- 密码加密（可选） ------------------------- */

const SECRET_ENV = 'ASKDATA_SECRET';
const ENC_PREFIX = 'enc:v1:';

export function resolveSecret(secretOverride?: string): string | null {
  const s = (secretOverride ?? process.env[SECRET_ENV] ?? '').trim();
  return s.length >= 8 ? s : null;
}

export function encryptSecretValue(plain: string, secretOverride?: string): { value: string; encrypted: boolean } {
  const secret = resolveSecret(secretOverride);
  if (!secret || !plain) return { value: plain, encrypted: false };
  try {
    const key = crypto.createHash('sha256').update(secret).digest();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return {
      value: `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${enc.toString('base64')}`,
      encrypted: true,
    };
  } catch {
    return { value: plain, encrypted: false };
  }
}

export function decryptSecretValue(stored: string, secretOverride?: string): string {
  if (!stored || !stored.startsWith(ENC_PREFIX)) return stored;
  const secret = resolveSecret(secretOverride);
  if (!secret) return '';
  try {
    const key = crypto.createHash('sha256').update(secret).digest();
    const [ivB64, tagB64, dataB64] = stored.slice(ENC_PREFIX.length).split(':');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function isEncryptedSecretValue(stored: string): boolean {
  return typeof stored === 'string' && stored.startsWith(ENC_PREFIX);
}
