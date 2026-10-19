/**
 * 最近项目（D-146）：去重、置顶、上限 5、坏文件当空表（D-152 单测面）。
 */
import { describe, expect, it } from 'vitest';

import { addRecent, parseRecentFile } from '../../../../apps/desktop/src/session.js';
import type { RecentEntry } from '../../../../apps/desktop/src/session.js';

function entry(root: string, index: number): RecentEntry {
  return { root, openedAt: `2026-10-19T00:00:0${String(index)}Z` };
}

describe('addRecent（recent.json 裁剪）', () => {
  it('新项目置顶', () => {
    const next = addRecent([entry('a', 1)], 'b');
    expect(next.map((e) => e.root)).toEqual(['b', 'a']);
  });

  it('重复打开 = 去重并提到最前（时间刷新）', () => {
    const next = addRecent(
      [entry('a', 1), entry('b', 2)],
      'a',
      () => new Date('2026-10-20T00:00:00Z'),
    );
    expect(next.map((e) => e.root)).toEqual(['a', 'b']);
    expect(next[0]?.openedAt).toBe('2026-10-20T00:00:00.000Z');
  });

  it('上限 5 条，最旧的被裁掉', () => {
    const five = ['a', 'b', 'c', 'd', 'e'].map((root, index) => entry(root, index));
    const next = addRecent(five, 'f');
    expect(next.map((e) => e.root)).toEqual(['f', 'a', 'b', 'c', 'd']);
  });
});

describe('parseRecentFile（坏形状当空表，不抛）', () => {
  it('合法列表 → 条目', () => {
    const raw = JSON.stringify([entry('a', 1)]);
    expect(parseRecentFile(raw)).toEqual([entry('a', 1)]);
  });

  it('坏 JSON / 非数组 / 字段缺失 / 空根 → 空表或过滤', () => {
    expect(parseRecentFile('nope')).toEqual([]);
    expect(parseRecentFile('{"root":"a"}')).toEqual([]);
    expect(parseRecentFile('[{"openedAt":"x"}]')).toEqual([]);
    expect(parseRecentFile('[{"root":"","openedAt":"x"}]')).toEqual([]);
  });
});
