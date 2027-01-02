'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { AGENT_TEMPLATES } from '@/data/seed';
import { useAskData } from '@/context/AskDataContext';
import type { ModalPayload, SkillScope } from '@/types/askdata';
import { PersonaAvatar } from '@/components/PersonaAvatar';
import { Switch } from '@/components/Switch';
import {
  IconArrowUpRight,
  IconCheck,
  IconClose,
  IconDatabase,
  IconDoc,
} from '@/components/Icons';

export function Modals() {
  const { modal } = useAskData();
  if (!modal) return null;
  const modalKey = `${modal.type}:${JSON.stringify(modal.data || {})}`;
  return <ModalDialog key={modalKey} modal={modal} />;
}

function ModalDialog({ modal }: { modal: ModalPayload }) {
  const router = useRouter();
  const {
    state,
    closeModal,
    showToast,
    createAgent,
    createPolicy,
    updatePolicy,
    updateAgentSources,
    bindSkillToAgent,
    createRole,
    createMetric,
    createSkill,
    createAutomation,
    createModelGroup,
    updateModelOption,
    toggleShareLink,
    fillMemberVar,
    addCanvasNode,
    importCsvAnalysis,
    importExcelDataset,
  } = useAskData();

  const [nameInput, setNameInput] = useState(() => (modal.type === 'create_policy' ? '华南管理层-只读' : ''));
  const [codeInput, setCodeInput] = useState('');
  const [extraInput, setExtraInput] = useState(() =>
    modal.type === 'fill_var' ? 'CN_SOUTH' : modal.type === 'create_model_group' ? 'https://api.deepseek.com/v1' : ''
  );
  const [effect, setEffect] = useState<'allow' | 'deny'>('allow');
  const [protocol, setProtocol] = useState<'OpenAI' | 'Anthropic'>('OpenAI');
  const [selectedDs, setSelectedDs] = useState<string[]>(() => {
    if (modal.type === 'pick_datasource' && modal.data?.policyId) {
      const p = state.policies.find((x) => x.id === modal.data?.policyId);
      return p ? [...p.sources] : [];
    }
    if (modal.type === 'pick_agent_datasource' && modal.data?.agentId) {
      const a = state.agents.find((x) => x.id === modal.data?.agentId);
      return a ? state.dataSources.filter((d) => a.sources.includes(d.id) || a.sources.includes(d.name)).map((d) => d.id) : [];
    }
    return [];
  });
  const [nodeKind, setNodeKind] = useState<'data' | 'python' | 'chart'>('python');
  const [autoKind, setAutoKind] = useState<'schedule' | 'monitor'>(
    () => (modal.data?.kind as 'schedule' | 'monitor') || 'schedule'
  );
  const [domainInput, setDomainInput] = useState('opp_funnel');
  const [skillScope, setSkillScope] = useState<SkillScope>('both');
  const [uploadFileObj, setUploadFileObj] = useState<File | null>(null);
  const [importingFile, setImportingFile] = useState(false);
  const [embedOpen, setEmbedOpen] = useState(false);

  const isWide = modal.type === 'create_agent';

  const header = (title: string, sub?: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>{title}</h2>
        {sub ? <p style={{ margin: '3px 0 0', fontSize: 12, color: 'var(--fg-muted)' }}>{sub}</p> : null}
      </div>
      <button type="button" className="btn btn-ghost btn-icon" onClick={closeModal} aria-label="关闭弹窗">
        <IconClose />
      </button>
    </div>
  );

  return (
    <div className="modal-backdrop" onClick={(e) => e.target === e.currentTarget && closeModal()}>
      <div className={`modal-card ${isWide ? 'wide' : ''}`} role="dialog" aria-modal="true">
        {modal.type === 'create_agent' && (
          <>
            {header('创建数据智能体', '选择 9 个预置 CRM 模板快速创建，或从空白开始')}
            <button
              type="button"
              className="card card-interactive"
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', textAlign: 'left' }}
              onClick={() => {
                const id = createAgent('blank', '新建 CRM 智能体', '自定义名称、宽表绑定和指标开放范围');
                closeModal();
                router.push(`/agents/${id}`);
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <span className="empty-icon-box" style={{ width: 40, height: 40, borderRadius: 10 }}>
                  <IconDoc />
                </span>
                <span>
                  <span style={{ display: 'block', fontWeight: 600, fontSize: 14 }}>从空白创建</span>
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--fg-muted)' }}>自定义名称和描述，从零开始配置</span>
                </span>
              </span>
              <IconArrowUpRight />
            </button>
            <div className="grid-3">
              {AGENT_TEMPLATES.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className="card card-interactive"
                  style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10 }}
                  onClick={() => {
                    const id = createAgent(t.key, t.name, t.desc);
                    closeModal();
                    router.push(`/agents/${id}`);
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <PersonaAvatar variant={t.key} size={40} />
                    <span style={{ fontWeight: 600, fontSize: 13 }}>{t.name}</span>
                  </div>
                  <p style={{ margin: 0, fontSize: 12, color: 'var(--fg-muted)', lineHeight: 1.5 }}>{t.desc}</p>
                </button>
              ))}
            </div>
          </>
        )}

        {modal.type === 'create_policy' && (
          <>
            {header('新建策略')}
            <div className="stack-md">
              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 500 }}>名称</label>
                <input className="input" value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="如：华东管理层-本区可见" />
              </div>
              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 500 }}>权限</label>
                <div className="segmented" style={{ width: 'fit-content' }}>
                  <button type="button" className={`seg-btn ${effect === 'allow' ? 'active' : ''}`} style={effect === 'allow' ? { color: 'var(--success)' } : undefined} onClick={() => setEffect('allow')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconCheck size={13} />允许</span>
                  </button>
                  <button type="button" className={`seg-btn ${effect === 'deny' ? 'active' : ''}`} style={effect === 'deny' ? { color: 'var(--danger)' } : undefined} onClick={() => setEffect('deny')}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><IconClose size={13} />拒绝</span>
                  </button>
                </div>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const id = createPolicy(nameInput, effect);
                  closeModal();
                  router.push(`/settings/policies/${id}`);
                }}
              >
                创建
              </button>
            </div>
          </>
        )}

        {(modal.type === 'pick_datasource' || modal.type === 'pick_agent_datasource') && (
          <>
            {header('选择要添加的数据源')}
            <div className="stack-sm">
              {state.dataSources.map((ds) => {
                const checked = selectedDs.includes(ds.id);
                return (
                  <label
                    key={ds.id}
                    className="card"
                    style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer' }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelectedDs((prev) => (prev.includes(ds.id) ? prev.filter((x) => x !== ds.id) : [...prev, ds.id]))
                      }
                      style={{ width: 16, height: 16, accentColor: 'var(--primary)' }}
                    />
                    <span className="empty-icon-box" style={{ width: 34, height: 34, borderRadius: 8, background: 'var(--surface)', color: 'var(--fg)' }}>
                      <IconDatabase size={16} />
                    </span>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 12, fontWeight: 600 }}>{ds.name}</div>
                      <div style={{ fontSize: 12, color: 'var(--fg-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ds.desc}</div>
                    </div>
                  </label>
                );
              })}
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  if (modal.type === 'pick_datasource' && modal.data?.policyId) {
                    updatePolicy(modal.data.policyId, { sources: selectedDs });
                    showToast('已更新策略数据源');
                  } else if (modal.type === 'pick_agent_datasource' && modal.data?.agentId) {
                    updateAgentSources(modal.data.agentId, selectedDs);
                  }
                  closeModal();
                }}
              >
                确认
              </button>
            </div>
          </>
        )}

        {modal.type === 'pick_skills' && modal.data?.agentId && (
          <>
            {header('从 11 个 CRM 技能模板添加')}
            <div className="grid-2">
              {state.skills.map((sk) => (
                <button
                  key={sk.id}
                  type="button"
                  className="card card-interactive"
                  style={{ padding: 12, textAlign: 'left' }}
                  onClick={() => {
                    bindSkillToAgent(modal.data!.agentId, sk.id);
                    closeModal();
                  }}
                >
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{sk.name}</div>
                  <div style={{ fontSize: 12, color: 'var(--fg-muted)', marginTop: 4 }}>{sk.desc}</div>
                </button>
              ))}
            </div>
          </>
        )}

        {modal.type === 'share' && modal.data?.key && (() => {
          const shareKey = modal.data.key;
          const label = modal.data.label || '内容';
          const on = !!state.publicShareLinks[shareKey];
          const sharePath = `/share/${shareKey}`;
          const url = typeof window !== 'undefined' ? `${window.location.origin}${sharePath}` : sharePath;
          const iframeCode = `<iframe src="${url}" width="100%" height="680" style="border:0;border-radius:12px;" loading="lazy"></iframe>`;
          return (
            <>
              {header(`分享${label}`, '公开只读链接与 AI Search / CRM 侧边栏嵌入（自动剥离 SQL）')}
              <div className="callout" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>启用公开链接（只读）</div>
                  <div style={{ color: 'var(--fg-muted)', marginTop: 2 }}>关闭后原链接立即失效，免登录访问时仅返回脱敏聚合结果</div>
                </div>
                <Switch checked={on} onChange={() => toggleShareLink(shareKey)} />
              </div>
              {on && (
                <div className="stack-sm">
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input className="input mono" readOnly value={url} />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        navigator.clipboard?.writeText(url).catch(() => {});
                        showToast('分享链接已复制');
                      }}
                    >
                      复制
                    </button>
                  </div>
                  <div className="row-wrap">
                    <Link href={sharePath} className="btn btn-sm" onClick={closeModal}>
                      <IconArrowUpRight size={13} />打开只读预览
                    </Link>
                    <button type="button" className="btn btn-sm" onClick={() => setEmbedOpen((v) => !v)}>
                      {embedOpen ? '收起嵌入代码' : 'AI Search / iframe 嵌入代码'}
                    </button>
                  </div>
                  {embedOpen && (
                    <div className="stack-sm">
                      <textarea className="textarea mono" rows={3} readOnly value={iframeCode} />
                      <div>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={() => {
                            navigator.clipboard?.writeText(iframeCode).catch(() => {});
                            showToast('已复制 iframe 嵌入代码');
                          }}
                        >
                          复制嵌入代码
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </>
          );
        })()}

        {modal.type === 'table_history' && modal.data?.tableId && (() => {
          const tbl = state.savedTables.find((t) => t.id === modal.data!.tableId);
          if (!tbl) return null;
          return (
            <>
              {header(`刷新历史：${tbl.name}`, `执行身份：${tbl.owner}`)}
              <div className="stack-sm">
                {tbl.versions.map((v) => (
                  <div key={v.v} className="callout" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <span><strong>{v.v}</strong> · {v.note}</span>
                    <span className="tabular-nums" style={{ color: 'var(--fg-muted)' }}>{v.time} ({v.rows} 行)</span>
                  </div>
                ))}
              </div>
            </>
          );
        })()}

        {modal.type === 'fill_var' && modal.data?.memberId && (() => {
          const mb = state.members.find((m) => m.id === modal.data!.memberId);
          if (!mb) return null;
          return (
            <>
              {header(`补齐角色变量：${mb.name}`, '未补齐时将拒绝受限查询（MEMBER_ROLE_VARIABLES_MISSING）')}
              <div className="stack-sm">
                <label style={{ fontSize: 12, fontWeight: 500 }}>变量 region（每行一个值）</label>
                <textarea className="textarea mono" rows={3} value={extraInput} onChange={(e) => setExtraInput(e.target.value)} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn" onClick={closeModal}>取消</button>
                <button type="button" className="btn btn-primary" onClick={() => { fillMemberVar(mb.id, extraInput); closeModal(); }}>保存生效</button>
              </div>
            </>
          );
        })()}

        {modal.type === 'model_options' && modal.data?.groupId && modal.data?.modelId && (() => {
          const grp = state.modelGroups.find((g) => g.id === modal.data!.groupId);
          const md = grp?.models.find((m) => m.id === modal.data!.modelId);
          if (!grp || !md) return null;
          return (
            <>
              {header(`配置 ${md.id} 选项`, md.provider)}
              <div className="stack-md">
                <div className="stack-sm">
                  <label style={{ fontSize: 12, fontWeight: 500 }}>上下文窗口</label>
                  <input
                    className="input tabular-nums"
                    type="number"
                    value={md.ctx}
                    onChange={(e) => updateModelOption(grp.id, md.id, { ctx: Number(e.target.value) || 65536 })}
                  />
                </div>
                <div className="grid-2">
                  <div className="callout">快速模式档位：<strong>{md.fastTier}</strong></div>
                  <div className="callout">深度思考档位：<strong>{md.deepTier}</strong></div>
                </div>
                <div className="callout" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <div style={{ fontWeight: 600 }}>回传历史推理内容 (reasoning_content)</div>
                    <div style={{ color: 'var(--fg-muted)', marginTop: 2 }}>DeepSeek 接续推理模型建议开启</div>
                  </div>
                  <Switch
                    checked={md.reasoningContent}
                    onChange={() => updateModelOption(grp.id, md.id, { reasoningContent: !md.reasoningContent })}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="button" className="btn btn-primary" onClick={() => { closeModal(); showToast('模型选项已保存'); }}>完成</button>
              </div>
            </>
          );
        })()}

        {modal.type === 'create_model_group' && (
          <>
            {header('新建模型组', '兼容 OpenAI 与 Anthropic 协议，可随时切换 DeepSeek / OpenAI / 内网私有化')}
            <div className="stack-md">
              <div className="segmented" style={{ width: 'fit-content' }}>
                <button type="button" className={`seg-btn ${protocol === 'OpenAI' ? 'active' : ''}`} onClick={() => setProtocol('OpenAI')}>OpenAI 兼容</button>
                <button type="button" className={`seg-btn ${protocol === 'Anthropic' ? 'active' : ''}`} onClick={() => setProtocol('Anthropic')}>Anthropic 兼容</button>
              </div>
              <input className="input" placeholder="模型组名称，如：华东内网 vLLM 组" value={nameInput} onChange={(e) => setNameInput(e.target.value)} />
              <input className="input mono" placeholder="Base URL" value={extraInput} onChange={(e) => setExtraInput(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button type="button" className="btn btn-primary" onClick={() => { createModelGroup(nameInput, protocol, extraInput); closeModal(); }}>创建</button>
            </div>
          </>
        )}

        {modal.type === 'create_role' && (
          <>
            {header('新建角色')}
            <div className="stack-md">
              <input className="input" placeholder="例如：华南区域总监" value={nameInput} onChange={(e) => setNameInput(e.target.value)} />
              <div className="callout">业务角色默认强制物理剥离底层 SQL 脚本，创建后需在「指标库」逐个开放可查指标。</div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button type="button" className="btn btn-primary" onClick={() => { createRole(nameInput); closeModal(); }}>创建角色</button>
            </div>
          </>
        )}

        {modal.type === 'create_metric' && (
          <>
            {header('新建草稿指标', '新建后默认为草稿状态，需在 SQL 试跑验证通过后方可开放')}
            <div className="stack-md">
              <input className="input" placeholder="指标名称，如：平均赢单周期（天）" value={nameInput} onChange={(e) => setNameInput(e.target.value)} />
              <input className="input mono" placeholder="指标编码，如：avg_sales_cycle_days" value={codeInput} onChange={(e) => setCodeInput(e.target.value)} />
              <select className="select" value={domainInput} onChange={(e) => setDomainInput(e.target.value)}>
                <option value="opp_funnel">opp_funnel（商机漏斗宽表）</option>
                <option value="lead_conversion">lead_conversion（线索转化宽表）</option>
              </select>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const id = createMetric(nameInput, codeInput, domainInput);
                  closeModal();
                  router.push(`/settings/metrics/${id}`);
                }}
              >
                保存草稿
              </button>
            </div>
          </>
        )}

        {modal.type === 'create_skill' && (
          <>
            {header('创建分析技能', '创建后自动生成 AskTable 四段结构化指令模板')}
            <div className="stack-md">
              <div className="segmented" style={{ width: 'fit-content' }}>
                {([['both', '对话和看板'], ['chat', '仅对话'], ['dashboard', '仅看板']] as Array<[SkillScope, string]>).map(([k, lbl]) => (
                  <button key={k} type="button" className={`seg-btn ${skillScope === k ? 'active' : ''}`} onClick={() => setSkillScope(k)}>
                    {lbl}
                  </button>
                ))}
              </div>
              <input className="input" placeholder="技能名称，如：大客户赢单复盘" value={nameInput} onChange={(e) => setNameInput(e.target.value)} />
              <textarea className="textarea" rows={3} placeholder="技能说明..." value={extraInput} onChange={(e) => setExtraInput(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button type="button" className="btn btn-primary" onClick={() => { createSkill(nameInput || '新建分析技能', extraInput || 'CRM 自定义分析指令', skillScope); closeModal(); }}>创建</button>
            </div>
          </>
        )}

        {modal.type === 'create_automation' && (
          <>
            {header('新建自动化任务')}
            <div className="stack-md">
              <div className="segmented" style={{ width: 'fit-content' }}>
                <button type="button" className={`seg-btn ${autoKind === 'schedule' ? 'active' : ''}`} onClick={() => setAutoKind('schedule')}>定时任务</button>
                <button type="button" className={`seg-btn ${autoKind === 'monitor' ? 'active' : ''}`} onClick={() => setAutoKind('monitor')}>异动监控</button>
              </div>
              <input className="input" placeholder="任务名称，如：华南周度漏斗简报" value={nameInput} onChange={(e) => setNameInput(e.target.value)} />
              <input className="input" placeholder="执行周期，如：每周一 09:00" value={extraInput} onChange={(e) => setExtraInput(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button type="button" className="btn btn-primary" onClick={() => { createAutomation(nameInput || '新建自动化报告', extraInput || '每周一 09:00', autoKind); closeModal(); }}>创建</button>
            </div>
          </>
        )}

        {modal.type === 'add_canvas_node' && (
          <>
            {header('添加画卷节点')}
            <div className="stack-md">
              <div className="segmented" style={{ width: 'fit-content' }}>
                <button type="button" className={`seg-btn ${nodeKind === 'data' ? 'active' : ''}`} onClick={() => setNodeKind('data')}>数据节点</button>
                <button type="button" className={`seg-btn ${nodeKind === 'python' ? 'active' : ''}`} onClick={() => setNodeKind('python')}>Python 节点</button>
                <button type="button" className={`seg-btn ${nodeKind === 'chart' ? 'active' : ''}`} onClick={() => setNodeKind('chart')}>图表节点</button>
              </div>
              <input className="input" placeholder="节点标题，如：敏感性压力测试节点" value={nameInput} onChange={(e) => setNameInput(e.target.value)} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button type="button" className="btn btn-primary" onClick={() => { addCanvasNode(nodeKind, nameInput || '敏感性压力测试节点'); closeModal(); }}>添加</button>
            </div>
          </>
        )}

        {modal.type === 'import_project' && (
          <>
            {header('导入项目配置', '导入 AskTable 格式的项目导出 JSON，将生成新的项目副本与数据源连接；密码会重新加密保存')}
            <div className="stack-sm">
              <input
                type="file"
                accept=".json,application/json"
                style={{ fontSize: 12 }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  void file.text().then((txt) => setExtraInput(txt));
                }}
              />
              <textarea
                className="textarea mono"
                rows={6}
                value={extraInput}
                onChange={(e) => setExtraInput(e.target.value)}
                placeholder='粘贴导出的项目 JSON，或选择 export_*.json 文件'
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  const text = extraInput.trim();
                  if (!text) {
                    showToast('请先选择或粘贴项目导出 JSON');
                    return;
                  }
                  try {
                    const res = await fetch('/api/project/import', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: text,
                    });
                    const json = (await res.json()) as {
                      ok?: boolean;
                      error?: string;
                      newProjectId?: string;
                      imported?: { connections?: number; trainingSamples?: number; valueIndexes?: number; members?: number };
                      skipped?: string[];
                    };
                    if (json.ok) {
                      showToast(
                        `项目已导入为副本 ${json.newProjectId}：连接 ${json.imported?.connections ?? 0} 个、训练样本 ${json.imported?.trainingSamples ?? 0} 条、成员 ${json.imported?.members ?? 0} 位${
                          json.skipped?.length ? `，跳过 ${json.skipped.length} 项` : ''
                        }`
                      );
                      closeModal();
                    } else {
                      showToast(json.error || '项目导入失败');
                    }
                  } catch {
                    showToast('无法调用项目导入接口');
                  }
                }}
              >
                导入项目
              </button>
            </div>
          </>
        )}

        {modal.type === 'import_excel' && (
          <>
            {header('导入 Excel / CSV 数据集分析（自动 PII 脱敏）', '支持 .xlsx / .xls 多工作表与 .csv / .tsv，自动建表脱敏并支持自然语言只读 SQL 查询')}
            <div className="stack-sm">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv,.tsv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  style={{ fontSize: 12 }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setNameInput(file.name);
                    if (/\.(xlsx|xls)$/i.test(file.name)) {
                      setUploadFileObj(file);
                      setExtraInput(`已选择 Excel 文件：${file.name}（${Math.max(1, Math.round(file.size / 1024))} KB），点击下方按钮直接上传多工作表建表分析。`);
                    } else {
                      setUploadFileObj(null);
                      void file.text().then((txt) => setExtraInput(txt));
                    }
                  }}
                />
                <div className="row-wrap">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={importingFile}
                    onClick={async () => {
                      setImportingFile(true);
                      try {
                        const res = await fetch('/api/files?sample=xlsx');
                        const sample = (await res.json()) as { ok?: boolean; fileName?: string; content?: string };
                        if (!sample.ok || !sample.content) {
                          showToast('加载示例工作簿失败');
                          return;
                        }
                        const cid = await importExcelDataset(
                          { fileName: sample.fileName || 'crm_multi_sheet_sample.xlsx', content: sample.content, format: 'xlsx' },
                          modal.data?.agentId
                        );
                        closeModal();
                        if (cid) router.push(`/chat/${cid}`);
                      } finally {
                        setImportingFile(false);
                      }
                    }}
                  >
                    加载双工作表 .xlsx 示例
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => {
                      setUploadFileObj(null);
                      setNameInput('crm_leads_sample.csv');
                      setExtraInput(
                        'lead_id,contact_name,contact_phone,contact_email,channel_name,ad_cost\nL1001,王建国,13812345678,wangjg@acme.cn,行业峰会,420\nL1002,李晨,13987654321,lichen@beta.cn,信息流投放,980\nL1003,陈思琪,13711223344,chensq@gamma.cn,老客转介绍,180'
                      );
                    }}
                  >
                    填充示例 CSV
                  </button>
                </div>
              </div>
              <textarea
                className="textarea mono"
                rows={5}
                value={extraInput}
                onChange={(e) => {
                  setUploadFileObj(null);
                  setExtraInput(e.target.value);
                }}
                placeholder="lead_id,contact_phone,contact_email,channel_name,ad_cost&#10;L1001,13812345678,user@corp.com,行业峰会,420"
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button type="button" className="btn" onClick={closeModal}>取消</button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={importingFile}
                onClick={async () => {
                  setImportingFile(true);
                  try {
                    if (uploadFileObj) {
                      const cid = await importExcelDataset(uploadFileObj, modal.data?.agentId);
                      closeModal();
                      if (cid) router.push(`/chat/${cid}`);
                      return;
                    }
                    const text = extraInput.trim();
                    if (!text) {
                      showToast('请先选择 Excel/CSV 文件或加载示例');
                      return;
                    }
                    const cid =
                      modal.data?.agentId
                        ? await importExcelDataset({ fileName: nameInput || 'uploaded_leads.csv', content: text, format: 'csv' }, modal.data.agentId)
                        : await importCsvAnalysis(nameInput || 'uploaded_leads.csv', text);
                    closeModal();
                    if (cid) router.push(`/chat/${cid}`);
                  } finally {
                    setImportingFile(false);
                  }
                }}
              >
                {importingFile ? '正在解析...' : '导入并脱敏分析'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
