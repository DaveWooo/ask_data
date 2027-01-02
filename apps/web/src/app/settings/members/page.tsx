'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAskData } from '@/context/AskDataContext';
import { IconAlert, IconUsers } from '@/components/Icons';

export default function MembersPage() {
  const { state, openModal, showToast } = useAskData();
  const [serverMembers, setServerMembers] = useState<
    Array<{
      id: string;
      name: string;
      dataRole: string;
      varsLabel: string;
      missing: boolean;
      missingVars: string[];
      hasToken?: boolean;
    }>
  >([]);
  const [issuedToken, setIssuedToken] = useState<{ memberId: string; token: string } | null>(null);
  const [tokenBusy, setTokenBusy] = useState(false);

  const refreshServerMembers = () => {
    void fetch('/api/members')
      .then((r) => r.json())
      .then((json: { members?: typeof serverMembers }) => setServerMembers(json.members || []))
      .catch(() => setServerMembers([]));
  };

  const handleIssueToken = async (memberId: string, login = false) => {
    setTokenBusy(true);
    try {
      const res = await fetch('/api/members/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ memberId, login }),
      });
      const json = (await res.json()) as { ok?: boolean; token?: string; error?: string };
      if (json.ok && json.token) {
        setIssuedToken({ memberId, token: json.token });
        showToast(login ? '已以该成员身份登录当前浏览器' : '已签发成员访问令牌（旧令牌立即失效）');
        refreshServerMembers();
        if (login) window.location.reload();
      } else {
        showToast(json.error || '成员令牌签发失败');
      }
    } catch {
      showToast('无法调用成员令牌接口');
    } finally {
      setTokenBusy(false);
    }
  };

  useEffect(() => {
    fetch('/api/members')
      .then((r) => r.json())
      .then((json: { members?: typeof serverMembers }) => setServerMembers(json.members || []))
      .catch(() => setServerMembers([]));
  }, []);

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">成员与角色变量</h1>
          <p className="page-subtitle">区分「项目角色（平台操作权限）」与「数据角色（RLS 与可见指标）」，缺失变量时自动拒答</p>
        </div>
        <Link href="/settings/roles" className="btn btn-sm">
          <IconUsers size={13} />查看数据角色定义
        </Link>
      </div>

      <div className="callout callout-warning" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <IconAlert size={15} />
        <span>
          当受限角色成员缺失必要变量（如 <code>region</code>）时，系统将触发 <code>MEMBER_ROLE_VARIABLES_MISSING</code> 拦截，绝不放行全量查询。
        </span>
      </div>

      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th>成员</th>
              <th>部门</th>
              <th>项目角色</th>
              <th>数据角色</th>
              <th>绑定角色变量</th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            {state.members.map((mb) => (
              <tr key={mb.id}>
                <td>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span className="user-avatar-circle" style={{ width: 26, height: 26 }}>{mb.name.slice(0, 1)}</span>
                    <strong>{mb.name}</strong>
                  </div>
                </td>
                <td>{mb.dept}</td>
                <td><span className="badge">{mb.projRole}</span></td>
                <td>
                  <Link href="/settings/roles" className="badge badge-primary">
                    <IconUsers size={12} />{mb.dataRole}
                  </Link>
                </td>
                <td>
                  {mb.missing ? (
                    <span className="badge badge-warning"><IconAlert size={12} />待补齐 ({mb.vars})</span>
                  ) : (
                    <span className="mono">{mb.vars}</span>
                  )}
                </td>
                <td>
                  <button
                    type="button"
                    className={`btn btn-sm ${mb.missing ? 'btn-primary' : ''}`}
                    onClick={() => openModal({ type: 'fill_var', data: { memberId: mb.id } })}
                  >
                    {mb.missing ? '立即补齐' : '编辑变量'}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card stack-sm">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <div>
            <div style={{ fontWeight: 600, fontSize: 13 }}>服务端成员角色变量（真实参与 RLS 决策）</div>
            <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
              提问时若指定成员身份，服务端会按其数据角色与角色变量注入行级过滤；变量缺失直接拦截。
            </div>
          </div>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              void fetch('/api/members')
                .then((r) => r.json())
                .then((json: { members?: typeof serverMembers }) => setServerMembers(json.members || []))
                .then(() => showToast('已刷新服务端成员变量'));
            }}
          >
            刷新服务端成员
          </button>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>成员</th>
                <th>数据角色</th>
                <th>角色变量（服务端）</th>
                <th>缺失变量</th>
                <th>成员令牌</th>
              </tr>
            </thead>
            <tbody>
              {serverMembers.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ color: 'var(--fg-muted)' }}>
                    暂无服务端成员数据
                  </td>
                </tr>
              ) : (
                serverMembers.map((m) => (
                  <tr key={m.id}>
                    <td>{m.name}</td>
                    <td>{m.dataRole}</td>
                    <td className="mono">{m.varsLabel || '-'}</td>
                    <td>
                      {m.missing ? (
                        <span className="badge badge-warning">{m.missingVars.join('、')}</span>
                      ) : (
                        <span className="badge badge-success">完整</span>
                      )}
                    </td>
                    <td>
                      <div className="row-wrap" style={{ gap: 6 }}>
                        <span className={`badge ${m.hasToken ? 'badge-success' : ''}`}>
                          {m.hasToken ? '已签发' : '未签发'}
                        </span>
                        <button
                          type="button"
                          className="btn btn-sm"
                          disabled={tokenBusy}
                          onClick={() => void handleIssueToken(m.id, false)}
                        >
                          签发/轮换
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm btn-primary"
                          disabled={tokenBusy}
                          onClick={() => void handleIssueToken(m.id, true)}
                        >
                          以该成员登录
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {issuedToken && (
          <div className="callout callout-warning" style={{ fontSize: 12 }}>
            <div style={{ fontWeight: 600, marginBottom: 4 }}>
              成员令牌（仅显示一次，请复制后交给该成员用于登录；重新签发会让旧令牌失效）
            </div>
            <pre className="mono" style={{ margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
              {issuedToken.token}
            </pre>
            <div style={{ marginTop: 6, color: 'var(--fg-muted)' }}>
              成员：{issuedToken.memberId} · 登录方式：在 /login 页面粘贴该令牌
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
