import { NextResponse } from 'next/server';
import {
  analyzeUploadedCsv,
  decomposeMetricChange,
  detectFunnelBottlenecks,
  forecastPipelineRevenue,
  type FunnelStageInput,
  type RevenuePoint,
  type SegmentPeriodRecord,
} from '@/lib/analyticsEngine';

interface AnalyticsRunBody {
  operator?: 'attribution' | 'funnel' | 'forecast' | 'csv';
  records?: SegmentPeriodRecord[];
  stages?: FunnelStageInput[];
  history?: RevenuePoint[];
  horizon?: number;
  csvText?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AnalyticsRunBody;
    switch (body.operator) {
      case 'attribution':
        return NextResponse.json({ ok: true, operator: 'attribution', result: decomposeMetricChange(body.records) });
      case 'funnel':
        return NextResponse.json({ ok: true, operator: 'funnel', result: detectFunnelBottlenecks(body.stages) });
      case 'forecast':
        return NextResponse.json({
          ok: true,
          operator: 'forecast',
          result: forecastPipelineRevenue(body.history, body.horizon ?? 4),
        });
      case 'csv':
        if (typeof body.csvText !== 'string' || !body.csvText.trim()) {
          return NextResponse.json({ ok: false, error: 'CSV 内容不能为空' }, { status: 400 });
        }
        return NextResponse.json({ ok: true, operator: 'csv', result: analyzeUploadedCsv(body.csvText) });
      default:
        return NextResponse.json(
          { ok: false, error: '不支持的分析算子，仅支持 attribution / funnel / forecast / csv' },
          { status: 400 }
        );
    }
  } catch {
    return NextResponse.json({ ok: false, error: '分析请求参数无效' }, { status: 400 });
  }
}
