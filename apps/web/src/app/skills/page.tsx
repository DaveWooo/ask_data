'use client';

import React, { useState } from 'react';
import { useAskData } from '@/context/AskDataContext';
import { IconPlus, IconSave, IconWand } from '@/components/Icons';

export default function SkillsPage() {
  const { state, updateSkillPrompt, openModal } = useAskData();
  const [selectedId, setSelectedId] = useState<string>(state.skills[0]?.id || '');
  const active = state.skills.find((s) => s.id === selectedId) || state.skills[0];
  const [draft, setDraft] = useState<string>(active?.prompt || '');

  const handleSelect = (id: string) => {
    setSelectedId(id);
    const found = state.skills.find((s) => s.id === id);
    setDraft(found?.prompt || '');
  };

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">CRM 分析技能库</h1>
          <p className="page-subtitle">在首页输入框输入 / 即可挂载任意技能，统一分析框架与本地 Python 沙箱算子</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'create_skill' })}>
          <IconPlus size={14} />创建技能
        </button>
      </div>

      <div className="split-master-detail">
        <div className="split-left">
          {state.skills.map((sk) => (
            <button
              key={sk.id}
              type="button"
              className={`nav-item ${active?.id === sk.id ? 'active' : ''}`}
              style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 3 }}
              onClick={() => handleSelect(sk.id)}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 6 }}>
                <span style={{ fontWeight: 600, color: 'var(--fg)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <IconWand size={13} />{sk.name}
                </span>
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{sk.updated}</span>
              </div>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)', whiteSpace: 'normal', lineHeight: 1.4 }}>{sk.desc}</span>
            </button>
          ))}
        </div>
        <div className="split-right" style={{ justifyContent: 'flex-start', gap: 14 }}>
          {active && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{active.name}</h2>
                  <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fg-muted)' }}>{active.desc}</p>
                </div>
                <span className="badge badge-primary">{active.tag}</span>
              </div>

              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 600 }}>技能指令与沙箱约束 Prompt</label>
                <textarea
                  className="textarea mono"
                  rows={10}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-primary" onClick={() => updateSkillPrompt(active.id, draft)}>
                  <IconSave size={14} />保存技能指令
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
