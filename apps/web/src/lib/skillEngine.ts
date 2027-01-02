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
    desc: '自动发现数据中的异常波动，识别超出正常范围的指标变化',
    scope: 'both',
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
    id: 'tpl_forecast',
    name: '预测趋势',
    desc: '基于历史数据预测未来走势，提供趋势分析和预测区间',
    scope: 'both',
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
    desc: '将汇总指标拆解到可行动的维度，逐层定位问题根源',
    scope: 'both',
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
    id: 'tpl_report',
    name: '编排报告',
    desc: '自动生成结构化数据分析报告',
    scope: 'both',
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
    id: 'tpl_compare',
    name: '对比分析',
    desc: '多对象、多维度横向对比，发现差异和机会',
    scope: 'both',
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
  {
    id: 'tpl_attribution',
    name: '归因分析',
    desc: '量化分析指标变动的核心驱动因素',
    scope: 'both',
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
    desc: '识别数据中的周期模式，支持周期性波动分析',
    scope: 'both',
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
