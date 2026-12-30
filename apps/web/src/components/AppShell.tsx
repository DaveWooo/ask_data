'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ROLE_META } from '@/data/seed';
import { useAskData } from '@/context/AskDataContext';
import type { Role } from '@/types/askdata';
import { Modals } from '@/components/Modals';
import {
  IconArrowLeft,
  IconArrowUpRight,
  IconBolt,
  IconBuilding,
  IconCanvas,
  IconChartBar,
  IconChat,
  IconCheck,
  IconChevronsUD,
  IconCopy,
  IconCpu,
  IconDatabase,
  IconFolder,
  IconHome,
  IconList,
  IconMenu,
  IconMetrics,
  IconMoon,
  IconRotate,
  IconSettings,
  IconShield,
  IconSparkles,
  IconSun,
  IconUser,
  IconUsers,
  IconWand,
} from '@/components/Icons';

function getBreadcrumb(path: string): string {
  if (path === '/') return 'CRM 增长分析 / 欢迎使用';
  if (path.startsWith('/chat/')) return 'CRM 增长分析 / 对话问数';
  if (path === '/agents') return 'CRM 增长分析 / 智能体';
  if (path.startsWith('/agents/')) return '智能体 / 详情与配置';
  if (path === '/dashboard') return 'CRM 增长分析 / 数据看板与 Saved Tables';
  if (path === '/canvas') return '分析画卷 / 多节点归因与 SQL 调试';
  if (path === '/skills') return 'CRM 增长分析 / 技能';
  if (path === '/automations') return 'CRM 增长分析 / 自动化';
  if (path === '/settings/datasources') return '项目治理 / 数据源与语义';
  if (path.startsWith('/settings/datasources/')) return '数据源 / 表与字段语义、隐藏脱敏与 AI 索引';
  if (path === '/settings/metrics') return '项目治理 / 指标库与逐个开放';
  if (path.startsWith('/settings/metrics/')) return '指标库 / SQL 验证与审计';
  if (path === '/settings/models') return '系统设置 / 模型组管理 (Fast / Omni / Agent)';
  if (path === '/settings/members') return '成员与权限 / 项目成员';
  if (path === '/settings/roles') return '数据访问控制 / 角色与数据范围预览';
  if (path === '/settings/policies') return '数据访问控制 / 策略';
  if (path.startsWith('/settings/policies/')) return '策略 / 行级变量与脱敏规则';
  return 'AskData CRM';
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, toast, setRole, toggleTheme, resetDemo, showToast } = useAskData();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);

  const isSettingsMode = pathname.startsWith('/settings');
  const isAnalyst = state.role === 'analyst';
  const missingCount = state.members.filter((m) => m.missing).length;

  useEffect(() => {
    if (!isAnalyst && (pathname.startsWith('/settings') || pathname.startsWith('/canvas'))) {
      router.replace('/');
      showToast('当前角色无权访问治理后台或分析画卷，已返回首页');
    }
  }, [isAnalyst, pathname, router, showToast]);

  const navGo = (href: string) => {
    setMobileOpen(false);
    router.push(href);
  };

  const handleRoleSwitch = (r: Role) => {
    setRole(r);
    if (r !== 'analyst' && (pathname.startsWith('/settings') || pathname.startsWith('/canvas'))) {
      router.push('/');
    }
  };

  const meta = ROLE_META[state.role];

  return (
    <div className="app-layout">
      <div className={`mobile-backdrop ${mobileOpen ? 'open' : ''}`} onClick={() => setMobileOpen(false)} />

      <aside className={`sidebar ${mobileOpen ? 'open' : ''}`}>
        {isSettingsMode ? (
          <>
            <div className="sidebar-brand" style={{ borderBottom: '1px solid var(--border-subtle)' }}>
              <button type="button" className="btn btn-ghost" style={{ padding: '4px 8px', fontSize: 13 }} onClick={() => navGo('/')}>
                <IconArrowLeft /><span>返回</span>
              </button>
            </div>
            <div className="sidebar-scroll">
              <div className="nav-section">
                <button type="button" className={`nav-item ${pathname.startsWith('/settings/datasources') ? 'active' : ''}`} onClick={() => navGo('/settings/datasources')}>
                  <span className="nav-item-left"><IconDatabase /><span className="nav-item-label">数据源与语义</span></span>
                </button>
                <button type="button" className={`nav-item ${pathname.startsWith('/settings/metrics') ? 'active' : ''}`} onClick={() => navGo('/settings/metrics')}>
                  <span className="nav-item-left"><IconMetrics /><span className="nav-item-label">指标库</span></span>
                  <span className="badge badge-primary tabular-nums" style={{ padding: '1px 6px' }}>{state.metrics.length}</span>
                </button>
                <button type="button" className={`nav-item ${pathname === '/settings/models' ? 'active' : ''}`} onClick={() => navGo('/settings/models')}>
                  <span className="nav-item-left"><IconCpu /><span className="nav-item-label">模型组管理</span></span>
                </button>
              </div>
              <div className="nav-section">
                <div className="nav-section-title">数据访问控制</div>
                <button type="button" className={`nav-item ${pathname === '/settings/members' ? 'active' : ''}`} onClick={() => navGo('/settings/members')}>
                  <span className="nav-item-left"><IconUsers /><span className="nav-item-label">项目成员</span></span>
                  {missingCount > 0 && <span className="badge badge-warning tabular-nums" style={{ padding: '1px 6px' }}>待补齐 {missingCount}</span>}
                </button>
                <button type="button" className={`nav-item ${pathname === '/settings/roles' ? 'active' : ''}`} onClick={() => navGo('/settings/roles')}>
                  <span className="nav-item-left"><IconShield /><span className="nav-item-label">角色</span></span>
                </button>
                <button type="button" className={`nav-item ${pathname.startsWith('/settings/policies') ? 'active' : ''}`} onClick={() => navGo('/settings/policies')}>
                  <span className="nav-item-left"><IconList /><span className="nav-item-label">策略</span></span>
                </button>
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="sidebar-brand">
              <div className="brand-mark">
                <span className="brand-logo">A</span>
                <span className="brand-name">AskData</span>
                <span className="brand-tag">CRM</span>
              </div>
            </div>

            <div className="sidebar-project">
              <button type="button" className="project-btn" onClick={() => navGo('/')}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <IconFolder />
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>CRM 增长分析</span>
                </span>
                <IconChevronsUD />
              </button>
              {isAnalyst && (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  title="数据治理、指标开放、角色策略与模型组"
                  onClick={() => navGo('/settings/metrics')}
                >
                  <IconSettings />
                </button>
              )}
            </div>

            <div className="sidebar-scroll">
              <div className="nav-section">
                <button type="button" className={`nav-item ${pathname === '/' ? 'active' : ''}`} onClick={() => navGo('/')}>
                  <span className="nav-item-left"><IconHome /><span className="nav-item-label">欢迎使用</span></span>
                </button>
                <button type="button" className={`nav-item ${pathname.startsWith('/agents') ? 'active' : ''}`} onClick={() => navGo('/agents')}>
                  <span className="nav-item-left"><IconSparkles /><span className="nav-item-label">智能体</span></span>
                </button>
                <button type="button" className={`nav-item ${pathname === '/dashboard' ? 'active' : ''}`} onClick={() => navGo('/dashboard')}>
                  <span className="nav-item-left"><IconChartBar /><span className="nav-item-label">数据看板</span></span>
                </button>
                {isAnalyst && (
                  <button type="button" className={`nav-item ${pathname === '/canvas' ? 'active' : ''}`} onClick={() => navGo('/canvas')}>
                    <span className="nav-item-left"><IconCanvas /><span className="nav-item-label">分析画卷</span></span>
                    <span className="badge badge-primary" style={{ padding: '0 6px' }}>DAG</span>
                  </button>
                )}
              </div>

              <div className="nav-section">
                <button type="button" className={`nav-item ${pathname === '/skills' ? 'active' : ''}`} onClick={() => navGo('/skills')}>
                  <span className="nav-item-left"><IconWand /><span className="nav-item-label">技能</span></span>
                  <span className="tabular-nums" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{state.skills.length}</span>
                </button>
                <button type="button" className={`nav-item ${pathname === '/automations' ? 'active' : ''}`} onClick={() => navGo('/automations')}>
                  <span className="nav-item-left"><IconBolt /><span className="nav-item-label">自动化</span></span>
                </button>
              </div>

              <div className="nav-section">
                <div className="nav-section-title">
                  <span>最近对话</span>
                  <IconArrowUpRight size={13} />
                </div>
                {state.chats.slice(0, 8).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={`nav-item nav-item-sm ${pathname === `/chat/${c.id}` ? 'active' : ''}`}
                    onClick={() => navGo(`/chat/${c.id}`)}
                  >
                    <span className="nav-item-left">
                      <IconChat />
                      <span className="nav-item-label">{c.title}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        <div className="sidebar-footer">
          <button type="button" className="user-btn" onClick={() => setPopoverOpen((v) => !v)}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
              <span className="user-avatar-circle">{meta.userInitial}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.userName}</div>
                <div style={{ fontSize: 12, color: 'var(--fg-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>@CRM 数据与报告</div>
              </div>
            </div>
            <span className="badge" style={{ padding: '1px 7px' }}>{meta.short}</span>
          </button>
        </div>
      </aside>

      <div className="main-column">
        <header className="topbar">
          <div className="topbar-left">
            <button type="button" className="mobile-menu-btn" onClick={() => setMobileOpen(true)} aria-label="打开导航">
              <IconMenu />
            </button>
            <div className="breadcrumb">{getBreadcrumb(pathname)}</div>
          </div>
          <div className="topbar-right">
            <span className="hide-mobile" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>体验角色</span>
            <div className="segmented" role="tablist" aria-label="全局体验角色切换">
              {(['execution', 'management', 'analyst'] as Role[]).map((r) => (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={state.role === r}
                  className={`seg-btn ${state.role === r ? 'active' : ''}`}
                  onClick={() => handleRoleSwitch(r)}
                >
                  {ROLE_META[r].label}
                </button>
              ))}
            </div>
            {isSettingsMode ? (
              <button type="button" className="btn hide-mobile" onClick={() => navGo('/')}>
                <IconArrowLeft size={14} /><span>回到工作台</span>
              </button>
            ) : isAnalyst ? (
              <button type="button" className="btn hide-mobile" onClick={() => navGo('/settings/metrics')}>
                <IconSettings size={14} /><span>指标开放与治理</span>
              </button>
            ) : null}
          </div>
        </header>

        <main className="page-container">{children}</main>
      </div>

      {popoverOpen && (
        <>
          <div className="popover-backdrop" onClick={() => setPopoverOpen(false)} />
          <div className="floating-menu user-popover">
            <button type="button" className="menu-item" onClick={() => { handleRoleSwitch('analyst'); setPopoverOpen(false); }}>
              <IconUser size={15} /><span>切换：数据分析师</span>
            </button>
            <button type="button" className="menu-item" onClick={() => { handleRoleSwitch('management'); setPopoverOpen(false); }}>
              <IconBuilding size={15} /><span>切换：管理层视角</span>
            </button>
            <button type="button" className="menu-item" onClick={() => { handleRoleSwitch('execution'); setPopoverOpen(false); }}>
              <IconUsers size={15} /><span>切换：执行层视角</span>
            </button>
            <div className="menu-divider" />
            <button type="button" className="menu-item" onClick={() => { toggleTheme(); setPopoverOpen(false); }}>
              {state.theme === 'light' ? <IconMoon /> : <IconSun />}
              <span>{state.theme === 'light' ? '切换深色主题' : '切换浅色主题'}</span>
            </button>
            {isAnalyst && (
              <>
                <button type="button" className="menu-item" onClick={() => { navGo('/settings/models'); setPopoverOpen(false); }}>
                  <IconCpu size={15} /><span>系统设置 · 模型组管理</span>
                </button>
                <button type="button" className="menu-item" onClick={() => { navGo('/settings/members'); setPopoverOpen(false); }}>
                  <IconUsers size={15} /><span>项目成员与变量补齐</span>
                </button>
              </>
            )}
            <button type="button" className="menu-item" onClick={() => { resetDemo(); setPopoverOpen(false); router.push('/'); }}>
              <IconRotate /><span>重置演示数据</span>
            </button>
            <div className="menu-divider" />
            <div style={{ padding: '6px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--fg-muted)' }}>
              <span className="mono">v1.0.0-mvp</span>
              <IconCopy size={13} />
            </div>
          </div>
        </>
      )}

      <Modals />

      {toast && (
        <div className="toast" role="status">
          <span style={{ color: 'var(--success)', display: 'inline-flex' }}><IconCheck /></span>
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}
