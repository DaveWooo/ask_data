'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { DEFAULT_COLLECTION_TABLES, type CollectionTableItem } from '@/lib/connectorCatalog';
import {
  IconArrowUpRight,
  IconDatabase,
  IconPlus,
  IconRefresh,
  IconSearch,
} from '@/components/Icons';

export default function CollectionsPage() {
  const { showToast } = useAskData();
  const [collections, setCollections] = useState<CollectionTableItem[]>(DEFAULT_COLLECTION_TABLES);
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSourceTable, setNewSourceTable] = useState('crm_dw.dbo.dws_crm_custom_wide');
  const [newEngine, setNewEngine] = useState<'tsql' | 'mysql'>('tsql');
  const [newMode, setNewMode] = useState<'增量' | '全量'>('增量');
  const [newSchedule, setNewSchedule] = useState('每天 02:00');

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase();
    if (!kw) return collections;
    return collections.filter(
      (c) =>
        c.name.toLowerCase().includes(kw) ||
        c.sourceTable.toLowerCase().includes(kw) ||
        c.sourceName.toLowerCase().includes(kw)
    );
  }, [collections, search]);

  const totalRows = collections.reduce((s, c) => s + c.rowCount, 0);

  const handleSync = async (id: string) => {
    try {
      const res = await fetch('/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', collectionId: id }),
      });
      const json = (await res.json()) as { ok?: boolean; rowCount?: number; syncedAt?: string; message?: string };
      if (json.ok) {
        setCollections((prev) =>
          prev.map((c) =>
            c.id === id
              ? { ...c, rowCount: json.rowCount ?? c.rowCount, lastSyncAt: json.syncedAt ?? c.lastSyncAt, status: 'normal' }
              : c
          )
        );
        showToast(json.message || '采集完成');
      }
    } catch {
      showToast('采集任务触发失败');
    }
  };

  const handleCreate = async () => {
    if (!newName.trim()) {
      showToast('请输入采集表名称');
      return;
    }
    try {
      const res = await fetch('/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          name: newName,
          sourceTable: newSourceTable,
          engine: newEngine,
          sourceName: newEngine === 'tsql' ? 'SQL Server 2022 CRM主只读库' : 'MySQL 8.0 市场线索库',
          syncMode: newMode,
          schedule: newSchedule,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; item?: CollectionTableItem; message?: string };
      if (json.ok && json.item) {
        setCollections((prev) => [json.item!, ...prev]);
        setNewName('');
        setCreating(false);
        showToast(json.message || '已新建采集表');
      }
    } catch {
      showToast('创建采集表失败');
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">采集表</h1>
          <p className="page-subtitle">统一管理从 SQL Server / MySQL 定期抽取的 CRM 主题宽表，直接支撑语义指标库与 ChatBI 问数</p>
        </div>
        <div className="row-wrap">
          <Link href="/settings/metrics" className="btn btn-sm">
            查看指标库 <IconArrowUpRight size={13} />
          </Link>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setCreating((v) => !v)}>
            <IconPlus size={14} />新建采集表
          </button>
        </div>
      </div>

      <div className="grid-4">
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>采集表总数</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular-nums">{collections.length}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>累计采集行数</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular-nums">{totalRows.toLocaleString()}</div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>健康运行</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--success)' }} className="tabular-nums">
            {collections.filter((c) => c.status === 'normal').length}
          </div>
        </div>
        <div className="card">
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>延迟预警</div>
          <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--warning)' }} className="tabular-nums">
            {collections.filter((c) => c.status === 'warning').length}
          </div>
        </div>
      </div>

      {creating && (
        <div className="card stack-md">
          <div className="section-title">登记新采集表</div>
          <div className="grid-3">
            <input className="input" placeholder="采集表名称，如：大客户续约宽表" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <input className="input mono" placeholder="源表全名" value={newSourceTable} onChange={(e) => setNewSourceTable(e.target.value)} />
            <input className="input" placeholder="调度周期" value={newSchedule} onChange={(e) => setNewSchedule(e.target.value)} />
          </div>
          <div className="row-wrap" style={{ justifyContent: 'space-between' }}>
            <div className="row-wrap">
              <select className="select select-inline" value={newEngine} onChange={(e) => setNewEngine(e.target.value as 'tsql' | 'mysql')}>
                <option value="tsql">SQL Server (T-SQL)</option>
                <option value="mysql">MySQL 8.0</option>
              </select>
              <select className="select select-inline" value={newMode} onChange={(e) => setNewMode(e.target.value as '增量' | '全量')}>
                <option value="增量">增量同步</option>
                <option value="全量">全量覆盖</option>
              </select>
            </div>
            <div className="row-wrap">
              <button type="button" className="btn btn-sm" onClick={() => setCreating(false)}>取消</button>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleCreate()}>确认登记</button>
            </div>
          </div>
        </div>
      )}

      <div className="toolbar">
        <div className="search-wrap">
          <span className="search-icon"><IconSearch /></span>
          <input className="input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索采集表或源表名..." />
        </div>
        <Link href="/settings/connections" className="btn btn-sm">
          <IconDatabase size={13} />配置 DB 连接器
        </Link>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>采集表名称</th>
              <th>源表</th>
              <th>来源数据源</th>
              <th>模式</th>
              <th>调度周期</th>
              <th>行数</th>
              <th>最近同步</th>
              <th>状态</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((col) => (
              <tr key={col.id}>
                <td style={{ fontWeight: 600 }}>{col.name}</td>
                <td className="mono">{col.sourceTable}</td>
                <td>
                  <Link href="/settings/datasources" className="btn-link">
                    {col.sourceName}
                  </Link>
                </td>
                <td><span className="badge">{col.syncMode}</span></td>
                <td>{col.schedule}</td>
                <td className="tabular-nums">{col.rowCount.toLocaleString()}</td>
                <td className="tabular-nums" style={{ color: 'var(--fg-muted)' }}>{col.lastSyncAt}</td>
                <td>
                  <span className={`badge ${col.status === 'normal' ? 'badge-success' : 'badge-warning'}`}>
                    {col.status === 'normal' ? '正常' : '延迟预警'}
                  </span>
                </td>
                <td>
                  <button type="button" className="btn btn-sm" onClick={() => void handleSync(col.id)}>
                    <IconRefresh size={13} />立即采集
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
