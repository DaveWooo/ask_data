'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import type { SkillScope } from '@/types/askdata';
import { IconPlus, IconSave, IconSparkles, IconTrash, IconWand, IconClose } from '@/components/Icons';

interface TemplateItem {
  id: string;
  name: string;
  desc: string;
  scope: SkillScope;
  prompt: string;
}

function buildClonedSkillId(tplId: string, existingIds: string[]): string {
  let n = existingIds.length + 1;
  while (existingIds.includes(`sk_${tplId}_${n}`)) {
    n += 1;
  }
  return `sk_${tplId}_${n}`;
}

export default function SkillsPage() {
  const { state, updateSkillMeta, deleteSkill, refreshMetaState, openModal, showToast } = useAskData();
  const [selectedId, setSelectedId] = useState<string>(state.skills[0]?.id || '');
  const active = state.skills.find((s) => s.id === selectedId) || state.skills[0];

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [descDraft, setDescDraft] = useState<string | null>(null);
  const [promptDraft, setPromptDraft] = useState<string | null>(null);
  const [polishInstruction, setPolishInstruction] = useState('');
  const [polishing, setPolishing] = useState(false);
  const [polishError, setPolishError] = useState<string | null>(null);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const mountedAgents = useMemo(
    () => (active ? state.agents.filter((a) => a.skills.includes(active.id)) : []),
    [state.agents, active]
  );

  const shownName = nameDraft !== null ? nameDraft : active?.name || '';
  const shownDesc = descDraft !== null ? descDraft : active?.desc || '';
  const shownPrompt = promptDraft !== null ? promptDraft : active?.prompt || '';
  const shownScope: SkillScope = active?.scope || 'both';

  const handleSelect = (id: string) => {
    setSelectedId(id);
    setNameDraft(null);
    setDescDraft(null);
    setPromptDraft(null);
    setPolishError(null);
  };

  const handleSave = () => {
    if (!active) return;
    updateSkillMeta(active.id, {
      name: shownName.trim() || active.name,
      desc: shownDesc.trim() || active.desc,
      prompt: shownPrompt,
    });
    setNameDraft(null);
    setDescDraft(null);
    setPromptDraft(null);
  };

  const handleLoadTemplates = async () => {
    setTemplateOpen((v) => !v);
    if (templates.length > 0) return;
    try {
      const res = await fetch('/api/skills/assist');
      const json = (await res.json()) as { ok?: boolean; templates?: TemplateItem[] };
      if (json.ok && Array.isArray(json.templates)) setTemplates(json.templates);
    } catch {
      showToast('加载模板失败');
    }
  };

  const handleCloneTemplate = async (tpl: TemplateItem) => {
    const nextSkill = {
      id: buildClonedSkillId(tpl.id, state.skills.map((s) => s.id)),
      name: `${tpl.name}（副本）`,
      tag: tpl.scope === 'chat' ? '仅对话' : tpl.scope === 'dashboard' ? '仅看板' : '对话和看板',
      scope: tpl.scope,
      owner: '林致远',
      isTemplate: false,
      updated: '刚刚',
      desc: tpl.desc,
      prompt: tpl.prompt,
    };
    try {
      await fetch('/api/workbench', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ skills: [nextSkill, ...state.skills] }),
      });
      await refreshMetaState();
      setSelectedId(nextSkill.id);
      setNameDraft(null);
      setDescDraft(null);
      setPromptDraft(null);
      setTemplateOpen(false);
      showToast(`已从模板「${tpl.name}」创建独立副本`);
    } catch {
      showToast('从模板新建失败');
    }
  };

  const handlePolish = async () => {
    if (!active) return;
    setPolishError(null);
    setPolishing(true);
    try {
      const res = await fetch('/api/skills/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'polish_skill',
          skillId: active.id,
          instruction: polishInstruction,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; message?: string; skill?: { prompt: string } };
      if (!json.ok) {
        setPolishError(json.error || '打磨失败');
        return;
      }
      setPolishInstruction('');
      setPromptDraft(null);
      await refreshMetaState();
      showToast(json.message || '技能已打磨并保存');
    } catch {
      setPolishError('请求技能打磨接口失败');
    } finally {
      setPolishing(false);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">CRM 分析技能库</h1>
          <p className="page-subtitle">
            支持 11 项官方结构化模板、适用范围控制（对话 / 看板）与挂载智能体后的对话式打磨
          </p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn" onClick={() => void handleLoadTemplates()}>
            <IconSparkles size={14} />从模板新建 (11 项)
          </button>
          <button type="button" className="btn btn-primary" onClick={() => openModal({ type: 'create_skill' })}>
            <IconPlus size={14} />空白新建
          </button>
        </div>
      </div>

      {templateOpen && (
        <div className="card stack-sm">
          <div style={{ fontWeight: 600, fontSize: 13 }}>选择官方模板创建副本（修改副本不影响原模板）</div>
          <div className="grid-3">
            {templates.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                className="card card-interactive"
                style={{ textAlign: 'left', padding: 12 }}
                onClick={() => void handleCloneTemplate(tpl)}
              >
                <div style={{ fontWeight: 600, fontSize: 13 }}>{tpl.name}</div>
                <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 4 }}>{tpl.desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}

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
                <span style={{ fontSize: 11, color: 'var(--fg-muted)' }}>{sk.tag}</span>
              </div>
              <span style={{ fontSize: 12, color: 'var(--fg-muted)', whiteSpace: 'normal', lineHeight: 1.4 }}>{sk.desc}</span>
            </button>
          ))}
        </div>

        <div className="split-right" style={{ justifyContent: 'flex-start', gap: 14 }}>
          {active && (
            <>
              <div className="grid-2">
                <div className="stack-sm">
                  <label style={{ fontSize: 12, fontWeight: 600 }}>技能名称</label>
                  <input className="input" value={shownName} onChange={(e) => setNameDraft(e.target.value)} />
                </div>
                <div className="stack-sm">
                  <label style={{ fontSize: 12, fontWeight: 600 }}>适用范围</label>
                  <div className="segmented" style={{ width: 'fit-content' }}>
                    {(
                      [
                        { key: 'both', label: '对话和看板' },
                        { key: 'chat', label: '仅对话' },
                        { key: 'dashboard', label: '仅看板' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        className={`seg-btn ${shownScope === opt.key ? 'active' : ''}`}
                        onClick={() => updateSkillMeta(active.id, { scope: opt.key })}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 600 }}>何时使用描述（供智能体自动判断触发）</label>
                <input
                  className="input"
                  value={shownDesc}
                  onChange={(e) => setDescDraft(e.target.value)}
                  placeholder="例如：每周一生成销售漏斗周报并定位下降原因时使用"
                />
              </div>

              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 600 }}>技能指令内容（## 用途 / ## 步骤 / ## 口径 / ## 输出）</label>
                <textarea
                  className="textarea mono"
                  rows={9}
                  value={shownPrompt}
                  onChange={(e) => setPromptDraft(e.target.value)}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-danger"
                  onClick={() => setDeleteTargetId(active.id)}
                >
                  <IconTrash size={14} />删除技能
                </button>
                <button type="button" className="btn btn-primary" onClick={handleSave}>
                  <IconSave size={14} />保存技能配置
                </button>
              </div>

              {/* AskTable Dialog Polish Card */}
              <div className="card stack-sm" style={{ background: 'var(--surface)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ fontWeight: 600, fontSize: 13 }}>通过对话打磨技能</div>
                  <div className="row-wrap">
                    {mountedAgents.length > 0 ? (
                      mountedAgents.map((ag) => (
                        <Link key={ag.id} href={`/agents/${ag.id}`} className="badge badge-primary">
                          已挂载：{ag.name}
                        </Link>
                      ))
                    ) : (
                      <span className="badge badge-warning">未挂载智能体（挂载后可用）</span>
                    )}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    className="input"
                    value={polishInstruction}
                    onChange={(e) => setPolishInstruction(e.target.value)}
                    placeholder="例如：输出前增加 Top 3 标杆团队对比，金额单位统一为万元"
                  />
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={polishing}
                    onClick={() => void handlePolish()}
                  >
                    <IconSparkles size={13} />{polishing ? '打磨中...' : '打磨补充'}
                  </button>
                </div>
                {polishError && <div className="callout callout-warning" style={{ fontSize: 12 }}>{polishError}</div>}
              </div>
            </>
          )}
        </div>
      </div>

      {deleteTargetId && (() => {
        const target = state.skills.find((s) => s.id === deleteTargetId);
        if (!target) return null;
        const bound = state.agents.filter((a) => a.skills.includes(target.id)).map((a) => a.name);
        return (
          <div className="modal-backdrop" onClick={() => !deleting && setDeleteTargetId(null)}>
            <div className="modal-card stack-md" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>确认删除技能</h2>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleteTargetId(null)} disabled={deleting}>
                  <IconClose size={16} />
                </button>
              </div>
              <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--fg-muted)' }}>
                确定要删除技能「<strong style={{ color: 'var(--fg)' }}>{target.name}</strong>」吗？删除后不可恢复。
                {bound.length > 0 && (
                  <div className="callout callout-warning" style={{ marginTop: 10, fontSize: 12 }}>
                    该技能当前已挂载至 {bound.length} 个智能体（{bound.join('、')}），删除时将自动解除挂载。
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={() => setDeleteTargetId(null)} disabled={deleting}>取消</button>
                <button
                  type="button"
                  className="btn btn-danger"
                  disabled={deleting}
                  onClick={async () => {
                    setDeleting(true);
                    try {
                      await deleteSkill(target.id);
                      const remaining = state.skills.filter((s) => s.id !== target.id);
                      setSelectedId(remaining[0]?.id || '');
                      setNameDraft(null);
                      setDescDraft(null);
                      setPromptDraft(null);
                      setDeleteTargetId(null);
                    } finally {
                      setDeleting(false);
                    }
                  }}
                >
                  <IconTrash size={14} />{deleting ? '删除中...' : '确认删除'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
