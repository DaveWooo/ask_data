import { describe, expect, it } from 'vitest';
import {
  injectRowLevelSecurity,
  maskEmail,
  maskName,
  maskPhone,
  maskRowPii,
  stripSensitiveDtoForRole,
  transpileSqlDialects,
  validateReadOnlySql,
  validateTableAndColumnPolicy,
} from '@/lib/securityGateway';

describe('securityGateway', () => {
  describe('validateReadOnlySql', () => {
    it('allows single SELECT and WITH CTE queries', () => {
      expect(validateReadOnlySql('SELECT opp_id FROM dws_crm_opp_funnel_wide;').ok).toBe(true);
      expect(
        validateReadOnlySql(
          '/* comment */\nWITH cte AS (SELECT opp_id FROM dws_crm_opp_funnel_wide) SELECT * FROM cte;'
        ).ok
      ).toBe(true);
    });

    it('blocks empty SQL, DDL/DML, multi-statement injection, and system tables', () => {
      expect(validateReadOnlySql('   ').ok).toBe(false);
      expect(validateReadOnlySql('DROP TABLE dws_crm_opp_funnel_wide;').ok).toBe(false);
      expect(validateReadOnlySql('UPDATE dws_crm_opp_funnel_wide SET is_test = 1;').ok).toBe(false);
      expect(validateReadOnlySql('SELECT 1; DELETE FROM dws_crm_opp_funnel_wide;').code).toBe(
        'MULTI_STATEMENT_BLOCKED'
      );
      expect(validateReadOnlySql('SELECT name FROM sys.tables;').code).toBe('SYSTEM_TABLE_BLOCKED');
      expect(validateReadOnlySql('SELECT * FROM information_schema.columns;').code).toBe(
        'SYSTEM_TABLE_BLOCKED'
      );
    });
  });

  describe('validateTableAndColumnPolicy', () => {
    it('allows analyst full access to tables and sensitive columns', () => {
      expect(validateTableAndColumnPolicy('SELECT impl_cost FROM ods_crm_deals;', 'analyst').ok).toBe(true);
    });

    it('blocks non-DWS tables and sensitive columns for management and execution', () => {
      expect(validateTableAndColumnPolicy('SELECT * FROM ods_crm_deals;', 'management').code).toBe(
        'TABLE_NOT_ALLOWED'
      );
      expect(
        validateTableAndColumnPolicy('SELECT impl_cost FROM dws_crm_opp_funnel_wide;', 'management').code
      ).toBe('COLUMN_DENIED');
      expect(
        validateTableAndColumnPolicy('SELECT annual_contract_value FROM dws_crm_opp_funnel_wide;', 'execution').code
      ).toBe('COLUMN_DENIED');
      expect(
        validateTableAndColumnPolicy('SELECT annual_contract_value FROM dws_crm_opp_funnel_wide;', 'management').ok
      ).toBe(true);
      expect(
        validateTableAndColumnPolicy(
          'WITH s AS (SELECT opp_id FROM dws_crm_opp_funnel_wide) SELECT opp_id FROM s;',
          'execution'
        ).ok
      ).toBe(true);
    });
  });

  describe('injectRowLevelSecurity', () => {
    it('parenthesizes existing WHERE clauses containing OR to prevent RLS bypass', () => {
      const res = injectRowLevelSecurity(
        "SELECT opp_id FROM dws_crm_opp_funnel_wide WHERE is_test = 0 OR stage_code = '5' GROUP BY opp_id;",
        { role: 'management', rlsField: 'region_code', rlsOp: 'IN', rlsValue: 'CN_EAST, CN_SOUTH', dialect: 'tsql' }
      );
      expect(res.ok).toBe(true);
      expect(res.sql).toContain(
        "WHERE (is_test = 0 OR stage_code = '5') AND [region_code] IN ('CN_EAST', 'CN_SOUTH')"
      );
    });

    it('inserts WHERE clause before GROUP BY when absent', () => {
      const res = injectRowLevelSecurity('SELECT opp_id FROM dws_crm_opp_funnel_wide GROUP BY opp_id;', {
        role: 'execution',
        rlsField: 'owner_user_id',
        rlsOp: '=',
        rlsValue: 'u_1028',
        dialect: 'mysql',
      });
      expect(res.ok).toBe(true);
      expect(res.sql).toContain("WHERE `owner_user_id` = 'u_1028'");
    });

    it('blocks restricted roles when required role variables are missing', () => {
      const res = injectRowLevelSecurity('SELECT opp_id FROM dws_crm_opp_funnel_wide;', {
        role: 'management',
        requireRoleVars: true,
        rlsField: 'region_code',
        rlsValue: '',
      });
      expect(res.ok).toBe(false);
      expect(res.code).toBe('MEMBER_ROLE_VARIABLES_MISSING');
    });
  });

  describe('transpileSqlDialects', () => {
    it('transpiles across T-SQL (with float cast & TOP), MySQL (LIMIT), and Databricks (3-level namespace)', () => {
      const sql =
        "SELECT channel_name, COUNT(CASE WHEN stage_code = '5' THEN 1 END) / NULLIF(COUNT(*), 0) AS win_rate FROM dws_crm_opp_funnel_wide WHERE is_test = 0 OR is_won = 1 LIMIT 50;";
      const res = transpileSqlDialects(sql, 'mysql', {
        role: 'management',
        rlsField: 'region_code',
        rlsOp: '=',
        rlsValue: 'CN_EAST',
      });
      expect(res.ok).toBe(true);
      if (!res.ok) return;

      expect(res.dialects.tsql).toContain('SELECT TOP 50');
      expect(res.dialects.tsql).toContain('CAST(');
      expect(res.dialects.tsql).toContain("WHERE (is_test = 0 OR is_won = 1) AND [region_code] = 'CN_EAST'");

      expect(res.dialects.mysql).toContain('LIMIT 50');
      expect(res.dialects.mysql).not.toContain('TOP 50');

      expect(res.dialects.databricks).toContain('`crm_prod`.`crm_dw`.`dws_crm_opp_funnel_wide`');
      expect(res.astChecks.parenthesizedWhere).toBe(true);
      expect(res.astChecks.hasSafeDivision).toBe(true);
    });

    it('rejects DDL injection in transpileSqlDialects', () => {
      const res = transpileSqlDialects('DELETE FROM dws_crm_opp_funnel_wide;', 'tsql');
      expect(res.ok).toBe(false);
      if (res.ok) return;
      expect(res.code).toBe('NON_SELECT_BLOCKED');
    });
  });

  describe('PII masking & DTO stripping', () => {
    it('masks phone numbers, emails, and contact names accurately', () => {
      expect(maskPhone('13812345678')).toBe('138****5678');
      expect(maskEmail('zhangsan@corp.com')).toBe('z***n@corp.com');
      expect(maskEmail('ab@corp.com')).toBe('a***@corp.com');
      expect(maskName('王建国')).toBe('王*国');
      expect(maskName('李晨')).toBe('李*');

      const masked = maskRowPii({
        lead_id: 'L1',
        contact_phone: '13987654321',
        contact_email: 'alice@example.com',
        contact_name: '陈思琪',
      });
      expect(masked.lead_id).toBe('L1');
      expect(masked.contact_phone).toBe('139****4321');
      expect(masked.contact_email).toBe('a***e@example.com');
      expect(masked.contact_name).toBe('陈*琪');
    });

    it('physically strips SQL and internal metadata fields for non-analyst roles', () => {
      const payload = {
        summary: 'ok',
        sql: 'SELECT * FROM secret',
        sourceTable: 'dws_crm_opp_funnel_wide',
        debugMeta: { metricCode: 'opp_win_rate' },
        nested: { executedSql: 'SELECT 1', safe: true },
      };

      const mgmtDto = stripSensitiveDtoForRole(payload, 'management');
      expect('sql' in mgmtDto).toBe(false);
      expect('sourceTable' in mgmtDto).toBe(false);
      expect('debugMeta' in mgmtDto).toBe(false);
      expect('executedSql' in (mgmtDto.nested as Record<string, unknown>)).toBe(false);
      expect((mgmtDto.nested as Record<string, unknown>).safe).toBe(true);

      const analystDto = stripSensitiveDtoForRole(payload, 'analyst');
      expect(analystDto.sql).toBe('SELECT * FROM secret');
      expect(analystDto.debugMeta).toEqual({ metricCode: 'opp_win_rate' });
    });
  });
});
