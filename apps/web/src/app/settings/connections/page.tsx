'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import type { ConnectorEngine } from '@/lib/connectorCatalog';
import {
  IconArrowUpRight,
  IconBolt,
  IconCode,
  IconDatabase,
  IconLock,
} from '@/components/Icons';

const DEFAULT_SQL: Record<ConnectorEngine, string> = {
  mssql: 'SELECT TOP 10 [opp_id], [region_code], [stage_code] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide];',
  mysql: 'SELECT `lead_id`, `channel_name`, `is_valid_lead` FROM `crm_dw`.`dws_crm_lead_conversion_wide` LIMIT 10;',
};

export default function ConnectionsPage() {
  const { state, showToast } = useAskData();
  const [engine, setEngine] = useState<ConnectorEngine>('mssql');
  const [host, setHost] = useState('crm-ro.internal');
  const [port, setPort] = useState('1433');
  const [user, setUser] = useState('readonly_user');
  const [password, setPassword] = useState('');
  const [database, setDatabase] = useState('crm_dw');
  const [sql, setSql] = useState(DEFAULT_SQL.mssql);
  const [question, setQuestion] = useState('按渠道统计近 30 天有效线索数');
  const [mode, setMode] = useState<'direct' | 'nl'>('direct');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [resultCols, setResultCols] = useState<string[]>([]);
  const [resultRows, setResultRows] = useState<Array<Record<string, unknown>>>([]);
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const [generatedSql, setGeneratedSql] = useState<string>('');
  const [lastError, setLastError] = useState<string>('');
  const [lastFailedSql, setLastFailedSql] = useState<string>('');
  const [nlAttempts, setNlAttempts] = useState(0);
  const [perfReport, setPerfReport] = useState<{
    score: number;
    grade: string;
    summary: string;
    findings: Array<{ level: string; code: string; message: string; suggestion: string }>;
  } | null>(null);
  const [perfBusy, setPerfBusy] = useState(false);
  const [trainQuestion, setTrainQuestion] = useState('');
  const [trainSql, setTrainSql] = useState('');
  const [trainMsg, setTrainMsg] = useState<string | null>(null);
  const [trainBusy, setTrainBusy] = useState(false);
  const [files, setFiles] = useState<Array<{
    id: string;
    fileName: string;
    format: string;
    rowCount: number;
    tables: Array<{ name: string; rowCount: number; columns: number }>;
    piiColumns: string[];
    schema?: Array<{ fields: Array<{ name: string }> }>;
  }>>([]);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileDatasetId, setFileDatasetId] = useState<string>('');
  const [fileTable, setFileTable] = useState<string>('');
  const [fileSql, setFileSql] = useState('');
  const [fileCols, setFileCols] = useState<string[]>([]);
  const [fileRows, setFileRows] = useState<Array<Record<string, unknown>>>([]);
  const [fileMsg, setFileMsg] = useState<string | null>(null);
  const [fileRunBusy, setFileRunBusy] = useState(false);

  const loadFiles = async () => {
    setFileLoading(true);
    try {
      const res = await fetch('/api/files');
      const json = (await res.json()) as {
        ok?: boolean;
        datasets?: Array<{
          id: string;
          fileName: string;
          format: string;
          rowCount: number;
          tables: Array<{ name: string; rowCount: number; columns: number }>;
          piiColumns: string[];
          schema?: Array<{ fields: Array<{ name: string }> }>;
        }>;
      };
      setFiles(json.datasets || []);
    } catch {
      setFileMsg('无法读取文件数据集列表');
    } finally {
      setFileLoading(false);
    }
  };

  const handleQueryFile = async () => {
    if (!fileDatasetId) {
      setFileMsg('请先选择已导入的文件数据集');
      return;
    }
    setFileRunBusy(true);
    setFileMsg(null);
    try {
      const res = await fetch('/api/files/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          datasetId: fileDatasetId,
          table: fileTable || undefined,
          sql: fileSql,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        columns?: string[];
        rows?: Array<Record<string, unknown>>;
        rowCount?: number;
        error?: string;
        code?: string;
      };
      if (json.ok) {
        setFileCols(json.columns || []);
        setFileRows(json.rows || []);
        setFileMsg(`查询成功：返回 ${json.rowCount ?? 0} 行`);
      } else {
        setFileCols([]);
        setFileRows([]);
        setFileMsg(`${json.error || '查询失败'}${json.code ? `（${json.code}）` : ''}`);
      }
    } catch {
      setFileMsg('无法调用文件查询接口');
    } finally {
      setFileRunBusy(false);
    }
  };

  const semanticTables = useMemo(() => {
    return Object.entries(state.tableMeta).map(([name, meta]) => ({
      fullName: name,
      name,
      remark: meta.remark,
      columns: meta.fields.map((f) => ({
        name: f.name,
        type: f.type,
        remark: f.remark,
        semType: f.semType,
        hidden: f.hidden,
        mask: f.mask,
      })),
    }));
  }, [state.tableMeta]);

  const switchEngine = (next: ConnectorEngine) => {
    setEngine(next);
    setPort(next === 'mssql' ? '1433' : '3306');
    setSql(DEFAULT_SQL[next]);
    setStatusMsg(null);
    setConnectionId(null);
    setGeneratedSql('');
    setLastError('');
    setLastFailedSql('');
    setNlAttempts(0);
  };

  const handleTest = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine,
          host,
          port: Number(port),
          user,
          password,
          databases: database ? [database] : [],
          test: true,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        connection?: { id: string };
        testResult?: { message?: string };
      };
      if (json.ok && json.connection) {
        setConnectionId(json.connection.id);
        setStatusMsg(
          `${json.testResult?.message || '连接测试通过'}；连接已在服务端登记，后续查询与 NL2SQL 不再传输密码`
        );
        showToast('连接测试通过并已登记');
      } else {
        setConnectionId(null);
        setStatusMsg(json.error || '连接失败');
      }
    } catch {
      setStatusMsg('无法调用服务端连接器测试接口');
    } finally {
      setBusy(false);
    }
  };

  const handleRunQuery = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      if (mode === 'nl') {
        const res = await fetch('/api/sql/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question,
            dialect: engine === 'mssql' ? 'tsql' : 'mysql',
            role: state.role,
            tables: semanticTables,
            connectionId: connectionId || undefined,
            connector: connectionId
              ? undefined
              : { engine, host, port: Number(port), user, password, databases: database ? [database] : [] },
            lastError: lastError || undefined,
            lastSql: lastFailedSql || undefined,
          }),
        });
        const json = (await res.json()) as {
          ok?: boolean;
          sql?: string;
          source?: string;
          executed?: boolean;
          columns?: string[];
          rows?: Array<Record<string, unknown>>;
          rowCount?: number;
          latencyMs?: number;
          error?: string;
          code?: string;
          generatedSql?: string;
        };
        setNlAttempts((n) => n + 1);
        if (json.sql) setGeneratedSql(json.sql);
        if (json.ok && json.executed) {
          const cols = json.columns || [];
          setResultCols(cols);
          setResultRows(json.rows || []);
          setSql(json.sql || '');
          setLastError('');
          setLastFailedSql('');
          setStatusMsg(
            `NL2SQL 生成（${json.source === 'llm' ? '大模型' : '本地模板'}）并执行成功：返回 ${json.rowCount ?? 0} 行（耗时 ${json.latencyMs ?? 0}ms）`
          );
        } else {
          const errText = json.error || 'SQL 生成或执行失败';
          setLastError(errText);
          setLastFailedSql(json.sql || json.generatedSql || '');
          setStatusMsg(
            `${errText}${json.code ? `（${json.code}）` : ''}${
              lastError ? '；可将错误信息回传给模型修正后重试' : ''
            }`
          );
        }
        return;
      }

      const res = await fetch('/api/connectors/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connectionId: connectionId || undefined,
          connector: connectionId
            ? undefined
            : {
                engine,
                host,
                port: Number(port),
                user,
                password,
                databases: database ? [database] : [],
              },
          sql,
          role: state.role,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        columns?: string[];
        rows?: Array<Record<string, unknown>>;
        rowCount?: number;
        latencyMs?: number;
        error?: string;
      };
      if (json.ok) {
        setResultCols(json.columns || []);
        setResultRows(json.rows || []);
        setStatusMsg(`查询成功：返回 ${json.rowCount ?? 0} 行（耗时 ${json.latencyMs ?? 0}ms）`);
      } else {
        setResultCols([]);
        setResultRows([]);
        setStatusMsg(json.error || '查询未通过或连接不可达');
      }
    } catch {
      setStatusMsg('无法调用服务端查询接口');
    } finally {
      setBusy(false);
    }
  };

  const handleAnalyzePerformance = async () => {
    setPerfBusy(true);
    try {
      const res = await fetch('/api/sql/performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        score?: number;
        grade?: string;
        summary?: string;
        findings?: Array<{ level: string; code: string; message: string; suggestion: string }>;
        error?: string;
      };
      if (json.ok) {
        setPerfReport({
          score: json.score ?? 0,
          grade: json.grade || 'D',
          summary: json.summary || '',
          findings: json.findings || [],
        });
        showToast(`SQL 性能评分 ${json.score ?? 0}（${json.grade}）`);
      } else {
        showToast(json.error || 'SQL 性能分析失败');
      }
    } catch {
      showToast('无法调用 SQL 性能分析接口');
    } finally {
      setPerfBusy(false);
    }
  };

  const handleSaveTraining = async () => {
    setTrainBusy(true);
    setTrainMsg(null);
    try {
      const res = await fetch('/api/training', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataset: connectionId || 'demo',
          question: trainQuestion,
          sql: trainSql || sql,
          dialect: engine === 'mssql' ? 'tsql' : 'mysql',
          source: 'manual',
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; sample?: { id: string } };
      if (json.ok && json.sample) {
        setTrainMsg(`已收录训练样本（${json.sample.id}），后续 NL2SQL 会把它作为 few-shot 参考`);
        showToast('训练样本已保存');
        setTrainQuestion('');
        setTrainSql('');
      } else {
        setTrainMsg(json.error || '训练样本未通过校验');
        showToast(json.error || '训练样本未通过校验');
      }
    } catch {
      setTrainMsg('无法调用训练集接口');
    } finally {
      setTrainBusy(false);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">数据接入（SQL Server / MySQL 连接器）</h1>
          <p className="page-subtitle">在服务端通过 mssql / mysql2 只读直连执行查询，强制只读防注入与超时保护，密码不落浏览器存储</p>
        </div>
        <div className="row-wrap">
          <Link href="/settings/datasources/new" className="btn btn-sm">
            添加数据源向导 <IconArrowUpRight size={13} />
          </Link>
          <Link href="/settings/collections" className="btn btn-sm">
            管理采集表 <IconArrowUpRight size={13} />
          </Link>
        </div>
      </div>

      <div className="card stack-md">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div className="segmented">
            <button type="button" className={`seg-btn ${engine === 'mssql' ? 'active' : ''}`} onClick={() => switchEngine('mssql')}>
              SQL Server 2022 (1433)
            </button>
            <button type="button" className={`seg-btn ${engine === 'mysql' ? 'active' : ''}`} onClick={() => switchEngine('mysql')}>
              MySQL 8.0 (3306)
            </button>
          </div>
          <span className="badge badge-primary">
            <IconLock size={12} />只读意图 · 超时保护 · 防注入
          </span>
        </div>

        <div className="grid-4">
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>主机</label>
            <input className="input mono" value={host} onChange={(e) => setHost(e.target.value)} />
          </div>
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>端口</label>
            <input className="input mono" value={port} onChange={(e) => setPort(e.target.value)} />
          </div>
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>用户名</label>
            <input className="input mono" value={user} onChange={(e) => setUser(e.target.value)} />
          </div>
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>密码</label>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="不落盘" />
          </div>
        </div>

        <div className="stack-sm">
          <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>数据库名</label>
          <input className="input mono" value={database} onChange={(e) => setDatabase(e.target.value)} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
          <div className="segmented">
            <button type="button" className={`seg-btn ${mode === 'direct' ? 'active' : ''}`} onClick={() => setMode('direct')}>
              手写 SQL（分析师调试）
            </button>
            <button type="button" className={`seg-btn ${mode === 'nl' ? 'active' : ''}`} onClick={() => setMode('nl')}>
              自然语言生成 SQL（NL2SQL）
            </button>
          </div>
          {connectionId ? (
            <span className="badge badge-success">
              <IconLock size={12} />连接已登记：{connectionId}
            </span>
          ) : (
            <span className="badge">未登记连接（查询时临时携带连接参数）</span>
          )}
        </div>

        {mode === 'nl' ? (
          <>
            <div className="stack-sm">
              <label style={{ fontSize: 12, fontWeight: 500 }}>用自然语言描述你要查的数据</label>
              <input
                className="input"
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="例如：按渠道统计近 30 天有效线索数"
              />
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                已加载 {semanticTables.length} 张表的语义元数据（字段备注来自「表与字段语义」配置）；模型生成的 SQL
                会在服务端经过只读校验、禁止 SELECT *、表白名单校验后再执行。
              </div>
            </div>
            {generatedSql && (
              <div className="stack-sm">
                <div style={{ fontSize: 12, fontWeight: 600 }}>生成的 SQL（已通过安全校验）</div>
                <pre className="code-block mono" style={{ margin: 0, maxHeight: 160, overflow: 'auto' }}>{generatedSql}</pre>
              </div>
            )}
            {lastError && (
              <div className="callout callout-warning" style={{ fontSize: 12 }}>
                上一次执行报错：{lastError}
                <div style={{ marginTop: 6 }}>
                  <button type="button" className="btn btn-sm" onClick={() => void handleRunQuery()}>
                    让模型带着错误信息修正并重试
                  </button>
                </div>
              </div>
            )}
          </>
        ) : (
          <div className="stack-sm">
            <label style={{ fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <IconCode size={14} />只读查询 SQL（自动注入 TOP/LIMIT 1000 与超时）
            </label>
            <textarea className="textarea mono" rows={4} value={sql} onChange={(e) => setSql(e.target.value)} />
          </div>
        )}

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" disabled={busy} onClick={() => void handleTest()}>
            <IconDatabase size={14} />测试连接并登记
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void handleRunQuery()}>
            <IconBolt size={14} />{mode === 'nl' ? '生成并执行只读查询' : '执行只读查询'}
          </button>
        </div>

        {statusMsg && <div className="callout">{statusMsg}</div>}
        {nlAttempts > 1 && mode === 'nl' && (
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>已完成 {nlAttempts} 轮自然语言查询</div>
        )}

        {resultCols.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>{resultCols.map((c) => <th key={c} className="mono">{c}</th>)}</tr>
              </thead>
              <tbody>
                {resultRows.map((row, i) => (
                  <tr key={i}>
                    {resultCols.map((c) => <td key={c} className="tabular-nums">{String(row[c] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* 文件数据集（CSV / Excel 上传） */}
      <div className="card stack-sm">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>文件数据集查询（CSV / Excel 上传，内存只读执行）</div>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm" disabled={fileLoading} onClick={() => void loadFiles()}>
              {fileLoading ? '读取中...' : '刷新文件数据集'}
            </button>
            <Link href="/settings/datasources/new" className="btn btn-sm">
              上传新文件
            </Link>
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
          支持 SELECT 字段 / WHERE / GROUP BY / ORDER BY / LIMIT 与 COUNT、SUM、AVG、MIN、MAX 聚合；上传时已自动脱敏手机号、邮箱、联系人、身份证、银行卡列。
        </div>
        {files.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
            {fileLoading ? '正在加载...' : '还没有文件数据集，请先在「添加数据源向导」上传 CSV / Excel。'}
          </div>
        ) : (
          <div className="grid-3">
            <div className="stack-sm">
              <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>文件数据集</label>
              <select
                className="select"
                value={fileDatasetId}
                onChange={(e) => {
                  const id = e.target.value;
                  setFileDatasetId(id);
                  const f = files.find((x) => x.id === id);
                  setFileTable(f?.tables[0]?.name || '');
                  const cols = (f?.schema?.[0]?.fields || []).slice(0, 4).map((c) => c.name);
                  setFileSql(
                    f && f.tables[0]
                      ? `SELECT ${cols.length ? cols.join(', ') : '字段1, 字段2'} FROM ${f.tables[0].name} LIMIT 10`
                      : ''
                  );
                }}
              >
                <option value="">请选择文件数据集</option>
                {files.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.fileName}（{f.format.toUpperCase()} · {f.rowCount} 行 · {f.tables.length} 表）
                  </option>
                ))}
              </select>
            </div>
            <div className="stack-sm">
              <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>表（工作表）</label>
              <select className="select" value={fileTable} onChange={(e) => setFileTable(e.target.value)}>
                <option value="">默认第一张表</option>
                {(files.find((f) => f.id === fileDatasetId)?.tables || []).map((t) => (
                  <option key={t.name} value={t.name}>
                    {t.name}（{t.rowCount} 行 × {t.columns} 列）
                  </option>
                ))}
              </select>
            </div>
            <div className="stack-sm">
              <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>已脱敏列</label>
              <div style={{ fontSize: 12 }}>
                {(files.find((f) => f.id === fileDatasetId)?.piiColumns || []).join('、') || '未检测到敏感列'}
              </div>
            </div>
          </div>
        )}
        {files.length > 0 && (
          <>
            <div className="stack-sm">
              <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>只读查询 SQL（禁止 SELECT *，需显式列名字段）</label>
              <textarea
                className="textarea mono"
                rows={3}
                value={fileSql}
                onChange={(e) => setFileSql(e.target.value)}
              />
            </div>
            <div className="row-wrap">
              <button type="button" className="btn btn-primary btn-sm" disabled={fileRunBusy} onClick={() => void handleQueryFile()}>
                {fileRunBusy ? '执行中...' : '执行文件查询'}
              </button>
              {fileMsg && <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{fileMsg}</span>}
            </div>
          </>
        )}
        {fileCols.length > 0 && (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>{fileCols.map((c) => <th key={c} className="mono">{c}</th>)}</tr>
              </thead>
              <tbody>
                {fileRows.map((row, i) => (
                  <tr key={i}>
                    {fileCols.map((c) => <td key={c} className="tabular-nums">{String(row[c] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* SQL 静态性能分析 */}
      <div className="card stack-sm">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontWeight: 600, fontSize: 13 }}>SQL 性能分析（静态检查，不连接数据库）</div>
          <button type="button" className="btn btn-sm" disabled={perfBusy} onClick={() => void handleAnalyzePerformance()}>
            {perfBusy ? '分析中...' : '分析当前 SQL'}
          </button>
        </div>
        {perfReport ? (
          <div className="stack-sm">
            <div className="row-wrap">
              <span className={`badge ${perfReport.grade === 'A' ? 'badge-success' : perfReport.grade === 'D' ? 'badge-warning' : ''}`}>
                性能评分 {perfReport.score} · {perfReport.grade}
              </span>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{perfReport.summary}</span>
            </div>
            {perfReport.findings.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>未发现明显性能问题。</div>
            ) : (
              <div className="stack-sm">
                {perfReport.findings.map((f) => (
                  <div key={f.code} className="callout" style={{ fontSize: 12 }}>
                    <strong>[{f.level}] {f.code}</strong>：{f.message}
                    <div style={{ color: 'var(--fg-muted)', marginTop: 2 }}>建议：{f.suggestion}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
            点击「分析当前 SQL」：检查全表扫描、SELECT *、字段函数导致索引失效、前置通配 LIKE、缺少 LIMIT/TOP、JOIN 无 ON 等常见问题。
          </div>
        )}
      </div>

      {/* 训练集（Golden SQL） */}
      <div className="card stack-sm">
        <div style={{ fontWeight: 600, fontSize: 13 }}>训练集（问题 + 正确 SQL，作为 NL2SQL 的 few-shot 参考）</div>
        <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
          保存时会校验：必须是只读查询、不能使用 SELECT *、表名必须带 schema（如 crm_dw.dbo.dws_crm_opp_funnel_wide），且同一数据源内问题不能重复。
        </div>
        <div className="grid-2">
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>用户问题</label>
            <input
              className="input"
              value={trainQuestion}
              onChange={(e) => setTrainQuestion(e.target.value)}
              placeholder="例如：按渠道统计 2026 年 11 月有效线索数"
            />
          </div>
          <div className="stack-sm">
            <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>正确 SQL（留空则使用上方当前 SQL）</label>
            <input
              className="input mono"
              value={trainSql}
              onChange={(e) => setTrainSql(e.target.value)}
              placeholder="SELECT channel_name, COUNT(*) AS cnt FROM crm_dw.dws_crm_lead_conversion_wide GROUP BY channel_name;"
            />
          </div>
        </div>
        <div className="row-wrap">
          <button
            type="button"
            className="btn btn-sm"
            disabled={trainBusy || !trainQuestion.trim()}
            onClick={() => void handleSaveTraining()}
          >
            {trainBusy ? '保存中...' : '收录到训练集'}
          </button>
          {trainMsg && <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{trainMsg}</span>}
        </div>
      </div>
    </div>
  );
}
