import { NextResponse } from 'next/server';
import {
  MAX_FILE_BYTES,
  buildSampleWorkbookBase64,
  createFileDataset,
  deleteFileDataset,
  listFileDatasets,
  parseDelimitedFile,
  parseWorkbook,
  type ParsedTable,
} from '@/lib/fileImport';

/**
 * 文件数据源接口（对齐 AskTable「上传文件 / Excel / CSV」）
 * GET    /api/files                  列出已导入的文件数据集（含表、行数、PII 列）；?sample=xlsx 返回双工作表示例
 * POST   /api/files                  导入 CSV / TSV / Excel（multipart：file）或 JSON：{ fileName, content(Base64或文本) }
 * DELETE /api/files?id=              删除文件数据集
 */
export async function GET(req?: Request) {
  if (req) {
    const url = new URL(req.url);
    if (url.searchParams.get('sample') === 'xlsx') {
      return NextResponse.json({
        ok: true,
        fileName: 'crm_multi_sheet_sample.xlsx',
        format: 'xlsx',
        content: await buildSampleWorkbookBase64(),
      });
    }
  }
  const datasets = listFileDatasets().map((d) => ({
    id: d.id,
    fileName: d.fileName,
    format: d.format,
    uploadedAt: d.uploadedAt,
    rowCount: d.rowCount,
    tables: d.tables.map((t) => ({ name: t.name, rowCount: t.rowCount, columns: t.headers.length })),
    piiColumns: d.piiColumns,
    warnings: d.warnings,
    schema: d.schema,
  }));
  return NextResponse.json({ ok: true, datasets, total: datasets.length });
}

function inferFormat(fileName: string): 'csv' | 'tsv' | 'xlsx' {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) return 'xlsx';
  if (lower.endsWith('.tsv') || lower.endsWith('.txt')) return 'tsv';
  return 'csv';
}

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get('content-type') || '';
    let fileName = 'uploaded.csv';
    let tables: ParsedTable[] = [];
    let format: 'csv' | 'tsv' | 'xlsx' = 'csv';

    if (contentType.includes('multipart/form-data')) {
      const form = await req.formData();
      const file = form.get('file');
      if (!file || typeof file === 'string') {
        return NextResponse.json({ ok: false, code: 'EMPTY_FILE', error: '缺少上传文件' }, { status: 400 });
      }
      fileName = file.name || 'uploaded.csv';
      format = inferFormat(fileName);
      if (file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { ok: false, code: 'FILE_TOO_LARGE', error: `文件超过上限 ${Math.round(MAX_FILE_BYTES / 1024 / 1024)}MB` },
          { status: 400 }
        );
      }
      const buffer = await file.arrayBuffer();
      if (format === 'xlsx') {
        tables = await parseWorkbook(buffer, fileName);
      } else {
        const text = new TextDecoder('utf-8').decode(buffer);
        tables = [parseDelimitedFile(text, fileName)];
      }
    } else {
      const body = (await req.json()) as {
        fileName?: string;
        content?: string;
        encoding?: 'base64' | 'text';
        format?: 'csv' | 'tsv' | 'xlsx';
      };
      fileName = body.fileName || 'uploaded.csv';
      format = body.format || inferFormat(fileName);
      const content = body.content || '';
      if (!content.trim()) {
        return NextResponse.json({ ok: false, code: 'EMPTY_FILE', error: '文件内容不能为空' }, { status: 400 });
      }
      if (format === 'xlsx') {
        const buffer = Buffer.from(content, 'base64');
        if (buffer.byteLength > MAX_FILE_BYTES) {
          return NextResponse.json({ ok: false, code: 'FILE_TOO_LARGE', error: '文件超过大小上限' }, { status: 400 });
        }
        const ab = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
        tables = await parseWorkbook(ab as ArrayBuffer, fileName);
      } else {
        tables = [parseDelimitedFile(content, fileName)];
      }
    }

    if (tables.length === 0) {
      return NextResponse.json(
        { ok: false, code: 'EMPTY_FILE', error: '未能从文件中解析出表头，请确认文件格式（CSV / Excel 首行为表头）' },
        { status: 400 }
      );
    }

    const created = createFileDataset({ fileName, format, tables });
    if (!created.ok || !created.dataset) {
      return NextResponse.json({ ok: false, code: created.code, error: created.error }, { status: 400 });
    }
    const d = created.dataset;
    return NextResponse.json({
      ok: true,
      dataset: {
        id: d.id,
        fileName: d.fileName,
        format: d.format,
        uploadedAt: d.uploadedAt,
        rowCount: d.rowCount,
        tables: d.tables.map((t) => ({ name: t.name, rowCount: t.rowCount, columns: t.headers.length })),
        piiColumns: d.piiColumns,
        warnings: d.warnings,
        schema: d.schema,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '文件导入失败';
    return NextResponse.json({ ok: false, code: 'IMPORT_FAILED', error: `文件解析失败：${msg}` }, { status: 400 });
  }
}

export async function DELETE(req: Request) {
  const url = new URL(req.url);
  const id = url.searchParams.get('id') || '';
  if (!id) {
    return NextResponse.json({ ok: false, error: '缺少文件数据集 id' }, { status: 400 });
  }
  const deleted = deleteFileDataset(id);
  return NextResponse.json({ ok: deleted, message: deleted ? '已删除文件数据集' : '文件数据集不存在' });
}
