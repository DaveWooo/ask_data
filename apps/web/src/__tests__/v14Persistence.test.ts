import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  decryptSecretValue,
  deleteJsonFile,
  encryptSecretValue,
  isEncryptedSecretValue,
  readJsonFile,
  resolveDataDir,
  writeJsonFile,
} from '@/lib/persistence';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'askdata-persist-'));
const prevDir = process.env.ASKDATA_DATA_DIR;
const prevPersist = process.env.ASKDATA_PERSIST;
const prevSecret = process.env.ASKDATA_SECRET;

afterEach(() => {
  if (prevDir === undefined) delete process.env.ASKDATA_DATA_DIR;
  else process.env.ASKDATA_DATA_DIR = prevDir;
  if (prevPersist === undefined) delete process.env.ASKDATA_PERSIST;
  else process.env.ASKDATA_PERSIST = prevPersist;
  if (prevSecret === undefined) delete process.env.ASKDATA_SECRET;
  else process.env.ASKDATA_SECRET = prevSecret;
  for (const f of fs.readdirSync(tmpDir)) {
    try {
      fs.rmSync(path.join(tmpDir, f), { force: true });
    } catch {
      // ignore
    }
  }
});

describe('JSON persistence helper', () => {
  it('writes, reads, and deletes JSON files atomically', () => {
    process.env.ASKDATA_DATA_DIR = tmpDir;
    const ok = writeJsonFile({ fileName: 'demo.json' }, { hello: 'world', list: [1, 2, 3] });
    expect(ok).toBe(true);
    const back = readJsonFile<{ hello: string; list: number[] }>({ fileName: 'demo.json' });
    expect(back).toEqual({ hello: 'world', list: [1, 2, 3] });
    // 文件权限应为 600（仅属主可读写）
    const stat = fs.statSync(path.join(tmpDir, 'demo.json'));
    expect(stat.mode & 0o777).toBe(0o600);
    deleteJsonFile({ fileName: 'demo.json' });
    expect(readJsonFile({ fileName: 'demo.json' })).toBeNull();
  });

  it('returns null and backs up corrupted JSON instead of throwing', () => {
    process.env.ASKDATA_DATA_DIR = tmpDir;
    fs.writeFileSync(path.join(tmpDir, 'bad.json'), '{not valid json');
    expect(readJsonFile({ fileName: 'bad.json' })).toBeNull();
    const backups = fs.readdirSync(tmpDir).filter((f) => f.startsWith('bad.json.corrupt-'));
    expect(backups.length).toBe(1);
  });

  it('resolves data dir from env or falls back to .askdata', () => {
    process.env.ASKDATA_DATA_DIR = tmpDir;
    expect(resolveDataDir()).toBe(tmpDir);
    delete process.env.ASKDATA_DATA_DIR;
    expect(resolveDataDir().endsWith('.askdata')).toBe(true);
  });
});

describe('connection password encryption (AES-256-GCM)', () => {
  it('encrypts and decrypts with ASKDATA_SECRET', () => {
    const enc = encryptSecretValue('TopSecretValue', 'super-secret-key-123');
    expect(enc.encrypted).toBe(true);
    expect(enc.value).not.toContain('TopSecretValue');
    expect(isEncryptedSecretValue(enc.value)).toBe(true);
    expect(decryptSecretValue(enc.value, 'super-secret-key-123')).toBe('TopSecretValue');
    // 用错误密钥无法解密
    expect(decryptSecretValue(enc.value, 'another-secret-key')).toBe('');
  });

  it('keeps plaintext when no secret is configured, and handles empty values', () => {
    const plain = encryptSecretValue('pw', '');
    expect(plain.encrypted).toBe(false);
    expect(plain.value).toBe('pw');
    expect(encryptSecretValue('', 'super-secret-key-123')).toEqual({ value: '', encrypted: false });
    expect(decryptSecretValue('', 'super-secret-key-123')).toBe('');
  });
});

describe('store persistence end-to-end', () => {
  it('restores connections, training samples and file datasets from disk in a fresh process', async () => {
    process.env.ASKDATA_DATA_DIR = tmpDir;
    delete process.env.ASKDATA_PERSIST;
    process.env.ASKDATA_SECRET = 'unit-test-secret-123';

    // 直接写盘，模拟上一进程已经落盘的状态
    writeJsonFile({ fileName: 'connections.json' }, {
      version: 1,
      savedAt: new Date().toISOString(),
      connections: [
        {
          id: 'conn_restored',
          name: 'restored',
          engine: 'mysql',
          host: 'db.restored',
          port: 3306,
          user: 'ro',
          password: encryptSecretValue('restored-pw', 'unit-test-secret-123').value,
          passwordEncrypted: true,
          databases: ['crm'],
          encrypt: false,
          trustServerCertificate: true,
          createdAt: new Date().toISOString(),
        },
      ],
    });
    writeJsonFile({ fileName: 'training.json' }, {
      version: 1,
      savedAt: new Date().toISOString(),
      samples: [
        {
          id: 'tr_restored',
          dataset: 'ds_restored',
          question: '各渠道线索数',
          sql: 'SELECT channel_name FROM crm_dw.t GROUP BY channel_name;',
          dialect: 'tsql',
          enabled: true,
          createdAt: new Date().toISOString(),
          source: 'manual',
        },
      ],
    });

    // 清掉进程内全局缓存，强制从磁盘重新水合
    const g = globalThis as unknown as Record<string, unknown>;
    delete g.__askdata_connection_store__;
    delete g.__askdata_semantic_store__;
    delete g.__askdata_file_datasets__;

    const { getConnection, listConnections } = await import('@/lib/connectionStore');
    const { listTrainingSamples } = await import('@/lib/semanticStore');
    const conns = listConnections();
    expect(conns.some((c) => c.id === 'conn_restored')).toBe(true);
    // 密码已解密可用，但公开 DTO 不暴露
    expect(getConnection('conn_restored')?.password).toBe('restored-pw');
    expect(JSON.stringify(conns)).not.toContain('restored-pw');
    expect(listTrainingSamples('ds_restored')).toHaveLength(1);
  });
});
