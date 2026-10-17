/**
 * message catalog：四个 JSON 的合并索引 + 占位符插值。
 *
 * 纯数据 + 纯函数层：不读文件、不打印日志、不做规则判断。同一 locale 的命名空间只做对象
 * 展开合并（不写深合并函数）；命名空间之间键集不相交由 tests/unit/i18n 守住。
 */
import enDiagnostics from './messages/en/diagnostics.json' with { type: 'json' };
import enUi from './messages/en/ui.json' with { type: 'json' };
import zhCnDiagnostics from './messages/zh-CN/diagnostics.json' with { type: 'json' };
import zhCnUi from './messages/zh-CN/ui.json' with { type: 'json' };
import type { Locale } from './locales.js';

/** 见 packages.md §5.13：`string | number | boolean | string[]`（diagnostics.md §4.1）。 */
export type MessageParams = Record<string, string | number | boolean | string[]>;

/** 每个 locale 的列表分隔符，是数据常量：`string[]` 一律按它 join，不让文案各自处理分隔符。 */
const LIST_SEPARATORS: Readonly<Record<Locale, string>> = {
  'zh-CN': '、',
  en: ', ',
};

/** locale →（命名空间合并后的）key → 文案。合并只做展开：同名键会互相覆盖，由测试保证不发生。 */
export const CATALOGS: Readonly<Record<Locale, Readonly<Record<string, string>>>> = {
  'zh-CN': { ...zhCnDiagnostics, ...zhCnUi },
  en: { ...enDiagnostics, ...enUi },
};

const PLACEHOLDER_PATTERN = /\{([A-Za-z0-9_]+)\}/g;

/**
 * 单遍替换模板里的 `{name}`：string / number / boolean 直接 `String()`，`string[]` 用该 locale
 * 的分隔符 join；模板里有而 params 里没有的占位符原样保留。
 *
 * 纯函数：不抛错、不打日志，未知 locale 的取分隔符行为由调用方先归一化。
 */
export function interpolate(
  template: string,
  params: MessageParams | undefined,
  locale: Locale,
): string {
  const separator = LIST_SEPARATORS[locale];
  return template.replace(PLACEHOLDER_PATTERN, (match: string, name: string): string => {
    const value = params?.[name];
    if (value === undefined) {
      return match;
    }
    return Array.isArray(value) ? value.join(separator) : String(value);
  });
}
