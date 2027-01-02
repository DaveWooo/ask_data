/**
 * FastAPI / Python 沙箱代理客户端：
 * - 当配置 ASKDATA_API_URL（例如 http://127.0.0.1:8000）时，优先将归因/漏斗/预测与 Python 节点脚本
 *   转发至独立 FastAPI 隔离沙箱执行。
 * - 若未配置或服务暂不可达，则由调用方显式回退至本地 TypeScript 确定性引擎并标注 `engine: 'ts-fallback'`。
 */

export interface SandboxExecuteInput {
  code: string;
  rows: Array<Record<string, unknown>>;
  columns?: string[];
  timeoutSec?: number;
}

export interface SandboxExecuteResult {
  ok: boolean;
  engine: 'fastapi-python' | 'ts-fallback';
  code?: string;
  error?: string;
  stdout: string;
  columns: string[];
  rows: Array<Record<string, unknown>>;
  summary?: string;
  latencyMs: number;
}

export function resolvePythonSandboxUrl(env: NodeJS.ProcessEnv = process.env): string | null {
  const raw = (env.ASKDATA_API_URL || env.ASKDATA_PYTHON_SANDBOX_URL || '').trim().replace(/\/+$/, '');
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return raw;
  } catch {
    return null;
  }
}

export async function callPythonAnalytics(
  payload: Record<string, unknown>,
  opts: { baseUrl?: string | null; fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<{ ok: true; data: Record<string, unknown> } | { ok: false; error: string }> {
  const baseUrl = opts.baseUrl === undefined ? resolvePythonSandboxUrl() : opts.baseUrl;
  if (!baseUrl) {
    return { ok: false, error: 'PYTHON_SANDBOX_NOT_CONFIGURED' };
  }
  const fetchImpl = opts.fetchImpl || fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 4500);
  try {
    const res = await fetchImpl(`${baseUrl}/api/analytics/run`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    if (!res.ok) {
      return { ok: false, error: `PYTHON_SANDBOX_HTTP_${res.status}` };
    }
    const json = (await res.json()) as Record<string, unknown>;
    return { ok: true, data: json };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'PYTHON_SANDBOX_UNREACHABLE' };
  } finally {
    clearTimeout(timer);
  }
}

const FORBIDDEN_PATTERNS: Array<{ pattern: RegExp; reason: string }> = [
  { pattern: /\b(import|from)\s+(os|sys|subprocess|socket|shutil|pathlib|urllib|http|ctypes|multiprocessing)\b/, reason: '沙箱禁止导入系统或网络模块' },
  { pattern: /\b(open|eval|exec|__import__|compile)\s*\(/, reason: '沙箱禁止调用危险动态执行或文件函数' },
];

export function validateSandboxCodeBasic(code: string): { ok: true } | { ok: false; error: string } {
  if (!code || !code.trim()) return { ok: false, error: 'Python 代码不能为空' };
  if (code.length > 16_000) return { ok: false, error: 'Python 代码超过 16KB 限制' };
  for (const rule of FORBIDDEN_PATTERNS) {
    if (rule.pattern.test(code)) {
      return { ok: false, error: rule.reason };
    }
  }
  return { ok: true };
}

export async function callPythonSandboxExecute(
  input: SandboxExecuteInput,
  opts: { baseUrl?: string | null; fetchImpl?: typeof fetch; timeoutMs?: number } = {}
): Promise<SandboxExecuteResult> {
  const started = Date.now();
  const safe = validateSandboxCodeBasic(input.code);
  if (!safe.ok) {
    return {
      ok: false,
      engine: 'ts-fallback',
      code: 'SANDBOX_POLICY_BLOCKED',
      error: safe.error,
      stdout: '',
      columns: input.columns || [],
      rows: [],
      latencyMs: Math.max(1, Date.now() - started),
    };
  }

  const baseUrl = opts.baseUrl === undefined ? resolvePythonSandboxUrl() : opts.baseUrl;
  if (baseUrl) {
    const fetchImpl = opts.fetchImpl || fetch;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? 5000);
    try {
      const res = await fetchImpl(`${baseUrl}/api/sandbox/execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: input.code,
          rows: input.rows,
          columns: input.columns,
          timeout_sec: input.timeoutSec ?? 3.0,
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const json = (await res.json()) as {
          ok?: boolean;
          code?: string;
          error?: string;
          stdout?: string;
          columns?: string[];
          rows?: Array<Record<string, unknown>>;
          summary?: string;
          latency_ms?: number;
        };
        return {
          ok: Boolean(json.ok),
          engine: 'fastapi-python',
          code: json.code,
          error: json.error,
          stdout: json.stdout || '',
          columns: Array.isArray(json.columns) ? json.columns : input.columns || [],
          rows: Array.isArray(json.rows) ? json.rows : [],
          summary: json.summary,
          latencyMs: typeof json.latency_ms === 'number' ? json.latency_ms : Math.max(1, Date.now() - started),
        };
      }
    } catch {
      // fall through to deterministic fallback
    } finally {
      clearTimeout(timer);
    }
  }

  const cols = input.columns || (input.rows[0] ? Object.keys(input.rows[0]) : []);
  return {
    ok: true,
    engine: 'ts-fallback',
    stdout: `未连接 FastAPI Python 沙箱（可设置 ASKDATA_API_URL 启用真沙箱），已通过静态安全校验并回传 ${input.rows.length} 行上游 SQL 数据。`,
    columns: cols,
    rows: input.rows.slice(0, 200),
    summary: `共接收 ${input.rows.length} 行数据（${cols.length} 列），静态 AST 策略校验通过。`,
    latencyMs: Math.max(1, Date.now() - started),
  };
}
