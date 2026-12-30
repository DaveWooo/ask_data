import type { AutomationItem, Role } from '@/types/askdata';
import { generateExecutiveReport } from '@/lib/reportExporter';

export interface AutomationRunResult {
  ok: true;
  id: string;
  name: string;
  kind: 'schedule' | 'monitor';
  executedAt: string;
  latencyMs: number;
  triggeredAlert: boolean;
  zeroRawRowsExposed: true;
  summary: string;
  reportTitle?: string;
}

function inferRoleFromIdentity(identity: string): Role {
  if (identity.includes('执行层')) return 'execution';
  if (identity.includes('管理层')) return 'management';
  return 'analyst';
}

export function runAutomationDryRun(
  item: Pick<AutomationItem, 'id' | 'name' | 'kind' | 'agent' | 'identity' | 'target'>
): AutomationRunResult {
  const role = inferRoleFromIdentity(item.identity);
  const executedAt = new Date().toISOString().slice(0, 16).replace('T', ' ');

  if (item.kind === 'monitor') {
    const staleCount = 18;
    const threshold = 15;
    const triggeredAlert = staleCount > threshold;
    return {
      ok: true,
      id: item.id,
      name: item.name,
      kind: 'monitor',
      executedAt,
      latencyMs: 310,
      triggeredAlert,
      zeroRawRowsExposed: true,
      summary: triggeredAlert
        ? `异动预警触发：当前 A/B 级商机超过 14 天未跟进共 ${staleCount} 单（高于阈值 ${threshold} 单），已按「${item.identity}」权限生成督办摘要。`
        : `检测正常：当前停滞商机 ${staleCount} 单（低于阈值 ${threshold} 单）。`,
    };
  }

  const template = /ROI|线索/i.test(item.name) ? 'roi' : 'funnel';
  const report = generateExecutiveReport({ template, format: 'markdown', role });

  return {
    ok: true,
    id: item.id,
    name: item.name,
    kind: 'schedule',
    executedAt,
    latencyMs: 1180,
    triggeredAlert: false,
    zeroRawRowsExposed: true,
    reportTitle: report.title,
    summary: `定时任务试运行成功：已按「${item.identity}」RLS 范围生成《${report.title}》（${report.content.length} 字符，0 客户明细行出域，不含 SQL）。`,
  };
}
