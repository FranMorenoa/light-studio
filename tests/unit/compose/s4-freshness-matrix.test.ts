/**
 * W16 S4 性价比分片 C：按页 freshness 组合矩阵。
 *
 * 只调用既有入口（`resolvePageBlocks` / `computeBlockPageFreshness` /
 * `blockPageArtifactInputs` / `blockSnapshotDigest` / `createBlockSourceSnapshot`），
 * 不另写解析、摘要或 freshness 算法。场景与页级期望来自
 * `docs/dev/w16-s4-freshness-matrix.json`；本文件读取矩阵并逐场景断言，
 * 矩阵与断言不一致时测试失败。
 *
 * 页集合：P1/P2/P4 普通页、P3 撤下（隐藏）页、W2 自动详情上下文；
 * 语言：zh/en 各自解析，互不污染。`scope` 只能是 content/project/templates/
 * renderer/assets 五者之一或其组合；任何兜底为全量 stale 的行为都会失败。
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  blockPageArtifactInputs,
  blockSnapshotDigest,
  computeBlockPageFreshness,
  createBlockSourceSnapshot,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import type {
  Binding,
  BlockSourceSnapshot,
  PageV2,
  Work,
} from '../../../packages/core-schema/src/index.js';
import { hash, instance, page, resource, review, snapshot } from './block-helpers.js';

const REPO_ROOT = process.cwd();
const MATRIX_FILE = join(REPO_ROOT, 'docs/dev/w16-s4-freshness-matrix.json');
const TEST_FILE = 'tests/unit/compose/s4-freshness-matrix.test.ts';
const DESCRIBE = 'S4 freshness matrix';

interface PageExpectation {
  readonly pageId: string;
  readonly locale: string;
  readonly expected: 'fresh' | 'stale';
  readonly scopes: readonly string[];
}

interface Scenario {
  readonly id: string;
  readonly kind: 'freshness' | 'artifact-inputs' | 'snapshot-digest' | 'snapshot-freeze';
  readonly change: string;
  readonly verificationLayer: 'in-memory' | 'disk-guard';
  readonly scope: readonly string[];
  readonly pages: readonly PageExpectation[];
  readonly test: string;
  readonly status: 'asserted' | 'not-applicable';
}

interface NotApplicable {
  readonly id: string;
  readonly status: 'not-applicable';
  readonly reason: string;
}

interface NotExecuted {
  readonly id: string;
  readonly status: 'not-executed';
  readonly reason: string;
}

interface Matrix {
  readonly schema: number;
  readonly layerValues: readonly string[];
  readonly scopeValues: readonly string[];
  readonly pageIds: readonly string[];
  readonly locales: readonly string[];
  readonly scenarios: readonly Scenario[];
  readonly snapshotScenarios: readonly { readonly id: string }[];
  readonly notApplicable: readonly NotApplicable[];
  readonly notExecuted: readonly NotExecuted[];
}

const matrix = JSON.parse(await readFile(MATRIX_FILE, 'utf8')) as Matrix;

const PAGE_IDS = ['P1', 'P2', 'P3', 'P4', 'W2'] as const;
const LOCALES = ['zh', 'en'] as const;
const SUPPORT_SCENARIOS = [
  'artifact-inputs-projection',
  'snapshot-digest-global-view',
  'snapshot-freeze-immutability',
] as const;

const textBinding = (value: Readonly<Record<string, string>>): Binding => ({
  type: 'text',
  value: { ...value },
});

const captionBlock = (binding: Binding, instanceId: string) =>
  instance(binding, {
    instanceId,
    blockId: 'caption',
    bindings: { content: binding },
  });

const CURRENT_WORK: Binding = { type: 'current-work', fields: ['title', 'text', 'members'] };

/**
 * 四页 + 详情上下文的基础快照。
 *
 * - P1：W1 封面（A1）+ 本地化静态文字；P2：W2 封面（A2）+ 页面 intro 实体字段；
 * - P3：撤下页（不在导航，但地址仍在）；P4：follow C1（includeDescendants）；
 * - W2：detail-preset 自动详情上下文，消费 W2 的 members（A2/A3）。
 */
function freshSnapshot(): BlockSourceSnapshot {
  const pages: PageV2[] = [
    page(
      [
        instance({ type: 'works', workIds: ['W1'] }),
        captionBlock(textBinding({ zh: '简介', en: 'Intro' }), 'I2'),
      ],
      'P1',
    ),
    {
      ...page(
        [
          instance({ type: 'works', workIds: ['W2'] }),
          captionBlock({ type: 'entity-field', entity: 'page', id: 'P2', field: 'intro' }, 'I22'),
        ],
        'P2',
      ),
      intro: { zh: '第二页', en: 'Second page' },
    },
    {
      ...page([instance({ type: 'works', workIds: ['W2'] }, { instanceId: 'I3' })], 'P3'),
      withdrawn: true,
    },
    page(
      [
        instance(
          {
            type: 'collection',
            collectionId: 'C1',
            includeDescendants: true,
            selection: 'all',
          },
          { instanceId: 'I4' },
        ),
      ],
      'P4',
    ),
    {
      ...page(
        [
          instance(CURRENT_WORK, {
            instanceId: 'I5',
            blockId: 'detail',
            bindings: { content: CURRENT_WORK },
          }),
        ],
        'W2',
      ),
      kind: 'detail-preset',
      title: 'series',
    },
  ];
  const base = snapshot(pages);
  return {
    ...base,
    project: {
      ...base.project,
      site: { ...base.project.site, footer: { zh: '页脚', en: 'Footer' } },
      navigation: [
        { pageId: 'P1', label: { zh: '首页', en: 'Home' }, order: 0 },
        { pageId: 'P2', label: { zh: '作品', en: 'Works' }, order: 1 },
        { pageId: 'P4', label: { zh: '更多', en: 'More' }, order: 2 },
      ],
      addresses: {
        zh: { P1: 'index', P2: 'other', P3: 'hidden', P4: 'works', W1: 'one', W2: 'series' },
        en: { P1: 'index', P2: 'other', P3: 'hidden', P4: 'works', W1: 'one', W2: 'series' },
      },
    },
    resources: [
      resource(),
      resource({
        blockId: 'caption',
        inputs: [
          { name: 'content', type: 'text', required: true, role: 'content', localizable: true },
        ],
        files: [
          {
            path: 'templates/blocks/caption/1.0.0/style.css',
            sha256: 'b'.repeat(64),
            scope: 'templates',
          },
        ],
      }),
      resource({
        blockId: 'detail',
        pageKinds: ['detail-preset'],
        inputs: [
          {
            name: 'content',
            type: 'context',
            required: true,
            role: 'content',
            localizable: true,
            expand: 'members',
          },
        ],
        files: [
          {
            path: 'templates/blocks/detail/1.0.0/style.css',
            sha256: 'd'.repeat(64),
            scope: 'templates',
          },
        ],
      }),
    ],
  };
}

function mutateAsset(
  source: BlockSourceSnapshot,
  assetId: string,
  patch: { title?: string; sha256?: string },
): BlockSourceSnapshot {
  return {
    ...source,
    assets: source.assets.map((asset) => (asset.id === assetId ? { ...asset, ...patch } : asset)),
  };
}

function mutateWork(
  source: BlockSourceSnapshot,
  workId: string,
  patch: (work: Work) => Work,
): BlockSourceSnapshot {
  return {
    ...source,
    works: source.works.map((work) => (work.id === workId ? patch(work) : work)),
  };
}

function mutatePage(
  source: BlockSourceSnapshot,
  pageId: string,
  patch: (selected: PageV2) => PageV2,
): BlockSourceSnapshot {
  return {
    ...source,
    pages: source.pages.map((selected) => (selected.id === pageId ? patch(selected) : selected)),
  };
}

function mutateProject(
  source: BlockSourceSnapshot,
  patch: (project: BlockSourceSnapshot['project']) => BlockSourceSnapshot['project'],
): BlockSourceSnapshot {
  return { ...source, project: patch(source.project) };
}

const unusedResource = () =>
  resource({
    blockId: 'unused',
    files: [
      {
        path: 'templates/blocks/unused/1.0.0/style.css',
        sha256: 'e'.repeat(64),
        scope: 'templates',
      },
    ],
  });

const CHANGES: Readonly<Record<string, (source: BlockSourceSnapshot) => BlockSourceSnapshot>> = {
  'asset-pixels': (source) => mutateAsset(source, 'A1', { sha256: 'e'.repeat(64) }),
  'asset-alt': (source) => mutateAsset(source, 'A1', { title: 'new alt' }),
  'unreferenced-asset': (source) =>
    mutateAsset(mutateAsset(source, 'A4', { title: 'unused alt' }), 'A4', {
      sha256: '9'.repeat(64),
    }),
  'work-title': (source) => mutateWork(source, 'W1', (work) => ({ ...work, title: 'renamed' })),
  'work-text-en': (source) =>
    mutateWork(source, 'W1', (work) => ({ ...work, text: { zh: '单图', en: 'single updated' } })),
  'series-members-order': (source) =>
    mutateWork(source, 'W2', (work) =>
      work.kind === 'series' ? { ...work, members: ['A3', 'A2'] } : work,
    ),
  'series-cover-explicit': (source) =>
    mutateWork(source, 'W2', (work) =>
      work.kind === 'series' ? { ...work, coverAssetId: 'A3' } : work,
    ),
  'follow-child-detach': (source) => ({
    ...source,
    collections: source.collections.map((collection) =>
      collection.id === 'C2' ? { ...collection, parentId: null } : collection,
    ),
  }),
  'follow-members-add': (source) => ({
    ...source,
    collections: source.collections.map((collection) =>
      collection.id === 'C1' ? { ...collection, workIds: ['W1', 'W2'] } : collection,
    ),
  }),
  'unrelated-collection': (source) => ({
    ...source,
    collections: [
      ...source.collections,
      { id: 'C3', parentId: null, name: 'unrelated', order: 0, workIds: [], withdrawn: false },
    ],
  }),
  'withdrawn-collection': (source) => ({
    ...source,
    collections: source.collections.map((collection) =>
      collection.id === 'C2' ? { ...collection, withdrawn: true } : collection,
    ),
  }),
  'footer-en': (source) =>
    mutateProject(source, (project) => ({
      ...project,
      site: { ...project.site, footer: { ...project.site.footer, en: 'Footer updated' } },
    })),
  'footer-zh': (source) =>
    mutateProject(source, (project) => ({
      ...project,
      site: { ...project.site, footer: { ...project.site.footer, zh: '页脚更新' } },
    })),
  'nav-label-en': (source) =>
    mutateProject(source, (project) => ({
      ...project,
      navigation: project.navigation.map((item) =>
        item.pageId === 'P4' ? { ...item, label: { ...item.label, en: 'More updated' } } : item,
      ),
    })),
  'address-hidden-en': (source) =>
    mutateProject(source, (project) => ({
      ...project,
      addresses: {
        ...project.addresses,
        en: { ...(project.addresses['en'] ?? {}), P3: 'hidden-updated' },
      },
    })),
  'page-title': (source) =>
    mutatePage(source, 'P2', (selected) => ({ ...selected, title: '展列 2' })),
  'page-intro-zh': (source) =>
    mutatePage(source, 'P2', (selected) => ({
      ...selected,
      intro: { ...selected.intro, zh: '第二页更新' },
    })),
  'entity-field-intro-en': (source) =>
    mutatePage(source, 'P2', (selected) => ({
      ...selected,
      intro: { ...selected.intro, en: 'Second page updated' },
    })),
  'template-wall-digest': (source) => ({
    ...source,
    resources: source.resources.map((item) =>
      item.blockId === 'wall' ? { ...item, digest: 'f'.repeat(64) } : item,
    ),
  }),
  'template-detail-adapter': (source) => ({
    ...source,
    resources: source.resources.map((item) =>
      item.blockId === 'detail' ? { ...item, adapterVersion: '2.0.0' } : item,
    ),
  }),
  'renderer-tool-version': (source) => ({ ...source, toolVersion: '0.1.0' }),
  'hidden-page-block-change': (source) =>
    mutatePage(source, 'P3', (selected) => ({
      ...selected,
      layout: {
        ...selected.layout,
        blocks: selected.layout.blocks.map((block) =>
          block.source === 'design' && block.instanceId === 'I3'
            ? { ...block, bindings: { content: { type: 'works', workIds: ['W1'] } } }
            : block,
        ),
      },
    })),
  'unreferenced-resource': (source) => ({
    ...source,
    resources: [...source.resources, unusedResource()],
  }),
  'artifact-inputs-projection': (source) => ({
    ...source,
    assets: source.assets.map((asset) =>
      asset.id === 'A4' ? { ...asset, title: 'unused alt', sha256: '9'.repeat(64) } : asset,
    ),
    resources: [...source.resources, unusedResource()],
  }),
  'snapshot-digest-global-view': (source) => ({
    ...source,
    assets: source.assets.map((asset) =>
      asset.id === 'A4' ? { ...asset, title: 'unused alt', sha256: '9'.repeat(64) } : asset,
    ),
    resources: [...source.resources, unusedResource()],
  }),
  'snapshot-freeze-immutability': (source) => source,
};

function locate(selected: PageV2): string {
  return selected.kind === 'detail-preset' ? 'W2' : selected.id;
}

function resolveAll(
  source: BlockSourceSnapshot,
  locale: string,
): ReadonlyMap<string, ReturnType<typeof resolvePageBlocks>> {
  const results = new Map<string, ReturnType<typeof resolvePageBlocks>>();
  for (const selected of source.pages) {
    const options =
      selected.kind === 'detail-preset'
        ? { ...review, locale, currentWorkId: 'W2' }
        : { ...review, locale };
    results.set(locate(selected), resolvePageBlocks(selected, source, options));
  }
  return results;
}

function expectationOf(scenario: Scenario, pageId: string, locale: string): PageExpectation {
  const found = scenario.pages.find(
    (candidate) => candidate.pageId === pageId && candidate.locale === locale,
  );
  if (found === undefined) throw new Error(`matrix ${scenario.id} misses ${pageId}/${locale}`);
  return found;
}

function runFreshnessScenario(scenario: Scenario): void {
  const base = freshSnapshot();
  const change = CHANGES[scenario.id];
  if (change === undefined) throw new Error(`no change registered for ${scenario.id}`);
  const changed = change(base);
  for (const locale of LOCALES) {
    const before = resolveAll(base, locale);
    const after = resolveAll(changed, locale);
    for (const pageId of PAGE_IDS) {
      const expectation = expectationOf(scenario, pageId, locale);
      const actual = computeBlockPageFreshness(
        before.get(pageId)!.dependencies,
        after.get(pageId)!.dependencies,
      );
      if (expectation.expected === 'fresh') {
        expect(actual, `${scenario.id} ${pageId}/${locale}`).toEqual({ state: 'fresh' });
      } else {
        expect(actual, `${scenario.id} ${pageId}/${locale}`).toEqual({
          state: 'stale',
          scopes: expectation.scopes,
        });
      }
    }
  }
}

function runArtifactInputsScenario(scenario: Scenario): void {
  const base = freshSnapshot();
  const change = CHANGES[scenario.id];
  if (change === undefined) throw new Error(`no change registered for ${scenario.id}`);
  const changed = change(base);
  const digestBefore = blockSnapshotDigest(base, hash);
  const digestAfter = blockSnapshotDigest(changed, hash);
  expect(digestAfter).not.toBe(digestBefore);
  for (const locale of LOCALES) {
    const before = resolveAll(base, locale);
    const after = resolveAll(changed, locale);
    for (const pageId of PAGE_IDS) {
      const result = before.get(pageId)!;
      const projected = blockPageArtifactInputs(result);
      expect(projected.inputs).toEqual(
        result.dependencies.entries.map(({ path, sha256 }) => ({ path, sha256 })),
      );
      expect(projected.inputDigest).toBe(result.dependencies.digest);
      expect(projected.inputScopes).toEqual(result.dependencies.fingerprints);
      expect(projected.inputs.map((entry) => entry.path)).toEqual(
        [...projected.inputs.map((entry) => entry.path)].sort(),
      );
      for (const entry of projected.inputs) {
        expect(entry.path).not.toMatch(/originals|[A-Z]:[\\/]|private-/u);
      }
      expect(after.get(pageId)!.dependencies.digest).toBe(result.dependencies.digest);
      expect(blockPageArtifactInputs(after.get(pageId)!)).toEqual(projected);
      expect(result.snapshotDigest).toBe(digestBefore);
      expect(after.get(pageId)!.snapshotDigest).toBe(digestAfter);
    }
  }
}

function runSnapshotDigestScenario(scenario: Scenario): void {
  const base = freshSnapshot();
  const change = CHANGES[scenario.id];
  if (change === undefined) throw new Error(`no change registered for ${scenario.id}`);
  const changed = change(base);
  const baseDigest = blockSnapshotDigest(base, hash);
  expect(blockSnapshotDigest(base, hash)).toBe(baseDigest);
  expect(blockSnapshotDigest(changed, hash)).not.toBe(baseDigest);
  const swapped = {
    ...base,
    resources: base.resources.map((item) => ({
      ...item,
      resolveParams: () => ({ ok: true as const, value: {} }),
    })),
  };
  expect(blockSnapshotDigest(swapped, hash)).toBe(baseDigest);
  for (const locale of LOCALES)
    for (const result of resolveAll(base, locale).values())
      expect(result.snapshotDigest).toBe(baseDigest);
}

function runSnapshotFreezeScenario(_scenario: Scenario): void {
  const source = freshSnapshot();
  const frozen = createBlockSourceSnapshot(source);
  expect(Object.isFrozen(frozen)).toBe(true);
  expect(Object.isFrozen(frozen.assets)).toBe(true);
  expect(Object.isFrozen(frozen.assets[0])).toBe(true);
  expect(Object.isFrozen(frozen.pages[0]?.layout)).toBe(true);
  expect(Object.isFrozen(frozen.project.navigation[0]?.label)).toBe(true);
  expect(Object.isFrozen(frozen.resources[0]?.files[0])).toBe(true);
  expect(frozen.resources[0]?.resolveParams({})).toEqual({ ok: true, value: {} });
  const before = new Map(
    [...resolveAll(frozen, 'zh')].map(([pageId, result]) => [pageId, result.dependencies.digest]),
  );
  source.assets[0]!.title = 'mutated after snapshot';
  source.pages[0]!.layout.blocks.push(instance(undefined, { instanceId: 'I7' }));
  const series = source.works.find((work) => work.kind === 'series');
  if (series === undefined || series.kind !== 'series') throw new Error('fixture shape');
  series.members.push('A4');
  source.project.navigation[0]!.label.zh = '改过的导航';
  for (const [pageId, result] of resolveAll(frozen, 'zh')) {
    expect(result.dependencies.digest).toBe(before.get(pageId));
  }
  const mutated = resolveAll(source, 'zh');
  expect(mutated.get('P1')!.dependencies.digest).not.toBe(before.get('P1'));
  expect(mutated.get('P4')!.dependencies.digest).not.toBe(before.get('P4'));
}

const declaredScenarios = matrix.scenarios.filter(
  (scenario) => scenario.test.startsWith(TEST_FILE) && scenario.status === 'asserted',
);

describe(DESCRIBE, () => {
  it('declares a unique, scope-legal matrix that maps one scenario to one executed case', () => {
    expect(matrix.schema).toBe(1);
    expect(matrix.layerValues).toEqual(['in-memory', 'disk-guard']);
    expect(matrix.scopeValues).toEqual(['content', 'project', 'templates', 'renderer', 'assets']);
    expect(matrix.pageIds).toEqual([...PAGE_IDS]);
    expect(matrix.locales).toEqual([...LOCALES]);
    const ids = [
      ...matrix.scenarios.map((scenario) => scenario.id),
      ...matrix.snapshotScenarios.map((scenario) => scenario.id),
      ...matrix.notApplicable.map((entry) => entry.id),
      ...matrix.notExecuted.map((entry) => entry.id),
    ];
    expect(new Set(ids).size).toBe(ids.length);
    for (const scenario of matrix.scenarios) {
      expect(scenario.status).toBe('asserted');
      expect(['in-memory', 'disk-guard']).toContain(scenario.verificationLayer);
      for (const scope of scenario.scope) expect(matrix.scopeValues).toContain(scope);
      expect(scenario.test).toBe(`${TEST_FILE} › ${DESCRIBE} › ${scenario.id}`);
      if (scenario.kind === 'freshness') {
        expect(scenario.pages).toHaveLength(PAGE_IDS.length * LOCALES.length);
        for (const expectation of scenario.pages) {
          expect(PAGE_IDS).toContain(expectation.pageId);
          expect(LOCALES).toContain(expectation.locale);
          expect(['fresh', 'stale']).toContain(expectation.expected);
          if (expectation.expected === 'fresh') expect(expectation.scopes).toEqual([]);
          else {
            expect(expectation.scopes.length).toBeGreaterThan(0);
            for (const scope of expectation.scopes) expect(matrix.scopeValues).toContain(scope);
          }
        }
        const seen = new Set(scenario.pages.map((item) => `${item.pageId}/${item.locale}`));
        expect(seen.size).toBe(PAGE_IDS.length * LOCALES.length);
      } else {
        expect(scenario.pages).toEqual([]);
      }
    }
    for (const entry of matrix.notApplicable) {
      expect(entry.status).toBe('not-applicable');
      expect(entry.reason.length).toBeGreaterThan(0);
    }
    for (const entry of matrix.notExecuted) {
      expect(entry.status).toBe('not-executed');
      expect(entry.reason.length).toBeGreaterThan(0);
    }
    const executed = new Set(Object.keys(CHANGES));
    expect(declaredScenarios.map((scenario) => scenario.id).sort()).toEqual([...executed].sort());
    expect(declaredScenarios).toHaveLength(Object.keys(CHANGES).length);
    expect(SUPPORT_SCENARIOS.every((id) => executed.has(id))).toBe(true);
  });

  it.each(declaredScenarios)('$id', (scenario) => {
    if (scenario.kind === 'freshness') runFreshnessScenario(scenario);
    else if (scenario.kind === 'artifact-inputs') runArtifactInputsScenario(scenario);
    else if (scenario.kind === 'snapshot-digest') runSnapshotDigestScenario(scenario);
    else runSnapshotFreezeScenario(scenario);
  });
});
