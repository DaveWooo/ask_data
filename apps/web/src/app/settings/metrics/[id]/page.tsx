'use client';

import React, { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { MetricStatusBadge, Switch } from '@/components/Switch';
import type { SqlDialect } from '@/types/askdata';
import { IconArrowLeft, IconCheck, IconClock, IconCode, IconRefresh } from '@/components/Icons';

export default function MetricDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { state, toggleMetric, verifyMetric, updateMetricDef, updateMetricSql, showToast } = useAskData();
  const metric = useMemo(() => state.metrics.find((m) => m.id === id) || state.metrics[0], [state.metrics, id]);
  const [dialect, setDialect] = useState<SqlDialect>('tsql');
  const [transpiling, setTranspiling] = useState(false);

  if (!metric) {
    return (
      <div className="card empty-state">
        <div style={{ fontWeight: 600 }}>未找到该指标</div>
        <Link href="/settings/metrics" className="btn">返回指标库</Link>
      </div>
    );
  }

  const isDraft = metric.status === 'draft';

  const handleTranspile = async () => {
    setTranspiling(true);
    try {
      const res = await fetch('/api/transpile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sql: metric.sqls[dialect],
          sourceDialect: dialect,
        }),
      });
      if (res.ok) {
        const json = await res.json();
        if (json.dialects) {
          (['tsql', 'mysql', 'databricks'] as SqlDialect[]).forEach((d) => {
            if (d !== dialect && json.dialects[d]) {
              updateMetricSql(metric.id, d, json.dialects[d]);
            }
          });
          showToast('已自动转译并同步 T-SQL / MySQL / Databricks 三方言 SQL');
        }
      }
    } catch {
      showToast('转译接口暂不可用');
    } finally {
      setTranspiling(false);
    }
  };

  return (
    <div className="stack-lg">
      <div>
        <Link href="/settings/metrics" className="btn-link" style={{ marginBottom: 10 }}>
          <IconArrowLeft size={14} />所有指标
        </Link>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="page-title">{metric.name}</h1>
              <MetricStatusBadge status={metric.status} />
            </div>
            <p className="page-subtitle mono">
              {metric.code} · {metric.domain} · 负责人 {metric.owner}
            </p>
          </div>
          <div className="row-wrap">
            <button type="button" className="btn btn-sm" disabled={transpiling} onClick={handleTranspile}>
              <IconRefresh size={13} />{transpiling ? '正在转译...' : '自动同步三方言'}
            </button>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => verifyMetric(metric.id)}>
              <IconCheck size={13} />试跑验证通过并解锁开关
            </button>
          </div>
        </div>
      </div>

      {/* Role Publishing Switches */}
      <div className="grid-2">
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 600 }}>对管理层开放</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
              {isDraft ? '需先试跑验证通过后方可切换' : '允许大区总监查看指标结果（SQL 物理剥离）'}
            </div>
          </div>
          <Switch checked={metric.mgmtOpen} disabled={isDraft} onChange={() => toggleMetric(metric.id, 'mgmt')} />
        </div>
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontWeight: 600 }}>对执行层开放</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
              {isDraft ? '需先试跑验证通过后方可切换' : '允许一线销售在本人 RLS 范围内查询'}
            </div>
          </div>
          <Switch checked={metric.execOpen} disabled={isDraft} onChange={() => toggleMetric(metric.id, 'exec')} />
        </div>
      </div>

      {/* Editable Definition */}
      <div className="card stack-sm">
        <label style={{ fontSize: 13, fontWeight: 600 }}>业务口径定义（面向业务层解释，不含底层表名）</label>
        <textarea
          className="textarea textarea-surface"
          rows={3}
          value={metric.definition}
          onChange={(e) => updateMetricDef(metric.id, e.target.value)}
        />
      </div>

      {/* 3-Dialect SQL Viewer/Editor */}
      <div className="card stack-sm">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <IconCode size={15} />三方言 SQL 脚本（仅数据分析师可见与编辑）
          </div>
          <div className="segmented">
            {(['tsql', 'mysql', 'databricks'] as SqlDialect[]).map((d) => (
              <button
                key={d}
                type="button"
                className={`seg-btn ${dialect === d ? 'active' : ''}`}
                onClick={() => setDialect(d)}
              >
                {d === 'tsql' ? 'SQL Server (T-SQL)' : d === 'mysql' ? 'MySQL 8.0' : 'Databricks'}
              </button>
            ))}
          </div>
        </div>
        <textarea
          className="textarea mono"
          rows={9}
          value={metric.sqls[dialect]}
          onChange={(e) => updateMetricSql(metric.id, dialect, e.target.value)}
        />
      </div>

      {/* Release Audit Timeline */}
      <div className="card stack-sm">
        <div style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <IconClock size={15} />发布与授权审计记录
        </div>
        <div className="stack-sm">
          {metric.audit.map((a, idx) => (
            <div key={idx} className="callout" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
              <div>
                <strong>{a.action}</strong> · <span style={{ color: 'var(--fg-muted)' }}>{a.actor}</span>
                <div style={{ color: 'var(--fg-secondary)', marginTop: 2 }}>{a.note}</div>
              </div>
              <span className="tabular-nums" style={{ color: 'var(--fg-muted)', flexShrink: 0 }}>{a.time}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
