'use client';

import React, { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import {
  ChannelRoiChart,
  DynamicDataChart,
  ForecastChart,
  FunnelChart,
  WaterfallChart,
  WinRateChart,
} from '@/components/Charts';
import type { ChatTurn } from '@/types/askdata';
import { IconLock, IconShield } from '@/components/Icons';

const FALLBACK_WIN_ROWS = [
  ['2026-11', '28.4%', '142', '40', '-4.2 pt'],
  ['2026-10', '32.6%', '151', '49', '-1.4 pt'],
  ['2026-09', '34.0%', '148', '50', '+1.9 pt'],
];

const FALLBACK_ROI_ROWS = [
  ['行业峰会', '¥420', '4.2x', '68', '¥1,180,000'],
  ['老客转介绍', '¥180', '3.8x', '54', '¥890,000'],
  ['信息流投放', '¥980', '0.6x', '342', '¥205,000'],
];

type ShareResponse =
  | { ok: true; kind: 'dashboard'; title: string; note?: string }
  | { ok: true; kind: 'chat'; chat: ChatTurn }
  | { ok: false; code?: string; error?: string };

export default function PublicSharePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { state } = useAskData();
  const [payload, setPayload] = useState<ShareResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/share?id=${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((json: ShareResponse) => {
        if (!cancelled) setPayload(json);
      })
      .catch(() => {
        if (!cancelled) setPayload({ ok: false, error: '无法读取公开分享数据' });
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Client fallback for immediate transition after toggling switch before debounce finishes
  const localEnabled = Boolean(state.publicShareLinks?.[id]);
  const localChat = state.chats.find((c) => c.id === id);
  const effective: ShareResponse | null =
    payload && payload.ok
      ? payload
      : localEnabled
      ? id === 'dashboard'
        ? { ok: true, kind: 'dashboard', title: 'CRM 自动化经营数据看板（只读分享）' }
        : localChat
        ? { ok: true, kind: 'chat', chat: localChat }
        : payload
      : payload;

  if (loading && !localEnabled) {
    return (
      <div className="card" style={{ maxWidth: 680, width: '100%', margin: '48px auto', padding: 28, textAlign: 'center' }}>
        <div style={{ fontSize: 13, color: 'var(--fg-muted)' }}>正在加载公开只读分享内容...</div>
      </div>
    );
  }

  if (!effective || !effective.ok) {
    return (
      <div className="card stack-md" style={{ maxWidth: 560, width: '100%', margin: '64px auto', padding: 28, textAlign: 'center' }}>
        <div className="empty-icon-box" style={{ margin: '0 auto' }}>
          <IconLock size={22} />
        </div>
        <div style={{ fontSize: 16, fontWeight: 600 }}>该公开分享链接未启用或已失效</div>
        <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-muted)', lineHeight: 1.6 }}>
          请联系分享者在 AskData 对话或看板右上角的「分享」面板中重新开启公开只读链接。
        </p>
        <div>
          <Link href="/" className="btn btn-primary">进入 AskData 工作台</Link>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 980, width: '100%', margin: '0 auto', padding: '24px 16px' }} className="stack-lg">
      <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600 }}>
          <IconShield size={16} />
          <span>AskData 只读公开分享 · 已物理剥离底层 SQL 与敏感明文</span>
        </div>
        <Link href="/" className="btn btn-sm">返回工作台</Link>
      </div>

      {effective.kind === 'dashboard' ? (
        <div className="stack-md">
          <div>
            <h1 className="page-title">{effective.title}</h1>
            <p className="page-subtitle">只读经营看板视图，自动隐藏内部 SQL 脚本、数据源凭据与未授权明细</p>
          </div>
          <div className="grid-2">
            <div className="card stack-sm"><div className="section-title">商机赢单率趋势</div><WinRateChart /></div>
            <div className="card stack-sm"><div className="section-title">线索渠道 ROI</div><ChannelRoiChart /></div>
            <div className="card stack-sm"><div className="section-title">销售漏斗阶段转化</div><FunnelChart /></div>
            <div className="card stack-sm"><div className="section-title">Shapley 归因瀑布图</div><WaterfallChart /></div>
          </div>
          <div className="card stack-sm"><div className="section-title">未来 4 周 OLS 收入预测</div><ForecastChart /></div>
        </div>
      ) : (() => {
        const chat = effective.chat;
        const hasServer = Array.isArray(chat.resultColumns) && chat.resultColumns.length > 0;
        const isRoi = chat.chart === 'roi';
        const cols = hasServer
          ? chat.resultColumns!
          : isRoi
          ? ['渠道名称', 'CPL 线索成本', '渠道 ROI', '有效线索数', '归因赢单额']
          : ['统计月份', '商机赢单率', '已关单总量', '赢单数', '环比变化'];
        const rows = hasServer ? chat.resultRows || [] : isRoi ? FALLBACK_ROI_ROWS : FALLBACK_WIN_ROWS;
        const dynRows =
          hasServer && chat.chartSpec
            ? rows.map((r) => {
                const obj: Record<string, unknown> = {};
                cols.forEach((c, i) => {
                  const v = r[i];
                  if (i === 0) obj[c] = v == null ? '' : String(v);
                  else {
                    const num = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[,%¥x]/g, ''));
                    obj[c] = Number.isFinite(num) ? num : v ?? '';
                  }
                });
                return obj;
              })
            : [];
        return (
          <div className="card stack-md" style={{ padding: 24 }}>
            <div>
              <h1 style={{ margin: 0, fontSize: 18, fontWeight: 600 }}>{chat.question}</h1>
              <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 4 }}>
                {chat.latency} · 只读快照（仅展示脱敏聚合结果）
              </div>
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.65 }}>{chat.summary}</div>
            {chat.chartSpec !== null && (
              <div>
                {hasServer && chat.chartSpec && dynRows.length > 0 ? (
                  <DynamicDataChart spec={chat.chartSpec} rows={dynRows} />
                ) : isRoi ? (
                  <ChannelRoiChart />
                ) : (
                  <WinRateChart />
                )}
              </div>
            )}
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>{cols.map((c) => <th key={c} className="mono">{c}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((cell, ci) => (
                        <td key={ci} className={ci > 0 ? 'tabular-nums' : undefined}>
                          {cell == null ? '' : String(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
