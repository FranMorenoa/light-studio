import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type * as FileSystem from 'node:fs/promises';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  planLocale,
  loadPresetOf,
  writeLocale,
} from '../../../packages/skill-cli/src/commands/build-shared.js';
import { loadLayers } from '../../../packages/skill-cli/src/project.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import { loadBlockSource } from '../../../packages/skill-cli/src/block-source.js';
import {
  planProjectMigration,
  readPageDocuments,
  writeFrontMatter,
  writeTextAtomic,
} from '../../../packages/project-io/src/index.js';
import { copyMinimalFixture, makeDeps, removeDir } from './helpers.js';

const created: string[] = [];
const faults = vi.hoisted(() => ({ failPromotion: false }));
vi.mock('node:fs/promises', async (original) => {
  const fs = await original<typeof FileSystem>();
  return {
    ...fs,
    rename: async (...args: Parameters<typeof fs.rename>) => {
      if (faults.failPromotion && String(args[0]).replaceAll('\\', '/').includes('/.staging/'))
        throw Object.assign(new Error('injected promotion failure'), { code: 'ENOSPC' });
      return fs.rename(...args);
    },
  };
});
afterEach(async () => {
  faults.failPromotion = false;
  for (const root of created.splice(0)) await removeDir(root);
});

describe('source snapshot promotion guard', () => {
  it.each(['project', 'trash'] as const)(
    'rejects %s source drift after planning and leaves the previous dist byte-identical',
    async (source) => {
      const root = await copyMinimalFixture('s4-snapshot-drift');
      created.push(root);
      const { deps } = makeDeps(root);
      const ctx = { cwd: root, deps, json: true };
      const layers = await loadLayers(root);
      if (!layers.ok) throw new Error('fixture failed');
      const preset = await loadPresetOf(ctx, root, layers.value.project.site.preset);
      if (!preset.ok) throw new Error('preset failed');
      const planned = await planLocale(ctx, {
        layers: layers.value,
        bundle: preset.bundle,
        buildId: '01JD8Q2W3X4Y5Z6A7B8C9D0E2G',
        locale: layers.value.project.site.sourceLocale,
        sourceFiles: [...layers.value.sourceFiles, ...preset.sourceFiles],
        allowPartial: true,
      });
      if (!planned.ok) throw new Error('planning failed');
      const distRoot = join(root, 'dist');
      const oldFile = join(distRoot, planned.value.locale, 'index.html');
      await mkdir(join(distRoot, planned.value.locale), { recursive: true });
      await writeFile(oldFile, 'last valid dist', 'utf8');
      const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
        site: { name: string };
      };
      project.site.name = 'changed while building';
      if (source === 'project')
        await writeFile(join(root, 'project.json'), JSON.stringify(project), 'utf8');
      else {
        await mkdir(join(root, '.trash'), { recursive: true });
        await writeFile(
          join(root, '.trash', 'manifest.json'),
          JSON.stringify([
            { kind: 'page', id: '01JD8Q2W3X4Y5Z6A7B8C9D0E7R', title: 'removed while building' },
          ]),
          'utf8',
        );
      }
      const outcome = await writeLocale(ctx, {
        root,
        distRoot,
        stamp: 's4-test',
        plan: planned.value,
        assetFiles: layers.value.assetFiles,
        preview: false,
        quiet: true,
      });
      expect(outcome).toMatchObject({
        ok: false,
        failure: { errorKind: 'diagnostics', diagnostics: [{ code: 'build.stale' }] },
      });
      expect(await readFile(oldFile, 'utf8')).toBe('last valid dist');
      expect(
        existsSync(
          join(distRoot, '.staging', `${planned.value.locale}-${planned.value.manifest.buildId}`),
        ),
      ).toBe(false);
    },
  );

  it('loads and checks a migrated v2 snapshot without invoking a renderer or modifying source files', async () => {
    const root = await copyMinimalFixture('s4-v2-readonly');
    created.push(root);
    const migration = await planProjectMigration(root);
    if (!migration.ok || migration.value.status !== 'planned')
      throw new Error('migration fixture failed');
    for (const file of migration.value.plan.pages)
      await writeTextAtomic(join(root, file.relativePath), file.nextText);
    await writeTextAtomic(join(root, 'project.json'), migration.value.plan.nextProjectText);
    const before = await readFile(join(root, 'project.json'), 'utf8');
    const loaded = await loadBlockSource(root, { toolVersion: '0.0.0-test', resources: [] });
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) throw new Error('snapshot failed');
    expect(loaded.snapshot.project.schemaVersion).toBe(2);
    expect(loaded.sourceFiles).toContainEqual(
      expect.objectContaining({ path: 'project.json', scope: 'project' }),
    );
    const { deps, out } = makeDeps(root);
    const code = await main(['check', '--level', 'save', '--root', root], deps);
    const envelope = JSON.parse(out.join('')) as { value?: { conclusions?: { ruleId: string }[] } };
    expect(code).toBe(0);
    expect(envelope.value?.conclusions?.some((entry) => entry.ruleId === 'W16-BLOCK-save')).toBe(
      true,
    );
    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(before);
    expect(existsSync(join(root, 'dist'))).toBe(false);
    const documents = await readPageDocuments(root);
    const first = documents.find((document) => document.kind === 'v2');
    if (first?.kind !== 'v2') throw new Error('migrated page failed');
    const linked = {
      ...first.value,
      layout: {
        ...first.value.layout,
        blocks: [
          ...first.value.layout.blocks,
          {
            source: 'system',
            instanceId: '01JD8Q2W3X4Y5Z6A7B8C9D0E6Q',
            blockId: 'system.legacy-module',
            blockVersion: '1.0.0',
            variantId: 'default',
            params: {},
            bindings: {},
            legacyPayload: {
              type: 'gallery',
              title: 'fixed reference',
              source: { mode: 'fixed', workIds: [loaded.snapshot.works[0]!.id] },
            },
          },
        ],
      },
    };
    await writeTextAtomic(first.path, writeFrontMatter(linked, ''));
    const deletion = makeDeps(root);
    const deleted = await main(
      [
        'content',
        'work',
        'delete',
        '--id',
        loaded.snapshot.works[0]!.id,
        '--root',
        root,
        '--no-commit',
      ],
      deletion.deps,
    );
    expect(deleted).toBe(1);
    expect(JSON.parse(deletion.out.join(''))).toMatchObject({
      diagnostics: [expect.objectContaining({ code: 'block.binding_missing' })],
    });
  });

  it('puts the last valid dist back when staging promotion fails after the old directory was moved', async () => {
    const root = await copyMinimalFixture('s4-promotion-failure');
    created.push(root);
    const { deps } = makeDeps(root);
    const ctx = { cwd: root, deps, json: true };
    const layers = await loadLayers(root);
    if (!layers.ok) throw new Error('fixture failed');
    const preset = await loadPresetOf(ctx, root, layers.value.project.site.preset);
    if (!preset.ok) throw new Error('preset failed');
    const planned = await planLocale(ctx, {
      layers: layers.value,
      bundle: preset.bundle,
      buildId: '01JD8Q2W3X4Y5Z6A7B8C9D0E2G',
      locale: layers.value.project.site.sourceLocale,
      sourceFiles: [...layers.value.sourceFiles, ...preset.sourceFiles],
      allowPartial: true,
    });
    if (!planned.ok) throw new Error('planning failed');
    const distRoot = join(root, 'dist');
    const oldFile = join(distRoot, planned.value.locale, 'index.html');
    await mkdir(join(distRoot, planned.value.locale), { recursive: true });
    await writeFile(oldFile, 'last valid dist', 'utf8');
    faults.failPromotion = true;
    const outcome = await writeLocale(ctx, {
      root,
      distRoot,
      stamp: 's4-failure',
      plan: planned.value,
      assetFiles: layers.value.assetFiles,
      preview: false,
      quiet: true,
    });
    expect(outcome.ok).toBe(false);
    expect(await readFile(oldFile, 'utf8')).toBe('last valid dist');
  });
});
