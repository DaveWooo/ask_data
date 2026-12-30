'use client';

import React, { useState } from 'react';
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

export default function ConnectionsPage() {
  const { state, showToast } = useAskData();
  const [engine, setEngine] = useState<ConnectorEngine>('mssql');
  const [host, setHost] = useState('crm-ro.internal');
  const [port, setPort] = useState('1433');
  const [user, setUser] = useState('readonly_user');
  const [password, setPassword] = useState('');
  const [database, setDatabase] = useState('crm_dw');
  const [sql, setSql] = useState('SELECT TOP 10 [opp_id], [region_code], [stage_code] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide];');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [resultCols, setResultCols] = useState<string[]>([]);
  const [resultRows, setResultRows] = useState<Array<Record<string, unknown>>>([]);

  const switchEngine = (next: ConnectorEngine) => {
    setEngine(next);
    setPort(next === 'mssql' ? '1433' : '3306');
    setSql(
      next === 'mssql'
        ? 'SELECT TOP 10 [opp_id], [region_code], [stage_code] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide];'
        : 'SELECT `lead_id`, `channel_name`, `is_valid_lead` FROM `crm_dw`.`dws_crm_lead_conversion_wide` LIMIT 10;'
    );
    setStatusMsg(null);
  };

  const handleTest = async () => {
    setBusy(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/connectors/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine,
          host,
          port: Number(port),
          user,
          password,
          databases: database ? [database] : [],
        }),
      });
      const json = (await res.json()) as { message?: string };
      setStatusMsg(json.message || '连接测试完成');
      showToast(json.message || '连接测试完成');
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
      const res = await fetch('/api/connectors/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connector: {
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

        <div className="stack-sm">
          <label style={{ fontSize: 12, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <IconCode size={14} />只读查询 SQL（自动注入 TOP/LIMIT 1000 与超时）
          </label>
          <textarea className="textarea mono" rows={4} value={sql} onChange={(e) => setSql(e.target.value)} />
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button type="button" className="btn" disabled={busy} onClick={() => void handleTest()}>
            <IconDatabase size={14} />测试连接
          </button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void handleRunQuery()}>
            <IconBolt size={14} />执行只读查询
          </button>
        </div>

        {statusMsg && <div className="callout">{statusMsg}</div>}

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
    </div>
  );
}
