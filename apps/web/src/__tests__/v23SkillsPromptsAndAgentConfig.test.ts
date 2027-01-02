import { describe, expect, it } from 'vitest';
import { INITIAL_STATE } from '@/data/seed';
import { OFFICIAL_11_SKILL_TEMPLATES } from '@/lib/skillEngine';

const EXPECTED_SKILL_MARKERS: Array<{ name: string; marker: string }> = [
  { name: '归因分析', marker: '你是归因分析专家。量化分析指标变动的核心驱动因素' },
  { name: '预测趋势', marker: '你是趋势预测专家。基于历史数据进行分析和预测' },
  { name: '周期分析', marker: '你是周期分析专家。识别数据中的周期波动规律' },
  { name: '异常检测', marker: '你是异常检测专家。当用户提供指标数据时' },
  { name: '对比分析', marker: '你是对比分析专家。通过横向比较发现规律和机会' },
  { name: '下钻指标', marker: '你是下钻分析专家。将汇总指标拆解到可行动的维度' },
  { name: '编排报告', marker: '你是报告编排专家。根据数据分析结果生成结构化报告' },
];

describe('v0.23.0: default skill prompts & agent config parity', () => {
  it('updates all 7 core skills in OFFICIAL_11_SKILL_TEMPLATES with unique IDs and exact prompts', () => {
    expect(OFFICIAL_11_SKILL_TEMPLATES.length).toBe(11);
    const ids = new Set(OFFICIAL_11_SKILL_TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(11);

    for (const item of EXPECTED_SKILL_MARKERS) {
      const tpl = OFFICIAL_11_SKILL_TEMPLATES.find((t) => t.name === item.name);
      expect(tpl, `template missing: ${item.name}`).toBeDefined();
      expect(tpl?.prompt).toContain(item.marker);
    }
  });

  it('syncs the exact same 7 core skill prompts into INITIAL_STATE.skills default config', () => {
    expect(INITIAL_STATE.skills.length).toBe(11);
    for (const item of EXPECTED_SKILL_MARKERS) {
      const sk = INITIAL_STATE.skills.find((s) => s.name === item.name);
      const tpl = OFFICIAL_11_SKILL_TEMPLATES.find((t) => t.name === item.name);
      expect(sk, `seed skill missing: ${item.name}`).toBeDefined();
      expect(sk?.prompt).toContain(item.marker);
      expect(sk?.prompt).toBe(tpl?.prompt);
    }
  });
});
