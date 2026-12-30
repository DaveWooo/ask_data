import { NextResponse } from 'next/server';
import { INITIAL_STATE } from '@/data/seed';
import type { AuditLogItem } from '@/types/askdata';
import { exportAuditLogs } from '@/lib/auditAndGolden';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      logs?: AuditLogItem[];
      format?: 'csv' | 'json';
    };
    const logs = Array.isArray(body.logs) && body.logs.length > 0 ? body.logs : INITIAL_STATE.auditLogs;
    const format = body.format === 'json' ? 'json' : 'csv';
    const exported = exportAuditLogs(logs, format);
    return NextResponse.json({ ok: true, exported });
  } catch {
    return NextResponse.json({ ok: false, error: '审计日志导出失败' }, { status: 400 });
  }
}
