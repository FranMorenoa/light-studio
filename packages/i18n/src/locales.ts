/**
 * 语言列表与缺键回退目标。
 *
 * `Locale` 的形状最终归 core-schema（docs/architecture/packages.md §5.13：
 * `export type { Locale } from '@psb/core-schema'`）；本包因「零运行时依赖」先自持该类型，
 * 等 core-schema 落地后改为 re-export。
 */

/** 缺键回退目标，且必须是 `LOCALES` 的首项（packages.md §5.13）。 */
export const SOURCE_LOCALE = 'zh-CN';

/** 支持的语言；首项固定为 `SOURCE_LOCALE`。 */
export const LOCALES = [SOURCE_LOCALE, 'en'] as const;

export type Locale = (typeof LOCALES)[number];
