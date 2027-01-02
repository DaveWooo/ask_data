'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { IconPlus, IconSearch, IconTrash, IconClose } from '@/components/Icons';

export default function AgentsPage() {
  const { state, openModal, deleteAgent } = useAskData();
  const [search, setSearch] = useState('');
  const [scope, setScope] = useState<'mine' | 'usable' | 'all'>('all');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const deleteTarget = useMemo(
    () => state.agents.find((a) => a.id === deleteTargetId) || null,
    [state.agents, deleteTargetId]
  );

  const filtered = useMemo(() => {
    return state.agents.filter((a) => {
      if (scope === 'mine' && !a.isMine) return false;
      if (scope === 'usable' && state.role !== 'analyst' && a.scopeLabel === '仅数据分析师') return false;
      if (search.trim()) {
        const kw = search.toLowerCase();
        return a.name.toLowerCase().includes(kw) || a.desc.toLowerCase().includes(kw);
      }
      return true;
    });
  }, [state.agents, state.role, scope, search]);

  const handleConfirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      await deleteAgent(deleteTarget.id);
      setDeleteTargetId(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">数据智能体</h1>
          <p className="page-subtitle">面向特定 CRM 业务主题封装数据源、口径文档、分析技能与角色可见范围</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'create_agent' })}>
          <IconPlus size={14} />创建智能体
        </button>
      </div>

      <div className="toolbar">
        <div className="segmented">
          <button type="button" className={`seg-btn ${scope === 'mine' ? 'active' : ''}`} onClick={() => setScope('mine')}>我创建的</button>
          <button type="button" className={`seg-btn ${scope === 'usable' ? 'active' : ''}`} onClick={() => setScope('usable')}>可使用的</button>
          <button type="button" className={`seg-btn ${scope === 'all' ? 'active' : ''}`} onClick={() => setScope('all')}>管理全部</button>
        </div>
        <div className="search-wrap">
          <span className="search-icon"><IconSearch /></span>
          <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索智能体名称或描述..." />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="card empty-state">
          <div style={{ fontWeight: 600 }}>暂无匹配的智能体</div>
          <button type="button" className="btn" onClick={() => { setSearch(''); setScope('all'); }}>重置筛选</button>
        </div>
      ) : (
        <div className="grid-3">
          {filtered.map((ag) => (
            <Link
              key={ag.id}
              href={`/agents/${ag.id}`}
              className="card card-interactive stack-sm"
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                  <PersonaAvatar variant={ag.avatar} size={42} />
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ag.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{ag.owner} · {ag.updated}</div>
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  aria-label={`删除智能体 ${ag.name}`}
                  title="删除智能体"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setDeleteTargetId(ag.id);
                  }}
                >
                  <IconTrash size={14} />
                </button>
              </div>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--fg-muted)', lineHeight: 1.55, minHeight: 38 }}>{ag.desc}</p>
              <div className="row-wrap" style={{ paddingTop: 6, borderTop: '1px solid var(--border-subtle)', justifyContent: 'space-between' }}>
                <span className="badge">{ag.scopeLabel}</span>
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }} className="tabular-nums">
                  {ag.skills.length} 项技能 · {ag.sources.length} 个数据源
                </span>
              </div>
            </Link>
          ))}
        </div>
      )}

      {deleteTarget && (
        <div className="modal-backdrop" onClick={() => !deleting && setDeleteTargetId(null)}>
          <div className="modal-card stack-md" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>确认删除数据智能体</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleteTargetId(null)} disabled={deleting}>
                <IconClose size={16} />
              </button>
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--fg-muted)' }}>
              确定要删除数据智能体「<strong style={{ color: 'var(--fg)' }}>{deleteTarget.name}</strong>」吗？删除后将移除其数据源、能力开关与技能挂载配置，且不可恢复。
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setDeleteTargetId(null)} disabled={deleting}>取消</button>
              <button type="button" className="btn btn-danger" onClick={() => void handleConfirmDelete()} disabled={deleting}>
                <IconTrash size={14} />{deleting ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
