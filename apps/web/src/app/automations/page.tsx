'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { Switch } from '@/components/Switch';
import { IconArrowUpRight, IconBell, IconBolt, IconClock, IconPlus } from '@/components/Icons';

export default function AutomationsPage() {
  const { state, toggleAutomation, openModal, showToast } = useAskData();
  const [tab, setTab] = useState<'schedule' | 'monitor'>('schedule');
  const list = state.automations.filter((a) => a.kind === tab);
  const [selectedId, setSelectedId] = useState<string>('');
  const [lastRun, setLastRun] = useState<{ id: string; summary: string; triggeredAlert: boolean; latencyMs: number; executedAt: string } | null>(null);
  const active = list.find((a) => a.id === selectedId) || list[0];

  const handleDryRun = async () => {
    if (!active) return;
    try {
      const res = await fetch('/api/automations/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: active.id,
          name: active.name,
          kind: active.kind,
          agent: active.agent,
          identity: active.identity,
          target: active.target,
        }),
      });
      const data = await res.json();
      if (res.ok && data.ok) {
        setLastRun({
          id: active.id,
          summary: data.summary,
          triggeredAlert: Boolean(data.triggeredAlert),
          latencyMs: data.latencyMs,
          executedAt: data.executedAt,
        });
        showToast(data.summary);
      } else {
        showToast('试运行失败，请检查任务配置');
      }
    } catch {
      showToast('自动化执行接口暂不可用');
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">自动化任务与异动监控</h1>
          <p className="page-subtitle">严格按执行身份的数据角色与 RLS 权限运行周期性周报/月报与红灯预警</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'create_automation', data: { kind: tab } })}>
          <IconPlus size={14} />新建{tab === 'schedule' ? '定时任务' : '异动监控'}
        </button>
      </div>

      <div className="tab-bar">
        <button type="button" className={`tab-btn ${tab === 'schedule' ? 'active' : ''}`} onClick={() => { setTab('schedule'); setSelectedId(''); }}>
          <IconClock size={14} />定时任务 ({state.automations.filter((a) => a.kind === 'schedule').length})
        </button>
        <button type="button" className={`tab-btn ${tab === 'monitor' ? 'active' : ''}`} onClick={() => { setTab('monitor'); setSelectedId(''); }}>
          <IconBell size={14} />异动监控 ({state.automations.filter((a) => a.kind === 'monitor').length})
        </button>
      </div>

      <div className="split-master-detail">
        <div className="split-left">
          {list.map((au) => (
            <button
              key={au.id}
              type="button"
              className={`nav-item ${active?.id === au.id ? 'active' : ''}`}
              style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
              onClick={() => setSelectedId(au.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 6 }}>
                <span style={{ fontWeight: 600, color: 'var(--fg)' }}>{au.name}</span>
                <span className={`badge ${au.enabled ? 'badge-success' : ''}`}>{au.enabled ? '运行中' : '已暂停'}</span>
              </div>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{au.cron} · {au.agent}</span>
            </button>
          ))}
        </div>
        <div className="split-right" style={{ justifyContent: 'flex-start', gap: 16 }}>
          {active ? (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{active.name}</h2>
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fg-muted)' }}>{active.desc}</p>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{active.enabled ? '已启用' : '已暂停'}</span>
                  <Switch checked={active.enabled} onChange={() => toggleAutomation(active.id)} />
                </div>
              </div>

              <div className="card" style={{ padding: 0 }}>
                <div className="kv-row">
                  <span style={{ color: 'var(--fg-muted)' }}>执行智能体</span>
                  {(() => {
                    const matchedAgent = state.agents.find((a) => a.name === active.agent);
                    return (
                      <Link href={matchedAgent ? `/agents/${matchedAgent.id}` : '/agents'} className="btn-link" style={{ fontWeight: 600 }}>
                        {active.agent} <IconArrowUpRight size={13} />
                      </Link>
                    );
                  })()}
                </div>
                <div className="kv-row">
                  <span style={{ color: 'var(--fg-muted)' }}>执行周期 / 触发频率</span>
                  <strong>{active.cron}</strong>
                </div>
                <div className="kv-row">
                  <span style={{ color: 'var(--fg-muted)' }}>投递目标</span>
                  <Link href="/dashboard" className="btn-link" style={{ fontWeight: 600 }}>
                    {active.target} <IconArrowUpRight size={13} />
                  </Link>
                </div>
                <div className="kv-row">
                  <span style={{ color: 'var(--fg-muted)' }}>执行身份（决定 RLS 范围）</span>
                  <span className="badge badge-primary">{active.identity}</span>
                </div>
              </div>

              {lastRun && lastRun.id === active.id && (
                <div className={`callout ${lastRun.triggeredAlert ? 'callout-warning' : 'callout-success'}`}>
                  <div style={{ fontWeight: 600 }}>最近试运行结果（{lastRun.executedAt} · {lastRun.latencyMs}ms）</div>
                  <div style={{ marginTop: 4 }}>{lastRun.summary}</div>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => void handleDryRun()}
                >
                  <IconBolt size={14} />立即触发试运行
                </button>
              </div>
            </>
          ) : (
            <div className="empty-state">暂无任务</div>
          )}
        </div>
      </div>
    </div>
  );
}
