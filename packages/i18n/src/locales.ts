/**
 * 语言列表、原生显示名与 BCP-47 协商。
 *
 * `Locale` 的形状最终归 core-schema（docs/architecture/packages.md §5.13：
 * `export type { Locale } from '@psb/core-schema'`）；本包因「零运行时依赖」先自持该类型。
 */

/** 缺键回退目标，且必须是 `LOCALES` 的首项（packages.md §5.13）。 */
export const SOURCE_LOCALE = 'zh-CN';

/** 首批支持的界面与诊断语言；首项固定为 `SOURCE_LOCALE`。 */
export const LOCALES = [SOURCE_LOCALE, 'zh-TW', 'en', 'ja'] as const;

export type Locale = (typeof LOCALES)[number];

/** 各语言的原生自称（Autonym），用于语言切换器与无障碍标签。 */
export const LOCALE_NATIVE_NAMES: Readonly<Record<Locale, string>> = {
  'zh-CN': '简体中文',
  'zh-TW': '繁體中文',
  en: 'English',
  ja: '日本語',
};

/** 判定是否为当前内建目录直接支持的精确语言标识。 */
export function isSupportedLocale(value: string): value is Locale {
  return (LOCALES as readonly string[]).includes(value);
}

function negotiateSingleLocale(raw: string): Locale | null {
  const normalized = raw.trim().replace(/_/g, '-').toLowerCase();
  if (normalized === '') {
    return null;
  }
  if (
    normalized === 'zh-tw' ||
    normalized === 'zh-hk' ||
    normalized === 'zh-mo' ||
    normalized === 'zh-hant' ||
    normalized.startsWith('zh-hant-')
  ) {
    return 'zh-TW';
  }
  if (
    normalized === 'zh' ||
    normalized === 'zh-cn' ||
    normalized === 'zh-sg' ||
    normalized === 'zh-hans' ||
    normalized.startsWith('zh-hans-') ||
    normalized.startsWith('zh-')
  ) {
    return 'zh-CN';
  }
  if (normalized === 'en' || normalized.startsWith('en-')) {
    return 'en';
  }
  if (normalized === 'ja' || normalized.startsWith('ja-')) {
    return 'ja';
  }
  return null;
}

/**
 * 标准 BCP-47 语言协商（大小写不敏感、`zh-Hant`/`zh-HK`/`zh-MO` → `zh-TW`、`zh`/`zh-Hans`/`zh-CN` → `zh-CN`、`en-*` → `en`、`ja-*` → `ja`）。
 * 支持传入单个语言标签或浏览器优先级列表；未命中时返回 `fallback`（默认 `SOURCE_LOCALE`）。
 */
export function resolveLocale(
  input?: string | readonly string[] | null,
  fallback: Locale = SOURCE_LOCALE,
): Locale {
  if (input === undefined || input === null) {
    return fallback;
  }
  const candidates = typeof input === 'string' ? [input] : input;
  for (const candidate of candidates) {
    if (typeof candidate !== 'string') {
      continue;
    }
    const matched = negotiateSingleLocale(candidate);
    if (matched !== null) {
      return matched;
    }
  }
  return fallback;
}
