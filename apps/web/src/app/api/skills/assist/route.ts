import { NextResponse } from 'next/server';
import {
  OFFICIAL_11_SKILL_TEMPLATES,
  extractSkillFromChat,
  extractSkillFromDashboard,
  polishSkillViaDialog,
} from '@/lib/skillEngine';

export async function GET() {
  return NextResponse.json({
    ok: true,
    templates: OFFICIAL_11_SKILL_TEMPLATES,
  });
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: 'extract_from_chat' | 'extract_from_dashboard' | 'polish_skill';
      chatId?: string;
      agentId?: string;
      question?: string;
      summary?: string;
      template?: 'funnel' | 'roi';
      widgetTitles?: string[];
      skillId?: string;
      instruction?: string;
    };

    if (body.action === 'extract_from_chat') {
      const res = await extractSkillFromChat(body);
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
    if (body.action === 'extract_from_dashboard') {
      const res = await extractSkillFromDashboard(body);
      return NextResponse.json(res);
    }
    if (body.action === 'polish_skill') {
      const res = await polishSkillViaDialog({
        skillId: body.skillId || '',
        instruction: body.instruction || '',
      });
      return NextResponse.json(res, { status: res.ok ? 200 : 400 });
    }
    return NextResponse.json({ ok: false, error: '不支持的技能操作' }, { status: 400 });
  } catch {
    return NextResponse.json({ ok: false, error: '技能操作失败' }, { status: 400 });
  }
}
