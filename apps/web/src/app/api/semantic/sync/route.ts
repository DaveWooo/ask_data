import { NextResponse } from 'next/server';
import type { MetricItem } from '@/types/askdata';
import {
  loadSemanticRepository,
  mergeYamlWithCatalog,
  serializeCatalogToYaml,
} from '@/lib/semanticLayer';

export async function GET() {
  try {
    const repo = loadSemanticRepository();
    return NextResponse.json({
      ok: true,
      models: repo.models,
      yamlMetricCount: repo.metrics.length,
      synonymCount: Object.keys(repo.synonyms).length,
      metrics: repo.metrics,
      synonyms: repo.synonyms,
      enums: repo.enums,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : '加载 YAML 语义仓库失败' },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as {
      existingMetrics?: MetricItem[];
    };
    const repo = loadSemanticRepository();
    const existing = Array.isArray(body.existingMetrics) ? body.existingMetrics : [];
    const merged = mergeYamlWithCatalog(existing, repo.metrics);
    const yamlText = serializeCatalogToYaml(merged.metrics);

    return NextResponse.json({
      ok: true,
      models: repo.models,
      addedCount: merged.addedCount,
      totalCount: merged.totalCount,
      metrics: merged.metrics,
      synonyms: repo.synonyms,
      yamlText,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'YAML 同步失败' },
      { status: 500 }
    );
  }
}
