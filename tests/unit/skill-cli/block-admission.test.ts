import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ProjectV2Schema } from '../../../packages/core-schema/src/index.js';
import {
  BlockManifestSchema,
  FamilyManifestSchema,
  computeManifestDigest,
} from '../../../packages/templates/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { makeDeps, removeDir } from './helpers.js';
import { syntheticFixture, buildFixture } from '../../support/block-build-fixture.js';
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeDir(root);
});
describe('S5 production admission and render failure', () => {
  it.each(['quarantined', 'remote-css', 'render-error', 'unadmitted-script'])(
    'rejects %s through the real CLI and retains the previous page bytes',
    async (fault) => {
      const root = await syntheticFixture('s5-admission-' + fault);
      roots.push(root);
      await buildFixture(root);
      const before = await readFile(join(root, 'dist/zh-CN/index.html'));
      const directory = join(root, 'templates/style-families/demo-family/1.0.0');
      const blockDir = join(directory, 'blocks/s5-synthetic/1.0.0');
      const block = BlockManifestSchema.parse(
        JSON.parse(await readFile(join(blockDir, 'block.json'), 'utf8')) as unknown,
      );
      const family = FamilyManifestSchema.parse(
        JSON.parse(await readFile(join(directory, 'family.json'), 'utf8')) as unknown,
      );
      if (fault === 'quarantined') family.provenance.status = 'quarantined';
      else if (fault === 'unadmitted-script') {
        const source = 'throw Error("unadmitted module executed")';
        await writeFile(join(blockDir, 'script.mjs'), source);
        block.variants[0]!.files.script = {
          path: 'script.mjs',
          sha256: sha256Hex(new TextEncoder().encode(source)),
          bytes: Buffer.byteLength(source),
        };
      } else {
        const css = fault === 'remote-css' ? '@import "https://invalid.example/font.css";' : 'a{';
        await writeFile(join(blockDir, 'style.css'), css);
        block.variants[0]!.files.css = {
          path: 'style.css',
          sha256: sha256Hex(new TextEncoder().encode(css)),
          bytes: Buffer.byteLength(css),
        };
      }
      block.digest = computeManifestDigest(block);
      await writeFile(join(blockDir, 'block.json'), JSON.stringify(block));
      family.blocks[0]!.digest = block.digest;
      family.digest = computeManifestDigest(family);
      await writeFile(join(directory, 'family.json'), JSON.stringify(family));
      const project = ProjectV2Schema.parse(
        JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as unknown,
      );
      if (project.site.styleFamily === null) throw new Error('Fixture style family missing');
      project.site.styleFamily.digest = family.digest;
      await writeFile(join(root, 'project.json'), JSON.stringify(project));
      const { deps, out } = makeDeps(root);
      expect(await main(['build', '--root', root, '--no-commit'], deps)).not.toBe(0);
      expect(out.join('')).toContain('diagnostics');
      expect(await readFile(join(root, 'dist/zh-CN/index.html'))).toEqual(before);
    },
  );
});
