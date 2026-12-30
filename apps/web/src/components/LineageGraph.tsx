'use client';

import React from 'react';
import type { LineageEdge, LineageNode } from '@/lib/connectorCatalog';

const LAYER_META: Record<LineageNode['layer'], { label: string; bg: string; border: string }> = {
  raw: { label: 'ODS 原始表', bg: 'var(--surface)', border: 'var(--border)' },
  dwd: { label: 'DWD 清洗明细', bg: 'var(--surface)', border: 'var(--border)' },
  dws: { label: 'DWS 主题宽表', bg: 'rgba(13, 148, 136, 0.08)', border: 'rgba(13, 148, 136, 0.35)' },
  metric: { label: '语义指标层', bg: 'rgba(37, 99, 235, 0.08)', border: 'rgba(37, 99, 235, 0.35)' },
};

const REL_LABELS: Record<LineageEdge['relation'], string> = {
  fk: '外键关联',
  etl: 'ETL 抽取',
  view: '视图依赖',
  metric: '口径计算',
};

export function LineageGraph({
  nodes,
  edges,
}: {
  nodes: LineageNode[];
  edges: LineageEdge[];
}) {
  const layers: Array<LineageNode['layer']> = ['raw', 'dwd', 'dws', 'metric'];
  const nonEmptyLayers = layers.filter((l) => nodes.some((n) => n.layer === l));
  const nodeLabel = (id: string) => nodes.find((n) => n.id === id)?.label || id.split('.').pop() || id;

  if (nodes.length === 0) {
    return (
      <div className="callout">
        暂无血缘节点，请先点击「同步表结构与血缘」。
      </div>
    );
  }

  return (
    <div className="stack-md">
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.max(nonEmptyLayers.length, 1)}, minmax(0, 1fr))`,
          gap: 12,
        }}
      >
        {nonEmptyLayers.map((layer) => {
          const meta = LAYER_META[layer];
          const items = nodes.filter((n) => n.layer === layer);
          return (
            <div key={layer} className="stack-sm">
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--fg-muted)', textTransform: 'uppercase' }}>
                {meta.label} ({items.length})
              </div>
              {items.map((n) => (
                <div
                  key={n.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 10,
                    background: meta.bg,
                    border: `1px solid ${meta.border}`,
                  }}
                >
                  <div className="mono" style={{ fontSize: 12, fontWeight: 600, wordBreak: 'break-all' }}>
                    {n.label}
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--fg-muted)', marginTop: 4, display: 'flex', justifyContent: 'space-between' }}>
                    <span>{n.engine || 'Semantic'}</span>
                    {typeof n.rowCount === 'number' && (
                      <span className="tabular-nums">{n.rowCount.toLocaleString()} 行</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          );
        })}
      </div>

      {edges.length > 0 && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>上游表 / 来源</th>
                <th>依赖类型</th>
                <th>下游表 / 指标</th>
                <th>关联键 / 计算口径</th>
              </tr>
            </thead>
            <tbody>
              {edges.map((e, i) => (
                <tr key={`${e.from}-${e.to}-${i}`}>
                  <td className="mono" style={{ fontSize: 12 }}>{nodeLabel(e.from)}</td>
                  <td><span className="badge">{REL_LABELS[e.relation] || e.relation}</span></td>
                  <td className="mono" style={{ fontSize: 12, fontWeight: 600 }}>{nodeLabel(e.to)}</td>
                  <td className="mono" style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{e.via || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
