'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useAskData } from '@/context/AskDataContext';
import { CONNECTOR_CATALOG, type ConnectorCatalogItem } from '@/lib/connectorCatalog';
import type { SqlDialect } from '@/types/askdata';
import {
  IconArrowLeft,
  IconBolt,
  IconCheck,
  IconDatabase,
  IconDoc,
  IconLock,
} from '@/components/Icons';

const DEFAULT_TABLES_BY_ENGINE: Record<string, string[]> = {
  mysql: ['crm_dw.dws_crm_lead_conversion_wide', 'crm_dw.dim_channel_cost'],
  mssql: ['crm_dw.dbo.dws_crm_opp_funnel_wide', 'crm_dw.dbo.dws_crm_customer_lifecycle_wide', 'crm_dw.dbo.dws_crm_sales_activity_wide'],
  databricks: ['crm_prod.crm_dw.dws_crm_opp_funnel_wide', 'crm_prod.crm_dw.dws_crm_lead_conversion_wide'],
};

export default function NewDataSourceWizardPage() {
  const router = useRouter();
  const { addDataSource, openModal, showToast } = useAskData();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [selected, setSelected] = useState<ConnectorCatalogItem>(
    CONNECTOR_CATALOG.find((c) => c.id === 'mysql')!
  );
  const [name, setName] = useState('');
  const [host, setHost] = useState('');
  const [port, setPort] = useState('3306');
  const [user, setUser] = useState('readonly_user');
  const [password, setPassword] = useState('');
  const [databases, setDatabases] = useState('');
  const [testing, setTesting] = useState(false);
  const [testMessage, setTestMessage] = useState<string | null>(null);
  const [discoveredTables, setDiscoveredTables] = useState<string[]>([]);
  const [checkedTables, setCheckedTables] = useState<string[]>([]);

  const handleSelectType = (item: ConnectorCatalogItem) => {
    if (!item.supported) {
      showToast(`${item.name} 将在后续版本开放，当前优先支持 MySQL / SQL Server / Databricks`);
      return;
    }
    if (item.engine === 'excel') {
      openModal({ type: 'import_excel' });
      return;
    }
    setSelected(item);
    setPort(String(item.defaultPort || 3306));
    setTestMessage(null);
    setStep(2);
  };

  const handleTestConnection = async () => {
    if (selected.engine !== 'mysql' && selected.engine !== 'mssql') {
      setTestMessage('Databricks SQL Warehouse 请通过环境变量 DATABRICKS_SQL_URL 接入，已预载 Unity Catalog 示例表。');
      const defaults = DEFAULT_TABLES_BY_ENGINE.databricks;
      setDiscoveredTables(defaults);
      setCheckedTables(defaults);
      return;
    }

    setTesting(true);
    setTestMessage(null);
    try {
      const res = await fetch('/api/connectors/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          engine: selected.engine,
          host,
          port: Number(port),
          user,
          password,
          databases: databases
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; message?: string; tables?: string[] };
      setTestMessage(json.message || (json.ok ? '连接成功' : '连接失败'));
      if (json.ok && Array.isArray(json.tables) && json.tables.length > 0) {
        setDiscoveredTables(json.tables);
        setCheckedTables(json.tables.slice(0, 3));
      } else {
        const defaults = DEFAULT_TABLES_BY_ENGINE[selected.engine] || [];
        setDiscoveredTables(defaults);
        setCheckedTables(defaults);
      }
    } catch {
      setTestMessage('无法请求服务端连接测试接口');
    } finally {
      setTesting(false);
    }
  };

  const handleGoStep3 = () => {
    const engineKey = selected.engine || 'mysql';
    if (discoveredTables.length === 0) {
      const defaults = DEFAULT_TABLES_BY_ENGINE[engineKey] || [];
      setDiscoveredTables(defaults);
      setCheckedTables(defaults);
    }
    setStep(3);
  };

  const handleFinish = () => {
    const dialect: SqlDialect =
      selected.engine === 'mssql' ? 'tsql' : selected.engine === 'databricks' ? 'databricks' : 'mysql';
    const finalName = name.trim() || `${selected.name} (${host.trim() || 'CRM'})`;
    addDataSource({
      name: finalName,
      type: dialect,
      tables: checkedTables.length,
      desc: `主机 ${host.trim() || '内网副本'}:${port} · 数据库 ${databases.trim() || '全部可见库'}`,
    });
    router.push('/settings/datasources');
  };

  const categories: Array<{ key: ConnectorCatalogItem['category']; label: string }> = [
    { key: 'file', label: '文件' },
    { key: 'database', label: '数据库' },
    { key: 'bigdata', label: '大数据' },
  ];

  return (
    <div className="stack-lg">
      <div>
        <Link href="/settings/datasources" className="btn-link" style={{ marginBottom: 10 }}>
          <IconArrowLeft size={14} />返回数据源列表
        </Link>
        <h1 className="page-title">添加数据源</h1>
      </div>

      {/* 3-Step Indicator */}
      <div className="row-wrap" style={{ justifyContent: 'center', gap: 18 }}>
        {[
          { num: 1 as const, label: '选择类型' },
          { num: 2 as const, label: '配置连接' },
          { num: 3 as const, label: '添加数据表' },
        ].map((st) => (
          <div key={st.num} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <span
              className="user-avatar-circle tabular-nums"
              style={{
                width: 24,
                height: 24,
                background: step >= st.num ? 'var(--primary)' : 'var(--surface)',
                color: step >= st.num ? 'var(--primary-fg)' : 'var(--fg-muted)',
              }}
            >
              {st.num}
            </span>
            <span style={{ fontSize: 13, fontWeight: step === st.num ? 600 : 400, color: step === st.num ? 'var(--fg)' : 'var(--fg-muted)' }}>
              {st.label}
            </span>
          </div>
        ))}
      </div>

      {/* Step 1: Select Type */}
      {step === 1 && (
        <div className="stack-lg">
          {categories.map((cat) => (
            <div key={cat.key} className="stack-sm">
              <div className="section-title" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {cat.key === 'file' ? <IconDoc size={14} /> : <IconDatabase size={14} />}
                {cat.label}
              </div>
              <div className="grid-4">
                {CONNECTOR_CATALOG.filter((c) => c.category === cat.key).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="card card-interactive"
                    style={{
                      textAlign: 'left',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      opacity: item.supported ? 1 : 0.6,
                    }}
                    onClick={() => handleSelectType(item)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                      <strong style={{ fontSize: 14 }}>{item.name}</strong>
                      {item.supported ? (
                        <span className="badge badge-primary">可用</span>
                      ) : (
                        <span className="badge"><IconLock size={11} />后续</span>
                      )}
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{item.subtitle}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Step 2: Configure Connection */}
      {step === 2 && (
        <div className="card grid-2" style={{ gap: 28, padding: 28, alignItems: 'center' }}>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, textAlign: 'center' }}>
            <div className="empty-icon-box" style={{ width: 96, height: 96, borderRadius: 24 }}>
              <IconDatabase size={46} />
            </div>
            <div style={{ fontSize: 18, fontWeight: 600 }}>{selected.name}</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{selected.subtitle}</div>
            <div className="callout" style={{ maxWidth: 280 }}>
              如果数据库启用了防火墙，请将 AskData 服务端 IP 添加至只读访问白名单。
            </div>
          </div>

          <div className="stack-md">
            <div className="stack-sm">
              <label style={{ fontSize: 12, fontWeight: 500 }}>数据源名称</label>
              <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="输入数据源名称，留空将自动生成" />
            </div>

            <div className="grid-2">
              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 500 }}>主机</label>
                <input className="input mono" value={host} onChange={(e) => setHost(e.target.value)} placeholder="如：crm-ro.internal" />
              </div>
              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 500 }}>端口</label>
                <input className="input mono" value={port} onChange={(e) => setPort(e.target.value)} placeholder={String(selected.defaultPort || 3306)} />
              </div>
            </div>

            <div className="grid-2">
              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 500 }}>用户名</label>
                <input className="input mono" value={user} onChange={(e) => setUser(e.target.value)} placeholder="readonly_user" />
              </div>
              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 500 }}>密码</label>
                <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="仅用于服务端连接测试，不落盘" />
              </div>
            </div>

            <div className="stack-sm">
              <label style={{ fontSize: 12, fontWeight: 500 }}>数据库 DB</label>
              <input className="input mono" value={databases} onChange={(e) => setDatabases(e.target.value)} placeholder="多个请用英文逗号分隔，留空表示全部数据库" />
            </div>

            {testMessage && (
              <div className="callout" style={{ fontSize: 12 }}>{testMessage}</div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setStep(1)}>上一步</button>
              <div className="row-wrap">
                <button type="button" className="btn" disabled={testing} onClick={() => void handleTestConnection()}>
                  <IconBolt size={13} />{testing ? '正在测试...' : '测试连接'}
                </button>
                <button type="button" className="btn btn-primary" onClick={handleGoStep3}>
                  下一步：添加数据表
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 3: Pick Tables */}
      {step === 3 && (
        <div className="card stack-md" style={{ maxWidth: 680, margin: '0 auto', width: '100%' }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 600 }}>选择要接入的只读数据表 / 宽表</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>已自动排除系统元表，仅登记所选业务表</div>
          </div>
          <div className="stack-sm">
            {discoveredTables.map((tbl) => {
              const checked = checkedTables.includes(tbl);
              return (
                <label
                  key={tbl}
                  className="callout"
                  style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setCheckedTables((prev) => (prev.includes(tbl) ? prev.filter((x) => x !== tbl) : [...prev, tbl]))
                    }
                    style={{ width: 16, height: 16, accentColor: 'var(--primary)' }}
                  />
                  <span className="mono">{tbl}</span>
                </label>
              );
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <button type="button" className="btn" onClick={() => setStep(2)}>上一步</button>
            <button type="button" className="btn btn-primary" onClick={handleFinish}>
              <IconCheck size={14} />立即添加（已选 {checkedTables.length} 张表）
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
