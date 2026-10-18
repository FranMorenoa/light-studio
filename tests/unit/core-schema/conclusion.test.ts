/**
 * 结论形状的契约测试：字段以 `docs/specs/checks.md` §5 为唯一权威（ADR-0001 / D-061）。
 * 这里只固定「形状接受什么、拒绝什么」，判定与过期逻辑不在此层（归 `checks` / `validation`）。
 */
import { describe, expect, it } from 'vitest';

import type { Conclusion, DiagnosticCategory } from '../../../packages/core-schema/src/index.js';

const base: Conclusion = {
  checkId: 'run-1',
  ruleId: 'CHK-01',
  level: 'save',
  verdict: 'pass',
  diagnostics: [],
  inputs: ['content/works/sample.json'],
  inputDigest: 'a'.repeat(64),
  externalInputs: ['project.json'],
  checkedAt: '2026-10-18T00:00:00.000Z',
};

describe('Conclusion 形状（checks.md §5）', () => {
  it('level 与 DiagnosticCategory 是同一组值', () => {
    const levels: readonly DiagnosticCategory[] = ['save', 'relation', 'source', 'publish'];
    for (const level of levels) {
      expect({ ...base, level }.level).toBe(level);
    }
  });

  it('verdict 收 pass / fail / stale / unknown 四种，且 stale 与 unknown 不被折叠成 fail', () => {
    const verdicts: readonly Conclusion['verdict'][] = ['pass', 'fail', 'stale', 'unknown'];
    const seen = verdicts.map((verdict) => ({ ...base, verdict }).verdict);
    expect(new Set(seen).size).toBe(4);
  });

  it('inputs 是相对项目根的文件串，不是 {path, sha256}[]', () => {
    expect(base.inputs.every((entry) => typeof entry === 'string')).toBe(true);
    // @ts-expect-error checks.md §5：inputs 为 string[]，带哈希的对象不是受检文件清单
    const wrong: Conclusion = { ...base, inputs: [{ path: 'a.json', sha256: 'b'.repeat(64) }] };
    expect(wrong.inputs).toBeDefined();
  });

  it('checkedAt 只是展示字段，形状里没有任何「有效期」位置', () => {
    expect(Object.keys(base).sort()).toEqual([
      'checkId',
      'checkedAt',
      'diagnostics',
      'externalInputs',
      'inputDigest',
      'inputs',
      'level',
      'ruleId',
      'verdict',
    ]);
  });
});
