import { NextResponse } from 'next/server';
import type { Role, ThinkMode, AuditLogStep } from '@/types/askdata';

interface AskRequestBody {
  question?: string;
  role?: Role;
  thinkMode?: ThinkMode;
  metricCode?: string;
  metricName?: string;
  metricOpen?: boolean;
  skill?: string | null;
}

const ROLE_SCOPE: Record<Role, string> = {
  execution: '执行层 [user_id = u_1028]',
  management: '管理层 [region = CN_EAST]',
  analyst: '数据分析师 [全部数据]',
};

function buildDeterministicSummary(metricCode: string, metricName: string, role: Role): string {
  const scopePrefix =
    role === 'execution'
      ? '在您本人名下商机范围（RLS: user_id = u_1028）内，'
      : role === 'management'
      ? '在华东大区权限范围（RLS: region = CN_EAST）内，'
      : '在全量调试视图下，';

  switch (metricCode) {
    case 'lead_channel_roi':
      return `${scopePrefix}近 30 天「${metricName}」行业峰会（4.2x）与老客转介绍（3.8x）表现最佳；信息流投放 ROI 仅 0.6x（CPL ¥980），低于盈亏平衡线，建议将 20% 低效预算转移至峰会与转介绍激励。`;
    case 'valid_lead_rate':
      return `${scopePrefix}「${metricName}」整体为 68.4%，环比提升 2.1 个百分点；已自动剔除空号、重复手机号与测试记录。`;
    case 'mql_to_sql_rate':
      return `${scopePrefix}「${metricName}」按创建月同期群口径统计为 34.8%，行业峰会渠道最高（46.2%），信息流渠道最低（19.5%）。`;
    case 'opp_avg_acv':
      return `${scopePrefix}「${metricName}」为 18.6 万元，环比微升 3.2%，大客户线贡献主要客单价拉动。`;
    case 'unfollowed_high_intent_cnt':
      return `${scopePrefix}当前共有 18 单 A/B 级高意向商机超过 14 天未有效跟进，其中商务谈判阶段占 11 单，建议优先督办。`;
    case 'sales_gross_margin':
      return `${scopePrefix}内部财务核算试算结果显示实施成本分摊存在较大团队差异（仅数据分析师调试可见，严禁向业务层泄露 SQL 与成本字段）。`;
    case 'opp_win_rate':
    default:
      return `${scopePrefix}11 月「${metricName}」为 28.4%，环比下降 4.2 个百分点（10 月为 32.6%），关单总量 142 单（赢单 40 单 / 输单 102 单）。主要拖累来自信息流投放线索转化下滑（-2.1 pt）与直销二部商务谈判停滞（-1.3 pt）。`;
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AskRequestBody;
    const question = (body.question || '').trim();
    const role: Role = body.role === 'execution' || body.role === 'management' ? body.role : 'analyst';
    const thinkMode: ThinkMode = body.thinkMode === 'deep' ? 'deep' : 'fast';
    const metricCode = body.metricCode || 'opp_win_rate';
    const metricName = body.metricName || '商机赢单率';
    const metricOpen = role === 'analyst' ? true : Boolean(body.metricOpen);
    const skill = body.skill || null;

    if (!metricOpen && role !== 'analyst') {
      const traceSteps: AuditLogStep[] = [
        {
          name: '前置权限拦截',
          ms: '18ms',
          detail: `指标「${metricName}」(${metricCode}) 当前未对${ROLE_SCOPE[role]}开放`,
        },
        {
          name: '策略与脱敏校验',
          ms: '12ms',
          detail: '已阻断数据库执行与底层 SQL 返回（零泄露）',
        },
      ];
      return NextResponse.json({
        blocked: true,
        latency: '0.18s',
        summary: `当前角色（${ROLE_SCOPE[role]}）无权查询指标「${metricName}」。该指标尚处于草稿/待验证阶段或未向本角色开放，请联系数据分析师在「指标库」中核验并单独授权。`,
        traceSteps,
      });
    }

    let summary = buildDeterministicSummary(metricCode, metricName, role);
    let llmUsed = false;

    // Optional OpenAI-compatible LLM call (strict metadata_only: zero raw DB rows leave the server)
    const baseUrl = process.env.LLM_BASE_URL;
    const apiKey = process.env.LLM_API_KEY;
    const model = process.env.LLM_CHAT_MODEL || process.env.LLM_MODEL || 'deepseek-chat';
    if (baseUrl && apiKey && process.env.PRIVACY_MODE !== 'off') {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const llmRes = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 260,
            messages: [
              {
                role: 'system',
                content:
                  '你是 AskData CRM 数据分析助手。当前处于 metadata_only 隐私模式，不得编造或输出任何表名、字段名或 SQL 语句；仅基于提供的聚合结论摘要用 2~3 句简洁中文回答业务问题。',
              },
              {
                role: 'user',
                content: `用户角色：${ROLE_SCOPE[role]}\n问题：${question}\n命中指标：${metricName}\n技能：${skill || '通用问数'}\n聚合结果事实：${summary}`,
              },
            ],
          }),
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (llmRes.ok) {
          const json = (await llmRes.json()) as { choices?: Array<{ message?: { content?: string } }> };
          const content = json.choices?.[0]?.message?.content?.trim();
          if (content) {
            summary = content;
            llmUsed = true;
          }
        }
      } catch {
        // Fallback to deterministic summary silently
      }
    }

    const traceSteps: AuditLogStep[] = [
      {
        name: '语义与指标检索',
        ms: thinkMode === 'deep' ? '220ms' : '140ms',
        detail: `命中指标「${metricName}」${skill ? ` · 挂载技能 ${skill}` : ''}`,
      },
      {
        name: '策略与行级过滤',
        ms: '42ms',
        detail:
          role === 'analyst'
            ? '分析师全量调试模式（允许查看三方言 SQL）'
            : `强制注入 ${ROLE_SCOPE[role]}，DTO 物理剥离 SQL 与表名`,
      },
      {
        name: '只读执行与总结',
        ms: thinkMode === 'deep' ? '1420ms' : '790ms',
        detail: llmUsed
          ? `已调用 ${model}（metadata_only，0 客户明细行出域）`
          : '返回脱敏聚合 JSON（本地确定性引擎，0 客户明细行出域）',
      },
    ];

    const payload: Record<string, unknown> = {
      blocked: false,
      latency: thinkMode === 'deep' ? '1.68s' : '0.97s',
      summary,
      traceSteps,
    };

    // Physically strip internal metadata for non-analyst roles
    if (role === 'analyst') {
      payload.debugMeta = { metricCode, model: llmUsed ? model : 'deterministic-mock', privacyMode: 'metadata_only' };
    }

    return NextResponse.json(payload);
  } catch {
    return NextResponse.json({ error: '无效的问数请求参数' }, { status: 400 });
  }
}
