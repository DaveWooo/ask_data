/**
 * 服务端内存训练集（Golden SQL 样本）与 AI Value Index 存储。
 *
 * 对齐 AskTable：
 * - 训练集是「问题 + 正确 SQL」的示例，供 NL2SQL 检索参考（few-shot）。
 * - 保存时校验：只读、禁用 SELECT *、表名必须带 schema、同数据源内问题不重复。
 * - AI 索引把字段的去重值建成索引，让问题里的简称/口语匹配到实际存储值；
 *   只对字符串字段开启，单字段去重数有上限。
 *
 * 说明：当前为进程内存存储（与 connectionStore 一致），生产环境可替换为数据库持久化。
 */

import { validateNoSelectStar, validateReadOnlySql, validateTableAndColumnPolicy } from '@/lib/securityGateway';
import { readJsonFile, writeJsonFile } from '@/lib/persistence';

const TRAINING_FILE = 'training.json';
const VALUE_INDEX_FILE = 'value-index.json';

export interface TrainingSample {
  id: string;
  dataset: string;
  question: string;
  sql: string;
  dialect: 'tsql' | 'mysql' | 'databricks';
  enabled: boolean;
  createdAt: string;
  source: 'manual' | 'feedback';
}

export interface ValueIndexEntry {
  dataset: string;
  table: string;
  column: string;
  totalRows: number;
  indexedValues: number;
  distinctCount: number;
  values: string[];
  builtAt: string;
}

interface StoreState {
  training: Map<string, TrainingSample>;
  valueIndex: Map<string, ValueIndexEntry>;
  counter: number;
}

const GLOBAL_KEY = '__askdata_semantic_store__';

function getStore(): StoreState {
  const g = globalThis as unknown as Record<string, StoreState | undefined>;
  if (!g[GLOBAL_KEY]) {
    g[GLOBAL_KEY] = { training: new Map(), valueIndex: new Map(), counter: 0 };
    hydrateSemanticFromDisk(g[GLOBAL_KEY]!);
  }
  return g[GLOBAL_KEY]!;
}

function hydrateSemanticFromDisk(store: StoreState): void {
  if (process.env.ASKDATA_PERSIST === 'off') return;
  const training = readJsonFile<{ samples?: TrainingSample[] }>({ fileName: TRAINING_FILE });
  if (training && Array.isArray(training.samples)) {
    for (const s of training.samples) {
      if (s && s.id && s.question && s.sql && s.dataset) store.training.set(s.id, s);
    }
  }
  const valueIndex = readJsonFile<{ indexes?: ValueIndexEntry[] }>({ fileName: VALUE_INDEX_FILE });
  if (valueIndex && Array.isArray(valueIndex.indexes)) {
    for (const e of valueIndex.indexes) {
      if (e && e.dataset && e.table && e.column) {
        store.valueIndex.set(`${e.dataset}::${e.table}::${e.column}`, e);
      }
    }
  }
}

function persistTraining(): boolean {
  if (process.env.ASKDATA_PERSIST === 'off') return false;
  return writeJsonFile(
    { fileName: TRAINING_FILE },
    { version: 1, savedAt: new Date().toISOString(), samples: Array.from(getStore().training.values()) }
  );
}

function persistValueIndex(): boolean {
  if (process.env.ASKDATA_PERSIST === 'off') return false;
  return writeJsonFile(
    { fileName: VALUE_INDEX_FILE },
    { version: 1, savedAt: new Date().toISOString(), indexes: Array.from(getStore().valueIndex.values()) }
  );
}

export function clearSemanticStore(): void {
  const store = getStore();
  store.training.clear();
  store.valueIndex.clear();
  store.counter = 0;
  persistTraining();
  persistValueIndex();
}

/* ---------------------------- 训练集 ---------------------------- */

export interface TrainingValidationOk {
  ok: true;
  sample: TrainingSample;
}
export interface TrainingValidationFail {
  ok: false;
  code: string;
  error: string;
}

export const MAX_TRAINING_PER_SOURCE = 200;

/** 纯校验，不写入；写入请用 addTrainingSample */
export function validateTrainingSample(input: {
  dataset: string;
  question: string;
  sql: string;
  dialect?: string;
  source?: 'manual' | 'feedback';
  enabled?: boolean;
}): TrainingValidationOk | TrainingValidationFail {
  return checkTrainingSample(input);
}

/** 只做校验（不写入），供保存前预检与批量导入使用 */
export function checkTrainingSample(input: {
  dataset: string;
  question: string;
  sql: string;
  dialect?: string;
  source?: 'manual' | 'feedback';
  enabled?: boolean;
}): TrainingValidationOk | TrainingValidationFail {
  const dataset = (input.dataset || '').trim();
  const question = (input.question || '').trim();
  const sql = (input.sql || '').trim();
  if (!dataset) return { ok: false, code: 'EMPTY_DATASET', error: '缺少所属数据源标识' };
  if (!question) return { ok: false, code: 'EMPTY_QUESTION', error: '问题描述不能为空' };

  const readOnly = validateReadOnlySql(sql);
  if (!readOnly.ok) {
    return { ok: false, code: readOnly.code || 'INVALID_SQL', error: readOnly.reason || '训练数据只能是只读查询 SQL' };
  }
  const noStar = validateNoSelectStar(sql);
  if (!noStar.ok) {
    return { ok: false, code: noStar.code || 'SELECT_STAR_BLOCKED', error: '训练数据 SQL 不能使用 SELECT *' };
  }
  const qualified = validateTableAndColumnPolicy(sql, 'analyst', { requireSchemaQualified: true });
  if (!qualified.ok) {
    return { ok: false, code: qualified.code || 'TABLE_NOT_QUALIFIED', error: '训练数据 SQL 的表名必须带 schema（如 schema.table）' };
  }

  const store = getStore();
  const existing = Array.from(store.training.values());
  if (existing.length >= MAX_TRAINING_PER_SOURCE * 10) {
    return { ok: false, code: 'TRAINING_LIMIT', error: '训练集数量已达上限' };
  }
  const dup = existing.find(
    (t) => t.dataset === dataset && t.question.trim().toLowerCase() === question.toLowerCase()
  );
  if (dup) {
    return { ok: false, code: 'DUPLICATE_QUESTION', error: '同一数据源中该问题已存在，请修改问题描述' };
  }

  const dialect =
    input.dialect === 'mysql' || input.dialect === 'databricks' ? input.dialect : 'tsql';
  return {
    ok: true,
    sample: {
      id: '',
      dataset,
      question,
      sql,
      dialect,
      enabled: input.enabled !== false,
      createdAt: new Date().toISOString(),
      source: input.source === 'feedback' ? 'feedback' : 'manual',
    },
  };
}

function insertTrainingSample(
  input: Parameters<typeof validateTrainingSample>[0],
  draft: TrainingSample
): TrainingSample {
  const store = getStore();
  store.counter += 1;
  const sample: TrainingSample = {
    ...draft,
    id: `tr_${Date.now().toString(36)}_${store.counter}`,
    question: (input.question || '').trim(),
    sql: (input.sql || '').trim(),
  };
  store.training.set(sample.id, sample);
  persistTraining();
  return sample;
}

export function addTrainingSample(input: Parameters<typeof validateTrainingSample>[0]): TrainingValidationOk | TrainingValidationFail {
  const checked = checkTrainingSample(input);
  if (!checked.ok) return checked;
  return { ok: true, sample: insertTrainingSample(input, checked.sample) };
}

export function listTrainingSamples(dataset?: string): TrainingSample[] {
  const all = Array.from(getStore().training.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return dataset ? all.filter((s) => s.dataset === dataset) : all;
}

export function setTrainingSampleEnabled(id: string, enabled: boolean): TrainingSample | null {
  const store = getStore();
  const item = store.training.get(id);
  if (!item) return null;
  item.enabled = enabled;
  persistTraining();
  return item;
}

export function deleteTrainingSample(id: string): boolean {
  const deleted = getStore().training.delete(id);
  if (deleted) persistTraining();
  return deleted;
}

function tokenizeQuestion(q: string): string[] {
  const text = q.toLowerCase();
  const ascii = text.match(/[a-z0-9_]+/g) || [];
  const chineseRuns = text.match(/[\u4e00-\u9fa5]{2,}/g) || [];
  const bigrams: string[] = [];
  for (const run of chineseRuns) {
    for (let i = 0; i < run.length - 1; i++) bigrams.push(run.slice(i, i + 2));
  }
  return [...ascii, ...bigrams];
}

function similarity(q1: string, q2: string): number {
  const a = new Set(tokenizeQuestion(q1));
  const b = new Set(tokenizeQuestion(q2));
  if (a.size === 0 || b.size === 0) return 0;
  let hit = 0;
  for (const t of a) if (b.has(t)) hit++;
  return hit / Math.max(a.size, b.size);
}

/** 召回与问题最相近的已启用训练样本（few-shot 参考） */
export function recallTrainingSamples(question: string, dataset: string | undefined, limit = 3): TrainingSample[] {
  const pool = listTrainingSamples(dataset).filter((s) => s.enabled);
  return pool
    .map((s) => ({ s, score: similarity(question, s.question) }))
    .filter((x) => x.score > 0.05)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.s);
}

/* ---------------------------- AI Value Index ---------------------------- */

export const MAX_INDEXED_VALUES = 50000;
export const MAX_INDEXED_FIELDS_PER_DATASET = 10;
export const MAX_INDEX_VALUE_LENGTH = 256;

const STRING_TYPE_RE = /char|text|enum|string/i;

export interface ValueIndexInput {
  dataset: string;
  table: string;
  column: string;
  type?: string;
  values: string[];
}

export interface ValueIndexBuildResult {
  ok: boolean;
  code?: string;
  error?: string;
  entry?: ValueIndexEntry;
}

/**
 * 构建字段值索引（对齐 AskTable AI 索引限制）：只索引字符串类型，单值长度 ≤ 256，
 * 去重数量超过 50000 判定失败，单数据源最多 10 个索引字段。
 */
export function buildValueIndexForField(input: ValueIndexInput): ValueIndexBuildResult {
  const { dataset, table, column } = input;
  if (!dataset || !table || !column) {
    return { ok: false, code: 'INVALID_INPUT', error: '缺少数据源、表名或字段名' };
  }
  if (input.type && !STRING_TYPE_RE.test(input.type)) {
    return { ok: false, code: 'UNSUPPORTED_TYPE', error: '仅字符串字段（varchar / char / text）支持 AI 索引' };
  }
  const store = getStore();
  const key = `${dataset}::${table}::${column}`;
  const existing = store.valueIndex.get(key);
  const fieldCountForDataset = Array.from(store.valueIndex.values()).filter(
    (e) => e.dataset === dataset && !(e.table === table && e.column === column)
  ).length;
  if (!existing && fieldCountForDataset >= MAX_INDEXED_FIELDS_PER_DATASET) {
    return { ok: false, code: 'INDEX_FIELD_LIMIT', error: `每个数据源最多为 ${MAX_INDEXED_FIELDS_PER_DATASET} 个字段建立索引` };
  }

  const cleaned = input.values
    .map((v) => (v == null ? '' : String(v)).trim())
    .filter((v) => v !== '' && v.length <= MAX_INDEX_VALUE_LENGTH);
  const distinct = Array.from(new Set(cleaned));
  if (distinct.length > MAX_INDEXED_VALUES) {
    return { ok: false, code: 'INDEX_VALUE_LIMIT', error: `字段去重值超过上限 ${MAX_INDEXED_VALUES}，请换一个取值更少的字段` };
  }

  const entry: ValueIndexEntry = {
    dataset,
    table,
    column,
    totalRows: input.values.length,
    indexedValues: cleaned.length,
    distinctCount: distinct.length,
    values: distinct.slice(0, 2000),
    builtAt: new Date().toISOString(),
  };
  store.valueIndex.set(key, entry);
  persistValueIndex();
  return { ok: true, entry };
}

export function listValueIndexes(dataset?: string): ValueIndexEntry[] {
  const all = Array.from(getStore().valueIndex.values());
  return dataset ? all.filter((e) => e.dataset === dataset) : all;
}

export function getValueIndex(dataset: string, table: string, column: string): ValueIndexEntry | undefined {
  return getStore().valueIndex.get(`${dataset}::${table}::${column}`);
}

export function deleteValueIndex(dataset: string, table: string, column: string): boolean {
  const deleted = getStore().valueIndex.delete(`${dataset}::${table}::${column}`);
  if (deleted) persistValueIndex();
  return deleted;
}

/**
 * 用值索引把问题中的口语/简称映射到库中实际值，返回命中提示（供 NL2SQL 提示词与结果说明使用）。
 */
export function resolveValueIndexHints(
  question: string,
  dataset: string | undefined
): Array<{ table: string; column: string; matched: string[]; stored: string[] }> {
  const q = (question || '').toLowerCase();
  const hints: Array<{ table: string; column: string; matched: string[]; stored: string[] }> = [];
  for (const entry of listValueIndexes(dataset)) {
    const matched = entry.values.filter((v) => q.includes(v.toLowerCase()));
    if (matched.length > 0) {
      hints.push({ table: entry.table, column: entry.column, matched, stored: matched.slice(0, 5) });
    }
  }
  return hints;
}
