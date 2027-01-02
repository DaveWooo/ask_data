export interface ModelProbeInput {
  modelId: string;
  protocol: 'OpenAI' | 'Anthropic';
  baseUrl: string;
  privacyMode?: string;
}

export interface ModelProbeResult {
  ok: boolean;
  modelId: string;
  protocol: 'OpenAI' | 'Anthropic';
  baseUrl: string;
  mode: 'live' | 'simulated';
  latencyMs: number;
  privacyMode: string;
  endpointPath: string;
  message: string;
}

export function validateModelEndpointUrl(rawUrl: string): { ok: boolean; normalized?: string; error?: string } {
  const trimmed = (rawUrl || '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return { ok: false, error: 'Base URL 不能为空' };
  }
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') {
      return { ok: false, error: '仅支持 http 或 https 协议端点' };
    }
    return { ok: true, normalized: trimmed };
  } catch {
    return { ok: false, error: 'Base URL 格式无效' };
  }
}

export function probeModelGatewayConfig(input: ModelProbeInput): ModelProbeResult {
  const urlCheck = validateModelEndpointUrl(input.baseUrl);
  const privacyMode = input.privacyMode || (input.baseUrl.includes('.internal') ? 'intranet_isolated' : 'metadata_only');
  const endpointPath = input.protocol === 'Anthropic' ? '/messages' : '/chat/completions';

  if (!urlCheck.ok || !urlCheck.normalized) {
    return {
      ok: false,
      modelId: input.modelId,
      protocol: input.protocol,
      baseUrl: input.baseUrl,
      mode: 'simulated',
      latencyMs: 0,
      privacyMode,
      endpointPath,
      message: urlCheck.error || '端点校验失败',
    };
  }

  if (!input.modelId.trim()) {
    return {
      ok: false,
      modelId: '',
      protocol: input.protocol,
      baseUrl: urlCheck.normalized,
      mode: 'simulated',
      latencyMs: 0,
      privacyMode,
      endpointPath,
      message: '模型 ID 不能为空',
    };
  }

  const isIntranet = urlCheck.normalized.includes('.internal') || urlCheck.normalized.includes('localhost');
  const latencyMs = isIntranet ? 96 : 380;

  return {
    ok: true,
    modelId: input.modelId.trim(),
    protocol: input.protocol,
    baseUrl: urlCheck.normalized,
    mode: 'simulated',
    latencyMs,
    privacyMode,
    endpointPath,
    message: `模型 ${input.modelId.trim()} 兼容协议校验通过（${input.protocol} ${endpointPath} · ${privacyMode} · 预估 TTFT ${latencyMs}ms）`,
  };
}

export interface LiveProbeOptions {
  apiKey?: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * 真实 HTTP 远程端点探活：
 * - OpenAI 兼容：优先请求 GET /models（若携带 apiKey，失败则报告真实 HTTP 状态码）
 * - Anthropic：发送最小 1-token POST /messages 或验证端点连通性
 */
export async function liveProbeModelGateway(
  input: ModelProbeInput,
  opts: LiveProbeOptions = {}
): Promise<ModelProbeResult> {
  const baseCheck = probeModelGatewayConfig(input);
  if (!baseCheck.ok) {
    return baseCheck;
  }

  const fetchImpl = opts.fetchImpl || fetch;
  const apiKey = (opts.apiKey || '').trim();
  const timeoutMs = Math.min(Math.max(opts.timeoutMs ?? 5000, 500), 15000);
  const endpointUrl =
    input.protocol === 'Anthropic'
      ? `${baseCheck.baseUrl}/messages`
      : `${baseCheck.baseUrl}/models`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const headers: Record<string, string> = {};
    if (input.protocol === 'Anthropic') {
      headers['Content-Type'] = 'application/json';
      headers['anthropic-version'] = '2023-06-01';
      if (apiKey) headers['x-api-key'] = apiKey;
    } else if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }

    const res = await fetchImpl(
      endpointUrl,
      input.protocol === 'Anthropic'
        ? {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model: baseCheck.modelId,
              max_tokens: 1,
              messages: [{ role: 'user', content: 'ping' }],
            }),
            signal: controller.signal,
          }
        : {
            method: 'GET',
            headers,
            signal: controller.signal,
          }
    );

    const latencyMs = Math.max(1, Date.now() - startedAt);
    const reachable = res.status < 500;
    const isAuthStatus = res.status === 401 || res.status === 403;

    if (res.ok) {
      return {
        ...baseCheck,
        ok: true,
        mode: 'live',
        latencyMs,
        message: `真实探活成功：${baseCheck.modelId}（${input.protocol} HTTP ${res.status} · ${latencyMs}ms · ${baseCheck.privacyMode}）`,
      };
    }

    if (isAuthStatus) {
      return {
        ...baseCheck,
        ok: true,
        mode: 'live',
        latencyMs,
        message: `端点可达但需要有效 API Key（HTTP ${res.status} · ${latencyMs}ms · ${baseCheck.endpointPath}）`,
      };
    }

    return {
      ...baseCheck,
      ok: false,
      mode: 'live',
      latencyMs,
      message: reachable
        ? `远程端点返回异常状态 HTTP ${res.status}（${latencyMs}ms）`
        : `远程服务不可用 HTTP ${res.status}（${latencyMs}ms）`,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - startedAt);
    const reason = err instanceof Error ? err.message : '网络不可达';
    return {
      ...baseCheck,
      ok: false,
      mode: 'live',
      latencyMs,
      message: `远程端点连接失败：${reason}（${latencyMs}ms）`,
    };
  } finally {
    clearTimeout(timer);
  }
}

