/**
 * T7 契约测试（packages.md §5.7 / ADR-0052 §2.2-2 / D-038）：
 * `BlockingItem.reason` 是 `'previously-published'` 单值 union，且**只在发布级出现**。
 *
 * 契约事实（与单测 tests/unit/validation/report.test.ts 互补，这里只钉跨级不变量）：
 * 1. 发布级 + 命中曾公开投影 ⇒ blocking[] 条目带 `reason: 'previously-published'`，
 *    scope 是 entity（逐件阻塞，不是整站拒绝）；
 * 2. 保存级即使传入同一投影与同一诊断，也产生不出任何带 reason 的条目（warning 的
 *    升级只属于发布级）；
 * 3. 任何级别的报告里，reason 的取值域只有 undefined 与 'previously-published'——
 *    装配层从不发明第二个值。
 */
import { describe, expect, it } from 'vitest';

import { assembleReport } from '../../packages/validation/src/index.js';
import type { AssembleReportInput, CheckReport } from '../../packages/validation/src/index.js';

const seriesWarning = {
  code: 'work.series_single_member',
  params: { workId: 'w1', memberCount: 1 },
  target: { kind: 'work' as const, id: 'w1' },
};

function assemble(input: Omit<AssembleReportInput, 'diagnostics'>): CheckReport {
  return assembleReport({ ...input, diagnostics: [seriesWarning] });
}

describe('T7：BlockingItem.reason 只在 publish 出现', () => {
  it('发布级命中升级：reason 出现且取值固定、scope 是 entity', () => {
    const report = assemble({ level: 'publish', previouslyPublishedWorkIds: ['w1'] });
    expect(report.blocking).toHaveLength(1);
    const item = report.blocking[0];
    expect(item?.gate).toBe('publish');
    expect(item?.scope).toBe('entity');
    expect(item?.reason).toBe('previously-published');
  });

  it('保存级同一输入：不产生任何 reason（warning 不升级）', () => {
    const report = assemble({ level: 'save', previouslyPublishedWorkIds: ['w1'] });
    expect(report.blocking).toEqual([]);
    expect(report.diagnostics).toHaveLength(1);
    expect(report.diagnostics[0]?.severity).toBe('warning');
  });

  it('全级别扫描：reason 的取值域只有 undefined 与 previously-published', () => {
    const reports = [
      assemble({ level: 'save', previouslyPublishedWorkIds: ['w1'] }),
      assemble({ level: 'save' }),
      assemble({ level: 'publish', previouslyPublishedWorkIds: ['w1'] }),
      assemble({ level: 'publish' }),
      assemble({ level: 'publish', readOnly: true, previouslyPublishedWorkIds: ['w1'] }),
    ];
    const values = reports.flatMap((report) => report.blocking.map((item) => item.reason));
    for (const value of values) {
      expect([undefined, 'previously-published']).toContain(value);
    }
    // 升级条目恰好两条：可写发布与只读发布（其余三份报告不产生 blocking 条目）。
    expect(values.filter((value) => value === 'previously-published')).toHaveLength(2);
  });
});
