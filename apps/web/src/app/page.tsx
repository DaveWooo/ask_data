'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ROLE_META, getOpenMetricsForRole } from '@/data/seed';
import { useAskData } from '@/context/AskDataContext';
import { PersonaAvatar, WelcomeHeroArt } from '@/components/PersonaAvatar';
import {
  IconArrowUp,
  IconArrowUpRight,
  IconBolt,
  IconCanvas,
  IconChartBar,
  IconClose,
  IconDoc,
  IconLock,
  IconPlus,
  IconSparkles,
  IconWand,
} from '@/components/Icons';

export default function WelcomePage() {
  const router = useRouter();
  const { state, sessionMemberId, setThinkMode, createChat, openModal, showToast } = useAskData();
  const [question, setQuestion] = useState('');
  const [selectedSkill, setSelectedSkill] = useState<string | null>(null);
  const [plusOpen, setPlusOpen] = useState(false);
  const [slashOpen, setSlashOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [asMember, setAsMember] = useState('');
  const [selectedAgentId, setSelectedAgentId] = useState<string>(state.agents[0]?.id || 'a_funnel');
  const activeAgent = state.agents.find((a) => a.id === selectedAgentId) || state.agents[0];
  const chatSkills = useMemo(() => state.skills.filter((sk) => sk.scope !== 'dashboard'), [state.skills]);

  const openMetrics = useMemo(
    () => getOpenMetricsForRole(state.metrics, state.role),
    [state.metrics, state.role]
  );
  const activeMeta = ROLE_META[state.role];

  const handleInputChange = (val: string) => {
    setQuestion(val);
    if (val === '/' || val.endsWith(' /')) {
      setSlashOpen(true);
      setPlusOpen(false);
    } else if (!val.includes('/')) {
      setSlashOpen(false);
    }
  };

  const handleSubmit = async (customQ?: string) => {
    const q = (customQ ?? question).trim() || '华东大区上月商机赢单率环比变化如何？';
    if (submitting) return;
    setSubmitting(true);
    setPlusOpen(false);
    setSlashOpen(false);
    try {
      // 会话已绑定成员时不再传客户端 memberId（服务端以会话为准）
      const chatId = await createChat(q, selectedSkill, sessionMemberId ? null : asMember || null, activeAgent?.id || null);
      router.push(`/chat/${chatId}`);
    } finally {
      setSubmitting(false);
    }
  };

  const quickChips = useMemo(() => {
    const base = openMetrics.slice(0, 3).map((m) => ({
      label: `查询「${m.name}」趋势与归因`,
      q: `请帮我分析${m.name}的变化趋势与主要原因`,
      restricted: false,
    }));
    if (state.role !== 'analyst') {
      base.push({
        label: '销售个人毛利率排行（拦截测试）',
        q: '帮我查一下上月销售个人毛利率排行',
        restricted: true,
      });
    } else {
      base.push({
        label: '排查 14 天未跟进高意向商机',
        q: '当前有哪些超过 14 天未跟进的 A/B 级高意向商机？',
        restricted: false,
      });
    }
    return base;
  }, [openMetrics, state.role]);

  return (
    <div className="welcome-wrap">
      {(plusOpen || slashOpen) && (
        <div
          className="popover-backdrop"
          onClick={() => {
            setPlusOpen(false);
            setSlashOpen(false);
          }}
        />
      )}

      {/* Hero */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 16, flexWrap: 'wrap', paddingTop: 10 }}>
        <WelcomeHeroArt />
        <div style={{ textAlign: 'left' }}>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: '-0.02em' }}>
            想问什么 CRM 数据？
          </h1>
          <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--fg-muted)' }}>
            自然语言直达宽表 · 统一语义口径 · 自动归因报告与行级权限隔离
          </p>
        </div>
      </div>

      {/* Omnibox */}
      <div className="omnibox-wrap">
        <div className="omnibox">
          {selectedSkill && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <span className="badge badge-primary" style={{ gap: 6 }}>
                <IconWand size={12} />
                技能：{selectedSkill}
                <button
                  type="button"
                  style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer', display: 'inline-flex', color: 'inherit' }}
                  onClick={() => setSelectedSkill(null)}
                  aria-label="移除技能"
                >
                  <IconClose size={12} />
                </button>
              </span>
            </div>
          )}

          <div className="omnibox-row">
            <button
              type="button"
              className="btn btn-ghost btn-circle"
              style={{ border: '1px solid var(--border-subtle)', position: 'relative', zIndex: 51 }}
              onClick={() => {
                setPlusOpen((v) => !v);
                setSlashOpen(false);
              }}
              aria-label="更多操作"
              title="新建看板 / 导入 Excel / 新建画卷"
            >
              <IconPlus size={16} />
            </button>

            <input
              className="omnibox-input"
              value={question}
              onChange={(e) => handleInputChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                }
              }}
              placeholder="输入业务问题，或输入 / 选择 11 项分析技能..."
              aria-label="问数输入框"
            />

            <button
              type="button"
              className="btn btn-primary btn-circle"
              disabled={submitting}
              onClick={() => handleSubmit()}
              aria-label="发送问题"
              title="发送问题"
            >
              <IconArrowUp size={16} />
            </button>
          </div>

          <div className="omnibox-footer">
            <div className="row-wrap" style={{ gap: 6 }}>
              <div className="segmented" style={{ padding: 2 }}>
                <button
                  type="button"
                  className={`seg-btn ${state.thinkMode === 'fast' ? 'active' : ''}`}
                  style={{ padding: '3px 8px' }}
                  onClick={() => setThinkMode('fast')}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <IconBolt size={12} />
                    快速
                  </span>
                </button>
                <button
                  type="button"
                  className={`seg-btn ${state.thinkMode === 'deep' ? 'active' : ''}`}
                  style={{ padding: '3px 8px' }}
                  onClick={() => setThinkMode('deep')}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <IconSparkles size={12} />
                    深度思考
                  </span>
                </button>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ position: 'relative', zIndex: 51 }}
                onClick={() => {
                  setSlashOpen((v) => !v);
                  setPlusOpen(false);
                }}
              >
                <IconWand size={13} />
                技能 (/)
              </button>
            </div>

            <div className="row-wrap" style={{ gap: 8, color: 'var(--fg-muted)' }}>
              <select
                className="select"
                style={{ fontSize: 12, padding: '2px 8px' }}
                value={sessionMemberId ? '' : asMember}
                disabled={Boolean(sessionMemberId)}
                onChange={(e) => setAsMember(e.target.value)}
                title={
                  sessionMemberId
                    ? '当前登录会话已绑定成员身份，服务端以此为准，无法在此切换'
                    : '按指定成员身份提问：服务端会用该成员的数据角色与角色变量注入行级过滤'
                }
                aria-label="以成员身份提问"
              >
                <option value="">
                  {sessionMemberId
                    ? `会话身份：${state.members.find((m) => m.id === sessionMemberId)?.name || sessionMemberId}`
                    : `当前角色身份（${activeMeta.label}）`}
                </option>
                {state.members.map((mb) => (
                  <option key={mb.id} value={mb.id}>
                    {mb.name} · {mb.dataRole}
                    {mb.missing ? '（变量缺失）' : ''}
                  </option>
                ))}
              </select>
              <span className="badge" style={{ gap: 5 }}>
                {state.role === 'analyst' ? <IconSparkles size={12} /> : <IconLock size={12} />}
                {activeMeta.varHint}
              </span>
              <select
                className="select"
                style={{ fontSize: 12, padding: '2px 8px' }}
                value={activeAgent?.id || ''}
                onChange={(e) => setSelectedAgentId(e.target.value)}
                aria-label="选择问数智能体"
              >
                {state.agents.map((ag) => (
                  <option key={ag.id} value={ag.id}>{ag.name}</option>
                ))}
              </select>
              {activeAgent && (
                <Link href={`/agents/${activeAgent.id}`} className="badge badge-primary" style={{ gap: 5 }}>
                  <PersonaAvatar variant={activeAgent.avatar} size={16} />
                  配置
                </Link>
              )}
            </div>
          </div>
        </div>

        {/* + Popover */}
        {plusOpen && (
          <div className="floating-menu" style={{ top: 52, left: 0, width: 224 }}>
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setPlusOpen(false);
                router.push('/dashboard');
              }}
            >
              <IconChartBar size={15} />
              <span>搭建 Dashboard</span>
            </button>
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setPlusOpen(false);
                if (activeAgent?.capabilities.python === false) {
                  showToast('当前智能体已关闭 Python 沙箱能力，暂不支持导入 Excel 分析');
                  return;
                }
                openModal({ type: 'import_excel', data: activeAgent ? { agentId: activeAgent.id } : undefined });
              }}
            >
              <IconDoc size={15} />
              <span>导入 Excel 临时分析</span>
            </button>
            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setPlusOpen(false);
                if (state.role !== 'analyst') {
                  showToast('「分析画卷」仅限数据分析师使用');
                  return;
                }
                router.push('/canvas');
              }}
            >
              <IconCanvas size={15} />
              <span>新建分析画卷</span>
            </button>
          </div>
        )}

        {/* / Skill Picker Popover */}
        {slashOpen && (
          <div className="floating-menu" style={{ top: 52, left: 42, width: 320, maxHeight: 320, overflowY: 'auto' }}>
            <div style={{ padding: '4px 10px 6px', fontSize: 12, fontWeight: 600, color: 'var(--fg-muted)' }}>
              选择分析技能（11 项 CRM 预置）
            </div>
            {chatSkills.map((sk) => (
              <button
                key={sk.id}
                type="button"
                className="menu-item"
                style={{ alignItems: 'flex-start', flexDirection: 'column', gap: 2 }}
                onClick={() => {
                  setSelectedSkill(sk.name);
                  setQuestion((prev) => prev.replace(/\s*\/$/, ''));
                  setSlashOpen(false);
                }}
              >
                <span style={{ fontWeight: 600, color: 'var(--fg)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <IconWand size={13} />
                  {sk.name}
                  {activeAgent?.skills.includes(sk.id) && <span className="badge badge-primary" style={{ fontSize: 10 }}>已挂载</span>}
                </span>
                <span style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{sk.desc}</span>
              </button>
            ))}
          </div>
        )}

        {/* Quick Chips */}
        <div className="row-wrap" style={{ justifyContent: 'center', marginTop: 12 }}>
          {quickChips.map((chip) => (
            <button
              key={chip.label}
              type="button"
              className="chip-btn"
              onClick={() => handleSubmit(chip.q)}
            >
              {chip.restricted ? <IconLock size={12} /> : <IconSparkles size={12} />}
              {chip.label}
            </button>
          ))}
        </div>
      </div>

      {/* Status Banner */}
      <div
        className={`callout ${state.role === 'analyst' ? 'callout-primary' : 'callout-success'}`}
        style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {state.role === 'analyst' ? <IconSparkles size={15} /> : <IconLock size={15} />}
          <span>
            当前角色：<strong>{activeMeta.label}</strong>（{activeMeta.scope}）· 当前可查指标{' '}
            <strong className="tabular-nums">{openMetrics.length} / {state.metrics.length}</strong> 项
            {state.role !== 'analyst' && '（底层 SQL 脚本与未授权字段已在后端物理剥离）'}
          </span>
        </div>
        {state.role === 'analyst' && (
          <Link href="/settings/metrics" className="btn-link">
            前往逐个开放指标 <IconArrowUpRight size={13} />
          </Link>
        )}
      </div>

      {/* Agent Cards */}
      <div className="stack-sm">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h2 className="section-title">常用数据智能体</h2>
          <Link href="/agents" className="btn-link">
            查看全部 <IconArrowUpRight size={13} />
          </Link>
        </div>
        <div className="grid-2">
          {state.agents.slice(0, 4).map((ag) => (
            <Link
              key={ag.id}
              href={`/agents/${ag.id}`}
              className="card card-interactive"
              style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}
            >
              <PersonaAvatar variant={ag.avatar} size={44} />
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontWeight: 600, fontSize: 14 }}>{ag.name}</span>
                  <span className="badge">{ag.scopeLabel}</span>
                </div>
                <p style={{ margin: '4px 0 0', fontSize: 12, color: 'var(--fg-muted)', lineHeight: 1.5 }}>{ag.desc}</p>
              </div>
            </Link>
          ))}
        </div>
      </div>

      {/* 3 Quick Action Cards */}
      <div className="grid-3">
        <Link href="/dashboard" className="card card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="empty-icon-box" style={{ width: 34, height: 34, borderRadius: 8 }}>
            <IconChartBar size={17} />
          </div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>自动化数据看板</div>
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
            漏斗瓶颈、Adtributor 瀑布归因、收入预测与定时刷新数据表。
          </div>
        </Link>
        <Link href="/skills" className="card card-interactive" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div className="empty-icon-box" style={{ width: 34, height: 34, borderRadius: 8 }}>
            <IconWand size={17} />
          </div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>11 项 CRM 分析技能</div>
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
            输入 / 一键挂载归因分析、同期群、异常检测与敏感性压力测试。
          </div>
        </Link>
        <button
          type="button"
          className="card card-interactive"
          style={{ display: 'flex', flexDirection: 'column', gap: 8, textAlign: 'left' }}
          onClick={() => {
            if (activeAgent?.capabilities.python === false) {
              showToast('当前智能体已关闭 Python 沙箱能力，暂不支持导入 Excel 分析');
              return;
            }
            openModal({ type: 'import_excel', data: activeAgent ? { agentId: activeAgent.id } : undefined });
          }}
        >
          <div className="empty-icon-box" style={{ width: 34, height: 34, borderRadius: 8 }}>
            <IconDoc size={17} />
          </div>
          <div style={{ fontWeight: 600, fontSize: 13 }}>导入 Excel 临时分析</div>
          <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
            上传活动名单或渠道投放明细，在零客户明文出域保护下即时分析。
          </div>
        </button>
      </div>
    </div>
  );
}
