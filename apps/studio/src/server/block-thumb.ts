/**
 * 板块双底色缩略图只读服务（`GET /api/blocks/thumb/:familyId/:blockId/:version`；ADR-0099 / D-300）。
 *
 * - 纯只读、零写盘、不取项目 `.lock`；`origin=official` 时无需打开用户项目即可服务。
 * - 严格按 `BlockSlugSchema` / `ExactVersionSchema` 与 `realpath` 边界守卫防止任何路径逃逸。
 * - 优先读取清单 `preview.thumbnailDark` / `preview.thumbnailLight`，缺省依次回退 `preview.thumbnail`
 *   与同目录 `thumb-dark.webp` / `thumb-light.webp`。
 */
import { readFile, realpath, stat } from 'node:fs/promises';
import { extname, join } from 'node:path';

import { BlockSlugSchema, ExactVersionSchema } from '@psb/core-schema';
import { sha256Hex } from '@psb/media';
import { createProjectBlocksReader } from '@psb/project-io';
import {
  collectOfficialBlockIds,
  createNodeResourceSource,
  isWithinRoot,
  loadBlock,
  loadProjectBlock,
  loadStyleFamily,
  validateRelativePath,
} from '@psb/skill-cli';

import type { BinaryResponse } from './http.js';
import type { StudioFailure } from './types.js';

export type BlockThumbOrigin = 'official' | 'project';
export type BlockThumbTone = 'dark' | 'light';

export interface ReadBlockThumbOptions {
  readonly familyId: string;
  readonly blockId: string;
  readonly version: string;
  readonly tone?: string | null | undefined;
  readonly origin?: string | null | undefined;
  readonly productionStyleFamilyRoots: readonly string[];
  readonly projectRoot: string | null;
}

export type BlockThumbResult =
  | { readonly ok: true; readonly value: BinaryResponse }
  | { readonly ok: false; readonly status: 400 | 404; readonly failure: StudioFailure };

const CACHE_CONTROL = 'private, max-age=86400';

function notFoundThumb(path: string): BlockThumbResult {
  return {
    ok: false,
    status: 404,
    failure: {
      ok: false,
      errorKind: 'precondition',
      precondition: { reason: 'not-found', path },
    },
  };
}

function badQuery(arg: string, expected: string, received: string): BlockThumbResult {
  return {
    ok: false,
    status: 400,
    failure: {
      ok: false,
      errorKind: 'usage',
      usage: { arg, expected, received },
    },
  };
}

function parseTone(raw: string | null | undefined): BlockThumbTone | null {
  if (raw === undefined || raw === null || raw === '') return 'dark';
  if (raw === 'dark' || raw === 'light') return raw;
  return null;
}

function parseOrigin(raw: string | null | undefined): BlockThumbOrigin | null {
  if (raw === undefined || raw === null || raw === '') return 'official';
  if (raw === 'official' || raw === 'project') return raw;
  return null;
}

function candidateThumbPaths(
  preview:
    | {
        readonly thumbnail?: string | undefined;
        readonly thumbnailDark?: string | undefined;
        readonly thumbnailLight?: string | undefined;
      }
    | undefined,
  tone: BlockThumbTone,
): readonly string[] {
  const ordered: string[] = [];
  const push = (value: string | undefined): void => {
    if (value !== undefined && value.trim() !== '' && !ordered.includes(value)) {
      ordered.push(value);
    }
  };
  if (tone === 'light') {
    push(preview?.thumbnailLight);
    push(preview?.thumbnail);
    push('thumb-light.webp');
  } else {
    push(preview?.thumbnailDark);
    push(preview?.thumbnail);
    push('thumb-dark.webp');
  }
  return ordered;
}

async function readSafeWebp(
  boundaryRoot: string,
  versionDir: string,
  candidates: readonly string[],
): Promise<Buffer | null> {
  let resolvedBoundary: string;
  let resolvedVersionDir: string;
  try {
    resolvedBoundary = await realpath(boundaryRoot);
    resolvedVersionDir = await realpath(versionDir);
  } catch {
    return null;
  }
  if (!isWithinRoot(resolvedBoundary, resolvedVersionDir)) {
    return null;
  }

  for (const relativeFile of candidates) {
    if (validateRelativePath(relativeFile) !== null) {
      continue;
    }
    if (extname(relativeFile).toLowerCase() !== '.webp') {
      continue;
    }
    const targetPath = join(resolvedVersionDir, relativeFile);
    let resolvedFile: string;
    try {
      resolvedFile = await realpath(targetPath);
    } catch {
      continue;
    }
    if (
      !isWithinRoot(resolvedVersionDir, resolvedFile) ||
      !isWithinRoot(resolvedBoundary, resolvedFile)
    ) {
      continue;
    }
    try {
      const info = await stat(resolvedFile);
      if (!info.isFile()) {
        continue;
      }
      return Buffer.from(await readFile(resolvedFile));
    } catch {
      continue;
    }
  }
  return null;
}

export async function readBlockThumb(options: ReadBlockThumbOptions): Promise<BlockThumbResult> {
  const tone = parseTone(options.tone);
  if (tone === null) {
    return badQuery('tone', 'dark | light', String(options.tone));
  }
  const origin = parseOrigin(options.origin);
  if (origin === null) {
    return badQuery('origin', 'official | project', String(options.origin));
  }

  if (
    !BlockSlugSchema.safeParse(options.familyId).success ||
    !BlockSlugSchema.safeParse(options.blockId).success ||
    !ExactVersionSchema.safeParse(options.version).success
  ) {
    return notFoundThumb(`${options.familyId}/${options.blockId}/${options.version}`);
  }

  if (origin === 'project') {
    if (options.projectRoot === null) {
      return notFoundThumb(`blocks/${options.blockId}/${options.version}`);
    }
    const officialBlockIds = await collectOfficialBlockIds(options.productionStyleFamilyRoots);
    const reader = createProjectBlocksReader(options.projectRoot);
    const loaded = await loadProjectBlock(
      reader,
      { blockId: options.blockId, version: options.version },
      { officialBlockIds },
    );
    const preview = loaded.ok ? loaded.value.bundle.manifest.preview : undefined;
    const blocksBoundary = join(options.projectRoot, 'blocks');
    const versionDir = join(blocksBoundary, options.blockId, options.version);
    const bytes = await readSafeWebp(
      blocksBoundary,
      versionDir,
      candidateThumbPaths(preview, tone),
    );
    if (bytes === null) {
      return notFoundThumb(`blocks/${options.blockId}/${options.version}`);
    }
    return {
      ok: true,
      value: {
        bytes,
        contentType: 'image/webp',
        cacheControl: CACHE_CONTROL,
        etag: `"${sha256Hex(bytes)}"`,
      },
    };
  }

  for (const familyRoot of options.productionStyleFamilyRoots) {
    const source = createNodeResourceSource(familyRoot);
    const family = await loadStyleFamily(source);
    if (!family.ok || family.value.provenance.status !== 'approved') {
      continue;
    }
    if (family.value.id !== options.familyId) {
      continue;
    }
    const entry = family.value.blocks.find(
      (candidate) => candidate.id === options.blockId && candidate.version === options.version,
    );
    if (entry === undefined) {
      return notFoundThumb(`${options.familyId}/${options.blockId}/${options.version}`);
    }
    const loaded = await loadBlock(source, {
      blockId: options.blockId,
      version: options.version,
    });
    const preview = loaded.ok ? loaded.value.manifest.preview : undefined;
    const versionDir = join(familyRoot, 'blocks', options.blockId, options.version);
    const bytes = await readSafeWebp(familyRoot, versionDir, candidateThumbPaths(preview, tone));
    if (bytes === null) {
      return notFoundThumb(`${options.familyId}/${options.blockId}/${options.version}`);
    }
    return {
      ok: true,
      value: {
        bytes,
        contentType: 'image/webp',
        cacheControl: CACHE_CONTROL,
        etag: `"${sha256Hex(bytes)}"`,
      },
    };
  }

  return notFoundThumb(`${options.familyId}/${options.blockId}/${options.version}`);
}
