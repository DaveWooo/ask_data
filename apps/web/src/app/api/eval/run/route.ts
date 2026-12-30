import { NextResponse } from 'next/server';
import { INITIAL_STATE } from '@/data/seed';
import type { MetricItem } from '@/types/askdata';
import { runBenchmarkSuite } from '@/lib/evalRunner';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { metrics?: MetricItem[] };
    const metrics = Array.isArray(body.metrics) && body.metrics.length > 0 ? body.metrics : INITIAL_STATE.metrics;
    const result = runBenchmarkSuite(metrics);
    return NextResponse.json({ ok: true, ...result });
  } catch {
    return NextResponse.json({ ok: false, error: '评测执行失败' }, { status: 500 });
  }
}
