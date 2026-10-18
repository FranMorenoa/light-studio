/**
 * message catalog 的形状契约：diagnostics.md §6 全部 code 覆盖、两个 locale 键集相等、
 * 每条文案的占位符集合等于契约 params 键集合、命名空间不相交。
 */
import { describe, expect, it } from 'vitest';
import enDiagnostics from '../../../packages/i18n/src/messages/en/diagnostics.json' with { type: 'json' };
import enUi from '../../../packages/i18n/src/messages/en/ui.json' with { type: 'json' };
import zhCnDiagnostics from '../../../packages/i18n/src/messages/zh-CN/diagnostics.json' with { type: 'json' };
import zhCnUi from '../../../packages/i18n/src/messages/zh-CN/ui.json' with { type: 'json' };
import {
  hasMessage,
  LOCALES,
  missingKeys,
  SOURCE_LOCALE,
  t,
} from '../../../packages/i18n/src/index.js';
import type { Locale } from '../../../packages/i18n/src/index.js';
import { DIAGNOSTIC_CONTRACTS, UI_MESSAGE_KEYS, UI_MESSAGE_PLACEHOLDERS } from './fixtures.js';

type MessageTable = Readonly<Record<string, string>>;

const DIAGNOSTIC_TABLES: Readonly<Record<Locale, MessageTable>> = {
  'zh-CN': zhCnDiagnostics,
  en: enDiagnostics,
};

const UI_TABLES: Readonly<Record<Locale, MessageTable>> = {
  'zh-CN': zhCnUi,
  en: enUi,
};

const LOCALE_LIST: readonly Locale[] = LOCALES;

const PLACEHOLDER_PATTERN = /\{([A-Za-z0-9_]+)\}/g;

const EXPECTED_DIAGNOSTIC_CODES = sorted(DIAGNOSTIC_CONTRACTS.map((contract) => contract.code));

function sorted(values: readonly string[]): string[] {
  return [...values].sort();
}

function placeholdersOf(template: string): string[] {
  const names: string[] = [];
  for (const match of template.matchAll(PLACEHOLDER_PATTERN)) {
    const name = match[1];
    if (name !== undefined) {
      names.push(name);
    }
  }
  return names;
}

function tableOf(
  tables: Readonly<Record<Locale, MessageTable>>,
  locale: Locale,
  key: string,
): string {
  const template = tables[locale][key];
  if (template === undefined) {
    throw new Error(`缺少文案：locale=${locale} key=${key}`);
  }
  return template;
}

describe('diagnostics catalog 的 fixture 自身', () => {
  it('code 不重复，且与 diagnostics.md §6 的条数一致（fixture 自身即期望值）', () => {
    expect(new Set(EXPECTED_DIAGNOSTIC_CODES).size).toBe(DIAGNOSTIC_CONTRACTS.length);
    expect(DIAGNOSTIC_CONTRACTS.length).toBeGreaterThan(0);
  });
});

describe.each([...LOCALE_LIST])('diagnostics catalog（%s）', (locale) => {
  it('键集等于契约 code 集', () => {
    expect(sorted(Object.keys(DIAGNOSTIC_TABLES[locale]))).toEqual(EXPECTED_DIAGNOSTIC_CODES);
  });

  it.each([...DIAGNOSTIC_CONTRACTS])('$code 的占位符集合等于 params 键集合', ({ code, params }) => {
    const template = tableOf(DIAGNOSTIC_TABLES, locale, code);

    expect(template.trim()).not.toBe('');
    expect(sorted(placeholdersOf(template))).toEqual(sorted(params));

    // 公开 API 侧同样验证：不传 params 时占位符必须原样保留，集合与契约一致。
    expect(sorted(placeholdersOf(t(code, undefined, locale)))).toEqual(sorted(params));
  });
});

describe('界面文案 catalog', () => {
  it('fixture 键不重复（键集本身即期望值）', () => {
    expect(new Set(UI_MESSAGE_KEYS).size).toBe(UI_MESSAGE_KEYS.length);
    expect(UI_MESSAGE_KEYS.length).toBeGreaterThan(0);
  });

  it.each([...LOCALE_LIST])('ui 键集等于期望键集（%s）', (locale) => {
    expect(sorted(Object.keys(UI_TABLES[locale]))).toEqual(sorted(UI_MESSAGE_KEYS));
  });

  it.each([...LOCALE_LIST])('ui 文案非空且占位符符合契约（%s）', (locale) => {
    for (const key of UI_MESSAGE_KEYS) {
      const template = tableOf(UI_TABLES, locale, key);
      const expectedPlaceholders = UI_MESSAGE_PLACEHOLDERS[key] ?? [];

      expect(template.trim()).not.toBe('');
      expect(sorted(placeholdersOf(template))).toEqual(sorted(expectedPlaceholders));
    }
  });
});

describe('locale 之间与命名空间之间的隔离', () => {
  it('两个 locale 的 diagnostics 键集完全相等', () => {
    expect(sorted(Object.keys(DIAGNOSTIC_TABLES.en))).toEqual(
      sorted(Object.keys(DIAGNOSTIC_TABLES['zh-CN'])),
    );
  });

  it('两个 locale 的 ui 键集完全相等', () => {
    expect(sorted(Object.keys(UI_TABLES.en))).toEqual(sorted(Object.keys(UI_TABLES['zh-CN'])));
  });

  it.each([...LOCALE_LIST])('diagnostics 与 ui 键不相交（%s）', (locale) => {
    const diagnosticsKeys = new Set(Object.keys(DIAGNOSTIC_TABLES[locale]));
    const overlap = Object.keys(UI_TABLES[locale]).filter((key) => diagnosticsKeys.has(key));

    expect(overlap).toEqual([]);
  });
});

describe('LOCALES / hasMessage / missingKeys', () => {
  it('SOURCE_LOCALE 是 LOCALES 首项', () => {
    expect(SOURCE_LOCALE).toBe('zh-CN');
    expect(LOCALES[0]).toBe(SOURCE_LOCALE);
  });

  it('missingKeys(SOURCE_LOCALE) 与 missingKeys(en) 都是空数组', () => {
    expect(missingKeys(SOURCE_LOCALE)).toEqual([]);
    expect(missingKeys('en')).toEqual([]);
  });

  it.each([...LOCALE_LIST])('hasMessage 对全部契约 code 都为 true（%s）', (locale) => {
    const missing = EXPECTED_DIAGNOSTIC_CODES.filter((code) => !hasMessage(code, locale));

    expect(missing).toEqual([]);
  });

  it('hasMessage 对不存在的键返回 false（只看该 locale，不做回退）', () => {
    expect(hasMessage('address.not_a_real_code', 'zh-CN')).toBe(false);
    expect(hasMessage('address.not_a_real_code', 'en')).toBe(false);
  });
});
