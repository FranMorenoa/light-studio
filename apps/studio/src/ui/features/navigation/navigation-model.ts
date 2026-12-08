/**
 * 导航编辑器的纯函数层（Wave 12 S2，ADR-0057 / D-196）：读入排序、增删、跨多位
 * 移动、label 更新、补丁序号归一与脏标记——全部无副作用，状态机留在页面容器。
 *
 * 真相源只有 `Project.navigation`（构建与检查都从它派生）；页面 frontmatter 的
 * `inNavigation` 是服务端保存时回写的镜像（ADR-0057 §2.2-4），编辑器不碰页面文件。
 * `label` 的空串值在补丁里省略该语言键（构建时缺语言回退 sourceLocale，D-021）；
 * 若源语言留空且传入了 `fallbackTitles` / `sourceLocale`，保存时自动回退到页面原标题。
 */
import type { Localized } from '../../data/types.js';

/** `ProjectView.navigation` 的一条（读入形状，order 是盘面上的槽位值）。 */
export interface NavigationSourceEntry {
  readonly pageId: string;
  readonly label: Localized<string>;
  readonly order: number;
}

/** 编辑草稿：补丁按数组下标重新编号槽位，草稿里不带 order。 */
export interface NavigationEntryDraft {
  readonly pageId: string;
  readonly label: Record<string, string>;
}

export interface BuildNavigationPatchOptions {
  readonly sourceLocale?: string;
  readonly fallbackTitles?: Readonly<Record<string, string>>;
}

/** 读入：按 order 升序、同 order 按出现顺序（Array.prototype.sort 稳定）排成草稿。 */
export function readNavigationDraft(
  navigation: readonly NavigationSourceEntry[],
): readonly NavigationEntryDraft[] {
  return [...navigation]
    .map((entry, index) => ({ entry, index }))
    .sort((left, right) => left.entry.order - right.entry.order || left.index - right.index)
    .map(({ entry }) => ({ pageId: entry.pageId, label: stringMap(entry.label) }));
}

/**
 * 跨多位移动（拖拽 / 键盘路径共用）：把 from 下标的条目插到 to 下标（先摘再插，
 * 不是相邻交换）。越界（from 不存在或 to 超出 [0, length)）原样返回。
 */
export function moveEntryTo(
  entries: readonly NavigationEntryDraft[],
  from: number,
  to: number,
): readonly NavigationEntryDraft[] {
  if (from < 0 || from >= entries.length || to < 0 || to >= entries.length || from === to) {
    return entries;
  }
  const next = [...entries];
  const moved = next.splice(from, 1)[0];
  if (moved === undefined) {
    return entries;
  }
  next.splice(to, 0, moved);
  return next;
}

/**
 * 追加条目（末尾）：label 只种源语言 = 页面标题，其余语言留空（不代写文案，
 * M09-R02）；已在导航里的页面由调用方置灰，这里不重复拦。
 */
export function addEntry(
  entries: readonly NavigationEntryDraft[],
  pageId: string,
  sourceLocale: string,
  pageTitle: string,
): readonly NavigationEntryDraft[] {
  return [...entries, { pageId, label: { [sourceLocale]: pageTitle } }];
}

/** 删除第 index 条；越界原样返回。 */
export function removeEntryAt(
  entries: readonly NavigationEntryDraft[],
  index: number,
): readonly NavigationEntryDraft[] {
  if (index < 0 || index >= entries.length) {
    return entries;
  }
  return entries.filter((_, position) => position !== index);
}

/** 写一条语言的显示文字（空串合法——保存时省略该语言键，构建回退源语言）。 */
export function updateEntryLabel(
  entries: readonly NavigationEntryDraft[],
  index: number,
  locale: string,
  text: string,
): readonly NavigationEntryDraft[] {
  const entry = entries[index];
  if (entry === undefined || entry.label[locale] === text) {
    return entries;
  }
  return entries.map((current, position) =>
    position === index ? { ...current, label: { ...current.label, [locale]: text } } : current,
  );
}

/**
 * 保存补丁：槽位 order 按数组下标归一（0..n-1），label 省略空串语言键。
 * 若源语言留空且提供了页面原标题回退映射，保存时自动填充为页面原标题。
 */
export function buildNavigationPatch(
  entries: readonly NavigationEntryDraft[],
  options?: BuildNavigationPatchOptions,
): readonly { pageId: string; label: Record<string, string>; order: number }[] {
  const sourceLocale = options?.sourceLocale;
  const fallbackTitles = options?.fallbackTitles;
  return entries.map((entry, index) => {
    const label = omitEmptyValues(entry.label);
    if (
      sourceLocale !== undefined &&
      fallbackTitles !== undefined &&
      (label[sourceLocale] ?? '').trim() === ''
    ) {
      const fallback = fallbackTitles[entry.pageId]?.trim();
      if (fallback !== undefined && fallback !== '') {
        label[sourceLocale] = fallback;
      }
    }
    return {
      pageId: entry.pageId,
      label,
      order: index,
    };
  });
}

/**
 * 源语言的显示文字是否为空或缺失（保留导出以维持向后兼容；
 * UI 已改为非阻塞占位提示，保存时自动回退为页面原标题）。
 */
export function hasMissingSourceLabel(
  entries: readonly NavigationEntryDraft[],
  sourceLocale: string,
): boolean {
  return entries.some((entry) => (entry.label[sourceLocale] ?? '').trim() === '');
}

/** 脏标记：条目数、顺序（pageId 序列）、任一语言的 label 有变化。 */
export function isNavigationDirty(
  draft: readonly NavigationEntryDraft[],
  initial: readonly NavigationEntryDraft[],
): boolean {
  if (draft.length !== initial.length) {
    return true;
  }
  return draft.some(
    (entry, index) =>
      entry.pageId !== initial[index]?.pageId || !sameLabels(entry.label, initial[index]?.label),
  );
}

function sameLabels(
  left: Readonly<Record<string, string>>,
  right: Readonly<Record<string, string>> | undefined,
): boolean {
  if (right === undefined) {
    return false;
  }
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) {
    return false;
  }
  return leftKeys.every((key) => left[key] === right[key]);
}

function stringMap(value: Localized<string>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') {
      result[key] = entry;
    }
  }
  return result;
}

function omitEmptyValues(label: Readonly<Record<string, string>>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(label)) {
    if (value !== '') {
      result[key] = value;
    }
  }
  return result;
}
