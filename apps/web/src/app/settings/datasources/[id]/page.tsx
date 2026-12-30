'use client';

import React, { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { Switch } from '@/components/Switch';
import { LineageGraph } from '@/components/LineageGraph';
import {
  buildFallbackSchemaLineage,
  type SchemaLineageSnapshot,
} from '@/lib/connectorCatalog';
import type { FieldMeta } from '@/types/askdata';
import {
  IconArrowLeft,
  IconBolt,
  IconDatabase,
  IconRefresh,
  IconSparkles,
} from '@/components/Icons';

export default function DataSourceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const {
    state,
    toggleFieldAiIndex,
    setFieldMask,
    updateFieldRemark,
    toggleFieldHidden,
    optimizeTableRemark,
    showToast,
  } = useAskData();

  const ds = state.dataSources.find((d) => d.id === id) || state.dataSources[0];
  const allTableNames = Object.keys(state.tableMeta);
  const dsTables = useMemo(
    () => allTableNames.filter((t) => state.tableMeta[t].dsId === ds.id),
    [allTableNames, state.tableMeta, ds.id]
  );
  const tableList = dsTables.length > 0 ? dsTables : allTableNames;
  const [selectedTable, setSelectedTable] = useState<string>(tableList[0] || '');
  const [activeTab, setActiveTab] = useState<'fields' | 'lineage'>('fields');
  const [syncing, setSyncing] = useState(false);
  const [lineageData, setLineageData] = useState<SchemaLineageSnapshot>(() =>
    buildFallbackSchemaLineage(
      ds.type === 'tsql' ? 'mssql' : ds.type === 'databricks' ? 'databricks' : 'mysql',
      tableList
    )
  );
  const activeTableName = tableList.includes(selectedTable) ? selectedTable : tableList[0];
  const meta = state.tableMeta[activeTableName];

  const handleSyncLineage = async () => {
    setSyncing(true);
    try {
      const engine = ds.type === 'tsql' ? 'mssql' : ds.type === 'databricks' ? 'databricks' : 'mysql';
      const res = await fetch('/api/connectors/schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine, tables: tableList }),
      });
      const json = (await res.json()) as SchemaLineageSnapshot;
      setLineageData(json);
      showToast(json.message || '已刷新表结构与血缘关系');
    } catch {
      showToast('血缘同步失败，请稍后重试');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="stack-lg">
      <div>
        <Link href="/settings/datasources" className="btn-link" style={{ marginBottom: 10 }}>
          <IconArrowLeft size={14} />返回数据源管理
        </Link>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="page-title">{ds.name} · 字段与血缘配置</h1>
            <p className="page-subtitle">维护宽表业务描述、字段备注来源、脱敏策略，并同步查看原始表到指标层的血缘依赖</p>
          </div>
          <div className="row-wrap">
            <Link href="/settings/connections" className="btn btn-sm">
              <IconBolt size={13} />去查询数据
            </Link>
            <button type="button" className="btn btn-sm" disabled={syncing} onClick={() => void handleSyncLineage()}>
              <IconRefresh size={13} />{syncing ? '同步中...' : '同步表结构与血缘'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => showToast('已触发 Value Index 异步构建')}>
              <IconSparkles size={13} />构建 Value Index
            </button>
          </div>
        </div>
      </div>

      {dsTables.length === 0 && (
        <div className="callout callout-warning">
          当前数据源（{ds.name}）为规划预留或新建来源，以下预览复用已治理的主题宽表语义元数据与血缘快照。
        </div>
      )}

      {/* Top View Switcher */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <div className="segmented">
          <button
            type="button"
            className={`seg-btn ${activeTab === 'fields' ? 'active' : ''}`}
            onClick={() => setActiveTab('fields')}
          >
            字段与语义配置 ({tableList.length} 张表)
          </button>
          <button
            type="button"
            className={`seg-btn ${activeTab === 'lineage' ? 'active' : ''}`}
            onClick={() => setActiveTab('lineage')}
          >
            血缘关系图 ({lineageData.nodes.length} 节点 / {lineageData.edges.length} 边)
          </button>
        </div>
        <span className={`badge ${lineageData.mode === 'live' ? 'badge-success' : 'badge-warning'}`}>
          {lineageData.mode === 'live' ? '实时同步' : '快照预览'} · {lineageData.syncedAt}
        </span>
      </div>

      {activeTab === 'lineage' ? (
        <div className="card stack-md">
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>数据血缘链路（ODS → DWD → DWS → 语义指标）</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
              点击右上角「同步表结构与血缘」可从服务端只读采集最新表外键与依赖视图。
            </div>
          </div>
          <LineageGraph nodes={lineageData.nodes} edges={lineageData.edges} />
        </div>
      ) : (
        <>
          {/* Wide-table switcher */}
          <div className="segmented" style={{ width: 'fit-content' }}>
            {tableList.map((tn) => (
              <button
                key={tn}
                type="button"
                className={`seg-btn mono ${activeTableName === tn ? 'active' : ''}`}
                onClick={() => setSelectedTable(tn)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <IconDatabase size={12} />{tn}
                </span>
              </button>
            ))}
          </div>

          {meta && (
            <>
              <div className="card stack-sm">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="section-title mono">{activeTableName}</span>
                    <span className="badge badge-primary">来源：{meta.remarkSrc}</span>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => optimizeTableRemark(activeTableName)}>
                    <IconSparkles size={13} />AI 自动优化表描述
                  </button>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--fg-secondary)' }}>{meta.remark}</p>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>字段名</th>
                      <th>物理类型</th>
                      <th>语义类型</th>
                      <th style={{ minWidth: 260 }}>业务备注（可编辑）</th>
                      <th>来源</th>
                      <th>AI 索引</th>
                      <th>脱敏加密</th>
                      <th>隐藏</th>
                    </tr>
                  </thead>
                  <tbody>
                    {meta.fields.map((f, idx) => (
                      <tr key={f.name} className={f.hidden ? 'row-muted' : undefined}>
                        <td className="mono" style={{ fontWeight: 600 }}>{f.name}</td>
                        <td className="mono" style={{ color: 'var(--fg-muted)' }}>{f.type}</td>
                        <td><span className="badge">{f.semType}</span></td>
                        <td>
                          <input
                            className="input"
                            value={f.remark}
                            onChange={(e) => updateFieldRemark(activeTableName, idx, e.target.value)}
                          />
                        </td>
                        <td><span className={`badge ${f.src === 'AI' ? 'badge-primary' : ''}`}>{f.src}</span></td>
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <Switch checked={f.aiIndex} onChange={() => toggleFieldAiIndex(activeTableName, idx)} />
                            {f.aiIndex && <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{f.indexedCnt}</span>}
                          </div>
                        </td>
                        <td>
                          <select
                            className="select select-inline"
                            value={f.mask}
                            onChange={(e) => setFieldMask(activeTableName, idx, e.target.value as FieldMeta['mask'])}
                          >
                            <option value="未启用">未启用</option>
                            <option value="手机号">手机号</option>
                            <option value="邮箱">邮箱</option>
                            <option value="人名">人名</option>
                            <option value="身份证号">身份证号</option>
                          </select>
                        </td>
                        <td>
                          <Switch checked={f.hidden} onChange={() => toggleFieldHidden(activeTableName, idx)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
