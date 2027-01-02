import { NextResponse } from 'next/server';
import { buildProjectExport, serializeProjectExport } from '@/lib/projectExport';

/**
 * GET /api/project/export —— 导出项目配置（连接、训练集、值索引）。
 * 与 AskTable 一致：导出文件包含明文密码，响应头提示按凭证文件保管。
 */
export async function GET() {
  try {
    const bundle = buildProjectExport();
    const content = serializeProjectExport(bundle);
    return new NextResponse(content, {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': 'attachment; filename="askdata_project_export.json"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : '项目导出失败' },
      { status: 500 }
    );
  }
}
