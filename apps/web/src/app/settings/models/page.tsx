'use client';

import React, { useState } from 'react';
import { useAskData } from '@/context/AskDataContext';
import { Switch } from '@/components/Switch';
import { IconBolt, IconCpu, IconPlus, IconSettings, IconShield } from '@/components/Icons';

export default function ModelsPage() {
  const {
    state,
    openModal,
    setDefaultModelGroup,
    toggleModelEnabled,
    updateModelRoute,
    showToast,
  } = useAskData();
  const [selectedId, setSelectedId] = useState<string>(state.modelGroups[0]?.id || '');
  const active = state.modelGroups.find((g) => g.id === selectedId) || state.modelGroups[0];

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">模型网关与私有化路由</h1>
          <p className="page-subtitle">MVP 使用 DeepSeek OpenAI 兼容模式并锁定 metadata_only；后续可零改动切至 OpenAI 或内网 vLLM</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'create_model_group' })}>
          <IconPlus size={14} />新建模型组
        </button>
      </div>

      <div className="split-master-detail">
        <div className="split-left">
          {state.modelGroups.map((g) => (
            <button
              key={g.id}
              type="button"
              className={`nav-item ${active?.id === g.id ? 'active' : ''}`}
              style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
              onClick={() => setSelectedId(g.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 6 }}>
                <span style={{ fontWeight: 600, color: 'var(--fg)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <IconCpu size={13} />{g.name}
                </span>
                {g.isDefault && <span className="badge badge-primary">默认</span>}
              </div>
              <span className="mono" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{g.protocol} · {g.models.length} 模型</span>
            </button>
          ))}
        </div>

        <div className="split-right" style={{ justifyContent: 'flex-start', gap: 16 }}>
          {active && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{active.name}</h2>
                    {active.isDefault && <span className="badge badge-success">全站默认</span>}
                  </div>
                  <div className="mono" style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 4 }}>{active.baseUrl}</div>
                </div>
                {!active.isDefault && (
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => setDefaultModelGroup(active.id)}>
                    设为默认
                  </button>
                )}
              </div>

              <div className="callout callout-primary" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <IconShield size={15} />
                <span>PRIVACY_MODE：<strong>{active.privacy}</strong></span>
              </div>

              <div className="stack-sm">
                <div className="section-title">可用模型列表</div>
                {active.models.map((m) => (
                  <div key={m.id} className="card" style={{ padding: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>
                        {m.label} <span className="mono" style={{ fontSize: 12, color: 'var(--fg-muted)', fontWeight: 400 }}>{m.id}</span>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                        {m.provider} · 上下文 {(m.ctx / 1000).toFixed(0)}k · Fast: {m.fastTier} / Deep: {m.deepTier}
                      </div>
                    </div>
                    <div className="row-wrap">
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => openModal({ type: 'model_options', data: { groupId: active.id, modelId: m.id } })}
                      >
                        <IconSettings size={13} />选项
                      </button>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          void fetch('/api/models/probe', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              modelId: m.id,
                              protocol: active.protocol,
                              baseUrl: active.baseUrl,
                              privacyMode: active.privacy,
                              live: true,
                            }),
                          })
                            .then((r) => r.json())
                            .then((res: { message?: string; mode?: string }) => {
                              showToast(res.message || `模型 ${m.id} 探测完成（${res.mode || 'live'}）`);
                            })
                            .catch(() => showToast('模型探测接口暂不可用'));
                        }}
                      >
                        <IconBolt size={13} />实时探活
                      </button>
                      <Switch checked={m.enabled} onChange={() => toggleModelEnabled(active.id, m.id)} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="card stack-sm">
                <div className="section-title">任务路由绑定（Fast / Omni / Agent）</div>
                <div className="grid-3">
                  {(['fast', 'omni', 'agent'] as const).map((slot) => (
                    <div key={slot} className="stack-sm">
                      <label style={{ fontSize: 12, color: 'var(--fg-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                        {slot === 'fast' ? 'Fast（快速查数）' : slot === 'omni' ? 'Omni（报告总结）' : 'Agent（深度归因）'}
                      </label>
                      <select
                        className="select mono"
                        value={active.routes[slot]}
                        onChange={(e) => updateModelRoute(active.id, slot, e.target.value)}
                      >
                        {active.models.map((m) => (
                          <option key={m.id} value={m.id}>{m.id}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
