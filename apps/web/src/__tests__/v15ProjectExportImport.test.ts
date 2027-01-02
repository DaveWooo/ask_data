import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildProjectExport,
  importProjectBundle,
  serializeProjectExport,
} from '@/lib/projectExport';
import { clearConnections, listConnections } from '@/lib/connectionStore';
import {
  addTrainingSample,
  buildValueIndexForField,
  clearSemanticStore,
  listTrainingSamples,
} from '@/lib/semanticStore';
import { GET as projectExportGet } from '@/app/api/project/export/route';
import { POST as projectImportPost } from '@/app/api/project/import/route';

beforeEach(() => {
  clearConnections();
  clearSemanticStore();
});

describe('project export (AskTable 项目导出)', () => {
  it('exports connections with credentials, training samples and value indexes', async () => {
    const { registerConnection } = await import('@/lib/connectionStore');
    registerConnection({
      engine: 'mysql',
      host: 'db.internal',
      port: 3306,
      user: 'ro',
      password: 'secret-pw',
      databases: ['crm_dw'],
    });
    addTrainingSample({
      dataset: 'ds1',
      question: '各渠道线索数',
      sql: 'SELECT channel_name, COUNT(*) FROM crm_dw.dws_crm_lead_conversion_wide GROUP BY channel_name;',
    });
    buildValueIndexForField({
      dataset: 'ds1',
      table: 'crm_dw.channels',
      column: 'channel_name',
      type: 'varchar',
      values: ['行业峰会', '信息流投放'],
    });

    const bundle = buildProjectExport('crm');
    expect(bundle.version).toBe(1);
    expect(bundle.sourceProject).toBe('crm');
    expect(bundle.connections).toHaveLength(1);
    expect(bundle.connections[0].password).toBe('secret-pw');
    expect(bundle.trainingSamples).toHaveLength(1);
    expect(bundle.valueIndexes[0].distinctCount).toBe(2);
    expect(bundle.warnings.join(' ')).toContain('明文密码');
    // 序列化后仍可解析回 JSON
    expect(JSON.parse(serializeProjectExport(bundle)).connections).toHaveLength(1);
  });

  it('serves the export as a download over HTTP', async () => {
    const res = await projectExportGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-disposition')).toContain('askdata_project_export.json');
    const json = (await res.json()) as { version: number; warnings: string[] };
    expect(json.version).toBe(1);
    expect(json.warnings.length).toBeGreaterThan(0);
  });
});

describe('project import (AskTable 项目导入)', () => {
  it('creates a new project namespace and does not overwrite the original', async () => {
    const { registerConnection } = await import('@/lib/connectionStore');
    registerConnection({
      engine: 'mssql',
      host: 'orig.internal',
      port: 1433,
      user: 'ro',
      password: 'orig-pw',
      databases: ['crm_dw'],
    });
    addTrainingSample({
      dataset: 'ds1',
      question: '原始问题',
      sql: 'SELECT a FROM crm_dw.t;',
    });
    const bundle = buildProjectExport('crm');

    const result = importProjectBundle(bundle);
    expect(result.ok).toBe(true);
    expect(result.newProjectId).toMatch(/^project_/);
    expect(result.imported.connections).toBe(1);
    expect(result.imported.trainingSamples).toBe(1);
    expect(result.skipped).toHaveLength(0);
    // 原连接仍在，且新增了一个副本连接
    expect(listConnections()).toHaveLength(2);
    expect(listConnections().filter((c) => c.name.includes('副本')).length).toBe(1);
    // 训练集以新命名空间保存，不覆盖原有样本
    expect(listTrainingSamples()).toHaveLength(2);
    expect(listTrainingSamples().some((s) => s.dataset.includes(result.newProjectId!))).toBe(true);
  });

  it('rejects unsupported export versions and reports skipped items', () => {
    expect(importProjectBundle({ version: 2 as never }).code).toBe('UNSUPPORTED_VERSION');
    expect(importProjectBundle({ version: 1 }).ok).toBe(true);
    const bad = importProjectBundle({
      version: 1,
      connections: [{ id: 'c1', name: '坏连接', engine: 'mysql', host: '', port: 3306, user: 'ro', password: '', databases: [], encrypt: false, trustServerCertificate: true, createdAt: '' }],
      trainingSamples: [
        { id: 't1', dataset: 'ds', question: 'q', sql: 'SELECT * FROM crm_dw.t;', dialect: 'tsql', enabled: true, createdAt: '', source: 'manual' },
      ],
      valueIndexes: [],
    });
    expect(bad.ok).toBe(true);
    expect(bad.skipped.length).toBeGreaterThanOrEqual(2);
    expect(bad.imported.connections).toBe(0);
    expect(bad.imported.trainingSamples).toBe(0);
  });

  it('imports over HTTP', async () => {
    const res = await projectImportPost(
      new Request('http://localhost:8086/api/project/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 1, connections: [], trainingSamples: [], valueIndexes: [] }),
      })
    );
    expect(res.status).toBe(200);
    const json = (await res.json()) as { ok: boolean; newProjectId: string };
    expect(json.ok).toBe(true);
    expect(json.newProjectId).toMatch(/^project_/);

    const bad = await projectImportPost(
      new Request('http://localhost:8086/api/project/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ version: 99 }),
      })
    );
    expect(bad.status).toBe(400);
  });
});
