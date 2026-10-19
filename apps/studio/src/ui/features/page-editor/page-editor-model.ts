/**
 * 页面编辑的纯函数层（Wave 4 S5；ADR-0026 §3-4 拍板后正文开放）：
 * frontmatter + 正文 ↔ 编辑草稿 ↔ 保存补丁。
 *
 * 契约口径（studio-http.md §3 注 + data-model.md §6.2）：
 * - `POST /api/save` 的 `kind: 'page'` 补丁按**顶层字段替换**，`body` 键与
 *   `kind: 'work'` 同款特权（ADR-0026 拍板，2026-10-19）——正文随补丁整体替换；
 * - 发 title / intro / inNavigation / withdrawn 四个 frontmatter 键 + `body`
 *   正文键，modules / parentId / order 等其它字段不进补丁，服务端合并时原样保留；
 * - 「简介」编辑的是 frontmatter 的 `intro`（Localized<string>）源语言那条，
 *   其它语言键保留。
 */
import type { Localized } from '../../data/types.js';

/** 编辑器草稿的四个 frontmatter 字段 + 正文（intro/body 都是**源语言**下编辑的那份）。 */
export interface PageDraft {
  readonly title: string;
  readonly intro: string;
  readonly inNavigation: boolean;
  readonly withdrawn: boolean;
  readonly body: string;
}

/** 上次落盘的一组草稿（脏标记 = 当前草稿 ≠ 落盘值）。 */
export type PageSaved = PageDraft;

/** 从 frontmatter 与正文读出草稿：宽容缺省——title/intro/body 缺失给空串，布尔缺失给 false。 */
export function readPageDraft(
  frontmatter: Readonly<Record<string, unknown>>,
  sourceLocale: string,
  body: string,
): PageDraft {
  const title = frontmatter['title'];
  const intro = frontmatter['intro'];
  return {
    title: typeof title === 'string' ? title : '',
    intro: introText(intro, sourceLocale),
    inNavigation: frontmatter['inNavigation'] === true,
    withdrawn: frontmatter['withdrawn'] === true,
    body,
  };
}

/** Localized 映射里取源语言那条；缺该键回退第一条字符串值，都没有给空串。 */
export function localizedIntroText(intro: unknown, sourceLocale: string): string {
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

/** 页面列表与编辑器共用的简介取值入口（取源语言那条，缺键回退第一条）。 */
const introText = localizedIntroText;

/**
 * 保存补丁：四个可编辑 frontmatter 字段 + `body` 正文；intro 用「读盘时的完整
 * 映射 + 源语言新值」替换，其它语言键不丢。全量替换与作品编辑同款（值相同的
 * 服务端合并无副作用）。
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
    body: draft.body,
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

/** 脏标记：五个字段（四键 + 正文）任一与落盘值不同即为脏。 */
export function isPageDirty(draft: PageDraft, saved: PageSaved): boolean {
  return (
    draft.title !== saved.title ||
    draft.intro !== saved.intro ||
    draft.inNavigation !== saved.inNavigation ||
    draft.withdrawn !== saved.withdrawn ||
    draft.body !== saved.body
  );
}
