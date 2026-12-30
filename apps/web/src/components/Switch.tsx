'use client';

import React from 'react';

interface SwitchProps {
  checked: boolean;
  disabled?: boolean;
  title?: string;
  onChange: () => void;
}

export function Switch({ checked, disabled = false, title, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      title={disabled ? title || '当前状态下不可切换' : title}
      className={`switch ${checked ? 'on' : ''}`}
      onClick={onChange}
    >
      <span className="switch-thumb" />
    </button>
  );
}

export function MetricStatusBadge({ status }: { status: 'draft' | 'verified' | 'published' }) {
  if (status === 'published') return <span className="badge badge-success">已发布</span>;
  if (status === 'verified') return <span className="badge badge-primary">已验证</span>;
  return <span className="badge">草稿</span>;
}
