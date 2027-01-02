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
import { callPythonAnalytics } from '@/lib/pythonSandboxClient';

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
      case 'attribution': {
        const py = await callPythonAnalytics({
          operator: 'attribution',
          records: body.records?.map((r) => ({
            segment: r.segment,
            won_a: r.wonA,
            total_a: r.totalA,
            won_b: r.wonB,
            total_b: r.totalB,
          })),
        });
        if (py.ok && py.data.result) {
          return NextResponse.json({
            ok: true,
            operator: 'attribution',
            engine: 'fastapi-python',
            result: py.data.result,
          });
        }
        return NextResponse.json({
          ok: true,
          operator: 'attribution',
          engine: 'ts-fallback',
          result: decomposeMetricChange(body.records),
        });
      }
      case 'funnel': {
        const py = await callPythonAnalytics({
          operator: 'funnel',
          stages: body.stages?.map((s) => ({
            stage: s.name,
            count: s.count,
            avg_days: 0,
            target_conv_pct: s.benchmarkStepRatePct ?? 100,
          })),
        });
        if (py.ok && py.data.result) {
          return NextResponse.json({
            ok: true,
            operator: 'funnel',
            engine: 'fastapi-python',
            result: py.data.result,
          });
        }
        return NextResponse.json({
          ok: true,
          operator: 'funnel',
          engine: 'ts-fallback',
          result: detectFunnelBottlenecks(body.stages),
        });
      }
      case 'forecast': {
        const py = await callPythonAnalytics({
          operator: 'forecast',
          history: body.history,
          horizon: body.horizon ?? 4,
        });
        if (py.ok && py.data.result) {
          return NextResponse.json({
            ok: true,
            operator: 'forecast',
            engine: 'fastapi-python',
            result: py.data.result,
          });
        }
        return NextResponse.json({
          ok: true,
          operator: 'forecast',
          engine: 'ts-fallback',
          result: forecastPipelineRevenue(body.history, body.horizon ?? 4),
        });
      }
      case 'csv':
        if (typeof body.csvText !== 'string' || !body.csvText.trim()) {
          return NextResponse.json({ ok: false, error: 'CSV 内容不能为空' }, { status: 400 });
        }
        return NextResponse.json({
          ok: true,
          operator: 'csv',
          engine: 'ts-fallback',
          result: analyzeUploadedCsv(body.csvText),
        });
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
