/**
 * 组照编辑的草稿运算（纯函数；react-refresh 要求组件文件只导出组件，所以单独
 * 成文件）。schema 与「封面必须在成员里」的权威在服务端 / 检查器（data-model.md
 * I-06），这里只保证**界面自己不发非法补丁**：成员至少剩一张才允许移出（schema
 * `members.min(1)`），移出的成员是封面时封面回落「跟随首张」（`coverAssetId:
 * null`，M04-R02），成员顺序用「上移 / 下移」交换相邻两项。
 *
 * 保存补丁只带真正改过的键（`buildPatch`），POST /api/save 的 work 补丁按顶层
 * 字段替换（studio-http.md §3），没改的键不进补丁就不会被无谓覆盖。
 */
import type { WorkContentPayload } from '../../data/types.js';

/** 组照编辑的一份草稿（当前值）；`saved` 是上次落盘值，脏标记 = 两者不等。 */
export interface SeriesDraft {
  readonly title: string;
  /** 成员 assetId，有序（展示顺序即此顺序）。 */
  readonly members: readonly string[];
  /** null = 跟随首张（data-model.md §5 的 M04-R02）。 */
  readonly coverAssetId: string | null;
}

export type MemberMove = 'up' | 'down';

/** 从 `GET /api/content/work/:id` 的 frontmatter 读草稿；不是组照（kind ≠ series）回 null。 */
export function draftFromFrontmatter(
  frontmatter: Readonly<Record<string, unknown>>,
): SeriesDraft | null {
  if (frontmatter['kind'] !== 'series') {
    return null;
  }
  const rawMembers = frontmatter['members'];
  const members = Array.isArray(rawMembers)
    ? rawMembers.filter((id): id is string => typeof id === 'string')
    : [];
  const rawCover = frontmatter['coverAssetId'];
  return {
    title: typeof frontmatter['title'] === 'string' ? frontmatter['title'] : '',
    members,
    coverAssetId: typeof rawCover === 'string' ? rawCover : null,
  };
}

/** 上移 / 下移：与相邻成员交换；已在边界时原样返回（按钮同时会禁用）。 */
export function moveMember(
  members: readonly string[],
  id: string,
  direction: MemberMove,
): readonly string[] {
  const index = members.indexOf(id);
  const target = direction === 'up' ? index - 1 : index + 1;
  if (index < 0 || target < 0 || target >= members.length) {
    return members;
  }
  const next = [...members];
  next[index] = members[target] as string;
  next[target] = id;
  return next;
}

/** 组照至少要有一名成员（WorkSchema `members.min(1)`）；false 时界面禁用移出按钮。 */
export function canRemoveMember(members: readonly string[]): boolean {
  return members.length > 1;
}

/**
 * 移出成员。被移出的是封面时封面回落 `null`（跟随首张）——界面不发
 * `coverAssetId ∉ members` 的补丁，避免保存后落一条 `work.cover_not_in_members` 诊断。
 */
export function removeMember(draft: SeriesDraft, id: string): SeriesDraft {
  if (!draft.members.includes(id)) {
    return draft;
  }
  return {
    ...draft,
    members: draft.members.filter((member) => member !== id),
    coverAssetId: draft.coverAssetId === id ? null : draft.coverAssetId,
  };
}

/** 设封面：把封面钉在某个成员上（`coverAssetId: <id>`；须是成员，调用方保证）。 */
export function setCover(draft: SeriesDraft, id: string): SeriesDraft {
  if (!draft.members.includes(id)) {
    return draft;
  }
  return { ...draft, coverAssetId: id };
}

/** 封面回到「跟随首张」（成员重排后封面自动跟着动，M04-R02）。 */
export function coverFollowsFirst(draft: SeriesDraft): SeriesDraft {
  return { ...draft, coverAssetId: null };
}

export function isDirty(draft: SeriesDraft, saved: SeriesDraft): boolean {
  return (
    draft.title !== saved.title ||
    draft.coverAssetId !== saved.coverAssetId ||
    membersDiffer(draft.members, saved.members)
  );
}

function membersDiffer(a: readonly string[], b: readonly string[]): boolean {
  return a.length !== b.length || a.some((member, index) => member !== b[index]);
}

/** 保存补丁：只带相对 `saved` 真正改过的键（顶层字段替换语义下，未改的键不覆盖）。 */
export function buildPatch(draft: SeriesDraft, saved: SeriesDraft): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  if (draft.title !== saved.title) {
    patch['title'] = draft.title;
  }
  if (draft.coverAssetId !== saved.coverAssetId) {
    patch['coverAssetId'] = draft.coverAssetId;
  }
  if (membersDiffer(draft.members, saved.members)) {
    patch['members'] = [...draft.members];
  }
  return patch;
}

/** 成员行的展示名：素材列表里有就标题，没有（容错读漏掉等）回落显示 id 原样。 */
export function memberLabel(
  members: readonly { readonly id: string; readonly title: string }[],
  id: string,
): string {
  return members.find((asset) => asset.id === id)?.title ?? id;
}

/** 从 `GET /api/content/work/:id` 载荷读草稿的便捷入口（kind 非 series 回 null）。 */
export function draftFromWorkContent(content: WorkContentPayload): SeriesDraft | null {
  return draftFromFrontmatter(content.frontmatter);
}
