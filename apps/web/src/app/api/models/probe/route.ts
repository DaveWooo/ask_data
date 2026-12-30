import { NextResponse } from 'next/server';
import { probeModelGatewayConfig, type ModelProbeInput } from '@/lib/modelGateway';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<ModelProbeInput>;
    const result = probeModelGatewayConfig({
      modelId: body.modelId || '',
      protocol: body.protocol === 'Anthropic' ? 'Anthropic' : 'OpenAI',
      baseUrl: body.baseUrl || '',
      privacyMode: body.privacyMode,
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, message: '模型探测参数无效' }, { status: 400 });
  }
}
