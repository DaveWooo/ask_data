import { describe, expect, it } from 'vitest';
import { generateExecutiveReport } from '@/lib/reportExporter';
import { probeModelGatewayConfig, validateModelEndpointUrl } from '@/lib/modelGateway';
import { getDataSourceAdapterSpec, probeDataSourceAdapter } from '@/lib/datasourceAdapter';
import { POST as exportReportPost } from '@/app/api/reports/export/route';
import { POST as modelProbePost } from '@/app/api/models/probe/route';
import { POST as dsProbePost } from '@/app/api/datasources/probe/route';

describe('v0.3.0 engines & API routes', () => {
  describe('reportExporter & POST /api/reports/export', () => {
    it('exports Markdown funnel report bound to sandbox JSON with zero SQL or raw PII', () => {
      const report = generateExecutiveReport({ template: 'funnel', format: 'markdown', role: 'management' });
      expect(report.fileName).toBe('askdata_funnel_report.md');
      expect(report.zeroRawRowsExposed).toBe(true);
      expect(report.sqlIncluded).toBe(false);
      expect(report.content).toContain('Shapley Mix-Rate');
      expect(report.content).toContain('商务谈判');
      expect(report.content).toContain('[P0]');
      expect(report.content).not.toContain('SELECT TOP');
    });

    it('exports print-ready HTML ROI report via API route', async () => {
      const res = await exportReportPost(
        new Request('http://localhost:8086/api/reports/export', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ template: 'roi', format: 'html', role: 'execution' }),
        })
      );
      const json = (await res.json()) as { ok: boolean; report: { fileName: string; content: string; sqlIncluded: boolean } };
      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.report.fileName).toBe('askdata_roi_report.html');
      expect(json.report.sqlIncluded).toBe(false);
      expect(json.report.content).toContain('<!DOCTYPE html>');
      expect(json.report.content).toContain('综合渠道 ROI');
    });
  });

  describe('modelGateway & POST /api/models/probe', () => {
    it('validates endpoint URLs and detects intranet isolation mode', () => {
      expect(validateModelEndpointUrl('https://api.deepseek.com/v1/').normalized).toBe('https://api.deepseek.com/v1');
      expect(validateModelEndpointUrl('ftp://invalid.host').ok).toBe(false);
      expect(validateModelEndpointUrl('').ok).toBe(false);

      const priv = probeModelGatewayConfig({
        modelId: 'Qwen2.5-32B-Instruct',
        protocol: 'OpenAI',
        baseUrl: 'http://llm-gateway.internal:8000/v1',
      });
      expect(priv.ok).toBe(true);
      expect(priv.privacyMode).toBe('intranet_isolated');
      expect(priv.endpointPath).toBe('/chat/completions');
    });

    it('returns 400 for invalid URL and 200 for valid model probe API', async () => {
      const okRes = await modelProbePost(
        new Request('http://localhost:8086/api/models/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            modelId: 'deepseek-chat',
            protocol: 'OpenAI',
            baseUrl: 'https://api.deepseek.com/v1',
          }),
        })
      );
      expect(okRes.status).toBe(200);

      const badRes = await modelProbePost(
        new Request('http://localhost:8086/api/models/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modelId: 'deepseek-chat', baseUrl: 'not-a-url' }),
        })
      );
      expect(badRes.status).toBe(400);
    });
  });

  describe('datasourceAdapter & POST /api/datasources/probe', () => {
    it('provides read-only safety specs for SQL Server, MySQL, and Databricks', () => {
      expect(getDataSourceAdapterSpec('tsql').integerDivisionGuard).toBe(true);
      expect(getDataSourceAdapterSpec('mysql').timeoutClause).toContain('MAX_EXECUTION_TIME');
      expect(getDataSourceAdapterSpec('databricks').namespacePrefix).toBe('`crm_prod`.`crm_dw`');

      const dbx = probeDataSourceAdapter({
        id: 'ds_dbx',
        name: 'Databricks SQL Warehouse',
        type: 'databricks',
        status: 'planned',
      });
      expect(dbx.ok).toBe(true);
      expect(dbx.dryRunSql).toContain('`crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide`');
    });

    it('handles POST /api/datasources/probe for connected SQL Server', async () => {
      const res = await dsProbePost(
        new Request('http://localhost:8086/api/datasources/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            id: 'ds_mssql',
            name: 'SQL Server 2022 CRM主只读库',
            type: 'tsql',
            status: 'connected',
          }),
        })
      );
      const json = (await res.json()) as { ok: boolean; latencyMs: number; adapter: { readOnlyEnforced: boolean } };
      expect(res.status).toBe(200);
      expect(json.ok).toBe(true);
      expect(json.adapter.readOnlyEnforced).toBe(true);
      expect(json.latencyMs).toBeGreaterThan(0);
    });
  });
});
