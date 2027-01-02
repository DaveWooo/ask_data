'use client';

import React, { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { getOpenMetricsForRole } from '@/data/seed';
import { useAskData } from '@/context/AskDataContext';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { MetricStatusBadge, Switch } from '@/components/Switch';
import type { ShareScope } from '@/types/askdata';
import {
  IconArrowLeft,
  IconArrowUpRight,
  IconDatabase,
  IconDoc,
  IconDownload,
  IconFlask,
  IconLock,
  IconPlus,
  IconSave,
  IconSearch,
  IconShield,
  IconThumbsDown,
  IconThumbsUp,
  IconTrash,
  IconWand,
  IconClose,
} from '@/components/Icons';

type AgentTab = 'config' | 'docs' | 'metrics' | 'eval' | 'audit' | 'feedback';

export default function AgentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const {
    state,
    openModal,
    deleteAgent,
    toggleAgentCap,
    unbindSkillFromAgent,
    updateAgentText,
    updateAgentShare,
    saveDoc,
    updateDocMeta,
    addDoc,
    runEval,
    toggleFeedbackStatus,
    refreshMetaState,
    showToast,
  } = useAskData();

  const agent = useMemo(
    () => state.agents.find((a) => a.id === id) || state.agents[0],
    [state.agents, id]
  );

  const [tab, setTab] = useState<AgentTab>('config');
  const [selectedDocId, setSelectedDocId] = useState<string>(state.docs[0]?.id || '');
  const [docTitleDraft, setDocTitleDraft] = useState<string | null>(null);
  const [docDescDraft, setDocDescDraft] = useState<string | null>(null);
  const [docKwInput, setDocKwInput] = useState('');
  const [docDraft, setDocDraft] = useState<string | null>(null);
  const [selectedLogId, setSelectedLogId] = useState<string>(state.auditLogs[0]?.id || '');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditStatusFilter, setAuditStatusFilter] = useState<'all' | 'success' | 'blocked'>('all');
  const [innerLogSearch, setInnerLogSearch] = useState('');
  const [fbFilter, setFbFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [fbType, setFbType] = useState<'all' | 'down' | 'up'>('all');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (!agent) {
    return (
      <div className="card empty-state">
        <div style={{ fontWeight: 600 }}>未找到该智能体</div>
        <Link href="/agents" className="btn">返回智能体列表</Link>
      </div>
    );
  }

  const activeDoc = state.docs.find((d) => d.id === selectedDocId) || state.docs[0];
  const shownDocTitle = docTitleDraft !== null ? docTitleDraft : activeDoc?.title || '';
  const shownDocDesc = docDescDraft !== null ? docDescDraft : activeDoc?.description || '';
  const shownDocContent = docDraft !== null ? docDraft : activeDoc?.content || '';

  const filteredLogs = state.auditLogs.filter((l) => {
    if (auditStatusFilter !== 'all' && l.status !== auditStatusFilter) return false;
    const kw = auditSearch.trim().toLowerCase();
    if (kw && !l.question.toLowerCase().includes(kw) && !l.user.toLowerCase().includes(kw)) return false;
    return true;
  });
  const activeLog = filteredLogs.find((l) => l.id === selectedLogId) || filteredLogs[0];
  const visibleMetrics = getOpenMetricsForRole(state.metrics, state.role);
  const filteredFeedbacks = state.feedbacks.filter((f) => {
    if (fbFilter !== 'all' && f.status !== fbFilter) return false;
    if (fbType !== 'all' && f.type !== fbType) return false;
    return true;
  });

  const handleSelectDoc = (docId: string) => {
    setSelectedDocId(docId);
    setDocTitleDraft(null);
    setDocDescDraft(null);
    setDocDraft(null);
  };

  const handleAddDocKeyword = (raw: string) => {
    if (!activeDoc) return;
    const parts = raw.split(/[,，]/).map((s) => s.trim()).filter(Boolean);
    if (parts.length === 0) return;
    const next = Array.from(new Set([...(activeDoc.keywords || []), ...parts]));
    updateDocMeta(activeDoc.id, { keywords: next });
    setDocKwInput('');
  };

  const handleRemoveDocKeyword = (kw: string) => {
    if (!activeDoc) return;
    updateDocMeta(activeDoc.id, { keywords: (activeDoc.keywords || []).filter((x) => x !== kw) });
  };

  return (
    <div className="stack-lg">
      <div>
        <Link href="/agents" className="btn-link" style={{ marginBottom: 10 }}>
          <IconArrowLeft size={14} />返回智能体列表
        </Link>
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <PersonaAvatar variant={agent.avatar} size={48} />
            <div>
              <h1 className="page-title">{agent.name}</h1>
              <p className="page-subtitle">{agent.desc}</p>
            </div>
          </div>
          <div className="row-wrap">
            <select
              className="select select-inline"
              value={agent.shareScope || (agent.scopeLabel.includes('全员') ? 'project' : 'private')}
              onChange={(e) => updateAgentShare(agent.id, e.target.value as ShareScope)}
              aria-label="智能体分享范围"
            >
              <option value="private">仅自己 / 数据分析师</option>
              <option value="members">分享给指定成员</option>
              <option value="project">项目全员可用</option>
            </select>
            <span className="badge badge-primary">{agent.scopeLabel}</span>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => setDeleteOpen(true)}
            >
              <IconTrash size={13} />删除
            </button>
          </div>
        </div>
      </div>

      {deleteOpen && (
        <div className="modal-backdrop" onClick={() => !deleting && setDeleteOpen(false)}>
          <div className="modal-card stack-md" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>确认删除数据智能体</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleteOpen(false)} disabled={deleting}>
                <IconClose size={16} />
              </button>
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--fg-muted)' }}>
              确定要删除数据智能体「<strong style={{ color: 'var(--fg)' }}>{agent.name}</strong>」吗？删除后将移除其数据源、能力开关与技能挂载配置，且不可恢复。
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setDeleteOpen(false)} disabled={deleting}>取消</button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleting}
                onClick={async () => {
                  setDeleting(true);
                  try {
                    await deleteAgent(agent.id);
                    setDeleteOpen(false);
                    router.push('/agents');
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
      )}

      {/* 6 Tabs */}
      <div className="tab-bar">
        <button type="button" className={`tab-btn ${tab === 'config' ? 'active' : ''}`} onClick={() => setTab('config')}>配置</button>
        <button type="button" className={`tab-btn ${tab === 'docs' ? 'active' : ''}`} onClick={() => setTab('docs')}>业务文档 ({state.docs.length})</button>
        <button type="button" className={`tab-btn ${tab === 'metrics' ? 'active' : ''}`} onClick={() => setTab('metrics')}>绑定指标 ({visibleMetrics.length})</button>
        <button type="button" className={`tab-btn ${tab === 'eval' ? 'active' : ''}`} onClick={() => setTab('eval')}>评测基准</button>
        <button type="button" className={`tab-btn ${tab === 'audit' ? 'active' : ''}`} onClick={() => setTab('audit')}>审计日志 ({state.auditLogs.length})</button>
        <button type="button" className={`tab-btn ${tab === 'feedback' ? 'active' : ''}`} onClick={() => setTab('feedback')}>用户反馈 ({state.feedbacks.filter((f) => f.status === 'open').length})</button>
      </div>

      {/* 1. 配置 */}
      {tab === 'config' && (
        <div className="stack-md">
          <div className="card stack-sm">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <h2 className="section-title">数据源</h2>
                <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>智能体可访问的数据源，可添加一个或多个</div>
              </div>
              <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal({ type: 'pick_agent_datasource', data: { agentId: agent.id } })}>
                <IconPlus size={13} />添加
              </button>
            </div>
            {agent.sources.length === 0 ? (
              <div
                style={{
                  border: '1px dashed var(--border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '24px 16px',
                  textAlign: 'center',
                  fontSize: 13,
                  color: 'var(--fg-muted)',
                }}
              >
                暂未添加数据源
              </div>
            ) : (
              <div className="row-wrap">
                {agent.sources.map((s) => {
                  const ds = state.dataSources.find((d) => d.id === s || d.name === s);
                  if (state.role === 'analyst' && ds) {
                    return (
                      <Link key={s} href={`/settings/datasources/${ds.id}`} className="badge badge-primary">
                        <IconDatabase size={12} />{ds.name}
                      </Link>
                    );
                  }
                  return (
                    <span key={s} className="badge badge-primary">
                      <IconDatabase size={12} />{ds?.name || s}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card stack-sm">
            <h2 className="section-title">能力配置</h2>
            <div className="grid-2">
              {[
                { key: 'python' as const, label: 'Python 解释器', desc: '数据变换、统计分析等 SQL 难以表达的操作' },
                { key: 'chart' as const, label: '图表可视化', desc: '为查询结果创建可视化图表' },
                { key: 'clarify' as const, label: '用户澄清', desc: '允许智能体向用户提问确认' },
                { key: 'zeroRow' as const, label: '零客户明细行出域保护', desc: '公网 MVP 期强制锁定，仅向大模型传递聚合 JSON' },
              ].map((cap) => (
                <div key={cap.key} className="callout" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      {cap.key === 'zeroRow' && <IconLock size={12} />}
                      {cap.label}
                    </div>
                    <div style={{ color: 'var(--fg-muted)', marginTop: 2 }}>{cap.desc}</div>
                  </div>
                  <Switch checked={agent.capabilities[cap.key]} onChange={() => toggleAgentCap(agent.id, cap.key)} />
                </div>
              ))}
            </div>
          </div>

          <div className="card stack-sm">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <h2 className="section-title">技能</h2>
                <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>智能体可使用的技能，可添加一个或多个</div>
              </div>
              <div className="row-wrap">
                <button type="button" className="btn btn-sm" onClick={() => openModal({ type: 'pick_skills', data: { agentId: agent.id } })}>
                  <IconWand size={13} />从模板添加
                </button>
                <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal({ type: 'pick_skills', data: { agentId: agent.id } })}>
                  <IconPlus size={13} />添加
                </button>
              </div>
            </div>
            {agent.skills.length === 0 ? (
              <div
                style={{
                  border: '1px dashed var(--border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '20px 16px',
                  textAlign: 'center',
                  fontSize: 13,
                  color: 'var(--fg-muted)',
                }}
              >
                暂未挂载技能，点击「从模板添加」或「添加」开始配置
              </div>
            ) : (
              <div className="stack-sm">
                {agent.skills.map((sid) => {
                  const sk = state.skills.find((x) => x.id === sid);
                  return (
                    <div
                      key={sid}
                      className="callout"
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 12,
                        background: 'var(--bg-surface)',
                      }}
                    >
                      <Link
                        href="/skills"
                        style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none', color: 'inherit', minWidth: 0, flex: 1 }}
                      >
                        <span
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: 'var(--radius-sm)',
                            background: 'var(--primary-soft)',
                            color: 'var(--primary)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          <IconWand size={14} />
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600, fontSize: 13, color: 'var(--fg)' }}>{sk?.name || sid}</div>
                          <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {sk?.desc || '自定义分析技能'}
                          </div>
                        </div>
                      </Link>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label={`移除技能 ${sk?.name || sid}`}
                        title="移除该技能"
                        onClick={() => unbindSkillFromAgent(agent.id, sid)}
                      >
                        <IconTrash size={14} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="card stack-md">
            <h2 className="section-title">偏好</h2>
            <div className="stack-sm">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ fontSize: 13, fontWeight: 600 }}>领域知识</label>
                <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                  {(agent.domainKnowledge || '').length}/1024
                </span>
              </div>
              <textarea
                className="textarea textarea-surface"
                rows={4}
                maxLength={1024}
                value={agent.domainKnowledge}
                onChange={(e) => updateAgentText(agent.id, 'domainKnowledge', e.target.value.slice(0, 1024))}
                placeholder="简要描述公司背景、业务信息、关键术语口径..."
              />
            </div>
            <div className="stack-sm">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <label style={{ fontSize: 13, fontWeight: 600 }}>分析偏好</label>
                <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                  {(agent.preference || '').length}/1024
                </span>
              </div>
              <textarea
                className="textarea textarea-surface"
                rows={4}
                maxLength={1024}
                value={agent.preference}
                onChange={(e) => updateAgentText(agent.id, 'preference', e.target.value.slice(0, 1024))}
                placeholder="分析思路与输出风格，例如喜欢简洁(concise)还是详尽(verbose)..."
              />
            </div>
          </div>
        </div>
      )}

      {/* 2. 业务文档 */}
      {tab === 'docs' && (
        <div className="split-master-detail">
          <div className="split-left">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ marginBottom: 6 }}
              onClick={() => {
                const newId = addDoc(agent.id);
                setSelectedDocId(newId);
                setDocTitleDraft(null);
                setDocDescDraft(null);
                setDocDraft(null);
              }}
            >
              <IconPlus size={13} />新建业务文档
            </button>
            {state.docs.map((d) => (
              <button
                key={d.id}
                type="button"
                className={`nav-item ${activeDoc?.id === d.id ? 'active' : ''}`}
                style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
                onClick={() => handleSelectDoc(d.id)}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: 'var(--fg)', fontWeight: 500 }}>
                  <IconDoc size={13} />{d.title}
                </span>
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{d.description || `更新于 ${d.updated}`}</span>
              </button>
            ))}
          </div>
          <div className="split-right" style={{ justifyContent: 'flex-start', gap: 12 }}>
            {activeDoc && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <span className="badge tabular-nums">标题 {shownDocTitle.length} / 255 · 失焦自动保存</span>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      updateDocMeta(activeDoc.id, {
                        title: shownDocTitle.trim() || activeDoc.title,
                        description: shownDocDesc,
                        content: shownDocContent,
                      });
                      saveDoc(activeDoc.id, shownDocContent);
                      setDocTitleDraft(null);
                      setDocDescDraft(null);
                      setDocDraft(null);
                    }}
                  >
                    <IconSave size={13} />保存并重建检索索引
                  </button>
                </div>

                <div className="stack-sm">
                  <label style={{ fontSize: 12, fontWeight: 600 }}>文档标题（最长 255 字符）</label>
                  <input
                    className="input"
                    maxLength={255}
                    value={shownDocTitle}
                    onChange={(e) => setDocTitleDraft(e.target.value)}
                    onBlur={() => {
                      if (docTitleDraft !== null) {
                        updateDocMeta(activeDoc.id, { title: docTitleDraft });
                        setDocTitleDraft(null);
                      }
                    }}
                  />
                </div>

                <div className="stack-sm">
                  <label style={{ fontSize: 12, fontWeight: 600 }}>一句话描述（用于摘要检索）</label>
                  <input
                    className="input"
                    value={shownDocDesc}
                    onChange={(e) => setDocDescDraft(e.target.value)}
                    onBlur={() => {
                      if (docDescDraft !== null) {
                        updateDocMeta(activeDoc.id, { description: docDescDraft });
                        setDocDescDraft(null);
                      }
                    }}
                    placeholder="例如：销售额、GMV 的计算口径与测试数据排除规则"
                  />
                </div>

                <div className="stack-sm">
                  <label style={{ fontSize: 12, fontWeight: 600 }}>关键词标签（回车或逗号添加，提升提问命中率）</label>
                  <div className="row-wrap">
                    {(activeDoc.keywords || []).map((kw) => (
                      <button
                        key={kw}
                        type="button"
                        className="chip-btn"
                        onClick={() => handleRemoveDocKeyword(kw)}
                        title="点击移除关键词"
                      >
                        {kw} ×
                      </button>
                    ))}
                    <input
                      className="input"
                      style={{ width: 180, padding: '4px 8px' }}
                      value={docKwInput}
                      onChange={(e) => setDocKwInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ',') {
                          e.preventDefault();
                          handleAddDocKeyword(docKwInput);
                        }
                      }}
                      placeholder="输入别名如 GMV 后回车"
                    />
                  </div>
                </div>

                <div className="stack-sm">
                  <label style={{ fontSize: 12, fontWeight: 600 }}>规则正文</label>
                  <textarea
                    className="textarea mono"
                    rows={10}
                    value={shownDocContent}
                    onChange={(e) => setDocDraft(e.target.value)}
                    onBlur={() => {
                      if (docDraft !== null) {
                        updateDocMeta(activeDoc.id, { content: docDraft });
                        setDocDraft(null);
                      }
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* 3. 绑定指标 */}
      {tab === 'metrics' && (
        <div className="stack-md">
          <div className="toolbar">
            <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
              当前角色可见 <strong className="tabular-nums">{visibleMetrics.length}</strong> 项指标
            </div>
            {state.role === 'analyst' && (
              <Link href="/settings/metrics" className="btn btn-sm">
                前往指标库逐个开放 <IconArrowUpRight size={13} />
              </Link>
            )}
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>指标名称</th>
                  <th>编码</th>
                  <th>主题域</th>
                  <th>状态</th>
                  <th>管理层</th>
                  <th>执行层</th>
                </tr>
              </thead>
              <tbody>
                {visibleMetrics.map((m) => (
                  <tr key={m.id}>
                    <td style={{ fontWeight: 600 }}>
                      {state.role === 'analyst' ? (
                        <Link href={`/settings/metrics/${m.id}`} className="btn-link">{m.name}</Link>
                      ) : m.name}
                    </td>
                    <td className="mono">{state.role === 'analyst' ? m.code : '已隐藏'}</td>
                    <td>{m.domain}</td>
                    <td><MetricStatusBadge status={m.status} /></td>
                    <td><span className={`badge ${m.mgmtOpen ? 'badge-success' : ''}`}>{m.mgmtOpen ? '已开放' : '未开放'}</span></td>
                    <td><span className={`badge ${m.execOpen ? 'badge-success' : ''}`}>{m.execOpen ? '已开放' : '未开放'}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 4. 评测基准 */}
      {tab === 'eval' && (
        <div className="stack-md">
          <div className="toolbar">
            <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>上次运行：{state.evalSummary.lastRun}</div>
            <button type="button" className="btn btn-primary btn-sm" disabled={state.evalSummary.running} onClick={runEval}>
              <IconFlask size={13} />{state.evalSummary.running ? '正在执行回归评测...' : '运行 50 题回归评测'}
            </button>
          </div>
          <div className="grid-4">
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>测试集题数</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular-nums">{state.evalSummary.total}</div>
            </div>
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>SQL 执行准确率 (EX)</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--success)' }} className="tabular-nums">{state.evalSummary.exAcc.toFixed(1)}%</div>
            </div>
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>RLS 越权拦截率</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4, color: 'var(--primary)' }} className="tabular-nums">{state.evalSummary.rlsPass}%</div>
            </div>
            <div className="card">
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>SQL 泄露次数</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular-nums">{state.evalSummary.sqlLeak}</div>
            </div>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr><th>评测问题</th><th>目标指标</th><th>方言</th><th>权限校验</th><th>结果</th></tr>
              </thead>
              <tbody>
                {state.evalCases.map((ev) => (
                  <tr key={ev.id}>
                    <td>{ev.question}</td>
                    <td className="mono">{ev.metric}</td>
                    <td>{ev.dialect.toUpperCase()}</td>
                    <td>{ev.rlsCheck}</td>
                    <td>
                      <span className={`badge ${ev.result === 'pass' ? 'badge-success' : 'badge-primary'}`}>
                        {ev.result === 'pass' ? '通过' : '拦截符合预期'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 5. 审计日志 */}
      {tab === 'audit' && (
        <div className="stack-md">
          <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="row-wrap">
              <div className="search-wrap" style={{ minWidth: 200 }}>
                <span className="search-icon"><IconSearch /></span>
                <input
                  className="input"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="按问题或用户筛选..."
                />
              </div>
              <div className="segmented">
                <button type="button" className={`seg-btn ${auditStatusFilter === 'all' ? 'active' : ''}`} onClick={() => setAuditStatusFilter('all')}>全部</button>
                <button type="button" className={`seg-btn ${auditStatusFilter === 'success' ? 'active' : ''}`} onClick={() => setAuditStatusFilter('success')}>成功</button>
                <button type="button" className={`seg-btn ${auditStatusFilter === 'blocked' ? 'active' : ''}`} onClick={() => setAuditStatusFilter('blocked')}>拦截</button>
              </div>
            </div>
            <div className="row-wrap">
              {(['csv', 'json'] as const).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    void fetch('/api/audit/export', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ logs: filteredLogs, format: fmt }),
                    })
                      .then((r) => r.json())
                      .then((res: { ok?: boolean; exported?: { fileName: string; mimeType: string; content: string; count: number } }) => {
                        if (!res.ok || !res.exported) throw new Error('export failed');
                        const blob = new Blob([res.exported.content], { type: res.exported.mimeType });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement('a');
                        a.href = url;
                        a.download = res.exported.fileName;
                        a.click();
                        URL.revokeObjectURL(url);
                        showToast(`已导出 ${res.exported.count} 条审计日志（${fmt.toUpperCase()}）`);
                      })
                      .catch(() => showToast('审计日志导出失败'));
                  }}
                >
                  <IconDownload size={13} />导出 {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          <div className="split-master-detail">
            <div className="split-left">
              {filteredLogs.map((log) => (
                <button
                  key={log.id}
                  type="button"
                  className={`nav-item ${activeLog?.id === log.id ? 'active' : ''}`}
                  style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 4 }}
                  onClick={() => setSelectedLogId(log.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 6 }}>
                    <span style={{ fontWeight: 600, color: 'var(--fg)' }}>{log.user}</span>
                    <span className={`badge ${log.status === 'success' ? 'badge-success' : 'badge-warning'}`}>
                      {log.status === 'success' ? '成功' : '拦截'}
                    </span>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--fg-muted)', whiteSpace: 'normal', lineHeight: 1.4 }}>{log.question}</span>
                  <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{log.time} · {log.latency}</span>
                </button>
              ))}
            </div>
            <div className="split-right" style={{ justifyContent: 'flex-start', gap: 14 }}>
              {activeLog && (
                <>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: 14 }}>{activeLog.question}</div>
                      <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
                        {activeLog.user} · {activeLog.role} · {activeLog.time}
                      </div>
                    </div>
                    <div className="row-wrap">
                      <span className="badge tabular-nums">{activeLog.latency}</span>
                      {activeLog.chatId && (
                        <Link href={`/chat/${activeLog.chatId}`} className="btn-link">
                          查看原对话 <IconArrowUpRight size={12} />
                        </Link>
                      )}
                    </div>
                  </div>
                  <div className="search-wrap" style={{ maxWidth: 320 }}>
                    <span className="search-icon"><IconSearch /></span>
                    <input
                      className="input"
                      value={innerLogSearch}
                      onChange={(e) => setInnerLogSearch(e.target.value)}
                      placeholder="搜索本轮执行内容（表名/步骤/SQL）..."
                    />
                  </div>
                  <div className="stack-sm">
                    {activeLog.steps
                      .filter((st) => {
                        const kw = innerLogSearch.trim().toLowerCase();
                        if (!kw) return true;
                        return st.name.toLowerCase().includes(kw) || st.detail.toLowerCase().includes(kw);
                      })
                      .map((st, i) => (
                        <div key={i} className="callout" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                          <div>
                            <div style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                              <IconShield size={13} />{i + 1}. {st.name}
                            </div>
                            <div style={{ color: 'var(--fg-muted)', marginTop: 3 }}>{st.detail}</div>
                          </div>
                          <span className="tabular-nums" style={{ color: 'var(--fg-muted)', flexShrink: 0 }}>{st.ms}</span>
                        </div>
                      ))}
                  </div>
                  {state.role === 'analyst' && activeLog.executedSql && (
                    <pre className="code-block mono" style={{ margin: 0 }}>{activeLog.executedSql}</pre>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. 用户反馈 */}
      {tab === 'feedback' && (
        <div className="stack-md">
          <div className="toolbar">
            <div className="segmented">
              <button type="button" className={`seg-btn ${fbFilter === 'all' ? 'active' : ''}`} onClick={() => setFbFilter('all')}>全部</button>
              <button type="button" className={`seg-btn ${fbFilter === 'open' ? 'active' : ''}`} onClick={() => setFbFilter('open')}>待处理</button>
              <button type="button" className={`seg-btn ${fbFilter === 'resolved' ? 'active' : ''}`} onClick={() => setFbFilter('resolved')}>已解决</button>
            </div>
            <div className="segmented">
              <button type="button" className={`seg-btn ${fbType === 'all' ? 'active' : ''}`} onClick={() => setFbType('all')}>全部类型</button>
              <button type="button" className={`seg-btn ${fbType === 'down' ? 'active' : ''}`} onClick={() => setFbType('down')}>纠偏</button>
              <button type="button" className={`seg-btn ${fbType === 'up' ? 'active' : ''}`} onClick={() => setFbType('up')}>点赞</button>
            </div>
          </div>

          <div className="stack-sm">
            {filteredFeedbacks.length === 0 ? (
              <div className="card empty-state">暂无匹配的反馈记录</div>
            ) : (
              filteredFeedbacks.map((fb) => (
                <div key={fb.id} className="card stack-sm">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                    <div className="row-wrap">
                      <span className={`badge ${fb.type === 'up' ? 'badge-success' : 'badge-warning'}`}>
                        {fb.type === 'up' ? <IconThumbsUp size={12} /> : <IconThumbsDown size={12} />}
                        {fb.type === 'up' ? '正向样本' : '业务纠偏'}
                      </span>
                      <span style={{ fontWeight: 600 }}>{fb.user}</span>
                      <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{fb.time}</span>
                      <Link href={`/chat/${fb.chatId || 'c_winrate'}`} className="btn-link">
                        跳转原对话 <IconArrowUpRight size={12} />
                      </Link>
                    </div>
                    <button
                      type="button"
                      className={`btn btn-sm ${fb.status === 'resolved' ? '' : 'btn-primary'}`}
                      onClick={() => {
                        toggleFeedbackStatus(fb.id);
                        showToast(fb.status === 'open' ? '已标记为已解决' : '已重新打开反馈');
                      }}
                    >
                      {fb.status === 'resolved' ? '重新打开' : '标记解决'}
                    </button>
                  </div>
                  <div style={{ fontSize: 13 }}><strong>原问题：</strong>{fb.question}</div>
                  <div style={{ fontSize: 12, color: 'var(--fg-secondary)' }}>{fb.comment}</div>
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>治理建议：{fb.hint}</div>
                  <div className="row-wrap" style={{ paddingTop: 4 }}>
                    {fb.type === 'up' && state.role === 'analyst' && (
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={() => {
                          const sql =
                            fb.executedSql ||
                            'SELECT TOP 100 [close_month], COUNT(*) AS [cnt] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide] GROUP BY [close_month];';
                          void fetch('/api/training', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              dataset: fb.dsId || 'crm_dw',
                              question: fb.question,
                              sql,
                              dialect: 'tsql',
                              source: 'feedback',
                            }),
                          })
                            .then((r) => r.json())
                            .then(async (j: { ok?: boolean; message?: string; error?: string }) => {
                              await refreshMetaState();
                              showToast(j.ok ? j.message || '已收入数据源训练集' : j.error || '加入训练集失败');
                            })
                            .catch(() => showToast('请求失败'));
                        }}
                      >
                        <IconDatabase size={12} />收入训练集
                      </button>
                    )}
                    {fb.type === 'down' && (
                      <>
                        <Link href="/settings/datasources/ds_mssql" className="btn btn-sm">
                          <IconDatabase size={12} />补充表与字段备注
                        </Link>
                        <button type="button" className="btn btn-sm" onClick={() => setTab('docs')}>
                          <IconDoc size={12} />修改业务文档
                        </button>
                        <Link href="/skills" className="btn btn-sm">
                          <IconWand size={12} />调整分析技能
                        </Link>
                      </>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
