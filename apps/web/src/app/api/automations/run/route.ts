import { NextResponse } from 'next/server';
import { runAutomationDryRun } from '@/lib/automationRunner';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      id?: string;
      name?: string;
      kind?: 'schedule' | 'monitor';
      agent?: string;
      identity?: string;
      target?: string;
    };
    const result = runAutomationDryRun({
      id: body.id || 'au_custom',
      name: body.name || '未命名任务',
      kind: body.kind === 'monitor' ? 'monitor' : 'schedule',
      agent: body.agent || 'CRM 漏斗分析专家',
      identity: body.identity || '王总监（管理层数据角色）',
      target: body.target || 'Web 报告中心',
    });
    return NextResponse.json(result);
  } catch {
    return NextResponse.json({ ok: false, error: '自动化试运行参数无效' }, { status: 400 });
  }
}
