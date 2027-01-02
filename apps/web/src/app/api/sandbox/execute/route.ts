import { NextResponse } from 'next/server';
import { callPythonSandboxExecute } from '@/lib/pythonSandboxClient';

interface SandboxBody {
  code?: string;
  rows?: Array<Record<string, unknown>>;
  columns?: string[];
  timeoutSec?: number;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as SandboxBody;
    const result = await callPythonSandboxExecute({
      code: body.code || '',
      rows: Array.isArray(body.rows) ? body.rows : [],
      columns: Array.isArray(body.columns) ? body.columns : undefined,
      timeoutSec: body.timeoutSec,
    });
    const status = result.ok ? 200 : result.code === 'SANDBOX_POLICY_BLOCKED' ? 403 : 400;
    return NextResponse.json(result, { status });
  } catch {
    return NextResponse.json({ ok: false, error: '沙箱执行请求参数无效' }, { status: 400 });
  }
}
