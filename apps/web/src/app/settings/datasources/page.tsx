'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import {
  IconArrowUpRight,
  IconBolt,
  IconDatabase,
  IconDoc,
  IconPlus,
  IconSearch,
  IconTable,
} from '@/components/Icons';

export default function DataSourcesPage() {
  const { state, showToast } = useAskData();
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return state.dataSources;
    return state.dataSources.filter(
      (ds) =>
        ds.name.toLowerCase().includes(kw) ||
        ds.type.toLowerCase().includes(kw) ||
        ds.desc.toLowerCase().includes(kw)
    );
  }, [state.dataSources, search]);

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">数据源</h1>
          <p className="page-subtitle">在这里查看和管理您的数据源（支持 SQL Server 2022 / MySQL 8.0 / Databricks）</p>
        </div>
        <div className="row-wrap">
          <Link href="/settings/connections" className="btn btn-sm">
            <IconDoc size={13} />数据接入控制台
          </Link>
          <Link href="/settings/datasources/new" className="btn btn-primary btn-sm">
            <IconPlus size={14} />添加数据源
          </Link>
        </div>
      </div>

      <div className="toolbar">
        <div className="search-wrap">
          <span className="search-icon"><IconSearch /></span>
          <input
            className="input"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="按名称过滤..."
          />
        </div>
        <div className="row-wrap">
          <Link href="/settings/collections" className="btn btn-sm">
            查看采集表 <IconArrowUpRight size={13} />
          </Link>
        </div>
      </div>

      <div className="grid-3">
        {filtered.map((ds) => (
          <div key={ds.id} className="card stack-md">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="empty-icon-box" style={{ width: 38, height: 38, borderRadius: 10 }}>
                  <IconDatabase size={18} />
                </span>
                <div>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{ds.name}</div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{ds.type.toUpperCase()}</div>
                </div>
              </div>
              <span className={`badge ${ds.status === 'connected' ? 'badge-success' : 'badge-warning'}`}>
                {ds.status === 'connected' ? '已连接' : '规划预留'}
              </span>
            </div>

            <p style={{ margin: 0, fontSize: 12, color: 'var(--fg-muted)', lineHeight: 1.55 }}>{ds.desc}</p>

            <div className="callout" style={{ padding: '10px 12px' }}>
              <div style={{ color: 'var(--fg-muted)' }}>安全保护：{ds.protection}</div>
              <div style={{ marginTop: 4 }} className="tabular-nums">
                已登记主题宽表：<strong>{ds.tables}</strong> 张
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  void fetch('/api/datasources/probe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      id: ds.id,
                      name: ds.name,
                      type: ds.type,
                      status: ds.status,
                    }),
                  })
                    .then((r) => r.json())
                    .then((res: { message?: string }) => {
                      showToast(res.message || `${ds.name} 探测完成`);
                    })
                    .catch(() => showToast('数据源探测接口暂不可用'));
                }}
              >
                <IconBolt size={13} />探测连接
              </button>
              <Link href={`/settings/datasources/${ds.id}`} className="btn btn-primary btn-sm">
                <IconTable size={13} />字段与语义配置 <IconArrowUpRight size={12} />
              </Link>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
