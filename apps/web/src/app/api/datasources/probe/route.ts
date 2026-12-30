import { NextResponse } from 'next/server';
import type { SqlDialect } from '@/types/askdata';
import { probeDataSourceAdapter } from '@/lib/datasourceAdapter';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      id?: string;
      name?: string;
      type?: SqlDialect;
      status?: 'connected' | 'planned';
    };
    const type: SqlDialect =
      body.type === 'mysql' || body.type === 'databricks' ? body.type : 'tsql';
    const result = probeDataSourceAdapter({
      id: body.id || 'ds_custom',
      name: body.name || type.toUpperCase(),
      type,
      status: body.status === 'planned' ? 'planned' : 'connected',
    });
    return NextResponse.json(result, { status: result.ok ? 200 : 400 });
  } catch {
    return NextResponse.json({ ok: false, message: '数据源探测参数无效' }, { status: 400 });
  }
}
