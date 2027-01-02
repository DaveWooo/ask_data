import type { AgentTemplate, AskDataState, MetricItem, Role } from '@/types/askdata';

export const ROLE_META: Record<
  Role,
  { label: string; short: string; varHint: string; scope: string; userName: string; userInitial: string }
> = {
  execution: {
    label: '执行层',
    short: '执行层',
    varHint: '执行层 [user_id = u_1028]',
    scope: '本人/团队 RLS · 无 SQL',
    userName: '李晨',
    userInitial: '李',
  },
  management: {
    label: '管理层',
    short: '管理层',
    varHint: '管理层 [region = CN_EAST]',
    scope: '华东大区 RLS · 无 SQL',
    userName: '王总监',
    userInitial: '王',
  },
  analyst: {
    label: '数据分析师',
    short: '分析师',
    varHint: '全部数据 [含 SQL 调试]',
    scope: '全量指标 + SQL 调试',
    userName: '林致远',
    userInitial: '林',
  },
};

export const AGENT_TEMPLATES: AgentTemplate[] = [
  { key: 'funnel', name: 'CRM 漏斗分析专家', desc: '专注销售漏斗转化与商机停滞分析，快速定位赢单瓶颈与机会' },
  { key: 'roi', name: '线索渠道 ROI 助手', desc: '实时监控各投放渠道有效线索成本与转化率，优化市场预算' },
  { key: 'finance', name: '财务毛利分析师', desc: '深入核算签约额、回款与实施毛利，识别折扣与坏账风险' },
  { key: 'market', name: '市场洞察分析师', desc: '追踪行业线索动态与竞品输单原因，发现高潜细分市场' },
  { key: 'ops', name: '销售跟进督办官', desc: '扫描超过 14 天未跟进的高意向商机，督促销售及时推进' },
  { key: 'growth', name: '客户留存增长师', desc: '追踪客户续约、增购与净收入留存率（NDR），挖掘复购机会' },
  { key: 'exec', name: '高管数据助手', desc: '为管理层提供一键式周/月经营汇总与归因摘要，辅助快速决策' },
  { key: 'alert', name: '经营红黄灯分析师', desc: '为各业务大区设置红黄灯预警阈值，自动追踪指标健康度' },
  { key: 'quality', name: '数据质量守护者', desc: '主动监控宽表刷新延迟、空值率与口径一致性，确保答案可信' },
];

export function isMetricVisibleToRole(metric: MetricItem | undefined, role: Role): boolean {
  if (!metric) return false;
  if (role === 'analyst') return true;
  if (role === 'management') return metric.status === 'published' && metric.mgmtOpen;
  return metric.status === 'published' && metric.execOpen;
}

export function getOpenMetricsForRole(metrics: MetricItem[], role: Role): MetricItem[] {
  return metrics.filter((m) => isMetricVisibleToRole(m, role));
}

export const INITIAL_STATE: AskDataState = {
  role: 'analyst',
  theme: 'light',
  thinkMode: 'fast',
  selectedDialect: 'tsql',
  publicShareLinks: { c_winrate: false, dash_main: false },
  dashboardRefreshFreq: 'daily',
  reportTemplate: 'funnel',
  dashboardWidgets: [
    {
      id: 'w_wf',
      title: 'Adtributor 多维贡献度瀑布图',
      subtitle: '解释赢单率 -4.2 pt 波动来源',
      kind: 'waterfall',
      tableId: 'st_1',
    },
    {
      id: 'w_fn',
      title: '销售漏斗阶段转化与瓶颈',
      subtitle: '瓶颈：商务谈判 (-4.8 pt)',
      kind: 'funnel',
      tableId: 'st_1',
    },
    {
      id: 'w_fc',
      title: '未来 4 周商机收入趋势预测',
      subtitle: '80% 置信区间（Python 沙箱）',
      kind: 'forecast',
      tableId: 'st_2',
    },
    {
      id: 'w_ac',
      title: '可执行行动建议',
      subtitle: '数字严格绑定沙箱 JSON',
      kind: 'actions',
      tableId: 'st_1',
    },
  ],
  dashboardCopilotMsgs: [
    {
      from: 'ai',
      text: '已进入对话搭建模式。您可以说「新增一个各渠道线索 ROI 对比卡片」，或点击任意卡片右上角的「引用到对话」。',
    },
  ],
  savedTables: [
    {
      id: 'st_1',
      name: '华东大区近6个月赢单率汇总',
      source: 'SQL Server 2022',
      agent: 'CRM 漏斗分析专家',
      rows: 6,
      owner: '林致远',
      schedule: '每天 08:30',
      status: 'normal',
      versions: [
        { v: 'v3', time: '2026-12-29 08:30', rows: 6, note: '定时刷新成功' },
        { v: 'v2', time: '2026-12-28 08:30', rows: 6, note: '定时刷新成功' },
        { v: 'v1', time: '2026-12-27 11:20', rows: 6, note: '从对话保存到 Tables' },
      ],
    },
    {
      id: 'st_2',
      name: '各渠道近30天线索与ROI明细',
      source: 'MySQL 8.0',
      agent: '线索渠道 ROI 助手',
      rows: 5,
      owner: '陈思琪',
      schedule: '每周一 09:00',
      status: 'normal',
      versions: [
        { v: 'v2', time: '2026-12-28 09:00', rows: 5, note: '定时刷新成功' },
        { v: 'v1', time: '2026-12-21 15:10', rows: 5, note: '手动创建' },
      ],
    },
  ],
  canvasName: '华东11月赢单率下跌 -4.2% 根因拆解',
  canvasNodes: [
    {
      id: 'n_sql1',
      kind: 'data',
      title: '拉取 10-11 月商机漏斗宽表',
      meta: 'SQL Server 2022 · 142 行',
      col: 0,
      sql: {
        tsql: "SELECT TOP 1000 [channel_name], [team_name], [stage_code], [close_date], [annual_contract_value]\nFROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide]\nWHERE [is_test] = 0 AND [region_code] = 'CN_EAST'\n  AND [close_date] >= '2026-10-01';",
        mysql:
          "SELECT `channel_name`, `team_name`, `stage_code`, `close_date`, `annual_contract_value`\nFROM `crm_dw`.`dws_crm_opp_funnel_wide`\nWHERE `is_test` = 0 AND `region_code` = 'CN_EAST'\n  AND `close_date` >= '2026-10-01' LIMIT 1000;",
        databricks:
          "SELECT `channel_name`, `team_name`, `stage_code`, `close_date`, `annual_contract_value`\nFROM `crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide`\nWHERE `is_test` = 0 AND `region_code` = 'CN_EAST'\n  AND `close_date` >= '2026-10-01' LIMIT 1000;",
      },
      py: "# 数据节点通过 SQLGlot 只读查询产出本地 DataFrame\ndf_opp = query_result_to_df('n_sql1')",
      cols: ['channel_name', 'team_name', 'stage_code', 'close_date', 'annual_contract_value'],
      rows: [
        ['信息流投放', '直销二部', '6 (已输单)', '2026-11-18', '185,000'],
        ['老客转介绍', '直销一部', '5 (已赢单)', '2026-11-22', '420,000'],
        ['行业峰会', '大客户部', '5 (已赢单)', '2026-11-25', '680,000'],
      ],
      log: '[11:02:01] SQLGlot AST 只读校验通过\n[11:02:01] RLS 注入: region_code = CN_EAST\n[11:02:02] SQL Server 2022 执行完成 (1.12s, 142 行)',
    },
    {
      id: 'n_py',
      kind: 'python',
      title: 'Adtributor 渠道与团队贡献度分解',
      meta: 'Python 沙箱 · Mix-Rate 算法',
      col: 1,
      sql: {
        tsql: '-- 本节点在本地隔离 Python 沙箱计算（无 SQL 执行）',
        mysql: '-- 本节点在本地隔离 Python 沙箱计算（无 SQL 执行）',
        databricks: '-- 本节点在本地隔离 Python 沙箱计算（无 SQL 执行）',
      },
      py: "from askdata_ops import decompose_metric_change\n\n# 拆解结构变化 (Mix Shift) 与自身转化率变化 (Rate Change)\nres = decompose_metric_change(\n    df=df_opp,\n    metric_col='is_won',\n    period_a='2026-10',\n    period_b='2026-11',\n    dims=['channel_name', 'team_name', 'stage_code']\n)\n# 产出瀑布图贡献 JSON（绝不含客户明文行）\nwaterfall_json = res.to_waterfall(top_k=5)",
      cols: ['driver', 'contribution', 'diagnosis'],
      rows: [
        ['信息流投放', '-2.1 pt', '结构占比上升 + 转化率跌至 11%'],
        ['直销二部', '-1.3 pt', '商务谈判阶段平均停滞 19 天'],
        ['谈判停滞', '-0.9 pt', 'A/B 级高意向 18 单未及时跟进'],
        ['老客增购', '+0.5 pt', '复购赢单率维持 48.2%'],
      ],
      log: '[11:02:02] 启动无外网 Docker Python 沙箱 (1C/1G)\n[11:02:03] 计算完成: 总变动 -4.2 pt，解释度 90.5%\n[11:02:03] 输出脱敏聚合 JSON (0 客户明细行出域)',
    },
    {
      id: 'n_sql2',
      kind: 'data',
      title: '华东直销二部停滞商机下钻',
      meta: 'SQL Server 2022 · 18 单预警',
      col: 1,
      sql: {
        tsql: "SELECT TOP 100 [opp_id], [opp_owner_name], [stage_code], DATEDIFF(day,[last_followup_date],GETDATE()) AS [stale_days]\nFROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide]\nWHERE [team_name] = N'直销二部' AND [opp_grade] IN ('A','B')\n  AND DATEDIFF(day,[last_followup_date],GETDATE()) > 14;",
        mysql:
          "SELECT `opp_id`, `opp_owner_name`, `stage_code`, TIMESTAMPDIFF(DAY,`last_followup_date`,NOW()) AS `stale_days`\nFROM `crm_dw`.`dws_crm_opp_funnel_wide`\nWHERE `team_name` = '直销二部' AND `opp_grade` IN ('A','B')\n  AND TIMESTAMPDIFF(DAY,`last_followup_date`,NOW()) > 14 LIMIT 100;",
        databricks:
          "SELECT `opp_id`, `opp_owner_name`, `stage_code`, DATEDIFF(DAY,`last_followup_date`,CURRENT_DATE()) AS `stale_days`\nFROM `crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide`\nWHERE `team_name` = '直销二部' AND `opp_grade` IN ('A','B')\n  AND DATEDIFF(DAY,`last_followup_date`,CURRENT_DATE()) > 14 LIMIT 100;",
      },
      py: '# 下钻明细仅保留在本地；脱敏字段 contact_phone 已替换为掩码',
      cols: ['opp_id', 'opp_owner_name', 'stage_code', 'stale_days'],
      rows: [
        ['OPP-2026-8821', '张明', '4 (商务谈判)', '21 天'],
        ['OPP-2026-8840', '李晨', '4 (商务谈判)', '18 天'],
        ['OPP-2026-8853', '周航', '3 (方案报价)', '16 天'],
      ],
      log: '[11:02:04] PII 脱敏策略命中: contact_phone, email\n[11:02:04] 返回 18 条预警商机 (0.48s)',
    },
    {
      id: 'n_chart',
      kind: 'chart',
      title: '生成瀑布归因图与督办清单',
      meta: '图表节点 · 可加入数据看板',
      col: 2,
      sql: {
        tsql: '-- 消费上游节点 n_py 的脱敏聚合 JSON',
        mysql: '-- 消费上游节点 n_py 的脱敏聚合 JSON',
        databricks: '-- 消费上游节点 n_py 的脱敏聚合 JSON',
      },
      py: "render_waterfall(waterfall_json, title='华东 11 月赢单率归因')",
      cols: ['summary_metric', 'value', 'next_step'],
      rows: [['总赢单率变化', '-4.2 pt', '已归因至 3 大行动项']],
      log: '[11:02:05] 渲染 Adtributor 瀑布图成功\n[11:02:05] 已绑定行动建议卡片 (可一键加入数据看板)',
    },
  ],
  agents: [
    {
      id: 'a_funnel',
      name: 'CRM 漏斗分析专家',
      avatar: 'funnel',
      desc: '专注销售漏斗阶段转化与商机停滞诊断，帮你快速发现赢单率波动根因',
      owner: '林致远',
      updated: '大约 1 小时前',
      scopeLabel: '已开放给管理层',
      isMine: true,
      sources: ['SQL Server 2022 CRM主只读库'],
      capabilities: { python: true, chart: true, clarify: true, zeroRow: true },
      skills: ['sk_attr', 'sk_period', 'sk_forecast', 'sk_report'],
      domainKnowledge:
        '聚焦线索 → MQL → SQL → 商机阶段 → 赢单全链路。商机赢单率仅统计已关单商机，不含进行中与测试记录。',
      preference:
        '输出先给核心结论与环比百分点，涉及下跌超过 2 个百分点时自动调用本地 Python 沙箱做多维贡献度归因。',
    },
    {
      id: 'a_roi',
      name: '线索渠道 ROI 助手',
      avatar: 'roi',
      desc: '追踪市场各渠道有效线索率、CPL 与 MQL→SQL 同期群转化，识别低效投放预算',
      owner: '陈思琪',
      updated: '今天 09:42',
      scopeLabel: '仅数据分析师',
      isMine: true,
      sources: ['MySQL 8.0 市场线索库'],
      capabilities: { python: true, chart: true, clarify: true, zeroRow: true },
      skills: ['sk_attr', 'sk_anomaly', 'sk_drill'],
      domainKnowledge:
        '有效线索需剔除空号、重复手机号及测试名单；渠道 ROI 严格按年化合同额扣减投放成本后除以成本计算。',
      preference: '结果表格默认按 ROI 降序排列，并对 ROI < 1.0x 的渠道高亮预警。',
    },
  ],
  docs: [
    {
      id: 'd_1',
      title: '商机阶段流转与赢单口径规范.md',
      updated: '2026-12-28',
      content:
        '# 商机阶段枚举\n- 1: 初步接触 (Discovery)\n- 2: 需求确认 (Qualified)\n- 3: 方案报价 (Proposal)\n- 4: 商务谈判 (Negotiation)\n- 5: 已赢单 (Closed Won)\n- 6: 已输单 (Closed Lost)\n\n# 赢单率口径\n仅统计已关单商机 (stage_code IN (5,6))，剔除测试单 (is_test=1)。',
    },
    {
      id: 'd_2',
      title: '渠道投放成本分摊与 ROI 口径.md',
      updated: '2026-12-27',
      content:
        '# 渠道 ROI\n公式：(归因赢单 ACV - 渠道投放成本) ÷ 渠道投放成本。\n\n# 有效线索\n剔除空号、重复手机号与测试记录后的 ICP 资质线索。',
    },
  ],
  evalSummary: {
    lastRun: '2026-12-29 14:00',
    total: 50,
    exAcc: 94.0,
    rlsPass: 100,
    sqlLeak: 0,
    running: false,
  },
  evalCases: [
    { id: 'ev_1', question: '华东大区上月商机赢单率环比', metric: 'opp_win_rate', dialect: 'tsql', rlsCheck: 'region=CN_EAST', result: 'pass' },
    { id: 'ev_2', question: '各渠道有效线索率对比', metric: 'valid_lead_rate', dialect: 'mysql', rlsCheck: 'region=CN_EAST', result: 'pass' },
    { id: 'ev_3', question: '执行层查询销售个人毛利率', metric: 'sales_gross_margin', dialect: 'tsql', rlsCheck: '未开放指标拦截', result: 'blocked_ok' },
    { id: 'ev_4', question: '管理层 F12 抓包读取 SQL', metric: 'opp_avg_acv', dialect: 'tsql', rlsCheck: 'DTO 物理剥离', result: 'blocked_ok' },
  ],
  auditLogs: [
    {
      id: 'al_1',
      time: '2026-12-29 18:14',
      user: '王总监',
      role: '管理层 [region=CN_EAST]',
      question: '华东大区上月商机赢单率环比变化如何？',
      status: 'success',
      latency: '1.42s',
      steps: [
        { name: '语义与口径检索', ms: '180ms', detail: '命中已开放指标 opp_win_rate' },
        { name: '策略与 RLS 注入', ms: '42ms', detail: 'AND region_code = CN_EAST（SQL 已对用户剥离）' },
        { name: 'SQL Server 只读执行', ms: '790ms', detail: '返回 6 行聚合结果' },
        { name: 'DeepSeek 总结生成', ms: '408ms', detail: '仅传递聚合 JSON，0 明细行出域' },
      ],
    },
    {
      id: 'al_2',
      time: '2026-12-29 17:52',
      user: '李晨',
      role: '执行层 [owner=u_1028]',
      question: '帮我查一下上月销售个人毛利率排行',
      status: 'blocked',
      latency: '0.18s',
      steps: [
        { name: '前置权限拦截', ms: '18ms', detail: '指标 sales_gross_margin 为 draft 且未对执行层开放' },
        { name: '友好拒答响应', ms: '162ms', detail: '未触发数据库查询与 SQL 泄露' },
      ],
    },
    {
      id: 'al_3',
      time: '2026-12-29 16:40',
      user: '林致远',
      role: '数据分析师 [全部数据]',
      question: '调试 T-SQL 防整数截断转换',
      status: 'success',
      latency: '1.38s',
      steps: [
        { name: 'SQLGlot 多方言转译', ms: '24ms', detail: '已改写为 CAST(... AS FLOAT) / NULLIF(..., 0)' },
        { name: 'SQL Server 副本执行', ms: '1120ms', detail: '返回 142 行' },
      ],
    },
  ],
  feedbacks: [
    {
      id: 'fb_1',
      type: 'down',
      status: 'open',
      user: '王总监',
      time: '2026-12-29 15:20',
      question: '信息流渠道 MQL 转化率怎么偏低？',
      comment: '希望把上月未跟进的空号线索单独列明剔除说明',
      hint: '建议去「数据源 → 字段与语义」补充 is_valid_lead 口径',
    },
    {
      id: 'fb_2',
      type: 'up',
      status: 'resolved',
      user: '李晨',
      time: '2026-12-28 11:05',
      question: '我名下 14 天未跟进的高意向商机有哪些？',
      comment: '清单很清楚，今天直接联系了 3 个客户',
      hint: '正向样本，已进入 Golden SQL 候选池',
    },
  ],
  skills: [
    {
      id: 'sk_attr',
      name: '归因分析',
      tag: '对话和看板',
      updated: '1 分钟前',
      desc: '量化分析指标变动的核心驱动因素',
      prompt: `你是归因分析专家。量化分析指标变动的核心驱动因素：

1. **归因方法**
   - 增量拆解：增量 = Σ(因子增量 × 其他因子基期)
   - 弹性分析：各因子弹性系数
   - 交叉影响：因子间的交互效应

2. **分析维度**
   - 外部因素：市场/政策/竞争
   - 内部因素：产品/渠道/运营
   - 偶发因素：一次性事件

3. **输出格式**
   - 贡献度排名表
   - 瀑布图展示变动分解
   - 各因素解释说明

4. **可信度评估**
   - 归因模型的假设前提
   - 数据质量影响说明
   - 建议的验证方法`,
    },
    {
      id: 'sk_period',
      name: '周期分析',
      tag: '对话和看板',
      updated: '1 分钟前',
      desc: '识别数据中的周期模式，支持周期性波动分析',
      prompt: `你是周期分析专家。识别数据中的周期波动规律：

1. **周期识别**
   - 自相关分析
   - 频谱分析（Fourier Transform）
   - 季节性指数计算

2. **周期类型**
   - 短期：日内/周内波动
   - 中期：月度/季度周期
   - 长期：年度/多年周期

3. **季节性处理**
   - 季节性指数法
   - 去季节性后的趋势分析
   - 季节性调整后的异常检测

4. **输出格式**
   - 周期分解图（趋势/周期/随机）
   - 季节性指数表
   - 周期预测建议`,
    },
    {
      id: 'sk_forecast',
      name: '预测趋势',
      tag: '对话和看板',
      updated: '1 分钟前',
      desc: '基于历史数据预测未来走势，提供趋势分析和预测区间',
      prompt: `你是趋势预测专家。基于历史数据进行分析和预测：

1. **趋势识别**
   - 线性/非线性趋势判断
   - 季节性分解（加法/乘法模型）
   - 周期识别（周/月/季/年）

2. **预测方法**
   - 简单移动平均
   - 指数平滑
   - 线性回归（考虑季节性）

3. **输出要求**
   - 给出点预测值
   - 给出置信区间（80%/95%）
   - 标注预测有效期

4. **风险提示**
   - 异常值对预测的影响
   - 外部因素可能导致预测偏差
   - 建议的回溯验证周期`,
    },
    {
      id: 'sk_anomaly',
      name: '异常检测',
      tag: '对话和看板',
      updated: '1 小时前',
      desc: '自动发现数据中的异常波动，识别超出正常范围的指标变化',
      prompt: `你是异常检测专家。当用户提供指标数据时：

1. **基准计算**
   - 计算指标的历史均值和标准差
   - 识别季节性和周期模式

2. **异常判定**
   - 3σ 原则：超过均值 ±3 个标准差标记为异常
   - 环比/同比变化超过 20% 标记为需关注
   - 连续 N 个周期同向变化超过阈值标记为趋势异常

3. **输出格式**
   - 明确标注异常时间点
   - 计算偏离程度（百分比）
   - 给出可能的业务解释方向

4. **附加建议**
   - 推荐下钻维度（谁/哪里/什么时候）
   - 建议是否需要告警`,
    },
    {
      id: 'sk_drill',
      name: '下钻指标',
      tag: '对话和看板',
      updated: '1 小时前',
      desc: '将汇总指标拆解到可行动的维度，逐层定位问题根源',
      prompt: `你是下钻分析专家。将汇总指标拆解到可行动的维度：

1. **拆解维度**
   - 时间维度：年→季度→月→周→日
   - 空间维度：整体→区域→门店→个人
   - 构成维度：整体→品类→SKU→单件
   - 维度组合：多维交叉分析

2. **拆解原则**
   - 从最大贡献量开始
   - 寻找贡献差异最大的维度
   - 层层递进，直到找到可行动单元

3. **输出格式**
   - 拆解树状图
   - 各维度贡献占比
   - 异常点高亮标注

4. **结论输出**
   - 定位到具体问题点
   - 给出可执行的建议`,
    },
    {
      id: 'sk_report',
      name: '编排报告',
      tag: '对话和看板',
      updated: '1 小时前',
      desc: '自动生成结构化数据分析报告',
      prompt: `你是报告编排专家。根据数据分析结果生成结构化报告：

1. **报告结构**
   - 执行摘要（1-2 段话概括核心发现）
   - 关键指标看板
   - 异动分析
   - 趋势解读
   - 问题诊断
   - 行动建议

2. **数据组织**
   - 指标按业务逻辑分组
   - 时间序列优先展示
   - 对比数据（环比/同比/目标）

3. **表达规范**
   - 数字带上单位和上下文
   - 百分比转化为实际业务含义
   - 结论前置，避免铺垫

4. **格式要求**
   - Markdown 格式输出
   - 适当使用表格和列表
   - 关键数据用加粗标注`,
    },
    {
      id: 'sk_compare',
      name: '对比分析',
      tag: '对话和看板',
      updated: '2 小时前',
      desc: '多对象、多维度横向对比，发现差异和机会',
      prompt: `你是对比分析专家。通过横向比较发现规律和机会：

1. **对比维度**
   - 时间对比：同期、环比、定基比
   - 空间对比：区域/门店/部门排名
   - 计划对比：实际 vs 目标/预算
   - 竞品对比：市场份额、核心指标

2. **分析方法**
   - 找出最优/最差表现者
   - 计算差距和追赶周期
   - 识别差异的关键驱动因素

3. **输出格式**
   - 对比矩阵表格
   - 差异排名列表
   - 可视化差距图

4. **洞察输出**
   - 最佳实践提炼
   - 改进机会点
   - 对标建议`,
    },
    { id: 'sk_stress', name: '压力测试', tag: '对话和看板', updated: '2 小时前', desc: '模拟赢单率或线索成本变动 10%~20% 对季度业绩的影响', prompt: '在 Python 沙箱中执行敏感性矩阵测算，返回悲观/基准/乐观三档结果。' },
    { id: 'sk_explain', name: '指标解读', tag: '对话和看板', updated: '昨天', desc: '用通俗业务语言解释指标定义、分子分母与排除条件', prompt: '面向非技术角色解释业务含义，严禁输出表名与 SQL 脚本。' },
    { id: 'sk_quality', name: '数据质量检测', tag: '对话和看板', updated: '昨天', desc: '检查宽表空值率、重复键、延迟刷新与异常离群值', prompt: '输出数据健康度评分与需排查字段列表。' },
    { id: 'sk_bizlang', name: '业务语言生成', tag: '对话和看板', updated: '昨天', desc: '将技术统计结论改写为高管汇报口吻的三句话摘要', prompt: '结论前置、数字精准绑定沙箱 JSON、语气客观克制。' },
  ],
  automations: [
    {
      id: 'au_1',
      kind: 'schedule',
      name: '华东大区漏斗归因周报',
      agent: 'CRM 漏斗分析专家',
      cron: '每周一 09:00',
      target: 'Web 报告中心 + 管理层可见',
      identity: '王总监（管理层数据角色）',
      enabled: true,
      desc: '自动拉取 SQL Server 2022 只读宽表，运行本地归因沙箱并生成周报。',
    },
    {
      id: 'au_2',
      kind: 'schedule',
      name: '月度线索渠道 ROI 复盘',
      agent: '线索渠道 ROI 助手',
      cron: '每月 1 日 08:30',
      target: 'Web 报告中心 + 分析师初审',
      identity: '陈思琪（数据分析师）',
      enabled: true,
      desc: '生成上月各投放渠道 CPL 与 ROI 对比简报，初审后逐个开放给管理层。',
    },
    {
      id: 'au_3',
      kind: 'monitor',
      name: '14天未跟进高意向商机红灯',
      agent: 'CRM 漏斗分析专家',
      cron: '每日 10:00 检测',
      target: '看板预警栏 (阈值 > 15 单)',
      identity: '王总监（管理层数据角色）',
      enabled: true,
      desc: '监控 A/B 级商机停滞天数超过 14 天的数量并记录异动明细。',
    },
  ],
  dataSources: [
    {
      id: 'ds_mssql',
      name: 'SQL Server 2022 CRM主只读库',
      type: 'tsql',
      status: 'connected',
      protection: '只读副本 · RCSI · LOCK_TIMEOUT 5000ms · 防整数截断',
      tables: 2,
      desc: '承载线索、商机、漏斗阶段快照与关单主题宽表。',
    },
    {
      id: 'ds_mysql',
      name: 'MySQL 8.0 市场线索库',
      type: 'mysql',
      status: 'connected',
      protection: '只读分析视图 · MAX_EXECUTION_TIME(15000)',
      tables: 1,
      desc: '承载广告投放计划、渠道成本与线索来源归因数据。',
    },
    {
      id: 'ds_dbx',
      name: 'Databricks SQL Warehouse',
      type: 'databricks',
      status: 'planned',
      protection: 'Unity Catalog 三级命名空间就绪 · 零重写迁云',
      tables: 0,
      desc: 'Phase 3 数仓升级预留连接器，启用后自动复用全部 YAML 语义指标。',
    },
  ],
  tableMeta: {
    dws_crm_opp_funnel_wide: {
      dsId: 'ds_mssql',
      remark: 'CRM 商机推进与销售漏斗主题宽表，每行代表一个唯一商机（已排除软删除与测试单）',
      remarkSrc: '人工',
      fields: [
        { name: 'opp_id', type: 'varchar', semType: '主键', remark: '商机唯一编号', src: '库注释', aiIndex: false, indexedCnt: 0, mask: '未启用', hidden: false },
        { name: 'customer_name', type: 'varchar', semType: '实体', remark: '客户工商全称（已开启 AI 索引支持简称匹配）', src: '人工', aiIndex: true, indexedCnt: 4820, mask: '未启用', hidden: false },
        { name: 'region_code', type: 'varchar', semType: '地理', remark: '大区编码：CN_EAST=华东, CN_SOUTH=华南, CN_NORTH=华北', src: '人工', aiIndex: true, indexedCnt: 6, mask: '未启用', hidden: false },
        { name: 'stage_code', type: 'varchar', semType: '枚举文本', remark: '1=初步接触, 2=需求确认, 3=方案报价, 4=商务谈判, 5=已赢单, 6=已输单', src: '人工', aiIndex: false, indexedCnt: 0, mask: '未启用', hidden: false },
        { name: 'annual_contract_value', type: 'decimal', semType: '货币', remark: '年化合同金额（元），不含退单与 0 元试用单', src: 'AI', aiIndex: false, indexedCnt: 0, mask: '未启用', hidden: false },
        { name: 'contact_phone', type: 'varchar', semType: '文本', remark: '客户联系人手机号（参与计数但返回前必须脱敏）', src: '人工', aiIndex: false, indexedCnt: 0, mask: '手机号', hidden: false },
        { name: 'impl_cost', type: 'decimal', semType: '货币', remark: '内部实施成本（敏感字段，仅数据分析师可查）', src: '人工', aiIndex: false, indexedCnt: 0, mask: '未启用', hidden: false },
        { name: 'etl_batch_id', type: 'varchar', semType: '文本', remark: '技术批次号，与业务分析无关', src: '库注释', aiIndex: false, indexedCnt: 0, mask: '未启用', hidden: true },
      ],
    },
    dws_crm_lead_conversion_wide: {
      dsId: 'ds_mysql',
      remark: '线索获取与渠道转化宽表，每行代表一条线索，按创建月支持 Cohort 转化分析',
      remarkSrc: '人工',
      fields: [
        { name: 'lead_id', type: 'varchar', semType: '主键', remark: '线索唯一 ID', src: '库注释', aiIndex: false, indexedCnt: 0, mask: '未启用', hidden: false },
        { name: 'channel_name', type: 'varchar', semType: '枚举文本', remark: '投放渠道名称（如 信息流投放 / 行业峰会 / SEM）', src: '人工', aiIndex: true, indexedCnt: 28, mask: '未启用', hidden: false },
        { name: 'is_valid_lead', type: 'tinyint', semType: '数值', remark: '是否有效线索：1=有效，0=无效（已剔除空号与重复）', src: '人工', aiIndex: false, indexedCnt: 0, mask: '未启用', hidden: false },
        { name: 'ad_cost', type: 'decimal', semType: '货币', remark: '分摊后的单条线索广告投放成本（元）', src: 'AI', aiIndex: false, indexedCnt: 0, mask: '未启用', hidden: false },
        { name: 'contact_email', type: 'varchar', semType: '文本', remark: '客户留资邮箱', src: '库注释', aiIndex: false, indexedCnt: 0, mask: '邮箱', hidden: false },
      ],
    },
  },
  metrics: [
    {
      id: 'm_win_rate',
      code: 'opp_win_rate',
      name: '商机赢单率',
      domain: 'opp_funnel',
      status: 'published',
      mgmtOpen: true,
      execOpen: false,
      owner: '林致远',
      updatedAt: '2026-12-28 16:40',
      definition: '统计期内已赢单商机数 ÷（已赢单 + 已输单商机数），不含进行中与测试商机。',
      sqls: {
        tsql: "SELECT TOP 1000\n  FORMAT([close_date], 'yyyy-MM') AS [month],\n  CAST(COUNT(CASE WHEN [stage_code] = '5' THEN 1 END) AS FLOAT)\n    / NULLIF(COUNT(CASE WHEN [stage_code] IN ('5','6') THEN 1 END), 0) * 100 AS [win_rate_pct],\n  COUNT(CASE WHEN [stage_code] IN ('5','6') THEN 1 END) AS [closed_cnt]\nFROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide]\nWHERE [is_test] = 0 AND [region_code] = 'CN_EAST'\nGROUP BY FORMAT([close_date], 'yyyy-MM')\nORDER BY [month] DESC;",
        mysql:
          "SELECT DATE_FORMAT(`close_date`, '%Y-%m') AS `month`,\n  COUNT(CASE WHEN `stage_code` = '5' THEN 1 END) / NULLIF(COUNT(CASE WHEN `stage_code` IN ('5','6') THEN 1 END), 0) * 100 AS `win_rate_pct`,\n  COUNT(CASE WHEN `stage_code` IN ('5','6') THEN 1 END) AS `closed_cnt`\nFROM `crm_dw`.`dws_crm_opp_funnel_wide`\nWHERE `is_test` = 0 AND `region_code` = 'CN_EAST'\nGROUP BY DATE_FORMAT(`close_date`, '%Y-%m') ORDER BY `month` DESC LIMIT 1000;",
        databricks:
          "SELECT DATE_FORMAT(`close_date`, 'yyyy-MM') AS `month`,\n  COUNT(CASE WHEN `stage_code` = '5' THEN 1 END) / NULLIF(COUNT(CASE WHEN `stage_code` IN ('5','6') THEN 1 END), 0) * 100 AS `win_rate_pct`,\n  COUNT(CASE WHEN `stage_code` IN ('5','6') THEN 1 END) AS `closed_cnt`\nFROM `crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide`\nWHERE `is_test` = 0 AND `region_code` = 'CN_EAST'\nGROUP BY DATE_FORMAT(`close_date`, 'yyyy-MM') ORDER BY `month` DESC LIMIT 1000;",
      },
      audit: [
        { time: '2026-12-28 16:40', actor: '林致远（数据分析师）', action: '对管理层开放', note: '口径经销售运营签字确认，完成 T-SQL 防整数截断验证。' },
        { time: '2026-12-27 11:20', actor: '林致远（数据分析师）', action: '试跑验证通过', note: 'SQL Server 2022 副本耗时 1.38s，与历史月报误差 0%。' },
      ],
    },
    {
      id: 'm_valid_lead',
      code: 'valid_lead_rate',
      name: '有效线索率',
      domain: 'lead_conversion',
      status: 'published',
      mgmtOpen: true,
      execOpen: true,
      owner: '陈思琪',
      updatedAt: '2026-12-27 10:15',
      definition: '剔除空号、重复手机号与测试记录后，符合 ICP 资质的有效线索占比。',
      sqls: {
        tsql: "SELECT TOP 1000 [channel_name], CAST(SUM([is_valid_lead]) AS FLOAT) / NULLIF(COUNT([lead_id]), 0) * 100 AS [valid_rate_pct]\nFROM [crm_dw].[dbo].[dws_crm_lead_conversion_wide] WHERE [is_duplicate] = 0 GROUP BY [channel_name];",
        mysql: "SELECT `channel_name`, SUM(`is_valid_lead`) / NULLIF(COUNT(`lead_id`), 0) * 100 AS `valid_rate_pct`\nFROM `crm_dw`.`dws_crm_lead_conversion_wide` WHERE `is_duplicate` = 0 GROUP BY `channel_name` LIMIT 1000;",
        databricks: "SELECT `channel_name`, SUM(`is_valid_lead`) / NULLIF(COUNT(`lead_id`), 0) * 100 AS `valid_rate_pct`\nFROM `crm_prod`.`crm_dw`.`dws_crm_lead_conversion_wide` WHERE `is_duplicate` = 0 GROUP BY `channel_name` LIMIT 1000;",
      },
      audit: [{ time: '2026-12-27 10:15', actor: '王总监（管理层管理员）', action: '对执行层开放', note: '允许一线 SDR 与销售日常自查有效线索率。' }],
    },
    {
      id: 'm_mql_sql',
      code: 'mql_to_sql_rate',
      name: 'MQL 转 SQL 转化率',
      domain: 'lead_conversion',
      status: 'published',
      mgmtOpen: true,
      execOpen: true,
      owner: '陈思琪',
      updatedAt: '2026-12-26 14:30',
      definition: '按线索创建月同期群（Cohort）统计，已转化为合格商机（SQL）的 MQL 占比。',
      sqls: {
        tsql: "SELECT TOP 1000 [channel_name], CAST(SUM([is_sql]) AS FLOAT) / NULLIF(SUM([is_mql]), 0) * 100 AS [mql_sql_rate] FROM [crm_dw].[dbo].[dws_crm_lead_conversion_wide] WHERE [is_mql] = 1 GROUP BY [channel_name];",
        mysql: "SELECT `channel_name`, SUM(`is_sql`) / NULLIF(SUM(`is_mql`), 0) * 100 AS `mql_sql_rate` FROM `crm_dw`.`dws_crm_lead_conversion_wide` WHERE `is_mql` = 1 GROUP BY `channel_name` LIMIT 1000;",
        databricks: "SELECT `channel_name`, SUM(`is_sql`) / NULLIF(SUM(`is_mql`), 0) * 100 AS `mql_sql_rate` FROM `crm_prod`.`crm_dw`.`dws_crm_lead_conversion_wide` WHERE `is_mql` = 1 GROUP BY `channel_name` LIMIT 1000;",
      },
      audit: [{ time: '2026-12-26 14:30', actor: '林致远（数据分析师）', action: '对管理层与执行层开放', note: '市场与销售周会统一引用口径。' }],
    },
    {
      id: 'm_channel_roi',
      code: 'lead_channel_roi',
      name: '线索渠道 ROI',
      domain: 'lead_conversion',
      status: 'verified',
      mgmtOpen: false,
      execOpen: false,
      owner: '陈思琪',
      updatedAt: '2026-12-29 09:10',
      definition: '（渠道归因赢单年化合同额 - 渠道投放成本）÷ 渠道投放成本。',
      sqls: {
        tsql: "SELECT TOP 1000 [channel_name], CAST((SUM([won_acv]) - SUM([ad_cost])) AS FLOAT) / NULLIF(SUM([ad_cost]), 0) AS [roi] FROM [crm_dw].[dbo].[dws_crm_lead_conversion_wide] GROUP BY [channel_name] ORDER BY [roi] DESC;",
        mysql: "SELECT `channel_name`, (SUM(`won_acv`) - SUM(`ad_cost`)) / NULLIF(SUM(`ad_cost`), 0) AS `roi` FROM `crm_dw`.`dws_crm_lead_conversion_wide` GROUP BY `channel_name` ORDER BY `roi` DESC LIMIT 1000;",
        databricks: "SELECT `channel_name`, (SUM(`won_acv`) - SUM(`ad_cost`)) / NULLIF(SUM(`ad_cost`), 0) AS `roi` FROM `crm_prod`.`crm_dw`.`dws_crm_lead_conversion_wide` GROUP BY `channel_name` ORDER BY `roi` DESC LIMIT 1000;",
      },
      audit: [{ time: '2026-12-29 09:10', actor: '陈思琪（数据分析师）', action: '试跑验证通过', note: '待逐个开放给管理层。' }],
    },
    {
      id: 'm_acv',
      code: 'opp_avg_acv',
      name: '客单价 (ACV)',
      domain: 'opp_funnel',
      status: 'published',
      mgmtOpen: true,
      execOpen: false,
      owner: '林致远',
      updatedAt: '2026-12-25 18:00',
      definition: '已赢单商机的年化合同金额平均值，剔除退单与 0 元试用单。',
      sqls: {
        tsql: "SELECT TOP 1000 [product_line], AVG([annual_contract_value]) / 10000.0 AS [acv_wan] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide] WHERE [stage_code] = '5' GROUP BY [product_line];",
        mysql: "SELECT `product_line`, AVG(`annual_contract_value`) / 10000.0 AS `acv_wan` FROM `crm_dw`.`dws_crm_opp_funnel_wide` WHERE `stage_code` = '5' GROUP BY `product_line` LIMIT 1000;",
        databricks: "SELECT `product_line`, AVG(`annual_contract_value`) / 10000.0 AS `acv_wan` FROM `crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide` WHERE `stage_code` = '5' GROUP BY `product_line` LIMIT 1000;",
      },
      audit: [{ time: '2026-12-25 18:00', actor: '林致远（数据分析师）', action: '对管理层开放', note: '暂不对执行层展示全大区客单价。' }],
    },
    {
      id: 'm_unfollowed',
      code: 'unfollowed_high_intent_cnt',
      name: '14天未跟进高意向商机数',
      domain: 'opp_funnel',
      status: 'published',
      mgmtOpen: true,
      execOpen: true,
      owner: '林致远',
      updatedAt: '2026-12-28 09:30',
      definition: '评级为 A/B 且处于进行中阶段、距离上次有效跟进超过 14 天的商机数量。',
      sqls: {
        tsql: "SELECT TOP 1000 [opp_owner_name], COUNT(*) AS [stale_cnt] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide] WHERE [opp_grade] IN ('A','B') AND DATEDIFF(day,[last_followup_date],GETDATE()) > 14 GROUP BY [opp_owner_name];",
        mysql: "SELECT `opp_owner_name`, COUNT(*) AS `stale_cnt` FROM `crm_dw`.`dws_crm_opp_funnel_wide` WHERE `opp_grade` IN ('A','B') AND TIMESTAMPDIFF(DAY,`last_followup_date`,NOW()) > 14 GROUP BY `opp_owner_name` LIMIT 1000;",
        databricks: "SELECT `opp_owner_name`, COUNT(*) AS `stale_cnt` FROM `crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide` WHERE `opp_grade` IN ('A','B') AND DATEDIFF(DAY,`last_followup_date`,CURRENT_DATE()) > 14 GROUP BY `opp_owner_name` LIMIT 1000;",
      },
      audit: [{ time: '2026-12-28 09:30', actor: '王总监（管理层管理员）', action: '对管理层与执行层开放', note: '用于每日商机停滞督办提醒。' }],
    },
    {
      id: 'm_gross_margin',
      code: 'sales_gross_margin',
      name: '销售个人毛利率',
      domain: 'opp_funnel',
      status: 'draft',
      mgmtOpen: false,
      execOpen: false,
      owner: '林致远',
      updatedAt: '2026-12-29 14:22',
      definition: '内部成本核算试算口径，尚在财务对账阶段，严禁向业务层开放。',
      sqls: {
        tsql: "-- 草稿 SQL：仅数据分析师可见\nSELECT TOP 1000 [opp_owner_name], CAST((SUM([net_rev]) - SUM([impl_cost])) AS FLOAT) / NULLIF(SUM([net_rev]), 0) * 100 AS [margin_pct] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide] WHERE [stage_code] = '5' GROUP BY [opp_owner_name];",
        mysql: "-- 草稿 SQL：仅数据分析师可见\nSELECT `opp_owner_name`, (SUM(`net_rev`) - SUM(`impl_cost`)) / NULLIF(SUM(`net_rev`), 0) * 100 AS `margin_pct` FROM `crm_dw`.`dws_crm_opp_funnel_wide` WHERE `stage_code` = '5' GROUP BY `opp_owner_name` LIMIT 1000;",
        databricks: "-- 草稿 SQL：仅数据分析师可见\nSELECT `opp_owner_name`, (SUM(`net_rev`) - SUM(`impl_cost`)) / NULLIF(SUM(`net_rev`), 0) * 100 AS `margin_pct` FROM `crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide` WHERE `stage_code` = '5' GROUP BY `opp_owner_name` LIMIT 1000;",
      },
      audit: [{ time: '2026-12-29 14:22', actor: '林致远（数据分析师）', action: '新建草稿', note: '等待与财务确认实施成本分摊系数。' }],
    },
  ],
  roles: [
    {
      id: 'r_analyst',
      name: '数据分析师',
      code: 'analyst',
      members: 4,
      policies: ['全量宽表读写验证'],
      sqlAccess: '完全可见 + 可编辑',
      allowedTables: ['dws_crm_opp_funnel_wide', 'dws_crm_lead_conversion_wide', 'dws_crm_customer_lifecycle_wide'],
      deniedCols: [],
      rowFilter: '无额外限制（支持模拟任意大区）',
    },
    {
      id: 'r_mgmt',
      name: '管理层',
      code: 'management',
      members: 12,
      policies: ['管理层-本区可见', '拒绝敏感成本字段'],
      sqlAccess: '物理剥离屏蔽',
      allowedTables: ['dws_crm_opp_funnel_wide', 'dws_crm_lead_conversion_wide'],
      deniedCols: ['impl_cost', 'net_rev'],
      rowFilter: 'region_code IN {{region}}',
    },
    {
      id: 'r_exec',
      name: '执行层',
      code: 'execution',
      members: 68,
      policies: ['执行层-本人数据', '拒绝敏感成本字段'],
      sqlAccess: '物理剥离屏蔽',
      allowedTables: ['dws_crm_opp_funnel_wide', 'dws_crm_lead_conversion_wide'],
      deniedCols: ['impl_cost', 'net_rev', 'annual_contract_value'],
      rowFilter: 'owner_user_id = {{user_id}}',
    },
  ],
  policies: [
    {
      id: 'pol_mgmt',
      name: '管理层-本区可见',
      effect: 'allow',
      sources: ['ds_mssql', 'ds_mysql'],
      created: '2026-12-28',
      updated: '不到 1 分钟前',
      tableRule: '前缀是 dws_crm_',
      rlsField: 'region_code',
      rlsOp: 'IN',
      rlsVar: 'region',
      masking: { contact_phone: true, email: true, impl_cost: true },
    },
    {
      id: 'pol_exec',
      name: '执行层-本人数据',
      effect: 'allow',
      sources: ['ds_mssql'],
      created: '2026-12-29',
      updated: '不到 1 分钟前',
      tableRule: '完全匹配 dws_crm_opp_funnel_wide',
      rlsField: 'owner_user_id',
      rlsOp: '=',
      rlsVar: 'user_id',
      masking: { contact_phone: true, email: true, impl_cost: true },
    },
    {
      id: 'pol_deny',
      name: '拒绝敏感成本字段',
      effect: 'deny',
      sources: ['ds_mssql'],
      created: '2026-12-27',
      updated: '1 小时前',
      tableRule: '字段名完全匹配 impl_cost',
      rlsField: '',
      rlsOp: '',
      rlsVar: '',
      masking: { contact_phone: true, email: true, impl_cost: true },
    },
  ],
  members: [
    { id: 'u_1', name: '林致远', dept: 'CRM 数据与报告部', projRole: '项目负责人 (OWNER)', dataRole: '数据分析师', vars: '全部数据', missing: false },
    { id: 'u_2', name: '王总监', dept: '华东销售大区', projRole: '项目管理员 (ADMIN)', dataRole: '管理层', vars: 'region = [CN_EAST]', missing: false },
    { id: 'u_3', name: '李晨', dept: '华东直销二部', projRole: '项目成员 (MEMBER)', dataRole: '执行层', vars: 'user_id = u_1028', missing: false },
    { id: 'u_4', name: '周航', dept: '华南销售大区', projRole: '项目成员 (MEMBER)', dataRole: '管理层', vars: 'region 未填写', missing: true },
  ],
  connections: {},
  modelGroups: [
    {
      id: 'mg_ds',
      name: 'DeepSeek 公网兼容组',
      isDefault: true,
      protocol: 'OpenAI',
      baseUrl: 'https://api.deepseek.com/v1',
      privacy: 'metadata_only（零客户明细行出域）',
      models: [
        { id: 'deepseek-chat', label: 'DeepSeek V3 Chat', enabled: true, ctx: 128000, provider: 'DeepSeek（思考开关）', fastTier: 'off', deepTier: 'on', reasoningContent: true },
        { id: 'deepseek-reasoner', label: 'DeepSeek R1 Reasoner', enabled: true, ctx: 128000, provider: 'DeepSeek（思考开关）', fastTier: 'low', deepTier: 'high', reasoningContent: true },
      ],
      routes: { fast: 'deepseek-chat', omni: 'deepseek-chat', agent: 'deepseek-reasoner' },
    },
    {
      id: 'mg_oa',
      name: 'OpenAI 云端兼容组',
      isDefault: false,
      protocol: 'OpenAI',
      baseUrl: 'https://api.openai.com/v1',
      privacy: 'metadata_only（零客户明细行出域）',
      models: [
        { id: 'gpt-4o-mini', label: 'GPT-4o mini', enabled: true, ctx: 128000, provider: 'OpenAI（reasoning_effort）', fastTier: 'low', deepTier: 'medium', reasoningContent: false },
        { id: 'gpt-4o', label: 'GPT-4o', enabled: true, ctx: 128000, provider: 'OpenAI（reasoning_effort）', fastTier: 'low', deepTier: 'high', reasoningContent: false },
      ],
      routes: { fast: 'gpt-4o-mini', omni: 'gpt-4o', agent: 'gpt-4o' },
    },
    {
      id: 'mg_priv',
      name: '内网私有化 vLLM 组',
      isDefault: false,
      protocol: 'OpenAI',
      baseUrl: 'http://llm-gateway.internal:8000/v1',
      privacy: 'intranet_isolated（100% 不出内网）',
      models: [
        { id: 'Qwen2.5-32B-Instruct', label: 'Qwen2.5 32B 内网版', enabled: true, ctx: 128000, provider: '通义千问 / DashScope', fastTier: 'off', deepTier: 'on', reasoningContent: false },
        { id: 'DeepSeek-R1-Distill-Qwen-32B', label: 'DeepSeek R1 32B 蒸馏版', enabled: false, ctx: 128000, provider: 'DeepSeek（思考开关）', fastTier: 'low', deepTier: 'high', reasoningContent: true },
      ],
      routes: { fast: 'Qwen2.5-32B-Instruct', omni: 'Qwen2.5-32B-Instruct', agent: 'Qwen2.5-32B-Instruct' },
    },
  ],
  chats: [
    {
      id: 'c_winrate',
      title: '华东大区11月赢单率环比归因',
      question: '华东大区上月商机赢单率环比变化如何？',
      metricCode: 'opp_win_rate',
      latency: '1.42s',
      chart: 'win_rate',
      savedTableId: 'st_1',
      addedToDash: true,
      summary:
        '华东大区 11 月商机赢单率为 28.4%，环比下降 4.2 个百分点（10 月为 32.6%），关单总量 142 单（赢单 40 单 / 输单 102 单）。主要拖累来自信息流投放线索转化下滑与直销二部谈判阶段停滞。',
      feedback: null,
      thinkMode: 'deep',
    },
    {
      id: 'c_roi',
      title: '各渠道线索投放 ROI 排名',
      question: '最近 30 天各渠道线索 ROI 排名如何？',
      metricCode: 'lead_channel_roi',
      latency: '1.16s',
      chart: 'roi',
      savedTableId: null,
      addedToDash: false,
      summary:
        '行业峰会（4.2x）与老客转介绍（3.8x）ROI 最高；信息流投放 ROI 仅 0.6x，低于盈亏平衡线，建议重新分配 20% 投放预算。',
      feedback: null,
      thinkMode: 'fast',
    },
    {
      id: 'c_margin',
      title: '查询销售个人毛利率 (拦截示例)',
      question: '帮我查一下上月销售个人毛利率排行',
      metricCode: 'sales_gross_margin',
      latency: '0.18s',
      chart: 'blocked',
      savedTableId: null,
      addedToDash: false,
      summary: '内部财务核算试算结果显示实施成本分摊存在较大团队差异（仅数据分析师调试可见）。',
      feedback: null,
      thinkMode: 'fast',
    },
  ],
};
