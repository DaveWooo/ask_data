'use client';

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { INITIAL_STATE, ROLE_META } from '@/data/seed';
import type {
  AskDataState,
  BusinessDoc,
  ChatTurn,
  DynamicChartSpec,
  FieldMeta,
  MetadataUsedSummary,
  ModalPayload,
  PersonaVariant,
  Role,
  ShareScope,
  SkillItem,
  SkillScope,
  SqlDialect,
  ThinkMode,
} from '@/types/askdata';

const STORAGE_KEY = 'askdata_web_state_v1';

interface AskDataContextValue {
  state: AskDataState;
  /** 会话绑定的成员 id（由成员令牌登录产生）；未绑定时为 undefined */
  sessionMemberId?: string;
  toast: string | null;
  modal: ModalPayload | null;
  showToast: (msg: string) => void;
  openModal: (modal: ModalPayload) => void;
  closeModal: () => void;
  setRole: (role: Role) => void;
  toggleTheme: () => void;
  resetDemo: () => void;
  setThinkMode: (mode: ThinkMode) => void;
  setSelectedDialect: (d: SqlDialect) => void;
  createChat: (
    question: string,
    skill?: string | null,
    memberId?: string | null,
    agentId?: string | null,
    fileDatasetId?: string | null,
    clarifyChoice?: string | null,
    history?: Array<{ role: 'user' | 'assistant'; content: string }>
  ) => Promise<string>;
  refreshMetaState: () => Promise<void>;
  rateChat: (chatId: string, val: 'up' | 'down', comment?: string) => void;
  saveChatToTable: (chatId: string) => string | null;
  addChatToDashboard: (chatId: string) => void;
  toggleShareLink: (key: string) => boolean;
  setDashboardRefreshFreq: (f: 'hourly' | 'daily' | 'weekly') => void;
  setReportTemplate: (t: 'funnel' | 'roi') => void;
  sendDashboardCopilot: (text: string) => void;
  extractDashboardSkill: () => void;
  refreshSavedTable: (id: string) => void;
  addCanvasNode: (kind: 'data' | 'python' | 'chart', title: string) => string;
  cloneCanvas: () => void;
  createAgent: (key: PersonaVariant | 'blank', name: string, desc: string) => string;
  deleteAgent: (agentId: string) => Promise<boolean>;
  toggleAgentCap: (agentId: string, cap: 'python' | 'chart' | 'clarify' | 'zeroRow') => void;
  bindSkillToAgent: (agentId: string, skillId: string) => void;
  unbindSkillFromAgent: (agentId: string, skillId: string) => void;
  updateAgentSources: (agentId: string, dsIds: string[]) => void;
  updateAgentText: (agentId: string, field: 'domainKnowledge' | 'preference', val: string) => void;
  updateAgentShare: (agentId: string, shareScope: ShareScope, sharedMembers?: string[]) => void;
  saveDoc: (docId: string, content: string) => void;
  updateDocMeta: (docId: string, patch: Partial<Pick<BusinessDoc, 'title' | 'description' | 'keywords' | 'content'>>) => void;
  addDoc: (agentId?: string) => string;
  runEval: () => void;
  toggleFeedbackStatus: (id: string) => void;
  updateSkillPrompt: (id: string, prompt: string) => void;
  updateSkillMeta: (id: string, patch: Partial<Pick<SkillItem, 'name' | 'desc' | 'prompt' | 'scope' | 'tag'>>) => void;
  createSkill: (name: string, desc: string, scope?: SkillScope) => string;
  deleteSkill: (skillId: string) => Promise<boolean>;
  toggleAutomation: (id: string) => void;
  createAutomation: (name: string, cron: string, kind: 'schedule' | 'monitor') => string;
  toggleFieldAiIndex: (tableName: string, idx: number) => void;
  setFieldMask: (tableName: string, idx: number, mask: FieldMeta['mask']) => void;
  updateFieldSemType: (tableName: string, idx: number, semType: string) => void;
  updateFieldRemark: (tableName: string, idx: number, remark: string) => void;
  updateTableRemark: (tableName: string, remark: string) => void;
  toggleFieldHidden: (tableName: string, idx: number) => void;
  optimizeTableRemark: (tableName: string) => void;
  toggleMetric: (id: string, target: 'mgmt' | 'exec') => void;
  verifyMetric: (id: string) => void;
  updateMetricDef: (id: string, def: string) => void;
  updateMetricSql: (id: string, dialect: SqlDialect, sql: string) => void;
  createMetric: (name: string, code: string, domain: string) => string;
  setDefaultModelGroup: (id: string) => void;
  toggleModelEnabled: (groupId: string, modelId: string) => void;
  updateModelRoute: (groupId: string, slot: 'fast' | 'omni' | 'agent', modelId: string) => void;
  updateModelOption: (groupId: string, modelId: string, patch: { ctx?: number; reasoningContent?: boolean }) => void;
  createModelGroup: (name: string, protocol: 'OpenAI' | 'Anthropic', baseUrl: string) => string;
  fillMemberVar: (memberId: string, value: string) => void;
  createRole: (name: string) => void;
  createPolicy: (name: string, effect: 'allow' | 'deny') => string;
  updatePolicy: (id: string, patch: Partial<{ name: string; effect: 'allow' | 'deny'; sources: string[]; rlsField: string; rlsOp: string; rlsVar: string }>) => void;
  togglePolicyMask: (id: string, key: string) => void;
  syncSemanticYaml: () => Promise<void>;
  exportSemanticYaml: () => Promise<void>;
  importCsvAnalysis: (fileName: string, csvText: string) => Promise<string | null>;
  importExcelDataset: (input: File | { fileName: string; content: string; format?: 'csv' | 'tsv' | 'xlsx' }, agentId?: string) => Promise<string | null>;
  addDataSource: (item: { name: string; type: SqlDialect; tables: number; desc: string; protection?: string }) => string;
  /** 将服务端同步到的表结构写入语义元数据（覆盖同名表） */
  importTableMeta: (tables: Record<string, import('@/types/askdata').TableMeta>) => void;
  importFileMeta: (tables: Record<string, import('@/types/askdata').TableMeta>) => void;
  /** 清空某数据源下的语义元数据 */
  removeTableMeta: (tableNames: string[]) => void;
  registerConnection: (connId: string, dsId: string) => void;
  getConnectionId: (dsId: string) => string | undefined;
}

const AskDataContext = createContext<AskDataContextValue | null>(null);

function nowStr() {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `2026-12-30 ${hh}:${mm}`;
}

export function AskDataProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AskDataState>(INITIAL_STATE);
  const [hydrated, setHydrated] = useState(false);
  const serverHydratedRef = useRef(false);
  const [sessionMemberId, setSessionMemberId] = useState<string | undefined>(undefined);
  const [toast, setToast] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalPayload | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<AskDataState>;
          setState((prev) => ({ ...prev, ...parsed }));
        }
      } catch {
        // Ignore storage errors
      } finally {
        setHydrated(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state, hydrated]);

  const refreshMetaState = useCallback(async () => {
    try {
      const res = await fetch('/api/workbench', { cache: 'no-store' });
      if (!res.ok) return;
      const json = (await res.json()) as { ok?: boolean; state?: Partial<AskDataState> };
      if (json.ok && json.state) {
        const s = json.state;
        setState((prev) => ({
          ...prev,
          ...(Array.isArray(s.dataSources) ? { dataSources: s.dataSources } : {}),
          ...(s.tableMeta ? { tableMeta: s.tableMeta } : {}),
          ...(Array.isArray(s.metrics) ? { metrics: s.metrics } : {}),
          ...(Array.isArray(s.agents) ? { agents: s.agents } : {}),
          ...(Array.isArray(s.skills) ? { skills: s.skills } : {}),
          ...(Array.isArray(s.docs) ? { docs: s.docs } : {}),
          ...(Array.isArray(s.auditLogs) ? { auditLogs: s.auditLogs } : {}),
          ...(Array.isArray(s.feedbacks) ? { feedbacks: s.feedbacks } : {}),
          ...(s.publicShareLinks ? { publicShareLinks: s.publicShareLinks } : {}),
        }));
      }
    } catch {
      // Offline graceful fallback
    } finally {
      serverHydratedRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    const timer = window.setTimeout(() => {
      void refreshMetaState();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [hydrated, refreshMetaState]);

  useEffect(() => {
    if (!hydrated || !serverHydratedRef.current) return;
    const t = window.setTimeout(() => {
      void fetch('/api/workbench', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataSources: state.dataSources,
          tableMeta: state.tableMeta,
          metrics: state.metrics,
          agents: state.agents,
          skills: state.skills,
          docs: state.docs,
          auditLogs: state.auditLogs,
          feedbacks: state.feedbacks,
          publicShareLinks: state.publicShareLinks,
          sharedChats: Object.fromEntries(
            state.chats.filter((c) => state.publicShareLinks[c.id]).map((c) => [c.id, c])
          ),
        }),
      }).catch(() => {});
    }, 250);
    return () => window.clearTimeout(t);
  }, [
    hydrated,
    state.dataSources,
    state.tableMeta,
    state.metrics,
    state.agents,
    state.skills,
    state.docs,
    state.auditLogs,
    state.feedbacks,
    state.publicShareLinks,
    state.chats,
  ]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
  }, [state.theme]);

  // 会话由成员令牌绑定了成员身份时：把界面角色与该成员数据角色对齐，
  // 避免出现「以执行层登录、界面却显示数据分析师全量视图」的错位。
  useEffect(() => {
    let cancelled = false;
    fetch('/api/auth/status')
      .then((r) => r.json())
      .then((json: { memberId?: string }) => {
        if (cancelled || !json.memberId) return;
        const memberId = json.memberId;
        setSessionMemberId(memberId);
        setState((prev) => {
          const member = prev.members.find((m) => m.id === memberId);
          if (!member) return prev;
          const mapped: Role =
            member.dataRole === '管理层' ? 'management' : member.dataRole === '执行层' ? 'execution' : 'analyst';
          return mapped === prev.role ? prev : { ...prev, role: mapped };
        });
      })
      .catch(() => {
        // ignore
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const openModal = useCallback((m: ModalPayload) => setModal(m), []);
  const closeModal = useCallback(() => setModal(null), []);

  const setRole = useCallback(
    (role: Role) => {
      setState((prev) => ({ ...prev, role }));
      showToast(`已切换体验角色为「${ROLE_META[role].label}」`);
    },
    [showToast]
  );

  const toggleTheme = useCallback(() => {
    setState((prev) => ({ ...prev, theme: prev.theme === 'light' ? 'dark' : 'light' }));
  }, []);

  const resetDemo = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setState(INITIAL_STATE);
    void fetch('/api/workbench', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset' }),
    }).catch(() => {});
    showToast('已重置演示数据');
  }, [showToast]);

  const setThinkMode = useCallback((thinkMode: ThinkMode) => setState((p) => ({ ...p, thinkMode })), []);
  const setSelectedDialect = useCallback((selectedDialect: SqlDialect) => setState((p) => ({ ...p, selectedDialect })), []);

  const createChat = useCallback(
    async (
      question: string,
      skill?: string | null,
      memberId?: string | null,
      agentId?: string | null,
      fileDatasetId?: string | null,
      clarifyChoice?: string | null,
      history?: Array<{ role: 'user' | 'assistant'; content: string }>
    ): Promise<string> => {
      const q = question.trim() || '华东大区上月商机赢单率环比变化如何？';
      const id = `c_${Date.now()}`;
      const matchedMetric = state.metrics.find((m) =>
        q.includes('毛利')
          ? m.code === 'sales_gross_margin'
          : q.includes('ROI') || q.includes('渠道')
          ? m.code === 'lead_channel_roi'
          : q.includes('有效线索')
          ? m.code === 'valid_lead_rate'
          : q.includes('MQL')
          ? m.code === 'mql_to_sql_rate'
          : q.includes('客单')
          ? m.code === 'opp_avg_acv'
          : q.includes('未跟进') || q.includes('停滞')
          ? m.code === 'unfollowed_high_intent_cnt'
          : m.code === 'opp_win_rate'
      ) || state.metrics[0];

      let summary = '已基于当前角色 RLS 权限与统一语义口径完成统计分析（0 客户明细行出域）。';
      let blocked = false;
      let latency = state.thinkMode === 'deep' ? '2.14s' : '1.12s';
      let resultColumns: string[] | undefined;
      let resultRows: Array<Array<string | number | null>> | undefined;
      let resultNote: string | undefined;
      let rowCount: number | undefined;
      let chartSpec: DynamicChartSpec | null | undefined;
      let metadataUsed: MetadataUsedSummary | undefined;
      let clarifyOptions: string[] | undefined;
      let assumptionNote: string | undefined;
      let traceSteps = [
        { name: '语义与指标检索', ms: '160ms', detail: `命中指标「${matchedMetric.name}」` },
        {
          name: '策略与行级过滤',
          ms: '40ms',
          detail: state.role === 'analyst' ? '分析师全量调试模式（可见 SQL）' : `强制注入 ${ROLE_META[state.role].varHint}，物理剥离 SQL`,
        },
        { name: '本地只读执行', ms: '780ms', detail: '仅输出脱敏聚合 JSON，零客户明细行出域' },
      ];

      // 若已有服务端登记的数据连接，则附带连接 id 与已同步的表语义，走真实只读 SQL 执行链路
      const connEntry = Object.entries(state.connections || {}).find(([, id]) => Boolean(id));
      const liveConnectionId = connEntry ? connEntry[1] : undefined;
      const liveTables = liveConnectionId
        ? Object.entries(state.tableMeta)
            .filter(([, meta]) => meta.dsId === connEntry![0])
            .map(([name, meta]) => ({
              fullName: name,
              name,
              remark: meta.remark,
              columns: meta.fields.map((f) => ({
                name: f.name,
                type: f.type,
                remark: f.remark,
                semType: f.semType,
                hidden: f.hidden,
                mask: f.mask,
              })),
            }))
        : [];

      try {
        const res = await fetch('/api/ask', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: q,
            role: state.role,
            thinkMode: state.thinkMode,
            metricCode: matchedMetric.code,
            metricName: matchedMetric.name,
            // 指标开放权限由服务端权威判定，这里仅传标识
            metricOpen: true,
            skill: skill || null,
            ...(agentId ? { agentId } : {}),
            ...(fileDatasetId ? { fileDatasetId } : {}),
            ...(clarifyChoice ? { clarifyChoice } : {}),
            ...(Array.isArray(history) && history.length > 0 ? { history } : {}),
            // 指定成员身份提问时，由其数据角色与角色变量决定 RLS（服务端权威）
            ...(memberId ? { memberId } : {}),
            ...(liveConnectionId && liveTables.length > 0
              ? { connectionId: liveConnectionId, tables: liveTables }
              : {}),
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            blocked?: boolean;
            summary?: string;
            latency?: string;
            traceSteps?: Array<{ name: string; ms: string; detail: string }>;
            columns?: string[];
            data?: { columns?: string[]; rows?: Array<Array<string | number | null>>; rowCount?: number };
            resultNote?: string;
            rowCount?: number;
            chartSpec?: DynamicChartSpec | null;
            metadataUsed?: MetadataUsedSummary;
            clarifyOptions?: string[];
            assumptionNote?: string;
          };
          blocked = !!data.blocked;
          if (data.summary) summary = data.summary;
          if (data.latency) latency = data.latency;
          if (Array.isArray(data.traceSteps)) traceSteps = data.traceSteps;
          if (Array.isArray(data.columns)) resultColumns = data.columns;
          else if (Array.isArray(data.data?.columns)) resultColumns = data.data.columns;
          if (Array.isArray(data.data?.rows)) resultRows = data.data.rows;
          if (typeof data.resultNote === 'string') resultNote = data.resultNote;
          if (data.chartSpec !== undefined) chartSpec = data.chartSpec;
          if (data.metadataUsed) metadataUsed = data.metadataUsed;
          if (Array.isArray(data.clarifyOptions)) clarifyOptions = data.clarifyOptions;
          if (typeof data.assumptionNote === 'string') assumptionNote = data.assumptionNote;
          rowCount =
            typeof data.rowCount === 'number'
              ? data.rowCount
              : typeof data.data?.rowCount === 'number'
              ? data.data.rowCount
              : resultRows
              ? resultRows.length
              : undefined;
        }
      } catch {
        // Offline graceful fallback
        blocked =
          state.role !== 'analyst' &&
          !(matchedMetric.status === 'published' && (state.role === 'management' ? matchedMetric.mgmtOpen : matchedMetric.execOpen));
      }

      const newTurn: ChatTurn = {
        id,
        title: q.slice(0, 18),
        question: q,
        metricCode: matchedMetric.code,
        latency,
        chart: blocked ? 'blocked' : matchedMetric.code === 'lead_channel_roi' ? 'roi' : 'win_rate',
        savedTableId: null,
        addedToDash: false,
        summary,
        feedback: null,
        skillUsed: skill || null,
        thinkMode: state.thinkMode,
        traceSteps,
        resultColumns,
        resultRows,
        resultNote,
        rowCount,
        ...(agentId ? { agentId } : {}),
        ...(chartSpec !== undefined ? { chartSpec } : {}),
        ...(metadataUsed ? { metadataUsed } : {}),
        ...(clarifyOptions ? { clarifyOptions } : {}),
        ...(assumptionNote ? { assumptionNote } : {}),
      };

      setState((prev) => ({
        ...prev,
        chats: [newTurn, ...prev.chats],
        auditLogs: [
          {
            id: `al_${Date.now()}`,
            time: nowStr(),
            user: ROLE_META[prev.role].userName,
            role: ROLE_META[prev.role].varHint,
            question: q,
            status: blocked ? 'blocked' : 'success',
            latency,
            steps: traceSteps,
          },
          ...prev.auditLogs,
        ],
      }));
      return id;
    },
    [state.metrics, state.role, state.thinkMode, state.connections, state.tableMeta]
  );

  const rateChat = useCallback(
    (chatId: string, val: 'up' | 'down', comment?: string) => {
      setState((prev) => {
        const chat = prev.chats.find((c) => c.id === chatId);
        if (!chat) return prev;
        return {
          ...prev,
          chats: prev.chats.map((c) => (c.id === chatId ? { ...c, feedback: val } : c)),
          feedbacks: [
            {
              id: `fb_${Date.now()}`,
              type: val,
              status: 'open',
              user: ROLE_META[prev.role].userName,
              time: nowStr(),
              question: chat.question,
              comment: comment?.trim() || (val === 'up' ? '结果准确有用' : '口径存在疑问，请协助核查'),
              hint: val === 'up' ? '正向样本，可收录为 Golden SQL' : '建议核查「指标定义」与「表和字段备注」',
            },
            ...prev.feedbacks,
          ],
        };
      });
      showToast(val === 'up' ? '已记录正向反馈，进入 Golden SQL 候选池' : '纠偏已实时同步至智能体「用户反馈」队列');
    },
    [showToast]
  );

  const saveChatToTable = useCallback(
    (chatId: string): string | null => {
      let createdId: string | null = null;
      setState((prev) => {
        const chat = prev.chats.find((c) => c.id === chatId);
        if (!chat) return prev;
        if (chat.savedTableId) {
          createdId = chat.savedTableId;
          return prev;
        }
        const tid = `st_${Date.now()}`;
        createdId = tid;
        return {
          ...prev,
          chats: prev.chats.map((c) => (c.id === chatId ? { ...c, savedTableId: tid } : c)),
          savedTables: [
            {
              id: tid,
              name: chat.title,
              source: 'SQL Server 2022',
              agent: 'CRM 漏斗分析专家',
              rows: 6,
              owner: ROLE_META[prev.role].userName,
              schedule: '手动刷新',
              status: 'normal',
              versions: [{ v: 'v1', time: nowStr(), rows: 6, note: '从对话保存到 Tables' }],
            },
            ...prev.savedTables,
          ],
        };
      });
      showToast('已保存到 Tables，可在「数据看板 → 全部数据表」管理定时刷新');
      return createdId;
    },
    [showToast]
  );

  const addChatToDashboard = useCallback(
    (chatId: string) => {
      setState((prev) => {
        const chat = prev.chats.find((c) => c.id === chatId);
        if (!chat || chat.addedToDash) return prev;
        return {
          ...prev,
          chats: prev.chats.map((c) => (c.id === chatId ? { ...c, addedToDash: true } : c)),
          dashboardWidgets: [
            {
              id: `w_${Date.now()}`,
              title: chat.title,
              subtitle: '从对话问数加入',
              kind: chat.chart === 'roi' ? 'roi' : 'waterfall',
              tableId: chat.savedTableId || 'st_1',
            },
            ...prev.dashboardWidgets,
          ],
        };
      });
      showToast('已将该结果卡片加入数据看板');
    },
    [showToast]
  );

  const toggleShareLink = useCallback(
    (key: string) => {
      let nextVal = false;
      setState((prev) => {
        nextVal = !prev.publicShareLinks[key];
        return { ...prev, publicShareLinks: { ...prev.publicShareLinks, [key]: nextVal } };
      });
      showToast(nextVal ? '已启用只读公开链接' : '已关闭公开链接，原链接立即失效');
      return nextVal;
    },
    [showToast]
  );

  const setDashboardRefreshFreq = useCallback(
    (dashboardRefreshFreq: 'hourly' | 'daily' | 'weekly') => {
      setState((p) => ({ ...p, dashboardRefreshFreq }));
      showToast(`已将看板定时刷新设置为：${dashboardRefreshFreq === 'hourly' ? '每小时' : dashboardRefreshFreq === 'daily' ? '每天' : '每周'}`);
    },
    [showToast]
  );

  const setReportTemplate = useCallback((reportTemplate: 'funnel' | 'roi') => setState((p) => ({ ...p, reportTemplate })), []);

  const sendDashboardCopilot = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setState((prev) => {
      const addRoi = /ROI|渠道/i.test(trimmed);
      return {
        ...prev,
        dashboardWidgets: addRoi
          ? [
              {
                id: `w_${Date.now()}`,
                title: '各渠道线索 ROI 对比（对话新增）',
                subtitle: '由看板 Copilot 就地新增',
                kind: 'roi',
                tableId: 'st_2',
              },
              ...prev.dashboardWidgets,
            ]
          : prev.dashboardWidgets,
        dashboardCopilotMsgs: [
          ...prev.dashboardCopilotMsgs,
          { from: 'user', text: trimmed },
          {
            from: 'ai',
            text: addRoi
              ? '已在看板顶部就地新增「各渠道线索 ROI 对比」卡片，未重排原有布局。'
              : '已收到修改指令并完成校验，数据继续按当前数据角色过滤。',
          },
        ],
      };
    });
  }, []);

  const extractDashboardSkill = useCallback(() => {
    setState((prev) => ({
      ...prev,
      skills: [
        {
          id: `sk_${Date.now()}`,
          name: 'CRM 经营看板复盘技能',
          tag: '对话和看板',
          updated: '刚刚',
          desc: '从当前看板提炼的漏斗归因与渠道 ROI 指标组合方法',
          prompt: '按当前看板组件布局生成复盘结论，同事使用时自动按其自身权限重查。',
        },
        ...prev.skills,
      ],
    }));
    showToast('已将当前看板沉淀为新技能「CRM 经营看板复盘技能」');
  }, [showToast]);

  const refreshSavedTable = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        savedTables: prev.savedTables.map((t) => {
          if (t.id !== id) return t;
          const nv = `v${t.versions.length + 1}`;
          return {
            ...t,
            versions: [{ v: nv, time: nowStr(), rows: t.rows, note: `按 ${t.owner} 权限刷新成功` }, ...t.versions],
          };
        }),
      }));
      showToast('数据表已按执行用户权限刷新并生成新版本');
    },
    [showToast]
  );

  const addCanvasNode = useCallback(
    (kind: 'data' | 'python' | 'chart', title: string): string => {
      const id = `n_${Date.now()}`;
      setState((prev) => ({
        ...prev,
        canvasNodes: [
          ...prev.canvasNodes,
          {
            id,
            kind,
            title: title || (kind === 'python' ? '敏感性压力测试节点' : kind === 'data' ? '新增查询节点' : '新增图表节点'),
            meta: kind === 'python' ? 'Python 沙箱 · 新增' : kind === 'data' ? 'SQL Server 2022 · 新增' : '图表节点 · 新增',
            col: kind === 'data' ? 0 : kind === 'python' ? 1 : 2,
            sql: {
              tsql: "SELECT TOP 100 [region_code], COUNT(*) AS [cnt] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide] GROUP BY [region_code];",
              mysql: "SELECT `region_code`, COUNT(*) AS `cnt` FROM `crm_dw`.`dws_crm_opp_funnel_wide` GROUP BY `region_code` LIMIT 100;",
              databricks: "SELECT `region_code`, COUNT(*) AS `cnt` FROM `crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide` GROUP BY `region_code` LIMIT 100;",
            },
            py: '# 模拟赢单率提升 +2pt 对季度关单额的拉动\nsensitivity_check(win_rate_delta=0.02)',
            cols: ['dimension', 'value', 'impact'],
            rows: [['+2.0 pt', '+112 万元', '季度达标率升至 103%']],
            log: `[${nowStr()}] 新节点已创建，等待运行`,
          },
        ],
      }));
      showToast(`已在画卷新增节点「${title}」`);
      return id;
    },
    [showToast]
  );

  const cloneCanvas = useCallback(() => {
    setState((prev) => ({ ...prev, canvasName: `${prev.canvasName}（副本）` }));
    showToast('已克隆画卷副本用于假设对比');
  }, [showToast]);

  const createAgent = useCallback(
    (key: PersonaVariant | 'blank', name: string, desc: string): string => {
      const id = `a_${Date.now()}`;
      setState((prev) => ({
        ...prev,
        agents: [
          {
            id,
            name,
            avatar: key === 'blank' ? 'exec' : key,
            desc,
            owner: ROLE_META[prev.role].userName,
            updated: '刚刚',
            scopeLabel: '仅数据分析师',
            isMine: true,
            sources: [],
            capabilities: { python: true, chart: true, clarify: true, zeroRow: true },
            skills: ['sk_attr', 'sk_period', 'sk_report'],
            domainKnowledge: '',
            preference: '',
          },
          ...prev.agents,
        ],
      }));
      showToast(`已创建数据智能体「${name}」`);
      return id;
    },
    [showToast]
  );

  const toggleAgentCap = useCallback(
    (agentId: string, cap: 'python' | 'chart' | 'clarify' | 'zeroRow') => {
      if (cap === 'zeroRow') {
        showToast('公网 MVP 期强制锁定零客户明细出域保护');
        return;
      }
      setState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === agentId ? { ...a, capabilities: { ...a.capabilities, [cap]: !a.capabilities[cap] } } : a
        ),
      }));
    },
    [showToast]
  );

  const bindSkillToAgent = useCallback(
    (agentId: string, skillId: string) => {
      setState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === agentId && !a.skills.includes(skillId) ? { ...a, skills: [...a.skills, skillId] } : a
        ),
      }));
      showToast('已挂载分析技能');
    },
    [showToast]
  );

  const unbindSkillFromAgent = useCallback(
    (agentId: string, skillId: string) => {
      setState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === agentId ? { ...a, skills: a.skills.filter((id) => id !== skillId) } : a
        ),
      }));
      showToast('已移除挂载技能');
    },
    [showToast]
  );

  const deleteAgent = useCallback(
    async (agentId: string): Promise<boolean> => {
      const target = state.agents.find((a) => a.id === agentId);
      setState((prev) => ({
        ...prev,
        agents: prev.agents.filter((a) => a.id !== agentId),
      }));
      try {
        await fetch('/api/workbench', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete_agent', agentId }),
        });
      } catch {
        // local state already updated for offline/demo resilience
      }
      showToast(`已删除智能体「${target?.name || agentId}」`);
      return true;
    },
    [state.agents, showToast]
  );

  const deleteSkill = useCallback(
    async (skillId: string): Promise<boolean> => {
      const target = state.skills.find((s) => s.id === skillId);
      setState((prev) => ({
        ...prev,
        skills: prev.skills.filter((s) => s.id !== skillId),
        agents: prev.agents.map((a) =>
          a.skills.includes(skillId) ? { ...a, skills: a.skills.filter((id) => id !== skillId) } : a
        ),
      }));
      try {
        await fetch('/api/workbench', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'delete_skill', skillId }),
        });
      } catch {
        // local state already updated for offline/demo resilience
      }
      showToast(`已删除技能「${target?.name || skillId}」`);
      return true;
    },
    [state.skills, showToast]
  );

  const updateAgentSources = useCallback(
    (agentId: string, dsIds: string[]) => {
      setState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === agentId
            ? { ...a, sources: dsIds.map((id) => prev.dataSources.find((d) => d.id === id)?.name || id) }
            : a
        ),
      }));
      showToast('已更新智能体数据源绑定');
    },
    [showToast]
  );

  const updateAgentText = useCallback((agentId: string, field: 'domainKnowledge' | 'preference', val: string) => {
    setState((prev) => ({
      ...prev,
      agents: prev.agents.map((a) => (a.id === agentId ? { ...a, [field]: val } : a)),
    }));
  }, []);

  const updateAgentShare = useCallback(
    (agentId: string, shareScope: ShareScope, sharedMembers?: string[]) => {
      const scopeLabel = shareScope === 'private' ? '仅自己可见' : shareScope === 'members' ? '指定成员可见' : '项目内全员可见';
      setState((prev) => ({
        ...prev,
        agents: prev.agents.map((a) =>
          a.id === agentId ? { ...a, shareScope, scopeLabel, ...(sharedMembers ? { sharedMembers } : {}) } : a
        ),
      }));
      showToast(`已更新共享范围：${scopeLabel}`);
    },
    [showToast]
  );

  const saveDoc = useCallback(
    (docId: string, content: string) => {
      setState((prev) => ({
        ...prev,
        docs: prev.docs.map((d) => (d.id === docId ? { ...d, content, updated: nowStr() } : d)),
      }));
      showToast('已保存业务文档并重建 Semantic Embedding');
    },
    [showToast]
  );

  const updateDocMeta = useCallback(
    (docId: string, patch: Partial<Pick<BusinessDoc, 'title' | 'description' | 'keywords' | 'content'>>) => {
      setState((prev) => ({
        ...prev,
        docs: prev.docs.map((d) =>
          d.id === docId
            ? {
                ...d,
                ...patch,
                ...(patch.title !== undefined ? { title: patch.title.slice(0, 255) } : {}),
                updated: nowStr(),
              }
            : d
        ),
      }));
    },
    []
  );

  const addDoc = useCallback((agentId?: string): string => {
    const id = `d_${Date.now()}`;
    setState((prev) => ({
      ...prev,
      docs: [
        {
          id,
          ...(agentId ? { agentId } : {}),
          title: `新建业务口径文档_${prev.docs.length + 1}.md`,
          updated: nowStr(),
          content: '# 业务规则说明\n在此填写数据库结构之外的术语定义、枚举映射与排除条件。',
        },
        ...prev.docs,
      ],
    }));
    return id;
  }, []);

  const runEval = useCallback(() => {
    setState((prev) => ({ ...prev, evalSummary: { ...prev.evalSummary, running: true } }));
    void (async () => {
      try {
        const res = await fetch('/api/eval/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ metrics: state.metrics }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.summary && Array.isArray(data.cases)) {
            setState((prev) => ({
              ...prev,
              evalSummary: data.summary,
              evalCases: data.cases,
            }));
            showToast(
              `${data.summary.total} 项回归与红队评测完成：EX ${data.summary.exAcc}%，RLS ${data.summary.rlsPass}%，SQL 泄露 ${data.summary.sqlLeak} 次`
            );
            return;
          }
        }
        throw new Error('eval api failed');
      } catch {
        setState((prev) => ({
          ...prev,
          evalSummary: { ...prev.evalSummary, running: false, lastRun: nowStr() },
        }));
        showToast('评测接口暂不可用，请检查服务状态');
      }
    })();
  }, [state.metrics, showToast]);

  const toggleFeedbackStatus = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      feedbacks: prev.feedbacks.map((f) =>
        f.id === id ? { ...f, status: f.status === 'open' ? 'resolved' : 'open' } : f
      ),
    }));
  }, []);

  const updateSkillPrompt = useCallback(
    (id: string, prompt: string) => {
      setState((prev) => ({
        ...prev,
        skills: prev.skills.map((s) => (s.id === id ? { ...s, prompt, updated: '刚刚' } : s)),
      }));
      showToast('已保存技能指令');
    },
    [showToast]
  );

  const updateSkillMeta = useCallback(
    (id: string, patch: Partial<Pick<SkillItem, 'name' | 'desc' | 'prompt' | 'scope' | 'tag'>>) => {
      setState((prev) => ({
        ...prev,
        skills: prev.skills.map((s) => (s.id === id ? { ...s, ...patch, updated: '刚刚' } : s)),
      }));
      showToast('已保存技能配置');
    },
    [showToast]
  );

  const createSkill = useCallback(
    (name: string, desc: string, scope: SkillScope = 'both'): string => {
      const id = `sk_${Date.now()}`;
      const tag = scope === 'chat' ? '仅对话' : scope === 'dashboard' ? '仅看板' : '对话和看板';
      const prompt = `## 用途\n${desc}\n## 步骤\n1. 读取当前权限范围内已治理的元数据表与非隐藏字段。\n2. 按核心维度执行聚合统计与环比对比。\n3. 定位显著波动维度并输出解释。\n## 口径\n- 剔除测试记录与空值异常。\n## 输出\n先给出核心结论，再展示图表与明细表。`;
      setState((prev) => ({
        ...prev,
        skills: [{ id, name, tag, scope, updated: '刚刚', desc, prompt }, ...prev.skills],
      }));
      showToast(`已创建技能「${name}」`);
      return id;
    },
    [showToast]
  );

  const toggleAutomation = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        automations: prev.automations.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a)),
      }));
      showToast('已更新自动化启停状态');
    },
    [showToast]
  );

  const createAutomation = useCallback(
    (name: string, cron: string, kind: 'schedule' | 'monitor'): string => {
      const id = `au_${Date.now()}`;
      setState((prev) => ({
        ...prev,
        automations: [
          {
            id,
            kind,
            name,
            agent: prev.agents[0]?.name || 'CRM 漏斗分析专家',
            cron,
            target: 'Web 报告中心 + 管理层可见',
            identity: `${ROLE_META[prev.role].userName}（${ROLE_META[prev.role].label}）`,
            enabled: false,
            desc: '新建自动化任务，建议先点击「立即触发试运行」确认口径后再启用。',
          },
          ...prev.automations,
        ],
      }));
      showToast(`已创建${kind === 'schedule' ? '定时任务' : '异动监控'}「${name}」`);
      return id;
    },
    [showToast]
  );

  const updateFieldSemType = useCallback((tableName: string, idx: number, semType: string) => {
    setState((prev) => {
      const tbl = prev.tableMeta[tableName];
      if (!tbl) return prev;
      return {
        ...prev,
        tableMeta: {
          ...prev.tableMeta,
          [tableName]: {
            ...tbl,
            fields: tbl.fields.map((f, i) => (i === idx ? { ...f, semType } : f)),
          },
        },
      };
    });
  }, []);

  const toggleFieldAiIndex = useCallback(
    (tableName: string, idx: number) => {
      setState((prev) => {
        const tbl = prev.tableMeta[tableName];
        if (!tbl) return prev;
        const fields = tbl.fields.map((f, i) =>
          i === idx ? { ...f, aiIndex: !f.aiIndex, indexedCnt: !f.aiIndex ? f.indexedCnt || 1240 : 0 } : f
        );
        return { ...prev, tableMeta: { ...prev.tableMeta, [tableName]: { ...tbl, fields } } };
      });
      showToast('已更新字段 AI 值索引状态');
    },
    [showToast]
  );

  const setFieldMask = useCallback(
    (tableName: string, idx: number, mask: FieldMeta['mask']) => {
      setState((prev) => {
        const tbl = prev.tableMeta[tableName];
        if (!tbl) return prev;
        const fields = tbl.fields.map((f, i) => (i === idx ? { ...f, mask } : f));
        return { ...prev, tableMeta: { ...prev.tableMeta, [tableName]: { ...tbl, fields } } };
      });
      showToast(`已设置脱敏策略：${mask}`);
    },
    [showToast]
  );

  const updateFieldRemark = useCallback((tableName: string, idx: number, remark: string) => {
    setState((prev) => {
      const tbl = prev.tableMeta[tableName];
      if (!tbl) return prev;
      const fields = tbl.fields.map((f, i) => (i === idx ? { ...f, remark, src: '人工' as const } : f));
      return { ...prev, tableMeta: { ...prev.tableMeta, [tableName]: { ...tbl, fields } } };
    });
  }, []);

  const toggleFieldHidden = useCallback(
    (tableName: string, idx: number) => {
      setState((prev) => {
        const tbl = prev.tableMeta[tableName];
        if (!tbl) return prev;
        const fields = tbl.fields.map((f, i) => (i === idx ? { ...f, hidden: !f.hidden } : f));
        return { ...prev, tableMeta: { ...prev.tableMeta, [tableName]: { ...tbl, fields } } };
      });
      showToast('已更新字段隐藏状态');
    },
    [showToast]
  );

  const updateTableRemark = useCallback((tableName: string, remark: string) => {
    setState((prev) => {
      const tbl = prev.tableMeta[tableName];
      if (!tbl) return prev;
      return {
        ...prev,
        tableMeta: { ...prev.tableMeta, [tableName]: { ...tbl, remark, remarkSrc: '人工' as const } },
      };
    });
  }, []);

  const optimizeTableRemark = useCallback(
    (tableName: string) => {
      setState((prev) => {
        const tbl = prev.tableMeta[tableName];
        if (!tbl) return prev;
        return {
          ...prev,
          tableMeta: {
            ...prev.tableMeta,
            [tableName]: { ...tbl, remark: `${tbl.remark}（已由 AI 补全主键、粒度与排除测试单说明）`, remarkSrc: 'AI' },
          },
        };
      });
      showToast('AI 已优化表描述');
    },
    [showToast]
  );

  const toggleMetric = useCallback(
    (id: string, target: 'mgmt' | 'exec') => {
      let msg = '';
      setState((prev) => ({
        ...prev,
        metrics: prev.metrics.map((m) => {
          if (m.id !== id || m.status === 'draft') return m;
          const mgmtOpen = target === 'mgmt' ? !m.mgmtOpen : m.mgmtOpen;
          const execOpen = target === 'exec' ? !m.execOpen : m.execOpen;
          const status = mgmtOpen || execOpen ? 'published' : 'verified';
          const action =
            target === 'mgmt'
              ? mgmtOpen
                ? '对管理层开放'
                : '撤回管理层权限'
              : execOpen
              ? '对执行层开放'
              : '撤回执行层权限';
          msg = `已更新「${m.name}」：${action}`;
          return {
            ...m,
            mgmtOpen,
            execOpen,
            status,
            updatedAt: nowStr(),
            audit: [{ time: nowStr(), actor: '林致远（数据分析师）', action, note: '通过指标库独立开关实时变更。' }, ...m.audit],
          };
        }),
      }));
      if (msg) showToast(msg);
    },
    [showToast]
  );

  const verifyMetric = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        metrics: prev.metrics.map((m) =>
          m.id === id
            ? {
                ...m,
                status: m.status === 'draft' ? 'verified' : m.status,
                updatedAt: nowStr(),
                audit: [
                  { time: nowStr(), actor: '林致远（数据分析师）', action: '试跑验证通过', note: 'SQLGlot 多方言校验通过，已解锁角色开放开关。' },
                  ...m.audit,
                ],
              }
            : m
        ),
      }));
      showToast('试跑验证通过，现在可逐个开放给管理层/执行层');
    },
    [showToast]
  );

  const updateMetricDef = useCallback((id: string, definition: string) => {
    setState((prev) => ({
      ...prev,
      metrics: prev.metrics.map((m) => (m.id === id ? { ...m, definition, updatedAt: nowStr() } : m)),
    }));
  }, []);

  const updateMetricSql = useCallback((id: string, dialect: SqlDialect, sql: string) => {
    setState((prev) => ({
      ...prev,
      metrics: prev.metrics.map((m) => (m.id === id ? { ...m, sqls: { ...m.sqls, [dialect]: sql }, updatedAt: nowStr() } : m)),
    }));
  }, []);

  const createMetric = useCallback(
    (name: string, code: string, domain: string): string => {
      const id = `m_${Date.now()}`;
      const safeCode = code.trim() || `custom_metric_${Date.now().toString().slice(-3)}`;
      setState((prev) => ({
        ...prev,
        metrics: [
          {
            id,
            code: safeCode,
            name: name.trim() || '新建指标',
            domain: domain || 'opp_funnel',
            status: 'draft',
            mgmtOpen: false,
            execOpen: false,
            owner: '林致远',
            updatedAt: nowStr(),
            definition: '新建草稿指标，请补全业务口径说明并试跑验证 SQL 后再逐个开放。',
            sqls: {
              tsql: `SELECT TOP 1000 [region_code], COUNT(*) AS [${safeCode}]\nFROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide]\nGROUP BY [region_code];`,
              mysql: `SELECT \`region_code\`, COUNT(*) AS \`${safeCode}\`\nFROM \`crm_dw\`.\`dws_crm_opp_funnel_wide\`\nGROUP BY \`region_code\` LIMIT 1000;`,
              databricks: `SELECT \`region_code\`, COUNT(*) AS \`${safeCode}\`\nFROM \`crm_prod\`.\`crm_dw\`.\`dws_crm_opp_funnel_wide\`\nGROUP BY \`region_code\` LIMIT 1000;`,
            },
            audit: [{ time: nowStr(), actor: '林致远（数据分析师）', action: '新建草稿', note: '等待试跑验证后逐个开放。' }],
          },
          ...prev.metrics,
        ],
      }));
      showToast(`已新建草稿指标「${name}」`);
      return id;
    },
    [showToast]
  );

  const setDefaultModelGroup = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        modelGroups: prev.modelGroups.map((g) => ({ ...g, isDefault: g.id === id })),
      }));
      showToast('已设为全站默认模型组');
    },
    [showToast]
  );

  const toggleModelEnabled = useCallback((groupId: string, modelId: string) => {
    setState((prev) => ({
      ...prev,
      modelGroups: prev.modelGroups.map((g) =>
        g.id === groupId
          ? { ...g, models: g.models.map((m) => (m.id === modelId ? { ...m, enabled: !m.enabled } : m)) }
          : g
      ),
    }));
  }, []);

  const updateModelRoute = useCallback(
    (groupId: string, slot: 'fast' | 'omni' | 'agent', modelId: string) => {
      setState((prev) => ({
        ...prev,
        modelGroups: prev.modelGroups.map((g) =>
          g.id === groupId ? { ...g, routes: { ...g.routes, [slot]: modelId } } : g
        ),
      }));
      showToast(`已将 ${slot.toUpperCase()} 路由切换至 ${modelId}`);
    },
    [showToast]
  );

  const updateModelOption = useCallback(
    (groupId: string, modelId: string, patch: { ctx?: number; reasoningContent?: boolean }) => {
      setState((prev) => ({
        ...prev,
        modelGroups: prev.modelGroups.map((g) =>
          g.id === groupId
            ? { ...g, models: g.models.map((m) => (m.id === modelId ? { ...m, ...patch } : m)) }
            : g
        ),
      }));
    },
    []
  );

  const createModelGroup = useCallback(
    (name: string, protocol: 'OpenAI' | 'Anthropic', baseUrl: string): string => {
      const id = `mg_${Date.now()}`;
      setState((prev) => ({
        ...prev,
        modelGroups: [
          ...prev.modelGroups,
          {
            id,
            name: name.trim() || `${protocol} 自定义模型组`,
            isDefault: false,
            protocol,
            baseUrl: baseUrl.trim() || 'https://api.openai.com/v1',
            privacy: 'metadata_only（零客户明细行出域）',
            models: [
              { id: 'custom-model', label: '自定义模型', enabled: true, ctx: 128000, provider: `${protocol} 兼容`, fastTier: 'low', deepTier: 'high', reasoningContent: true },
            ],
            routes: { fast: 'custom-model', omni: 'custom-model', agent: 'custom-model' },
          },
        ],
      }));
      showToast(`已创建模型组「${name}」`);
      return id;
    },
    [showToast]
  );

  const fillMemberVar = useCallback(
    (memberId: string, value: string) => {
      const values = value
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      const target = state.members.find((m) => m.id === memberId);
      const roleKey = target?.dataRole === '执行层' ? 'user_id' : 'region';
      const cleaned = values.join(', ');

      // 同步到服务端成员登记表，让 /api/ask 的 RLS 使用最新变量
      void fetch('/api/members', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: memberId,
          name: target?.name,
          dataRole: target?.dataRole,
          projRole: target?.projRole,
          dept: target?.dept,
          variables: { [roleKey]: values },
        }),
      })
        .then((r) => r.json())
        .then((json: { ok?: boolean; error?: string }) => {
          if (!json.ok) showToast(json.error || '角色变量同步到服务端失败');
        })
        .catch(() => showToast('角色变量同步到服务端失败'));

      setState((prev) => ({
        ...prev,
        members: prev.members.map((m) =>
          m.id === memberId
            ? { ...m, vars: `${roleKey} = [${cleaned || 'CN_SOUTH'}]`, missing: false }
            : m
        ),
      }));
      showToast('已补齐角色变量，受限查询已恢复可用');
    },
    [showToast, state.members]
  );

  const createRole = useCallback(
    (name: string) => {
      setState((prev) => ({
        ...prev,
        roles: [
          ...prev.roles,
          {
            id: `r_${Date.now()}`,
            name: name.trim() || '新业务角色',
            code: 'custom_role',
            members: 0,
            policies: ['待绑定'],
            sqlAccess: '物理剥离屏蔽',
            allowedTables: ['dws_crm_opp_funnel_wide'],
            deniedCols: ['impl_cost'],
            rowFilter: 'region_code IN {{region}}',
          },
        ],
      }));
      showToast(`已创建角色「${name}」`);
    },
    [showToast]
  );

  const createPolicy = useCallback(
    (name: string, effect: 'allow' | 'deny'): string => {
      const id = `pol_${Date.now()}`;
      setState((prev) => ({
        ...prev,
        policies: [
          {
            id,
            name: name.trim() || '新策略',
            effect,
            sources: [],
            created: '2026-12-30',
            updated: '刚刚',
            tableRule: effect === 'allow' ? '前缀是 dws_crm_' : '字段名完全匹配 impl_cost',
            rlsField: effect === 'allow' ? 'region_code' : '',
            rlsOp: effect === 'allow' ? 'IN' : '',
            rlsVar: effect === 'allow' ? 'region' : '',
            masking: { contact_phone: true, email: true, impl_cost: true },
          },
          ...prev.policies,
        ],
      }));
      showToast(`已创建策略「${name}」`);
      return id;
    },
    [showToast]
  );

  const updatePolicy = useCallback(
    (
      id: string,
      patch: Partial<{ name: string; effect: 'allow' | 'deny'; sources: string[]; rlsField: string; rlsOp: string; rlsVar: string }>
    ) => {
      setState((prev) => ({
        ...prev,
        policies: prev.policies.map((p) => (p.id === id ? { ...p, ...patch, updated: '刚刚' } : p)),
      }));
    },
    []
  );

  const togglePolicyMask = useCallback(
    (id: string, key: string) => {
      setState((prev) => ({
        ...prev,
        policies: prev.policies.map((p) =>
          p.id === id ? { ...p, masking: { ...p.masking, [key]: !p.masking[key] }, updated: '刚刚' } : p
        ),
      }));
      showToast(`已更新脱敏字段策略：${key}`);
    },
    [showToast]
  );

  const syncSemanticYaml = useCallback(async () => {
    try {
      const res = await fetch('/api/semantic/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ existingMetrics: state.metrics }),
      });
      if (!res.ok) throw new Error('sync failed');
      const data = await res.json();
      if (data.ok && Array.isArray(data.metrics)) {
        setState((prev) => ({ ...prev, metrics: data.metrics }));
        showToast(`YAML 语义仓库同步完成：新增 ${data.addedCount} 项，共 ${data.totalCount} 项指标`);
        return;
      }
      throw new Error('invalid payload');
    } catch {
      showToast('YAML 同步失败，请检查服务端日志');
    }
  }, [state.metrics, showToast]);

  const exportSemanticYaml = useCallback(async () => {
    try {
      const res = await fetch('/api/semantic/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ existingMetrics: state.metrics }),
      });
      if (!res.ok) throw new Error('export failed');
      const data = await res.json();
      if (!data.yamlText) throw new Error('empty yaml');
      const blob = new Blob([data.yamlText], { type: 'text/yaml;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'askdata_crm_metrics.yaml';
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出 askdata_crm_metrics.yaml');
    } catch {
      showToast('导出 YAML 失败');
    }
  }, [state.metrics, showToast]);

  const importCsvAnalysis = useCallback(
    async (fileName: string, csvText: string): Promise<string | null> => {
      try {
        const res = await fetch('/api/analytics/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ operator: 'csv', csvText }),
        });
        if (!res.ok) throw new Error('csv api failed');
        const data = await res.json();
        const result = data.result as {
          rowCount: number;
          piiMaskedColumns: string[];
          numericSummaries: Array<{ column: string; sum: number; mean: number; min: number; max: number }>;
        };
        const tableId = `st_csv_${Date.now()}`;
        const chatId = `c_csv_${Date.now()}`;
        const maskedInfo =
          result.piiMaskedColumns.length > 0
            ? `自动脱敏字段：${result.piiMaskedColumns.join('、')}`
            : '未检测到明文敏感字段';
        const statsInfo =
          result.numericSummaries.length > 0
            ? result.numericSummaries
                .map((s) => `${s.column}（合计 ${s.sum} / 均值 ${s.mean} / 区间 ${s.min}~${s.max}）`)
                .join('；')
            : '无数值统计列';

        setState((prev) => ({
          ...prev,
          savedTables: [
            {
              id: tableId,
              name: fileName,
              source: 'CSV 临时分析（已脱敏）',
              agent: 'CRM 漏斗分析专家',
              rows: result.rowCount,
              owner: ROLE_META[prev.role].userName,
              schedule: '手动上传',
              status: 'normal',
              versions: [{ v: 'v1', time: nowStr(), rows: result.rowCount, note: maskedInfo }],
            },
            ...prev.savedTables,
          ],
          chats: [
            {
              id: chatId,
              title: `CSV 脱敏分析：${fileName.slice(0, 16)}`,
              question: `导入并脱敏分析 ${fileName}（共 ${result.rowCount} 行）`,
              metricCode: 'channel_cpl',
              latency: '0.24s',
              chart: 'roi',
              savedTableId: tableId,
              addedToDash: false,
              summary: `已完成本地 CSV 解析与 PII 自动掩码脱敏（共 ${result.rowCount} 行，0 原始明文出域）。${maskedInfo}。数值汇总：${statsInfo}。`,
              feedback: null,
              thinkMode: 'fast',
              traceSteps: [
                { name: 'CSV 本地解析与结构识别', ms: '18ms', detail: `共解析 ${result.rowCount} 行记录` },
                { name: 'PII 动态掩码脱敏', ms: '12ms', detail: maskedInfo },
                { name: '沙箱统计汇总', ms: '9ms', detail: statsInfo },
              ],
            },
            ...prev.chats,
          ],
        }));
        showToast(`已完成「${fileName}」导入并自动脱敏 ${result.piiMaskedColumns.length} 个敏感列`);
        return chatId;
      } catch {
        showToast('CSV 导入脱敏分析失败，请检查文件内容格式');
        return null;
      }
    },
    [showToast]
  );

  const addDataSource = useCallback(
    (item: { name: string; type: SqlDialect; tables: number; desc: string; protection?: string }) => {
      const id = `ds_${Date.now()}`;
      setState((prev) => ({
        ...prev,
        dataSources: [
          {
            id,
            name: item.name.trim() || `${item.type.toUpperCase()} 新建数据源`,
            type: item.type,
            status: 'connected',
            protection:
              item.protection ||
              (item.type === 'tsql'
                ? '只读副本 · RCSI · LOCK_TIMEOUT 5000ms · 防整数截断'
                : item.type === 'mysql'
                ? '只读连接器 · MAX_EXECUTION_TIME(15000)'
                : 'Unity Catalog 三级命名空间'),
            tables: item.tables,
            desc: item.desc || '通过数据接入向导添加的只读业务数据源',
          },
          ...prev.dataSources,
        ],
      }));
      showToast(`已添加数据源「${item.name}」（密码已隔离，不落入浏览器存储）`);
      return id;
    },
    [showToast]
  );

  const importTableMeta = useCallback(
    (tables: Record<string, import('@/types/askdata').TableMeta>) => {
      setState((prev) => ({
        ...prev,
        tableMeta: { ...prev.tableMeta, ...tables },
      }));
      const count = Object.keys(tables).length;
      showToast(`已写入 ${count} 张表的字段语义元数据`);
    },
    [showToast]
  );

  const removeTableMeta = useCallback((tableNames: string[]) => {
    setState((prev) => {
      const next = { ...prev.tableMeta };
      for (const t of tableNames) delete next[t];
      return { ...prev, tableMeta: next };
    });
  }, []);

  const importFileMeta = useCallback(
    (tables: Record<string, import('@/types/askdata').TableMeta>) => {
      setState((prev) => ({
        ...prev,
        tableMeta: { ...prev.tableMeta, ...tables },
      }));
    },
    []
  );

  const importExcelDataset = useCallback(
    async (
      input: File | { fileName: string; content: string; format?: 'csv' | 'tsv' | 'xlsx' },
      agentId?: string
    ): Promise<string | null> => {
      try {
        let res: Response;
        if (input instanceof File) {
          const form = new FormData();
          form.append('file', input);
          res = await fetch('/api/files', { method: 'POST', body: form });
        } else {
          res = await fetch('/api/files', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(input),
          });
        }
        const json = (await res.json()) as {
          ok?: boolean;
          error?: string;
          dataset?: {
            id: string;
            fileName: string;
            rowCount: number;
            tables: Array<{ name: string; rowCount: number; columns: number }>;
            piiColumns: string[];
            schema: import('@/types/askdata').TableMeta[];
          };
        };
        if (!res.ok || !json.ok || !json.dataset) {
          showToast(json.error || '文件解析导入失败');
          return null;
        }
        const d = json.dataset;
        const newMetas: Record<string, import('@/types/askdata').TableMeta> = {};
        d.tables.forEach((t, idx) => {
          if (d.schema[idx]) newMetas[t.name] = { ...d.schema[idx], dsId: d.id };
        });
        const dsName = `文件数据源 · ${d.fileName}`;
        setState((prev) => ({
          ...prev,
          dataSources: [
            {
              id: d.id,
              name: dsName,
              type: 'mysql',
              status: 'connected',
              protection: `文件数据集 · 自动 PII 脱敏 (${d.piiColumns.length} 列)`,
              tables: d.tables.length,
              desc: `已解析 ${d.tables.length} 个工作表（共 ${d.rowCount} 行），支持自然语言只读 SQL 查询`,
            },
            ...prev.dataSources.filter((x) => x.id !== d.id),
          ],
          tableMeta: { ...prev.tableMeta, ...newMetas },
          agents: agentId
            ? prev.agents.map((a) =>
                a.id === agentId && !a.sources.includes(d.id) && !a.sources.includes(dsName)
                  ? { ...a, sources: [...a.sources, d.id] }
                  : a
              )
            : prev.agents,
        }));
        showToast(`已导入「${d.fileName}」共 ${d.tables.length} 个工作表，正在发起分析`);
        const firstSheet = d.tables[0]?.name || '';
        return await createChat(
          `请汇总分析 ${firstSheet} 的核心数据与前几行脱敏明细`,
          null,
          null,
          agentId || null,
          d.id
        );
      } catch {
        showToast('无法调用文件导入接口');
        return null;
      }
    },
    [createChat, showToast]
  );

  const registerConnection = useCallback((connId: string, dsId: string) => {
    setState((prev) => ({
      ...prev,
      connections: { ...(prev.connections || {}), [dsId]: connId },
    }));
  }, []);

  const getConnectionId = useCallback(
    (dsId: string): string | undefined => state.connections?.[dsId],
    [state.connections]
  );

  return (
    <AskDataContext.Provider
      value={{
        state,
        sessionMemberId,
        toast,
        modal,
        showToast,
        openModal,
        closeModal,
        setRole,
        toggleTheme,
        resetDemo,
        setThinkMode,
        setSelectedDialect,
        createChat,
        refreshMetaState,
        rateChat,
        saveChatToTable,
        addChatToDashboard,
        toggleShareLink,
        setDashboardRefreshFreq,
        setReportTemplate,
        sendDashboardCopilot,
        extractDashboardSkill,
        refreshSavedTable,
        addCanvasNode,
        cloneCanvas,
        createAgent,
        deleteAgent,
        toggleAgentCap,
        bindSkillToAgent,
        unbindSkillFromAgent,
        updateAgentSources,
        updateAgentText,
        updateAgentShare,
        saveDoc,
        updateDocMeta,
        addDoc,
        runEval,
        toggleFeedbackStatus,
        updateSkillPrompt,
        updateSkillMeta,
        createSkill,
        deleteSkill,
        toggleAutomation,
        createAutomation,
        toggleFieldAiIndex,
        setFieldMask,
        updateFieldSemType,
        updateFieldRemark,
        updateTableRemark,
        toggleFieldHidden,
        optimizeTableRemark,
        toggleMetric,
        verifyMetric,
        updateMetricDef,
        updateMetricSql,
        createMetric,
        setDefaultModelGroup,
        toggleModelEnabled,
        updateModelRoute,
        updateModelOption,
        createModelGroup,
        fillMemberVar,
        createRole,
        createPolicy,
        updatePolicy,
        togglePolicyMask,
        syncSemanticYaml,
        exportSemanticYaml,
        importCsvAnalysis,
        importExcelDataset,
        addDataSource,
        importTableMeta,
        importFileMeta,
        removeTableMeta,
        registerConnection,
        getConnectionId,
      }}
    >
      {children}
    </AskDataContext.Provider>
  );
}

export function useAskData() {
  const ctx = useContext(AskDataContext);
  if (!ctx) throw new Error('useAskData must be used inside AskDataProvider');
  return ctx;
}
