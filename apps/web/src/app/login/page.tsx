'use client';

import React, { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function LoginForm() {
  const router = useRouter();
  const search = useSearchParams();
  const next = search.get('next') || '/';
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // 未启用访问口令或会话已有效时，直接回到目标页面
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((json: { required?: boolean; authenticated?: boolean }) => {
        if (cancelled) return;
        if (!json.required || json.authenticated) {
          router.replace(next.startsWith('/') ? next : '/');
        }
      })
      .catch(() => {
        // ignore: 保留登录表单
      });
    return () => {
      cancelled = true;
    };
  }, [next, router]);

  const submit = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (json.ok) {
        router.replace(next.startsWith('/') ? next : '/');
        return;
      }
      setMessage(json.error || '登录失败');
    } catch {
      setMessage('无法连接登录接口');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 420, margin: '12vh auto', padding: 24 }}>
      <div className="card stack-md" style={{ padding: 24 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 600 }}>AskData CRM 工作台</div>
          <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 4 }}>
            该部署已开启访问口令保护，请输入口令后继续。
          </div>
        </div>
        <div className="stack-sm">
          <label style={{ fontSize: 12, fontWeight: 500 }}>访问口令</label>
          <input
            className="input"
            type="password"
            value={password}
            autoFocus
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void submit();
            }}
            placeholder="请输入部署时设置的 ASKDATA_ACCESS_PASSWORD"
          />
        </div>
        {message && (
          <div className="callout callout-warning" style={{ fontSize: 12 }}>
            {message}
          </div>
        )}
        <button type="button" className="btn btn-primary" disabled={busy || !password} onClick={() => void submit()}>
          {busy ? '正在登录...' : '登录'}
        </button>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div style={{ padding: 24, fontSize: 13 }}>正在加载登录页...</div>}>
      <LoginForm />
    </Suspense>
  );
}
