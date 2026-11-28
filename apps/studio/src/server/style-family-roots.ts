import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

export async function readStyleFamilyRoots(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const roots: string[] = [];
  for (const entry of entries
    .filter((candidate) => candidate.isDirectory())
    .sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))) {
    const familyRoot = join(directory, entry.name);
    try {
      if ((await stat(join(familyRoot, 'family.json'))).isFile()) {
        roots.push(familyRoot);
      }
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== 'ENOENT' && code !== 'ENOTDIR') {
        throw error;
      }
    }
  }
  return roots;
}
