/**
 * SQL 静态性能分析器（对齐 AskTable「SQL 性能分析」）。
 *
 * 不连接数据库，仅基于 SQL 文本做静态检查，给出分级建议：
 * - 全表扫描 / 无 WHERE 的宽表查询
 * - SELECT * 或过多字段
 * - 在字段上套函数导致索引失效（例如 WHERE YEAR(create_date) = 2026）
 * - 隐式 LIKE 前置通配（%xxx）
 * - 缺少 LIMIT / TOP 的结果集
 * - 多表笛卡尔积（JOIN 无 ON 条件）
 * - NOT IN 子查询、OR 条件过多
 * - 建议走预聚合宽表（dws_）先过滤分区键
 */

export interface SqlFinding {
  level: 'error' | 'warning' | 'info';
  code: string;
  message: string;
  suggestion: string;
}

export interface SqlPerformanceReport {
  ok: boolean;
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  findings: SqlFinding[];
  stats: {
    length: number;
    selectCount: number;
    joinCount: number;
    hasWhere: boolean;
    hasLimit: boolean;
    functionOnColumn: boolean;
    wildcardLike: boolean;
    starSelect: boolean;
    subqueryCount: number;
    orCount: number;
  };
  summary: string;
}

function stripComments(sql: string): string {
  return (sql || '')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/--[^\n]*/g, ' ')
    .trim();
}

function stripStringLiterals(sql: string): string {
  return sql.replace(/'(?:[^']|'')*'/g, "''");
}

export function analyzeSqlPerformance(rawSql: string): SqlPerformanceReport {
  const sql = stripComments(rawSql);
  const body = stripStringLiterals(sql);
  const lower = body.toLowerCase();
  const findings: SqlFinding[] = [];

  const hasWhere = /\bwhere\b/.test(lower);
  const hasLimit = /\blimit\s+\d+\b/.test(lower) || /\btop\s+\d+\b/.test(lower);
  const joinCount = (lower.match(/\bjoin\b/g) || []).length;
  const selectCount = (lower.match(/\bselect\b/g) || []).length;
  const subqueryCount = (lower.match(/\(\s*select\b/g) || []).length;
  const orCount = (lower.match(/\bor\b/g) || []).length;
  const starSelect = /\bselect\s+(?:distinct\s+)?(?:\w+\.)?\*/.test(lower);
  const wildcardLike = /like\s+'%/.test(sql.toLowerCase());
  const functionOnColumn =
    /\b(where|and|or|on)\s+[^;]*?\b(year|month|date_format|format|substring|cast|convert|lower|upper|trim)\s*\(/.test(
      lower
    );

  if (!sql) {
    return {
      ok: false,
      score: 0,
      grade: 'D',
      findings: [{ level: 'error', code: 'EMPTY_SQL', message: 'SQL 为空', suggestion: '请提供要分析的只读查询 SQL' }],
      stats: {
        length: 0,
        selectCount: 0,
        joinCount: 0,
        hasWhere: false,
        hasLimit: false,
        functionOnColumn: false,
        wildcardLike: false,
        starSelect: false,
        subqueryCount: 0,
        orCount: 0,
      },
      summary: 'SQL 为空，无法分析。',
    };
  }

  if (starSelect) {
    findings.push({
      level: 'error',
      code: 'SELECT_STAR',
      message: '使用了 SELECT *，会读取并传输全部字段',
      suggestion: '显式列出必需的字段，减少 I/O 与网络传输',
    });
  }
  if (!hasWhere) {
    findings.push({
      level: 'warning',
      code: 'NO_WHERE',
      message: '查询没有 WHERE 过滤条件，可能全表扫描',
      suggestion: '补充时间范围或分区键过滤条件，对齐宽表分区裁剪',
    });
  }
  if (!hasLimit) {
    findings.push({
      level: 'info',
      code: 'NO_LIMIT',
      message: '结果集没有 LIMIT / TOP 上限',
      suggestion: '加 LIMIT 1000 或 TOP 1000，避免大结果集拖慢查询',
    });
  }
  if (functionOnColumn) {
    findings.push({
      level: 'warning',
      code: 'FUNCTION_ON_COLUMN',
      message: 'WHERE / JOIN 条件中对字段使用了函数，可能导致索引失效',
      suggestion: '把函数移到常量侧，或使用范围查询（>=、<）替代 YEAR()/DATE_FORMAT() 包裹字段',
    });
  }
  if (wildcardLike) {
    findings.push({
      level: 'warning',
      code: 'WILDCARD_LIKE',
      message: "LIKE 以 % 开头，无法使用前缀索引",
      suggestion: '改为前缀匹配，或使用字段值索引（AI 索引）做精确值匹配',
    });
  }
  if (joinCount > 0 && !/\bon\b/.test(lower)) {
    findings.push({
      level: 'error',
      code: 'JOIN_WITHOUT_ON',
      message: '存在 JOIN 但没有 ON 条件，可能产生笛卡尔积',
      suggestion: '为每个 JOIN 补充关联键条件',
    });
  }
  if (orCount >= 3) {
    findings.push({
      level: 'info',
      code: 'MANY_OR',
      message: `查询包含 ${orCount} 个 OR 条件，可能影响索引选择`,
      suggestion: '考虑改写为 IN 列表，或按主维度拆分查询',
    });
  }
  if (subqueryCount >= 2) {
    findings.push({
      level: 'info',
      code: 'NESTED_SUBQUERY',
      message: `查询包含 ${subqueryCount} 个子查询，可读性与性能风险上升`,
      suggestion: '优先用 CTE 或 JOIN 改写，并确认子查询字段有索引',
    });
  }
  if (!/\b(dws_crm_|dwd_crm_)/.test(lower) && /\bods_|raw_/.test(lower)) {
    findings.push({
      level: 'warning',
      code: 'RAW_LAYER_QUERY',
      message: '查询直接访问 ODS/原始表，缺少清洗与去重',
      suggestion: '优先查询已治理的 DWS 主题宽表',
    });
  }

  const penalty = findings.reduce(
    (sum, f) => sum + (f.level === 'error' ? 25 : f.level === 'warning' ? 10 : 3),
    0
  );
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : 'D';

  return {
    ok: true,
    score,
    grade,
    findings,
    stats: {
      length: sql.length,
      selectCount,
      joinCount,
      hasWhere,
      hasLimit,
      functionOnColumn,
      wildcardLike,
      starSelect,
      subqueryCount,
      orCount,
    },
    summary:
      findings.length === 0
        ? '未发现明显性能问题，建议在生产前核对执行计划与数据量。'
        : `共发现 ${findings.length} 个性能提示（错误 ${findings.filter((f) => f.level === 'error').length} 个、警告 ${findings.filter((f) => f.level === 'warning').length} 个）。`,
  };
}
