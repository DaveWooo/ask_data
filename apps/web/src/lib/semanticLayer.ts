import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { isMetricVisibleToRole } from '@/data/seed';
import type { MetricItem, MetricStatus, Role } from '@/types/askdata';
import { transpileSqlDialects } from '@/lib/securityGateway';

interface YamlMetricEntry {
  code: string;
  name: string;
  owner?: string;
  business_definition: string;
  logical_sql: string;
  release_defaults?: {
    status?: MetricStatus;
    visible_to_management?: boolean;
    visible_to_execution?: boolean;
  };
}

interface YamlModelFile {
  model: string;
  source_table: string;
  description?: string;
  metrics?: YamlMetricEntry[];
}

interface YamlGlossaryFile {
  synonyms?: Record<string, string>;
  enums?: Record<string, Record<string, string>>;
}

export interface SemanticRepository {
  dir: string;
  models: string[];
  metrics: MetricItem[];
  synonyms: Record<string, string>;
  enums: Record<string, Record<string, string>>;
}

export function resolveSemanticDir(customDir?: string): string {
  const candidates = [
    customDir,
    path.resolve(process.cwd(), 'semantic_models/crm'),
    path.resolve(process.cwd(), '../../semantic_models/crm'),
  ].filter(Boolean) as string[];

  for (const dir of candidates) {
    if (fs.existsSync(dir) && fs.statSync(dir).isDirectory()) {
      return dir;
    }
  }
  throw new Error(`未找到 semantic_models/crm 目录（已检查：${candidates.join(', ')}）`);
}

export function loadSemanticRepository(customDir?: string): SemanticRepository {
  const dir = resolveSemanticDir(customDir);
  const files = fs
    .readdirSync(/*turbopackIgnore: true*/ dir)
    .filter((f) => /\.ya?ml$/i.test(f))
    .sort();

  const models: string[] = [];
  const metrics: MetricItem[] = [];
  let synonyms: Record<string, string> = {};
  let enums: Record<string, Record<string, string>> = {};

  for (const file of files) {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ dir, file), 'utf8');
    const parsed = YAML.parse(raw) as Partial<YamlModelFile & YamlGlossaryFile>;

    if (file === 'glossary.yaml' || file === 'glossary.yml') {
      synonyms = parsed.synonyms || {};
      enums = parsed.enums || {};
      continue;
    }

    if (!parsed || !parsed.model) continue;
    models.push(parsed.model);

    for (const entry of parsed.metrics || []) {
      const transpiled = transpileSqlDialects(entry.logical_sql, 'tsql', { role: 'analyst' });
      const sqls = transpiled.ok
        ? transpiled.dialects
        : {
            tsql: entry.logical_sql,
            mysql: entry.logical_sql,
            databricks: entry.logical_sql,
          };

      const status: MetricStatus = entry.release_defaults?.status || 'draft';
      const mgmtOpen = status === 'published' && Boolean(entry.release_defaults?.visible_to_management);
      const execOpen = status === 'published' && Boolean(entry.release_defaults?.visible_to_execution);

      metrics.push({
        id: `m_yaml_${entry.code}`,
        code: entry.code,
        name: entry.name,
        domain: parsed.model,
        status,
        mgmtOpen,
        execOpen,
        owner: entry.owner || '林致远',
        updatedAt: '2026-12-30 YAML 同步',
        definition: entry.business_definition,
        sqls,
        audit: [
          {
            time: '2026-12-30',
            actor: 'GitOps YAML 同步器',
            action: '从语义仓库导入',
            note: `来源文件 semantic_models/crm/${file}`,
          },
        ],
      });
    }
  }

  return { dir, models, metrics, synonyms, enums };
}

export function mergeYamlWithCatalog(
  existing: MetricItem[],
  fromYaml: MetricItem[]
): { metrics: MetricItem[]; addedCount: number; totalCount: number } {
  const existingCodes = new Set(existing.map((m) => m.code));
  const newItems = fromYaml.filter((m) => !existingCodes.has(m.code));
  const merged = [...existing, ...newItems];
  return {
    metrics: merged,
    addedCount: newItems.length,
    totalCount: merged.length,
  };
}

export function resolveMetricForQuestion(
  question: string,
  metrics: MetricItem[],
  role: Role,
  synonymMap: Record<string, string> = {}
): { metric: MetricItem | undefined; matchedTerm: string | null; isAuthorized: boolean } {
  const q = (question || '').trim();
  const qLower = q.toLowerCase();

  let matched: MetricItem | undefined;
  let matchedTerm: string | null = null;

  // 1. Check synonym map (longest phrase first for specificity)
  const synEntries = Object.entries(synonymMap).sort((a, b) => b[0].length - a[0].length);
  for (const [term, code] of synEntries) {
    if (qLower.includes(term.toLowerCase())) {
      const candidate = metrics.find((m) => m.code === code);
      if (candidate) {
        matched = candidate;
        matchedTerm = term;
        break;
      }
    }
  }

  // 2. Fallback to exact metric name or code substring match
  if (!matched) {
    for (const m of metrics) {
      if (q.includes(m.name) || qLower.includes(m.code.toLowerCase())) {
        matched = m;
        matchedTerm = m.name;
        break;
      }
    }
  }

  // 3. Default to opp_win_rate or first metric
  if (!matched) {
    matched = metrics.find((m) => m.code === 'opp_win_rate') || metrics[0];
    matchedTerm = null;
  }

  const isAuthorized = isMetricVisibleToRole(matched, role);
  return { metric: matched, matchedTerm, isAuthorized };
}

export function serializeCatalogToYaml(metrics: MetricItem[]): string {
  const grouped: Record<string, Array<Record<string, unknown>>> = {};
  for (const m of metrics) {
    if (!grouped[m.domain]) grouped[m.domain] = [];
    grouped[m.domain].push({
      code: m.code,
      name: m.name,
      owner: m.owner,
      business_definition: m.definition,
      release_defaults: {
        status: m.status,
        visible_to_management: m.mgmtOpen,
        visible_to_execution: m.execOpen,
      },
      dialect_sql: {
        tsql: m.sqls.tsql,
        mysql: m.sqls.mysql,
        databricks: m.sqls.databricks,
      },
    });
  }

  return YAML.stringify({
    version: '1.0',
    exported_at: '2026-12-30',
    domains: grouped,
  });
}
