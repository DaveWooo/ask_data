'use client';

import React, { use, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ROLE_META, isMetricVisibleToRole } from '@/data/seed';
import { useAskData } from '@/context/AskDataContext';
import { ChannelRoiChart, DynamicDataChart, WinRateChart } from '@/components/Charts';
import type { SqlDialect } from '@/types/askdata';
import {
  IconArrowUp,
  IconChartBar,
  IconCheck,
  IconChevronDown,
  IconCode,
  IconCopy,
  IconDatabase,
  IconDownload,
  IconLock,
  IconPin,
  IconSave,
  IconShare,
  IconShield,
  IconThumbsDown,
  IconThumbsUp,
  IconWand,
} from '@/components/Icons';

const WIN_RATE_ROWS = [
  ['2026-11', '28.4%', '142', '40', '-4.2 pt'],
  ['2026-10', '32.6%', '151', '49', '-1.4 pt'],
  ['2026-09', '34.0%', '148', '50', '+1.9 pt'],
  ['2026-08', '32.1%', '121', '39', '-1.7 pt'],
  ['2026-07', '33.8%', '129', '44', '+2.6 pt'],
  ['2026-06', '31.2%', '118', '37', '基准'],
];

const ROI_ROWS = [
  ['行业峰会', '¥420', '4.2x', '68', '¥1,180,000'],
  ['老客转介绍', '¥180', '3.8x', '54', '¥890,000'],
  ['官网自然流量', '¥260', '2.9x', '112', '¥640,000'],
  ['搜索引擎 SEM', '¥640', '1.7x', '196', '¥410,000'],
  ['信息流投放', '¥980', '0.6x', '342', '¥205,000'],
];

export default function ChatDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const {
    state,
    setSelectedDialect,
    createChat,
    rateChat,
    saveChatToTable,
    addChatToDashboard,
    openModal,
    refreshMetaState,
    showToast,
  } = useAskData();

  const chat = useMemo(
    () => state.chats.find((c) => c.id === id) || state.chats[0],
    [state.chats, id]
  );

  const metric = useMemo(
    () => state.metrics.find((m) => m.code === chat?.metricCode),
    [state.metrics, chat]
  );

  const [traceOpen, setTraceOpen] = useState(true);
  const [resultTab, setResultTab] = useState<'chart' | 'table' | 'def' | 'sql'>('chart');
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackComment, setFeedbackComment] = useState('');
  const [followUp, setFollowUp] = useState('');

  if (!chat) {
    return (
      <div className="card empty-state">
        <div style={{ fontWeight: 600 }}>未找到对应对话记录</div>
        <Link href="/" className="btn btn-primary">返回首页提问</Link>
      </div>
    );
  }

  const isVisible = isMetricVisibleToRole(metric, state.role);
  const isBlocked = !isVisible || (chat.chart === 'blocked' && state.role !== 'analyst');
  const chartHidden = chat.chartSpec === null;
  const activeTab =
    resultTab === 'sql' && state.role !== 'analyst'
      ? chartHidden ? 'table' : 'chart'
      : resultTab === 'chart' && chartHidden
      ? 'table'
      : resultTab;

  const isRoi = chat.chart === 'roi';
  const hasServerResult = Array.isArray(chat.resultColumns) && chat.resultColumns.length > 0;
  const tableCols = hasServerResult
    ? chat.resultColumns!
    : isRoi
    ? ['渠道名称', 'CPL 线索成本', '渠道 ROI', '有效线索数', '归因赢单额']
    : ['统计月份', '商机赢单率', '已关单总量', '赢单数', '环比变化'];
  const tableRows: Array<Array<string | number | null>> = hasServerResult
    ? chat.resultRows || []
    : isRoi
    ? ROI_ROWS
    : WIN_RATE_ROWS;

  const dynamicRows =
    !hasServerResult || !chat.chartSpec
      ? []
      : tableRows.map((row) => {
          const obj: Record<string, unknown> = {};
          tableCols.forEach((col, ci) => {
            const raw = row[ci];
            if (ci === 0) {
              obj[col] = raw == null ? '' : String(raw);
            } else {
              const parsed =
                typeof raw === 'number' ? raw : parseFloat(String(raw ?? '').replace(/[,%¥x]/g, ''));
              obj[col] = Number.isFinite(parsed) ? parsed : raw ?? '';
            }
          });
          return obj;
        });

  const csvCell = (v: string | number | null) => {
    const s = v == null ? '' : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };

  const handleExportCsv = () => {
    const csv = [tableCols.map(csvCell).join(','), ...tableRows.map((r) => r.map(csvCell).join(','))].join('\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${chat.metricCode || 'askdata_result'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('已导出 CSV 文件');
  };

  const handleCopyTable = () => {
    const tsv = [tableCols.join('\t'), ...tableRows.map((r) => r.map((v) => (v == null ? '' : String(v))).join('\t'))].join('\n');
    navigator.clipboard?.writeText(tsv).catch(() => {});
    showToast('已复制表格内容，可直接粘贴至 Excel');
  };

  const handleFollowUp = async () => {
    const q = followUp.trim();
    if (!q) return;
    setFollowUp('');
    const history: Array<{ role: 'user' | 'assistant'; content: string }> = [
      { role: 'user', content: chat.question },
      { role: 'assistant', content: chat.summary },
    ];
    const nextId = await createChat(
      q,
      null,
      null,
      chat.agentId || null,
      chat.fileDatasetId || null,
      null,
      history
    );
    router.push(`/chat/${nextId}`);
  };

  const traceSteps = chat.traceSteps || [
    { name: '语义与指标检索', ms: '180ms', detail: `命中指标「${metric?.name || chat.metricCode}」` },
    {
      name: '策略与行级过滤',
      ms: '42ms',
      detail:
        state.role === 'analyst'
          ? '数据分析师全量调试模式（可见 SQL）'
          : `强制注入 ${ROLE_META[state.role].varHint}，物理剥离 SQL`,
    },
    { name: '只读执行与脱敏', ms: '790ms', detail: '返回脱敏聚合结果（0 客户明细行出域）' },
  ];

  return (
    <div className="chat-wrap">
      {/* User Question */}
      <div className="user-bubble">{chat.question}</div>

      {/* Collapsible Trace */}
      <div className="card" style={{ padding: '10px 14px' }}>
        <button
          type="button"
          style={{
            width: '100%',
            border: 'none',
            background: 'transparent',
            padding: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            cursor: 'pointer',
            fontSize: 12,
          }}
          onClick={() => setTraceOpen((v) => !v)}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontWeight: 500 }}>
            <IconShield size={14} />
            已完成 3 步安全执行链
            <span className="badge">{chat.latency}</span>
            {chat.skillUsed && <span className="badge badge-primary">技能：{chat.skillUsed}</span>}
          </span>
          <IconChevronDown size={14} />
        </button>
        {traceOpen && (
          <div className="stack-sm" style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid var(--border-subtle)' }}>
            {traceSteps.map((st, idx) => (
              <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', fontSize: 12, gap: 12 }}>
                <span>
                  <strong style={{ color: 'var(--fg)' }}>{idx + 1}. {st.name}</strong>
                  <span style={{ color: 'var(--fg-muted)', marginLeft: 8 }}>{st.detail}</span>
                </span>
                <span className="tabular-nums" style={{ color: 'var(--fg-muted)', flexShrink: 0 }}>{st.ms}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Blocked State vs Allowed Result */}
      {isBlocked ? (
        <div className="card callout-warning stack-md" style={{ padding: 20 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600, fontSize: 15 }}>
            <IconLock size={17} />
            受限指标已拦截
          </div>
          <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6 }}>
            当前体验角色「<strong>{ROLE_META[state.role].label}</strong>」无权查看指标「
            <strong>{metric?.name || chat.metricCode}</strong>」。该指标尚处于草稿/待验证阶段或未向当前角色开放，系统已阻断数据库执行且未返回任何底层 SQL 或字段信息。
          </p>
          <div className="row-wrap">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => showToast(`已向数据分析师发起「${metric?.name || chat.metricCode}」开放申请`)}
            >
              申请开放该指标
            </button>
            <Link href="/" className="btn">返回查看已开放指标</Link>
          </div>
        </div>
      ) : (
        <div className="card stack-md" style={{ padding: 20 }}>
          <div style={{ fontSize: 13, lineHeight: 1.65 }}>{chat.summary}</div>
          {chat.assumptionNote && (
            <div className="callout callout-warning" style={{ fontSize: 12 }}>
              {chat.assumptionNote}
            </div>
          )}
          {Array.isArray(chat.clarifyOptions) && chat.clarifyOptions.length > 0 && (
            <div className="row-wrap" style={{ gap: 8 }}>
              {chat.clarifyOptions.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className="chip-btn"
                  onClick={async () => {
                    const nextId = await createChat(
                      chat.question,
                      chat.skillUsed || null,
                      null,
                      chat.agentId || null,
                      chat.fileDatasetId || null,
                      opt
                    );
                    router.push(`/chat/${nextId}`);
                  }}
                >
                  {opt}
                </button>
              ))}
            </div>
          )}
          {chat.metadataUsed && (
            <div className="row-wrap" style={{ gap: 6, fontSize: 11, color: 'var(--fg-muted)' }}>
              <span className="badge">元数据表：{chat.metadataUsed.tables.join('、') || '默认宽表'}</span>
              {chat.metadataUsed.docs.length > 0 && <span className="badge">引用文档：{chat.metadataUsed.docs.join('、')}</span>}
              {chat.metadataUsed.valueMatches.length > 0 && <span className="badge">值索引命中：{chat.metadataUsed.valueMatches.join('、')}</span>}
              {chat.metadataUsed.skillUsed && <span className="badge badge-primary">技能：{chat.metadataUsed.skillUsed}</span>}
            </div>
          )}

          {/* Result Tabs */}
          <div className="tab-bar">
            {!chartHidden && (
              <button type="button" className={`tab-btn ${activeTab === 'chart' ? 'active' : ''}`} onClick={() => setResultTab('chart')}>
                <IconChartBar size={14} />图表
              </button>
            )}
            <button type="button" className={`tab-btn ${activeTab === 'table' ? 'active' : ''}`} onClick={() => setResultTab('table')}>
              数据表
            </button>
            <button type="button" className={`tab-btn ${activeTab === 'def' ? 'active' : ''}`} onClick={() => setResultTab('def')}>
              业务口径
            </button>
            {state.role === 'analyst' && (
              <button type="button" className={`tab-btn ${activeTab === 'sql' ? 'active' : ''}`} onClick={() => setResultTab('sql')}>
                <IconCode size={14} />SQL（仅分析师）
              </button>
            )}
          </div>

          {activeTab === 'chart' && (
            <div>
              {hasServerResult && chat.chartSpec && dynamicRows.length > 0 ? (
                <DynamicDataChart spec={chat.chartSpec} rows={dynamicRows} />
              ) : isRoi ? (
                <ChannelRoiChart />
              ) : (
                <WinRateChart />
              )}
            </div>
          )}

          {activeTab === 'table' && (
            <div className="stack-sm">
              {hasServerResult && chat.resultNote && (
                <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{chat.resultNote}</div>
              )}
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>{tableCols.map((c) => <th key={c} className="mono">{c}</th>)}</tr>
                  </thead>
                  <tbody>
                    {tableRows.map((row, idx) => (
                      <tr key={idx}>
                        {row.map((cell, ci) => (
                          <td key={ci} className={ci > 0 ? 'tabular-nums' : undefined}>
                            {cell == null ? '' : String(cell)}
                          </td>
                        ))}
                      </tr>
                    ))}
                    {tableRows.length === 0 && (
                      <tr>
                        <td colSpan={Math.max(1, tableCols.length)} style={{ color: 'var(--fg-muted)' }}>
                          暂无结果行（可能受权限范围限制或指标为敏感草稿）
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === 'def' && (
            <div className="callout stack-sm">
              <div style={{ fontWeight: 600 }}>{metric?.name || chat.metricCode}</div>
              <div style={{ color: 'var(--fg-secondary)', lineHeight: 1.6 }}>{metric?.definition || '统一业务口径指标。'}</div>
              <div style={{ color: 'var(--fg-muted)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span>口径负责人：{metric?.owner || '林致远'} · 最近更新：{metric?.updatedAt || '2026-12-28'}</span>
                {state.role === 'analyst' && metric && (
                  <Link href={`/settings/metrics/${metric.id}`} className="btn-link">
                    前往指标库编辑 SQL / 开关授权
                  </Link>
                )}
              </div>
              {state.role !== 'analyst' && (
                <div className="badge" style={{ width: 'fit-content' }}>
                  <IconLock size={12} />底层 SQL 脚本与源表名已对当前角色物理剥离
                </div>
              )}
            </div>
          )}

          {activeTab === 'sql' && state.role === 'analyst' && (
            <div className="stack-sm">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div className="segmented">
                  {(['tsql', 'mysql', 'databricks'] as SqlDialect[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={`seg-btn ${state.selectedDialect === d ? 'active' : ''}`}
                      onClick={() => setSelectedDialect(d)}
                    >
                      {d === 'tsql' ? 'SQL Server (T-SQL)' : d === 'mysql' ? 'MySQL 8.0' : 'Databricks'}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  className="btn btn-sm"
                  onClick={() => {
                    const sql = metric?.sqls[state.selectedDialect] || '';
                    navigator.clipboard?.writeText(sql).catch(() => {});
                    showToast('已复制当前方言 SQL');
                  }}
                >
                  <IconCopy size={13} />复制 SQL
                </button>
              </div>
              <pre className="code-block mono">
                {metric?.sqls[state.selectedDialect] || '-- 暂无 SQL'}
              </pre>
            </div>
          )}

          {/* /results Toolbar */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingTop: 12, borderTop: '1px solid var(--border-subtle)' }}>
            <div className="row-wrap">
              <button type="button" className="btn btn-sm" onClick={handleExportCsv}>
                <IconDownload size={13} />导出 CSV
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  if (chat.savedTableId) {
                    router.push('/dashboard?tab=tables');
                  } else {
                    saveChatToTable(chat.id);
                  }
                }}
              >
                <IconSave size={13} />
                {chat.savedTableId ? '查看 Table' : '保存到 Tables'}
              </button>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => addChatToDashboard(chat.id)}
              >
                {chat.addedToDash ? <IconCheck size={13} /> : <IconPin size={13} />}
                {chat.addedToDash ? '已加入数据看板' : '加入数据看板'}
              </button>
              <button type="button" className="btn btn-sm" onClick={handleCopyTable}>
                <IconCopy size={13} />复制表格
              </button>
              {state.role === 'analyst' && (
                <>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      const sql = metric?.sqls.tsql || 'SELECT TOP 100 [opp_id] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide];';
                      void fetch('/api/training', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          dataset: 'crm_dw',
                          question: chat.question,
                          sql,
                          dialect: 'tsql',
                          source: 'feedback',
                        }),
                      })
                        .then((r) => r.json())
                        .then((j: { ok?: boolean; error?: string }) => {
                          showToast(j.ok ? '已收入服务端训练集' : j.error || '收入训练集失败');
                        })
                        .catch(() => showToast('请求失败'));
                    }}
                  >
                    <IconDatabase size={13} />收入训练集
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      void fetch('/api/skills/assist', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'extract_from_chat',
                          agentId: chat.agentId || state.agents[0]?.id,
                          question: chat.question,
                          summary: chat.summary,
                        }),
                      })
                        .then((r) => r.json())
                        .then(async (j: { ok?: boolean; skill?: { name: string }; error?: string }) => {
                          if (j.ok) {
                            await refreshMetaState();
                            showToast(`已提炼技能「${j.skill?.name || ''}」（已剥离具体数值与权限条件）`);
                          } else {
                            showToast(j.error || '提取技能失败');
                          }
                        })
                        .catch(() => showToast('请求失败'));
                    }}
                  >
                    <IconWand size={13} />提取为技能
                  </button>
                </>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => openModal({ type: 'share', data: { key: chat.id, label: '对话结果' } })}
              >
                <IconShare size={13} />分享对话
              </button>
            </div>

            <div className="row-wrap">
              <button
                type="button"
                className={`btn btn-sm ${chat.feedback === 'up' ? 'btn-primary' : ''}`}
                onClick={() => rateChat(chat.id, 'up')}
              >
                <IconThumbsUp size={13} />有用
              </button>
              <button
                type="button"
                className={`btn btn-sm ${chat.feedback === 'down' ? 'btn-primary' : ''}`}
                onClick={() => setFeedbackOpen((v) => !v)}
              >
                <IconThumbsDown size={13} />纠偏
              </button>
            </div>
          </div>

          {feedbackOpen && (
            <div className="callout stack-sm">
              <div style={{ fontSize: 12, fontWeight: 600 }}>提交业务口径或结果纠偏（实时同步至智能体「用户反馈」队列）</div>
              <textarea
                className="textarea"
                rows={2}
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                placeholder="例如：请说明是否已剔除空号线索和测试单..."
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-sm" onClick={() => setFeedbackOpen(false)}>取消</button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    rateChat(chat.id, 'down', feedbackComment);
                    setFeedbackComment('');
                    setFeedbackOpen(false);
                  }}
                >
                  提交纠偏
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Follow-up Input */}
      <div className="omnibox" style={{ padding: '10px 12px' }}>
        <div className="omnibox-row">
          <input
            className="omnibox-input"
            value={followUp}
            onChange={(e) => setFollowUp(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleFollowUp();
              }
            }}
            placeholder="继续追问，例如：按渠道拆分信息流投放下降的原因..."
          />
          <button type="button" className="btn btn-primary btn-circle" onClick={handleFollowUp} aria-label="继续追问">
            <IconArrowUp size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
