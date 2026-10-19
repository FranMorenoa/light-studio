/**
 * 页面编辑的纯函数层（Wave 4 S5；ADR-0026 §3-4 拍板后正文开放）：
 * frontmatter + 正文 ↔ 编辑草稿 ↔ 保存补丁。
 *
 * 契约口径（studio-http.md §3 注 + data-model.md §6.2）：
 * - `POST /api/save` 的 `kind: 'page'` 补丁按**顶层字段替换**，`body` 键与
 *   `kind: 'work'` 同款特权（ADR-0026 拍板，2026-10-19）——正文随补丁整体替换；
 * - 发 title / intro / inNavigation / withdrawn 四个 frontmatter 键 + `body`
 *   正文键 + `modules` 数组（Wave 5 S5 起页面编辑页可编排模块：上移/下移/删除，
 *   **只改数组顺序与成员，不改任何模块内部字段**）；parentId / order 不进补丁；
 * - 「简介」编辑的是 frontmatter 的 `intro`（Localized<string>）源语言那条，
 *   其它语言键保留。
 */
import type { Localized } from '../../data/types.js';

/**
 * 一个模块的编辑视图（Wave 5 S5）：`raw` 是 frontmatter 里的**原对象**（编排时
 * 原样搬移/移除，一个字段都不改），`display` 是列表要显示的关键字段摘要。
 */
export interface PageModuleDraft {
  readonly raw: Readonly<Record<string, unknown>>;
  readonly display: {
    readonly type: 'catalog' | 'section' | 'gallery';
    /** section / gallery 的标题；catalog 没有标题字段，给 null。 */
    readonly title: string | null;
    /** 条目数：catalog 的 entries、fixed 取材的 workIds；follow 取材数不出来，给 null。 */
    readonly entryCount: number | null;
    /** 取材方式（source.kind）：follow / fixed；catalog 没有取材，给 null。 */
    readonly sourceKind: 'follow' | 'fixed' | null;
  };
}

/** 编辑器草稿的五个 frontmatter 字段 + 正文 + 模块数组（intro/body 是源语言那份）。 */
export interface PageDraft {
  readonly title: string;
  readonly intro: string;
  readonly inNavigation: boolean;
  readonly withdrawn: boolean;
  readonly body: string;
  readonly modules: readonly PageModuleDraft[];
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
    modules: readModules(frontmatter),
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
    // 顶层字段替换：数组整体发回。编排只动顺序与成员（raw 原样），服务端
    // PageSchema（ModuleSchema）会校验形状——形状坏了是 schema 失败，不是静默落盘。
    modules: draft.modules.map((module) => module.raw),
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

/**
 * 脏标记：五字段（四键 + 正文）任一不同，或模块数组的顺序/成员变了。
 *
 * 模块按**位置 + raw 引用**比对：编排操作只搬引用不改内容，与落盘数组逐位比
 * 引用即可；引用不同但内容相同的情形（重挂载重读）两边都来自同一次读盘，不会出现。
 */
export function isPageDirty(draft: PageDraft, saved: PageSaved): boolean {
  if (
    draft.title !== saved.title ||
    draft.intro !== saved.intro ||
    draft.inNavigation !== saved.inNavigation ||
    draft.withdrawn !== saved.withdrawn ||
    draft.body !== saved.body
  ) {
    return true;
  }
  if (draft.modules.length !== saved.modules.length) {
    return true;
  }
  return draft.modules.some((module, index) => module.raw !== saved.modules[index]?.raw);
}

/* ------------------------------------------------------------------ */
/* 模块编排（Wave 5 S5）：读 / 上移 / 下移 / 删除——全部纯函数           */
/* ------------------------------------------------------------------ */

/** 从 frontmatter 读模块数组：非数组或成员不是对象一律丢弃（编辑器不背坏数据）。 */
export function readModules(
  frontmatter: Readonly<Record<string, unknown>>,
): readonly PageModuleDraft[] {
  const modules = frontmatter['modules'];
  if (!Array.isArray(modules)) {
    return [];
  }
  const out: PageModuleDraft[] = [];
  for (const raw of modules) {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      continue;
    }
    const record = raw as Record<string, unknown>;
    out.push({ raw: record, display: moduleDisplay(record) });
  }
  return out;
}

/** 摘要一个模块的关键字段（display 规则见 PageModuleDraft 注释）。 */
function moduleDisplay(raw: Readonly<Record<string, unknown>>): PageModuleDraft['display'] {
  const type = raw['type'];
  if (type === 'catalog') {
    const entries = raw['entries'];
    return {
      type: 'catalog',
      title: null,
      entryCount: Array.isArray(entries) ? entries.length : null,
      sourceKind: null,
    };
  }
  if (type === 'section' || type === 'gallery') {
    const title = raw['title'];
    const source = raw['source'];
    const sourceKind =
      typeof source === 'object' && source !== null && (source as Record<string, unknown>)['mode']
        ? (source as Record<string, unknown>)['mode'] === 'fixed'
          ? 'fixed'
          : 'follow'
        : null;
    let entryCount: number | null = null;
    if (sourceKind === 'fixed') {
      const workIds =
        typeof source === 'object' && source !== null
          ? (source as Record<string, unknown>)['workIds']
          : undefined;
      entryCount = Array.isArray(workIds) ? workIds.length : null;
    }
    return {
      type,
      title: typeof title === 'string' ? title : null,
      entryCount,
      sourceKind,
    };
  }
  // 不认识的类型不在三类闭集里：按原样保留（raw 不动），摘要给未知占位。
  return { type: 'catalog', title: null, entryCount: null, sourceKind: null };
}

/** 上移（delta = -1）/ 下移（delta = +1）；越界原样返回（按钮在视图层已禁用，双保险）。 */
export function moveModule(
  modules: readonly PageModuleDraft[],
  index: number,
  delta: -1 | 1,
): readonly PageModuleDraft[] {
  const target = index + delta;
  if (index < 0 || index >= modules.length || target < 0 || target >= modules.length) {
    return modules;
  }
  const next = [...modules];
  const swapped = next[target];
  next[target] = next[index] as PageModuleDraft;
  next[index] = swapped as PageModuleDraft;
  return next;
}

/** 删除第 index 个模块；越界原样返回。 */
export function removeModule(
  modules: readonly PageModuleDraft[],
  index: number,
): readonly PageModuleDraft[] {
  if (index < 0 || index >= modules.length) {
    return modules;
  }
  return modules.filter((_, position) => position !== index);
}
