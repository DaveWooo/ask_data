import { maskRowPii } from '@/lib/securityGateway';

export interface SegmentPeriodRecord {
  segment: string;
  wonA: number;
  totalA: number;
  wonB: number;
  totalB: number;
}

export interface AttributionDriver {
  segment: string;
  mixEffectPt: number;
  rateEffectPt: number;
  contributionPt: number;
  rateAPct: number;
  rateBPct: number;
}

export interface AttributionResult {
  rateAPct: number;
  rateBPct: number;
  totalDeltaPt: number;
  drivers: AttributionDriver[];
  waterfallSteps: Array<{ label: string; value: number; base: number; type: 'base' | 'up' | 'down' | 'end' }>;
  zeroRawRowsExposed: true;
}

export interface FunnelStageInput {
  name: string;
  count: number;
  benchmarkStepRatePct?: number;
}

export interface FunnelAnalysisResult {
  stages: Array<{
    name: string;
    count: number;
    cumulativeRatePct: number;
    stepRatePct: number;
    deltaPt: number;
    isBottleneck: boolean;
  }>;
  bottleneckStage: string;
  recommendations: Array<{ level: 'P0' | 'P1' | 'P2'; text: string }>;
}

export interface RevenuePoint {
  label: string;
  actual: number;
}

export interface ForecastResult {
  history: RevenuePoint[];
  forecasts: Array<{ label: string; point: number; lower: number; upper: number }>;
  slope: number;
  intercept: number;
  confidenceLevel: '80%';
}

export interface NumericSummary {
  column: string;
  count: number;
  sum: number;
  mean: number;
  min: number;
  max: number;
}

export interface CsvAnalysisResult {
  headers: string[];
  rowCount: number;
  maskedPreviewRows: Array<Record<string, string>>;
  piiMaskedColumns: string[];
  numericSummaries: NumericSummary[];
  zeroRawPiiExposed: true;
}

export const DEFAULT_ATTRIBUTION_RECORDS: SegmentPeriodRecord[] = [
  { segment: '信息流投放', wonA: 10, totalA: 42, wonB: 7, totalB: 54 },
  { segment: '直销二部谈判', wonA: 12, totalA: 34, wonB: 6, totalB: 28 },
  { segment: '老客转介绍', wonA: 11, totalA: 24, wonB: 12, totalB: 23 },
  { segment: '行业峰会', wonA: 9, totalA: 25, wonB: 9, totalB: 20 },
  { segment: '官网自然流量', wonA: 7, totalA: 26, wonB: 6, totalB: 17 },
];

export const DEFAULT_FUNNEL_STAGES: FunnelStageInput[] = [
  { name: '初步接触 (Discovery)', count: 492, benchmarkStepRatePct: 100 },
  { name: '需求确认 (Qualified)', count: 316, benchmarkStepRatePct: 62.8 },
  { name: '方案报价 (Proposal)', count: 206, benchmarkStepRatePct: 67.3 },
  { name: '商务谈判 (Negotiation)', count: 142, benchmarkStepRatePct: 73.7 },
  { name: '已赢单 (Closed Won)', count: 40, benchmarkStepRatePct: 32.4 },
];

export const DEFAULT_REVENUE_HISTORY: RevenuePoint[] = [
  { label: 'W45', actual: 290 },
  { label: 'W46', actual: 312 },
  { label: 'W47', actual: 305 },
  { label: 'W48', actual: 326 },
];

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * Exact Shapley / Midpoint Mix-Rate Decomposition.
 * Guarantees sum(driver.contributionPt) === totalDeltaPt up to floating-point precision.
 */
export function decomposeMetricChange(
  records: SegmentPeriodRecord[] = DEFAULT_ATTRIBUTION_RECORDS
): AttributionResult {
  const totalA = records.reduce((s, r) => s + r.totalA, 0);
  const totalB = records.reduce((s, r) => s + r.totalB, 0);
  const wonA = records.reduce((s, r) => s + r.wonA, 0);
  const wonB = records.reduce((s, r) => s + r.wonB, 0);

  const RA = totalA > 0 ? wonA / totalA : 0;
  const RB = totalB > 0 ? wonB / totalB : 0;
  const totalDeltaPt = 100 * (RB - RA);

  const drivers: AttributionDriver[] = records
    .map((r) => {
      const wA = totalA > 0 ? r.totalA / totalA : 0;
      const wB = totalB > 0 ? r.totalB / totalB : 0;
      const rA = r.totalA > 0 ? r.wonA / r.totalA : 0;
      const rB = r.totalB > 0 ? r.wonB / r.totalB : 0;

      const mixEffectPt = 100 * (wB - wA) * ((rA + rB - (RA + RB)) / 2);
      const rateEffectPt = 100 * ((wA + wB) / 2) * (rB - rA);
      const contributionPt = mixEffectPt + rateEffectPt;

      return {
        segment: r.segment,
        mixEffectPt,
        rateEffectPt,
        contributionPt,
        rateAPct: round2(rA * 100),
        rateBPct: round2(rB * 100),
      };
    })
    .sort((a, b) => Math.abs(b.contributionPt) - Math.abs(a.contributionPt));

  let running = RA * 100;
  const waterfallSteps: AttributionResult['waterfallSteps'] = [
    { label: '基准期', value: round2(running), base: 0, type: 'base' },
  ];
  for (const d of drivers) {
    const next = running + d.contributionPt;
    waterfallSteps.push({
      label: d.segment,
      value: round2(d.contributionPt),
      base: round2(Math.min(running, next)),
      type: d.contributionPt >= 0 ? 'up' : 'down',
    });
    running = next;
  }
  waterfallSteps.push({ label: '本期实际', value: round2(RB * 100), base: 0, type: 'end' });

  return {
    rateAPct: round2(RA * 100),
    rateBPct: round2(RB * 100),
    totalDeltaPt,
    drivers,
    waterfallSteps,
    zeroRawRowsExposed: true,
  };
}

export function detectFunnelBottlenecks(
  input: FunnelStageInput[] = DEFAULT_FUNNEL_STAGES
): FunnelAnalysisResult {
  const topCount = input[0]?.count || 1;
  let worstDelta = Infinity;
  let bottleneckStage = input[0]?.name || '';

  const stages = input.map((st, idx) => {
    const prevCount = idx === 0 ? st.count : input[idx - 1].count || 1;
    const cumulativeRatePct = round2((st.count / topCount) * 100);
    const stepRatePct = idx === 0 ? 100 : round2((st.count / prevCount) * 100);
    const benchmark = st.benchmarkStepRatePct ?? stepRatePct;
    const deltaPt = idx === 0 ? 0 : round2(stepRatePct - benchmark);

    if (idx > 0 && deltaPt < worstDelta) {
      worstDelta = deltaPt;
      bottleneckStage = st.name;
    }

    return {
      name: st.name,
      count: st.count,
      cumulativeRatePct,
      stepRatePct,
      deltaPt,
      isBottleneck: false,
    };
  });

  for (const s of stages) {
    if (s.name === bottleneckStage) {
      s.isBottleneck = true;
      break;
    }
  }

  const recommendations: FunnelAnalysisResult['recommendations'] = [
    {
      level: 'P0',
      text: `优先排查漏斗最大瓶颈「${bottleneckStage}」（相对标杆偏差 ${worstDelta === Infinity ? 0 : worstDelta} pt），督办停滞超过 14 天的 A/B 级商机。`,
    },
    {
      level: 'P1',
      text: '对低转化来源渠道（如信息流 ROI < 1.0x）收紧线索准入规则，并将预算向峰会与转介绍倾斜。',
    },
    {
      level: 'P2',
      text: '沉淀高赢单率团队在报价与商务谈判阶段的成功话术，形成标准化跟进 checklist。',
    },
  ];

  return { stages, bottleneckStage, recommendations };
}

export function forecastPipelineRevenue(
  history: RevenuePoint[] = DEFAULT_REVENUE_HISTORY,
  horizon = 4
): ForecastResult {
  const n = history.length;
  if (n === 0) {
    return { history: [], forecasts: [], slope: 0, intercept: 0, confidenceLevel: '80%' };
  }

  const xs = history.map((_, i) => i + 1);
  const ys = history.map((h) => h.actual);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;

  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - meanX) * (ys[i] - meanY);
    den += (xs[i] - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;

  const residuals = ys.map((y, i) => y - (intercept + slope * xs[i]));
  const sse = residuals.reduce((s, r) => s + r * r, 0);
  const stdErr = n > 2 ? Math.sqrt(sse / (n - 2)) : Math.max(10, Math.abs(meanY) * 0.05);
  const z80 = 1.2816;

  const lastLabel = history[n - 1].label;
  const weekMatch = lastLabel.match(/^W(\d+)$/i);
  const baseWeekNum = weekMatch ? Number(weekMatch[1]) : n;

  const forecasts = Array.from({ length: Math.max(1, horizon) }, (_, k) => {
    const t = n + k + 1;
    const point = intercept + slope * t;
    const margin = z80 * stdErr * Math.sqrt(1 + (k + 1) * 0.25);
    return {
      label: weekMatch ? `W${baseWeekNum + k + 1}*` : `T+${k + 1}*`,
      point: round2(point),
      lower: round2(Math.max(0, point - margin)),
      upper: round2(point + margin),
    };
  });

  return {
    history,
    forecasts,
    slope: round2(slope),
    intercept: round2(intercept),
    confidenceLevel: '80%',
  };
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

export function analyzeUploadedCsv(csvText: string): CsvAnalysisResult {
  const cleaned = (csvText || '').replace(/^\uFEFF/, '').trim();
  if (!cleaned) {
    return {
      headers: [],
      rowCount: 0,
      maskedPreviewRows: [],
      piiMaskedColumns: [],
      numericSummaries: [],
      zeroRawPiiExposed: true,
    };
  }

  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const headers = parseCsvLine(lines[0]);
  const rawRows: Array<Record<string, string>> = lines.slice(1).map((line) => {
    const vals = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => {
      row[h] = vals[i] ?? '';
    });
    return row;
  });

  const piiMaskedColumns = headers.filter((h) =>
    /phone|mobile|手机|电话|email|邮箱|contact_name|联系人|姓名/i.test(h)
  );

  const maskedPreviewRows = rawRows.slice(0, 20).map((r) => maskRowPii(r));

  const numericSummaries: NumericSummary[] = [];
  for (const h of headers) {
    if (piiMaskedColumns.includes(h)) continue;
    const nums = rawRows
      .map((r) => r[h].replace(/[¥,\s]/g, ''))
      .filter((s) => s !== '' && /^-?\d+(\.\d+)?$/.test(s))
      .map(Number);
    if (nums.length > 0 && nums.length >= rawRows.length * 0.6) {
      const sum = nums.reduce((a, b) => a + b, 0);
      numericSummaries.push({
        column: h,
        count: nums.length,
        sum: round2(sum),
        mean: round2(sum / nums.length),
        min: round2(Math.min(...nums)),
        max: round2(Math.max(...nums)),
      });
    }
  }

  return {
    headers,
    rowCount: rawRows.length,
    maskedPreviewRows,
    piiMaskedColumns,
    numericSummaries,
    zeroRawPiiExposed: true,
  };
}
