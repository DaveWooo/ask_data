'use client';

import React, { use, useMemo } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { IconArrowLeft, IconDatabase, IconShield } from '@/components/Icons';

export default function PolicyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { state, updatePolicy, togglePolicyMask, openModal, showToast } = useAskData();
  const policy = useMemo(() => state.policies.find((p) => p.id === id) || state.policies[0], [state.policies, id]);

  if (!policy) {
    return (
      <div className="card empty-state">
        <div style={{ fontWeight: 600 }}>未找到该策略</div>
        <Link href="/settings/policies" className="btn">返回策略列表</Link>
      </div>
    );
  }

  const previewWhere =
    policy.effect === 'allow' && policy.rlsField
      ? `WHERE ([is_test] = 0 OR [stage_code] = '5') AND [${policy.rlsField}] ${policy.rlsOp || 'IN'} (${policy.rlsVar === 'region' ? "'CN_EAST'" : "'u_1028'"})`
      : '-- 当前为拒绝策略或未配置行级过滤';

  return (
    <div className="stack-lg">
      <div>
        <Link href="/settings/policies" className="btn-link" style={{ marginBottom: 10 }}>
          <IconArrowLeft size={14} />所有策略
        </Link>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <h1 className="page-title">{policy.name}</h1>
            <span className={`badge ${policy.effect === 'allow' ? 'badge-success' : 'badge-danger'}`}>
              {policy.effect === 'allow' ? '允许 (Allow)' : '拒绝 (Deny)'}
            </span>
          </div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => showToast('策略规则已即时生效并记录审计')}>
            <IconShield size={13} />保存策略
          </button>
        </div>
      </div>

      {/* Name & Effect */}
      <div className="card grid-2">
        <div className="stack-sm">
          <label style={{ fontSize: 12, fontWeight: 600 }}>策略名称</label>
          <input
            className="input"
            value={policy.name}
            onChange={(e) => updatePolicy(policy.id, { name: e.target.value })}
          />
        </div>
        <div className="stack-sm">
          <label style={{ fontSize: 12, fontWeight: 600 }}>策略效果（Deny 优先于 Allow）</label>
          <div className="segmented" style={{ width: 'fit-content' }}>
            <button type="button" className={`seg-btn ${policy.effect === 'allow' ? 'active' : ''}`} onClick={() => updatePolicy(policy.id, { effect: 'allow' })}>允许</button>
            <button type="button" className={`seg-btn ${policy.effect === 'deny' ? 'active' : ''}`} onClick={() => updatePolicy(policy.id, { effect: 'deny' })}>拒绝</button>
          </div>
        </div>
      </div>

      {/* Sources */}
      <div className="card stack-sm">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div className="section-title">适用数据源</div>
          <button type="button" className="btn btn-sm" onClick={() => openModal({ type: 'pick_datasource', data: { policyId: policy.id } })}>
            <IconDatabase size={13} />选择数据源
          </button>
        </div>
        <div className="row-wrap">
          {policy.sources.length === 0 ? (
            <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>暂未选择数据源</span>
          ) : (
            policy.sources.map((sid) => {
              const ds = state.dataSources.find((d) => d.id === sid);
              return (
                <Link key={sid} href={`/settings/datasources/${sid}`} className="badge badge-primary">
                  <IconDatabase size={12} />{ds?.name || sid}
                </Link>
              );
            })
          )}
        </div>
      </div>

      {/* Field Rules & RLS */}
      <div className="card stack-md">
        <div className="section-title">表规则与角色变量行级过滤（RLS）</div>
        <div className="callout">当前表/字段匹配规则：<strong>{policy.tableRule}</strong></div>
        {policy.effect === 'allow' && (
          <>
            <div className="grid-3">
              <div className="stack-sm">
                <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>过滤字段</label>
                <input
                  className="input mono"
                  value={policy.rlsField}
                  onChange={(e) => updatePolicy(policy.id, { rlsField: e.target.value })}
                  placeholder="region_code"
                />
              </div>
              <div className="stack-sm">
                <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>操作符</label>
                <select
                  className="select mono"
                  value={policy.rlsOp || 'IN'}
                  onChange={(e) => updatePolicy(policy.id, { rlsOp: e.target.value })}
                >
                  <option value="IN">IN</option>
                  <option value="=">=</option>
                </select>
              </div>
              <div className="stack-sm">
                <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>角色变量名</label>
                <select
                  className="select mono"
                  value={policy.rlsVar || 'region'}
                  onChange={(e) => updatePolicy(policy.id, { rlsVar: e.target.value })}
                >
                  <option value="region">{'{{region}}'}</option>
                  <option value="user_id">{'{{user_id}}'}</option>
                </select>
              </div>
            </div>
            <div className="stack-sm">
              <label style={{ fontSize: 12, color: 'var(--fg-muted)' }}>SQLGlot 实时注入预览</label>
              <pre className="code-block mono">{previewWhere}</pre>
            </div>
          </>
        )}
      </div>

      {/* PII Masking */}
      <div className="card stack-sm">
        <div className="section-title">敏感字段脱敏勾选（PII Masking）</div>
        <div className="row-wrap" style={{ gap: 16 }}>
          {Object.entries(policy.masking).map(([col, enabled]) => (
            <label key={col} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
              <input
                type="checkbox"
                checked={enabled}
                onChange={() => togglePolicyMask(policy.id, col)}
                style={{ width: 16, height: 16, accentColor: 'var(--primary)' }}
              />
              <span className="mono">{col}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}
