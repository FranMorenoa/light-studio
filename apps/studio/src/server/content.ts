/**
 * GET /api/content/work/:id（studio-http.md §3）：读一件作品的 frontmatter 与正文。
 *
 * 只读路由，不取 `.lock`（锁拦的是写，project-layout.md §7；读盘让外部编辑器
 * 的改动当场可见）。也不按 WorkSchema 校验——编辑页要能打开「有病」的文件去修它，
 * 只有 frontmatter 连映射都解析不出来（连标题都给不出）时才按 schema 拒。
 */

import { readFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { ID_PATTERN, readFrontMatter, readFrontMatterBody, worksDirPath } from '@psb/project-io';
import type { Failure } from '@psb/skill-cli';

import type { StudioFailure } from './types.js';

export interface WorkContent {
  readonly id: string;
  readonly frontMatter: Record<string, unknown>;
  readonly body: string;
  /** 相对项目根、POSIX 分隔（`content/works/<id>.md`），与信封 precondition 的 path 同口径。 */
  readonly path: string;
}

export type ContentResult = { readonly ok: true; readonly value: WorkContent } | StudioFailure;

/** 失败半边的统一出口：CLI 的 `Failure` 加上信封的 `ok: false`（state.ts 同款；`Omit` 会把联合压扁）。 */
function failureOf(failure: Failure): StudioFailure {
  return { ...failure, ok: false };
}

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function readWorkContent(root: string, rawId: string): Promise<ContentResult> {
  // id 直接拼进文件路径：不是 ULID 一律拒收（路径遍历在这里就死掉，save 同款）。
  if (!ID_PATTERN.test(rawId)) {
    return failureOf({
      errorKind: 'usage',
      usage: { arg: 'id', expected: 'ULID', received: rawId },
    });
  }
  const file = join(worksDirPath(root), `${rawId}.md`);
  const relativePath = toPosix(relative(root, file));

  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: relativePath },
      });
    }
    return failureOf({
      errorKind: 'env',
      params: { reason: 'io-error', stderrTail: describe(error) },
    });
  }

  const front = readFrontMatter(text);
  if (typeof front !== 'object' || front === null || Array.isArray(front)) {
    return failureOf({
      errorKind: 'schema',
      issues: [
        {
          path: 'frontmatter',
          expected: 'docs/specs/data-model.md §5 的 Work frontmatter 映射',
          received: 'frontmatter 缺失或不是映射',
          sourceFile: relativePath,
        },
      ],
    });
  }
  const frontMatter = front as Record<string, unknown>;
  return {
    ok: true,
    value: { id: rawId, frontMatter, body: readFrontMatterBody(text), path: relativePath },
  };
}
