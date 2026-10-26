/**
 * 删除后焦点迁移目标的纯逻辑单测（visual-restoration-plan.md:354 口径）。
 * 元素级聚焦（哪个 DOM 拿焦点）由 e2e 键盘走查覆盖（studio-smoke.spec.ts）。
 */
import { describe, expect, it } from 'vitest';

import {
  neighborIdAfterDelete,
  neighborIndexAfterDelete,
} from '../../../../apps/studio/src/ui/app/focus-after-delete.js';

describe('neighborIdAfterDelete（id 版：下一条 → 上一条 → null）', () => {
  it('删中间条目：焦点目标 = 下一条', () => {
    expect(neighborIdAfterDelete(['a', 'b', 'c'], 'b')).toBe('c');
  });

  it('删最后一条：焦点目标 = 上一条', () => {
    expect(neighborIdAfterDelete(['a', 'b', 'c'], 'c')).toBe('b');
  });

  it('删第一条且只有两条：焦点目标 = 原第二条（新首条）', () => {
    expect(neighborIdAfterDelete(['a', 'b'], 'a')).toBe('b');
  });

  it('列表只剩一条再删：焦点目标 = null（空态主按钮场景）', () => {
    expect(neighborIdAfterDelete(['only'], 'only')).toBeNull();
  });

  it('被删 id 不在列表（并发漂移）：给 null，调用方走空态兜底', () => {
    expect(neighborIdAfterDelete(['a', 'b'], 'zzz')).toBeNull();
  });

  it('空列表：null', () => {
    expect(neighborIdAfterDelete([], 'a')).toBeNull();
  });
});

describe('neighborIndexAfterDelete（index 版：模块流用）', () => {
  it('删中间：下一条的下标', () => {
    expect(neighborIndexAfterDelete(3, 1)).toBe(2);
  });

  it('删最后一条：上一条的下标', () => {
    expect(neighborIndexAfterDelete(3, 2)).toBe(1);
  });

  it('删唯一一个模块：null（空态）', () => {
    expect(neighborIndexAfterDelete(1, 0)).toBeNull();
  });

  it('越界下标：null', () => {
    expect(neighborIndexAfterDelete(3, 3)).toBeNull();
    expect(neighborIndexAfterDelete(3, -1)).toBeNull();
  });
});
