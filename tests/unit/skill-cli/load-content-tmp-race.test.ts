import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { loadAssetFiles, loadContentTolerant } from '../../../packages/skill-cli/src/index.js';
import { copyTypicalFixture } from './helpers.js';

describe('loadContentTolerant & loadAssetFiles concurrent staging file safety', () => {
  it('ignores .tmp staging files and hidden dotfiles in assets directories', async () => {
    const root = await copyTypicalFixture('tmp-ignore');
    const firstLoaded = await loadContentTolerant(root);
    expect(firstLoaded.issues).toEqual([]);
    const sha = firstLoaded.value.assets[0]!.sha256;

    const originalsDir = join(root, 'assets', 'originals');
    const variantDir = join(root, 'assets', 'public', sha);
    await mkdir(variantDir, { recursive: true });
    await writeFile(join(originalsDir, `.${sha}.importing`), 'staging', 'utf8');
    await writeFile(join(variantDir, '1600.webp.e1df23ce-tmp.tmp'), 'partial-webp', 'utf8');
    await writeFile(join(variantDir, '.960.webp'), 'hidden-staging', 'utf8');
    await writeFile(join(variantDir, '960.webp'), Buffer.from('real-webp'));

    const loaded = await loadContentTolerant(root);
    expect(loaded.issues).toEqual([]);
    const paths = loaded.value.sourceFiles.map((entry) => entry.path);
    expect(paths).not.toContain(`assets/originals/.${sha}.importing`);
    expect(paths).not.toContain(`assets/public/${sha}/1600.webp.e1df23ce-tmp.tmp`);
    expect(paths).not.toContain(`assets/public/${sha}/.960.webp`);
    expect(paths).toContain(`assets/public/${sha}/960.webp`);

    const assetFiles = await loadAssetFiles(root, loaded.value.assets);
    const assetVariants = assetFiles[loaded.value.assets[0]!.id] ?? [];
    expect(assetVariants.map((entry) => entry.path)).toEqual([`assets/public/${sha}/960.webp`]);
  });

  it('survives concurrent deletion or atomic rename during assets directory traversal', async () => {
    const root = await copyTypicalFixture('tmp-race-enoent');
    const loaded = await loadContentTolerant(root);
    const asset = loaded.value.assets[0]!;
    const variantDir = join(root, 'assets', 'public', asset.sha256);
    await mkdir(variantDir, { recursive: true });

    const racingPath = join(variantDir, '480.webp');
    await writeFile(racingPath, Buffer.from('v1'));

    const mutator = (async () => {
      for (let i = 0; i < 30; i += 1) {
        const tmp = join(variantDir, `${String(960 + i)}.webp.race.tmp`);
        const freshTarget = join(variantDir, `${String(960 + i)}.webp`);
        await writeFile(tmp, Buffer.from(`buf-${String(i)}`));
        await rename(tmp, freshTarget);
        if (i === 10) {
          await rm(racingPath, { force: true }).catch(() => undefined);
        }
      }
    })();

    const readers = Promise.all(
      Array.from({ length: 20 }, async () => {
        const state = await loadContentTolerant(root, { skipPages: true });
        await loadAssetFiles(root, state.value.assets);
      }),
    );

    await expect(Promise.all([mutator, readers])).resolves.toBeDefined();
  });
});
