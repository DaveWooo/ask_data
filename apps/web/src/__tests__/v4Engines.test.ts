import { describe, expect, it } from 'vitest';
import { INITIAL_STATE } from '@/data/seed';
import { exportAuditLogs, sanitizeCsvCell, validateAndBuildGoldenSql } from '@/lib/auditAndGolden';
import { runAutomationDryRun } from '@/lib/automationRunner';
import { POST as autoRunPost } from '@/app/api/automations/run/route';
import { POST as auditExportPost } from '@/app/api/audit/export/route';
import { POST as goldenSavePost } from '@/app/api/golden/save/route';

describe('v0.4.0 audit, Golden SQL & automation engines', () => {
  describe('auditAndGolden', () => {
    it('neutralizes CSV formula injection characters', () => {
      expect(sanitizeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
      expect(sanitizeCsvCell('+cmd|calc')).toBe("'+cmd|calc");
      expect(sanitizeCsvCell('normal,value')).toBe('"normal,value"');
      expect(sanitizeCsvCell('safe')).toBe('safe');
    });

    it('exports audit logs as BOM-prefixed CSV and structured JSON', () => {
      const csv = exportAuditLogs(INITIAL_STATE.auditLogs, 'csv');
      expect(csv.fileName).toBe('askdata_audit_logs.csv');
      expect(csv.content.startsWith('\uFEFFid,time,user')).toBe(true);
      expect(csv.count).toBe(INITIAL_STATE.auditLogs.length);

      const json = exportAuditLogs(INITIAL_STATE.auditLogs, 'json');
      const parsed = JSON.parse(json.content) as { count: number; logs: unknown[] };
      expect(parsed.count).toBe(INITIAL_STATE.auditLogs.length);
      expect(parsed.logs.length).toBe(INITIAL_STATE.auditLogs.length);
    });

    it('validates read-only SQL before saving to Golden SQL pool', () => {
      const ok = validateAndBuildGoldenSql({
        question: '统计华东商机数量',
        sql: "SELECT TOP 100 [opp_id] FROM [crm_dw].[dbo].[dws_crm_opp_funnel_wide];",
        dialect: 'tsql',
      });
      expect(ok.ok).toBe(true);
      if (ok.ok) expect(ok.entry.validatedReadOnly).toBe(true);

      const bad = validateAndBuildGoldenSql({
        question: '危险语句',
        sql: 'DROP TABLE dws_crm_opp_funnel_wide;',
        dialect: 'tsql',
      });
      expect(bad.ok).toBe(false);
    });
  });

  describe('automationRunner', () => {
    it('runs scheduled report dry-run with zero raw rows exposed', () => {
      const res = runAutomationDryRun(INITIAL_STATE.automations[0]);
      expect(res.ok).toBe(true);
      expect(res.kind).toBe('schedule');
      expect(res.zeroRawRowsExposed).toBe(true);
      expect(res.reportTitle).toContain('销售漏斗');
    });

    it('triggers warning alert for anomaly monitor exceeding threshold', () => {
      const monitor = INITIAL_STATE.automations.find((a) => a.kind === 'monitor')!;
      const res = runAutomationDryRun(monitor);
      expect(res.ok).toBe(true);
      expect(res.kind).toBe('monitor');
      expect(res.triggeredAlert).toBe(true);
    });
  });

  describe('v0.4.0 API routes', () => {
    it('POST /api/automations/run executes dry-run', async () => {
      const res = await autoRunPost(
        new Request('http://localhost:8086/api/automations/run', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'au_2',
            name: '月度线索渠道 ROI 复盘',
            kind: 'schedule',
            identity: '陈思琪（数据分析师）',
          }),
        })
      );
      const json = (await res.json()) as { ok: boolean; reportTitle?: string };
      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.reportTitle).toContain('ROI');
    });

    it('POST /api/audit/export exports CSV logs', async () => {
      const res = await auditExportPost(
        new Request('http://localhost:8086/api/audit/export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ format: 'csv' }),
        })
      );
      const json = (await res.json()) as { ok: boolean; exported: { fileName: string; count: number } };
      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.exported.fileName).toBe('askdata_audit_logs.csv');
      expect(json.exported.count).toBe(INITIAL_STATE.auditLogs.length);
    });

    it('POST /api/golden/save accepts SELECT and rejects DDL', async () => {
      const okRes = await goldenSavePost(
        new Request('http://localhost:8086/api/golden/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: '拉取漏斗宽表',
            sql: 'SELECT TOP 10 opp_id FROM crm_dw.dbo.dws_crm_opp_funnel_wide;',
            dialect: 'tsql',
          }),
        })
      );
      expect(okRes.status).toBe(200);

      const badRes = await goldenSavePost(
        new Request('http://localhost:8086/api/golden/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            question: '非 SQL 节点',
            sql: '-- 本节点在本地隔离 Python 沙箱计算',
            dialect: 'tsql',
          }),
        })
      );
      expect(badRes.status).toBe(400);
    });
  });
});
