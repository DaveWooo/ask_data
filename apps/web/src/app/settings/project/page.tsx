'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { IconClose, IconCopy, IconPlus, IconSearch, IconTrash } from '@/components/Icons';

interface JoinRequest {
  id: string;
  userId: string;
  name: string;
  dept: string;
  requestedAt: string;
  status: 'pending' | 'approved' | 'rejected';
}

interface InviteLink {
  id: string;
  token: string;
  url: string;
  projRole: string;
  dataRole: string;
  status: 'active' | 'revoked';
  createdAt: string;
}

interface ProjectSettingsData {
  name: string;
  allowDiscovery: boolean;
  joinRequests: JoinRequest[];
  inviteLinks: InviteLink[];
}

export default function ProjectSettingsPage() {
  const { state, setDefaultModelGroup, refreshMetaState, showToast } = useAskData();
  const [settings, setSettings] = useState<ProjectSettingsData>({
    name: 'CRM 增长分析',
    allowDiscovery: false,
    joinRequests: [],
    inviteLinks: [],
  });
  const [nameDraft, setNameDraft] = useState('CRM 增长分析');
  const [savingName, setSavingName] = useState(false);
  const [memberSearch, setMemberSearch] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteProjRole, setInviteProjRole] = useState('成员');
  const [inviteDataRole, setInviteDataRole] = useState('管理层（仅已开放指标）');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    fetch('/api/project/settings')
      .then((r) => r.json())
      .then((json: { ok?: boolean; settings?: ProjectSettingsData }) => {
        if (json.ok && json.settings) {
          setSettings(json.settings);
          setNameDraft(json.settings.name);
        }
      })
      .catch(() => {});
  }, []);

  const defaultModelGroup = state.modelGroups.find((g) => g.isDefault) || state.modelGroups[0];
  const pendingRequests = settings.joinRequests.filter((r) => r.status === 'pending');

  const filteredMembers = useMemo(() => {
    const kw = memberSearch.trim().toLowerCase();
    if (!kw) return state.members;
    return state.members.filter(
      (m) => m.name.toLowerCase().includes(kw) || m.id.toLowerCase().includes(kw) || m.dept.toLowerCase().includes(kw)
    );
  }, [state.members, memberSearch]);

  const handleSaveName = async () => {
    const nextName = nameDraft.trim();
    if (!nextName || nextName === settings.name) return;
    setSavingName(true);
    try {
      const res = await fetch('/api/project/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nextName }),
      });
      const json = (await res.json()) as { ok?: boolean; settings?: ProjectSettingsData };
      if (json.ok && json.settings) {
        setSettings(json.settings);
        setNameDraft(json.settings.name);
        showToast('已更新项目名称');
      }
    } catch {
      showToast('保存项目名称失败');
    } finally {
      setSavingName(false);
    }
  };

  const handleToggleDiscovery = async (allow: boolean) => {
    try {
      const res = await fetch('/api/project/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ allowDiscovery: allow }),
      });
      const json = (await res.json()) as { ok?: boolean; settings?: ProjectSettingsData };
      if (json.ok && json.settings) {
        setSettings(json.settings);
        showToast(allow ? '已允许组织成员发现并申请加入' : '已设为不允许发现');
      }
    } catch {
      showToast('更新项目发现设置失败');
    }
  };

  const handleCreateInvite = async () => {
    try {
      const res = await fetch('/api/project/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_invite',
          projRole: inviteProjRole,
          dataRole: inviteDataRole,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; settings?: ProjectSettingsData };
      if (json.ok && json.settings) {
        setSettings(json.settings);
        setInviteOpen(false);
        showToast('已创建项目邀请链接');
      }
    } catch {
      showToast('创建邀请链接失败');
    }
  };

  const handleRevokeInvite = async (inviteId: string) => {
    try {
      const res = await fetch('/api/project/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke_invite', inviteId }),
      });
      const json = (await res.json()) as { ok?: boolean; settings?: ProjectSettingsData };
      if (json.ok && json.settings) {
        setSettings(json.settings);
        showToast('已撤销邀请链接');
      }
    } catch {
      showToast('撤销邀请链接失败');
    }
  };

  const handleResolveRequest = async (requestId: string, decision: 'approve' | 'reject') => {
    try {
      const res = await fetch('/api/project/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'resolve_request', requestId, decision }),
      });
      const json = (await res.json()) as { ok?: boolean; settings?: ProjectSettingsData };
      if (json.ok && json.settings) {
        setSettings(json.settings);
        showToast(decision === 'approve' ? '已同意加入申请' : '已拒绝加入申请');
      }
    } catch {
      showToast('处理申请失败');
    }
  };

  const handleDeleteProject = async () => {
    if (deleteConfirmInput.trim() !== settings.name.trim() || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch('/api/project/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'delete_project', confirmName: deleteConfirmInput }),
      });
      const json = (await res.json()) as { ok?: boolean; settings?: ProjectSettingsData; error?: string };
      if (json.ok && json.settings) {
        setSettings(json.settings);
        setNameDraft(json.settings.name);
        setDeleteConfirmInput('');
        setDeleteOpen(false);
        await refreshMetaState();
        showToast('项目已重置为初始状态');
      } else {
        showToast(json.error || '删除项目失败');
      }
    } catch {
      showToast('删除项目接口暂不可用');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">项目设置</h1>
          <p className="page-subtitle">管理项目标识、默认模型组合、组织发现策略、成员与邀请链接</p>
        </div>
      </div>

      {/* 1. 通用 */}
      <div className="stack-sm">
        <div className="section-title">通用</div>
        <div className="card stack-md">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 14 }}>项目名称</div>
              <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>用于界面显示的项目标识名称</div>
            </div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <input
                className="input"
                style={{ width: 240 }}
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => void handleSaveName()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void handleSaveName();
                }}
              />
              <button
                type="button"
                className="btn btn-sm"
                disabled={savingName || !nameDraft.trim() || nameDraft.trim() === settings.name}
                onClick={() => void handleSaveName()}
              >
                {savingName ? '保存中...' : '保存'}
              </button>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div style={{ maxWidth: 560 }}>
              <div style={{ fontWeight: 600, fontSize: 14 }}>模型</div>
              <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2, lineHeight: 1.55 }}>
                AskData 是一个多模型系统，会根据任务的复杂度选择不同尺寸和功能的模型，以在准确性、稳定性与响应速度之间取得平衡，您可以在这里设置希望使用的模型组合。
              </div>
            </div>
            <select
              className="select"
              style={{ width: 220 }}
              value={defaultModelGroup?.id || ''}
              onChange={(e) => setDefaultModelGroup(e.target.value)}
              aria-label="默认模型组合"
            >
              {state.modelGroups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.isDefault ? `默认 (${g.name})` : g.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* 2. 项目发现 */}
      <div className="stack-sm">
        <div className="section-title">项目发现</div>
        <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>允许组织成员发现并申请加入</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
              未加入的人无法发现项目，仍可由管理员添加或邀请加入。已有成员不受影响。
            </div>
          </div>
          <select
            className="select"
            style={{ width: 220 }}
            value={settings.allowDiscovery ? 'allow' : 'deny'}
            onChange={(e) => void handleToggleDiscovery(e.target.value === 'allow')}
            aria-label="项目发现策略"
          >
            <option value="deny">不允许发现</option>
            <option value="allow">允许发现并申请加入</option>
          </select>
        </div>
      </div>

      {/* 3. 加入申请 */}
      <div className="stack-sm">
        <div className="section-title">加入申请</div>
        <div className="card stack-sm">
          <div style={{ fontSize: 13, color: 'var(--fg-muted)' }}>
            待处理加入申请（{pendingRequests.length}）
          </div>
          {pendingRequests.length > 0 && (
            <div className="stack-sm">
              {pendingRequests.map((req) => (
                <div key={req.id} className="callout" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <strong style={{ fontSize: 13 }}>{req.name}</strong>
                    <span style={{ fontSize: 12, color: 'var(--fg-muted)', marginLeft: 8 }}>{req.dept} · {req.requestedAt}</span>
                  </div>
                  <div className="row-wrap">
                    <button type="button" className="btn btn-sm" onClick={() => void handleResolveRequest(req.id, 'reject')}>拒绝</button>
                    <button type="button" className="btn btn-primary btn-sm" onClick={() => void handleResolveRequest(req.id, 'approve')}>同意加入</button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* 4. 项目成员 */}
      <div className="stack-sm">
        <div className="section-title">项目成员</div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div className="search-wrap" style={{ flex: 1 }}>
            <span className="search-icon"><IconSearch /></span>
            <input
              className="input"
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="搜索昵称或用户 ID"
            />
          </div>
          <Link href="/settings/members" className="btn btn-primary btn-sm">
            <IconPlus size={13} />添加成员
          </Link>
        </div>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>名称</th>
                  <th>项目角色</th>
                  <th>数据角色</th>
                  <th>部门 / 变量状态</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((m) => (
                  <tr key={m.id}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <span
                          style={{
                            width: 30,
                            height: 30,
                            borderRadius: '999px',
                            background: 'var(--surface)',
                            border: '1px solid var(--border)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 12,
                            fontWeight: 600,
                            flexShrink: 0,
                          }}
                        >
                          {m.name.slice(0, 1)}
                        </span>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: 13 }}>{m.name}</div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--fg-muted)' }}>{m.id}</div>
                        </div>
                      </div>
                    </td>
                    <td><span className="badge badge-primary">{m.projRole}</span></td>
                    <td><span className="badge">{m.dataRole}</span></td>
                    <td style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                      {m.dept} · {m.missing ? '待补齐角色变量' : '正常'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ padding: '10px 14px', borderTop: '1px solid var(--border-subtle)', fontSize: 12, color: 'var(--fg-muted)' }}>
            共 {filteredMembers.length} 条
          </div>
        </div>
      </div>

      {/* 5. 邀请加入项目 */}
      <div className="stack-sm">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div className="section-title">邀请加入项目</div>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setInviteOpen(true)}>
            <IconPlus size={13} />创建邀请链接
          </button>
        </div>
        <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>邀请链接</th>
                  <th>项目角色</th>
                  <th>数据权限</th>
                  <th>状态</th>
                  <th>邀请链接操作</th>
                </tr>
              </thead>
              <tbody>
                {settings.inviteLinks.length === 0 ? (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--fg-muted)', padding: '24px 12px' }}>
                      暂无邀请链接
                    </td>
                  </tr>
                ) : (
                  settings.inviteLinks.map((inv) => {
                    const fullUrl = typeof window !== 'undefined' ? `${window.location.origin}${inv.url}` : inv.url;
                    return (
                      <tr key={inv.id}>
                        <td className="mono" style={{ fontSize: 12 }}>{inv.url}</td>
                        <td><span className="badge badge-primary">{inv.projRole}</span></td>
                        <td style={{ fontSize: 12 }}>{inv.dataRole}</td>
                        <td>
                          <span className={`badge ${inv.status === 'active' ? 'badge-success' : ''}`}>
                            {inv.status === 'active' ? '有效' : '已撤销'}
                          </span>
                        </td>
                        <td>
                          <div className="row-wrap">
                            <button
                              type="button"
                              className="btn btn-sm"
                              onClick={() => {
                                navigator.clipboard?.writeText(fullUrl).catch(() => {});
                                showToast('已复制邀请链接');
                              }}
                            >
                              <IconCopy size={12} />复制
                            </button>
                            {inv.status === 'active' && (
                              <button
                                type="button"
                                className="btn btn-ghost btn-sm"
                                onClick={() => void handleRevokeInvite(inv.id)}
                              >
                                <IconTrash size={12} />撤销
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* 6. 危险操作 */}
      <div className="stack-sm">
        <div className="section-title" style={{ color: '#dc2626' }}>危险操作</div>
        <div
          className="card"
          style={{
            borderColor: '#ef4444',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div>
            <div style={{ fontWeight: 600, fontSize: 14 }}>删除项目</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 2 }}>
              删除项目将删除所有数据，此操作无法撤销
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            style={{ background: '#fee2e2', borderColor: '#fecaca', color: '#dc2626' }}
            onClick={() => {
              setDeleteConfirmInput('');
              setDeleteOpen(true);
            }}
          >
            删除项目
          </button>
        </div>
      </div>

      {/* 创建邀请链接弹窗 */}
      {inviteOpen && (
        <div className="modal-backdrop" onClick={() => setInviteOpen(false)}>
          <div className="modal-card stack-md" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>创建邀请链接</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setInviteOpen(false)}>
                <IconClose size={16} />
              </button>
            </div>
            <div className="stack-sm">
              <label style={{ fontSize: 12, fontWeight: 600 }}>项目角色</label>
              <select className="select" value={inviteProjRole} onChange={(e) => setInviteProjRole(e.target.value)}>
                <option value="成员">成员</option>
                <option value="管理员">管理员</option>
              </select>
            </div>
            <div className="stack-sm">
              <label style={{ fontSize: 12, fontWeight: 600 }}>数据权限</label>
              <select className="select" value={inviteDataRole} onChange={(e) => setInviteDataRole(e.target.value)}>
                <option value="管理层（仅已开放指标）">管理层（仅已开放指标）</option>
                <option value="执行层（本人/团队范围）">执行层（本人/团队范围）</option>
                <option value="可访问全部数据（数据分析师）">可访问全部数据（数据分析师）</option>
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setInviteOpen(false)}>取消</button>
              <button type="button" className="btn btn-primary" onClick={() => void handleCreateInvite()}>创建链接</button>
            </div>
          </div>
        </div>
      )}

      {/* 删除项目确认弹窗 */}
      {deleteOpen && (
        <div className="modal-backdrop" onClick={() => !deleting && setDeleteOpen(false)}>
          <div className="modal-card stack-md" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 16, fontWeight: 600, color: '#dc2626' }}>确认删除项目</h2>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setDeleteOpen(false)} disabled={deleting}>
                <IconClose size={16} />
              </button>
            </div>
            <div style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--fg-muted)' }}>
              此操作将重置并清除当前项目的所有工作台数据（不可撤销）。请输入项目名称「<strong style={{ color: 'var(--fg)' }}>{settings.name}</strong>」以确认：
            </div>
            <input
              className="input"
              value={deleteConfirmInput}
              onChange={(e) => setDeleteConfirmInput(e.target.value)}
              placeholder={`请输入：${settings.name}`}
            />
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={() => setDeleteOpen(false)} disabled={deleting}>取消</button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deleting || deleteConfirmInput.trim() !== settings.name.trim()}
                onClick={() => void handleDeleteProject()}
              >
                <IconTrash size={14} />{deleting ? '处理中...' : '确认删除项目'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
