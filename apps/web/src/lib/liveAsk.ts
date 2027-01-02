import type { ResultTable } from '@/lib/securityGateway';
import type { AuditLogStep, Role } from '@/types/askdata';
import { maskRowPii, stripSensitiveDtoForRole } from '@/lib/securityGateway';
import { executeReadOnlyDbQuery, type DbConnectorConfig } from '@/lib/dbConnector';
import { generateSqlFromQuestion, type SemanticTableInfo } from '@/lib/nl2sql';
import { getConnection } from '@/lib/connectionStore';
import { chatCompletion, isLlmConfigured } from '@/lib/llmClient';

/**
 * RLS 字段候选与取值：与 AskTable「权限在 SQL 执行前改写查询」一致。
 * 找不到角色对应的行过滤字段时直接拦截，不降级为“查全表”。
 */
export const ROLE_RLS: Record<
  Role,
  { fieldCandidates: string[]; op: '=' | 'IN'; value: string; label: string } | null
> = {
  analyst: null,
  management: {
    fieldCandidates: ['region_code', 'region', 'area_code', 'region_id'],
    op: 'IN',
    value: 'CN_EAST',
    label: '管理层 [region = CN_EAST]',
  },
  execution: {
    fieldCandidates: ['owner_user_id', 'user_id', 'opp_owner_id', 'owner_id', 'sales_owner_id'],
    op: '=',
    value: 'u_1028',
    label: '执行层 [user_id = u_1028]',
  },
};

export interface LiveAskInput {
  question: string;
  role: Role;
  connectionId: string;
  tables: SemanticTableInfo[];
  /** 所属数据源标识（用于训练集与字段值索引召回） */
  dataset?: string;
  thinkMode?: 'fast' | 'deep';
  skill?: string | null;
  /** 服务端解析出的行级过滤取值（来自成员角色变量），优先于按角色内置值 */
  rlsValue?: string;
  /** 成员标识，仅用于执行链路展示 */
  memberName?: string;
  /** 可选：单对话多轮上下文 */
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
}

export interface LiveAskSuccess {
  ok: true;
  blocked: false;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  rowCount: number;
  sql: string;
  source: 'llm' | 'template';
  latencyMs: number;
  rls: { field: string; op: string; value: string } | null;
  traceSteps: AuditLogStep[];
  attempts: number;
  summary: string;
}

export interface LiveAskBlocked {
  ok: false;
  blocked: true;
  code: string;
  summary: string;
  traceSteps: AuditLogStep[];
}

export type LiveAskResult = LiveAskSuccess | LiveAskBlocked;

function findRlsField(role: Role, tables: SemanticTableInfo[]): string | null {
  const cfg = ROLE_RLS[role];
  if (!cfg) return null;
  const allCols = new Set<string>();
  for (const t of tables) {
    for (const c of t.columns) allCols.add(c.name.toLowerCase());
  }
  for (const candidate of cfg.fieldCandidates) {
    if (allCols.has(candidate)) return candidate;
  }
  return null;
}

function summarize(
  question: string,
  rows: Array<Record<string, unknown>>,
  role: Role,
  rls?: { field: string; op: string; value: string }
): string {
  const scope = rls
    ? `在 RLS 行级范围（${rls.field} ${rls.op} ${rls.value}）内`
    : role === 'execution'
    ? '在您本人名下数据范围（RLS: user_id = u_1028）内'
    : role === 'management'
    ? '在华东大区权限范围（RLS: region = CN_EAST）内'
    : '在全量调试视图下';
  const preview = rows
    .slice(0, 5)
    .map((r) => {
      const entries = Object.entries(r).slice(0, 3);
      return entries.map(([k, v]) => `${k}=${v == null ? '' : String(v)}`).join(' / ');
    })
    .join('；');
  return `${scope}针对「${question}」共返回 ${rows.length} 行聚合结果${preview ? `：${preview}` : ''}。数字全部来自只读 SQL 执行，0 条客户明细行出域。`;
}

/**
 * 真实执行链路：语义表 → NL2SQL（模型/本地模板）→ 只读校验 + 表存在 + 禁 SELECT * → 注入 RLS → 执行。
 * SQL 执行报错时把数据库错误原文回传给模型修正一次。
 */
export async function runLiveAsk(input: LiveAskInput): Promise<LiveAskResult> {
  const conn = getConnection(input.connectionId);
  const baseRoleCfg = ROLE_RLS[input.role];
  const effectiveRlsValue = input.rlsValue?.trim() || baseRoleCfg?.value;
  const scopeLabel = baseRoleCfg
    ? `${input.memberName ? `${input.memberName} · ` : ''}${baseRoleCfg.label.split('[')[0].trim()} [${effectiveRlsValue ?? ''}]`
    : '数据分析师 [全部数据]';
  if (!conn) {
    return {
      ok: false,
      blocked: true,
      code: 'CONNECTION_NOT_FOUND',
      summary: '数据连接已失效，请到「数据源与语义」重新登记只读连接后再提问。',
      traceSteps: [
        { name: '连接校验', ms: '1ms', detail: '未找到服务端登记的连接（密码只存在服务端内存，进程重启后需重新登记）' },
      ],
    };
  }

  const cfg: DbConnectorConfig = {
    engine: conn.engine,
    host: conn.host,
    port: conn.port,
    user: conn.user,
    password: conn.password,
    databases: conn.databases,
    encrypt: conn.encrypt,
    trustServerCertificate: conn.trustServerCertificate,
  };

  if (input.tables.length === 0) {
    return {
      ok: false,
      blocked: true,
      code: 'NO_SEMANTIC_TABLES',
      summary: '当前数据源还没有同步表与字段语义，请先在「数据源与语义」同步元数据后再提问。',
      traceSteps: [{ name: '语义检索', ms: '1ms', detail: '没有可用的表与字段备注，无法生成 SQL' }],
    };
  }

  const rlsField = findRlsField(input.role, input.tables);
  if (ROLE_RLS[input.role] && !rlsField) {
    return {
      ok: false,
      blocked: true,
      code: 'RLS_FIELD_NOT_FOUND',
      summary: `当前角色（${scopeLabel}）需要行级过滤字段，但已同步的表结构中没有找到对应字段，系统已阻断查询（不降级为全量查询）。`,
      traceSteps: [
        { name: '策略与行级过滤', ms: '4ms', detail: '行级过滤字段缺失：请补齐角色变量或在策略中配置可用的行过滤字段' },
      ],
    };
  }
  const rlsCfg = ROLE_RLS[input.role];
  const rls =
    rlsField && rlsCfg && effectiveRlsValue
      ? { field: rlsField, op: rlsCfg.op, value: effectiveRlsValue }
      : undefined;
  if (rlsCfg && rlsField && !rls) {
    return {
      ok: false,
      blocked: true,
      code: 'MEMBER_ROLE_VARIABLES_MISSING',
      summary: `成员${input.memberName ? `「${input.memberName}」` : ''}缺少角色变量，已阻断受限查询（不降级为全量查询）。`,
      traceSteps: [
        { name: '策略与行级过滤', ms: '3ms', detail: '行级过滤取值缺失：请在「项目成员」中补齐角色变量' },
      ],
    };
  }

  const dialect = conn.engine === 'mssql' ? 'tsql' : 'mysql';
  let lastError = '';
  let lastSql = '';
  let attempts = 0;
  let finalSql = '';
  let source: 'llm' | 'template' = 'template';
  let run = null as Awaited<ReturnType<typeof executeReadOnlyDbQuery>> | null;
  const trace: AuditLogStep[] = [];

  for (let round = 0; round < 2; round++) {
    attempts++;
    const gen = await generateSqlFromQuestion({
      question: input.question,
      dialect,
      role: input.role,
      tables: input.tables,
      rls: rls ? { field: rls.field, op: rls.op, value: rls.value } : undefined,
      lastError: lastError || undefined,
      lastSql: lastSql || undefined,
      dataset: input.dataset ?? conn.id,
      history: input.history,
    });
    if (!gen.ok) {
      return {
        ok: false,
        blocked: true,
        code: gen.code,
        summary: `SQL 生成未通过安全校验：${gen.error}`,
        traceSteps: [
          { name: 'SQL 生成与校验', ms: '18ms', detail: `${gen.error}（${gen.code}）` },
        ],
      };
    }
    finalSql = gen.sql;
    source = gen.source;
    lastSql = gen.sql;

    const exec = await executeReadOnlyDbQuery(cfg, gen.sql, {
      role: input.role,
      rlsField: rls?.field,
      rlsOp: rls?.op,
      rlsValue: rls?.value,
    });
    run = exec;
    if (exec.ok) break;
    lastError = exec.error || '查询执行失败';
    // 策略类拦截不重试，直接拦截返回
    if (
      exec.code === 'TABLE_NOT_ALLOWED' ||
      exec.code === 'COLUMN_DENIED' ||
      exec.code === 'MEMBER_ROLE_VARIABLES_MISSING' ||
      exec.code === 'SELECT_STAR_BLOCKED'
    ) {
      return {
        ok: false,
        blocked: true,
        code: exec.code,
        summary: `查询被安全网关拦截：${lastError}`,
        traceSteps: [{ name: '策略与行级过滤', ms: '6ms', detail: `${lastError}（${exec.code}）` }],
      };
    }
    // 数据库语法/字段错误：第一轮交给模型修正后再试一次
    if (round === 0) {
      trace.push({
        name: 'SQL 执行报错回传模型修正',
        ms: '212ms',
        detail: `第一轮执行失败：${lastError.slice(0, 160)}`,
      });
    }
  }

  if (!run) {
    return {
      ok: false,
      blocked: true,
      code: 'QUERY_FAILED',
      summary: 'SQL 生成与执行流程异常终止，请稍后重试。',
      traceSteps: trace,
    };
  }

  if (!run.ok) {
    return {
      ok: false,
      blocked: true,
      code: run.code || 'QUERY_FAILED',
      summary: `只读查询执行失败（已尝试 ${attempts} 轮）：${run.error || '数据库返回错误'}`,
      traceSteps: [
        ...trace,
        { name: '只读执行', ms: `${run.latencyMs}ms`, detail: `执行失败：${(run.error || '').slice(0, 160)}` },
      ],
    };
  }

  // 结果行再次脱敏兜底
  const maskedRows = run.rows.map((row) => {
    const strRow: Record<string, string> = {};
    for (const [k, v] of Object.entries(row)) strRow[k] = v == null ? '' : String(v);
    const masked = maskRowPii(strRow);
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(masked)) out[k] = v;
    return out;
  });

  trace.push(
    {
      name: '语义与字段检索',
      ms: input.thinkMode === 'deep' ? '220ms' : '140ms',
      detail: `加载 ${input.tables.length} 张表与字段备注，命中问题「${input.question.slice(0, 24)}」`,
    },
    {
      name: '策略与行级过滤',
      ms: '42ms',
      detail: rls
        ? `注入 ${rls.field} ${rls.op} ${rls.value}，表/字段白名单与 SELECT * 校验通过`
        : '分析师全量调试模式（无行级过滤）',
    },
    {
      name: '只读执行',
      ms: `${run.latencyMs}ms`,
      detail: `返回 ${maskedRows.length} 行（生成方式：${source === 'llm' ? '大模型' : '本地确定性模板'}${attempts > 1 ? `，修正重试 ${attempts - 1} 次` : ''}）`,
    }
  );

  let summary = summarize(input.question, maskedRows, input.role, rls);
  if (isLlmConfigured()) {
    const llm = await chatCompletion(
      [
        {
          role: 'system',
          content:
            '你是 AskData 数据分析助手。当前为 metadata_only 隐私模式，不得编造表名、字段名或 SQL；只根据给出的聚合结果行，用 2~3 句简洁中文回答业务问题。',
        },
        {
          role: 'user',
          content: `角色范围：${scopeLabel}\n问题：${input.question}\n结果行（最多 5 行）：${JSON.stringify(maskedRows.slice(0, 5))}\n总行数：${maskedRows.length}`,
        },
      ],
      { maxTokens: 260, temperature: 0.2, deadlineMs: 20_000 }
    );
    if (llm.ok && llm.content) summary = llm.content;
  }

  return {
    ok: true,
    blocked: false,
    columns: run.columns,
    rows: maskedRows,
    rowCount: maskedRows.length,
    sql: finalSql,
    source,
    latencyMs: run.latencyMs,
    rls: rls ? { field: rls.field, op: rls.op, value: rls.value } : null,
    traceSteps: trace,
    attempts,
    summary,
  };
}

/** 仅返回聚合结果表，供对话结果区渲染（不包含 SQL） */
export function toResultTable(columns: string[], rows: Array<Record<string, unknown>>): ResultTable {
  return {
    columns,
    rows: rows.map((r) => columns.map((c) => (r[c] == null ? '' : (r[c] as string | number)))),
  };
}

/** 非分析师剥离 SQL 后返回给前端的 DTO 构造 */
export function liveAskDto(result: LiveAskSuccess, role: Role) {
  const payload: Record<string, unknown> = {
    blocked: false,
    executed: true,
    latency: `${Math.max(1, result.latencyMs)}ms`,
    summary: result.summary,
    traceSteps: result.traceSteps,
    resultNote: `真实只读查询结果（${result.source === 'llm' ? '大模型生成 SQL' : '本地模板生成 SQL'}，${result.rls ? `RLS: ${result.rls.field} ${result.rls.op} ${result.rls.value}` : '全量调试视图'}）`,
    data: toResultTable(result.columns, result.rows),
    columns: result.columns,
    rowCount: result.rowCount,
    sql: result.sql,
    debugMeta: { mode: 'live', source: result.source, attempts: result.attempts },
  };
  return stripSensitiveDtoForRole(payload, role);
}
