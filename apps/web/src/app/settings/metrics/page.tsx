'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { MetricStatusBadge, Switch } from '@/components/Switch';
import { IconDownload, IconLock, IconPlus, IconRefresh, IconSearch } from '@/components/Icons';

export default function MetricsPage() {
  const { state, toggleMetric, openModal, syncSemanticYaml, exportSemanticYaml } = useAskData();
  const [search, setSearch] = useState('');
  const [domain, setDomain] = useState('all');
  const [status, setStatus] = useState('all');

  const mgmtCnt = state.metrics.filter((m) => m.status === 'published' && m.mgmtOpen).length;
  const execCnt = state.metrics.filter((m) => m.status === 'published' && m.execOpen).length;
  const draftCnt = state.metrics.filter((m) => m.status === 'draft').length;

  const filtered = useMemo(() => {
    return state.metrics.filter((m) => {
      if (domain !== 'all' && m.domain !== domain) return false;
      if (status !== 'all' && m.status !== status) return false;
      if (search.trim()) {
        const kw = search.toLowerCase();
        return m.name.toLowerCase().includes(kw) || m.code.toLowerCase().includes(kw);
      }
      return true;
    });
  }, [state.metrics, domain, status, search]);

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">指标库与逐个开放授权</h1>
          <p className="page-subtitle">分析师维护全量口径与三方言 SQL；试跑验证通过后，再逐个开启管理层或执行层的查数开关</p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm" onClick={() => void syncSemanticYaml()}>
            <IconRefresh size={13} />同步 YAML
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void exportSemanticYaml()}>
            <IconDownload size={13} />导出 YAML
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal({ type: 'create_metric' })}>
            <IconPlus size={13} />新建指标
          </button>
        </div>
      </div>

      {/* 4 KPI cards */}
      <div className="grid-4">
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>全量已登记指标</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular-nums">{state.metrics.length}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>已对管理层开放</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--success)' }} className="tabular-nums">{mgmtCnt}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>已对执行层开放</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--primary)' }} className="tabular-nums">{execCnt}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>草稿待验证（锁定开关）</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--warning)' }} className="tabular-nums">{draftCnt}</div>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="toolbar">
        <div className="search-wrap">
          <span className="search-icon"><IconSearch /></span>
          <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索指标名称或编码..." />
        </div>
        <div className="row-wrap">
          <select className="select select-inline" value={domain} onChange={(e) => setDomain(e.target.value)}>
            <option value="all">全部主题域</option>
            <option value="opp_funnel">opp_funnel (商机漏斗)</option>
            <option value="lead_conversion">lead_conversion (线索转化)</option>
          </select>
          <select className="select select-inline" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">全部状态</option>
            <option value="published">已发布</option>
            <option value="verified">已验证</option>
            <option value="draft">草稿</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>指标名称</th>
              <th>编码</th>
              <th>主题域</th>
              <th>状态</th>
              <th>对管理层开放</th>
              <th>对执行层开放</th>
              <th>负责人 / 更新时间</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((m) => {
              const isDraft = m.status === 'draft';
              return (
                <tr key={m.id}>
                  <td>
                    <Link href={`/settings/metrics/${m.id}`} className="btn-link" style={{ fontWeight: 600, fontSize: 13 }}>
                      {m.name}
                    </Link>
                  </td>
                  <td className="mono">{m.code}</td>
                  <td>{m.domain}</td>
                  <td><MetricStatusBadge status={m.status} /></td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Switch
                        checked={m.mgmtOpen}
                        disabled={isDraft}
                        title={isDraft ? '草稿指标需先试跑验证通过后方可开放' : '切换管理层可见性'}
                        onChange={() => toggleMetric(m.id, 'mgmt')}
                      />
                      {isDraft && <IconLock size={12} />}
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <Switch
                        checked={m.execOpen}
                        disabled={isDraft}
                        title={isDraft ? '草稿指标需先试跑验证通过后方可开放' : '切换执行层可见性'}
                        onChange={() => toggleMetric(m.id, 'exec')}
                      />
                      {isDraft && <IconLock size={12} />}
                    </div>
                  </td>
                  <td style={{ color: 'var(--fg-muted)' }}>
                    {m.owner} · {m.updatedAt}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
