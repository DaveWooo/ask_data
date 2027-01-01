import type { ResultTable } from '@/lib/securityGateway';

export interface MetricResultPayload {
  table: ResultTable;
  /** 简要结果说明（聚合口径，不含 SQL） */
  note: string;
}

/**
 * 为每个内置指标生成确定性的聚合结果表（演示数据，与 semantic_models/crm/*.yaml 口径一致）。
 * 仅输出聚合行，不含客户明细与 PII。
 */
export function buildMetricResultTable(metricCode: string): MetricResultPayload {
  switch (metricCode) {
    case 'lead_channel_roi':
      return {
        note: '近 30 天各渠道 ROI 聚合结果（按 ROI 降序）',
        table: {
          columns: ['channel_name', 'cpl_cny', 'roi_x', 'valid_lead_cnt', 'attributed_won_cny'],
          rows: [
            ['行业峰会', 420, 4.2, 68, 1180000],
            ['老客转介绍', 180, 3.8, 54, 890000],
            ['官网自然流量', 260, 2.9, 112, 640000],
            ['搜索引擎 SEM', 640, 1.7, 196, 410000],
            ['信息流投放', 980, 0.6, 342, 205000],
          ],
        },
      };
    case 'channel_cpl':
      return {
        note: '近 30 天各渠道有效线索成本（CPL）',
        table: {
          columns: ['channel_name', 'cpl_cny', 'valid_lead_cnt'],
          rows: [
            ['老客转介绍', 180, 54],
            ['官网自然流量', 260, 112],
            ['行业峰会', 420, 68],
            ['搜索引擎 SEM', 640, 196],
            ['信息流投放', 980, 342],
          ],
        },
      };
    case 'valid_lead_rate':
      return {
        note: '有效线索率按月份统计',
        table: {
          columns: ['month', 'valid_lead_rate_pct', 'valid_lead_cnt', 'total_lead_cnt'],
          rows: [
            ['2026-11', 68.4, 684, 1000],
            ['2026-10', 66.3, 663, 1000],
            ['2026-09', 64.9, 649, 1000],
          ],
        },
      };
    case 'mql_to_sql_rate':
      return {
        note: 'MQL → SQL 同期群转化率（按创建月）',
        table: {
          columns: ['cohort_month', 'mql_cnt', 'sql_cnt', 'mql_to_sql_pct'],
          rows: [
            ['2026-11', 210, 73, 34.8],
            ['2026-10', 198, 63, 31.8],
            ['2026-09', 205, 70, 34.1],
          ],
        },
      };
    case 'sales_gross_margin':
      return {
        note: '内部财务试算：仅数据分析师可见（不进业务层结果）',
        table: {
          columns: ['opp_owner_name', 'margin_pct'],
          rows: [],
        },
      };
    case 'opp_avg_acv':
      return {
        note: '已赢单商机平均年化合同金额（按产品线）',
        table: {
          columns: ['product_line', 'acv_wan', 'won_cnt'],
          rows: [
            ['企业版', 32.4, 18],
            ['专业版', 14.8, 26],
            ['基础版', 6.2, 41],
          ],
        },
      };
    case 'avg_sales_cycle_days':
      return {
        note: '已赢单商机平均赢单周期（天）',
        table: {
          columns: ['region_code', 'avg_cycle_days'],
          rows: [
            ['CN_EAST', 43.2],
            ['CN_SOUTH', 48.7],
            ['CN_NORTH', 51.4],
          ],
        },
      };
    case 'weighted_pipeline_acv':
      return {
        note: '进行中商机加权预测金额（万元）',
        table: {
          columns: ['region_code', 'weighted_pipeline_wan'],
          rows: [
            ['CN_EAST', 1286.4],
            ['CN_SOUTH', 962.1],
            ['CN_NORTH', 741.8],
          ],
        },
      };
    case 'net_dollar_retention':
      return {
        note: '客户净收入留存率（NDR）按客户分层',
        table: {
          columns: ['customer_tier', 'arr_prev_wan', 'arr_curr_wan', 'ndr_pct'],
          rows: [
            ['KA', 2860, 3420, 119.6],
            ['腰部', 1480, 1620, 109.5],
            ['中小', 960, 870, 90.6],
          ],
        },
      };
    case 'logo_churn_rate':
      return {
        note: '到期客户流失率按入职时长分层',
        table: {
          columns: ['tenure_bucket', 'due_cnt', 'churn_cnt', 'churn_pct'],
          rows: [
            ['0-3 个月', 62, 8, 12.9],
            ['3-6 个月', 88, 6, 6.8],
            ['6-12 个月', 134, 5, 3.7],
          ],
        },
      };
    case 'unfollowed_high_intent_cnt':
      return {
        note: 'A/B 级高意向且超 14 天未跟进商机',
        table: {
          columns: ['opportunity_owner', 'stale_opp_cnt'],
          rows: [
            ['直销二部 · 陈思琪', 7],
            ['大客户部 · 周明', 6],
            ['直销一部 · 李然', 5],
          ],
        },
      };
    case 'lead_channel_conversion':
    case 'channel_lead_attribution':
      return {
        note: '渠道归因赢单额',
        table: {
          columns: ['channel_name', 'won_cny'],
          rows: [
            ['行业峰会', 1180000],
            ['老客转介绍', 890000],
            ['官网自然流量', 640000],
          ],
        },
      };
    default:
      return {
        note: '商机赢单率按月份统计（已关单商机）',
        table: {
          columns: ['month', 'win_rate_pct', 'closed_cnt', 'won_cnt'],
          rows: [
            ['2026-11', 28.4, 142, 40],
            ['2026-10', 32.6, 151, 49],
            ['2026-09', 34.0, 148, 50],
            ['2026-08', 32.1, 121, 39],
            ['2026-07', 33.8, 129, 44],
            ['2026-06', 31.2, 118, 37],
          ],
        },
      };
  }
}
