/** Project-local v2 page composition read/write. */
import { readFile } from 'node:fs/promises';

import { PageCompositionSchema, type PageComposition } from '@psb/core-schema';

import { errorMessage, writeTextAtomic } from './atomic.js';
import { stableJson } from './canonical.js';
import { ProjectFileError } from './errors.js';
import { compositionFilePath } from './paths.js';
import type { LockContext, Result } from './types.js';
import { withProjectLock } from './lock.js';

function parseComposition(value: unknown, path: string): PageComposition {
  const parsed = PageCompositionSchema.safeParse(value);
  if (!parsed.success) {
    throw new ProjectFileError(path, 'invalid-shape', JSON.stringify(parsed.error.issues));
  }
  return parsed.data;
}

export async function readComposition(root: string, id: string): Promise<PageComposition> {
  const path = compositionFilePath(root, id);
  let text: string;
  try {
    text = await readFile(path, 'utf8');
  } catch (error) {
    throw new ProjectFileError(path, 'unreadable', errorMessage(error));
  }
  try {
    return parseComposition(JSON.parse(text.replace(/^\uFEFF/u, '')), path);
  } catch (error) {
    if (error instanceof ProjectFileError) throw error;
    throw new ProjectFileError(path, 'invalid-json', errorMessage(error));
  }
}

export async function writeComposition(root: string, composition: PageComposition): Promise<void> {
  const path = compositionFilePath(root, composition.id);
  const normalized = parseComposition(composition, path);
  await writeTextAtomic(path, stableJson(normalized));
}

export function writeCompositionLocked(
  root: string,
  composition: PageComposition,
  context: LockContext,
): Promise<Result<PageComposition>> {
  return withProjectLock(root, context, async () => {
    await writeComposition(root, composition);
    return composition;
  });
}
