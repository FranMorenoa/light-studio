/**
 * W16 S4 分片 C：snapshot 提升保护（v1 真实盘上守卫 + v2 只读边界）。
 *
 * 覆盖矩阵声明在 `docs/dev/w16-s4-freshness-matrix.json` 的 `snapshotScenarios`。
 * v1 场景只调用既有 `planLocale` / `writeLocale`（含真实 rename 提升）；v2 场景只用
 * 既有只读入口 `loadBlockSource` / `psb check`。v2 没有 build/write/promotion 路径，
 * 因此真实 v2 落盘与 SSR 在矩阵里标为 not-applicable，本文件不伪造通过。
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { appendFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import type * as FileSystem from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  computeBlockPageFreshness,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import type {
  BlockInstance,
  BlockResourceView,
  BlockSourceSnapshot,
  PageV2,
  ResolvedPageBlocks,
} from '../../../packages/core-schema/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';
import {
  planLocale,
  loadPresetOf,
  writeLocale,
  type LocalePlan,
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
import { copyMinimalFixture, copyTypicalFixture, makeDeps, removeDir } from './helpers.js';
import type { CommandContext } from '../../../packages/skill-cli/src/types.js';
import type { ProjectLayers } from '../../../packages/skill-cli/src/project.js';

const REPO_ROOT = process.cwd();
const MATRIX_FILE = join(REPO_ROOT, 'docs/dev/w16-s4-freshness-matrix.json');
const TEST_FILE = 'tests/unit/skill-cli/s4-snapshot-matrix.test.ts';
const DESCRIBE = 'S4 snapshot matrix';
const BUILD_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E2G';
const V2_PAGES = [
  '01JD8Q2W3X4Y5Z6A7B8C9DP001',
  '01JD8Q2W3X4Y5Z6A7B8C9DP002',
  '01JD8Q2W3X4Y5Z6A7B8C9DP003',
  '01JD8Q2W3X4Y5Z6A7B8C9DP004',
] as const;
const V2_LOCALES = ['zh-CN', 'en'] as const;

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

const created: string[] = [];
afterEach(async () => {
  faults.failPromotion = false;
  for (const root of created.splice(0)) await removeDir(root);
});

interface PageExpectation {
  readonly pageId: string;
  readonly locale: string;
  readonly expected: 'fresh' | 'stale';
  readonly scopes: readonly string[];
}

interface SnapshotScenario {
  readonly id: string;
  readonly kind: string;
  readonly change: string;
  readonly verificationLayer: string;
  readonly scope: readonly string[];
  readonly pages: readonly PageExpectation[];
  readonly test: string;
  readonly status: string;
}

interface Matrix {
  readonly schema: number;
  readonly layerValues: readonly string[];
  readonly scopeValues: readonly string[];
  readonly snapshotScenarios: readonly SnapshotScenario[];
  readonly notApplicable: readonly {
    readonly id: string;
    readonly status: string;
    readonly reason: string;
  }[];
  readonly notExecuted: readonly {
    readonly id: string;
    readonly status: string;
    readonly reason: string;
  }[];
}

const matrix = JSON.parse(await readFile(MATRIX_FILE, 'utf8')) as Matrix;

/** 本文件实际执行的场景 id；与矩阵 declared 列表一一对应。 */
const EXECUTED_IDS = [
  'v1-drift-assets',
  'v1-drift-works',
  'v1-drift-pages',
  'v1-drift-collections',
  'v1-drift-templates',
  'v1-multilocale-single-locale-drift',
  'v1-promotion-failure-restore',
  'v2-check-readonly-no-writes',
  'v2-locale-footer-freshness',
  'v2-injected-resource-digest',
  'v2-check-fail-closed-missing-resource',
] as const;

function scenarioOf(id: string): SnapshotScenario {
  const found = matrix.snapshotScenarios.find((entry) => entry.id === id);
  if (found === undefined) throw new Error(`matrix misses snapshot scenario ${id}`);
  return found;
}

async function snapshotTree(root: string): Promise<Record<string, string>> {
  const files: Record<string, string> = {};
  const walk = async (dir: string, prefix: string): Promise<void> => {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const relative = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
      const absolute = join(dir, entry.name);
      if (entry.isDirectory()) await walk(absolute, relative);
      else if (entry.isFile())
        files[relative] = createHash('sha256')
          .update(new Uint8Array(await readFile(absolute)))
          .digest('hex');
    }
  };
  await walk(root, '');
  return files;
}

async function subdirEntries(dir: string): Promise<string[]> {
  try {
    return (await readdir(dir)).sort();
  } catch {
    return [];
  }
}

function stagingPath(distRoot: string, plan: LocalePlan): string {
  return join(distRoot, '.staging', `${plan.locale}-${plan.manifest.buildId}`);
}

async function seedOldDist(distRoot: string, locale: string): Promise<Record<string, string>> {
  await mkdir(join(distRoot, locale, 'notes'), { recursive: true });
  await writeFile(join(distRoot, locale, 'index.html'), 'last valid dist', 'utf8');
  await writeFile(join(distRoot, locale, 'notes', 'keep.txt'), 'keep me', 'utf8');
  return snapshotTree(distRoot);
}

async function planLocales(
  root: string,
  locales: readonly string[],
): Promise<{ ctx: CommandContext; layers: ProjectLayers; plans: LocalePlan[] }> {
  const layers = await loadLayers(root);
  if (!layers.ok) throw new Error('fixture layers failed');
  const { deps } = makeDeps(root);
  const ctx: CommandContext = { cwd: root, deps, json: true };
  const preset = await loadPresetOf(ctx, root, layers.value.project.site.preset);
  if (!preset.ok) throw new Error('fixture preset failed');
  const plans: LocalePlan[] = [];
  for (const locale of locales) {
    const planned = await planLocale(ctx, {
      layers: layers.value,
      bundle: preset.bundle,
      buildId: BUILD_ID,
      locale,
      sourceFiles: [...layers.value.sourceFiles, ...preset.sourceFiles],
      allowPartial: true,
    });
    if (!planned.ok) throw new Error(`planning ${locale} failed`);
    plans.push(planned.value);
  }
  return { ctx, layers: layers.value, plans };
}

function verifyOf(plan: LocalePlan): () => Promise<boolean> {
  const verify = plan.verifySourceSnapshot;
  if (verify === undefined) throw new Error('plan lacks source snapshot verification');
  return verify;
}

async function expectStaleWrite(
  ctx: CommandContext,
  root: string,
  distRoot: string,
  stamp: string,
  plan: LocalePlan,
  assetFiles: ProjectLayers['assetFiles'],
  before: Record<string, string>,
): Promise<void> {
  const outcome = await writeLocale(ctx, {
    root,
    distRoot,
    stamp,
    plan,
    assetFiles,
    preview: false,
    quiet: true,
  });
  expect(outcome).toMatchObject({
    ok: false,
    failure: { errorKind: 'diagnostics', diagnostics: [{ code: 'build.stale' }] },
  });
  expect(await snapshotTree(distRoot)).toEqual(before);
  expect(existsSync(stagingPath(distRoot, plan))).toBe(false);
  expect(await subdirEntries(join(distRoot, '.staging'))).toEqual([]);
}

const ASSET_ORIGINAL = join(
  'assets',
  'originals',
  'ebf4f635a17d10d6eb46ba680b70142419aa3220f228001a036d311a22ee9d2a.png',
);
const MINIMAL_WORK = join('content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9D0E2G.md');
const MINIMAL_PAGE = join('content', 'pages', '01JD8Q2W3X4Y5Z6A7B8C9D0E3H.md');

const DRIFT_CASES = [
  {
    id: 'v1-drift-assets',
    mutate: async (root: string) => {
      await writeFile(join(root, ASSET_ORIGINAL), 'drifted original bytes');
    },
  },
  {
    id: 'v1-drift-works',
    mutate: async (root: string) => {
      await appendFile(join(root, MINIMAL_WORK), '\n');
    },
  },
  {
    id: 'v1-drift-pages',
    mutate: async (root: string) => {
      await appendFile(join(root, MINIMAL_PAGE), '\n');
    },
  },
  {
    id: 'v1-drift-collections',
    mutate: async (root: string) => {
      await writeFile(
        join(root, 'content', 'collections.json'),
        JSON.stringify([
          {
            id: '01JD8Q2W3X4Y5Z6A7B8C9D0E8X',
            parentId: null,
            name: 'drift',
            order: 0,
            workIds: [],
            withdrawn: false,
          },
        ]),
        'utf8',
      );
    },
  },
] as const;

describe(DESCRIBE, () => {
  it('declares a unique snapshot matrix whose entries map one-to-one to executed cases', () => {
    expect(matrix.schema).toBe(1);
    expect(matrix.layerValues).toEqual(['in-memory', 'disk-guard']);
    expect(matrix.scopeValues).toEqual(['content', 'project', 'templates', 'renderer', 'assets']);
    expect(matrix.snapshotScenarios).toHaveLength(EXECUTED_IDS.length);
    expect(matrix.snapshotScenarios.map((entry) => entry.id).sort()).toEqual(
      [...EXECUTED_IDS].sort(),
    );
    for (const entry of matrix.snapshotScenarios) {
      expect(entry.status).toBe('asserted');
      expect(entry.test).toBe(`${TEST_FILE} › ${DESCRIBE} › ${entry.id}`);
      expect(matrix.layerValues).toContain(entry.verificationLayer);
      for (const scope of entry.scope) expect(matrix.scopeValues).toContain(scope);
      for (const page of entry.pages) {
        expect(['fresh', 'stale']).toContain(page.expected);
        if (page.expected === 'fresh') expect(page.scopes).toEqual([]);
        else {
          expect(page.scopes.length).toBeGreaterThan(0);
          for (const scope of page.scopes) expect(matrix.scopeValues).toContain(scope);
        }
      }
      if (entry.kind === 'disk-guard') expect(entry.pages).toEqual([]);
    }
    const ids = [
      ...matrix.snapshotScenarios.map((entry) => entry.id),
      ...matrix.notApplicable.map((entry) => entry.id),
      ...matrix.notExecuted.map((entry) => entry.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const entry of matrix.notApplicable) {
      expect(entry.status).toBe('not-applicable');
      expect(entry.reason.length).toBeGreaterThan(0);
    }
    for (const entry of matrix.notExecuted) {
      expect(entry.status).toBe('not-executed');
      expect(entry.reason.length).toBeGreaterThan(0);
    }
  });

  it.each(DRIFT_CASES)('$id', async ({ id, mutate }) => {
    scenarioOf(id);
    const root = await copyMinimalFixture(`s4-c-${id}`);
    created.push(root);
    const { ctx, layers, plans } = await planLocales(root, ['zh-CN']);
    const plan = plans[0];
    if (plan === undefined) throw new Error('missing plan');
    const distRoot = join(root, 'dist');
    const before = await seedOldDist(distRoot, plan.locale);
    await mutate(root);
    expect(await verifyOf(plan)()).toBe(false);
    await expectStaleWrite(ctx, root, distRoot, 's4-c-drift', plan, layers.assetFiles, before);
  });

  it('v1-drift-templates', async () => {
    scenarioOf('v1-drift-templates');
    const root = await copyTypicalFixture('s4-c-v1-drift-templates');
    created.push(root);
    const { ctx, layers, plans } = await planLocales(root, ['zh-CN']);
    const plan = plans[0];
    if (plan === undefined) throw new Error('missing plan');
    const distRoot = join(root, 'dist');
    const before = await seedOldDist(distRoot, plan.locale);
    await appendFile(join(root, 'templates', 'user-xx', 'styles', 'theme.css'), '\n');
    expect(await verifyOf(plan)()).toBe(false);
    await expectStaleWrite(ctx, root, distRoot, 's4-c-drift', plan, layers.assetFiles, before);
  });

  it('v1-multilocale-single-locale-drift', async () => {
    scenarioOf('v1-multilocale-single-locale-drift');
    const root = await copyTypicalFixture('s4-c-v1-multilocale-drift');
    created.push(root);
    const planned = await planLocales(root, ['zh-CN', 'en']);
    const [zhPlan, enPlan] = planned.plans;
    if (zhPlan === undefined || enPlan === undefined) throw new Error('missing locale plans');
    const distRoot = join(root, 'dist');
    const before = await seedOldDist(distRoot, zhPlan.locale);
    const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      site: { footer: Record<string, string> };
    };
    project.site.footer['en'] = 'Footer drifted';
    await writeFile(join(root, 'project.json'), JSON.stringify(project, null, 2), 'utf8');

    // 守卫是项目级摘要：只改 en 页脚，zh-CN 计划也同样判 stale（不按语言拆分）。
    expect(await verifyOf(zhPlan)()).toBe(false);
    expect(await verifyOf(enPlan)()).toBe(false);
    await expectStaleWrite(
      planned.ctx,
      root,
      distRoot,
      's4-c-drift',
      zhPlan,
      planned.layers.assetFiles,
      before,
    );
    await expectStaleWrite(
      planned.ctx,
      root,
      distRoot,
      's4-c-drift',
      enPlan,
      planned.layers.assetFiles,
      before,
    );

    // 失败后重新读盘、重新规划，两种语言都能写入；旧 zh-CN dist 原样进 .trash。
    const replanned = await planLocales(root, ['zh-CN', 'en']);
    for (const plan of replanned.plans) {
      const written = await writeLocale(replanned.ctx, {
        root,
        distRoot,
        stamp: 's4-c-after',
        plan,
        assetFiles: replanned.layers.assetFiles,
        preview: false,
        quiet: true,
      });
      expect(written.ok).toBe(true);
    }
    expect(await subdirEntries(join(distRoot, '.staging'))).toEqual([]);
    expect(
      await readFile(join(distRoot, '.trash', `${zhPlan.locale}-s4-c-after`, 'index.html'), 'utf8'),
    ).toBe('last valid dist');
    expect(
      await readFile(
        join(distRoot, '.trash', `${zhPlan.locale}-s4-c-after`, 'notes', 'keep.txt'),
        'utf8',
      ),
    ).toBe('keep me');
    expect(await readFile(join(distRoot, zhPlan.locale, 'index.html'), 'utf8')).not.toBe(
      'last valid dist',
    );
  });

  it('v1-promotion-failure-restore', async () => {
    scenarioOf('v1-promotion-failure-restore');
    const root = await copyMinimalFixture('s4-c-v1-promotion-failure');
    created.push(root);
    const planned = await planLocales(root, ['zh-CN']);
    const plan = planned.plans[0];
    if (plan === undefined) throw new Error('missing plan');
    const distRoot = join(root, 'dist');
    const before = await seedOldDist(distRoot, plan.locale);

    faults.failPromotion = true;
    const failed = await writeLocale(planned.ctx, {
      root,
      distRoot,
      stamp: 's4-c-fail',
      plan,
      assetFiles: planned.layers.assetFiles,
      preview: false,
      quiet: true,
    });
    expect(failed).toMatchObject({
      ok: false,
      failure: { errorKind: 'env', params: { reason: 'disk-full' } },
    });
    expect(await snapshotTree(distRoot)).toEqual(before);
    expect(existsSync(stagingPath(distRoot, plan))).toBe(false);
    expect(await subdirEntries(join(distRoot, '.staging'))).toEqual([]);
    expect(await subdirEntries(join(distRoot, '.trash'))).toEqual([]);

    faults.failPromotion = false;
    const replanned = await planLocales(root, ['zh-CN']);
    const fresh = replanned.plans[0];
    if (fresh === undefined) throw new Error('missing replanned plan');
    const written = await writeLocale(replanned.ctx, {
      root,
      distRoot,
      stamp: 's4-c-ok',
      plan: fresh,
      assetFiles: replanned.layers.assetFiles,
      preview: false,
      quiet: true,
    });
    expect(written.ok).toBe(true);
    expect(await subdirEntries(join(distRoot, '.staging'))).toEqual([]);
    expect(await subdirEntries(join(distRoot, '.trash'))).toEqual([`${fresh.locale}-s4-c-ok`]);
    expect(
      await readFile(
        join(distRoot, '.trash', `${fresh.locale}-s4-c-ok`, 'notes', 'keep.txt'),
        'utf8',
      ),
    ).toBe('keep me');
    expect(await readFile(join(distRoot, fresh.locale, 'index.html'), 'utf8')).not.toBe(
      'last valid dist',
    );
  });

  it('v2-check-readonly-no-writes', async () => {
    scenarioOf('v2-check-readonly-no-writes');
    const root = await copyTypicalFixture('s4-c-v2-readonly');
    created.push(root);
    await migrate(root);
    const before = await snapshotTree(root);
    const { deps, out } = makeDeps(root);
    const code = await main(['check', '--level', 'save', '--root', root], deps);
    const envelope = JSON.parse(out.join('')) as {
      value?: { conclusions?: { ruleId: string; verdict: string }[] };
    };
    expect(code).toBe(0);
    expect(
      envelope.value?.conclusions?.some(
        (entry) => entry.ruleId === 'W16-BLOCK-save' && entry.verdict === 'pass',
      ),
    ).toBe(true);
    expect(await snapshotTree(root)).toEqual(before);
    expect(existsSync(join(root, 'dist'))).toBe(false);
  });

  it('v2-locale-footer-freshness', async () => {
    const scenario = scenarioOf('v2-locale-footer-freshness');
    const root = await copyTypicalFixture('s4-c-v2-footer');
    created.push(root);
    await migrate(root);
    const loadedBefore = await loadBlockSource(root, { toolVersion: '0.0.0-test', resources: [] });
    if (!loadedBefore.ok) throw new Error('v2 snapshot failed');
    const before = resolveV2(loadedBefore.snapshot);
    expect(scenario.pages).toHaveLength(loadedBefore.snapshot.pages.length * V2_LOCALES.length);

    const project = JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as {
      site: { footer: Record<string, string> };
    };
    project.site.footer['en'] = 'Footer drifted';
    await writeFile(join(root, 'project.json'), JSON.stringify(project, null, 2), 'utf8');

    const loadedAfter = await loadBlockSource(root, { toolVersion: '0.0.0-test', resources: [] });
    if (!loadedAfter.ok) throw new Error('v2 snapshot failed');
    expect(loadedAfter.snapshot.pages).toHaveLength(loadedBefore.snapshot.pages.length);
    assertPageExpectations(scenario, before, resolveV2(loadedAfter.snapshot));
    expect(existsSync(join(root, 'dist'))).toBe(false);
  });

  it('v2-injected-resource-digest', async () => {
    const scenario = scenarioOf('v2-injected-resource-digest');
    const root = await copyTypicalFixture('s4-c-v2-resource');
    created.push(root);
    await migrate(root);
    const initial = await loadBlockSource(root, { toolVersion: '0.0.0-test', resources: [] });
    if (!initial.ok) throw new Error('v2 snapshot failed');
    const workId = initial.snapshot.works[0]?.id;
    if (workId === undefined) throw new Error('fixture has no work');
    await addDesignBlock(root, workId);

    const first = await loadBlockSource(root, {
      toolVersion: '0.0.0-test',
      resources: [resourceView('a'.repeat(64))],
    });
    if (!first.ok) throw new Error('v2 snapshot with resource failed');
    const before = resolveV2(first.snapshot);
    const second = await loadBlockSource(root, {
      toolVersion: '0.0.0-test',
      resources: [resourceView('f'.repeat(64))],
    });
    if (!second.ok) throw new Error('v2 snapshot with changed resource failed');
    assertPageExpectations(scenario, before, resolveV2(second.snapshot));
    expect(existsSync(join(root, 'dist'))).toBe(false);
  });

  it('v2-check-fail-closed-missing-resource', async () => {
    scenarioOf('v2-check-fail-closed-missing-resource');
    const root = await copyTypicalFixture('s4-c-v2-fail-closed');
    created.push(root);
    await migrate(root);
    const initial = await loadBlockSource(root, { toolVersion: '0.0.0-test', resources: [] });
    if (!initial.ok) throw new Error('v2 snapshot failed');
    const workId = initial.snapshot.works[0]?.id;
    if (workId === undefined) throw new Error('fixture has no work');
    await addDesignBlock(root, workId);
    const before = await snapshotTree(root);

    const { deps, out } = makeDeps(root);
    const code = await main(['check', '--level', 'save', '--root', root], deps);
    const envelope = JSON.parse(out.join('')) as {
      diagnostics?: { code: string }[];
    };
    expect(code).toBe(1);
    expect(envelope.diagnostics?.some((entry) => entry.code === 'block.incompatible')).toBe(true);
    expect(await snapshotTree(root)).toEqual(before);
    expect(existsSync(join(root, 'dist'))).toBe(false);
  });
});

async function migrate(root: string): Promise<void> {
  const migration = await planProjectMigration(root);
  if (!migration.ok || migration.value.status !== 'planned')
    throw new Error('fixture migration failed');
  for (const file of migration.value.plan.pages)
    await writeTextAtomic(join(root, file.relativePath), file.nextText);
  await writeTextAtomic(join(root, 'project.json'), migration.value.plan.nextProjectText);
}

function resolveV2(snapshot: BlockSourceSnapshot): ReadonlyMap<string, ResolvedPageBlocks> {
  const results = new Map<string, ResolvedPageBlocks>();
  for (const locale of V2_LOCALES)
    for (const page of snapshot.pages)
      results.set(
        `${page.id}/${locale}`,
        resolvePageBlocks(page, snapshot, { locale, purpose: 'review', sha256Hex }),
      );
  return results;
}

function assertPageExpectations(
  scenario: SnapshotScenario,
  before: ReadonlyMap<string, ResolvedPageBlocks>,
  after: ReadonlyMap<string, ResolvedPageBlocks>,
): void {
  for (const expectation of scenario.pages) {
    const key = `${expectation.pageId}/${expectation.locale}`;
    const previous = before.get(key);
    const next = after.get(key);
    if (previous === undefined || next === undefined)
      throw new Error(`matrix ${scenario.id} misses resolved page ${key}`);
    const actual = computeBlockPageFreshness(previous.dependencies, next.dependencies);
    if (expectation.expected === 'fresh')
      expect(actual, `${scenario.id} ${key}`).toEqual({ state: 'fresh' });
    else
      expect(actual, `${scenario.id} ${key}`).toEqual({
        state: 'stale',
        scopes: expectation.scopes,
      });
  }
}

const DESIGN_INSTANCE_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0E9Q';

async function addDesignBlock(root: string, workId: string): Promise<void> {
  const documents = await readPageDocuments(root);
  const target = documents.find(
    (document) => document.kind === 'v2' && document.value.id === V2_PAGES[1],
  );
  if (target === undefined || target.kind !== 'v2') throw new Error('target page missing');
  const design: Extract<BlockInstance, { source: 'design' }> = {
    source: 'design',
    instanceId: DESIGN_INSTANCE_ID,
    blockId: 'wall',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings: { content: { type: 'works', workIds: [workId] } },
  };
  const linked: PageV2 = {
    ...target.value,
    layout: { ...target.value.layout, blocks: [...target.value.layout.blocks, design] },
  };
  await writeTextAtomic(target.path, writeFrontMatter(linked, ''));
}

function resourceView(digest: string): BlockResourceView {
  return {
    blockId: 'wall',
    blockVersion: '1.0.0',
    variantId: 'default',
    styleFamilyId: 'legacy',
    familyVersion: '0.0.0-legacy',
    digest,
    adapterVersion: '1.0.0',
    admission: 'production-approved',
    pageKinds: ['gallery'],
    inputs: [
      {
        name: 'content',
        type: 'works',
        required: true,
        role: 'content',
        localizable: false,
        expand: 'cover',
      },
    ],
    contentRequirements: {},
    files: [
      {
        path: 'templates/blocks/wall/1.0.0/style.css',
        scope: 'templates',
        sha256: 'b'.repeat(64),
      },
    ],
    resolveParams: (params) =>
      Object.keys(params).length === 0
        ? { ok: true, value: {} }
        : { ok: false, fields: Object.keys(params) },
  };
}
