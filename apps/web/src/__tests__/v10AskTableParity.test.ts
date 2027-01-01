import { describe, expect, it } from 'vitest';
import {
  inferFieldHidden,
  inferMaskType,
  inferSemanticType,
  profileSampleColumns,
  tableMetasFromSchema,
} from '@/lib/connectorCatalog';
import {
  buildProfileQuery,
  isSafeIdentifier,
  listDatabaseTables,
  profileTableColumns,
} from '@/lib/dbConnector';
import {
  clearConnections,
  deleteConnection,
  getConnection,
  listConnections,
  registerConnection,
  validateRegistrationInput,
} from '@/lib/connectionStore';
import {
  buildDeterministicSql,
  extractSqlFromLlmContent,
  generateSqlFromQuestion,
  knownTableMatcher,
  type SemanticTableInfo,
} from '@/lib/nl2sql';
import { chatCompletion, resolveLlmConfig } from '@/lib/llmClient';
import { validateNoSelectStar, validateTableAndColumnPolicy } from '@/lib/securityGateway';
import { buildMetricResultTable } from '@/lib/metricResults';
import { GET as connectionsGet, POST as connectionsPost, DELETE as connectionsDelete } from '@/app/api/connections/route';
import { POST as tablesPost } from '@/app/api/connectors/tables/route';
import { POST as profilePost } from '@/app/api/datasources/profile/route';
import { POST as sqlGeneratePost } from '@/app/api/sql/generate/route';
import { POST as askPost } from '@/app/api/ask/route';

const SAMPLE_TABLES: SemanticTableInfo[] = [
  {
    fullName: 'crm_dw.dbo.dws_crm_opp_funnel_wide',
    name: 'dws_crm_opp_funnel_wide',
    remark: 'CRM 商机推进与销售漏斗主题宽表',
    columns: [
      { name: 'opp_id', type: 'varchar', remark: '商机唯一编号', semType: '主键' },
      { name: 'region_code', type: 'varchar', remark: '大区编码：CN_EAST=华东', semType: '地理' },
      { name: 'channel_name', type: 'varchar', remark: '投放渠道', semType: '枚举文本' },
      { name: 'annual_contract_value', type: 'decimal', remark: '年化合同金额（元）', semType: '货币' },
      { name: 'close_date', type: 'date', remark: '关单日期', semType: '时间' },
      { name: 'etl_batch_id', type: 'varchar', remark: '技术批次号', semType: '文本', hidden: true },
    ],
  },
];

describe('asktable-aligned metadata & profiling', () => {
  it('infers semantic type, mask type and default hidden fields', () => {
    expect(inferSemanticType('opp_id', 'varchar', '商机唯一编号')).toBe('主键');
    expect(inferSemanticType('annual_contract_value', 'decimal', '年化合同金额')).toBe('货币');
    expect(inferSemanticType('close_date', 'date', '关单日期')).toBe('时间');
    expect(inferMaskType('contact_phone')).toBe('手机号');
    expect(inferMaskType('contact_email')).toBe('邮箱');
    expect(inferMaskType('contact_name')).toBe('人名');
    expect(inferMaskType('opp_id')).toBe('未启用');
    expect(inferFieldHidden('etl_batch_id')).toBe(true);
    expect(inferFieldHidden('opp_id')).toBe(false);
  });

  it('profiles sampled columns into null ratio, distinct count, min/max and samples', () => {
    const headers = ['id', 'channel', 'amount'];
    const rows = [
      ['1', '行业峰会', '100'],
      ['2', '行业峰会', ''],
      ['3', '信息流投放', '250'],
    ];
    const stats = profileSampleColumns(headers, rows);
    const byCol = Object.fromEntries(stats.map((s) => [s.column, s]));
    expect(byCol.channel.distinctCount).toBe(2);
    expect(byCol.channel.nullRatio).toBe(0);
    expect(byCol.amount.nullRatio).toBeCloseTo(0.333, 2);
    expect(byCol.amount.min).toBe(100);
    expect(byCol.amount.max).toBe(250);
    expect(byCol.channel.samples).toContain('行业峰会');
  });

  it('maps synced schema into editable semantic metadata with comment priority', () => {
    const metas = tableMetasFromSchema(
      [
        {
          table: 'crm_dw.dbo.dws_crm_opp_funnel_wide',
          tableType: 'BASE TABLE',
          comment: '商机漏斗主题宽表',
          columns: [
            { name: 'opp_id', dataType: 'VARCHAR', nullable: false, key: 'PK', comment: '商机编号' },
            { name: 'contact_phone', dataType: 'VARCHAR', nullable: true },
            { name: 'etl_batch_id', dataType: 'VARCHAR', nullable: true },
          ],
        },
      ],
      'ds_test'
    );
    const meta = metas.dws_crm_opp_funnel_wide;
    expect(meta.dsId).toBe('ds_test');
    expect(meta.remark).toBe('商机漏斗主题宽表');
    expect(meta.remarkSrc).toBe('库注释');
    expect(meta.fields[0].semType).toBe('主键');
    expect(meta.fields[0].src).toBe('库注释');
    expect(meta.fields[1].src).toBe('AI');
    expect(meta.fields[1].mask).toBe('手机号');
    expect(meta.fields[2].hidden).toBe(true);
  });

  it('builds safe profile SQL and rejects unsafe identifiers', () => {
    expect(isSafeIdentifier('dws_crm_opp_funnel_wide')).toBe(true);
    expect(isSafeIdentifier('tbl; DROP TABLE x')).toBe(false);
    const mssql = buildProfileQuery('mssql', { schema: 'dbo', name: 't1' }, 50);
    expect(mssql.ok).toBe(true);
    if (mssql.ok) expect(mssql.sql).toBe('SELECT TOP 50 * FROM [dbo].[t1];');
    const mysql = buildProfileQuery('mysql', { schema: 'crm_dw', name: 't1' });
    expect(mysql.ok).toBe(true);
    if (mysql.ok) expect(mysql.sql).toBe('SELECT * FROM `crm_dw`.`t1` LIMIT 100;');
    const bad = buildProfileQuery('mssql', { schema: 'dbo', name: 'a;drop' });
    expect(bad.ok).toBe(false);
  });

  it('returns graceful errors when connector host is unreachable', async () => {
    const tables = await listDatabaseTables({
      engine: 'mysql',
      host: '127.0.0.1',
      port: 1,
      user: 'ro',
      password: '',
      databases: [],
    });
    expect(tables.ok).toBe(false);
    expect(tables.mode).toBe('error');

    const prof = await profileTableColumns(
      { engine: 'mssql', host: '', port: 1433, user: '', password: '', databases: [] },
      { schema: 'dbo', name: 't1' }
    );
    expect(prof.ok).toBe(false);
  });
});

describe('server-side connection registry', () => {
  it('validates registration input', () => {
    expect(validateRegistrationInput({ engine: 'mysql', host: 'db', port: 3306, user: 'ro' }).ok).toBe(true);
    expect(validateRegistrationInput({ engine: 'oracle', host: 'db', port: 1521, user: 'ro' }).ok).toBe(false);
    expect(validateRegistrationInput({ engine: 'mysql', host: '', port: 3306, user: 'ro' }).ok).toBe(false);
    expect(validateRegistrationInput({ engine: 'mysql', host: 'db', port: 70000, user: 'ro' }).ok).toBe(false);
  });

  it('registers, masks passwords in public listing, and deletes connections', async () => {
    clearConnections();
    const conn = registerConnection({
      engine: 'mysql',
      host: 'db.internal',
      port: 3306,
      user: 'ro',
      password: 'secret-password',
      databases: ['crm_dw'],
    });
    expect(conn.id).toMatch(/^conn_/);
    expect(conn.passwordSet).toBe(true);
    expect(JSON.stringify(conn)).not.toContain('secret-password');
    expect(getConnection(conn.id)?.password).toBe('secret-password');
    expect(listConnections()).toHaveLength(1);

    const res = await connectionsGet();
    const json = (await res.json()) as { ok: boolean; connections: unknown[] };
    expect(json.ok).toBe(true);
    expect(JSON.stringify(json)).not.toContain('secret-password');
    expect(json.connections).toHaveLength(1);

    const del = await connectionsDelete(new Request(`http://localhost:8086/api/connections?id=${conn.id}`, { method: 'DELETE' }));
    expect((await del.json()).ok).toBe(true);
    expect(deleteConnection(conn.id)).toBe(false);
  });

  it('POST /api/connections validates input and registers without a live test', async () => {
    clearConnections();
    const res = await connectionsPost(
      new Request('http://localhost:8086/api/connections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ engine: 'mysql', host: 'db.internal', port: 3306, user: 'ro', password: 'pw' }),
      })
    );
    const json = (await res.json()) as { ok: boolean; connection: { id: string; passwordSet: boolean } };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.connection.passwordSet).toBe(true);
    expect(JSON.stringify(json)).not.toContain('"pw"');
  });

  it('rejects unknown connectionId in metadata/profile API routes', async () => {
    const tbl = await tablesPost(
      new Request('http://localhost:8086/api/connectors/tables', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: 'conn_missing' }),
      })
    );
    expect(tbl.status).toBe(404);

    const prof = await profilePost(
      new Request('http://localhost:8086/api/datasources/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ connectionId: 'conn_missing', table: { name: 't1' } }),
      })
    );
    expect(prof.status).toBe(404);
  });
});

describe('NL2SQL generation with zero-trust validation', () => {
  it('extracts SQL from fenced code blocks or plain lines', () => {
    expect(extractSqlFromLlmContent('```sql\nSELECT a FROM t;\n```')).toBe('SELECT a FROM t;');
    expect(extractSqlFromLlmContent('说明文字\nSELECT a FROM t;')).toBe('SELECT a FROM t;');
  });

  it('blocks SELECT * and unknown tables', () => {
    expect(validateNoSelectStar('SELECT * FROM dws_crm_opp_funnel_wide;').code).toBe('SELECT_STAR_BLOCKED');
    expect(validateNoSelectStar('SELECT opp_id FROM dws_crm_opp_funnel_wide;').ok).toBe(true);
  });

  it('blocks subquery table escape and validates against known tables', () => {
    const matcher = knownTableMatcher(SAMPLE_TABLES);
    const escaped = validateTableAndColumnPolicy(
      'SELECT opp_id FROM (SELECT opp_id FROM ods_crm_secret) s;',
      'management',
      { knownTable: matcher }
    );
    expect(escaped.ok).toBe(false);

    const unknown = validateTableAndColumnPolicy(
      'SELECT opp_id FROM dws_crm_not_exists;',
      'analyst',
      { knownTable: matcher }
    );
    expect(unknown.code).toBe('TABLE_NOT_FOUND');

    const ok = validateTableAndColumnPolicy(
      'SELECT opp_id FROM crm_dw.dbo.dws_crm_opp_funnel_wide;',
      'management',
      { knownTable: matcher }
    );
    expect(ok.ok).toBe(true);
  });

  it('requires schema-qualified table names when requested', () => {
    const matcher = knownTableMatcher(SAMPLE_TABLES);
    const res = validateTableAndColumnPolicy('SELECT opp_id FROM dws_crm_opp_funnel_wide;', 'management', {
      knownTable: matcher,
      requireSchemaQualified: true,
    });
    expect(res.code).toBe('TABLE_NOT_QUALIFIED');
  });

  it('falls back to deterministic templated SQL without LLM', async () => {
    const req = {
      question: '2026年11月华东大区各渠道商机金额是多少',
      dialect: 'tsql' as const,
      role: 'management' as const,
      tables: SAMPLE_TABLES,
    };
    const sql = buildDeterministicSql(req);
    expect(sql).toBeTruthy();
    expect(sql).toContain('[crm_dw].[dbo].[dws_crm_opp_funnel_wide]');
    expect(sql).not.toContain('SELECT *');

    const res = await generateSqlFromQuestion(req);
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.source).toBe('template');
  });

  it('POST /api/sql/generate validates question and rejects missing tables', async () => {
    const empty = await sqlGeneratePost(
      new Request('http://localhost:8086/api/sql/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '' }),
      })
    );
    expect(empty.status).toBe(400);

    const noTables = await sqlGeneratePost(
      new Request('http://localhost:8086/api/sql/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '查一下商机数', tables: [] }),
      })
    );
    expect(noTables.status).toBe(400);
  });

  it('POST /api/sql/generate returns a validated SQL without executing when no connection is given', async () => {
    const res = await sqlGeneratePost(
      new Request('http://localhost:8086/api/sql/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '按渠道统计商机金额',
          dialect: 'mysql',
          role: 'analyst',
          tables: SAMPLE_TABLES,
        }),
      })
    );
    const json = (await res.json()) as { ok: boolean; sql: string; executed: boolean };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.executed).toBe(false);
    expect(json.sql).not.toContain('SELECT *');
  });
});

describe('LLM client retry on rate limit', () => {
  it('retries 429 responses and succeeds on a later attempt', async () => {
    let calls = 0;
    const fakeFetch = (async () => {
      calls++;
      if (calls < 3) {
        return new Response('rate limited', { status: 429, headers: { 'retry-after': '0' } });
      }
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '重试成功' } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    const res = await chatCompletion(
      [{ role: 'user', content: 'hi' }],
      { fetchImpl: fakeFetch, deadlineMs: 5000 },
      { baseUrl: 'https://llm.example/v1', apiKey: 'k', model: 'm', maxRetries: 3, baseDelayMs: 1 }
    );
    expect(res.ok).toBe(true);
    expect(res.content).toBe('重试成功');
    expect(res.retried).toBe(true);
    expect(res.attempts).toBe(3);
  });

  it('returns immediately on non-retryable 400 errors', async () => {
    let calls = 0;
    const fakeFetch = (async () => {
      calls++;
      return new Response('bad request', { status: 400 });
    }) as typeof fetch;
    const res = await chatCompletion(
      [{ role: 'user', content: 'hi' }],
      { fetchImpl: fakeFetch, deadlineMs: 5000 },
      { baseUrl: 'https://llm.example/v1', apiKey: 'k', model: 'm', maxRetries: 3, baseDelayMs: 1 }
    );
    expect(res.ok).toBe(false);
    expect(calls).toBe(1);
    expect(res.attempts).toBe(1);
  });

  it('reports LLM_NOT_CONFIGURED when env is missing', async () => {
    const res = await chatCompletion([{ role: 'user', content: 'hi' }], {}, { maxRetries: 0 });
    expect(res.ok).toBe(false);
    expect(res.error).toBe('LLM_NOT_CONFIGURED');
  });

  it('resolves retry configuration from env with bounds', () => {
    const cfg = resolveLlmConfig({ LLM_BASE_URL: 'https://x/v1', LLM_API_KEY: 'k', LLM_MAX_RETRIES: '99' } as unknown as NodeJS.ProcessEnv);
    expect(cfg.maxRetries).toBe(6);
    expect(cfg.model).toBe('deepseek-chat');
  });
});

describe('Ask API deterministic result rows and server-authoritative metric open check', () => {
  it('returns masked aggregate result rows for allowed metrics', async () => {
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '华东大区上月商机赢单率环比变化如何', role: 'management' }),
      })
    );
    const json = (await res.json()) as {
      blocked: boolean;
      columns: string[];
      data: { rows: unknown[][] };
      resultNote?: string;
    };
    expect(json.blocked).toBe(false);
    expect(json.columns.length).toBeGreaterThan(0);
    expect(json.data.rows.length).toBeGreaterThan(0);
    expect(json.resultNote).toBeTruthy();
    expect('sql' in json).toBe(false);
  });

  it('ignores client-supplied metricOpen for non-analyst roles', async () => {
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '查一下销售个人毛利率',
          role: 'execution',
          metricCode: 'sales_gross_margin',
          metricName: '销售个人毛利率',
          metricOpen: true,
        }),
      })
    );
    const json = (await res.json()) as { blocked: boolean };
    expect(json.blocked).toBe(true);
  });

  it('builds result tables for every built-in metric without raw PII', () => {
    for (const code of [
      'opp_win_rate',
      'lead_channel_roi',
      'valid_lead_rate',
      'mql_to_sql_rate',
      'opp_avg_acv',
      'avg_sales_cycle_days',
      'weighted_pipeline_acv',
      'net_dollar_retention',
      'logo_churn_rate',
      'unfollowed_high_intent_cnt',
      'channel_cpl',
    ]) {
      const payload = buildMetricResultTable(code);
      expect(payload.table.columns.length).toBeGreaterThan(0);
      expect(payload.note.length).toBeGreaterThan(0);
    }
  });
});


describe('SQL 查询结果行脱敏与字段备注长度', () => {
  it('masks phone, email, name, id card and bank card in connector result rows', async () => {
    const { maskDbRows } = await import('@/lib/dbConnector');
    const masked = maskDbRows([
      {
        contact_phone: '13812345678',
        contact_email: 'zhangsan@corp.com',
        contact_name: '张三',
        id_card: '110101199001011234',
        bank_card_no: '6222021234567890123',
        amount: 128000,
      },
    ]);
    expect(masked[0].contact_phone).toBe('138****5678');
    expect(masked[0].contact_email).toBe('z***n@corp.com');
    expect(masked[0].contact_name).toBe('张*');
    expect(masked[0].id_card).toBe('110***********1234');
    expect(masked[0].bank_card_no).toBe('6222********0123');
    expect(masked[0].amount).toBe('128000');
  });

  it('rejects SELECT * at the connector query gate but keeps policy errors at 403', async () => {
    const { executeReadOnlyDbQuery } = await import('@/lib/dbConnector');
    const cfg = { engine: 'mysql' as const, host: '127.0.0.1', port: 1, user: 'ro', password: '', databases: [] };
    const star = await executeReadOnlyDbQuery(cfg, 'SELECT * FROM crm_dw.dws_crm_lead_conversion_wide;', { role: 'analyst' });
    expect(star.ok).toBe(false);
    expect(star.code).toBe('SELECT_STAR_BLOCKED');
    const ok = await executeReadOnlyDbQuery(cfg, 'SELECT lead_id FROM crm_dw.dws_crm_lead_conversion_wide;', { role: 'analyst' });
    // 网络不可达时返回 QUERY_FAILED 而不是策略拦截
    expect(['QUERY_FAILED', 'CONNECT_FAILED']).toContain(ok.code);
  });

  it('infers bank card mask type and semantic type for remark editing', async () => {
    const { inferMaskType, inferSemanticType } = await import('@/lib/connectorCatalog');
    expect(inferMaskType('bank_card_no')).toBe('银行卡号');
    expect(inferSemanticType('create_date', 'datetime')).toBe('时间');
  });
});

describe('真实只读 SQL 链路（/api/ask live）', () => {
  it('blocks when connectionId is missing from the server registry', async () => {
    const { runLiveAsk } = await import('@/lib/liveAsk');
    const res = await runLiveAsk({
      question: '按渠道统计线索数',
      role: 'analyst',
      connectionId: 'conn_missing',
      tables: [SAMPLE_TABLES[0]],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.blocked).toBe(true);
      expect(res.code).toBe('CONNECTION_NOT_FOUND');
    }
  });

  it('blocks non-analyst roles when the RLS field is absent from synced metadata', async () => {
    const { runLiveAsk } = await import('@/lib/liveAsk');
    const { registerConnection, clearConnections } = await import('@/lib/connectionStore');
    clearConnections();
    const conn = registerConnection({
      engine: 'mssql',
      host: '127.0.0.1',
      port: 1,
      user: 'ro',
      password: 'pw',
      databases: ['crm_dw'],
    });
    const res = await runLiveAsk({
      question: '按渠道统计商机数',
      role: 'management',
      connectionId: conn.id,
      tables: [
        {
          fullName: 'crm_dw.dbo.dws_crm_sales_activity_wide',
          name: 'dws_crm_sales_activity_wide',
          columns: [{ name: 'opp_id', type: 'varchar' }],
        },
      ],
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.blocked).toBe(true);
      expect(res.code).toBe('RLS_FIELD_NOT_FOUND');
    }
  });

  it('routes API requests through the live path when connectionId and tables are provided', async () => {
    const res = await askPost(
      new Request('http://localhost:8086/api/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: '按大区统计商机数',
          role: 'analyst',
          connectionId: 'conn_missing',
          tables: [SAMPLE_TABLES[0]],
        }),
      })
    );
    const json = (await res.json()) as { blocked: boolean; code?: string };
    expect(json.blocked).toBe(true);
    expect(json.code).toBe('CONNECTION_NOT_FOUND');
  });

  it('keeps SQL out of the DTO for management/execution but visible for analyst', async () => {
    const { liveAskDto } = await import('@/lib/liveAsk');
    const sample = {
      ok: true as const,
      blocked: false as const,
      columns: ['channel_name', 'record_cnt'],
      rows: [{ channel_name: '行业峰会', record_cnt: 68 }],
      rowCount: 1,
      sql: 'SELECT [channel_name], COUNT(*) AS [record_cnt] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide] GROUP BY [channel_name];',
      source: 'template' as const,
      latencyMs: 25,
      rls: { field: 'region_code', op: 'IN', value: 'CN_EAST' },
      traceSteps: [],
      attempts: 1,
      summary: 'ok',
    };
    const analystDto = liveAskDto(sample, 'analyst');
    const mgmtDto = liveAskDto(sample, 'management');
    expect(analystDto.sql).toContain('SELECT');
    expect('sql' in mgmtDto).toBe(false);
    expect('debugMeta' in mgmtDto).toBe(false);
    expect(JSON.stringify(mgmtDto)).toContain('行业峰会');
  });
});

describe('训练集 / Golden SQL 收录校验（对齐 AskTable）', () => {
  it('rejects SELECT *, unqualified tables and non-readonly statements', async () => {
    const { validateAndBuildGoldenSql } = await import('@/lib/auditAndGolden');
    const ok = validateAndBuildGoldenSql({
      question: '各渠道有效线索数',
      sql: 'SELECT channel_name, COUNT(*) AS cnt FROM crm_dw.dws_crm_lead_conversion_wide GROUP BY channel_name;',
    });
    expect(ok.ok).toBe(true);

    const star = validateAndBuildGoldenSql({
      question: '各渠道线索',
      sql: 'SELECT * FROM crm_dw.dws_crm_lead_conversion_wide;',
    });
    expect(star.ok).toBe(false);
    if (!star.ok) expect(star.code).toBe('SELECT_STAR_BLOCKED');

    const unqualified = validateAndBuildGoldenSql({
      question: '各渠道线索',
      sql: 'SELECT channel_name FROM dws_crm_lead_conversion_wide;',
    });
    expect(unqualified.ok).toBe(false);
    if (!unqualified.ok) expect(unqualified.code).toBe('TABLE_NOT_QUALIFIED');

    const write = validateAndBuildGoldenSql({
      question: '删除数据',
      sql: 'DELETE FROM crm_dw.dws_crm_lead_conversion_wide;',
    });
    expect(write.ok).toBe(false);
  });
});

describe('元数据注释来源与表格映射', () => {
  it('keeps table comment and column comments in synced schema metadata', async () => {
    const { tableMetasFromSchema } = await import('@/lib/connectorCatalog');
    const metas = tableMetasFromSchema(
      [
        {
          table: 'crm_dw.orders',
          tableType: 'BASE TABLE',
          comment: '订单明细表，一行是一个订单中的一个商品',
          columns: [
            { name: 'order_id', dataType: 'BIGINT', nullable: false, key: 'PK', comment: '订单编号' },
            { name: 'amount', dataType: 'DECIMAL', nullable: false, comment: '实付金额，单位为分' },
          ],
        },
      ],
      'ds_orders'
    );
    expect(metas.orders.remark).toBe('订单明细表，一行是一个订单中的一个商品');
    expect(metas.orders.remarkSrc).toBe('库注释');
    expect(metas.orders.fields[1].remark).toBe('实付金额，单位为分');
    expect(metas.orders.fields[1].semType).toBe('货币');
  });

  it('qualifies tables in Golden SQL and prompts via schema.table', async () => {
    const { validateTableAndColumnPolicy } = await import('@/lib/securityGateway');
    const ok = validateTableAndColumnPolicy('SELECT o.order_id FROM sales.orders o;', 'analyst', {
      requireSchemaQualified: true,
    });
    expect(ok.ok).toBe(true);
    const bad = validateTableAndColumnPolicy('SELECT o.order_id FROM orders o;', 'analyst', {
      requireSchemaQualified: true,
    });
    expect(bad.code).toBe('TABLE_NOT_QUALIFIED');
  });
});
