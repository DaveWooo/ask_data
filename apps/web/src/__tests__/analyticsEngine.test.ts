import { describe, expect, it } from 'vitest';
import {
  analyzeUploadedCsv,
  decomposeMetricChange,
  detectFunnelBottlenecks,
  forecastPipelineRevenue,
} from '@/lib/analyticsEngine';

describe('analyticsEngine', () => {
  it('satisfies exact Shapley Mix-Rate decomposition sum identity', () => {
    const res = decomposeMetricChange();
    const sumContrib = res.drivers.reduce((s, d) => s + d.contributionPt, 0);
    expect(res.zeroRawRowsExposed).toBe(true);
    expect(Math.abs(sumContrib - res.totalDeltaPt)).toBeLessThan(1e-6);
    expect(res.waterfallSteps[0].type).toBe('base');
    expect(res.waterfallSteps[res.waterfallSteps.length - 1].type).toBe('end');
    expect(res.drivers.length).toBeGreaterThanOrEqual(4);
  });

  it('detects the worst sales funnel bottleneck and emits P0/P1/P2 actions', () => {
    const res = detectFunnelBottlenecks();
    expect(res.bottleneckStage).toContain('商务谈判');
    expect(res.stages.some((s) => s.isBottleneck)).toBe(true);
    expect(res.recommendations.map((r) => r.level)).toEqual(['P0', 'P1', 'P2']);
  });

  it('computes OLS revenue forecasts with valid monotonic 80% confidence intervals', () => {
    const res = forecastPipelineRevenue(undefined, 4);
    expect(res.forecasts.length).toBe(4);
    expect(res.confidenceLevel).toBe('80%');
    for (const f of res.forecasts) {
      expect(f.lower).toBeLessThanOrEqual(f.point);
      expect(f.point).toBeLessThanOrEqual(f.upper);
    }
    expect(res.slope).toBeGreaterThan(0);
  });

  it('parses uploaded CSV, auto-masks PII columns, and computes numeric summaries', () => {
    const csv = [
      'lead_id,contact_name,contact_phone,contact_email,channel_name,ad_cost',
      'L1,"王建国,经理",13812345678,wangjg@acme.cn,行业峰会,420',
      'L2,李晨,13987654321,lichen@beta.cn,信息流投放,980',
    ].join('\n');

    const res = analyzeUploadedCsv(`\uFEFF${csv}`);
    expect(res.zeroRawPiiExposed).toBe(true);
    expect(res.rowCount).toBe(2);
    expect(res.piiMaskedColumns).toEqual(
      expect.arrayContaining(['contact_name', 'contact_phone', 'contact_email'])
    );
    expect(res.maskedPreviewRows[0].contact_phone).toBe('138****5678');
    expect(res.maskedPreviewRows[0].contact_email).toBe('w***g@acme.cn');
    expect(res.maskedPreviewRows[1].contact_phone).toBe('139****4321');

    const costSummary = res.numericSummaries.find((s) => s.column === 'ad_cost');
    expect(costSummary).toEqual({
      column: 'ad_cost',
      count: 2,
      sum: 1400,
      mean: 700,
      min: 420,
      max: 980,
    });
  });
});
