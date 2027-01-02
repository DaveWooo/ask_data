'use client';

import React, { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAskData } from '@/context/AskDataContext';
import { WaterfallChart } from '@/components/Charts';
import type { SqlDialect } from '@/types/askdata';
import {
  IconCanvas,
  IconChartBar,
  IconClone,
  IconCode,
  IconDatabase,
  IconPlus,
  IconSparkles,
  IconWand,
} from '@/components/Icons';

export default function CanvasPage() {
  const router = useRouter();
  const { state, setSelectedDialect, cloneCanvas, openModal, createChat, showToast } = useAskData();
  const [selectedId, setSelectedId] = useState<string>(state.canvasNodes[0]?.id || '');
  const [inspTab, setInspTab] = useState<'data' | 'chart' | 'sql' | 'py' | 'log'>('data');
  const [previewRole, setPreviewRole] = useState<'analyst' | 'management'>('analyst');
  const [runningSandbox, setRunningSandbox] = useState(false);
  const [sandboxLogs, setSandboxLogs] = useState<Record<string, { engine: string; log: string; cols?: string[]; rows?: string[][] }>>({});

  const activeNode = useMemo(
    () => state.canvasNodes.find((n) => n.id === selectedId) || state.canvasNodes[0],
    [state.canvasNodes, selectedId]
  );

  const handleRunSandbox = async () => {
    if (!activeNode || runningSandbox) return;
    setRunningSandbox(true);
    try {
      const rowObjects = activeNode.rows.map((r) => {
        const obj: Record<string, unknown> = {};
        activeNode.cols.forEach((c, i) => {
          const raw = r[i];
          const num = parseFloat(String(raw ?? '').replace(/[,%¥x]/g, ''));
          obj[c] = Number.isFinite(num) && /^[-+]?[\d,.]+[%x¥]?$/.test(String(raw ?? '').trim()) ? num : raw;
        });
        return obj;
      });
      const res = await fetch('/api/sandbox/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: activeNode.py || 'summary = f"已处理 {len(rows)} 行数据"',
          rows: rowObjects,
          columns: activeNode.cols,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        engine?: string;
        stdout?: string;
        summary?: string;
        error?: string;
        latencyMs?: number;
        columns?: string[];
        rows?: Array<Record<string, unknown>>;
      };
      const logText = data.ok
        ? `[${data.engine || 'sandbox'}] ${data.latencyMs ?? 0}ms\n${data.summary ? `${data.summary}\n` : ''}${data.stdout || ''}`.trim()
        : `[${data.engine || 'sandbox'}] 执行失败：${data.error || '未知错误'}`;
      const nextCols = Array.isArray(data.columns) && data.columns.length > 0 ? data.columns : undefined;
      const nextRows =
        data.ok && Array.isArray(data.rows) && nextCols
          ? data.rows.map((row) => nextCols.map((c) => (row[c] == null ? '' : String(row[c]))))
          : undefined;
      setSandboxLogs((prev) => ({
        ...prev,
        [activeNode.id]: { engine: data.engine || 'sandbox', log: logText, cols: nextCols, rows: nextRows },
      }));
      setInspTab('log');
      showToast(data.ok ? `沙箱执行完成（${data.engine} · ${data.latencyMs ?? 0}ms）` : data.error || '沙箱执行失败');
    } catch {
      showToast('沙箱接口暂不可用');
    } finally {
      setRunningSandbox(false);
    }
  };

  const cols = [0, 1, 2].map((c) => state.canvasNodes.filter((n) => n.col === c));

  const kindMeta = (kind: 'data' | 'python' | 'chart') => {
    if (kind === 'data') return { label: '数据节点', cls: 'badge-primary', icon: <IconDatabase size={12} /> };
    if (kind === 'python') return { label: 'Python 沙箱', cls: 'badge-warning', icon: <IconCode size={12} /> };
    return { label: '图表输出', cls: 'badge-success', icon: <IconChartBar size={12} /> };
  };

  return (
    <div className="stack-lg">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <div>
          <h1 className="page-title">{state.canvasName}</h1>
          <p className="page-subtitle">分析师专属多步 DAG 排查画卷 · 串联只读 SQL、本地 Python 归因与瀑布图输出</p>
        </div>
        <div className="row-wrap">
          <div className="segmented">
            <button type="button" className={`seg-btn ${previewRole === 'analyst' ? 'active' : ''}`} onClick={() => setPreviewRole('analyst')}>分析师视角</button>
            <button type="button" className={`seg-btn ${previewRole === 'management' ? 'active' : ''}`} onClick={() => setPreviewRole('management')}>管理层预览</button>
          </div>
          <button type="button" className="btn btn-sm" onClick={cloneCanvas}>
            <IconClone size={13} />克隆画卷
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => openModal({ type: 'add_canvas_node' })}>
            <IconPlus size={13} />添加节点
          </button>
        </div>
      </div>

      {/* 3-Column DAG Board */}
      <div className="dag-board">
        <div className="dag-grid">
          {cols.map((nodes, colIdx) => (
            <div key={colIdx} className="dag-col">
              <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--fg-muted)', paddingLeft: 4 }}>
                {colIdx === 0 ? 'Stage 1 · 宽表取数' : colIdx === 1 ? 'Stage 2 · 归因与下钻' : 'Stage 3 · 可视化报告'}
              </div>
              {nodes.map((node) => {
                const km = kindMeta(node.kind);
                return (
                  <button
                    key={node.id}
                    type="button"
                    className={`dag-node ${activeNode?.id === node.id ? 'selected' : ''}`}
                    onClick={() => setSelectedId(node.id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                      <span className={`badge ${km.cls}`}>{km.icon}{km.label}</span>
                      <IconCanvas size={13} />
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 13 }}>{node.title}</div>
                    <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{node.meta}</div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {/* 5-Tab Node Inspector */}
      {activeNode && (
        <div className="card stack-md">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <div style={{ fontWeight: 600, fontSize: 15 }}>节点检查器：{activeNode.title}</div>
              <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>{activeNode.meta}</div>
            </div>
            <div className="row-wrap">
              {previewRole === 'analyst' && (
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={runningSandbox}
                  onClick={() => void handleRunSandbox()}
                >
                  <IconCode size={13} />{runningSandbox ? '沙箱执行中...' : '运行 Python 沙箱'}
                </button>
              )}
              <button
                type="button"
                className="btn btn-sm"
                onClick={async () => {
                  const cid = await createChat(`基于节点「${activeNode.title}」继续下钻原因`, '归因分析');
                  router.push(`/chat/${cid}`);
                }}
              >
                <IconSparkles size={13} />基于节点追问
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  void fetch('/api/golden/save', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      question: activeNode.title,
                      sql: activeNode.sql[state.selectedDialect],
                      dialect: state.selectedDialect,
                      tags: ['canvas', activeNode.kind],
                      // 同时写入服务端训练集（问题 + 正确 SQL），供 NL2SQL 作为 few-shot 参考
                      dataset: activeNode.sql[state.selectedDialect].match(/from\s+([\w.]+)/i)?.[1] || 'canvas',
                    }),
                  })
                    .then((r) => r.json())
                    .then((res: { ok?: boolean; entry?: { id: string }; error?: string }) => {
                      if (res.ok && res.entry) {
                        showToast(`已通过只读校验并收录至训练集（${res.entry.id}）`);
                      } else {
                        showToast(res.error || '当前节点 SQL 未通过校验（需只读、禁用 SELECT * 且表名带 schema）');
                      }
                    })
                    .catch(() => showToast('Golden SQL 校验接口暂不可用'));
                }}
              >
                <IconWand size={13} />收录 Golden SQL
              </button>
            </div>
          </div>

          <div className="tab-bar">
            <button type="button" className={`tab-btn ${inspTab === 'data' ? 'active' : ''}`} onClick={() => setInspTab('data')}>数据预览</button>
            <button type="button" className={`tab-btn ${inspTab === 'chart' ? 'active' : ''}`} onClick={() => setInspTab('chart')}>图表</button>
            {previewRole === 'analyst' && (
              <>
                <button type="button" className={`tab-btn ${inspTab === 'sql' ? 'active' : ''}`} onClick={() => setInspTab('sql')}>SQL 三方言</button>
                <button type="button" className={`tab-btn ${inspTab === 'py' ? 'active' : ''}`} onClick={() => setInspTab('py')}>Python 代码</button>
              </>
            )}
            <button type="button" className={`tab-btn ${inspTab === 'log' ? 'active' : ''}`} onClick={() => setInspTab('log')}>执行日志</button>
          </div>

          {inspTab === 'data' && (() => {
            const sb = sandboxLogs[activeNode.id];
            const colsToShow = sb?.cols && sb.rows ? sb.cols : activeNode.cols;
            const rowsToShow = sb?.cols && sb.rows ? sb.rows : activeNode.rows;
            return (
              <div className="stack-sm">
                {sb && (
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)' }}>
                    当前展示来自 <span className="badge badge-primary">{sb.engine}</span> 沙箱运行结果（共 {rowsToShow.length} 行）
                  </div>
                )}
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>{colsToShow.map((c) => <th key={c} className="mono">{c}</th>)}</tr>
                    </thead>
                    <tbody>
                      {rowsToShow.map((r, i) => (
                        <tr key={i}>{r.map((cell, ci) => <td key={ci} className="tabular-nums">{cell}</td>)}</tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}

          {inspTab === 'chart' && <WaterfallChart />}

          {inspTab === 'sql' && previewRole === 'analyst' && (
            <div className="stack-sm">
              <div className="segmented" style={{ width: 'fit-content' }}>
                {(['tsql', 'mysql', 'databricks'] as SqlDialect[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    className={`seg-btn ${state.selectedDialect === d ? 'active' : ''}`}
                    onClick={() => setSelectedDialect(d)}
                  >
                    {d === 'tsql' ? 'T-SQL' : d === 'mysql' ? 'MySQL' : 'Databricks'}
                  </button>
                ))}
              </div>
              <pre className="code-block mono">{activeNode.sql[state.selectedDialect]}</pre>
            </div>
          )}

          {inspTab === 'py' && previewRole === 'analyst' && (
            <pre className="code-block mono">{activeNode.py}</pre>
          )}

          {inspTab === 'log' && (
            <pre className="code-block mono">{sandboxLogs[activeNode.id]?.log || activeNode.log}</pre>
          )}
        </div>
      )}
    </div>
  );
}
