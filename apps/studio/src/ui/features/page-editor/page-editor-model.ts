/**
 * 页面编辑的纯函数层（Wave 4 S5）：frontmatter ↔ 编辑草稿 ↔ 保存补丁。
 *
 * 契约口径（studio-http.md §3 注 + data-model.md §6.2，均不改）：
 * - `POST /api/save` 的 `kind: 'page'` 补丁按**顶层字段替换**，`body` 键只对
 *   `kind: 'work'` 开放——页面的 Markdown 正文本轮不进编辑面（带 `body` 的
 *   page 补丁会被服务端丢弃），编辑「简介」编辑的是 frontmatter 的
 *   `intro`（Localized<string>）；
 * - 只发 title / intro / inNavigation / withdrawn 四个键，modules / parentId /
 *   order 等其它字段不进补丁，服务端合并时原样保留。
 */
import type { Localized } from '../../data/types.js';

/** 编辑器草稿的四个字段（intro 是**源语言**下的那一条；其它语言键保存时保留）。 */
export interface PageDraft {
  readonly title: string;
  readonly intro: string;
  readonly inNavigation: boolean;
  readonly withdrawn: boolean;
}

/** 上次落盘的一组草稿（脏标记 = 当前草稿 ≠ 落盘值）。 */
export type PageSaved = PageDraft;

/** 从 frontmatter 读出草稿：宽容缺省——title/intro 缺失给空串，布尔缺失给 false。 */
export function readPageDraft(
  frontmatter: Readonly<Record<string, unknown>>,
  sourceLocale: string,
): PageDraft {
  const title = frontmatter['title'];
  const intro = frontmatter['intro'];
  return {
    title: typeof title === 'string' ? title : '',
    intro: introText(intro, sourceLocale),
    inNavigation: frontmatter['inNavigation'] === true,
    withdrawn: frontmatter['withdrawn'] === true,
  };
}

/** Localized 映射里取源语言那条；缺该键回退第一条字符串值，都没有给空串。 */
function introText(intro: unknown, sourceLocale: string): string {
  if (typeof intro !== 'object' || intro === null) {
    return '';
  }
  const entries = Object.entries(intro as Record<string, unknown>).filter(
    (entry): entry is [string, string] => typeof entry[1] === 'string',
  );
  const preferred = entries.find(([locale]) => locale === sourceLocale);
  if (preferred !== undefined) {
    return preferred[1];
  }
  return entries[0]?.[1] ?? '';
}

/**
 * 保存补丁：四个可编辑顶层字段；intro 用「读盘时的完整映射 + 源语言新值」替换，
 * 其它语言键不丢。脏字段全量替换与作品编辑同款（值相同的服务端合并无副作用）。
 */
export function buildPagePatch(
  draft: PageDraft,
  introAll: Readonly<Record<string, unknown>>,
  sourceLocale: string,
): Readonly<Record<string, unknown>> {
  const nextIntro: Localized<string> = {
    ...localizedStrings(introAll),
    [sourceLocale]: draft.intro,
  };
  return {
    title: draft.title,
    intro: nextIntro,
    inNavigation: draft.inNavigation,
    withdrawn: draft.withdrawn,
  };
}

function localizedStrings(introAll: Readonly<Record<string, unknown>>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(introAll)) {
    if (typeof value === 'string') {
      result[key] = value;
    }
  }
  return result;
}

/** 脏标记：四个字段任一与落盘值不同即为脏。 */
export function isPageDirty(draft: PageDraft, saved: PageSaved): boolean {
  return (
    draft.title !== saved.title ||
    draft.intro !== saved.intro ||
    draft.inNavigation !== saved.inNavigation ||
    draft.withdrawn !== saved.withdrawn
  );
}
