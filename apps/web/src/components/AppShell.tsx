'use client';

import React, { useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ROLE_META } from '@/data/seed';
import { useAskData } from '@/context/AskDataContext';
import type { Role } from '@/types/askdata';
import { getBreadcrumbSegments } from '@/lib/navigation';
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
  IconDownload,
  IconLock,
  IconSave,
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

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { state, sessionMemberId, toast, setRole, toggleTheme, resetDemo, showToast, openModal } = useAskData();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [authRequired, setAuthRequired] = useState(false);

  useEffect(() => {
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((json: { required?: boolean }) => setAuthRequired(Boolean(json.required)))
      .catch(() => setAuthRequired(false));
  }, []);

  // 登录页与公开只读分享页独立渲染（不含侧栏与顶部栏）
  const isStandalonePage = pathname === '/login' || pathname.startsWith('/share/');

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

  // 登录页与公开分享页不渲染应用外壳
  if (isStandalonePage) {
    return <div className="login-shell">{children}</div>;
  }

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
                <button type="button" className={`nav-item ${pathname === '/settings/project' ? 'active' : ''}`} onClick={() => navGo('/settings/project')}>
                  <span className="nav-item-left"><IconSettings /><span className="nav-item-label">项目设置</span></span>
                </button>
                <button type="button" className={`nav-item ${pathname.startsWith('/settings/datasources') ? 'active' : ''}`} onClick={() => navGo('/settings/datasources')}>
                  <span className="nav-item-left"><IconDatabase /><span className="nav-item-label">数据源</span></span>
                </button>
                <button type="button" className={`nav-item ${pathname.startsWith('/settings/metrics') ? 'active' : ''}`} onClick={() => navGo('/settings/metrics')}>
                  <span className="nav-item-left"><IconMetrics /><span className="nav-item-label">指标库</span></span>
                  <span className="badge badge-primary tabular-nums" style={{ padding: '1px 6px' }}>{state.metrics.length}</span>
                </button>
                <button type="button" className={`nav-item ${pathname === '/settings/collections' ? 'active' : ''}`} onClick={() => navGo('/settings/collections')}>
                  <span className="nav-item-left"><IconList /><span className="nav-item-label">采集表</span></span>
                  <span className="badge badge-success" style={{ padding: '1px 6px' }}>同步</span>
                </button>
              </div>
              <div className="nav-section">
                <button type="button" className={`nav-item ${pathname === '/settings/connections' ? 'active' : ''}`} onClick={() => navGo('/settings/connections')}>
                  <span className="nav-item-left"><IconBolt /><span className="nav-item-label">数据接入</span></span>
                  <span className="badge" style={{ padding: '1px 6px' }}>DB</span>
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
              <button
                type="button"
                className="brand-mark"
                style={{ border: 'none', background: 'transparent', padding: 0, cursor: 'pointer' }}
                onClick={() => navGo('/')}
              >
                <span className="brand-logo">A</span>
                <span className="brand-name">AskData</span>
                <span className="brand-tag">CRM</span>
              </button>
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
                  title="项目设置、数据治理、指标开放与模型组"
                  onClick={() => navGo('/settings/project')}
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
                <button
                  type="button"
                  className="nav-section-title"
                  style={{ border: 'none', background: 'transparent', width: '100%', cursor: 'pointer' }}
                  onClick={() => navGo('/')}
                  title="发起新对话"
                >
                  <span>最近对话</span>
                  <IconArrowUpRight size={13} />
                </button>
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
            <div className="breadcrumb" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {getBreadcrumbSegments(pathname).map((seg, i, arr) => (
                <React.Fragment key={`${seg.label}-${i}`}>
                  {seg.href && i < arr.length - 1 ? (
                    <button
                      type="button"
                      style={{
                        border: 'none',
                        background: 'transparent',
                        padding: 0,
                        color: 'var(--fg-muted)',
                        cursor: 'pointer',
                        fontSize: 12,
                      }}
                      onClick={() => navGo(seg.href!)}
                    >
                      {seg.label}
                    </button>
                  ) : (
                    <span style={{ color: i === arr.length - 1 ? 'var(--fg)' : 'var(--fg-muted)', fontWeight: i === arr.length - 1 ? 500 : 400 }}>
                      {seg.label}
                    </span>
                  )}
                  {i < arr.length - 1 && <span style={{ color: 'var(--fg-muted)' }}>/</span>}
                </React.Fragment>
              ))}
            </div>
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
                  disabled={Boolean(sessionMemberId)}
                  title={
                    sessionMemberId
                      ? '当前登录会话已绑定成员身份，角色由服务端成员身份决定，无法切换'
                      : undefined
                  }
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
            {isAnalyst && (
              <button
                type="button"
                className="menu-item"
                onClick={() => {
                  window.open('/api/project/export', '_blank');
                  setPopoverOpen(false);
                  showToast('已开始导出项目配置（含明文密码，请按凭证文件保管）');
                }}
              >
                <IconDownload /><span>导出项目配置</span>
              </button>
            )}
            {isAnalyst && (
              <button
                type="button"
                className="menu-item"
                onClick={() => { openModal({ type: 'import_project' }); setPopoverOpen(false); }}
              >
                <IconSave /><span>导入项目配置</span>
              </button>
            )}
            {authRequired && (
              <button
                type="button"
                className="menu-item"
                onClick={async () => {
                  setPopoverOpen(false);
                  try {
                    await fetch('/api/auth/logout', { method: 'POST' });
                  } catch {
                    // ignore
                  }
                  router.replace('/login');
                  router.refresh();
                }}
              >
                <IconLock /><span>退出登录</span>
              </button>
            )}
            <button type="button" className="menu-item" onClick={() => { resetDemo(); setPopoverOpen(false); router.push('/'); }}>
              <IconRotate /><span>重置演示数据</span>
            </button>
            <div className="menu-divider" />
            <div style={{ padding: '6px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--fg-muted)' }}>
              <span className="mono">v0.16.0</span>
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
