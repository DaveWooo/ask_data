import { describe, expect, it } from 'vitest';
import YAML from 'yaml';
import { INITIAL_STATE } from '@/data/seed';
import {
  loadSemanticRepository,
  mergeYamlWithCatalog,
  resolveMetricForQuestion,
  serializeCatalogToYaml,
} from '@/lib/semanticLayer';

describe('semanticLayer', () => {
  it('loads all CRM YAML models and glossary synonyms from repository', () => {
    const repo = loadSemanticRepository();
    expect(repo.models).toContain('opp_funnel');
    expect(repo.models).toContain('lead_conversion');
    expect(repo.models).toContain('customer_lifecycle');
    expect(repo.models).toContain('sales_activity');
    expect(repo.metrics.length).toBeGreaterThanOrEqual(15);
    expect(repo.synonyms['成交率']).toBe('opp_win_rate');
    expect(repo.synonyms['获客成本']).toBe('channel_cpl');
    expect(repo.synonyms['NDR']).toBe('net_dollar_retention');
    expect(repo.synonyms['首响']).toBe('avg_first_response_hours');

    const cycleMetric = repo.metrics.find((m) => m.code === 'avg_sales_cycle_days');
    expect(cycleMetric).toBeDefined();
    expect(cycleMetric?.sqls.tsql).toContain('[crm_dw].[dbo].[dws_crm_opp_funnel_wide]');
    expect(cycleMetric?.sqls.databricks).toContain('`crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide`');
  });

  it('merges newly discovered YAML metrics while preserving existing toggle overrides', () => {
    const repo = loadSemanticRepository();
    const customizedExisting = INITIAL_STATE.metrics.map((m) =>
      m.code === 'opp_win_rate' ? { ...m, execOpen: true } : m
    );
    const merged = mergeYamlWithCatalog(customizedExisting, repo.metrics);
    expect(merged.addedCount).toBe(8);
    expect(merged.totalCount).toBe(INITIAL_STATE.metrics.length + 8);

    const winRate = merged.metrics.find((m) => m.code === 'opp_win_rate');
    expect(winRate?.execOpen).toBe(true);
    expect(merged.metrics.some((m) => m.code === 'net_dollar_retention')).toBe(true);
    expect(merged.metrics.some((m) => m.code === 'logo_churn_rate')).toBe(true);
  });

  it('resolves glossary synonyms and enforces Pre-RAG role hard-filtering', () => {
    const repo = loadSemanticRepository();
    const merged = mergeYamlWithCatalog(INITIAL_STATE.metrics, repo.metrics).metrics;

    const r1 = resolveMetricForQuestion('上月成交率是多少？', merged, 'management', repo.synonyms);
    expect(r1.metric?.code).toBe('opp_win_rate');
    expect(r1.matchedTerm).toBe('成交率');
    expect(r1.isAuthorized).toBe(true);

    const r2 = resolveMetricForQuestion('上月成交率是多少？', merged, 'execution', repo.synonyms);
    expect(r2.metric?.code).toBe('opp_win_rate');
    expect(r2.isAuthorized).toBe(false);

    const r3 = resolveMetricForQuestion('各渠道获客成本趋势', merged, 'management', repo.synonyms);
    expect(r3.metric?.code).toBe('channel_cpl');
    expect(r3.isAuthorized).toBe(true);

    const r4 = resolveMetricForQuestion('查看客户 NDR 指标', merged, 'management', repo.synonyms);
    expect(r4.metric?.code).toBe('net_dollar_retention');
    expect(r4.isAuthorized).toBe(true);

    const r5 = resolveMetricForQuestion('销售毛利排行', merged, 'management', repo.synonyms);
    expect(r5.metric?.code).toBe('sales_gross_margin');
    expect(r5.isAuthorized).toBe(false);

    const r6 = resolveMetricForQuestion('销售毛利排行', merged, 'analyst', repo.synonyms);
    expect(r6.isAuthorized).toBe(true);
  });

  it('serializes catalog cleanly into parseable YAML text', () => {
    const yamlText = serializeCatalogToYaml(INITIAL_STATE.metrics);
    const parsed = YAML.parse(yamlText) as { version: string; domains: Record<string, unknown[]> };
    expect(parsed.version).toBe('1.0');
    expect(parsed.domains.opp_funnel.length).toBeGreaterThan(0);
    expect(parsed.domains.lead_conversion.length).toBeGreaterThan(0);
  });
});
