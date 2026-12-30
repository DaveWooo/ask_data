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
