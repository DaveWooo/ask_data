'use client';

import React, { useState } from 'react';
import { useAskData } from '@/context/AskDataContext';
import { IconLock, IconPlus, IconShield, IconUsers } from '@/components/Icons';

export default function RolesPage() {
  const { state, openModal } = useAskData();
  const [selectedId, setSelectedId] = useState<string>(state.roles[0]?.id || '');
  const active = state.roles.find((r) => r.id === selectedId) || state.roles[0];

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">数据角色与权限预览</h1>
          <p className="page-subtitle">通过分层数据角色实现「允许查哪张表、屏蔽哪几列、注入什么行级过滤、是否剥离 SQL」</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'create_role' })}>
          <IconPlus size={14} />新建角色
        </button>
      </div>

      <div className="split-master-detail">
        <div className="split-left">
          {state.roles.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`nav-item ${active?.id === r.id ? 'active' : ''}`}
              style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
              onClick={() => setSelectedId(r.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 6 }}>
                <span style={{ fontWeight: 600, color: 'var(--fg)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <IconUsers size={13} />{r.name}
                </span>
                <span className="badge tabular-nums">{r.members} 人</span>
              </div>
              <span className="mono" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{r.code}</span>
            </button>
          ))}
        </div>

        <div className="split-right" style={{ justifyContent: 'flex-start', gap: 16 }}>
          {active && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{active.name} · 数据范围预览</h2>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>role_code: {active.code}</div>
                </div>
                <span className={`badge ${active.code === 'analyst' ? 'badge-primary' : 'badge-success'}`}>
                  <IconLock size={12} />SQL 访问：{active.sqlAccess}
                </span>
              </div>

              <div className="card" style={{ padding: 0 }}>
                <div className="kv-row">
                  <span style={{ color: 'var(--fg-muted)' }}>绑定策略</span>
                  <div className="row-wrap">
                    {active.policies.map((p) => (
                      <span key={p} className="badge badge-primary"><IconShield size={12} />{p}</span>
                    ))}
                  </div>
                </div>
                <div className="kv-row">
                  <span style={{ color: 'var(--fg-muted)' }}>允许访问宽表</span>
                  <div className="row-wrap">
                    {active.allowedTables.map((t) => (
                      <span key={t} className="badge mono">{t}</span>
                    ))}
                  </div>
                </div>
                <div className="kv-row">
                  <span style={{ color: 'var(--fg-muted)' }}>拒绝访问字段（列级拦截）</span>
                  <div className="row-wrap">
                    {active.deniedCols.length === 0 ? (
                      <span className="badge badge-success">无屏蔽列</span>
                    ) : (
                      active.deniedCols.map((c) => (
                        <span key={c} className="badge badge-danger mono">{c}</span>
                      ))
                    )}
                  </div>
                </div>
                <div className="kv-row">
                  <span style={{ color: 'var(--fg-muted)' }}>默认行级过滤（RLS）</span>
                  <code className="mono" style={{ fontWeight: 600 }}>{active.rowFilter}</code>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
