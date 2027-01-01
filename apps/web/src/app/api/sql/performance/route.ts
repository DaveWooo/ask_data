import { NextResponse } from 'next/server';
import { analyzeSqlPerformance } from '@/lib/sqlPerformance';

/** POST /api/sql/performance —— 只读 SQL 的静态性能分析（不连接数据库） */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { sql?: string };
    const report = analyzeSqlPerformance(body.sql || '');
    return NextResponse.json(report, { status: report.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, error: 'SQL 性能分析请求参数无效' }, { status: 400 });
  }
}
