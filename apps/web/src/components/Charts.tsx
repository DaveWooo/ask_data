'use client';

import React, { useState } from 'react';

interface TipState {
  x: number;
  y: number;
  label: string;
  value: string;
}

function Tooltip({ tip }: { tip: TipState | null }) {
  if (!tip) return null;
  return (
    <div
      className="chart-tooltip"
      style={{
        left: Math.min(typeof window !== 'undefined' ? window.innerWidth - 210 : 800, tip.x + 12),
        top: Math.max(8, tip.y - 44),
      }}
    >
      <strong>{tip.label}</strong> · {tip.value}
    </div>
  );
}

export function WinRateChart() {
  const [tip, setTip] = useState<TipState | null>(null);
  const months = ['6月', '7月', '8月', '9月', '10月', '11月'];
  const rates = [31.2, 33.8, 32.1, 34.0, 32.6, 28.4];
  const deals = [118, 129, 121, 148, 151, 142];
  const w = 560;
  const h = 218;
  const padL = 44;
  const padR = 20;
  const padT = 26;
  const padB = 32;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const step = pw / months.length;

  const pts = months
    .map((_, i) => {
      const cx = padL + i * step + step / 2;
      const ry = padT + ph - ((rates[i] - 20) / 20) * ph;
      return `${cx},${ry}`;
    })
    .join(' ');

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <Tooltip tip={tip} />
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', minWidth: 380, height: 'auto' }} role="img" aria-label="近6个月商机赢单率趋势">
        <line x1={padL} y1={padT} x2={w - padR} y2={padT} stroke="var(--border-subtle)" strokeDasharray="3 3" />
        <line x1={padL} y1={padT + ph / 2} x2={w - padR} y2={padT + ph / 2} stroke="var(--border-subtle)" strokeDasharray="3 3" />
        <line x1={padL} y1={padT + ph} x2={w - padR} y2={padT + ph} stroke="var(--border)" />
        <text x={padL - 8} y={padT + 4} textAnchor="end" fontSize={12} fill="var(--fg-muted)">40%</text>
        <text x={padL - 8} y={padT + ph / 2 + 4} textAnchor="end" fontSize={12} fill="var(--fg-muted)">30%</text>
        <text x={padL - 8} y={padT + ph + 4} textAnchor="end" fontSize={12} fill="var(--fg-muted)">20%</text>
        {months.map((m, i) => {
          const cx = padL + i * step + step / 2;
          const bh = (deals[i] / 180) * ph;
          return (
            <rect
              key={`bar-${m}`}
              x={cx - 16}
              y={padT + ph - bh}
              width={32}
              height={bh}
              rx={4}
              fill="var(--chart-2)"
              fillOpacity={0.28}
              style={{ cursor: 'pointer' }}
              onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: m, value: `赢单率 ${rates[i]}% · 关单 ${deals[i]}` })}
              onMouseLeave={() => setTip(null)}
            />
          );
        })}
        <polyline fill="none" stroke="var(--chart-1)" strokeWidth={2.5} strokeLinejoin="round" points={pts} />
        {months.map((m, i) => {
          const cx = padL + i * step + step / 2;
          const ry = padT + ph - ((rates[i] - 20) / 20) * ph;
          return (
            <g key={`pt-${m}`}>
              <circle
                cx={cx}
                cy={ry}
                r={4.5}
                fill="var(--card)"
                stroke="var(--chart-1)"
                strokeWidth={2.5}
                style={{ cursor: 'pointer' }}
                onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: m, value: `赢单率 ${rates[i]}% · 关单 ${deals[i]}` })}
                onMouseLeave={() => setTip(null)}
              />
              <text x={cx} y={ry - 10} textAnchor="middle" fontSize={12} fill="var(--fg)" className="tabular-nums" fontWeight={500}>
                {rates[i]}%
              </text>
              <text x={cx} y={h - 9} textAnchor="middle" fontSize={12} fill="var(--fg-muted)">
                {m}
              </text>
            </g>
          );
        })}
      </svg>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 16, fontSize: 12, color: 'var(--fg-muted)', marginTop: 4 }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--chart-1)' }} />赢单率 (%)
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span style={{ width: 10, height: 10, borderRadius: 2, background: 'var(--chart-2)', opacity: 0.45 }} />已关单总量
        </span>
      </div>
    </div>
  );
}

export function ChannelRoiChart() {
  const data = [
    { name: '行业峰会', roi: 4.2, cpl: '¥420', color: 'var(--chart-3)' },
    { name: '老客转介绍', roi: 3.8, cpl: '¥180', color: 'var(--chart-3)' },
    { name: '官网自然流量', roi: 2.9, cpl: '¥260', color: 'var(--chart-1)' },
    { name: '搜索引擎 SEM', roi: 1.7, cpl: '¥640', color: 'var(--chart-2)' },
    { name: '信息流投放', roi: 0.6, cpl: '¥980', color: 'var(--warning)' },
  ];
  return (
    <div className="stack-sm" style={{ padding: '4px 0', gap: 12 }}>
      {data.map((d) => (
        <div key={d.name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
            <span style={{ fontWeight: 500 }}>{d.name}</span>
            <span className="tabular-nums" style={{ color: 'var(--fg-muted)' }}>
              CPL {d.cpl} · <strong style={{ color: 'var(--fg)' }}>{d.roi.toFixed(1)}x</strong>
            </span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${(d.roi / 4.8) * 100}%`, background: d.color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function WaterfallChart() {
  const [tip, setTip] = useState<TipState | null>(null);
  const items = [
    { label: '10月基准', val: 32.6, base: 0, type: 'base' },
    { label: '信息流', val: -2.1, base: 30.5, type: 'down' },
    { label: '直销二部', val: -1.3, base: 29.2, type: 'down' },
    { label: '谈判停滞', val: -0.9, base: 28.3, type: 'down' },
    { label: '老客增购', val: 0.5, base: 28.3, type: 'up' },
    { label: '其他波动', val: -0.4, base: 27.9, type: 'down' },
    { label: '11月实际', val: 28.4, base: 0, type: 'end' },
  ];
  const w = 520;
  const h = 216;
  const padL = 42;
  const padR = 12;
  const padT = 26;
  const padB = 34;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const step = pw / items.length;
  const yp = (v: number) => padT + ph - ((v - 24) / 11) * ph;

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <Tooltip tip={tip} />
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', minWidth: 380, height: 'auto' }} role="img" aria-label="贡献度瀑布图">
        <line x1={padL} y1={padT} x2={w - padR} y2={padT} stroke="var(--border-subtle)" strokeDasharray="3 3" />
        <line x1={padL} y1={padT + ph} x2={w - padR} y2={padT + ph} stroke="var(--border)" />
        <text x={padL - 6} y={padT + 4} textAnchor="end" fontSize={12} fill="var(--fg-muted)">35%</text>
        <text x={padL - 6} y={padT + ph + 4} textAnchor="end" fontSize={12} fill="var(--fg-muted)">24%</text>
        {items.map((it, i) => {
          const x = padL + i * step + 7;
          const bw = step - 14;
          const isTotal = it.type === 'base' || it.type === 'end';
          const yT = isTotal ? yp(it.val) : yp(it.base + Math.abs(it.val));
          const yB = isTotal ? yp(24) : yp(it.base);
          const color =
            it.type === 'base'
              ? 'var(--chart-1)'
              : it.type === 'end'
              ? 'var(--chart-2)'
              : it.type === 'up'
              ? 'var(--success)'
              : 'var(--danger)';
          const txt = isTotal ? `${it.val.toFixed(1)}%` : `${it.val > 0 ? '+' : ''}${it.val.toFixed(1)}`;
          return (
            <g key={it.label}>
              <rect
                x={x}
                y={yT}
                width={bw}
                height={Math.max(4, yB - yT)}
                rx={3}
                fill={color}
                fillOpacity={0.88}
                style={{ cursor: 'pointer' }}
                onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: it.label, value: isTotal ? txt : `${txt} pt` })}
                onMouseLeave={() => setTip(null)}
              />
              <text x={x + bw / 2} y={yT - 7} textAnchor="middle" fontSize={12} fill="var(--fg)" className="tabular-nums" fontWeight={500}>
                {txt}
              </text>
              <text x={x + bw / 2} y={h - 10} textAnchor="middle" fontSize={12} fill="var(--fg-muted)">
                {it.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export function FunnelChart() {
  const stages = [
    { name: '初步接触 (Discovery)', rate: 100, cnt: 492, delta: '基准', warn: false },
    { name: '需求确认 (Qualified)', rate: 64.2, cnt: 316, delta: '+1.4 pt', warn: false },
    { name: '方案报价 (Proposal)', rate: 41.8, cnt: 206, delta: '-2.1 pt', warn: false },
    { name: '商务谈判 (Negotiation)', rate: 28.9, cnt: 142, delta: '-4.8 pt 瓶颈', warn: true },
    { name: '已赢单 (Closed Won)', rate: 8.1, cnt: 40, delta: '-4.2 pt', warn: false },
  ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 11, padding: '4px 0' }}>
      {stages.map((s) => (
        <div key={s.name} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, gap: 8 }}>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</span>
            <span className="tabular-nums" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
              <span style={{ color: 'var(--fg-muted)' }}>{s.cnt}单</span>
              <span style={{ fontWeight: 600, width: 42, textAlign: 'right' }}>{s.rate}%</span>
              <span className={`badge ${s.warn ? 'badge-danger' : ''}`} style={{ padding: '1px 6px' }}>{s.delta}</span>
            </span>
          </div>
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${s.rate}%`, background: s.warn ? 'var(--warning)' : 'var(--chart-1)' }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ForecastChart() {
  const [tip, setTip] = useState<TipState | null>(null);
  const w = 520;
  const h = 194;
  const padL = 50;
  const padR = 16;
  const padT = 20;
  const padB = 30;
  const pw = w - padL - padR;
  const ph = h - padT - padB;
  const labels = ['W45', 'W46', 'W47', 'W48', 'W49*', 'W50*', 'W51*', 'W52*'];
  const actual = [290, 312, 305, 326];
  const pred = [326, 338, 355, 368, 392];
  const upper = [326, 358, 382, 405, 438];
  const lower = [326, 318, 328, 330, 346];
  const x = (i: number) => padL + (pw / (labels.length - 1)) * i;
  const y = (v: number) => padT + ph - ((v - 250) / 210) * ph;
  const bTop = upper.map((v, i) => `${x(i + 3)},${y(v)}`);
  const bBot = lower.slice().reverse().map((v, i) => `${x(labels.length - 1 - i)},${y(v)}`);

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <Tooltip tip={tip} />
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', minWidth: 380, height: 'auto' }} role="img" aria-label="未来4周收入预测">
        <line x1={padL} y1={padT} x2={w - padR} y2={padT} stroke="var(--border-subtle)" strokeDasharray="3 3" />
        <line x1={padL} y1={padT + ph} x2={w - padR} y2={padT + ph} stroke="var(--border)" />
        <path d={`M ${bTop.join(' L ')} L ${bBot.join(' L ')} Z`} fill="var(--chart-2)" fillOpacity={0.16} />
        <polyline fill="none" stroke="var(--chart-1)" strokeWidth={2.5} points={actual.map((v, i) => `${x(i)},${y(v)}`).join(' ')} />
        <polyline fill="none" stroke="var(--chart-2)" strokeWidth={2.5} strokeDasharray="5 4" points={pred.map((v, i) => `${x(i + 3)},${y(v)}`).join(' ')} />
        {actual.map((v, i) => (
          <circle
            key={`act-${i}`}
            cx={x(i)}
            cy={y(v)}
            r={3.5}
            fill="var(--chart-1)"
            style={{ cursor: 'pointer' }}
            onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: labels[i], value: `实际 ${v} 万` })}
            onMouseLeave={() => setTip(null)}
          />
        ))}
        {pred.slice(1).map((v, i) => (
          <circle
            key={`prd-${i}`}
            cx={x(i + 4)}
            cy={y(v)}
            r={3.5}
            fill="var(--chart-2)"
            style={{ cursor: 'pointer' }}
            onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: labels[i + 4], value: `预测 ${v} 万 (${lower[i + 1]}~${upper[i + 1]})` })}
            onMouseLeave={() => setTip(null)}
          />
        ))}
        {labels.map((l, i) => (
          <text key={l} x={x(i)} y={h - 8} textAnchor="middle" fontSize={12} fill="var(--fg-muted)">{l}</text>
        ))}
        <text x={padL - 6} y={padT + 4} textAnchor="end" fontSize={12} fill="var(--fg-muted)">460万</text>
        <text x={padL - 6} y={padT + ph + 4} textAnchor="end" fontSize={12} fill="var(--fg-muted)">250万</text>
      </svg>
    </div>
  );
}

const SERIES_COLORS = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)', 'var(--warning)', 'var(--success)', 'var(--danger)'];

export function DynamicDataChart({
  spec,
  rows,
}: {
  spec: {
    kind: 'line' | 'bar' | 'pie' | 'scatter' | 'waterfall';
    title: string;
    xKey: string;
    yKeys: Array<{ key: string; label: string }>;
  };
  rows: Array<Record<string, unknown>>;
}) {
  const [tip, setTip] = useState<TipState | null>(null);
  if (!rows || rows.length === 0 || spec.yKeys.length === 0) {
    return <div className="callout">当前结果暂无可绘图的数值列</div>;
  }

  const primaryY = spec.yKeys[0];
  const values = rows.map((r) => Number(r[primaryY.key]) || 0);
  const maxVal = Math.max(...values, 1);
  const minVal = Math.min(...values, 0);
  const span = Math.max(maxVal - minVal, 1);
  const w = 560;
  const h = 216;
  const padL = 52;
  const padR = 20;
  const padT = 26;
  const padB = 38;
  const pw = w - padL - padR;
  const ph = h - padT - padB;

  if (spec.kind === 'pie') {
    const posVals = values.map((v) => Math.max(0, v));
    const total = posVals.reduce((a, b) => a + b, 0) || 1;
    const cx = 130;
    const cy = 108;
    const radius = 78;
    const pieSlices = rows.map((r, i) => {
      const prevSum = posVals.slice(0, i).reduce((a, b) => a + b, 0);
      const sAngle = -Math.PI / 2 + (prevSum / total) * Math.PI * 2;
      const slice = (posVals[i] / total) * Math.PI * 2;
      const eAngle = sAngle + slice;
      const x1 = cx + radius * Math.cos(sAngle);
      const y1 = cy + radius * Math.sin(sAngle);
      const x2 = cx + radius * Math.cos(eAngle);
      const y2 = cy + radius * Math.sin(eAngle);
      const large = slice > Math.PI ? 1 : 0;
      return {
        d: `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`,
        label: String(r[spec.xKey] ?? ''),
        pct: ((posVals[i] / total) * 100).toFixed(1),
        val: posVals[i],
      };
    });
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 20 }}>
        <Tooltip tip={tip} />
        <svg viewBox="0 0 260 216" style={{ width: 220, height: 185 }} role="img" aria-label={spec.title}>
          {pieSlices.map((s, i) => (
            <path
              key={i}
              d={s.d}
              fill={SERIES_COLORS[i % SERIES_COLORS.length]}
              stroke="var(--card)"
              strokeWidth={1.5}
              style={{ cursor: 'pointer' }}
              onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: s.label, value: `${s.val} (${s.pct}%)` })}
              onMouseLeave={() => setTip(null)}
            />
          ))}
        </svg>
        <div className="stack-sm" style={{ flex: 1, minWidth: 160 }}>
          {rows.map((r, i) => (
            <div key={i} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, gap: 8 }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ width: 10, height: 10, borderRadius: 2, background: SERIES_COLORS[i % SERIES_COLORS.length] }} />
                {String(r[spec.xKey] ?? '')}
              </span>
              <span className="tabular-nums" style={{ color: 'var(--fg-muted)' }}>
                {posVals[i]} ({((posVals[i] / total) * 100).toFixed(1)}%)
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (spec.kind === 'scatter' && spec.yKeys.length >= 2) {
    const y2 = spec.yKeys[1];
    const xs = rows.map((r) => Number(r[primaryY.key]) || 0);
    const ys = rows.map((r) => Number(r[y2.key]) || 0);
    const xMax = Math.max(...xs, 1);
    const yMax = Math.max(...ys, 1);
    return (
      <div style={{ width: '100%', overflowX: 'auto' }}>
        <Tooltip tip={tip} />
        <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', minWidth: 380, height: 'auto' }} role="img" aria-label={spec.title}>
          <line x1={padL} y1={padT + ph} x2={w - padR} y2={padT + ph} stroke="var(--border)" />
          <line x1={padL} y1={padT} x2={padL} y2={padT + ph} stroke="var(--border)" />
          {rows.map((r, i) => {
            const cx = padL + (xs[i] / xMax) * pw;
            const cy = padT + ph - (ys[i] / yMax) * ph;
            return (
              <circle
                key={i}
                cx={cx}
                cy={cy}
                r={5.5}
                fill={SERIES_COLORS[i % SERIES_COLORS.length]}
                fillOpacity={0.85}
                style={{ cursor: 'pointer' }}
                onMouseMove={(e) =>
                  setTip({ x: e.clientX, y: e.clientY, label: String(r[spec.xKey] ?? ''), value: `${primaryY.label}=${xs[i]}, ${y2.label}=${ys[i]}` })
                }
                onMouseLeave={() => setTip(null)}
              />
            );
          })}
          <text x={w / 2} y={h - 10} textAnchor="middle" fontSize={12} fill="var(--fg-muted)">{primaryY.label}</text>
        </svg>
      </div>
    );
  }

  const step = pw / Math.max(rows.length, 1);
  const yPos = (v: number) => padT + ph - ((v - minVal) / span) * ph;
  const pts = rows.map((_, i) => `${padL + i * step + step / 2},${yPos(values[i])}`).join(' ');

  return (
    <div style={{ width: '100%', overflowX: 'auto' }}>
      <Tooltip tip={tip} />
      <svg viewBox={`0 0 ${w} ${h}`} style={{ width: '100%', minWidth: 380, height: 'auto' }} role="img" aria-label={spec.title}>
        <line x1={padL} y1={padT} x2={w - padR} y2={padT} stroke="var(--border-subtle)" strokeDasharray="3 3" />
        <line x1={padL} y1={padT + ph / 2} x2={w - padR} y2={padT + ph / 2} stroke="var(--border-subtle)" strokeDasharray="3 3" />
        <line x1={padL} y1={padT + ph} x2={w - padR} y2={padT + ph} stroke="var(--border)" />
        <text x={padL - 8} y={padT + 4} textAnchor="end" fontSize={11} fill="var(--fg-muted)">{maxVal.toLocaleString()}</text>
        <text x={padL - 8} y={padT + ph + 4} textAnchor="end" fontSize={11} fill="var(--fg-muted)">{minVal.toLocaleString()}</text>
        {spec.kind === 'line' ? (
          <polyline fill="none" stroke="var(--chart-1)" strokeWidth={2.5} strokeLinejoin="round" points={pts} />
        ) : null}
        {rows.map((r, i) => {
          const cx = padL + i * step + step / 2;
          const cy = yPos(values[i]);
          const lbl = String(r[spec.xKey] ?? '').slice(0, 10);
          if (spec.kind === 'line') {
            return (
              <g key={i}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={4.5}
                  fill="var(--card)"
                  stroke="var(--chart-1)"
                  strokeWidth={2.5}
                  style={{ cursor: 'pointer' }}
                  onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: String(r[spec.xKey] ?? ''), value: `${primaryY.label}: ${values[i]}` })}
                  onMouseLeave={() => setTip(null)}
                />
                <text x={cx} y={h - 12} textAnchor="middle" fontSize={11} fill="var(--fg-muted)">{lbl}</text>
              </g>
            );
          }
          const bw = Math.min(44, Math.max(12, step - 12));
          const bh = Math.max(4, padT + ph - cy);
          return (
            <g key={i}>
              <rect
                x={cx - bw / 2}
                y={cy}
                width={bw}
                height={bh}
                rx={4}
                fill={spec.kind === 'waterfall' ? SERIES_COLORS[i % SERIES_COLORS.length] : 'var(--chart-1)'}
                fillOpacity={0.86}
                style={{ cursor: 'pointer' }}
                onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, label: String(r[spec.xKey] ?? ''), value: `${primaryY.label}: ${values[i]}` })}
                onMouseLeave={() => setTip(null)}
              />
              <text x={cx} y={cy - 6} textAnchor="middle" fontSize={11} fill="var(--fg)" className="tabular-nums">
                {values[i] >= 10000 ? `${(values[i] / 10000).toFixed(1)}w` : values[i]}
              </text>
              <text x={cx} y={h - 12} textAnchor="middle" fontSize={11} fill="var(--fg-muted)">{lbl}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
