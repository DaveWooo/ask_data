import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_CATALOG,
  DEFAULT_COLLECTION_TABLES,
  executeReadOnlyDbQuery,
  sanitizeConnectorDto,
  validateConnectorConfig,
} from '@/lib/dbConnector';
import { POST as connectorTestPost } from '@/app/api/connectors/test/route';
import { POST as connectorQueryPost } from '@/app/api/connectors/query/route';
import { GET as collectionsGet, POST as collectionsPost } from '@/app/api/collections/route';

describe('v0.7.0 SQL Server / MySQL connectors & collection tables', () => {
  it('validates connector config and masks password in sanitized DTO', () => {
    expect(
      validateConnectorConfig({ engine: 'mysql', host: 'db.internal', port: 3306, user: 'ro', password: 'secret' }).ok
    ).toBe(true);
    expect(validateConnectorConfig({ engine: 'mssql', host: '', port: 1433, user: 'sa', password: '' }).code).toBe(
      'EMPTY_HOST'
    );
    expect(validateConnectorConfig({ engine: 'mysql', host: 'db', port: 99999, user: 'ro', password: '' }).code).toBe(
      'INVALID_PORT'
    );
    expect(validateConnectorConfig({ engine: 'oracle' as 'mysql', host: 'db', port: 1521, user: 'ro' }).code).toBe(
      'UNSUPPORTED_ENGINE'
    );

    const dto = sanitizeConnectorDto({
      engine: 'mssql',
      host: ' sql.internal ',
      port: 1433,
      user: ' readonly_user ',
      password: 'SuperSecretPassword!',
      databases: ['crm_dw', ''],
    });
    expect(dto.password).toBe('******');
    expect(dto.host).toBe('sql.internal');
    expect(dto.user).toBe('readonly_user');
    expect(dto.databases).toEqual(['crm_dw']);
  });

  it('includes file, database, and bigdata categories with MySQL/SQL Server/Databricks supported', () => {
    const ids = CONNECTOR_CATALOG.filter((c) => c.supported).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(['excel', 'mysql', 'mssql', 'databricks']));
    expect(DEFAULT_COLLECTION_TABLES.length).toBeGreaterThanOrEqual(4);
  });

  it('blocks DDL/DML and sensitive columns BEFORE attempting a real DB connection', async () => {
    const ddl = await executeReadOnlyDbQuery(
      { engine: 'mssql', host: '127.0.0.1', port: 1433, user: 'ro', password: 'pw', databases: ['crm_dw'] },
      'DROP TABLE dws_crm_opp_funnel_wide;',
      { role: 'analyst' }
    );
    expect(ddl.ok).toBe(false);
    expect(ddl.code).toBe('NON_SELECT_BLOCKED');

    const deniedCol = await executeReadOnlyDbQuery(
      { engine: 'mysql', host: '127.0.0.1', port: 3306, user: 'ro', password: 'pw', databases: ['crm_dw'] },
      'SELECT impl_cost FROM dws_crm_opp_funnel_wide;',
      { role: 'management' }
    );
    expect(deniedCol.ok).toBe(false);
    expect(deniedCol.code).toBe('COLUMN_DENIED');

    const missingVar = await executeReadOnlyDbQuery(
      { engine: 'mssql', host: '127.0.0.1', port: 1433, user: 'ro', password: 'pw', databases: ['crm_dw'] },
      'SELECT opp_id FROM dws_crm_opp_funnel_wide;',
      { role: 'management', requireRoleVars: true, rlsField: 'region_code', rlsValue: '' }
    );
    expect(missingVar.ok).toBe(false);
    expect(missingVar.code).toBe('MEMBER_ROLE_VARIABLES_MISSING');
  });

  it('POST /api/connectors/test validates input and masks password in response DTO', async () => {
    const badRes = await connectorTestPost(
      new Request('http://localhost:8086/api/connectors/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          engine: 'mysql',
          host: '',
          port: 3306,
          user: 'ro',
          password: 'TopSecretValue',
        }),
      })
    );
    const badJson = (await badRes.json()) as {
      ok: boolean;
      code: string;
      connector: { password: string };
    };
    expect(badRes.status).toBe(400);
    expect(badJson.ok).toBe(false);
    expect(badJson.code).toBe('EMPTY_HOST');
    expect(badJson.connector.password).toBe('******');
    expect(JSON.stringify(badJson)).not.toContain('TopSecretValue');
  });

  it('POST /api/connectors/query rejects disallowed queries with 400/403', async () => {
    const res = await connectorQueryPost(
      new Request('http://localhost:8086/api/connectors/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          connector: { engine: 'mssql', host: '127.0.0.1', port: 1433, user: 'ro', password: 'pw', databases: ['crm_dw'] },
          sql: 'SELECT * FROM ods_crm_raw_deals;',
          role: 'management',
        }),
      })
    );
    expect(res.status).toBe(403);
  });

  it('GET and POST /api/collections list, create, and sync collection tables', async () => {
    const getRes = await collectionsGet();
    const getJson = (await getRes.json()) as { ok: boolean; collections: unknown[]; totalRows: number };
    expect(getRes.status).toBe(200);
    expect(getJson.ok).toBe(true);
    expect(getJson.collections.length).toBeGreaterThanOrEqual(4);
    expect(getJson.totalRows).toBeGreaterThan(0);

    const createRes = await collectionsPost(
      new Request('http://localhost:8086/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          name: '大客户续约宽表',
          sourceTable: 'crm_dw.dbo.dws_crm_renewal_wide',
          engine: 'tsql',
          syncMode: '增量',
          schedule: '每天 04:00',
        }),
      })
    );
    const createJson = (await createRes.json()) as { ok: boolean; item: { name: string } };
    expect(createRes.status).toBe(200);
    expect(createJson.item.name).toBe('大客户续约宽表');

    const syncRes = await collectionsPost(
      new Request('http://localhost:8086/api/collections', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'sync', collectionId: 'col_opp' }),
      })
    );
    const syncJson = (await syncRes.json()) as { ok: boolean; rowCount: number };
    expect(syncRes.status).toBe(200);
    expect(syncJson.ok).toBe(true);
    expect(syncJson.rowCount).toBeGreaterThan(0);
  });
});
