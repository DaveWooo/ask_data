import { describe, expect, it, beforeEach } from 'vitest';
import {
  MAX_FILE_COLUMNS,
  clearFileDatasets,
  createFileDataset,
  getFileDataset,
  inferColumnType,
  listFileDatasets,
  parseDelimited,
  parseDelimitedFile,
  parseWorkbook,
} from '@/lib/fileImport';
import { queryFileDataset } from '@/lib/fileQuery';
import { GET as filesGet, POST as filesPost, DELETE as filesDelete } from '@/app/api/files/route';
import { POST as fileQueryPost } from '@/app/api/files/query/route';
import { clearSemanticStore } from '@/lib/semanticStore';

const CSV = 'lead_id,contact_phone,channel_name,ad_cost,create_date,is_valid\nL1,13812345678,行业峰会,420,2026-11-01,1\nL2,13987654321,信息流投放,980,2026-11-02,0\nL3,,老客转介绍,180,2026-11-03,1';

beforeEach(() => {
  clearFileDatasets();
  clearSemanticStore();
});

describe('CSV / query-free parsing', () => {
  it('parses quoted CSV cells and detects delimiter', () => {
    const rows = parseDelimited('a,b\n"x,1","y ""z"""\n');
    expect(rows[0]).toEqual(['a', 'b']);
    expect(rows[1]).toEqual(['x,1', 'y "z"']);
    const tsv = parseDelimitedFile('a\tb\n1\t2', 't.tsv');
    expect(tsv.headers).toEqual(['a', 'b']);
    expect(tsv.rows[0]).toEqual(['1', '2']);
  });

  it('infers column types from sampled values', () => {
    expect(inferColumnType(['1', '2', '3'])).toBe('bigint');
    expect(inferColumnType(['1.5', '2', '3.25'])).toBe('decimal');
    expect(inferColumnType(['2026-11-01', '2026-11-02'])).toBe('date');
    expect(inferColumnType(['2026-11-01 10:00:00', '2026-11-02 11:30'])).toBe('datetime');
    expect(inferColumnType(['true', 'false'])).toBe('boolean');
    expect(inferColumnType(['行业峰会', '信息流投放'])).toBe('varchar');
  });
});

describe('file dataset import', () => {
  it('creates a dataset with schema, profile, PII masking and warnings', () => {
    const table = parseDelimitedFile(CSV, 'leads_2026_11.csv');
    const created = createFileDataset({ fileName: 'leads_2026_11.csv', format: 'csv', tables: [table] });
    expect(created.ok).toBe(true);
    const ds = created.dataset!;
    expect(ds.rowCount).toBe(3);
    expect(ds.tables[0].headers).toContain('contact_phone');
    // 手机号已脱敏，原始明文不落盘
    expect(ds.tables[0].rows[0][1]).toBe('138****5678');
    expect(JSON.stringify(ds)).not.toContain('13812345678');
    expect(ds.piiColumns).toContain('contact_phone');
    expect(ds.warnings.join(' ')).toContain('自动脱敏');
    // 字段元数据
    const meta = ds.schema[0];
    expect(meta.fields.find((f) => f.name === 'ad_cost')?.semType).toBe('货币');
    expect(meta.fields.find((f) => f.name === 'contact_phone')?.mask).toBe('手机号');
    // 画像
    expect(ds.profile[0].find((p) => p.column === 'channel_name')?.distinctCount).toBe(3);
  });

  it('rejects empty files and over-limit column counts', () => {
    expect(createFileDataset({ fileName: 'e.csv', format: 'csv', tables: [] }).code).toBe('EMPTY_FILE');
    const wide = parseDelimitedFile(
      `${Array.from({ length: MAX_FILE_COLUMNS + 1 }, (_, i) => `c${i}`).join(',')}\n1`,
      'wide.csv'
    );
    expect(createFileDataset({ fileName: 'wide.csv', format: 'csv', tables: [wide] }).code).toBe('TOO_MANY_COLUMNS');
  });

  it('returns datasets and supports deletion', () => {
    const t = parseDelimitedFile(CSV, 'leads.csv');
    const created = createFileDataset({ fileName: 'leads.csv', format: 'csv', tables: [t] });
    expect(listFileDatasets()).toHaveLength(1);
    expect(getFileDataset(created.dataset!.id)?.fileName).toBe('leads.csv');
    expect(clearFileDatasets()).toBeUndefined();
    expect(listFileDatasets()).toHaveLength(0);
  });
});

describe('Excel (xlsx) import', () => {
  it('parses a workbook built in memory', async () => {
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet([
      ['channel_name', 'ad_cost'],
      ['行业峰会', 420],
      ['信息流投放', 980],
    ]);
    XLSX.utils.book_append_sheet(wb, ws, '渠道成本');
    const buf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    const tables = await parseWorkbook(buf, 'channels.xlsx');
    expect(tables).toHaveLength(1);
    expect(tables[0].name).toBe('渠道成本');
    expect(tables[0].headers).toEqual(['channel_name', 'ad_cost']);
    expect(tables[0].rows[1]).toEqual(['信息流投放', '980']);
    const created = createFileDataset({ fileName: 'channels.xlsx', format: 'xlsx', tables });
    expect(created.ok).toBe(true);
    expect(created.dataset!.format).toBe('xlsx');
  });
});

describe('in-memory file SQL engine', () => {
  const table = () => parseDelimitedFile(CSV, 'leads.csv');

  it('supports WHERE / GROUP BY / aggregate / ORDER BY / LIMIT', () => {
    const t = table();
    const grouped = queryFileDataset(
      t,
      "SELECT channel_name, SUM(ad_cost) AS total_cost, COUNT(*) AS cnt FROM leads WHERE is_valid = 1 GROUP BY channel_name ORDER BY total_cost DESC LIMIT 5"
    );
    expect(grouped.ok).toBe(true);
    expect(grouped.columns).toEqual(['channel_name', 'total_cost', 'cnt']);
    expect(grouped.rowCount).toBe(2);
    expect(grouped.rows[0].channel_name).toBe('行业峰会');
    expect(grouped.rows[0].total_cost).toBe(420);
  });

  it('supports simple projections, LIKE, IN, and null checks', () => {
    const t = table();
    const projected = queryFileDataset(t, 'SELECT lead_id, ad_cost FROM leads WHERE channel_name LIKE \'信息流%\' LIMIT 10');
    expect(projected.ok).toBe(true);
    expect(projected.rowCount).toBe(1);
    expect(projected.rows[0].lead_id).toBe('L2');

    const inRes = queryFileDataset(t, "SELECT lead_id FROM leads WHERE channel_name IN ('行业峰会', '老客转介绍')");
    expect(inRes.rowCount).toBe(2);

    const nullRes = queryFileDataset(t, 'SELECT lead_id FROM leads WHERE contact_phone IS NOT NULL');
    // 空字符串在文件数据集里按缺失值处理
    expect(nullRes.rowCount).toBe(2);
  });

  it('rejects SELECT *, unknown tables/columns and unsafe SQL', () => {
    const t = table();
    expect(queryFileDataset(t, 'SELECT * FROM leads').code).toBe('SELECT_STAR_BLOCKED');
    expect(queryFileDataset(t, 'SELECT lead_id FROM other_table').code).toBe('TABLE_NOT_FOUND');
    expect(queryFileDataset(t, 'SELECT nope FROM leads').code).toBe('COLUMN_NOT_FOUND');
    expect(queryFileDataset(t, 'DROP TABLE leads').ok).toBe(false);
    expect(queryFileDataset(t, 'SELECT lead_id FROM leads WHERE nope = 1').ok).toBe(false);
  });
});

describe('file dataset API routes', () => {
  it('imports a CSV and queries it over HTTP', async () => {
    const importRes = await filesPost(
      new Request('http://localhost:8086/api/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'leads.csv', content: CSV }),
      })
    );
    const importJson = (await importRes.json()) as { ok: boolean; dataset: { id: string; rowCount: number } };
    expect(importRes.status).toBe(200);
    expect(importJson.ok).toBe(true);
    expect(importJson.dataset.rowCount).toBe(3);

    const listRes = await filesGet();
    const listJson = (await listRes.json()) as { ok: boolean; total: number; datasets: Array<{ piiColumns: string[] }> };
    expect(listJson.total).toBe(1);
    expect(listJson.datasets[0].piiColumns).toContain('contact_phone');

    const qRes = await fileQueryPost(
      new Request('http://localhost:8086/api/files/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          datasetId: importJson.dataset.id,
          table: 'leads',
          sql: 'SELECT channel_name, COUNT(*) AS cnt FROM leads GROUP BY channel_name ORDER BY cnt DESC',
        }),
      })
    );
    const qJson = (await qRes.json()) as { ok: boolean; rowCount: number; columns: string[] };
    expect(qRes.status).toBe(200);
    expect(qJson.ok).toBe(true);
    expect(qJson.columns).toEqual(['channel_name', 'cnt']);
    expect(qJson.rowCount).toBe(3);

    const delRes = await filesDelete(new Request(`http://localhost:8086/api/files?id=${importJson.dataset.id}`, { method: 'DELETE' }));
    expect((await delRes.json()).ok).toBe(true);
  });

  it('rejects empty upload and missing dataset query', async () => {
    const empty = await filesPost(
      new Request('http://localhost:8086/api/files', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: 'x.csv', content: '' }),
      })
    );
    expect(empty.status).toBe(400);

    const missing = await fileQueryPost(
      new Request('http://localhost:8086/api/files/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ datasetId: 'file_missing', sql: 'SELECT a FROM t' }),
      })
    );
    expect(missing.status).toBe(404);
  });
});
