import { NextResponse } from 'next/server';
import type { Role } from '@/types/askdata';
import {
  generateExecutiveReport,
  type ReportFormat,
  type ReportTemplate,
} from '@/lib/reportExporter';

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      template?: ReportTemplate;
      format?: ReportFormat;
      role?: Role;
    };
    const report = generateExecutiveReport({
      template: body.template,
      format: body.format,
      role: body.role,
    });
    return NextResponse.json({ ok: true, report });
  } catch {
    return NextResponse.json({ ok: false, error: '报告生成失败' }, { status: 400 });
  }
}
