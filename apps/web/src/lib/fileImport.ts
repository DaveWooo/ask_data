/**
 * 文件数据源导入（对齐 AskTable「上传文件」）：支持 CSV / TSV / Excel(.xlsx/.xls)。
 *
 * 处理步骤：
 * 1. 解析表头与记录行（CSV 支持引号转义；Excel 通过 xlsx 读取第一个工作表）
 * 2. 推断每列的 SQL 类型（varchar / bigint / decimal / date / datetime / boolean）
 * 3. 检测 PII 列（手机号 / 邮箱 / 联系人 / 身份证 / 银行卡）并自动脱敏
 * 4. 生成表结构元数据（字段备注、语义类型、脱敏、隐藏）与数据画像，供语义层与 NL2SQL 使用
 *
 * 文件内容保存在服务端内存/磁盘（$ASKDATA_DATA_DIR/datasets），并建立内存可查询的数据集，
 * 让用户对上传文件做类似只读 SQL 的分析（由查询引擎在内存中过滤聚合）。
 */

import { profileSampleColumns, type ColumnProfileStat } from '@/lib/connectorCatalog';
import { maskRowPii } from '@/lib/securityGateway';
import { inferFieldHidden, inferMaskType, inferSemanticType } from '@/lib/connectorCatalog';
import { readJsonFile, writeJsonFile } from '@/lib/persistence';
import type { FieldMeta, TableMeta } from '@/types/askdata';

export const MAX_FILE_BYTES = 20 * 1024 * 1024; // AskTable CSV 默认 20MB
export const MAX_FILE_ROWS = 20000;
export const MAX_FILE_COLUMNS = 50;
export const MAX_SHEETS = 20;

export interface ParsedTable {
  /** 工作表/文件对应的表名 */
  name: string;
  headers: string[];
  rows: string[][];
  rowCount: number;
  truncated: boolean;
}

export interface InferredColumn {
  name: string;
  dataType: 'varchar' | 'bigint' | 'decimal' | 'date' | 'datetime' | 'boolean';
  nullable: boolean;
  comment: string;
}

export interface FileDataset {
  id: string;
  fileName: string;
  format: 'csv' | 'tsv' | 'xlsx';
  uploadedAt: string;
  tables: ParsedTable[];
  columns: Array<Record<string, InferredColumn>>;
  schema: TableMeta[];
  profile: Array<ColumnProfileStat[]>;
  piiColumns: string[];
  warnings: string[];
  rowCount: number;
}

/* ----------------------------- CSV 解析 ----------------------------- */

export function parseDelimited(text: string, delimiter = ','): string[][] {
  const out: string[][] = [];
  let row: string[] = [];
  let cur = '';
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cur.trim());
      cur = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cur.trim());
      cur = '';
      if (row.some((c) => c !== '')) out.push(row);
      row = [];
    } else {
      cur += ch;
    }
  }
  if (cur !== '' || row.length > 0) {
    row.push(cur.trim());
    if (row.some((c) => c !== '')) out.push(row);
  }
  return out;
}

/* ----------------------------- 类型推断 ----------------------------- */

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/;
const BOOL_RE = /^(true|false|0|1|是|否)$/i;

export function inferColumnType(values: string[]): InferredColumn['dataType'] {
  const nonEmpty = values.map((v) => (v ?? '').trim()).filter((v) => v !== '');
  if (nonEmpty.length === 0) return 'varchar';
  const sample = nonEmpty.slice(0, 200);
  const ratio = (pred: (v: string) => boolean) => sample.filter(pred).length / sample.length;
  if (ratio((v) => DATETIME_RE.test(v)) >= 0.9) return 'datetime';
  if (ratio((v) => DATE_RE.test(v)) >= 0.9) return 'date';
  if (ratio((v) => /^-?\d+$/.test(v.replace(/[,\s]/g, ''))) >= 0.9) {
    return 'bigint';
  }
  if (ratio((v) => /^-?\d+(\.\d+)?$/.test(v.replace(/[¥$,\s]/g, ''))) >= 0.9) return 'decimal';
  if (ratio((v) => BOOL_RE.test(v)) >= 0.95) return 'boolean';
  return 'varchar';
}

/* ----------------------------- 数据集构建 ----------------------------- */

function buildSchemaFromTable(table: ParsedTable, datasetId: string): TableMeta {
  const fields: FieldMeta[] = table.headers.map((h, idx) => {
    const colValues = table.rows.map((r) => r[idx] ?? '');
    const dataType = inferColumnType(colValues);
    const semType = inferSemanticType(h, dataType);
    const mask = inferMaskType(h);
    return {
      name: h,
      type: dataType,
      semType,
      remark: `上传文件字段 ${h}（自动推断类型 ${dataType}）`,
      src: 'AI',
      aiIndex: /code|name|region|channel|stage|status|type/i.test(h),
      indexedCnt: 0,
      mask,
      hidden: inferFieldHidden(h),
    };
  });
  return {
    dsId: datasetId,
    remark: `上传文件「${table.name}」：${table.rowCount} 行 × ${table.headers.length} 列（已自动脱敏 PII 列）`,
    remarkSrc: 'AI',
    fields,
  };
}

export interface CreateFileDatasetResult {
  ok: boolean;
  code?: string;
  error?: string;
  dataset?: FileDataset;
}

/** 从已解析的表构建数据集（脱敏 + 类型推断 + 元数据 + 画像）并登记到内存/磁盘 */
export function createFileDataset(input: {
  fileName: string;
  format: FileDataset['format'];
  tables: ParsedTable[];
}): CreateFileDatasetResult {
  const fileName = (input.fileName || '').trim() || 'uploaded_file';
  const tables = input.tables.filter((t) => t.headers.length > 0);

  if (tables.length === 0) {
    return { ok: false, code: 'EMPTY_FILE', error: '文件为空或没有可解析的表头' };
  }
  if (tables.length > MAX_SHEETS) {
    return { ok: false, code: 'TOO_MANY_SHEETS', error: `一次最多导入 ${MAX_SHEETS} 个工作表` };
  }
  for (const t of tables) {
    if (t.headers.length > MAX_FILE_COLUMNS) {
      return { ok: false, code: 'TOO_MANY_COLUMNS', error: `表「${t.name}」字段数超过上限 ${MAX_FILE_COLUMNS}` };
    }
    // 字段名去重与规范化
    const seen = new Map<string, number>();
    t.headers = t.headers.map((h, idx) => {
      let name = (h || '').trim() || `col_${idx + 1}`;
      const count = seen.get(name) || 0;
      seen.set(name, count + 1);
      if (count > 0) name = `${name}_${count + 1}`;
      return name;
    });
  }

  const id = `file_${Date.now().toString(36)}_${Math.floor(Math.random() * 1e4)
    .toString(36)
    .padStart(3, '0')}`;

  const warnings: string[] = [];
  const piiColumns = new Set<string>();
  const columns: Array<Record<string, InferredColumn>> = [];
  const schema: TableMeta[] = [];
  const profile: Array<ColumnProfileStat[]> = [];
  let totalRows = 0;

  for (const t of tables) {
    // PII 脱敏（保留原值参与统计但不落盘原始明文）
    const maskedRows = t.rows.map((r) => {
      const rec: Record<string, string> = {};
      t.headers.forEach((h, i) => {
        rec[h] = r[i] ?? '';
      });
      const masked = maskRowPii(rec);
      t.headers.forEach((h) => {
        if (rec[h] !== masked[h]) piiColumns.add(h);
      });
      return t.headers.map((h) => masked[h]);
    });
    t.rows = maskedRows;
    t.rowCount = t.rows.length;
    totalRows += t.rowCount;

    const inferred: Record<string, InferredColumn> = {};
    t.headers.forEach((h, idx) => {
      const values = t.rows.map((r) => r[idx] ?? '');
      inferred[h] = {
        name: h,
        dataType: inferColumnType(values),
        nullable: values.some((v) => v === ''),
        comment: '',
      };
    });
    columns.push(inferred);
    schema.push(buildSchemaFromTable(t, id));
    profile.push(profileSampleColumns(t.headers, t.rows));
  }

  if (totalRows === 0) warnings.push('文件没有数据行，仅导入了表头');
  if (piiColumns.size > 0) {
    warnings.push(`已自动脱敏 ${piiColumns.size} 个敏感列：${Array.from(piiColumns).join('、')}`);
  }

  const dataset: FileDataset = {
    id,
    fileName,
    format: input.format,
    uploadedAt: new Date().toISOString(),
    tables,
    columns,
    schema,
    profile,
    piiColumns: Array.from(piiColumns),
    warnings,
    rowCount: totalRows,
  };

  registerFileDataset(dataset);
  return { ok: true, dataset };
}

/* ----------------------------- 数据集存储 ----------------------------- */

const DATASET_GLOBAL_KEY = '__askdata_file_datasets__';
const DATASET_FILE = 'file-datasets.json';

interface DatasetStore {
  datasets: Map<string, FileDataset>;
}

function getDatasetStore(): DatasetStore {
  const g = globalThis as unknown as Record<string, DatasetStore | undefined>;
  if (!g[DATASET_GLOBAL_KEY]) {
    g[DATASET_GLOBAL_KEY] = { datasets: new Map() };
    if (process.env.ASKDATA_PERSIST !== 'off') {
      const saved = readJsonFile<{ datasets?: FileDataset[] }>({ fileName: DATASET_FILE });
      for (const d of saved?.datasets || []) {
        if (d && d.id && Array.isArray(d.tables)) {
          g[DATASET_GLOBAL_KEY]!.datasets.set(d.id, d);
        }
      }
    }
  }
  return g[DATASET_GLOBAL_KEY]!;
}

function persistDatasets(): void {
  if (process.env.ASKDATA_PERSIST === 'off') return;
  writeJsonFile(
    { fileName: DATASET_FILE },
    { version: 1, savedAt: new Date().toISOString(), datasets: Array.from(getDatasetStore().datasets.values()) }
  );
}

export function registerFileDataset(dataset: FileDataset): void {
  getDatasetStore().datasets.set(dataset.id, dataset);
  persistDatasets();
}

export function getFileDataset(id: string): FileDataset | undefined {
  return getDatasetStore().datasets.get(id);
}

export function listFileDatasets(): FileDataset[] {
  return Array.from(getDatasetStore().datasets.values());
}

export function deleteFileDataset(id: string): boolean {
  const deleted = getDatasetStore().datasets.delete(id);
  if (deleted) persistDatasets();
  return deleted;
}

export function clearFileDatasets(): void {
  getDatasetStore().datasets.clear();
  persistDatasets();
}

/* ----------------------------- Excel 解析 ----------------------------- */

/**
 * 解析 Excel（.xlsx / .xls）：逐个工作表读取为字符串矩阵，首行作为表头。
 * 只保留非空工作表；单表行数超过 MAX_FILE_ROWS 时截断并标记。
 */
export async function parseWorkbook(buffer: ArrayBuffer, fileName: string): Promise<ParsedTable[]> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(buffer, { type: 'array', cellDates: true, cellNF: false, raw: false });
  const tables: ParsedTable[] = [];
  for (const sheetName of wb.SheetNames.slice(0, MAX_SHEETS)) {
    const sheet = wb.Sheets[sheetName];
    if (!sheet) continue;
    const matrix = XLSX.utils.sheet_to_json<string[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    });
    const nonEmpty = (matrix as unknown as string[][]).filter(
      (row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim() !== '')
    );
    if (nonEmpty.length === 0) continue;
    const headers = (nonEmpty[0] || []).map((c) => String(c ?? '').trim());
    const dataRows = nonEmpty.slice(1).map((row) => headers.map((_, i) => String(row[i] ?? '').trim()));
    const truncated = dataRows.length > MAX_FILE_ROWS;
    const rows = truncated ? dataRows.slice(0, MAX_FILE_ROWS) : dataRows;
    tables.push({
      name: sheetName || fileName.replace(/\.(xlsx|xls)$/i, ''),
      headers,
      rows,
      rowCount: rows.length,
      truncated,
    });
  }
  return tables;
}

/** 解析 CSV / TSV 文本为单个表（首行表头，自动识别分隔符） */
export function parseDelimitedFile(text: string, fileName: string): ParsedTable {
  const firstLine = text.split(/\r?\n/)[0] || '';
  const delimiter = firstLine.includes('\t') ? '\t' : firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';
  const matrix = parseDelimited(text, delimiter);
  const headers = (matrix[0] || []).map((c) => c.trim());
  const dataRows = matrix.slice(1).map((row) => headers.map((_, i) => (row[i] ?? '').trim()));
  const truncated = dataRows.length > MAX_FILE_ROWS;
  const rows = truncated ? dataRows.slice(0, MAX_FILE_ROWS) : dataRows;
  return {
    name: fileName.replace(/\.(csv|tsv|txt)$/i, '') || 'uploaded',
    headers,
    rows,
    rowCount: rows.length,
    truncated,
  };
}

/** 生成内置双工作表 CRM 示例 .xlsx（含脱敏测试列），供前端一键体验 */
export async function buildSampleWorkbookBase64(): Promise<string> {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  const oppSheet = XLSX.utils.json_to_sheet([
    { opp_id: 'EX-001', region_code: 'CN_EAST', channel_name: '行业峰会', amount_cny: 128000, is_won: 1, contact_phone: '13812345678' },
    { opp_id: 'EX-002', region_code: 'CN_EAST', channel_name: '信息流投放', amount_cny: 64000, is_won: 0, contact_phone: '13987654321' },
    { opp_id: 'EX-003', region_code: 'CN_SOUTH', channel_name: '老客转介绍', amount_cny: 210000, is_won: 1, contact_phone: '13711223344' },
    { opp_id: 'EX-004', region_code: 'CN_NORTH', channel_name: '官网自然流量', amount_cny: 95000, is_won: 0, contact_phone: '13655667788' },
  ]);
  const channelSheet = XLSX.utils.json_to_sheet([
    { channel_name: '行业峰会', monthly_budget: 80000, lead_count: 68, contact_email: 'mkt_summit@example.cn' },
    { channel_name: '老客转介绍', monthly_budget: 20000, lead_count: 54, contact_email: 'mkt_ref@example.cn' },
    { channel_name: '信息流投放', monthly_budget: 150000, lead_count: 342, contact_email: 'mkt_feed@example.cn' },
  ]);
  XLSX.utils.book_append_sheet(wb, oppSheet, 'opp_sample');
  XLSX.utils.book_append_sheet(wb, channelSheet, 'channel_budget');
  const out = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  return Buffer.from(out).toString('base64');
}
