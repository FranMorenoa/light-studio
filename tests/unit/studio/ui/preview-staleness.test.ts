/**
 * 预览过期标记（会话级）：内容保存或换模板后，已有构建产物不再代表当前内容。
 *
 * 标记只存时间点，不存 buildId：比较产物 `builtAt` 是否早于标记，重建完成后
 * 自然失效，不需要构建事件把每个页面重新接一遍。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  clearPreviewStale,
  markPreviewStale,
  previewStaleSince,
} from '../../../../apps/studio/src/ui/app/preview-staleness.js';

const store = new Map<string, string>();

beforeEach(() => {
  store.clear();
  vi.stubGlobal('window', {
    sessionStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
    },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('预览过期标记', () => {
  it('没有标记时任何产物都不算过期', () => {
    expect(previewStaleSince('2026-10-18T00:00:00.000Z')).toBe(false);
    expect(previewStaleSince(null)).toBe(false);
  });

  it('标记后：旧产物与无产物都算过期，新产物不算', () => {
    markPreviewStale(Date.parse('2026-10-22T02:00:00.000Z'));
    expect(previewStaleSince('2026-10-18T00:00:00.000Z')).toBe(true);
    expect(previewStaleSince(null)).toBe(true);
    expect(previewStaleSince('2026-10-22T03:00:00.000Z')).toBe(false);
  });

  it('清除后回到未标记', () => {
    markPreviewStale(Date.now());
    clearPreviewStale();
    expect(previewStaleSince(null)).toBe(false);
  });

  it('没有 window（SSR / 单测）时不抛错', () => {
    vi.unstubAllGlobals();
    expect(() => {
      markPreviewStale();
      clearPreviewStale();
    }).not.toThrow();
    expect(previewStaleSince(null)).toBe(false);
  });
});
