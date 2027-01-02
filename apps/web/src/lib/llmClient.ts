/**
 * LLM 网关客户端：OpenAI-Compatible 模型调用，带限流自动重试。
 *
 * - 限流（HTTP 429 / 503 / 529）与 5xx 临时性错误按指数退避自动重试（最多 LLM_MAX_RETRIES 次，默认 3）
 * - 429 返回 Retry-After 时优先按该时间等待（上限 30s，避免请求长时间挂起）
 * - 未配置 LLM_BASE_URL / LLM_API_KEY 时返回 null（调用方使用本地确定性引擎兜底）
 */

export interface LlmChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmChatOptions {
  model?: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  /** 底层 fetch，便于单元测试注入 */
  fetchImpl?: typeof fetch;
  deadlineMs?: number;
}

export interface LlmChatResult {
  ok: boolean;
  content?: string;
  status?: number;
  attempts: number;
  model: string;
  retried: boolean;
  error?: string;
}

export interface LlmConfig {
  baseUrl?: string;
  apiKey?: string;
  model?: string;
  protocol?: 'OpenAI' | 'Anthropic';
  maxRetries?: number;
  baseDelayMs?: number;
}

const RETRYABLE_STATUS = new Set([408, 425, 429, 500, 502, 503, 504, 529]);

export function resolveLlmConfig(env: NodeJS.ProcessEnv = process.env): LlmConfig {
  const maxRetriesNum = Number(env.LLM_MAX_RETRIES);
  const baseDelayNum = Number(env.LLM_RETRY_BASE_MS);
  const rawProto = (env.LLM_PROTOCOL || '').trim().toLowerCase();
  const protocol: 'OpenAI' | 'Anthropic' = rawProto === 'anthropic' ? 'Anthropic' : 'OpenAI';
  return {
    baseUrl: env.LLM_BASE_URL?.trim() || undefined,
    apiKey: env.LLM_API_KEY?.trim() || undefined,
    model: env.LLM_CHAT_MODEL?.trim() || env.LLM_MODEL?.trim() || 'deepseek-chat',
    protocol,
    maxRetries: Number.isFinite(maxRetriesNum) && maxRetriesNum >= 0 ? Math.min(maxRetriesNum, 6) : 3,
    baseDelayMs: Number.isFinite(baseDelayNum) && baseDelayNum >= 0 ? baseDelayNum : 800,
  };
}

export function isLlmConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const cfg = resolveLlmConfig(env);
  return Boolean(cfg.baseUrl && cfg.apiKey && env.PRIVACY_MODE !== 'off');
}

function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const secs = Number(header);
  if (Number.isFinite(secs) && secs >= 0) return secs * 1000;
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.max(0, date - Date.now());
  return null;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function chatCompletion(
  messages: LlmChatMessage[],
  opts: LlmChatOptions = {},
  cfgOverride?: LlmConfig
): Promise<LlmChatResult> {
  const cfg = cfgOverride ?? resolveLlmConfig();
  const model = opts.model || cfg.model || 'deepseek-chat';
  if (!cfg.baseUrl || !cfg.apiKey) {
    return { ok: false, attempts: 0, model, retried: false, error: 'LLM_NOT_CONFIGURED' };
  }

  const fetchImpl = opts.fetchImpl || fetch;
  const maxRetries = cfg.maxRetries ?? 3;
  const baseDelay = cfg.baseDelayMs ?? 800;
  const deadline = Date.now() + (opts.deadlineMs ?? 25_000);
  const protocol = cfg.protocol === 'Anthropic' ? 'Anthropic' : 'OpenAI';
  const baseTrimmed = cfg.baseUrl.replace(/\/+$/, '');
  const url = protocol === 'Anthropic' ? `${baseTrimmed}/messages` : `${baseTrimmed}/chat/completions`;

  let attempts = 0;
  let lastError = '';
  let lastStatus: number | undefined;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    attempts++;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      lastError = 'LLM_DEADLINE_EXCEEDED';
      break;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(remaining, opts.timeoutMs ?? 20_000));
    let res: Response | null = null;
    try {
      const headers: Record<string, string> =
        protocol === 'Anthropic'
          ? {
              'Content-Type': 'application/json',
              'x-api-key': cfg.apiKey,
              'anthropic-version': '2023-06-01',
            }
          : {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${cfg.apiKey}`,
            };

      let requestBody: Record<string, unknown>;
      if (protocol === 'Anthropic') {
        const systemParts = messages.filter((m) => m.role === 'system').map((m) => m.content);
        const convMessages = messages
          .filter((m) => m.role !== 'system')
          .map((m) => ({ role: m.role, content: m.content }));
        requestBody = {
          model,
          max_tokens: opts.maxTokens ?? 512,
          temperature: opts.temperature ?? 0.2,
          ...(systemParts.length > 0 ? { system: systemParts.join('\n\n') } : {}),
          messages: convMessages.length > 0 ? convMessages : [{ role: 'user', content: ' ' }],
        };
      } else {
        requestBody = {
          model,
          temperature: opts.temperature ?? 0.2,
          max_tokens: opts.maxTokens ?? 512,
          messages,
        };
      }

      res = await fetchImpl(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(requestBody),
        signal: controller.signal,
      });
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'LLM_FETCH_ERROR';
    } finally {
      clearTimeout(timer);
    }

    if (res) {
      lastStatus = res.status;
      if (res.ok) {
        try {
          if (protocol === 'Anthropic') {
            const json = (await res.json()) as { content?: Array<{ type?: string; text?: string }> };
            const textBlock = json.content?.find((b) => b.type === 'text' && b.text) || json.content?.[0];
            const content = textBlock?.text?.trim();
            if (content) {
              return { ok: true, content, status: res.status, attempts, model, retried: attempts > 1 };
            }
          } else {
            const json = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
            const content = json.choices?.[0]?.message?.content?.trim();
            if (content) {
              return { ok: true, content, status: res.status, attempts, model, retried: attempts > 1 };
            }
          }
          lastError = 'LLM_EMPTY_CONTENT';
        } catch {
          lastError = 'LLM_INVALID_JSON';
        }
      } else {
        const retryAfter = parseRetryAfter(res.headers.get('retry-after'));
        let bodyText = '';
        try {
          bodyText = (await res.text()).slice(0, 300);
        } catch {
          // ignore body read errors
        }
        lastError = `HTTP_${res.status}${bodyText ? `: ${bodyText}` : ''}`;
        // 4xx（非限流）属于确定性错误，直接返回
        if (!RETRYABLE_STATUS.has(res.status)) {
          return { ok: false, status: res.status, attempts, model, retried: attempts > 1, error: lastError };
        }
        if (attempt < maxRetries) {
          const backoff = Math.min(baseDelay * 2 ** attempt, 8000);
          const wait = Math.min(retryAfter ?? backoff, 30_000);
          if (Date.now() + wait >= deadline) {
            lastError = `LLM_DEADLINE_EXCEEDED (wait ${wait}ms exceeds deadline)`;
            break;
          }
          await sleep(wait);
          continue;
        }
        break;
      }
    }

    // 网络异常 / 空响应重试
    if (attempt < maxRetries) {
      const wait = Math.min(baseDelay * 2 ** attempt, 8000);
      if (Date.now() + wait >= deadline) {
        lastError = `LLM_DEADLINE_EXCEEDED (wait ${wait}ms exceeds deadline)`;
        break;
      }
      await sleep(wait);
    }
  }

  return { ok: false, status: lastStatus, attempts, model, retried: attempts > 1, error: lastError || 'LLM_FAILED' };
}
