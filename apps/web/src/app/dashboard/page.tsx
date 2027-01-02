'use client';

import React, { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useAskData } from '@/context/AskDataContext';
import { ChannelRoiChart, ForecastChart, FunnelChart, WaterfallChart, WinRateChart } from '@/components/Charts';
import type { DashboardWidget } from '@/types/askdata';
import {
  IconArrowUp,
  IconChartBar,
  IconClock,
  IconDownload,
  IconQuote,
  IconRefresh,
  IconShare,
  IconSparkles,
  IconTable,
  IconWand,
} from '@/components/Icons';

function WidgetBody({ w }: { w: DashboardWidget }) {
  if (w.kind === 'waterfall') return <WaterfallChart />;
  if (w.kind === 'funnel') return <FunnelChart />;
  if (w.kind === 'forecast') return <ForecastChart />;
  if (w.kind === 'roi') return <ChannelRoiChart />;
  if (w.kind === 'win_rate') return <WinRateChart />;
  return (
    <div className="stack-sm">
      {[
        { lvl: 'P0', badge: 'badge-danger', text: '本周内督办华东直销二部 18 单停滞超 14 天 A/B 级商机，预计挽回签约额 ¥180 万。' },
        { lvl: 'P1', badge: 'badge-warning', text: '信息流投放 ROI 跌至 0.6x（CPL ¥980），建议立即暂停低转化关键词并迁移 20% 预算至行业峰会。' },
        { lvl: 'P2', badge: 'badge-primary', text: '老客增购赢单率稳定在 48.2%，建议整理 3 个标杆续约案例供 SDR 与大客户线复用。' },
      ].map((rec) => (
        <div key={rec.lvl} className="callout" style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
          <span className={`badge ${rec.badge}`} style={{ flexShrink: 0 }}>{rec.lvl}</span>
          <span style={{ lineHeight: 1.55 }}>{rec.text}</span>
        </div>
      ))}
    </div>
  );
}

function DashboardContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'tables' ? 'tables' : 'dashboard';
  const {
    state,
    setDashboardRefreshFreq,
    setReportTemplate,
    sendDashboardCopilot,
    refreshSavedTable,
    refreshMetaState,
    openModal,
    showToast,
  } = useAskData();

  const [tab, setTab] = useState<'dashboard' | 'tables'>(initialTab);
  const [copilotOpen, setCopilotOpen] = useState(true);
  const [copilotInput, setCopilotInput] = useState('');

  const handleExtractDashboardSkill = async () => {
    try {
      const res = await fetch('/api/skills/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'extract_from_dashboard',
          template: state.reportTemplate,
          widgetTitles: state.dashboardWidgets.map((w) => w.title),
        }),
      });
      const json = (await res.json()) as { ok?: boolean; skill?: { name: string } };
      if (json.ok) {
        await refreshMetaState();
        showToast(`已从当前看板提炼技能「${json.skill?.name || ''}」（不含具体数值与个人权限）`);
      }
    } catch {
      showToast('提炼技能失败');
    }
  };

  const handleExportWidgetCsv = (title: string) => {
    const csv = `指标,数值,备注\n${title},28.4%,数据来自 AskData 沙箱脱敏聚合 JSON\n`;
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`已导出「${title}」CSV`);
  };

  const handleCopilotSend = () => {
    if (!copilotInput.trim()) return;
    sendDashboardCopilot(copilotInput);
    setCopilotInput('');
  };

  const handleExportReport = async (format: 'markdown' | 'html') => {
    try {
      const res = await fetch('/api/reports/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          template: state.reportTemplate,
          format,
          role: state.role,
        }),
      });
      if (!res.ok) throw new Error('export failed');
      const data = await res.json();
      const report = data.report as { fileName: string; mimeType: string; content: string; title: string };
      const blob = new Blob([report.content], { type: report.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = report.fileName;
      a.click();
      URL.revokeObjectURL(url);
      showToast(`已导出「${report.title}」（${format === 'markdown' ? 'Markdown' : '可打印 HTML / PDF'}）`);
    } catch {
      showToast('报告导出失败，请稍后重试');
    }
  };

  const kpis =
    state.reportTemplate === 'funnel'
      ? [
          { label: '华东商机赢单率', val: '28.4%', delta: '环比 -4.2 pt', warn: true },
          { label: '已关单商机总量', val: '142 单', delta: '赢单 40 / 输单 102', warn: false },
          { label: '14 天未跟进预警', val: '18 单', delta: '高意向 A/B 级', warn: true },
          { label: '下月预测收入 (基准)', val: '392 万', delta: '80% 置信 346~438 万', warn: false },
        ]
      : [
          { label: '综合渠道 ROI', val: '2.4x', delta: '环比 +0.3x', warn: false },
          { label: '平均有效线索成本', val: '¥496', delta: '环比 -¥38', warn: false },
          { label: '最佳渠道 (峰会)', val: '4.2x', delta: 'CPL ¥420', warn: false },
          { label: '低效预警 (信息流)', val: '0.6x', delta: '低于盈亏平衡线', warn: true },
        ];

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">数据看板与自动报告</h1>
          <p className="page-subtitle">对话式就地修改看板、提炼分析技能并管理所有定时刷新数据表</p>
        </div>
        <div className="row-wrap">
          <button type="button" className="btn btn-sm" onClick={() => void handleExportReport('markdown')}>
            <IconDownload size={13} />导出 MD 报告
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleExportReport('html')}>
            <IconDownload size={13} />导出 HTML / PDF
          </button>
          <button type="button" className="btn btn-sm" onClick={() => void handleExtractDashboardSkill()}>
            <IconWand size={13} />提炼技能
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => openModal({ type: 'share', data: { key: 'dash_main', label: '数据看板' } })}
          >
            <IconShare size={13} />分享
          </button>
          <button
            type="button"
            className={`btn btn-sm ${copilotOpen ? 'btn-primary' : ''}`}
            onClick={() => setCopilotOpen((v) => !v)}
          >
            <IconSparkles size={13} />对话修改看板
          </button>
        </div>
      </div>

      <div className="toolbar">
        <div className="tab-bar" style={{ borderBottom: 'none' }}>
          <button type="button" className={`tab-btn ${tab === 'dashboard' ? 'active' : ''}`} onClick={() => setTab('dashboard')}>
            <IconChartBar size={14} />仪表盘
          </button>
          <button type="button" className={`tab-btn ${tab === 'tables' ? 'active' : ''}`} onClick={() => setTab('tables')}>
            <IconTable size={14} />全部数据表 ({state.savedTables.length})
          </button>
        </div>

        {tab === 'dashboard' && (
          <div className="row-wrap">
            <div className="segmented">
              <button
                type="button"
                className={`seg-btn ${state.reportTemplate === 'funnel' ? 'active' : ''}`}
                onClick={() => setReportTemplate('funnel')}
              >
                销售漏斗周报
              </button>
              <button
                type="button"
                className={`seg-btn ${state.reportTemplate === 'roi' ? 'active' : ''}`}
                onClick={() => setReportTemplate('roi')}
              >
                线索 ROI 月报
              </button>
            </div>
            <select
              className="select select-inline"
              value={state.dashboardRefreshFreq}
              onChange={(e) => setDashboardRefreshFreq(e.target.value as 'hourly' | 'daily' | 'weekly')}
              aria-label="看板刷新频率"
            >
              <option value="hourly">刷新：每小时</option>
              <option value="daily">刷新：每天</option>
              <option value="weekly">刷新：每周</option>
            </select>
          </div>
        )}
      </div>

      {tab === 'dashboard' ? (
        <div className={copilotOpen ? 'dash-split' : 'stack-md'}>
          <div className="stack-md">
            <div className="grid-4">
              {kpis.map((k) => (
                <div key={k.label} className="card">
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{k.label}</div>
                  <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }} className="tabular-nums">{k.val}</div>
                  <div style={{ marginTop: 6 }}>
                    <span className={`badge ${k.warn ? 'badge-warning' : 'badge-success'}`}>{k.delta}</span>
                  </div>
                </div>
              ))}
            </div>

            {state.reportTemplate === 'roi' ? (
              <div className="grid-2">
                <div className="card stack-sm">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <div style={{ fontWeight: 600 }}>各渠道线索投放 ROI 对比</div>
                      <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>MySQL 8.0 · 市场线索库</div>
                    </div>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleExportWidgetCsv('各渠道线索ROI')}>
                      <IconDownload size={13} />CSV
                    </button>
                  </div>
                  <ChannelRoiChart />
                </div>
                <div className="card stack-sm">
                  <div style={{ fontWeight: 600 }}>近 6 个月赢单率对照趋势</div>
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>与渠道线索质量联动观察</div>
                  <WinRateChart />
                </div>
              </div>
            ) : (
              <div className="grid-2">
                {state.dashboardWidgets.map((w) => (
                  <div key={w.id} className="card stack-sm">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 14 }}>{w.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{w.subtitle}</div>
                      </div>
                      <div className="row-wrap" style={{ gap: 4 }}>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="引用到对话"
                          onClick={() => {
                            setCopilotOpen(true);
                            setCopilotInput(`围绕「${w.title}」解释主要异常点`);
                          }}
                        >
                          <IconQuote size={13} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          title="导出 CSV"
                          onClick={() => handleExportWidgetCsv(w.title)}
                        >
                          <IconDownload size={13} />
                        </button>
                      </div>
                    </div>
                    <WidgetBody w={w} />
                  </div>
                ))}
              </div>
            )}
          </div>

          {copilotOpen && (
            <div className="card stack-sm" style={{ position: 'sticky', top: 68 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <IconSparkles size={14} />看板 Copilot
                </div>
                <span className="badge">就地修改</span>
              </div>
              <div className="stack-sm" style={{ maxHeight: 380, overflowY: 'auto', padding: '4px 0' }}>
                {state.dashboardCopilotMsgs.map((msg, i) => (
                  <div
                    key={i}
                    className={msg.from === 'user' ? 'user-bubble' : 'callout'}
                    style={{ fontSize: 12, maxWidth: '94%', borderRadius: 12, padding: '8px 12px' }}
                  >
                    {msg.text}
                  </div>
                ))}
              </div>
              <div className="row-wrap" style={{ gap: 4 }}>
                {state.skills
                  .filter((sk) => sk.scope !== 'chat')
                  .slice(0, 4)
                  .map((sk) => (
                    <button
                      key={sk.id}
                      type="button"
                      className="chip-btn"
                      style={{ fontSize: 11, padding: '2px 8px' }}
                      onClick={() => setCopilotInput((prev) => `${prev ? `${prev} ` : ''}/${sk.name} `)}
                    >
                      /{sk.name}
                    </button>
                  ))}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input"
                  value={copilotInput}
                  onChange={(e) => setCopilotInput(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCopilotSend()}
                  placeholder="例如：新增各渠道 ROI 对比卡片..."
                />
                <button type="button" className="btn btn-primary btn-icon" onClick={handleCopilotSend} aria-label="发送看板修改指令">
                  <IconArrowUp size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>数据表名称</th>
                <th>来源</th>
                <th>所属智能体</th>
                <th>行数</th>
                <th>执行身份</th>
                <th>刷新计划</th>
                <th>操作</th>
              </tr>
            </thead>
            <tbody>
              {state.savedTables.map((tbl) => {
                const matchedAgent = state.agents.find((a) => a.name === tbl.agent);
                const matchedDs = state.dataSources.find((d) => d.name.includes(tbl.source) || tbl.source.includes(d.type.toUpperCase()));
                return (
                  <tr key={tbl.id}>
                    <td style={{ fontWeight: 600 }}>{tbl.name}</td>
                    <td>
                      {state.role === 'analyst' ? (
                        <Link href={matchedDs ? `/settings/datasources/${matchedDs.id}` : '/settings/datasources'} className="btn-link">
                          {tbl.source}
                        </Link>
                      ) : (
                        tbl.source
                      )}
                    </td>
                    <td>
                      <Link href={matchedAgent ? `/agents/${matchedAgent.id}` : '/agents'} className="btn-link">
                        {tbl.agent}
                      </Link>
                    </td>
                    <td className="tabular-nums">{tbl.rows}</td>
                    <td>{tbl.owner}</td>
                    <td>
                      <Link href="/automations" className="btn-link">
                        {tbl.schedule}
                      </Link>
                    </td>
                    <td>
                      <div className="row-wrap">
                        <button type="button" className="btn btn-sm" onClick={() => refreshSavedTable(tbl.id)}>
                          <IconRefresh size={13} />立即刷新
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => openModal({ type: 'table_history', data: { tableId: tbl.id } })}
                        >
                          <IconClock size={13} />刷新历史 ({tbl.versions.length})
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="card">正在加载数据看板...</div>}>
      <DashboardContent />
    </Suspense>
  );
}
