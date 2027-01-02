import { NextResponse } from 'next/server';
import type { Role, SqlDialect } from '@/types/askdata';
import {
  generateSqlFromQuestion,
  type SemanticTableInfo,
  type Nl2SqlRequest,
} from '@/lib/nl2sql';
import { executeReadOnlyDbQuery, type DbConnectorConfig } from '@/lib/dbConnector';
import { getConnection } from '@/lib/connectionStore';
import { resolveMemberRls } from '@/lib/memberStore';
import { getAuthConfig, readSessionCookie, readSessionToken } from '@/lib/auth';

interface GenerateBody {
  question?: string;
  dialect?: SqlDialect;
  role?: Role;
  tables?: SemanticTableInfo[];
  /** 所属数据源标识（训练集 / 字段值索引用） */
  dataset?: string;
  /** 可选：服务端登记的成员 id，提供时以其数据角色与角色变量为准 */
  memberId?: string;
  rls?: { field: string; op: string; value: string };
  /** 可选：服务端登记的连接 id（推荐，密码不出服务端） */
  connectionId?: string;
  /** 可选：直接携带连接信息，生成后立即在只读网关下执行 */
  connector?: Partial<DbConnectorConfig>;
  /** 上一次执行失败时回传的数据库错误信息，用于让模型修正重试 */
  lastError?: string;
  lastSql?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as GenerateBody;
    const question = (body.question || '').trim();
    if (!question) {
      return NextResponse.json({ ok: false, code: 'EMPTY_QUESTION', error: '问题不能为空' }, { status: 400 });
    }
    const dialect: SqlDialect =
      body.dialect === 'mysql' || body.dialect === 'databricks' ? body.dialect : 'tsql';
    let role: Role = body.role === 'analyst' || body.role === 'execution' ? body.role : 'management';
    let effectiveRls = body.rls;

    // 服务端权威：会话中的成员身份优先，客户端 memberId 仅在没有会话成员且未开启访问口令时兼容使用
    const authCfg = getAuthConfig();
    const session = readSessionToken(readSessionCookie(req), authCfg.secret || authCfg.password);
    const sessionMemberId = session.ok ? session.memberId : undefined;
    const effectiveMemberId = sessionMemberId || (authCfg.required ? undefined : body.memberId);
    if (authCfg.required && !session.ok) {
      return NextResponse.json({ ok: false, code: 'UNAUTHORIZED', error: '需要登录后访问' }, { status: 401 });
    }
    if (sessionMemberId && body.memberId && body.memberId !== sessionMemberId) {
      return NextResponse.json(
        { ok: false, code: 'MEMBER_IDENTITY_MISMATCH', error: '请求成员身份与当前登录会话不一致' },
        { status: 403 }
      );
    }
    if (effectiveMemberId) {
      const decision = resolveMemberRls(effectiveMemberId);
      if (!decision.ok) {
        return NextResponse.json(
          { ok: false, code: decision.code, error: decision.error },
          { status: 400 }
        );
      }
      role = decision.role;
      if (decision.role === 'management' && decision.rlsValue) {
        effectiveRls = { field: 'region_code', op: 'IN', value: decision.rlsValue };
      } else if (decision.role === 'execution' && decision.rlsValue) {
        effectiveRls = { field: 'owner_user_id', op: '=', value: decision.rlsValue };
      } else {
        effectiveRls = undefined;
      }
    }
    const tables = Array.isArray(body.tables) ? body.tables : [];
    if (tables.length === 0) {
      return NextResponse.json(
        { ok: false, code: 'NO_SEMANTIC_TABLES', error: '没有可用的表与字段语义，请先同步数据源元数据' },
        { status: 400 }
      );
    }

    const nlReq: Nl2SqlRequest = {
      question,
      dialect,
      role,
      tables,
      rls: effectiveRls,
      lastError: body.lastError,
      lastSql: body.lastSql,
      dataset: body.dataset || body.connectionId,
    };

    const generated = await generateSqlFromQuestion(nlReq);
    if (!generated.ok) {
      return NextResponse.json(generated, { status: 400 });
    }

    // 未携带连接信息：仅返回生成并已通过安全校验的 SQL
    if (!body.connectionId && (!body.connector || !body.connector.host)) {
      return NextResponse.json({
        ok: true,
        sql: generated.sql,
        source: generated.source,
        generatedSql: generated.generatedSql,
        dialect,
        executed: false,
      });
    }

    let cfg: DbConnectorConfig;
    if (body.connectionId) {
      const conn = getConnection(body.connectionId);
      if (!conn) {
        return NextResponse.json(
          { ok: false, code: 'CONNECTION_NOT_FOUND', error: '连接已失效，请重新登记数据源' },
          { status: 404 }
        );
      }
      cfg = {
        engine: conn.engine,
        host: conn.host,
        port: conn.port,
        user: conn.user,
        password: conn.password,
        databases: conn.databases,
        encrypt: conn.encrypt,
        trustServerCertificate: conn.trustServerCertificate,
      };
    } else {
      const c = body.connector || {};
      const engine = c.engine === 'mssql' ? 'mssql' : 'mysql';
      cfg = {
        engine,
        host: c.host || '',
        port: Number(c.port) || (engine === 'mssql' ? 1433 : 3306),
        user: c.user || '',
        password: c.password || '',
        databases: Array.isArray(c.databases) ? c.databases : [],
        encrypt: Boolean(c.encrypt),
        trustServerCertificate: c.trustServerCertificate ?? true,
      };
    }
    const run = await executeReadOnlyDbQuery(cfg, generated.sql, {
      role,
      rlsField: body.rls?.field,
      rlsOp: body.rls?.op,
      rlsValue: body.rls?.value,
    });
    if (!run.ok) {
      return NextResponse.json({
        ok: false,
        code: run.code || 'QUERY_FAILED',
        error: run.error || '只读查询执行失败',
        generatedSql: generated.sql,
        source: generated.source,
        executed: false,
      });
    }
    return NextResponse.json({
      ok: true,
      sql: generated.sql,
      source: generated.source,
      generatedSql: generated.generatedSql,
      dialect,
      executed: true,
      columns: run.columns,
      rows: run.rows,
      rowCount: run.rowCount,
      latencyMs: run.latencyMs,
      executedSql: role === 'analyst' ? run.executedSql : undefined,
    });
  } catch {
    return NextResponse.json({ ok: false, code: 'BAD_REQUEST', error: 'SQL 生成请求参数无效' }, { status: 400 });
  }
}
