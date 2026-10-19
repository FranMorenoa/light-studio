/**
 * 最近项目（ADR-0028 / D-146）：`userData/recent.json`，壳的私有状态——只帮
 * 「双击直接进上次项目」，不是任何契约的一部分；读写失败一律静默降级。
 */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export interface RecentEntry {
  readonly root: string;
  readonly openedAt: string;
}

/** 上限（D-146：最多 5 条）。 */
export const RECENT_LIMIT = 5;

/**
 * 去重 + 置顶 + 截断（最近打开的排最前）。纯函数，单测覆盖
 * （去重 / 上限 / 顺序，见 D-152）。
 */
export function addRecent(
  entries: readonly RecentEntry[],
  root: string,
  now: () => Date = () => new Date(),
): RecentEntry[] {
  const rest = entries.filter((entry) => entry.root !== root);
  return [{ root, openedAt: now().toISOString() }, ...rest].slice(0, RECENT_LIMIT);
}

/** 解析 recent.json：形状不对（坏 JSON / 字段缺失）一律当空表，不抛。 */
export function parseRecentFile(raw: string): RecentEntry[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw) as unknown;
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const entries: RecentEntry[] = [];
  for (const item of parsed) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const record = item as Record<string, unknown>;
    if (
      typeof record.root === 'string' &&
      record.root.length > 0 &&
      typeof record.openedAt === 'string'
    ) {
      entries.push({ root: record.root, openedAt: record.openedAt });
    }
  }
  return entries;
}

export async function readRecentFile(dir: string): Promise<RecentEntry[]> {
  try {
    return parseRecentFile(await readFile(join(dir, 'recent.json'), 'utf8'));
  } catch {
    return [];
  }
}

/** 写失败抛给调用方（main 里忽略）：磁盘只读等情况不该挡住启动。 */
export async function writeRecentFile(dir: string, entries: readonly RecentEntry[]): Promise<void> {
  await writeFile(join(dir, 'recent.json'), `${JSON.stringify(entries, null, 2)}\n`, 'utf8');
}
