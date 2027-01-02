import { NextResponse } from 'next/server';
import {
  liveProbeModelGateway,
  probeModelGatewayConfig,
  type ModelProbeInput,
} from '@/lib/modelGateway';

interface ProbeBody extends Partial<ModelProbeInput> {
  live?: boolean;
  apiKey?: string;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as ProbeBody;
    const input: ModelProbeInput = {
      modelId: body.modelId || '',
      protocol: body.protocol === 'Anthropic' ? 'Anthropic' : 'OpenAI',
      baseUrl: body.baseUrl || '',
      privacyMode: body.privacyMode,
    };
    const result = body.live
      ? await liveProbeModelGateway(input, { apiKey: body.apiKey || process.env.LLM_API_KEY })
      : probeModelGatewayConfig(input);
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, message: '模型探测参数无效' }, { status: 400 });
  }
}
