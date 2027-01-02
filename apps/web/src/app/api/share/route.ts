import { NextResponse } from 'next/server';
import { INITIAL_STATE } from '@/data/seed';
import { getWorkbenchState } from '@/lib/workbenchStore';
import { stripSensitiveDtoForRole } from '@/lib/securityGateway';

/**
 * 公开只读分享接口（免登录可访问，严格剥离底层 SQL、源表名与调试信息）。
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const id = (url.searchParams.get('id') || '').trim();
  const wb = getWorkbenchState();

  if (!id || !wb.publicShareLinks?.[id]) {
    return NextResponse.json(
      { ok: false, code: 'SHARE_DISABLED', error: '该公开分享链接未开启或已失效' },
      { status: 404 }
    );
  }

  if (id === 'dashboard') {
    return NextResponse.json({
      ok: true,
      kind: 'dashboard',
      title: 'CRM 自动化经营数据看板（只读分享）',
      note: '数据来自脱敏聚合层，已物理剥离底层 SQL 与客户敏感明文',
    });
  }

  const chat = wb.sharedChats?.[id] || INITIAL_STATE.chats.find((c) => c.id === id);
  if (!chat) {
    return NextResponse.json(
      { ok: false, code: 'SHARE_NOT_FOUND', error: '未找到对应的分享内容' },
      { status: 404 }
    );
  }

  const safeChat = stripSensitiveDtoForRole(
    chat as unknown as Record<string, unknown>,
    'execution'
  );
  return NextResponse.json({
    ok: true,
    kind: 'chat',
    chat: safeChat,
  });
}
