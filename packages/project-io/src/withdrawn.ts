/**
 * 页面撤下 / 取回的状态层（ADR-0037 §2.3 ⑪⑫、ADR-0038 §2.6、ADR-0016 / D-069）。
 *
 * `content hide` / `content restore` 的命令外壳留给后续批次；本文件只做状态翻转：
 * 撤下 = `Page.withdrawn = true`（站点不出现、文件保留、地址保留，产物保留
 * `kind: 'withdrawn'` 说明页——`build-output.md` §9 既有口径）；取回 = 置回 `false`。
 *
 * 作品 / 合集的 hide 持久标记字段的 schema 落点不在本批授权内（ADR-0037 §8.2），
 * 这里**不提供**——命令层对这两类应按未决口径处理，不得在本包私加字段。
 * `restore` **不做回收区取回**（ADR-0038 §2.6）：删除的可恢复性靠回收区人工搬回，
 * 两者不互相承担。
 *
 * 写法：frontmatter 整体读出 → 翻 `withdrawn` 键 → 原样写回（正文一字不动）。
 * frontmatter 解析不了的文件**拒绝翻转**：盲写会把坏文件改成「能解析但字段丢失」，
 * 比原来更难修。调用方必须先持有 `.lock`（AGENTS.md 红线 7）。
 */

import { readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { errorMessage, writeTextAtomic } from './atomic.js';
import { readFrontMatter, readFrontMatterBody, writeFrontMatter } from './frontmatter.js';
import { pagesDirPath } from './paths.js';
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
 * 把页面的 `withdrawn` 置成给定值（撤下 `true` / 取回 `false`）。幂等：值已相等时
 * 仍会重写一次同一内容——`writeFrontMatter` 的序列化是确定的，重写不产生 Git 噪声；
 * 调用方若想省这一次写盘可先读后判，本函数不替它判断。
 */
export async function setPageWithdrawn(
  root: string,
  id: string,
  withdrawn: boolean,
): Promise<WithdrawnOutcome> {
  if (!ID_PATTERN.test(id)) {
    return { ok: false, reason: 'not-found', path: '' };
  }
  const file = join(pagesDirPath(root), `${id}.md`);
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
