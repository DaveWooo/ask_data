'use client';

import React, { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAskData } from '@/context/AskDataContext';
import { Switch } from '@/components/Switch';
import { LineageGraph } from '@/components/LineageGraph';
import {
  ASKTABLE_SEMANTIC_TYPES,
  buildFallbackSchemaLineage,
  tableMetasFromSchema,
  type ColumnProfileStat,
  type SchemaLineageSnapshot,
} from '@/lib/connectorCatalog';
import type { FieldMeta } from '@/types/askdata';
import {
  IconArrowLeft,
  IconBolt,
  IconDatabase,
  IconRefresh,
  IconSparkles,
  IconTrash,
} from '@/components/Icons';

export default function DataSourceDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const {
    state,
    toggleFieldAiIndex,
    setFieldMask,
    updateFieldSemType,
    refreshMetaState,
    updateFieldRemark,
    updateTableRemark,
    toggleFieldHidden,
    optimizeTableRemark,
    showToast,
    importTableMeta,
    registerConnection,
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

  /* ---------- 连接登记 / 实时元数据（表清单 + 字段） ---------- */
  const [connHost, setConnHost] = useState('');
  const [connPort, setConnPort] = useState(ds.type === 'tsql' ? '1433' : '3306');
  const [connUser, setConnUser] = useState('readonly_user');
  const [connPassword, setConnPassword] = useState('');
  const [connDatabase, setConnDatabase] = useState('');
  const [connId, setConnId] = useState<string | null>(
    state.connections?.[ds.id] || null
  );
  const [liveTables, setLiveTables] = useState<Array<{ fullName: string; name: string; type: string; rowEstimate?: number; comment?: string }>>([]);
  const [busyConn, setBusyConn] = useState(false);
  const [liveMessage, setLiveMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<ColumnProfileStat[] | null>(null);
  const [profiling, setProfiling] = useState(false);
  const [indexMsg, setIndexMsg] = useState<string | null>(null);
  const [indexBusy, setIndexBusy] = useState(false);

  const engineKey = ds.type === 'tsql' ? 'mssql' : ds.type === 'databricks' ? 'databricks' : 'mysql';

  const handleRegisterAndLoad = async () => {
    setBusyConn(true);
    setLiveMessage(null);
    try {
      const regRes = await fetch('/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: ds.name,
          engine: engineKey,
          host: connHost,
          port: Number(connPort),
          user: connUser,
          password: connPassword,
          databases: connDatabase ? [connDatabase] : [],
          test: true,
        }),
      });
      const regJson = (await regRes.json()) as {
        ok?: boolean;
        error?: string;
        connection?: { id: string };
      };
      if (!regRes.ok || !regJson.ok || !regJson.connection) {
        setLiveMessage(regJson.error || '连接登记失败，请检查连接参数');
        return;
      }
      const id = regJson.connection.id;
      setConnId(id);
      registerConnection(id, ds.id);

      const tblRes = await fetch('/api/connectors/tables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: id }),
      });
      const tblJson = (await tblRes.json()) as {
        ok?: boolean;
        tables?: Array<{ fullName: string; name: string; type: string; rowEstimate?: number; comment?: string }>;
        message?: string;
      };
      if (tblJson.ok) {
        setLiveTables(tblJson.tables || []);
        setLiveMessage(tblJson.message || '表清单已获取');
      } else {
        setLiveMessage(tblJson.message || '获取表清单失败');
      }
    } catch {
      setLiveMessage('无法调用服务端连接登记接口');
    } finally {
      setBusyConn(false);
    }
  };

  const handleImportLiveSchema = async (tableNames: string[]) => {
    if (!connId) {
      handleSyncLineage();
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/connectors/schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: connId, tables: tableNames, engine: engineKey }),
      });
      const json = (await res.json()) as SchemaLineageSnapshot;
      setLineageData(json);
      if (json.tables.length > 0) {
        importTableMeta(tableMetasFromSchema(json.tables, ds.id));
      }
      showToast(json.message || '已同步表结构与字段注释到语义元数据');
    } catch {
      showToast('同步表结构与字段元数据失败');
    } finally {
      setSyncing(false);
    }
  };

  const handleProfile = async () => {
    if (!connId) {
      showToast('请先登记连接并同步表清单');
      return;
    }
    setProfiling(true);
    setProfile(null);
    try {
      const parts = activeTableName.split('.');
      const name = parts[parts.length - 1];
      const schema = parts.length > 1 ? parts[parts.length - 2] : undefined;
      const res = await fetch('/api/datasources/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: connId, table: { name, schema } }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        columns?: ColumnProfileStat[];
        message?: string;
      };
      if (json.ok && Array.isArray(json.columns)) {
        setProfile(json.columns);
        showToast(`数据画像完成：${json.columns.length} 个字段`);
      } else {
        showToast(json.message || '数据画像失败');
      }
    } catch {
      showToast('无法调用数据画像接口');
    } finally {
      setProfiling(false);
    }
  };

  /**
   * 用当前表的数据画像（采样得到的去重值）构建 AI Value Index。
   * 只对字符串字段建立索引；单数据源最多 10 个字段，单字段去重值上限 50000。
   */
  const handleBuildValueIndex = async () => {
    if (!connId) {
      setIndexMsg('请先登记连接并完成「测试连接并读取表清单」');
      showToast('请先登记连接并同步表清单');
      return;
    }
    if (!profile || profile.length === 0) {
      setIndexMsg('请先点击「采样数据画像」，用字段的去重值构建索引');
      showToast('请先采样数据画像');
      return;
    }
    setIndexBusy(true);
    setIndexMsg(null);
    try {
      const parts = activeTableName.split('.');
      const tableShort = parts[parts.length - 1] || activeTableName;
      const stringFields = new Set(
        (meta?.fields || [])
          .filter((f) => /char|text|string/i.test(f.type) && !f.hidden)
          .map((f) => f.name)
      );
      let built = 0;
      const failures: string[] = [];
      for (const p of profile) {
        if (!stringFields.has(p.column)) continue;
        const res = await fetch('/api/indexes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            dataset: ds.id,
            table: activeTableName,
            column: p.column,
            type: meta?.fields.find((f) => f.name === p.column)?.type,
            values: p.samples,
          }),
        });
        const json = (await res.json()) as { ok?: boolean; error?: string };
        if (json.ok) built++;
        else failures.push(`${tableShort}.${p.column}: ${json.error || '失败'}`);
      }
      const msg =
        built > 0
          ? `已为 ${tableShort} 的 ${built} 个字符串字段构建 Value Index${failures.length ? `，${failures.length} 个字段未通过：${failures.slice(0, 3).join('；')}` : ''}`
          : `未构建任何索引：${failures.slice(0, 3).join('；') || '当前表没有可索引的字符串字段'}`;
      setIndexMsg(msg);
      showToast(built > 0 ? `已构建 ${built} 个字段值索引` : '未构建任何索引');
    } catch {
      setIndexMsg('无法调用索引构建接口');
    } finally {
      setIndexBusy(false);
    }
  };

  const handleSyncLineage = async () => {
    setSyncing(true);
    try {
      const engine = engineKey;
      const targets = liveTables.length > 0 ? liveTables.map((t) => t.fullName) : tableList;
      const res = await fetch('/api/connectors/schema', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine, tables: targets, ...(connId ? { connectionId: connId } : {}) }),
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
            <button type="button" className="btn btn-primary btn-sm" disabled={indexBusy} onClick={() => void handleBuildValueIndex()}>
              <IconSparkles size={13} />{indexBusy ? '构建中...' : '构建 Value Index'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              style={{ color: 'var(--danger)' }}
              onClick={() => {
                void fetch('/api/workbench', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ action: 'delete_datasource', dsId: ds.id }),
                })
                  .then((r) => r.json().then((j: { ok?: boolean; error?: string }) => ({ status: r.status, j })))
                  .then(async ({ j }) => {
                    if (!j.ok) {
                      showToast(j.error || '当前数据源仍被智能体引用，无法删除');
                      return;
                    }
                    await refreshMetaState();
                    showToast(`已安全删除数据源「${ds.name}」`);
                    router.push('/settings/datasources');
                  })
                  .catch(() => showToast('删除数据源请求失败'));
              }}
            >
              <IconTrash size={13} />安全删除数据源
            </button>
          </div>
        </div>
      </div>

      {/* 服务端只读连接与实时元数据 */}
      <div className="card stack-sm">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>
            只读连接（{engineKey === 'mssql' ? 'SQL Server' : engineKey === 'databricks' ? 'Databricks' : 'MySQL'}）与实时表清单
          </div>
          {connId && <span className="badge badge-success">已登记连接：{connId}</span>}
        </div>
        <div className="grid-4">
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>主机</label>
            <input className="input mono" value={connHost} onChange={(e) => setConnHost(e.target.value)} placeholder="crm-ro.internal" />
          </div>
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>端口</label>
            <input className="input mono" value={connPort} onChange={(e) => setConnPort(e.target.value)} />
          </div>
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>用户名</label>
            <input className="input mono" value={connUser} onChange={(e) => setConnUser(e.target.value)} />
          </div>
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>密码</label>
            <input className="input" type="password" value={connPassword} onChange={(e) => setConnPassword(e.target.value)} placeholder="只提交给服务端，不落盘" />
          </div>
        </div>
        <div className="grid-2">
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>数据库名</label>
            <input className="input mono" value={connDatabase} onChange={(e) => setConnDatabase(e.target.value)} placeholder="留空表示全部可见库" />
          </div>
          <div className="stack-sm" style={{ justifyContent: 'flex-end' }}>
            <div className="row-wrap" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-sm" disabled={busyConn} onClick={() => void handleRegisterAndLoad()}>
                <IconRefresh size={13} />{busyConn ? '连接中...' : '测试连接并读取表清单'}
              </button>
            </div>
          </div>
        </div>
        {liveMessage && <div className="callout" style={{ fontSize: 12 }}>{liveMessage}</div>}
        {indexMsg && <div className="callout" style={{ fontSize: 12 }}>{indexMsg}</div>}
        {liveTables.length > 0 && (
          <div className="stack-sm" style={{ maxHeight: 180, overflowY: 'auto' }}>
            {liveTables.map((t) => (
              <div key={t.fullName} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '6px 10px', border: '1px solid var(--border-subtle)', borderRadius: 8 }}>
                <span style={{ fontSize: 12 }}>
                  <span className="mono">{t.fullName}</span>
                  {t.comment && <span style={{ color: 'var(--fg-muted)', marginLeft: 8 }}>{t.comment}</span>}
                </span>
                <span style={{ fontSize: 11, color: 'var(--fg-muted)' }}>
                  {t.type === 'VIEW' ? '视图' : '表'}
                  {typeof t.rowEstimate === 'number' ? ` · 约 ${t.rowEstimate} 行` : ''}
                </span>
              </div>
            ))}
            <div className="row-wrap">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => void handleImportLiveSchema(liveTables.map((t) => t.fullName))}
              >
                导入全部表字段到语义元数据
              </button>
            </div>
          </div>
        )}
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
                  <div className="row-wrap">
                    {connId && (
                      <button type="button" className="btn btn-sm" disabled={profiling} onClick={() => void handleProfile()}>
                        {profiling ? '采样中...' : '采样数据画像'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => {
                        void fetch('/api/workbench', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            action: 'resync_table',
                            tableName: activeTableName,
                            fields: meta.fields,
                            dbRemark: meta.dbRemark,
                          }),
                        })
                          .then((r) => r.json())
                          .then(async (j: { ok?: boolean; message?: string; error?: string }) => {
                            if (j.ok) {
                              await refreshMetaState();
                              showToast(j.message || '单表无损重同步完成');
                            } else {
                              showToast(j.error || '单表重同步失败');
                            }
                          })
                          .catch(() => showToast('重同步请求失败'));
                      }}
                    >
                      <IconRefresh size={13} />单表无损重同步
                    </button>
                    <button type="button" className="btn btn-sm" onClick={() => optimizeTableRemark(activeTableName)}>
                      <IconSparkles size={13} />AI 自动优化表描述
                    </button>
                  </div>
                </div>
                <input
                  className="input"
                  value={meta.remark}
                  onChange={(e) => updateTableRemark(activeTableName, e.target.value)}
                  placeholder="表备注：一行代表什么、粒度与排除条件（最多 255 字）"
                  maxLength={255}
                />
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
                        <td>
                          <select
                            className="select select-inline"
                            value={f.semType}
                            onChange={(e) => updateFieldSemType(activeTableName, idx, e.target.value)}
                          >
                            {!ASKTABLE_SEMANTIC_TYPES.some((g) => g.options.includes(f.semType)) && (
                              <option value={f.semType}>{f.semType}</option>
                            )}
                            {ASKTABLE_SEMANTIC_TYPES.map((g) => (
                              <optgroup key={g.group} label={g.group}>
                                {g.options.map((opt) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </td>
                        <td>
                          <input
                            className="input"
                            value={f.remark}
                            maxLength={255}
                            title="人工备注优先级最高，最多 255 字"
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
                            <option value="银行卡号">银行卡号</option>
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

              {profile && profile.length > 0 && (
                <div className="table-wrap">
                  <div style={{ padding: '8px 12px', background: 'var(--surface)', fontSize: 12, fontWeight: 600 }}>
                    数据画像（采样统计，样例值自动脱敏）
                  </div>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>字段</th>
                        <th>空值率</th>
                        <th>去重值数</th>
                        <th>最小值</th>
                        <th>最大值</th>
                        <th>样例值</th>
                      </tr>
                    </thead>
                    <tbody>
                      {profile.map((p) => (
                        <tr key={p.column}>
                          <td className="mono">{p.column}</td>
                          <td className="tabular-nums">{(p.nullRatio * 100).toFixed(1)}%</td>
                          <td className="tabular-nums">{p.distinctCount ?? '-'}</td>
                          <td className="tabular-nums">{p.min ?? '-'}</td>
                          <td className="tabular-nums">{p.max ?? '-'}</td>
                          <td className="mono" style={{ fontSize: 12 }}>{p.samples.join(' / ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}
