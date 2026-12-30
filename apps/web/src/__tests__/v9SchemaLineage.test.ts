import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_CATALOG,
  buildFallbackSchemaLineage,
} from '@/lib/connectorCatalog';
import { POST as schemaPost } from '@/app/api/connectors/schema/route';
import fs from 'node:fs';
import path from 'node:path';

describe('v0.9.0 connector catalog & schema/lineage sync', () => {
  it('includes full screenshot-aligned database catalog with descriptions and tiers', () => {
    const names = CONNECTOR_CATALOG.map((c) => c.name);
    for (const required of ['Excel / CSV', 'MySQL', 'SQL Server', 'PostgreSQL', 'PolarDB', 'OceanBase', '达梦', 'Oracle', 'TiDB', 'GaussDB', 'Databricks SQL']) {
      expect(names).toContain(required);
    }
    const oracle = CONNECTOR_CATALOG.find((c) => c.id === 'oracle');
    expect(oracle?.tier).toBe('pro');
    expect(oracle?.description).toContain('连接业务数据库或数仓');
    const mysql = CONNECTOR_CATALOG.find((c) => c.id === 'mysql');
    expect(mysql?.supported).toBe(true);
    expect(mysql?.defaultPort).toBe(3306);
  });

  it('builds deterministic schema and lineage snapshots for mysql, mssql, and databricks', () => {
    const mysqlSnap = buildFallbackSchemaLineage('mysql', ['crm_dw.dws_crm_lead_conversion_wide', 'crm_dw.dim_channel_cost']);
    expect(mysqlSnap.ok).toBe(true);
    expect(mysqlSnap.mode).toBe('snapshot');
    expect(mysqlSnap.tables.length).toBe(2);
    expect(mysqlSnap.tables[0].columns.some((c) => c.key === 'PK')).toBe(true);
    expect(mysqlSnap.nodes.some((n) => n.layer === 'raw')).toBe(true);
    expect(mysqlSnap.nodes.some((n) => n.layer === 'metric')).toBe(true);
    expect(mysqlSnap.edges.length).toBeGreaterThanOrEqual(4);

    const mssqlSnap = buildFallbackSchemaLineage('mssql', ['crm_dw.dbo.dws_crm_opp_funnel_wide']);
    expect(mssqlSnap.engine).toBe('mssql');
    expect(mssqlSnap.nodes.some((n) => n.label === 'dws_crm_opp_funnel_wide')).toBe(true);
    expect(mssqlSnap.edges.some((e) => e.relation === 'fk')).toBe(true);

    const dbxSnap = buildFallbackSchemaLineage('databricks', []);
    expect(dbxSnap.engine).toBe('databricks');
    expect(dbxSnap.tables.length).toBe(2);
  });

  it('serves POST /api/connectors/schema safely when offline or using Databricks', async () => {
    const req = new Request('http://localhost:8086/api/connectors/schema', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ engine: 'databricks', tables: ['crm_prod.crm_dw.dws_crm_opp_funnel_wide'] }),
    });
    const res = await schemaPost(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.mode).toBe('snapshot');
    expect(json.nodes.length).toBeGreaterThan(0);
    expect(json.edges.length).toBeGreaterThan(0);
  });

  it('exposes the 3-step wizard, lineage tab, and query console in docs/prototype/index.html', () => {
    const protoPath = path.resolve(process.cwd(), '../../docs/prototype/index.html');
    const html = fs.readFileSync(protoPath, 'utf8');
    expect(html).toContain('PROTO_CONNECTOR_CATALOG');
    expect(html).toContain('添加数据源向导');
    expect(html).toContain('表结构与血缘');
    expect(html).toContain('只读数据查询');
    expect(html).toContain('同步表结构与血缘');
  });
});
