/**
 * 界面文案双表（ADR-0024）：
 * - 两表键集必须完全相等（缺键是类型错，单测再咬一次运行时结构）；
 * - `?lang=en` 的选择规则；
 * - en 渲染壳时不能出现中文（验收口径）。
 */
import { afterEach, describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { StudioApp } from '../../../../apps/studio/src/ui/app/StudioApp.js';
import {
  enMessages,
  messages,
  resolveUiLanguage,
  setUiLanguage,
  zhCNMessages,
} from '../../../../apps/studio/src/ui/app/messages.js';
import { createMockClient } from '../../../../apps/studio/src/ui/data/mock.js';

/** 把嵌套对象拍平成「a.b.c」键路径，用于比较两表结构。 */
function flatten(value: unknown, prefix = ''): string[] {
  if (typeof value !== 'object' || value === null) {
    return [prefix];
  }
  return Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
    flatten(child, prefix === '' ? key : `${prefix}.${key}`),
  );
}

const CJK = /[\u4e00-\u9fff]/u;

afterEach(() => {
  setUiLanguage('zh-CN');
});

describe('文案表结构', () => {
  it('zh-CN 与 en 的键路径完全相同', () => {
    expect(flatten(enMessages).sort()).toEqual(flatten(zhCNMessages).sort());
  });

  it('en 表里没有中文（避免漏翻）', () => {
    for (const path of flatten(enMessages)) {
      const value = path
        .split('.')
        .reduce<unknown>((node, key) => (node as Record<string, unknown>)[key], enMessages);
      expect(value, `${path} 是中文`).not.toMatch(CJK);
    }
  });
});

describe('语言选择', () => {
  it('只认 ?lang=en，其余一律 zh-CN', () => {
    expect(resolveUiLanguage('?lang=en')).toBe('en');
    expect(resolveUiLanguage('lang=en&x=1')).toBe('en');
    expect(resolveUiLanguage('?lang=zh-CN')).toBe('zh-CN');
    expect(resolveUiLanguage('?lang=EN')).toBe('zh-CN');
    expect(resolveUiLanguage('')).toBe('zh-CN');
  });

  it('切换后 messages 读到对应语言，缺省仍是 zh-CN', () => {
    setUiLanguage('en');
    expect(messages.app.loading).toBe(enMessages.app.loading);
    setUiLanguage('zh-CN');
    expect(messages.app.loading).toBe(zhCNMessages.app.loading);
  });
});

describe('en 渲染壳', () => {
  it('壳里不出现中文', () => {
    setUiLanguage('en');
    const html = renderToStaticMarkup(createElement(StudioApp, { client: createMockClient() }));
    expect(html).not.toMatch(CJK);
    expect(html).toContain(enMessages.app.loading);
    expect(html).toContain(enMessages.nav.works);
  });
});
