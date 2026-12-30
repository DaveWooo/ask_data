'use client';

import React, { use, useMemo, useState } from 'react';
import Link from 'next/link';
import { getOpenMetricsForRole } from '@/data/seed';
import { useAskData } from '@/context/AskDataContext';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { MetricStatusBadge, Switch } from '@/components/Switch';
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
  IconShield,
  IconThumbsDown,
  IconThumbsUp,
  IconWand,
} from '@/components/Icons';

type AgentTab = 'config' | 'docs' | 'metrics' | 'eval' | 'audit' | 'feedback';

export default function AgentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const {
    state,
    openModal,
    toggleAgentCap,
    updateAgentText,
    saveDoc,
    addDoc,
    runEval,
    toggleFeedbackStatus,
    showToast,
  } = useAskData();

  const agent = useMemo(
    () => state.agents.find((a) => a.id === id) || state.agents[0],
    [state.agents, id]
  );

  const [tab, setTab] = useState<AgentTab>('config');
  const [selectedDocId, setSelectedDocId] = useState<string>(state.docs[0]?.id || '');
  const [docDraft, setDocDraft] = useState<string>(state.docs[0]?.content || '');
  const [selectedLogId, setSelectedLogId] = useState<string>(state.auditLogs[0]?.id || '');
  const [fbFilter, setFbFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [fbType, setFbType] = useState<'all' | 'down' | 'up'>('all');

  if (!agent) {
    return (
      <div className="card empty-state">
        <div style={{ fontWeight: 600 }}>未找到该智能体</div>
        <Link href="/agents" className="btn">返回智能体列表</Link>
      </div>
    );
  }

  const activeDoc = state.docs.find((d) => d.id === selectedDocId) || state.docs[0];
  const activeLog = state.auditLogs.find((l) => l.id === selectedLogId) || state.auditLogs[0];
  const visibleMetrics = getOpenMetricsForRole(state.metrics, state.role);
  const filteredFeedbacks = state.feedbacks.filter((f) => {
    if (fbFilter !== 'all' && f.status !== fbFilter) return false;
    if (fbType !== 'all' && f.type !== fbType) return false;
    return true;
  });

  const handleSelectDoc = (docId: string) => {
    setSelectedDocId(docId);
    const found = state.docs.find((d) => d.id === docId);
    setDocDraft(found?.content || '');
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
          <span className="badge badge-primary">{agent.scopeLabel}</span>
        </div>
      </div>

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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="section-title">绑定数据源</h2>
              <button type="button" className="btn btn-sm" onClick={() => openModal({ type: 'pick_agent_datasource', data: { agentId: agent.id } })}>
                <IconDatabase size={13} />选择数据源
              </button>
            </div>
            <div className="row-wrap">
              {agent.sources.length === 0 ? (
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>暂未绑定数据源</span>
              ) : (
                agent.sources.map((s) => {
                  const ds = state.dataSources.find((d) => d.name === s);
                  if (state.role === 'analyst' && ds) {
                    return (
                      <Link key={s} href={`/settings/datasources/${ds.id}`} className="badge badge-primary">
                        <IconDatabase size={12} />{s}
                      </Link>
                    );
                  }
                  return (
                    <span key={s} className="badge badge-primary">
                      <IconDatabase size={12} />{s}
                    </span>
                  );
                })
              )}
            </div>
          </div>

          <div className="card stack-sm">
            <h2 className="section-title">核心能力开关</h2>
            <div className="grid-2">
              {[
                { key: 'python' as const, label: '本地 Python 沙箱计算', desc: '归因分解、预测趋势等统计计算在隔离容器执行' },
                { key: 'chart' as const, label: '自动图表渲染', desc: '根据指标结构自动匹配瀑布图、折线图或条形图' },
                { key: 'clarify' as const, label: '多轮追问澄清', desc: '时间范围或维度模糊时主动向用户澄清口径' },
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
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 className="section-title">挂载分析技能</h2>
              <button type="button" className="btn btn-sm" onClick={() => openModal({ type: 'pick_skills', data: { agentId: agent.id } })}>
                <IconPlus size={13} />添加技能
              </button>
            </div>
            <div className="row-wrap">
              {agent.skills.map((sid) => {
                const sk = state.skills.find((x) => x.id === sid);
                return (
                  <Link key={sid} href="/skills" className="badge">
                    <IconWand size={12} />{sk?.name || sid}
                  </Link>
                );
              })}
            </div>
          </div>

          <div className="grid-2">
            <div className="card stack-sm">
              <h2 className="section-title">领域知识（Domain Knowledge）</h2>
              <textarea
                className="textarea textarea-surface"
                rows={4}
                value={agent.domainKnowledge}
                onChange={(e) => updateAgentText(agent.id, 'domainKnowledge', e.target.value)}
                placeholder="补充业务术语、排除条件与枚举映射..."
              />
            </div>
            <div className="card stack-sm">
              <h2 className="section-title">回答偏好（Preference）</h2>
              <textarea
                className="textarea textarea-surface"
                rows={4}
                value={agent.preference}
                onChange={(e) => updateAgentText(agent.id, 'preference', e.target.value)}
                placeholder="定义结论风格、排序方式与异常阈值提醒..."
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
                const newId = addDoc();
                setSelectedDocId(newId);
                setDocDraft('# 业务规则说明\n在此填写数据库结构之外的术语定义、枚举映射与排除条件。');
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
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>更新于 {d.updated}</span>
              </button>
            ))}
          </div>
          <div className="split-right" style={{ justifyContent: 'flex-start', gap: 12 }}>
            {activeDoc && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <div style={{ fontWeight: 600, fontSize: 14 }}>{activeDoc.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>最近更新：{activeDoc.updated}</div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => saveDoc(activeDoc.id, docDraft)}
                  >
                    <IconSave size={13} />保存并重建 Embedding
                  </button>
                </div>
                <textarea
                  className="textarea mono"
                  rows={14}
                  value={docDraft}
                  onChange={(e) => setDocDraft(e.target.value)}
                />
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
          <div className="toolbar">
            <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
              共 <strong className="tabular-nums">{state.auditLogs.length}</strong> 条审计记录（导出 CSV 已内置防公式注入保护）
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
                      body: JSON.stringify({ logs: state.auditLogs, format: fmt }),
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
            {state.auditLogs.map((log) => (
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
                  <span className="badge tabular-nums">{activeLog.latency}</span>
                </div>
                <div className="stack-sm">
                  {activeLog.steps.map((st, i) => (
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
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
