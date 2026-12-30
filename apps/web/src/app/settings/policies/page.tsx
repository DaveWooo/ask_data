'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { IconPlus, IconSearch, IconShield } from '@/components/Icons';

export default function PoliciesPage() {
  const { state, openModal } = useAskData();
  const [search, setSearch] = useState('');
  const [effect, setEffect] = useState<'all' | 'allow' | 'deny'>('all');

  const filtered = useMemo(() => {
    return state.policies.filter((p) => {
      if (effect !== 'all' && p.effect !== effect) return false;
      if (search.trim()) {
        const kw = search.toLowerCase();
        return p.name.toLowerCase().includes(kw) || p.tableRule.toLowerCase().includes(kw);
      }
      return true;
    });
  }, [state.policies, effect, search]);

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">数据权限策略</h1>
          <p className="page-subtitle">Deny 优先于 Allow；支持表级规则、角色变量行级过滤（RLS）及敏感字段脱敏勾选</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'create_policy' })}>
          <IconPlus size={14} />新建策略
        </button>
      </div>

      <div className="toolbar">
        <div className="segmented">
          <button type="button" className={`seg-btn ${effect === 'all' ? 'active' : ''}`} onClick={() => setEffect('all')}>全部</button>
          <button type="button" className={`seg-btn ${effect === 'allow' ? 'active' : ''}`} onClick={() => setEffect('allow')}>允许 (Allow)</button>
          <button type="button" className={`seg-btn ${effect === 'deny' ? 'active' : ''}`} onClick={() => setEffect('deny')}>拒绝 (Deny)</button>
        </div>
        <div className="search-wrap">
          <span className="search-icon"><IconSearch /></span>
          <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索策略名称或表规则..." />
        </div>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>策略名称</th>
              <th>类型</th>
              <th>适用数据源</th>
              <th>表 / 字段规则</th>
              <th>行级过滤 (RLS)</th>
              <th>更新时间</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <tr key={p.id}>
                <td>
                  <Link href={`/settings/policies/${p.id}`} className="btn-link" style={{ fontWeight: 600, fontSize: 13 }}>
                    <IconShield size={13} />{p.name}
                  </Link>
                </td>
                <td>
                  <span className={`badge ${p.effect === 'allow' ? 'badge-success' : 'badge-danger'}`}>
                    {p.effect === 'allow' ? '允许' : '拒绝'}
                  </span>
                </td>
                <td className="tabular-nums">{p.sources.length} 个数据源</td>
                <td>{p.tableRule}</td>
                <td className="mono">
                  {p.rlsField ? `${p.rlsField} ${p.rlsOp} {{${p.rlsVar}}}` : '—'}
                </td>
                <td style={{ color: 'var(--fg-muted)' }}>{p.updated}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
