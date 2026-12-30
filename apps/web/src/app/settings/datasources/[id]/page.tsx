'use client';

import React, { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { Switch } from '@/components/Switch';
import type { FieldMeta } from '@/types/askdata';
import { IconArrowLeft, IconDatabase, IconRefresh, IconSparkles } from '@/components/Icons';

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
  const activeTableName = tableList.includes(selectedTable) ? selectedTable : tableList[0];
  const meta = state.tableMeta[activeTableName];

  return (
    <div className="stack-lg">
      <div>
        <Link href="/settings/datasources" className="btn-link" style={{ marginBottom: 10 }}>
          <IconArrowLeft size={14} />返回数据源管理
        </Link>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <h1 className="page-title">{ds.name} · 字段与语义配置</h1>
            <p className="page-subtitle">维护宽表业务描述、字段备注来源、AI 值索引（Value Index）、脱敏加密与隐藏策略</p>
          </div>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm" onClick={() => showToast('已重建 Semantic Embedding 向量索引')}>
              <IconRefresh size={13} />重建 Embedding
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => showToast('已触发 Value Index 异步构建')}>
              <IconSparkles size={13} />构建 Value Index
            </button>
          </div>
        </div>
      </div>

      {dsTables.length === 0 && (
        <div className="callout callout-warning">
          当前数据源（{ds.name}）为 Phase 3 规划预留连接器，以下预览复用已治理的主题宽表语义元数据。
        </div>
      )}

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
    </div>
  );
}
