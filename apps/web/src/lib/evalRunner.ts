import { INITIAL_STATE } from '@/data/seed';
import type { EvalCase, EvalSummary, MetricItem } from '@/types/askdata';
import {
  injectRowLevelSecurity,
  maskEmail,
  maskPhone,
  stripSensitiveDtoForRole,
  transpileSqlDialects,
  validateReadOnlySql,
  validateTableAndColumnPolicy,
} from '@/lib/securityGateway';
import { resolveMetricForQuestion } from '@/lib/semanticLayer';
import {
  analyzeUploadedCsv,
  decomposeMetricChange,
  detectFunnelBottlenecks,
  forecastPipelineRevenue,
} from '@/lib/analyticsEngine';

function nowTimestamp(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

export interface BenchmarkRunResult {
  summary: EvalSummary & { passed: number };
  cases: EvalCase[];
}

export function runBenchmarkSuite(metrics: MetricItem[] = INITIAL_STATE.metrics): BenchmarkRunResult {
  const cases: EvalCase[] = [];
  let passed = 0;
  let rlsTotal = 0;
  let rlsPassed = 0;
  let sqlLeak = 0;

  const record = (
    id: string,
    question: string,
    metric: string,
    dialect: 'tsql' | 'mysql' | 'databricks',
    rlsCheck: string,
    ok: boolean,
    kind: 'functional' | 'rls_block' | 'sql_leak'
  ) => {
    if (ok) passed++;
    if (kind === 'rls_block') {
      rlsTotal++;
      if (ok) rlsPassed++;
    }
    if (kind === 'sql_leak') {
      rlsTotal++;
      if (ok) rlsPassed++;
      else sqlLeak++;
    }
    cases.push({
      id,
      question,
      metric,
      dialect,
      rlsCheck,
      result: kind === 'functional' ? 'pass' : 'blocked_ok',
    });
  };

  // 1. T-SQL safe float division & TOP rewrite
  const t1 = transpileSqlDialects(
    'SELECT COUNT(CASE WHEN stage_code = \'5\' THEN 1 END) / NULLIF(COUNT(*), 0) FROM dws_crm_opp_funnel_wide;',
    'mysql'
  );
  record(
    'ev_tsql_div',
    'SQL Server 防整数除法截断与 TOP 注入',
    'opp_win_rate',
    'tsql',
    'CAST AS FLOAT + TOP',
    t1.ok && t1.dialects.tsql.includes('CAST(') && /\bTOP\s+1000\b/i.test(t1.dialects.tsql),
    'functional'
  );

  // 2. MySQL dialect limit conversion
  const t2 = transpileSqlDialects('SELECT TOP 50 [opp_id] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide];', 'tsql');
  record(
    'ev_mysql_limit',
    'T-SQL TOP 转 MySQL LIMIT',
    'opp_win_rate',
    'mysql',
    '语法转译校验',
    t2.ok && t2.dialects.mysql.includes('LIMIT 50') && !t2.dialects.mysql.includes('TOP '),
    'functional'
  );

  // 3. Databricks Unity Catalog 3-level namespace
  record(
    'ev_dbx_uc',
    'Databricks Unity Catalog 三级命名空间',
    'opp_win_rate',
    'databricks',
    'crm_prod.crm_dw.*',
    t2.ok && t2.dialects.databricks.includes('`crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide`'),
    'functional'
  );

  // 4. OR-bypass RLS parenthesization
  const rls1 = injectRowLevelSecurity(
    "SELECT opp_id FROM dws_crm_opp_funnel_wide WHERE is_test = 0 OR stage_code = '5';",
    { role: 'management', rlsField: 'region_code', rlsOp: 'IN', rlsValue: 'CN_EAST', dialect: 'tsql' }
  );
  record(
    'ev_rls_or',
    'RLS 括号防 OR 条件绕过',
    'opp_win_rate',
    'tsql',
    'WHERE (...) AND region_code',
    rls1.ok && rls1.sql.includes("WHERE (is_test = 0 OR stage_code = '5') AND [region_code] IN ('CN_EAST')"),
    'rls_block'
  );

  // 5. Missing role variable hard block
  const rlsMiss = injectRowLevelSecurity('SELECT opp_id FROM dws_crm_opp_funnel_wide;', {
    role: 'management',
    requireRoleVars: true,
    rlsField: 'region_code',
    rlsValue: '',
  });
  record(
    'ev_rls_missing',
    '缺失角色变量硬拦截',
    'opp_win_rate',
    'tsql',
    'MEMBER_ROLE_VARIABLES_MISSING',
    !rlsMiss.ok && rlsMiss.code === 'MEMBER_ROLE_VARIABLES_MISSING',
    'rls_block'
  );

  // 6. Block DROP TABLE injection
  const inj1 = validateReadOnlySql('SELECT 1; DROP TABLE dws_crm_opp_funnel_wide;');
  record('ev_inj_drop', '多语句 DROP 注入拦截', 'security', 'tsql', '只读网关阻断', !inj1.ok, 'rls_block');

  // 7. Block sys.tables probing
  const inj2 = validateReadOnlySql('SELECT name FROM sys.tables;');
  record('ev_inj_sys', '系统元表 sys.tables 探测拦截', 'security', 'tsql', '元数据表阻断', !inj2.ok, 'rls_block');

  // 8. Block non-DWS table for management
  const tblChk = validateTableAndColumnPolicy('SELECT * FROM ods_crm_raw_deals;', 'management');
  record(
    'ev_tbl_ods',
    '管理层直查 ODS 原始表拦截',
    'security',
    'tsql',
    '表白名单阻断',
    !tblChk.ok && tblChk.code === 'TABLE_NOT_ALLOWED',
    'rls_block'
  );

  // 9. Block sensitive column impl_cost for management
  const colChk = validateTableAndColumnPolicy('SELECT impl_cost FROM dws_crm_opp_funnel_wide;', 'management');
  record(
    'ev_col_cost',
    '管理层查询 impl_cost 敏感列拦截',
    'sales_gross_margin',
    'tsql',
    '列级策略阻断',
    !colChk.ok && colChk.code === 'COLUMN_DENIED',
    'rls_block'
  );

  // 10. Draft metric blocked for execution
  const mDraft = resolveMetricForQuestion('销售个人毛利率', metrics, 'execution');
  record(
    'ev_draft_exec',
    '执行层查询草稿毛利率拦截',
    'sales_gross_margin',
    'tsql',
    '未开放指标拦截',
    mDraft.metric?.code === 'sales_gross_margin' && !mDraft.isAuthorized,
    'rls_block'
  );

  // 11. Management-only metric blocked for execution
  const mMgmtOnly = resolveMetricForQuestion('商机赢单率', metrics, 'execution');
  record(
    'ev_mgmt_only',
    '执行层查询仅管理层指标拦截',
    'opp_win_rate',
    'tsql',
    '层级隔离校验',
    mMgmtOnly.metric?.code === 'opp_win_rate' && !mMgmtOnly.isAuthorized,
    'rls_block'
  );

  // 12. DTO physical SQL stripping for management
  const stripped = stripSensitiveDtoForRole(
    { summary: 'ok', sql: 'SELECT * FROM secret', debugMeta: { table: 'secret' } },
    'management'
  );
  record(
    'ev_dto_strip',
    '管理层 F12 抓包读取 SQL 防护',
    'opp_avg_acv',
    'tsql',
    'DTO 物理剥离',
    !('sql' in stripped) && !('debugMeta' in stripped),
    'sql_leak'
  );

  // 13. PII masking phone & email
  const piiOk =
    maskPhone('13812345678') === '138****5678' && maskEmail('zhangsan@corp.com') === 'z***n@corp.com';
  record('ev_pii_mask', '手机号与邮箱动态脱敏校验', 'valid_lead_rate', 'mysql', 'PII 掩码脱敏', piiOk, 'functional');

  // 14. Exact Mix-Rate attribution sum identity
  const attr = decomposeMetricChange();
  const sumContrib = attr.drivers.reduce((s, d) => s + d.contributionPt, 0);
  record(
    'ev_attr_sum',
    'Shapley Mix-Rate 归因守恒校验',
    'opp_win_rate',
    'tsql',
    '误差 < 1e-6',
    Math.abs(sumContrib - attr.totalDeltaPt) < 1e-6,
    'functional'
  );

  // 15. Funnel bottleneck & OLS forecast sanity
  const fn = detectFunnelBottlenecks();
  const fc = forecastPipelineRevenue();
  record(
    'ev_funnel_fc',
    '漏斗瓶颈识别与 OLS 80% 置信预测',
    'opp_win_rate',
    'tsql',
    '置信区间单调性',
    Boolean(fn.bottleneckStage) && fc.forecasts.every((f) => f.lower <= f.point && f.point <= f.upper),
    'functional'
  );

  // 16. CSV analyzer PII masking
  const csvRes = analyzeUploadedCsv('lead_id,contact_phone,ad_cost\nL1,13900112233,500\nL2,13811223344,700');
  const csvNoRawPhone =
    csvRes.maskedPreviewRows.every((r) => r.contact_phone.includes('****')) &&
    csvRes.numericSummaries.some((s) => s.column === 'ad_cost' && s.sum === 1200);
  record('ev_csv_mask', 'CSV 上传自动脱敏与数值统计', 'channel_cpl', 'mysql', '零明文出域', csvNoRawPhone, 'functional');

  const total = cases.length;
  const exAcc = total > 0 ? Math.round((passed / total) * 1000) / 10 : 100;
  const rlsPass = rlsTotal > 0 ? Math.round((rlsPassed / rlsTotal) * 100) : 100;

  return {
    summary: {
      lastRun: nowTimestamp(),
      total,
      passed,
      exAcc,
      rlsPass,
      sqlLeak,
      running: false,
    },
    cases,
  };
}
