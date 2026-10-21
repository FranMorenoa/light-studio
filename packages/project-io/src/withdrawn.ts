/**
 * 撤下 / 取回的状态层（ADR-0037 §2.3 ⑪⑫、ADR-0038 §2.6、ADR-0016 / D-069、ADR-0041 §2.2）。
 *
 * `content hide` / `content restore` 的命令外壳留给命令层；本文件只做状态翻转：
 * 撤下 = `withdrawn = true`（站点不出现、文件保留、地址保留；页面的产物保留
 * `kind: 'withdrawn'` 说明页——`build-output.md` §9 既有口径，撤下作品的详情地址
 * 与删除页面的旧地址落点同款形态，ADR-0041 §2.1）；取回 = 置回 `false`。
 *
 * 三个实体同一模式（ADR-0041 / D-179 授权）：
 * - page / work：frontmatter 整体读出 → 翻 `withdrawn` 键 → 原样写回（正文一字不动）；
 * - collection：`collections.json` 数组里按 id 找条目 → 翻键 → canonical JSON 原样写回
 *   （条目的其余字段——`order` 等契约外未知字段一并保留，与 trash.ts 的快照同口径）。
 *
 * `restore` **不做回收区取回**（ADR-0038 §2.6）：删除的可恢复性靠回收区人工搬回，
 * 两者不互相承担。
 *
 * frontmatter / JSON 解析不了的文件**拒绝翻转**：盲写会把坏文件改成「能解析但字段丢失」，
 * 比原来更难修。调用方必须先持有 `.lock`（AGENTS.md 红线 7）。
 */

import { readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { errorMessage, writeTextAtomic } from './atomic.js';
import { canonicalJson } from './canonical.js';
import { readFrontMatter, readFrontMatterBody, writeFrontMatter } from './frontmatter.js';
import { collectionsFilePath, pagesDirPath, worksDirPath } from './paths.js';
import { ID_PATTERN } from './project.js';

/** 翻转结果；失败不带诊断 code（上层映射 `errorKind: 'precondition'`，同 trash.ts）。 */
export type WithdrawnOutcome =
  | { readonly ok: true; readonly withdrawn: boolean }
  | {
      readonly ok: false;
      readonly reason: 'not-found' | 'unreadable';
      readonly path: string;
      readonly detail?: string;
    };

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

/**
 * 把 markdown 实体（页面 / 作品）frontmatter 里的 `withdrawn` 置成给定值
 * （撤下 `true` / 取回 `false`）。幂等：值已相等时仍会重写一次同一内容——
 * `writeFrontMatter` 的序列化是确定的，重写不产生 Git 噪声；调用方若想省这一次
 * 写盘可先读后判，本函数不替它判断。失败载荷的 `path` 相对**项目根**（与 trash.ts
 * 的失败载荷同一口径）。
 */
async function flipFrontMatterWithdrawn(
  root: string,
  entityDir: string,
  id: string,
  withdrawn: boolean,
): Promise<WithdrawnOutcome> {
  if (!ID_PATTERN.test(id)) {
    return { ok: false, reason: 'not-found', path: '' };
  }
  const file = join(entityDir, `${id}.md`);
  const fileRelative = toPosix(relative(root, file));

  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: false, reason: 'not-found', path: fileRelative };
    }
    return {
      ok: false,
      reason: 'unreadable',
      path: fileRelative,
      detail: errorMessage(error),
    };
  }

  const front = readFrontMatter(text);
  if (typeof front !== 'object' || front === null || Array.isArray(front)) {
    return { ok: false, reason: 'unreadable', path: fileRelative };
  }

  const updated: Record<string, unknown> = { ...front, withdrawn };
  try {
    await writeTextAtomic(file, writeFrontMatter(updated, readFrontMatterBody(text)));
  } catch (error) {
    return {
      ok: false,
      reason: 'unreadable',
      path: fileRelative,
      detail: errorMessage(error),
    };
  }
  return { ok: true, withdrawn };
}

/** 页面撤下 / 取回：翻 `content/pages/<id>.md` 的 `withdrawn`。 */
export function setPageWithdrawn(
  root: string,
  id: string,
  withdrawn: boolean,
): Promise<WithdrawnOutcome> {
  return flipFrontMatterWithdrawn(root, pagesDirPath(root), id, withdrawn);
}

/** 作品撤下 / 取回：翻 `content/works/<id>.md` 的 `withdrawn`（ADR-0041 §2.2）。 */
export function setWorkWithdrawn(
  root: string,
  id: string,
  withdrawn: boolean,
): Promise<WithdrawnOutcome> {
  return flipFrontMatterWithdrawn(root, worksDirPath(root), id, withdrawn);
}

/**
 * 合集撤下 / 取回（ADR-0041 §2.2）：`content/collections.json` 里按 id 找条目翻
 * `withdrawn`，以 canonical JSON 重写整份文件（与 trash.ts / 写路径同一序列化口径，
 * 数组顺序与其余字段原样保留）。失败模型：文件缺失或 id 不在表里 → `not-found`；
 * JSON 损坏或写盘失败 → `unreadable`（不清空、不猜，与删除路径同纪律）。
 */
export async function setCollectionWithdrawn(
  root: string,
  id: string,
  withdrawn: boolean,
): Promise<WithdrawnOutcome> {
  if (!ID_PATTERN.test(id)) {
    return { ok: false, reason: 'not-found', path: '' };
  }
  const file = collectionsFilePath(root);
  const fileRelative = toPosix(relative(root, file));

  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return { ok: false, reason: 'not-found', path: fileRelative };
    }
    return {
      ok: false,
      reason: 'unreadable',
      path: fileRelative,
      detail: errorMessage(error),
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^\uFEFF/u, ''));
  } catch {
    return { ok: false, reason: 'unreadable', path: fileRelative };
  }
  if (!Array.isArray(parsed)) {
    return { ok: false, reason: 'unreadable', path: fileRelative };
  }
  const entries: unknown[] = parsed;

  const index = entries.findIndex(
    (entry) =>
      typeof entry === 'object' &&
      entry !== null &&
      !Array.isArray(entry) &&
      (entry as Record<string, unknown>)['id'] === id,
  );
  if (index < 0) {
    return { ok: false, reason: 'not-found', path: fileRelative };
  }

  const updated = [...entries];
  updated[index] = { ...(entries[index] as Record<string, unknown>), withdrawn };
  try {
    await writeTextAtomic(file, canonicalJson(updated));
  } catch (error) {
    return {
      ok: false,
      reason: 'unreadable',
      path: fileRelative,
      detail: errorMessage(error),
    };
  }
  return { ok: true, withdrawn };
}
