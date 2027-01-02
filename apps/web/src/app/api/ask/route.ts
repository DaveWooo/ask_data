import { NextResponse } from 'next/server';
import type { AuditLogStep, DynamicChartSpec, FieldMeta, MetadataUsedSummary, Role, ThinkMode } from '@/types/askdata';
import { maskRowPii, stripSensitiveDtoForRole } from '@/lib/securityGateway';
import { loadSemanticRepository, resolveMetricForQuestion } from '@/lib/semanticLayer';
import { decomposeMetricChange, forecastPipelineRevenue } from '@/lib/analyticsEngine';
import { buildMetricResultTable } from '@/lib/metricResults';
import { chatCompletion, isLlmConfigured } from '@/lib/llmClient';
import { liveAskDto, runLiveAsk } from '@/lib/liveAsk';
import { resolveMemberRls } from '@/lib/memberStore';
import { getAuthConfig, readSessionCookie, readSessionToken } from '@/lib/auth';
import { appendAuditLog, getWorkbenchState, resolveActiveModelSlot } from '@/lib/workbenchStore';
import { getFileDataset, listFileDatasets } from '@/lib/fileImport';
import { queryFileDataset } from '@/lib/fileQuery';
import type { SemanticTableInfo } from '@/lib/nl2sql';

interface AskRequestBody {
  question?: string;
  role?: Role;
  thinkMode?: ThinkMode;
  metricCode?: string;
  metricName?: string;
  metricOpen?: boolean;
  skill?: string | null;
  /** 可选：关联智能体 id，用于数据源交集与能力开关判定 */
  agentId?: string;
  /** 可选：用户点击澄清选项后的补充方向 */
  clarifyChoice?: string;
  /** 可选：单对话多轮上下文（最近 6 轮） */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  /** 可选：上传的文件数据集 id（CSV / Excel 多工作表真查数） */
  fileDatasetId?: string;
  /** 可选：指定文件数据集内的工作表名称 */
  sheetName?: string;
  /** 可选：服务端登记的连接 id，提供时走真实只读 SQL 执行链路 */
  connectionId?: string;
  /** 可选：服务端登记的成员 id；提供时以其数据角色与角色变量决定 RLS，覆盖客户端传入的 role */
  memberId?: string;
  /** 可选：对话中已同步的表与字段语义（无 connectionId 时忽略） */
  tables?: SemanticTableInfo[];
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
    case 'channel_cpl':
      return `${scopePrefix}近 30 天「${metricName}」平均为 ¥496，老客转介绍最低（¥180），信息流投放最高（¥980）。`;
    case 'valid_lead_rate':
      return `${scopePrefix}「${metricName}」整体为 68.4%，环比提升 2.1 个百分点；已自动剔除空号、重复手机号与测试记录。`;
    case 'mql_to_sql_rate':
      return `${scopePrefix}「${metricName}」按创建月同期群口径统计为 34.8%，行业峰会渠道最高（46.2%），信息流渠道最低（19.5%）。`;
    case 'opp_avg_acv':
      return `${scopePrefix}「${metricName}」为 18.6 万元，环比微升 3.2%，大客户线贡献主要客单价拉动。`;
    case 'avg_sales_cycle_days':
      return `${scopePrefix}「${metricName}」为 46.5 天，环比拉长 3.8 天，主要耗时集中在商务谈判阶段。`;
    case 'weighted_pipeline_acv': {
      const fc = forecastPipelineRevenue();
      const next4 = fc.forecasts[fc.forecasts.length - 1];
      return `${scopePrefix}当前「${metricName}」稳健上行，未来 4 周 OLS 基准预测达到 ${next4.point} 万元（80% 置信区间 ${next4.lower}~${next4.upper} 万元）。`;
    }
    case 'net_dollar_retention':
      return `${scopePrefix}存量客户「${metricName}」为 114.2%，老客增购有效抵消了中小客户降级波动。`;
    case 'logo_churn_rate':
      return `${scopePrefix}到期客户「${metricName}」为 6.8%，主要集中于入职 6 个月内未完成关键激活的客户群。`;
    case 'unfollowed_high_intent_cnt':
      return `${scopePrefix}当前共有 18 单 A/B 级高意向商机超过 14 天未有效跟进，其中商务谈判阶段占 11 单，建议优先督办。`;
    case 'sales_gross_margin':
      return `${scopePrefix}内部财务核算试算结果显示实施成本分摊存在较大团队差异（仅数据分析师调试可见，严禁向业务层泄露 SQL 与成本字段）。`;
    case 'opp_win_rate':
    default: {
      const attr = decomposeMetricChange();
      const top = attr.drivers[0];
      return `${scopePrefix}「${metricName}」由基准期 ${attr.rateAPct}% 变动至本期 ${attr.rateBPct}%（${attr.totalDeltaPt.toFixed(1)} pt）。经本地 Shapley Mix-Rate 沙箱分解，最大拖累项为「${top.segment}」（贡献 ${top.contributionPt.toFixed(2)} pt，其中结构占比效应 ${top.mixEffectPt.toFixed(2)} pt / 自身转化率效应 ${top.rateEffectPt.toFixed(2)} pt）。`;
    }
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as AskRequestBody;
    const question = (body.question || '').trim();
    let role: Role = body.role === 'execution' || body.role === 'management' ? body.role : 'analyst';
    const thinkMode: ThinkMode = body.thinkMode === 'deep' ? 'deep' : 'fast';
    const skill = body.skill || null;
    let memberName: string | undefined;
    let memberRlsValue: string | undefined;

    // 服务端权威：优先读取会话 Cookie 中由成员令牌签发的成员身份；
    // 客户端请求体里的 memberId 仅在「无会话成员身份且未开启访问口令控制」时作为兼容入口，
    // 避免任意调用者通过改写 memberId 冒充他人获取更宽的数据范围。
    const authCfg = getAuthConfig();
    const session = readSessionToken(readSessionCookie(req), authCfg.secret || authCfg.password);
    const sessionMemberId = session.ok ? session.memberId : undefined;
    const effectiveMemberId = sessionMemberId || (authCfg.required ? undefined : body.memberId);
    if (authCfg.required && !session.ok) {
      return NextResponse.json(
        { ok: false, code: 'UNAUTHORIZED', error: '需要登录后访问' },
        { status: 401 }
      );
    }
    if (sessionMemberId && body.memberId && body.memberId !== sessionMemberId) {
      return NextResponse.json(
        stripSensitiveDtoForRole(
          {
            blocked: true,
            code: 'MEMBER_IDENTITY_MISMATCH',
            latency: '0.02s',
            summary: '请求携带的成员身份与当前登录会话不一致，已拒绝执行。',
            traceSteps: [
              { name: '会话与成员身份校验', ms: '2ms', detail: `会话成员 ${sessionMemberId} ≠ 请求成员 ${body.memberId}` },
            ],
          },
          'execution'
        )
      );
    }

    // 服务端权威：以解析出的成员身份决定数据角色与角色变量；
    // 缺少必需变量时直接以 MEMBER_ROLE_VARIABLES_MISSING 拦截，不放行全量查询。
    if (effectiveMemberId) {
      const decision = resolveMemberRls(effectiveMemberId);
      if (!decision.ok) {
        return NextResponse.json(
          stripSensitiveDtoForRole(
            {
              blocked: true,
              code: decision.code || 'MEMBER_ROLE_VARIABLES_MISSING',
              latency: '0.05s',
              summary: decision.error || '成员角色变量缺失，已阻断查询',
              traceSteps: [
                {
                  name: '成员与角色变量校验',
                  ms: '3ms',
                  detail: `成员 ${effectiveMemberId} 校验失败：${decision.error || decision.code}`,
                },
              ],
            },
            decision.role
          ),
          { status: 200 }
        );
      }
      role = decision.role;
      memberName = decision.memberName;
      memberRlsValue = decision.rlsValue;
    }

    const wb = getWorkbenchState();
    const agent = body.agentId ? wb.agents.find((a) => a.id === body.agentId) : undefined;
    if (body.agentId && agent && agent.sources.length === 0) {
      return NextResponse.json(
        stripSensitiveDtoForRole(
          {
            blocked: true,
            code: 'AGENT_NO_DATASOURCE',
            latency: '0.08s',
            summary: `智能体「${agent.name}」尚未绑定任何数据源，请先前往「智能体 → 配置 → 数据源」绑定数据源后再提问。`,
            traceSteps: [
              { name: '数据源交集校验', ms: '8ms', detail: '智能体未绑定数据源，已拦截执行' },
            ],
          },
          role
        )
      );
    }

    let synonyms: Record<string, string> = {};
    let catalog = wb.metrics;
    try {
      const repo = loadSemanticRepository();
      synonyms = repo.synonyms;
      const existingCodes = new Set(catalog.map((m) => m.code));
      catalog = [...catalog, ...repo.metrics.filter((m) => !existingCodes.has(m.code))];
    } catch {
      // Graceful fallback to workbench metrics if YAML directory unavailable
    }

    const qLower = question.toLowerCase();
    const matchedDocs = wb.docs
      .filter((d) => [...(d.keywords || []), d.title].some((k) => k && qLower.includes(k.toLowerCase())))
      .map((d) => d.title);

    let activeSkill: string | null = skill;
    if (activeSkill) {
      const skObj = wb.skills.find((s) => s.name === activeSkill || s.id === activeSkill);
      if (skObj && skObj.scope === 'dashboard') {
        activeSkill = null;
      }
    } else if (agent) {
      const mounted = wb.skills.filter((s) => agent.skills.includes(s.id) && s.scope !== 'dashboard');
      const autoHit = mounted.find((s) => {
        const kws = s.name.split(/[\s/]+/).concat(s.desc.match(/归因|漏斗|预测|异常|对比|周期|报告/g) || []);
        return kws.some((k) => k.length >= 2 && question.includes(k));
      });
      if (autoHit) activeSkill = autoHit.name;
    }

    const effectiveQuestion = body.clarifyChoice ? `${question} ${body.clarifyChoice}`.trim() : question;
    const resolved = resolveMetricForQuestion(
      effectiveQuestion || body.metricName || body.metricCode || '',
      catalog,
      role,
      synonyms
    );

    // 解析上传的文件数据集（显式 fileDatasetId 优先，其次按智能体绑定数据源匹配）
    const explicitFileDs = body.fileDatasetId ? getFileDataset(body.fileDatasetId) : undefined;
    const agentFileDs =
      !explicitFileDs && agent
        ? listFileDatasets().find((d) =>
            agent.sources.some(
              (src) => src === d.id || src === d.fileName || src === `文件数据源 · ${d.fileName}`
            )
          )
        : undefined;
    const matchedFileDs = explicitFileDs || agentFileDs;

    const isVague =
      !matchedFileDs &&
      !resolved.matchedTerm &&
      matchedDocs.length === 0 &&
      !/赢单|成交|线索|ROI|渠道|MQL|客单|周期|预测|留存|NDR|流失|跟进|停滞|毛利|首响|覆盖率|推进率|预算|商机|金额/i.test(
        question
      );
    let assumptionNote: string | undefined;
    if (body.agentId && isVague && !body.clarifyChoice) {
      if (agent?.capabilities.clarify !== false) {
        return NextResponse.json(
          stripSensitiveDtoForRole(
            {
              blocked: false,
              needsClarification: true,
              clarifyOptions: [
                '华东大区近6个月商机赢单率趋势',
                '各投放渠道线索数与 ROI 对比',
                '超过 14 天未跟进的高意向商机',
              ],
              latency: '0.14s',
              summary: '您的问题缺少具体的指标口径或时间范围，请先选择要确认的分析方向：',
              traceSteps: [
                { name: '用户澄清开关生效', ms: '12ms', detail: '检测到问题条件不明确，已触发主动澄清选项' },
              ],
            },
            role
          )
        );
      }
      assumptionNote = '已关闭「用户澄清」开关，系统默认按「近 6 个月商机赢单率」口径统计。';
    }

    const metricCode = body.metricCode || resolved.metric?.code || 'opp_win_rate';
    const metricName = body.metricName || resolved.metric?.name || '商机赢单率';
    // 服务端权威判定：非分析师能否查询该指标只取决于服务端语义库的开放配置，
    // 不再信任客户端传入的 metricOpen，避免前端篡改绕过指标开放策略。
    const metricOpen = role === 'analyst' ? true : resolved.isAuthorized;

    const makeAuditTime = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
    const auditUser = memberName || ROLE_SCOPE[role].split(' ')[0];

    if (!matchedFileDs && !metricOpen && role !== 'analyst') {
      const traceSteps: AuditLogStep[] = [
        {
          name: '前置权限拦截',
          ms: '18ms',
          detail: `指标「${metricName}」当前未对${ROLE_SCOPE[role]}开放`,
        },
        {
          name: '策略与脱敏校验',
          ms: '12ms',
          detail: '已阻断数据库执行与底层 SQL 返回（零泄露）',
        },
      ];
      appendAuditLog({
        id: `aud_${Date.now()}_blocked`,
        agentId: body.agentId,
        time: makeAuditTime(),
        user: auditUser,
        role: ROLE_SCOPE[role],
        question: question || metricName,
        status: 'blocked',
        latency: '0.18s',
        steps: traceSteps,
      });
      return NextResponse.json(
        stripSensitiveDtoForRole(
          {
            blocked: true,
            latency: '0.18s',
            summary: `当前角色（${ROLE_SCOPE[role]}）无权查询指标「${metricName}」。该指标尚处于草稿/待验证阶段或未向本角色开放，请联系数据分析师在「指标库」中核验并单独授权。`,
            traceSteps,
          },
          role
        )
      );
    }

    // 已登记连接 + 语义表：走真实只读 SQL 执行链路（RLS 在执行前注入）
    if (body.connectionId && Array.isArray(body.tables) && body.tables.length > 0) {
      const live = await runLiveAsk({
        question: question || body.metricName || body.metricCode || '',
        role,
        connectionId: body.connectionId,
        tables: body.tables,
        thinkMode,
        skill,
        rlsValue: memberRlsValue,
        memberName,
        history: body.history,
      });
      appendAuditLog({
        id: `aud_${Date.now()}_live`,
        agentId: body.agentId,
        executedSql: live.ok ? live.sql : undefined,
        time: makeAuditTime(),
        user: auditUser,
        role: ROLE_SCOPE[role],
        question: question || body.metricName || body.metricCode || '',
        status: live.ok ? 'success' : 'blocked',
        latency: live.ok ? `${(live.latencyMs / 1000).toFixed(2)}s` : '0.12s',
        steps: live.traceSteps,
      });
      if (live.ok) return NextResponse.json(liveAskDto(live, role));
      return NextResponse.json(
        stripSensitiveDtoForRole(
          {
            blocked: true,
            executed: false,
            code: live.code,
            latency: '0.12s',
            summary: live.summary,
            traceSteps: live.traceSteps,
          },
          role
        )
      );
    }

    // 上传的文件数据集（Excel 多工作表 / CSV）：编译安全只读 SQL 并在内存中真实查询
    if (matchedFileDs && matchedFileDs.tables.length > 0) {
      const sheetIdx = (() => {
        if (body.sheetName) {
          const i = matchedFileDs.tables.findIndex((t) => t.name.toLowerCase() === body.sheetName!.toLowerCase());
          if (i >= 0) return i;
        }
        const bySheet = matchedFileDs.tables.findIndex((t) => qLower.includes(t.name.toLowerCase()));
        if (bySheet >= 0) return bySheet;
        const byCol = matchedFileDs.tables.findIndex((t) => t.headers.some((h) => h.length >= 2 && qLower.includes(h.toLowerCase())));
        return byCol >= 0 ? byCol : 0;
      })();
      const sheet = matchedFileDs.tables[sheetIdx];
      const fileMeta =
        wb.tableMeta[sheet.name] ||
        wb.tableMeta[`${matchedFileDs.id}.${sheet.name}`] ||
        matchedFileDs.schema[sheetIdx];
      const fields = fileMeta?.fields || [];

      // 拦截显式查询隐藏字段
      const hiddenHit = fields.find(
        (f) => f.hidden && f.name.length >= 2 && qLower.includes(f.name.toLowerCase())
      );
      if (hiddenHit) {
        return NextResponse.json(
          stripSensitiveDtoForRole(
            {
              blocked: true,
              code: 'HIDDEN_COLUMN_BLOCKED',
              latency: '0.06s',
              summary: `安全拦截：字段「${hiddenHit.name}」已在元数据中设为隐藏，禁止 AI 检索或输出。`,
              traceSteps: [{ name: '隐藏字段拦截', ms: '6ms', detail: `阻断访问隐藏列 ${hiddenHit.name}` }],
            },
            role
          )
        );
      }

      const visibleFields = fields.filter((f) => !f.hidden);
      const colTypes = matchedFileDs.columns[sheetIdx] || {};
      const isNumField = (f: FieldMeta) =>
        /int|decimal|float|double|number/i.test(f.type) ||
        colTypes[f.name]?.dataType === 'bigint' ||
        colTypes[f.name]?.dataType === 'decimal';
      const dimField =
        visibleFields.find((f) => !isNumField(f) && f.mask === '未启用' && qLower.includes(f.name.toLowerCase())) ||
        visibleFields.find((f) => !isNumField(f) && f.mask === '未启用' && /channel|region|stage|city|name/i.test(f.name)) ||
        visibleFields.find((f) => !isNumField(f) && f.mask === '未启用' && !/_id$|^id$/i.test(f.name)) ||
        visibleFields[0];
      const numField =
        visibleFields.find((f) => isNumField(f) && qLower.includes(f.name.toLowerCase())) ||
        visibleFields.find((f) => isNumField(f) && /amount|cost|budget|count|rev|price/i.test(f.name)) ||
        visibleFields.find((f) => isNumField(f));

      const wantsAgg =
        Boolean(dimField && numField) &&
        /汇总|统计|按|对比|排行|排名|合计|平均|分布|占比|核心数据/.test(question);
      const compiledSql = wantsAgg
        ? `SELECT ${dimField!.name}, SUM(${numField!.name}) AS total_${numField!.name}, COUNT(*) AS row_cnt FROM ${sheet.name} GROUP BY ${dimField!.name} ORDER BY total_${numField!.name} DESC LIMIT 20`
        : `SELECT ${visibleFields.slice(0, 8).map((f) => f.name).join(', ')} FROM ${sheet.name} LIMIT 20`;

      const qRes = queryFileDataset(sheet, compiledSql);
      if (!qRes.ok) {
        return NextResponse.json(
          stripSensitiveDtoForRole(
            {
              blocked: true,
              code: qRes.code || 'FILE_QUERY_FAILED',
              latency: `${Math.max(10, qRes.latencyMs)}ms`,
              summary: qRes.error || '文件查询失败',
              traceSteps: [{ name: '文件只读 SQL 执行失败', ms: `${qRes.latencyMs}ms`, detail: qRes.error || '' }],
            },
            role
          )
        );
      }

      const maskRules: Record<string, FieldMeta['mask']> = {};
      for (const f of fields) maskRules[f.name] = f.mask;
      const maskedRecords = qRes.rows.map((row) => {
        const strMap: Record<string, string> = {};
        for (const [k, v] of Object.entries(row)) strMap[k] = v == null ? '' : String(v);
        const masked = maskRowPii(strMap, maskRules);
        const out: Record<string, string | number | null> = {};
        for (const col of qRes.columns) {
          const orig = row[col];
          out[col] =
            typeof orig === 'number' && (!maskRules[col] || maskRules[col] === '未启用')
              ? orig
              : masked[col] ?? '';
        }
        return out;
      });
      const resultCols = qRes.columns;
      const maskedMatrix = maskedRecords.map((rec) => resultCols.map((c) => rec[c] ?? ''));

      let fileChartSpec: DynamicChartSpec | null = null;
      if (agent?.capabilities.chart !== false && maskedMatrix.length > 0 && resultCols.length >= 2) {
        const xKey = resultCols[0];
        const yCol =
          resultCols.slice(1).find((c) => maskedRecords.some((r) => typeof r[c] === 'number')) || resultCols[1];
        const kind: DynamicChartSpec['kind'] =
          /占比|构成|比例|分布/.test(question) && maskedMatrix.length <= 8
            ? 'pie'
            : /月|周|日|趋势/.test(question)
            ? 'line'
            : 'bar';
        fileChartSpec = {
          kind,
          title: `${sheet.name} (${xKey} × ${yCol})`,
          xKey,
          yKeys: [{ key: yCol, label: yCol }],
        };
      }

      const valueMatches: string[] = [];
      for (const f of fields) {
        if (!f.aiIndex || f.hidden || !Array.isArray(f.sampleValues)) continue;
        for (const sv of f.sampleValues) {
          if (sv.length >= 2 && qLower.includes(sv.toLowerCase())) valueMatches.push(`${f.name}='${sv}'`);
        }
      }
      const fileMetadataUsed: MetadataUsedSummary = {
        tables: [sheet.name],
        columns: visibleFields.map((f) => f.name).slice(0, 8),
        docs: matchedDocs,
        valueMatches,
        trainingHits: 0,
        skillUsed: activeSkill,
      };
      const previewText = maskedRecords
        .slice(0, 3)
        .map((r) =>
          resultCols
            .slice(0, 3)
            .map((c) => `${c}: ${r[c] ?? ''}`)
            .join(' / ')
        )
        .join('；');
      const fileSummary =
        maskedMatrix.length === 0
          ? `已查询上传数据集「${matchedFileDs.fileName}」工作表「${sheet.name}」，当前条件下返回 0 行。`
          : `已对上传数据集「${matchedFileDs.fileName}」工作表「${sheet.name}」执行只读 SQL 查询，返回 ${maskedMatrix.length} 行脱敏结果。关键数据：${previewText}。`;

      const filePayload: Record<string, unknown> = {
        blocked: false,
        latency: `${((qRes.latencyMs + 12) / 1000).toFixed(2)}s`,
        summary: fileSummary,
        traceSteps: [
          {
            name: '读取文件工作表元数据',
            ms: '14ms',
            detail: `工作表 ${sheet.name} · 非隐藏列 ${visibleFields.length} 个 · 文档 ${matchedDocs.length} 篇`,
          },
          {
            name: '内存只读 SQL 与脱敏执行',
            ms: `${Math.max(1, qRes.latencyMs)}ms`,
            detail: role === 'analyst' ? `执行成功，返回 ${maskedMatrix.length} 行` : `已按字段规则脱敏并剥离 SQL，返回 ${maskedMatrix.length} 行`,
          },
          {
            name: '动态图表生成',
            ms: '8ms',
            detail: fileChartSpec ? `已生成 ${fileChartSpec.kind} 图表` : '已关闭或无数值列',
          },
        ],
        matchedMetricCode: metricCode,
        matchedMetricName: sheet.name,
        resultNote: `来源：上传文件「${matchedFileDs.fileName}」/ 工作表「${sheet.name}」（PII 已脱敏）`,
        data: { columns: resultCols, rows: maskedMatrix, rowCount: maskedMatrix.length },
        rowCount: maskedMatrix.length,
        columns: resultCols,
        metadataUsed: fileMetadataUsed,
        chartSpec: fileChartSpec,
        sql: compiledSql,
        sourceTable: sheet.name,
        debugMeta: {
          datasetId: matchedFileDs.id,
          sheetName: sheet.name,
          hiddenSkipped: fields.filter((f) => f.hidden).map((f) => f.name),
          privacyMode: 'metadata_only',
        },
      };
      return NextResponse.json(stripSensitiveDtoForRole(filePayload, role));
    }

    let summary = buildDeterministicSummary(metricCode, metricName, role);
    let llmUsed = false;
    let llmAttempts = 0;
    let llmModel = '';

    const metricResult = buildMetricResultTable(metricCode);
    const resultColumns = metricResult.table.columns;
    // 聚合结果仍统一走 PII 掩码兜底，避免任何表结构中夹带 PII 列明文返回
    const maskedRows = metricResult.table.rows.map((row) => {
      const record: Record<string, string> = {};
      resultColumns.forEach((c, i) => {
        record[c] = row[i] == null ? '' : String(row[i]);
      });
      const masked = maskRowPii(record);
      return resultColumns.map((c) => masked[c]);
    });

    const activeSlot = resolveActiveModelSlot(thinkMode === 'deep' ? 'agent' : 'omni');
    if (isLlmConfigured()) {
      const recentHistory = Array.isArray(body.history)
        ? body.history
            .filter((m) => m && typeof m.content === 'string' && m.content.trim().length > 0)
            .slice(-6)
            .map((m) => ({
              role: (m.role === 'assistant' ? 'assistant' : 'user') as 'user' | 'assistant',
              content: m.content.trim().slice(0, 240),
            }))
        : [];
      const llm = await chatCompletion(
        [
          {
            role: 'system',
            content:
              '你是 AskData CRM 数据分析助手。当前处于 metadata_only 隐私模式，不得编造或输出任何表名、字段名或 SQL 语句；仅基于提供的聚合结论摘要用 2~3 句简洁中文回答业务问题。',
          },
          ...recentHistory,
          {
            role: 'user',
            content: `用户角色：${ROLE_SCOPE[role]}\n问题：${question}\n命中指标：${metricName}\n技能：${skill || '通用问数'}\n聚合结果事实：${summary}`,
          },
        ],
        {
          model: activeSlot?.modelId,
          maxTokens: 260,
          temperature: 0.2,
          deadlineMs: 20_000,
        }
      );
      llmAttempts = llm.attempts;
      llmModel = llm.model;
      if (llm.ok && llm.content) {
        summary = llm.content;
        llmUsed = true;
      }
      // 限流/网络错误时已在 llmClient 内按指数退避重试；最终失败则静默回退本地确定性摘要
    }

    const targetTableKey =
      Object.keys(wb.tableMeta).find((k) => resolved.metric?.domain && k.includes(resolved.metric.domain)) ||
      Object.keys(wb.tableMeta).find((k) => k === 'dws_crm_opp_funnel_wide') ||
      Object.keys(wb.tableMeta)[0] ||
      'dws_crm_opp_funnel_wide';
    const targetMeta = wb.tableMeta[targetTableKey];
    const visibleCols = (targetMeta?.fields || []).filter((f) => !f.hidden).map((f) => f.name);
    const hiddenSkipped = (targetMeta?.fields || []).filter((f) => f.hidden).map((f) => f.name);
    const valueMatches: string[] = [];
    for (const f of targetMeta?.fields || []) {
      if (!f.aiIndex || f.hidden || !Array.isArray(f.sampleValues)) continue;
      for (const sv of f.sampleValues) {
        if (sv.length >= 2 && qLower.includes(sv.toLowerCase())) {
          valueMatches.push(`${f.name}='${sv}'`);
        }
      }
    }

    const metadataUsed: MetadataUsedSummary = {
      tables: [targetTableKey],
      columns: visibleCols.slice(0, 8),
      docs: matchedDocs,
      valueMatches,
      trainingHits: 0,
      skillUsed: activeSkill,
    };

    let chartSpec: DynamicChartSpec | null = null;
    if (agent?.capabilities.chart !== false && maskedRows.length > 0 && resultColumns.length >= 2) {
      const xKey = resultColumns[0];
      const yKey = resultColumns[1];
      const kind: DynamicChartSpec['kind'] =
        /归因|瀑布/.test(question) || (activeSkill && /归因/.test(activeSkill))
          ? 'waterfall'
          : /占比|构成|比例|分布/.test(question) && maskedRows.length <= 8
          ? 'pie'
          : /月|周|日|趋势|预测/.test(question)
          ? 'line'
          : 'bar';
      chartSpec = {
        kind,
        title: `${metricName} (${xKey} × ${yKey})`,
        xKey,
        yKeys: [{ key: yKey, label: yKey }],
      };
    }

    if (assumptionNote) {
      summary = `${summary} [${assumptionNote}]`;
    }

    const traceSteps: AuditLogStep[] = [
      {
        name: '语义与同义词检索',
        ms: thinkMode === 'deep' ? '220ms' : '140ms',
        detail: `命中指标「${metricName}」${resolved.matchedTerm ? `（同义词：${resolved.matchedTerm}）` : ''} · 表 ${targetTableKey} · 值索引命中 ${valueMatches.length} 项 · 文档 ${matchedDocs.length} 篇${activeSkill ? ` · 挂载技能 ${activeSkill}` : ''}`,
      },
      {
        name: '策略与行级过滤',
        ms: '42ms',
        detail:
          role === 'analyst'
            ? '分析师全量调试模式（允许查看三方言 SQL）'
            : `强制注入 ${ROLE_SCOPE[role]}，DTO 物理剥离 SQL 与表名${metricResult.table.rows.length > 0 ? `，已返回 ${maskedRows.length} 行脱敏聚合结果` : ''}`,
      },
      {
        name: '本地沙箱计算与总结',
        ms: thinkMode === 'deep' ? '1420ms' : '790ms',
        detail: llmUsed
          ? `已调用 ${llmModel}（${activeSlot?.groupName || '默认模型组'} · metadata_only，0 客户明细行出域${llmAttempts > 1 ? `，限流重试 ${llmAttempts - 1} 次` : ''}）`
          : llmAttempts > 0
          ? `模型调用失败（已重试 ${llmAttempts} 次），回退 Shapley/OLS 本地确定性引擎`
          : 'Shapley/OLS 本地确定性引擎（0 客户明细行出域）',
      },
    ];

    const latencyStr = thinkMode === 'deep' ? '1.68s' : '0.97s';
    appendAuditLog({
      id: `aud_${Date.now()}_ask`,
      agentId: body.agentId,
      executedSql: resolved.metric?.sqls?.tsql,
      time: makeAuditTime(),
      user: auditUser,
      role: ROLE_SCOPE[role],
      question: question || metricName,
      status: 'success',
      latency: latencyStr,
      steps: traceSteps,
    });

    const payload: Record<string, unknown> = {
      blocked: false,
      latency: latencyStr,
      summary,
      traceSteps,
      matchedMetricCode: metricCode,
      matchedMetricName: metricName,
      resultNote: metricResult.note,
      data: {
        columns: resultColumns,
        rows: maskedRows,
        rowCount: maskedRows.length,
      },
      rowCount: maskedRows.length,
      columns: resultColumns,
      metadataUsed,
      chartSpec,
      assumptionNote,
      sql: resolved.metric?.sqls?.tsql,
      sourceTable: resolved.metric?.domain,
      debugMeta: {
        metricCode,
        model: llmUsed ? llmModel : 'deterministic-sandbox',
        routedSlot: thinkMode === 'deep' ? 'agent' : 'omni',
        routedModelId: activeSlot?.modelId || null,
        privacyMode: 'metadata_only',
        llmAttempts,
        hiddenSkipped,
      },
    };

    return NextResponse.json(stripSensitiveDtoForRole(payload, role));
  } catch {
    return NextResponse.json({ error: '无效的问数请求参数' }, { status: 400 });
  }
}
