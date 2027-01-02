import { NextResponse } from 'next/server';
import { importProjectBundle, type ExportedProject } from '@/lib/projectExport';

/**
 * POST /api/project/import —— 导入项目导出文件，创建新项目命名空间（不覆盖原项目）。
 * 请求体为导出文件中的 JSON 对象本身（与 AskTable 的 sys/projects/import 一致）。
 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Partial<ExportedProject>;
    const res = importProjectBundle(body);
    return NextResponse.json(res, { status: res.ok ? 200 : 400 });
  } catch {
    return NextResponse.json(
      { ok: false, code: 'BAD_REQUEST', error: '项目导入请求参数无效（需要 JSON 导出文件）' },
      { status: 400 }
    );
  }
}
