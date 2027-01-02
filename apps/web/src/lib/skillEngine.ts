import { getWorkbenchState, patchWorkbenchState } from '@/lib/workbenchStore';
import type { SkillItem, SkillScope } from '@/types/askdata';

export interface SkillTemplateSpec {
  id: string;
  name: string;
  desc: string;
  scope: SkillScope;
  prompt: string;
}

export const OFFICIAL_11_SKILL_TEMPLATES: SkillTemplateSpec[] = [
  {
    id: 'tpl_anomaly',
    name: '异常检测',
    desc: '发现超出正常波动范围的指标异常并标出异常时间点或维度时使用',
    scope: 'both',
    prompt: `## 用途
发现核心 CRM 指标超出正常波动范围的异常值。
## 步骤
1. 统计目标指标在统计周期内的均值与波动区间。
2. 标出环比波动超过 20% 或偏离均值 2 倍标准差的对象。
3. 按影响金额从高到低排序异常项。
## 口径
- 严格剔除测试数据与内部演示记录。
## 输出
先用两句话给出异常结论，再附异常对象明细表与排查建议。`,
  },
  {
    id: 'tpl_forecast',
    name: '预测趋势',
    desc: '基于历史周/月数据预测未来收入或赢单走势并给出置信区间时使用',
    scope: 'both',
    prompt: `## 用途
基于历史时序数据预测未来 4 周/季度的指标趋势。
## 步骤
1. 读取最近至少 4 期聚合历史值。
2. 调用本地 OLS 回归模型生成基准预测与 80% 置信区间。
3. 对比上期预测偏差并说明关键假设。
## 口径
- 仅使用已完成关单或已确认的聚合数值，严禁编造缺失周期。
## 输出
输出折线预测图、未来各期预测表与风险提示。`,
  },
  {
    id: 'tpl_stress',
    name: '压力测试',
    desc: '模拟转化率或客单价下降的假设场景评估目标缺口时使用',
    scope: 'both',
    prompt: `## 用途
模拟极端业务假设下的收入与赢单风险。
## 步骤
1. 以当前基准转化率和客单价作为基线。
2. 分别模拟 -10%、-20% 两种下行场景。
3. 测算需补充的线索量或商机储备。
## 口径
- 所有假设参数必须在结论开头显式声明。
## 输出
给出基准/中性/悲观三档对比表与对冲动作。`,
  },
  {
    id: 'tpl_drilldown',
    name: '下钻指标',
    desc: '从汇总指标逐层按大区、渠道、阶段拆解定位根因时使用',
    scope: 'both',
    prompt: `## 用途
将总盘指标逐层下钻至核心驱动子维度。
## 步骤
1. 先看汇总值与同比/环比变化。
2. 第一层按大区或渠道拆分，找出贡献度最高的子项。
3. 第二层继续下钻至漏斗阶段或客户等级。
## 口径
- 各子项求和或加权结果必须与总盘一致。
## 输出
按层级给出下钻摘要表并标出最大短板。`,
  },
  {
    id: 'tpl_report',
    name: '编排报告',
    desc: '生成结构化的销售经营周报、月报或复盘简报时使用',
    scope: 'both',
    prompt: `## 用途
一键编排面向管理层的结构化经营分析报告。
## 步骤
1. 汇总核心 KPI 达标情况与环比变化。
2. 分析漏斗瓶颈与渠道 ROI 表现。
3. 提炼 3 条可执行行动建议（标注 P0/P1/P2）。
## 口径
- 金额统一换算为万元或元并注明单位。
## 输出
按「核心结论 → 关键指标 → 异常拆解 → 行动建议」四段输出。`,
  },
  {
    id: 'tpl_compare',
    name: '对比分析',
    desc: '对多个大区、渠道、销售团队进行横向对比排序时使用',
    scope: 'both',
    prompt: `## 用途
多对象、多维度横向对比业务表现差异。
## 步骤
1. 对齐统计周期与过滤口径。
2. 并列展示各对象核心指标、均值及排名。
3. 提炼 Top 3 标杆与 Bottom 3 待改进项。
## 口径
- 仅比较当前用户权限范围内的可见对象。
## 输出
输出横向对比柱状图与排序明细表。`,
  },
  {
    id: 'tpl_attribution',
    name: '归因分析',
    desc: '解释赢单率、ROI 或收入上升/下降的驱动因素与量化贡献时使用',
    scope: 'both',
    prompt: `## 用途
量化拆解指标变动的驱动因素（结构效应 vs 自身效率效应）。
## 步骤
1. 确认基准期与本期总体指标。
2. 调用 Shapley Mix-Rate 归因引擎计算各细分维度贡献值（pt）。
3. 校验各因子贡献之和等于总体变化。
## 口径
- 不得让大模型直接心算贡献度，必须绑定本地计算 JSON。
## 输出
输出瀑布归因图、贡献度排序表与改进优先级。`,
  },
  {
    id: 'tpl_explain',
    name: '指标解读',
    desc: '用简洁业务语言解释单个指标含义、现状与正常区间时使用',
    scope: 'chat',
    prompt: `## 用途
用非技术语言向业务方解读指标现状与定义。
## 步骤
1. 说明指标的业务计算口径与统计范围。
2. 展示当前数值与历史走势。
3. 结合目标值给出健康度判断。
## 口径
- 严禁向非分析师展示底层表名或 SQL 脚本。
## 输出
三句话业务摘要 + 一张口径说明卡。`,
  },
  {
    id: 'tpl_quality',
    name: '数据质量检测',
    desc: '检查数据表空值率、延迟更新、重复主键与异常值时使用',
    scope: 'both',
    prompt: `## 用途
确保底层数据可信度，避免脏数据误导业务决策。
## 步骤
1. 检查目标表最近同步时间与总行数波动。
2. 检测核心字段空值占比与重复 ID 数量。
3. 检查是否混入测试标记记录。
## 口径
- 空值率超过 5% 或延迟超过 24 小时标记为预警。
## 输出
输出质量体检清单（通过/预警/异常）。`,
  },
  {
    id: 'tpl_narrative',
    name: '业务语言生成',
    desc: '将枯燥的数据表格改写为适合汇报的业务叙述时使用',
    scope: 'both',
    prompt: `## 用途
将聚合查询结果转化为管理层易读的书面结论。
## 步骤
1. 提取表格中的极值、趋势转折点与异常项。
2. 用「结论先行 + 数据佐证 + 建议动作」句式改写。
3. 核对文中每个数字与查询结果完全一致。
## 口径
- 禁止编造表格中不存在的原因或数值。
## 输出
一段不超过 150 字的高管摘要与 3 个要点。`,
  },
  {
    id: 'tpl_cycle',
    name: '周期分析',
    desc: '识别销售业绩、线索流入的周/月/季度周期规律时使用',
    scope: 'both',
    prompt: `## 用途
识别业务指标在时间序列上的季节性与周期特征。
## 步骤
1. 按周/月聚合核心指标至少 6 期。
2. 对比工作日/周末或月初/月末成交分布。
3. 总结规律性高峰与低谷时段。
## 口径
- 同比对比需确保两个周期天数一致。
## 输出
输出时间趋势折线图与周期特征总结。`,
  },
];

export function sanitizeSkillText(raw: string): string {
  return (raw || '')
    .replace(/\b20\d{2}[-/]\d{1,2}(?:[-/]\d{1,2})?\b/g, '<统计周期>')
    .replace(/\b(CN_EAST|CN_SOUTH|CN_NORTH|EAST|SOUTH|NORTH)\b/gi, '<用户授权大区>')
    .replace(/\bu_\d+\b/gi, '<当前用户>')
    .replace(/华东大区|华南大区|华北大区|华东|华南|华北/g, '<授权大区>')
    .replace(/[¥￥]?\d[\d,]*(?:\.\d+)?\s*(?:%|pt|万元|万|元|单|次|天|x)?/gi, '<指标值>')
    .trim();
}

export async function extractSkillFromChat(input: {
  chatId?: string;
  agentId?: string;
  question?: string;
  summary?: string;
}): Promise<{ ok: true; skill: SkillItem } | { ok: false; code: string; error: string }> {
  const state = getWorkbenchState();
  const chat = undefined as { agentId?: string; question?: string; summary?: string } | undefined;
  const agentId = input.agentId || chat?.agentId;
  if (!agentId) {
    return {
      ok: false,
      code: 'CHAT_NOT_BOUND_TO_AGENT',
      error: '该对话未绑定智能体，无法提取技能（请使用绑定了智能体的对话）',
    };
  }

  const rawQuestion = input.question || chat?.question || '业务指标分析';
  const cleanTitle = sanitizeSkillText(rawQuestion).replace(/<[^>]+>/g, '').trim().slice(0, 14) || '会话提炼分析';
  const safeQ = sanitizeSkillText(rawQuestion);
  const safeSum = sanitizeSkillText(input.summary || chat?.summary || '按维度拆解并输出趋势图与行动建议');

  const skill: SkillItem = {
    id: `sk_chat_${Date.now()}`,
    name: `${cleanTitle}方法`,
    tag: '对话和看板',
    scope: 'both',
    owner: '林致远',
    isTemplate: false,
    updated: '刚刚',
    desc: `从历史分析对话提炼的可复用分析步骤（适用问题类型：${safeQ.slice(0, 40)}）。`,
    prompt: `## 用途
在需要执行与「${safeQ}」同类的业务分析时使用。
## 步骤
1. 读取当前用户权限范围内的数据源表与非隐藏字段元数据。
2. 按目标时间窗口与业务维度执行聚合查询，自动剔除测试数据。
3. 对比基准期变化，识别核心驱动因素与异常项。
## 口径
- 已自动剥离来源对话中的具体数值与个人/大区筛选条件，每次执行按调用者自身权限重算。
- 参考分析逻辑：${safeSum.slice(0, 120)}
## 输出
先给出 2~3 句结论摘要，再展示对应图表与结构化明细表。`,
  };

  patchWorkbenchState({ skills: [skill, ...state.skills] });
  return { ok: true, skill };
}

export async function extractSkillFromDashboard(input: {
  template?: 'funnel' | 'roi';
  widgetTitles?: string[];
}): Promise<{ ok: true; skill: SkillItem }> {
  const state = getWorkbenchState();
  const tpl = input.template || 'funnel';
  const widgets = input.widgetTitles?.length
    ? input.widgetTitles
    : ['核心指标汇总', '渠道 ROI 对比', '漏斗转化拆解', '行动建议清单'];
  const cleanWidgets = widgets.map((w) => sanitizeSkillText(w));

  const skill: SkillItem = {
    id: `sk_dash_${Date.now()}`,
    name: tpl === 'roi' ? '渠道 ROI 看板复用技能' : '漏斗经营看板复用技能',
    tag: '对话和看板',
    scope: 'both',
    owner: '林致远',
    isTemplate: false,
    updated: '刚刚',
    desc: `从「${tpl === 'roi' ? '线索渠道 ROI' : '销售漏斗'}」看板提炼的组件布局与分析流程（不含数值与个人权限）。`,
    prompt: `## 用途
复现标准${tpl === 'roi' ? '渠道 ROI 与线索效率' : '销售漏斗与商机转化'}经营看板分析步骤。
## 步骤
${cleanWidgets.map((t, i) => `${i + 1}. 构建分析模块：${t}`).join('\n')}
## 口径
- 提炼自看板结构，未保存具体数值或来源用户 RLS 过滤条件。
## 输出
输出对应 KPI 卡片、可视化图表与 P0/P1/P2 行动建议。`,
  };

  patchWorkbenchState({ skills: [skill, ...state.skills] });
  return { ok: true, skill };
}

export async function polishSkillViaDialog(input: {
  skillId: string;
  instruction: string;
}): Promise<{ ok: true; skill: SkillItem; message: string } | { ok: false; code: string; error: string }> {
  const state = getWorkbenchState();
  const skill = state.skills.find((s) => s.id === input.skillId);
  if (!skill) {
    return { ok: false, code: 'SKILL_NOT_FOUND', error: '未找到指定技能' };
  }
  const mountedAgents = state.agents.filter((a) => a.skills.includes(skill.id));
  if (mountedAgents.length === 0) {
    return {
      ok: false,
      code: 'SKILL_NOT_MOUNTED',
      error: '该技能尚未挂载到任何智能体，请先在「智能体 → 配置 → 技能」挂载后再通过对话打磨',
    };
  }

  const inst = (input.instruction || '').trim();
  if (!inst) {
    return { ok: false, code: 'EMPTY_INSTRUCTION', error: '请输入要打磨或补充的指令要求' };
  }

  let updatedPrompt = skill.prompt.trim();
  if (!updatedPrompt.includes('## 用途')) {
    updatedPrompt = `## 用途\n${skill.desc}\n## 步骤\n${updatedPrompt}\n## 口径\n- 严格按调用者权限范围与已治理语义元数据执行。\n## 输出\n先用简洁业务语言总结结论，再附表格与图表。`;
  }
  updatedPrompt = `${updatedPrompt}\n- [对话打磨补充] ${sanitizeSkillText(inst)}`;

  const nextDesc = skill.desc.includes('（适用') ? skill.desc : `${skill.desc}（已结合 ${mountedAgents[0].name} 对话打磨）`;
  const updatedSkill: SkillItem = {
    ...skill,
    desc: nextDesc,
    prompt: updatedPrompt,
    updated: '刚刚',
  };

  const nextSkills = state.skills.map((s) => (s.id === skill.id ? updatedSkill : s));
  patchWorkbenchState({ skills: nextSkills });
  return {
    ok: true,
    skill: updatedSkill,
    message: `已结合智能体「${mountedAgents.map((a) => a.name).join('、')}」完成技能指令打磨并保存`,
  };
}
