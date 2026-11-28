import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import type { Diagnostic, PageV2 } from '../../../packages/core-schema/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import {
  planProjectMigration,
  readPageDocuments,
  writeFrontMatter,
  writeTextAtomic,
} from '../../../packages/project-io/src/index.js';
import { copyMinimalFixture, makeDeps, removeDir } from './helpers.js';

const created: string[] = [];
afterEach(async () => {
  for (const root of created.splice(0)) await removeDir(root);
});

/** 固定旧时间：只读检查不该刷新 mtime，固定值能把「顺手写了一下」暴露出来。 */
const OLD_TIME = new Date('2020-01-01T00:00:00.000Z');

type Block = PageV2['layout']['blocks'][number];

async function migrateToV2(root: string): Promise<void> {
  const migration = await planProjectMigration(root);
  if (!migration.ok || migration.value.status !== 'planned')
    throw new Error('migration fixture failed');
  for (const file of migration.value.plan.pages)
    await writeTextAtomic(join(root, file.relativePath), file.nextText);
  await writeTextAtomic(join(root, 'project.json'), migration.value.plan.nextProjectText);
}

/** 在迁移后的首个页面上追加一个系统块（迁移项目只有 system 块，不需要 style-family 资源）。 */
async function appendBlock(root: string, block: Block): Promise<string> {
  const documents = await readPageDocuments(root);
  const first = documents.find((document) => document.kind === 'v2');
  if (first === undefined || first.kind !== 'v2') throw new Error('migrated page missing');
  const linked: PageV2 = {
    ...first.value,
    layout: {
      ...first.value.layout,
      blocks: [...first.value.layout.blocks, block],
    },
  };
  await writeTextAtomic(first.path, writeFrontMatter(linked, ''));
  return first.path;
}

function pendingCatalogBlock(): Block {
  return {
    source: 'system',
    instanceId: '01JD8Q2W3X4Y5Z6A7B8C9D0E6Q',
    blockId: 'system.legacy-module',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings: {},
    legacyPayload: {
      type: 'catalog',
      entries: [
        {
          title: 'pending section',
          intro: '',
          imageAssetId: null,
          showCount: false,
          target: { kind: 'section', index: 9 },
        },
      ],
    },
  };
}

function invalidPayloadBlock(): Block {
  return {
    source: 'system',
    instanceId: '01JD8Q2W3X4Y5Z6A7B8C9D0E6R',
    blockId: 'system.legacy-module',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings: {},
    legacyPayload: { type: 'gallery' },
  };
}

interface CheckEnvelope {
  readonly ok?: boolean;
  readonly diagnostics?: readonly Diagnostic[];
  readonly value?: {
    readonly level?: readonly string[];
    readonly only?: readonly string[];
    readonly readOnly?: boolean;
    readonly artifactPresent?: boolean;
    readonly diagnostics?: readonly Diagnostic[];
    readonly conclusions?: readonly {
      readonly ruleId: string;
      readonly level: string;
      readonly diagnostics: readonly Diagnostic[];
    }[];
  };
}

function parseEnvelope(out: readonly string[]): CheckEnvelope {
  return JSON.parse(out.join('')) as CheckEnvelope;
}

describe('S4 readonly check matrix', () => {
  it('runs a v2 save check without touching project bytes, page bytes, mtimes, dist or staging', async () => {
    const root = await copyMinimalFixture('s4-b-readonly-save');
    created.push(root);
    await migrateToV2(root);

    const projectPath = join(root, 'project.json');
    const documents = await readPageDocuments(root);
    const page = documents.find((document) => document.kind === 'v2');
    if (page?.kind !== 'v2') throw new Error('migrated page missing');

    const projectBytes = await readFile(projectPath, 'utf8');
    const pageBytes = await readFile(page.path, 'utf8');
    await utimes(projectPath, OLD_TIME, OLD_TIME);
    await utimes(page.path, OLD_TIME, OLD_TIME);
    const projectMtime = (await stat(projectPath)).mtimeMs;
    const pageMtime = (await stat(page.path)).mtimeMs;

    const project = JSON.parse(projectBytes) as { site: { locales: readonly string[] } };
    const locale = project.site.locales[0]!;
    const distLocale = join(root, 'dist', locale);
    await mkdir(distLocale, { recursive: true });
    const manifestPath = join(distLocale, 'site-manifest.json');
    await writeFile(manifestPath, '{"sentinel":true}', 'utf8');
    await utimes(manifestPath, OLD_TIME, OLD_TIME);
    const manifestMtime = (await stat(manifestPath)).mtimeMs;

    const { deps, out } = makeDeps(root);
    const code = await main(['check', '--level', 'save', '--root', root], deps);
    expect(code).toBe(0);
    const envelope = parseEnvelope(out);
    expect(envelope.value).toMatchObject({
      level: ['save'],
      only: [],
      readOnly: true,
      artifactPresent: true,
    });
    expect(envelope.value?.diagnostics?.every((item) => item.severity !== 'error')).toBe(true);
    // 只跑 save 级：不夹带 relation/source/publish 结论。
    expect(envelope.value?.conclusions?.every((item) => item.level === 'save')).toBe(true);

    expect(await readFile(projectPath, 'utf8')).toBe(projectBytes);
    expect(await readFile(page.path, 'utf8')).toBe(pageBytes);
    expect((await stat(projectPath)).mtimeMs).toBe(projectMtime);
    expect((await stat(page.path)).mtimeMs).toBe(pageMtime);
    expect(await readFile(manifestPath, 'utf8')).toBe('{"sentinel":true}');
    expect((await stat(manifestPath)).mtimeMs).toBe(manifestMtime);
    expect(existsSync(join(root, 'dist', '.staging'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  it('keeps a pending legacy catalog slot passing at save while publish reports the missing binding', async () => {
    const root = await copyMinimalFixture('s4-b-pending-slot');
    created.push(root);
    await migrateToV2(root);
    const pagePath = await appendBlock(root, pendingCatalogBlock());
    const projectBytes = await readFile(join(root, 'project.json'), 'utf8');
    const pageBytes = await readFile(pagePath, 'utf8');

    const saveDeps = makeDeps(root);
    const saveCode = await main(['check', '--level', 'save', '--root', root], saveDeps.deps);
    expect(saveCode).toBe(0);
    const saveEnvelope = parseEnvelope(saveDeps.out);
    expect(saveEnvelope.value?.diagnostics?.map((item) => item.code)).not.toContain(
      'block.binding_missing',
    );
    expect(
      saveEnvelope.value?.conclusions?.some((item) => item.ruleId === 'W16-BLOCK-relation'),
    ).toBe(false);

    const publishDeps = makeDeps(root);
    const publishCode = await main(
      ['check', '--level', 'publish', '--root', root],
      publishDeps.deps,
    );
    expect(publishCode).toBe(1);
    const publishEnvelope = parseEnvelope(publishDeps.out);
    expect(publishEnvelope.diagnostics?.map((item) => item.code)).toContain(
      'block.binding_missing',
    );
    // publish 是完整一轮：relation 级的 block 结论必须真的执行并报出待定槽位。
    expect(
      publishEnvelope.value?.conclusions?.some(
        (item) =>
          item.ruleId === 'W16-BLOCK-relation' &&
          item.diagnostics.some((diagnostic) => diagnostic.code === 'block.binding_missing'),
      ),
    ).toBe(true);
    expect(publishEnvelope.diagnostics?.map((item) => item.code)).toContain('build.stale');

    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectBytes);
    expect(await readFile(pagePath, 'utf8')).toBe(pageBytes);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });

  it('runs only CHK-10 in a v2 project and still executes the block contract', async () => {
    const root = await copyMinimalFixture('s4-b-only-chk10');
    created.push(root);
    await migrateToV2(root);
    const pagePath = await appendBlock(root, invalidPayloadBlock());
    const projectBytes = await readFile(join(root, 'project.json'), 'utf8');
    const pageBytes = await readFile(pagePath, 'utf8');

    const { deps, out } = makeDeps(root);
    const code = await main(['check', '--only', 'CHK-10', '--root', root], deps);
    expect(code).toBe(1);
    const envelope = parseEnvelope(out);
    expect(envelope.value).toMatchObject({
      level: ['save', 'relation', 'source'],
      only: ['CHK-10'],
    });
    expect(envelope.value?.conclusions).toHaveLength(1);
    const conclusion = envelope.value?.conclusions?.[0];
    expect(conclusion).toMatchObject({ ruleId: 'CHK-10', level: 'source' });
    // 不是未执行的通过：CHK-10 真的检查了 block 的 save 内容。
    expect(conclusion?.diagnostics.map((item) => item.code)).toContain('block.params_invalid');
    expect(envelope.diagnostics?.map((item) => item.code)).toContain('block.params_invalid');
    expect(envelope.value?.conclusions?.some((item) => item.ruleId.startsWith('W16-BLOCK-'))).toBe(
      false,
    );

    expect(await readFile(join(root, 'project.json'), 'utf8')).toBe(projectBytes);
    expect(await readFile(pagePath, 'utf8')).toBe(pageBytes);
    expect(existsSync(join(root, 'dist'))).toBe(false);
    expect(existsSync(join(root, '.lock'))).toBe(false);
  });
});
