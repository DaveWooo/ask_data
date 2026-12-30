import type { Role } from '@/types/askdata';
import {
  decomposeMetricChange,
  detectFunnelBottlenecks,
  forecastPipelineRevenue,
} from '@/lib/analyticsEngine';

export type ReportTemplate = 'funnel' | 'roi';
export type ReportFormat = 'markdown' | 'html';

export interface ExportedReport {
  title: string;
  template: ReportTemplate;
  format: ReportFormat;
  fileName: string;
  mimeType: string;
  content: string;
  generatedAt: string;
  zeroRawRowsExposed: true;
  sqlIncluded: false;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function nowLabel(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hh}:${mm}`;
}

export function generateExecutiveReport(opts: {
  template?: ReportTemplate;
  format?: ReportFormat;
  role?: Role;
}): ExportedReport {
  const template: ReportTemplate = opts.template === 'roi' ? 'roi' : 'funnel';
  const format: ReportFormat = opts.format === 'html' ? 'html' : 'markdown';
  const role: Role = opts.role === 'execution' || opts.role === 'management' ? opts.role : 'analyst';
  const generatedAt = nowLabel();
  const scopeLabel =
    role === 'execution'
      ? '执行层（本人/团队 RLS）'
      : role === 'management'
      ? '管理层（华东大区 RLS）'
      : '数据分析师（全量脱敏聚合）';

  const attr = decomposeMetricChange();
  const funnel = detectFunnelBottlenecks();
  const forecast = forecastPipelineRevenue(undefined, 4);
  const topDrag = attr.drivers[0];

  const title =
    template === 'roi' ? 'CRM 线索渠道 ROI 复盘月报' : 'CRM 销售漏斗转化与归因周报';

  const kpiRows =
    template === 'roi'
      ? [
          ['综合渠道 ROI', '2.4x', '环比 +0.3x'],
          ['平均有效线索成本 (CPL)', '¥496', '环比 -¥38'],
          ['最佳渠道（行业峰会）', '4.2x', 'CPL ¥420'],
          ['低效预警（信息流投放）', '0.6x', '低于盈亏平衡线'],
        ]
      : [
          ['商机赢单率', `${attr.rateBPct}%`, `${attr.totalDeltaPt.toFixed(1)} pt`],
          ['最大拖累维度', topDrag.segment, `${topDrag.contributionPt.toFixed(2)} pt`],
          ['漏斗最大瓶颈', funnel.bottleneckStage, '需优先督办'],
          [
            '未来 4 周预测基准',
            `${forecast.forecasts[forecast.forecasts.length - 1].point} 万元`,
            `80% 置信 ${forecast.forecasts[forecast.forecasts.length - 1].lower}~${forecast.forecasts[forecast.forecasts.length - 1].upper} 万元`,
          ],
        ];

  const mdLines: string[] = [
    `# ${title}`,
    '',
    `> 生成时间：${generatedAt} | 数据视角：${scopeLabel} | 隐私模式：\`metadata_only\`（0 客户明细行出域，不含 SQL）`,
    '',
    '## 一、核心 KPI 概览',
    '',
    '| 指标 | 当前值 | 变动 / 说明 |',
    '| :--- | :--- | :--- |',
    ...kpiRows.map(([k, v, d]) => `| ${k} | **${v}** | ${d} |`),
    '',
    '## 二、Shapley Mix-Rate 多维归因分解',
    '',
    '| 维度 | 结构效应 (pt) | 转化率效应 (pt) | 合计贡献 (pt) |',
    '| :--- | ---: | ---: | ---: |',
    ...attr.drivers.map(
      (d) =>
        `| ${d.segment} | ${d.mixEffectPt.toFixed(2)} | ${d.rateEffectPt.toFixed(2)} | ${d.contributionPt.toFixed(2)} |`
    ),
    '',
    '## 三、漏斗阶段转化与瓶颈诊断',
    '',
    '| 阶段 | 商机数 | 累计转化率 | 环节转化率 | 标杆偏差 |',
    '| :--- | ---: | ---: | ---: | ---: |',
    ...funnel.stages.map(
      (s) =>
        `| ${s.name}${s.isBottleneck ? '（瓶颈）' : ''} | ${s.count} | ${s.cumulativeRatePct}% | ${s.stepRatePct}% | ${s.deltaPt} pt |`
    ),
    '',
    '## 四、未来 4 周商机收入预测（OLS 80% 置信区间）',
    '',
    '| 周期 | 预测基准（万元） | 下界 | 上界 |',
    '| :--- | ---: | ---: | ---: |',
    ...forecast.forecasts.map((f) => `| ${f.label} | ${f.point} | ${f.lower} | ${f.upper} |`),
    '',
    '## 五、可执行行动建议',
    '',
    ...funnel.recommendations.map((r) => `- **[${r.level}]** ${r.text}`),
    '',
  ];

  const markdown = mdLines.join('\n');

  if (format === 'markdown') {
    return {
      title,
      template,
      format,
      fileName: `askdata_${template}_report.md`,
      mimeType: 'text/markdown;charset=utf-8',
      content: markdown,
      generatedAt,
      zeroRawRowsExposed: true,
      sqlIncluded: false,
    };
  }

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif; color: #111827; max-width: 900px; margin: 32px auto; padding: 0 24px; line-height: 1.6; }
  h1 { font-size: 24px; margin-bottom: 6px; }
  .meta { font-size: 12px; color: #6b7280; margin-bottom: 24px; padding-bottom: 12px; border-bottom: 1px solid #e5e7eb; }
  h2 { font-size: 16px; margin-top: 24px; }
  .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  .kpi { border: 1px solid #e5e7eb; border-radius: 10px; padding: 12px; }
  .kpi-label { font-size: 12px; color: #6b7280; }
  .kpi-val { font-size: 20px; font-weight: 700; margin: 4px 0; }
  .kpi-delta { font-size: 12px; color: #0e70c0; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-size: 13px; }
  th, td { border: 1px solid #e5e7eb; padding: 8px 10px; text-align: left; }
  th { background: #f9fafb; font-weight: 600; }
  ul { padding-left: 18px; }
  @media print { body { margin: 0; } }
</style>
</head>
<body>
  <h1>${escapeHtml(title)}</h1>
  <div class="meta">生成时间：${escapeHtml(generatedAt)} · 数据视角：${escapeHtml(scopeLabel)} · 零客户明细行出域 · 不含底层 SQL</div>
  <h2>一、核心 KPI 概览</h2>
  <div class="kpis">
    ${kpiRows
      .map(
        ([k, v, d]) =>
          `<div class="kpi"><div class="kpi-label">${escapeHtml(k)}</div><div class="kpi-val">${escapeHtml(v)}</div><div class="kpi-delta">${escapeHtml(d)}</div></div>`
      )
      .join('')}
  </div>
  <h2>二、Shapley Mix-Rate 多维归因分解</h2>
  <table><thead><tr><th>维度</th><th>结构效应 (pt)</th><th>转化率效应 (pt)</th><th>合计贡献 (pt)</th></tr></thead><tbody>
    ${attr.drivers
      .map(
        (d) =>
          `<tr><td>${escapeHtml(d.segment)}</td><td>${d.mixEffectPt.toFixed(2)}</td><td>${d.rateEffectPt.toFixed(2)}</td><td>${d.contributionPt.toFixed(2)}</td></tr>`
      )
      .join('')}
  </tbody></table>
  <h2>三、漏斗阶段转化与瓶颈诊断</h2>
  <table><thead><tr><th>阶段</th><th>商机数</th><th>累计转化率</th><th>环节转化率</th><th>标杆偏差</th></tr></thead><tbody>
    ${funnel.stages
      .map(
        (s) =>
          `<tr><td>${escapeHtml(s.name)}${s.isBottleneck ? '（瓶颈）' : ''}</td><td>${s.count}</td><td>${s.cumulativeRatePct}%</td><td>${s.stepRatePct}%</td><td>${s.deltaPt} pt</td></tr>`
      )
      .join('')}
  </tbody></table>
  <h2>四、未来 4 周商机收入预测（OLS 80% 置信区间）</h2>
  <table><thead><tr><th>周期</th><th>预测基准（万元）</th><th>下界</th><th>上界</th></tr></thead><tbody>
    ${forecast.forecasts
      .map(
        (f) => `<tr><td>${escapeHtml(f.label)}</td><td>${f.point}</td><td>${f.lower}</td><td>${f.upper}</td></tr>`
      )
      .join('')}
  </tbody></table>
  <h2>五、可执行行动建议</h2>
  <ul>
    ${funnel.recommendations.map((r) => `<li><strong>[${escapeHtml(r.level)}]</strong> ${escapeHtml(r.text)}</li>`).join('')}
  </ul>
</body>
</html>`;

  return {
    title,
    template,
    format,
    fileName: `askdata_${template}_report.html`,
    mimeType: 'text/html;charset=utf-8',
    content: html,
    generatedAt,
    zeroRawRowsExposed: true,
    sqlIncluded: false,
  };
}
