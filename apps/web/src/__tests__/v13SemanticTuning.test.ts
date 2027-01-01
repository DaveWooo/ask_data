import { describe, expect, it } from 'vitest';
import {
  addTrainingSample,
  buildValueIndexForField,
  clearSemanticStore,
  deleteTrainingSample,
  deleteValueIndex,
  getValueIndex,
  listTrainingSamples,
  listValueIndexes,
  recallTrainingSamples,
  resolveValueIndexHints,
  setTrainingSampleEnabled,
  validateTrainingSample,
} from '@/lib/semanticStore';
import { analyzeSqlPerformance } from '@/lib/sqlPerformance';
import { GET as trainingGet, POST as trainingPost, PATCH as trainingPatch, DELETE as trainingDelete } from '@/app/api/training/route';
import { GET as indexesGet, POST as indexesPost, DELETE as indexesDelete } from '@/app/api/indexes/route';
import { POST as perfPost } from '@/app/api/sql/performance/route';

const GOOD_SQL = 'SELECT channel_name, COUNT(*) AS cnt FROM crm_dw.dws_crm_lead_conversion_wide GROUP BY channel_name;';

describe('training set (Golden SQL samples)', () => {
  it('validates read-only, no SELECT *, schema-qualified tables and duplicate questions', () => {
    clearSemanticStore();
    expect(validateTrainingSample({ dataset: 'ds1', question: '各渠道线索数', sql: GOOD_SQL }).ok).toBe(true);
    const emptyQ = validateTrainingSample({ dataset: 'ds1', question: '', sql: GOOD_SQL });
    expect(emptyQ.ok).toBe(false);
    if (!emptyQ.ok) expect(emptyQ.code).toBe('EMPTY_QUESTION');
    expect(validateTrainingSample({ dataset: 'ds1', question: '删数据', sql: 'DELETE FROM crm_dw.t;' }).ok).toBe(false);
    const star = validateTrainingSample({ dataset: 'ds1', question: '全字段', sql: 'SELECT * FROM crm_dw.t;' });
    expect(star.ok).toBe(false);
    if (!star.ok) expect(star.code).toBe('SELECT_STAR_BLOCKED');
    const unqualified = validateTrainingSample({ dataset: 'ds1', question: '无限定', sql: 'SELECT a FROM t;' });
    expect(unqualified.ok).toBe(false);
    if (!unqualified.ok) expect(unqualified.code).toBe('TABLE_NOT_QUALIFIED');

    const first = addTrainingSample({ dataset: 'ds1', question: '各渠道线索数', sql: GOOD_SQL });
    expect(first.ok).toBe(true);
    const dup = addTrainingSample({ dataset: 'ds1', question: '各渠道线索数', sql: GOOD_SQL });
    expect(dup.ok).toBe(false);
    if (!dup.ok) expect(dup.code).toBe('DUPLICATE_QUESTION');
    // 不同数据源允许相同问题
    expect(addTrainingSample({ dataset: 'ds2', question: '各渠道线索数', sql: GOOD_SQL }).ok).toBe(true);
  });

  it('recalls similar enabled samples and supports enable/delete', () => {
    clearSemanticStore();
    addTrainingSample({ dataset: 'ds1', question: '按渠道统计 2026 年 11 月有效线索数', sql: GOOD_SQL });
    addTrainingSample({ dataset: 'ds1', question: '统计每个大区的商机数量', sql: 'SELECT region_code, COUNT(*) FROM crm_dw.dbo.dws_crm_opp_funnel_wide GROUP BY region_code;' });
    const recalled = recallTrainingSamples('按渠道统计 2026 年 11 月有效线索数量', 'ds1', 3);
    expect(recalled.length).toBeGreaterThan(0);
    expect(recalled[0].question).toContain('渠道');

    const all = listTrainingSamples('ds1');
    expect(all).toHaveLength(2);
    const disabled = setTrainingSampleEnabled(all[0].id, false);
    expect(disabled?.enabled).toBe(false);
    const afterDisable = recallTrainingSamples('按渠道统计有效线索数量', 'ds1', 3);
    expect(afterDisable.every((s) => s.enabled)).toBe(true);
    expect(deleteTrainingSample(all[1].id)).toBe(true);
    expect(listTrainingSamples('ds1')).toHaveLength(1);
  });

  it('exposes training set API routes', async () => {
    clearSemanticStore();
    const post = await trainingPost(
      new Request('http://localhost:8086/api/training', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dataset: 'ds_api', question: '各渠道线索数', sql: GOOD_SQL }),
      })
    );
    const postJson = (await post.json()) as { ok: boolean; sample?: { id: string } };
    expect(post.status).toBe(200);
    expect(postJson.ok).toBe(true);

    const get = await trainingGet(new Request('http://localhost:8086/api/training?dataset=ds_api&question=渠道线索'));
    const getJson = (await get.json()) as { ok: boolean; samples: unknown[]; total: number };
    expect(getJson.ok).toBe(true);
    expect(getJson.total).toBe(1);
    expect(getJson.samples.length).toBe(1);

    const patch = await trainingPatch(
      new Request('http://localhost:8086/api/training', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: postJson.sample!.id, enabled: false }),
      })
    );
    expect((await patch.json()).ok).toBe(true);

    const del = await trainingDelete(new Request(`http://localhost:8086/api/training?id=${postJson.sample!.id}`, { method: 'DELETE' }));
    expect((await del.json()).ok).toBe(true);
  });
});

describe('AI value index', () => {
  it('builds an index for string fields and rejects non-string types', () => {
    clearSemanticStore();
    const ok = buildValueIndexForField({
      dataset: 'ds1',
      table: 'crm_dw.channels',
      column: 'channel_name',
      type: 'varchar',
      values: ['行业峰会', '信息流投放', '行业峰会', ''],
    });
    expect(ok.ok).toBe(true);
    expect(ok.entry?.distinctCount).toBe(2);
    expect(ok.entry?.indexedValues).toBe(3);

    const badType = buildValueIndexForField({
      dataset: 'ds1',
      table: 't',
      column: 'amount',
      type: 'decimal',
      values: ['1', '2'],
    });
    expect(badType.ok).toBe(false);
    expect(badType.code).toBe('UNSUPPORTED_TYPE');
  });

  it('enforces per-dataset field limit and resolves hints from questions', () => {
    clearSemanticStore();
    for (let i = 0; i < 10; i++) {
      const r = buildValueIndexForField({
        dataset: 'ds1',
        table: 't',
        column: `c${i}`,
        type: 'varchar',
        values: ['a', 'b'],
      });
      expect(r.ok).toBe(true);
    }
    const over = buildValueIndexForField({
      dataset: 'ds1',
      table: 't',
      column: 'c10',
      type: 'varchar',
      values: ['a'],
    });
    expect(over.ok).toBe(false);
    expect(over.code).toBe('INDEX_FIELD_LIMIT');

    // 重建已有字段不占用新名额
    const rebuild = buildValueIndexForField({
      dataset: 'ds1',
      table: 't',
      column: 'c0',
      type: 'varchar',
      values: ['x', 'y'],
    });
    expect(rebuild.ok).toBe(true);

    buildValueIndexForField({
      dataset: 'ds2',
      table: 'crm_dw.channels',
      column: 'channel_name',
      type: 'varchar',
      values: ['行业峰会', '信息流投放'],
    });
    const hints = resolveValueIndexHints('看看行业峰会的线索情况', 'ds2');
    expect(hints).toHaveLength(1);
    expect(hints[0].column).toBe('channel_name');
    expect(hints[0].matched).toContain('行业峰会');
    expect(listValueIndexes('ds2')).toHaveLength(1);
    expect(getValueIndex('ds2', 'crm_dw.channels', 'channel_name')?.distinctCount).toBe(2);
    expect(deleteValueIndex('ds2', 'crm_dw.channels', 'channel_name')).toBe(true);
  });

  it('exposes AI index API routes', async () => {
    clearSemanticStore();
    const post = await indexesPost(
      new Request('http://localhost:8086/api/indexes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataset: 'ds_api',
          table: 'crm_dw.channels',
          column: 'channel_name',
          type: 'varchar',
          values: ['行业峰会', '信息流投放'],
        }),
      })
    );
    expect(post.status).toBe(200);
    const get = await indexesGet(new Request('http://localhost:8086/api/indexes?dataset=ds_api&question=行业峰会'));
    const json = (await get.json()) as { ok: boolean; hints: unknown[]; total: number };
    expect(json.ok).toBe(true);
    expect(json.total).toBe(1);
    expect(json.hints).toHaveLength(1);

    const del = await indexesDelete(
      new Request('http://localhost:8086/api/indexes?dataset=ds_api&table=crm_dw.channels&column=channel_name', {
        method: 'DELETE',
      })
    );
    expect((await del.json()).ok).toBe(true);
  });
});

describe('SQL static performance analysis', () => {
  it('produces findings and score for common anti-patterns', () => {
    const report = analyzeSqlPerformance(
      'SELECT * FROM crm_dw.dbo.dws_crm_opp_funnel_wide WHERE YEAR(close_date) = 2026 AND channel_name LIKE \'%投放%\''
    );
    expect(report.ok).toBe(true);
    const codes = report.findings.map((f) => f.code);
    expect(codes).toContain('SELECT_STAR');
    expect(codes).toContain('FUNCTION_ON_COLUMN');
    expect(codes).toContain('WILDCARD_LIKE');
    expect(codes).toContain('NO_LIMIT');
    expect(report.score).toBeLessThan(100);
  });

  it('gives a high score to a well-formed aggregate query', () => {
    const report = analyzeSqlPerformance(
      'SELECT channel_name, COUNT(*) AS cnt FROM crm_dw.dbo.dws_crm_opp_funnel_wide WHERE close_date >= \'2026-01-01\' GROUP BY channel_name LIMIT 100;'
    );
    expect(report.findings.map((f) => f.code)).not.toContain('SELECT_STAR');
    expect(report.findings.map((f) => f.code)).not.toContain('NO_WHERE');
    expect(report.grade === 'A' || report.grade === 'B').toBe(true);
  });

  it('detects JOIN without ON and raw layer access, and rejects empty SQL', () => {
    const join = analyzeSqlPerformance(
      'SELECT a.col1 FROM crm_dw.dbo.dws_a a JOIN crm_dw.dbo.dws_b b'
    );
    expect(join.findings.map((f) => f.code)).toContain('JOIN_WITHOUT_ON');
    const raw = analyzeSqlPerformance('SELECT id FROM crm_dw.dbo.ods_leads WHERE dt = \'2026-11-01\';');
    expect(raw.findings.map((f) => f.code)).toContain('RAW_LAYER_QUERY');
    expect(analyzeSqlPerformance('').ok).toBe(false);
  });

  it('exposes the performance API route', async () => {
    const res = await perfPost(
      new Request('http://localhost:8086/api/sql/performance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sql: 'SELECT * FROM crm_dw.dbo.dws_crm_opp_funnel_wide;' }),
      })
    );
    const json = (await res.json()) as { ok: boolean; grade: string; findings: unknown[] };
    expect(res.status).toBe(200);
    expect(json.ok).toBe(true);
    expect(json.findings.length).toBeGreaterThan(0);
  });
});

describe('NL2SQL 提示词注入训练集与值索引', () => {
  it('includes recalled training samples and value index hints when building the prompt', async () => {
    clearSemanticStore();
    addTrainingSample({
      dataset: 'ds_prompt',
      question: '按渠道统计有效线索数',
      sql: 'SELECT channel_name, COUNT(*) AS cnt FROM crm_dw.dws_crm_lead_conversion_wide WHERE is_valid_lead = 1 GROUP BY channel_name;',
    });
    buildValueIndexForField({
      dataset: 'ds_prompt',
      table: 'crm_dw.channels',
      column: 'channel_name',
      type: 'varchar',
      values: ['行业峰会', '信息流投放'],
    });
    const nl = await import('@/lib/nl2sql');
    const prompt = nl.buildPrompt({
      question: '按渠道统计 行业峰会 的有效线索数量',
      dialect: 'tsql',
      role: 'analyst',
      dataset: 'ds_prompt',
      tables: [
        {
          fullName: 'crm_dw.dws_crm_lead_conversion_wide',
          name: 'dws_crm_lead_conversion_wide',
          columns: [{ name: 'channel_name', type: 'varchar', remark: '投放渠道' }],
        },
      ],
    });
    expect(prompt).toContain('训练集参考');
    expect(prompt).toContain('字段值索引命中');
    expect(prompt).toContain('行业峰会');

    // 有 dataset 时生成 SQL 也能走通安全校验
    const res = await nl.generateSqlFromQuestion({
      question: '按渠道统计 行业峰会 的有效线索数量',
      dialect: 'tsql',
      role: 'analyst',
      dataset: 'ds_prompt',
      tables: [
        {
          fullName: 'crm_dw.dws_crm_lead_conversion_wide',
          name: 'dws_crm_lead_conversion_wide',
          columns: [
            { name: 'channel_name', type: 'varchar', remark: '投放渠道' },
            { name: 'is_valid_lead', type: 'tinyint', remark: '是否有效线索' },
          ],
        },
      ],
    });
    expect(res.ok).toBe(true);
  });
});

describe('Golden SQL 收录同步写入训练集', () => {
  it('writes a training sample when /api/golden/save succeeds and reports duplicates', async () => {
    clearSemanticStore();
    const { POST: goldenPost } = await import('@/app/api/golden/save/route');
    const payload = {
      question: '漏斗宽表记录数',
      sql: 'SELECT COUNT(*) AS cnt FROM crm_dw.dbo.dws_crm_opp_funnel_wide;',
      dialect: 'tsql',
      dataset: 'canvas',
    };
    const first = await goldenPost(
      new Request('http://localhost:8086/api/golden/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
    );
    const firstJson = (await first.json()) as { ok: boolean; training?: { ok: boolean; sampleId?: string } };
    expect(first.status).toBe(200);
    expect(firstJson.ok).toBe(true);
    expect(firstJson.training?.ok).toBe(true);
    expect(listTrainingSamples('canvas')).toHaveLength(1);

    const dup = await goldenPost(
      new Request('http://localhost:8086/api/golden/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
    );
    const dupJson = (await dup.json()) as { ok: boolean; training?: { ok: boolean; code?: string } };
    expect(dupJson.ok).toBe(true);
    expect(dupJson.training?.ok).toBe(false);
    expect(dupJson.training?.code).toBe('DUPLICATE_QUESTION');
    expect(listTrainingSamples('canvas')).toHaveLength(1);
  });

  it('does not write a training sample when the SQL fails validation', async () => {
    clearSemanticStore();
    const { POST: goldenPost } = await import('@/app/api/golden/save/route');
    const res = await goldenPost(
      new Request('http://localhost:8086/api/golden/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: '全字段', sql: 'SELECT * FROM crm_dw.dbo.dws_crm_opp_funnel_wide;', dataset: 'canvas' }),
      })
    );
    expect(res.status).toBe(400);
    expect(listTrainingSamples('canvas')).toHaveLength(0);
  });
});
