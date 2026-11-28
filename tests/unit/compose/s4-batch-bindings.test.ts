/**
 * W16 S4 性价比阶段分片 A：85 项 review-only 声明的实际内容组合验证。
 *
 * 只读仓库：声明来自 `docs/dev/w16-s4-review-content.json`，资源来自 S3 适配产物，
 * 预测值全部是内存夹具。断言只走 `resolvePageBlocks` 与既有 helper，
 * 不复制解析、摘要或准入逻辑，不修改任何资产、证据或实现文件。
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  createBlockSourceSnapshot,
  resolvePageBlocks,
} from '../../../packages/compose/src/index.js';
import type {
  Asset,
  Binding,
  BlockInstance,
  BlockResourceView,
  BlockSourceSnapshot,
  Collection,
  PageV2,
  ResolveBlockOptions,
  ResolvedBlockInput,
  ResolvedBlockWork,
  ResolvedPageBlocks,
  Work,
} from '../../../packages/core-schema/src/index.js';
import type { BlockReviewDeclaration } from '../../../packages/templates/src/block-review.js';

import { hash, instance, page, review, snapshot } from './block-helpers.js';
import { loadReviewContracts, loadReviewedBlocks, pageKindOf } from './s4-batch-support.js';

const root = process.cwd();

interface S3Row {
  readonly blockId: string;
  readonly adaptationStatus: string;
  readonly adaptedPath: string | null;
  readonly pageKinds: readonly string[];
  readonly diagnostic: readonly {
    readonly code: string;
    readonly params: Readonly<Record<string, unknown>>;
  }[];
}

interface S3Matrix {
  readonly totals: Readonly<Record<string, number>>;
  readonly blocks: readonly S3Row[];
}

type SceneName = 'baseline' | 'fixedVsFollow' | 'detailContext' | 'multiInstance';
type SceneStatus = 'covered' | 'not-applicable' | 'existing-coverage';

interface MatrixScene {
  readonly status: SceneStatus;
  readonly test?: string;
  readonly reason?: string;
}

interface MatrixBlock {
  readonly blockId: string;
  readonly mode: 'indexed' | 'repeat';
  readonly imageCount: number | null;
  readonly pageKinds: readonly string[];
  readonly inputName: string;
  readonly inputType: string;
  readonly scenes: Readonly<Record<SceneName, MatrixScene>>;
}

interface MatrixRejection {
  readonly blockId: string;
  readonly rejectionKind: string;
  readonly code: string;
}

interface BindingMatrix {
  readonly totals: {
    readonly total: number;
    readonly indexed: number;
    readonly repeat: number;
    readonly contextInputs: number;
    readonly worksInputs: number;
    readonly rejected: number;
    readonly rejectionKinds: Readonly<Record<string, number>>;
    readonly scenes: Readonly<Record<SceneName, number>>;
  };
  readonly rejected: readonly MatrixRejection[];
  readonly blocks: readonly MatrixBlock[];
}

const s3 = JSON.parse(
  await readFile(join(root, 'docs/dev/w16-s3-batch-matrix.json'), 'utf8'),
) as S3Matrix;
const matrix = JSON.parse(
  await readFile(join(root, 'docs/dev/w16-s4-binding-matrix.json'), 'utf8'),
) as BindingMatrix;
const contracts: readonly BlockReviewDeclaration[] = [...(await loadReviewContracts())].sort(
  (left, right) => (left.blockId < right.blockId ? -1 : left.blockId > right.blockId ? 1 : 0),
);
const reviewed = await loadReviewedBlocks();

const contractsById = new Map(contracts.map((contract) => [contract.blockId, contract]));
const detailContracts = contracts.filter((contract) => contract.inputs[0]?.type === 'context');
const worksContracts = contracts.filter((contract) => contract.inputs[0]?.type === 'works');
const indexedContracts = contracts.filter((contract) => contract.projection.mode === 'indexed');
const repeatContracts = contracts.filter((contract) => contract.projection.mode === 'repeat');

const TEST_FILE = 'tests/unit/compose/s4-batch-bindings.test.ts';
const SUITE = 'S4 batch content bindings';
const MATRIX_SUITE = 'binding matrix agreement';
const BASELINE_SUITE = 'baseline content resolution';
const COMBINED_SUITE = 'combined bindings';

const IT = {
  agreement:
    'keeps 85 adapted, 63 indexed, 22 repeat and 16 isolated rejections consistent with S3',
  records: 'lists one sorted matrix record per adapted block with declared scene statuses',
  indexedBaseline: 'resolves indexed $blockId with declared photo ids, count and order',
  repeatBaseline: 'resolves repeat $blockId with declared photo ids, count and order',
  fixedFollow: 'keeps fixed and follow bindings on the same ordered photos for $blockId',
  detailContext: 'isolates two current work contexts for $blockId',
  worksInstances: 'keeps two differently bound instances of $blockId independent on one page',
  detailInstances: 'keeps two different detail blocks ordered and independent for $blockId',
  detailRejectsWorks: 'rejects works bindings for detail block $blockId',
  worksRejectsDetail: 'rejects detail context bindings for non-detail block $blockId',
} as const;

const DETAIL_FIXED_FOLLOW_REASON =
  'detail-preset 输入契约为 context/members：works 与 collection 绑定按 input-type:items 拒绝（见 rejects works bindings for detail block 用例）';
const WORKS_DETAIL_REASON =
  '非详情资源的 pageKinds 不含 detail-preset，且契约为 works/cover：详情上下文绑定按 page-kind 与 input-type 拒绝（见 rejects detail context bindings 用例）';

const sceneTest = (suite: string, name: string): string =>
  `${TEST_FILE} › ${SUITE} › ${suite} › ${name}`;

/** repeat 契约没有声明 min/max，基线取一个稳定的非零数量。 */
const REPEAT_BASELINE_COUNT = 4;
const MEMBER_COUNT = 24;

const ASSET_IDS = Array.from(
  { length: MEMBER_COUNT },
  (_, index) => `A${String(index + 1).padStart(2, '0')}`,
);
const WORK_IDS = Array.from(
  { length: MEMBER_COUNT },
  (_, index) => `W${String(index + 1).padStart(2, '0')}`,
);

const fixtureBase = snapshot();
const baseAsset = fixtureBase.assets[0]!;
const baseSingle = fixtureBase.works[0]!;
const baseSeries = fixtureBase.works[1]!;

function assetFixture(): Asset[] {
  return ASSET_IDS.map((id) => ({
    ...baseAsset,
    id,
    sha256: hash(new TextEncoder().encode(`pixels ${id}`)),
    title: `alt ${id}`,
    text: { zh: `文字${id}`, en: `text ${id}` },
  }));
}

function singleWorks(): Work[] {
  return WORK_IDS.map((id, index) => ({
    ...baseSingle,
    id,
    kind: 'single',
    assetId: ASSET_IDS[index]!,
    withdrawn: false,
  }));
}

function seriesWork(id: string, members: readonly string[], coverAssetId: string | null): Work {
  return {
    ...baseSeries,
    id,
    kind: 'series',
    members: [...members],
    coverAssetId,
    sceneNotes: {},
    withdrawn: false,
  };
}

interface FixtureContent {
  readonly pages: readonly PageV2[];
  readonly works?: readonly Work[];
  readonly collections?: readonly Collection[];
}

function sourceSnapshot(resource: BlockResourceView, content: FixtureContent): BlockSourceSnapshot {
  const base = snapshot([...content.pages]);
  return {
    ...base,
    pages: content.pages,
    assets: assetFixture(),
    works: content.works ?? singleWorks(),
    collections: content.collections ?? [],
    resources: [resource],
    project: {
      ...base.project,
      site: {
        ...base.project.site,
        styleFamily: {
          id: resource.styleFamilyId,
          version: resource.familyVersion,
          digest: 'a'.repeat(64),
        },
      },
    },
  };
}

function reviewedContract(blockId: string) {
  const entry = reviewed.get(blockId);
  if (entry === undefined) throw new Error(`missing reviewed block ${blockId}`);
  return entry;
}

function inputNameOf(resource: BlockResourceView): string {
  const name = resource.inputs[0]?.name;
  if (name === undefined) throw new Error(`review block ${resource.blockId} declares no input`);
  return name;
}

function designBlock(
  resource: BlockResourceView,
  binding: Binding,
  instanceId: string,
): Extract<BlockInstance, { source: 'design' }> {
  return instance(binding, {
    instanceId,
    blockId: resource.blockId,
    blockVersion: resource.blockVersion,
    variantId: resource.variantId,
    bindings: { [inputNameOf(resource)]: binding },
  });
}

function blockPage(resource: BlockResourceView, blocks: BlockInstance[], id = 'P1'): PageV2 {
  return { ...page(blocks, id), kind: pageKindOf(resource) };
}

function inputOf(
  result: ResolvedPageBlocks,
  index: number,
  resource: BlockResourceView,
): ResolvedBlockInput {
  const block = result.blocks[index];
  if (block === undefined) throw new Error('missing resolved block');
  const input = block.inputs[inputNameOf(resource)];
  if (input === undefined) throw new Error('missing resolved input');
  return input;
}

function workViews(input: ResolvedBlockInput): readonly ResolvedBlockWork[] {
  if (!Array.isArray(input.value)) throw new Error('expected a resolved work array');
  return input.value as readonly ResolvedBlockWork[];
}

function currentWorkView(input: ResolvedBlockInput): ResolvedBlockWork {
  const value = input.value as { members?: ResolvedBlockWork } | null;
  if (value?.members === undefined) throw new Error('expected current work members');
  return value.members;
}

function photosOf(input: ResolvedBlockInput): string[] {
  if (!Array.isArray(input.value))
    return currentWorkView(input).images.map((image) => image.assetId);
  return workViews(input).flatMap((work) => work.images.map((image) => image.assetId));
}

function workIdsOf(input: ResolvedBlockInput): string[] {
  return workViews(input).map((work) => work.id);
}

/** 单图作品 Wnn 固定使用 Ann，便于把“作品顺序”直接映射成“照片顺序”。 */
function singlePhoto(workId: string): string {
  return `A${workId.slice(1)}`;
}

/** 与 id 顺序不同的一列作品，证明解析顺序来自绑定而不是资产/作品索引。 */
function workIdsFor(count: number): string[] {
  return Array.from({ length: count }, (_, index) => WORK_IDS[(index * 5 + 3) % WORK_IDS.length]!);
}

/** 成员顺序刻意与 id 顺序不同；count>1 时至少交换前两张。 */
function membersFor(count: number, offset: number): string[] {
  const ids = ASSET_IDS.slice(offset, offset + count);
  if (ids.length !== count) throw new Error('asset pool exhausted');
  return count > 1 ? [ids[1]!, ids[0]!, ...ids.slice(2)] : [...ids];
}

function expectedStatus(contract: BlockReviewDeclaration, count: number) {
  if (contract.projection.mode === 'repeat') return 'ready';
  const imageCount = contract.projection.imageCount ?? 0;
  if (count === imageCount) return 'ready';
  return count > imageCount ? 'overflow' : 'insufficient';
}

interface BaselineScenario {
  readonly selected: PageV2;
  readonly input: BlockSourceSnapshot;
  readonly options: ResolveBlockOptions;
  readonly photos: readonly string[];
  readonly count: number;
  readonly detail: boolean;
  readonly workIds: readonly string[];
}

function baselineScenario(
  contract: BlockReviewDeclaration,
  resource: BlockResourceView,
): BaselineScenario {
  const detail = contract.inputs[0]?.type === 'context';
  const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
  if (detail) {
    const members = membersFor(count, 0);
    const coverAssetId = count > 1 ? members[count - 1]! : null;
    const selected = blockPage(resource, [
      designBlock(resource, { type: 'current-work', fields: ['members'] }, 'I1'),
    ]);
    return {
      selected,
      input: sourceSnapshot(resource, {
        pages: [selected],
        works: [seriesWork('SW1', members, coverAssetId)],
      }),
      options: { ...review, currentWorkId: 'SW1' },
      photos: members,
      count,
      detail,
      workIds: ['SW1'],
    };
  }
  const workIds = workIdsFor(count);
  const selected = blockPage(resource, [
    designBlock(resource, { type: 'works', workIds: [...workIds] }, 'I1'),
  ]);
  return {
    selected,
    input: sourceSnapshot(resource, { pages: [selected] }),
    options: review,
    photos: workIds.map(singlePhoto),
    count,
    detail,
    workIds,
  };
}

function assertBaseline(contract: BlockReviewDeclaration): void {
  const entry = reviewedContract(contract.blockId);
  const scenario = baselineScenario(contract, entry.resource);
  const result = resolvePageBlocks(scenario.selected, scenario.input, scenario.options);
  expect(result.diagnostics, contract.blockId).toEqual([]);
  expect(result.contentReady, contract.blockId).toBe(true);
  const input = inputOf(result, 0, entry.resource);
  expect(input.status, contract.blockId).toBe('ready');
  expect(input.count, contract.blockId).toBe(scenario.count);
  const requirement = entry.resource.contentRequirements[inputNameOf(entry.resource)];
  expect(requirement, contract.blockId).toBeDefined();
  if (contract.projection.mode === 'indexed') {
    expect(requirement?.minItems, contract.blockId).toBe(contract.projection.imageCount);
    expect(requirement?.maxItems, contract.blockId).toBe(contract.projection.imageCount);
  } else {
    // 循环构图不猜 preferred：只消费声明的 min/preferred/max（这里三者都未声明）。
    expect(requirement?.minItems, contract.blockId).toBeUndefined();
    expect(requirement?.preferredItems, contract.blockId).toBeUndefined();
    expect(requirement?.maxItems, contract.blockId).toBeUndefined();
  }
  if (scenario.detail) {
    const view = currentWorkView(input);
    expect(view.id, contract.blockId).toBe('SW1');
    expect(
      view.images.map((image) => image.assetId),
      contract.blockId,
    ).toEqual([...scenario.photos]);
    const cover = scenario.count > 1 ? scenario.photos[scenario.count - 1] : scenario.photos[0];
    expect(view.cover?.assetId, contract.blockId).toBe(cover);
  } else {
    const views = workViews(input);
    expect(
      views.map((view) => view.id),
      contract.blockId,
    ).toEqual([...scenario.workIds]);
    expect(
      views.map((view) => view.images.map((image) => image.assetId)),
      contract.blockId,
    ).toEqual(scenario.photos.map((photo) => [photo]));
    expect(
      views.map((view) => view.cover?.assetId ?? null),
      contract.blockId,
    ).toEqual([...scenario.photos]);
  }
  expect(result.dependencies.assetIds, contract.blockId).toEqual(
    [...new Set(scenario.photos)].sort(),
  );
  if (contract.projection.mode === 'indexed')
    expect(scenario.count, contract.blockId).toBe(contract.projection.imageCount);
}

interface SceneFixture {
  readonly selected: PageV2;
  readonly input: BlockSourceSnapshot;
}

/**
 * 同一组有序作品分别通过 fixed works 与 follow collection 绑定：
 * 固定顺序、子合集开关、封面、撤下作品与重复成员都在同一张页面上比较。
 */
function worksCombinationScene(resource: BlockResourceView): SceneFixture {
  const works: Work[] = [
    ...singleWorks()
      .slice(0, 2)
      .map((work, index) => (index === 1 ? { ...work, withdrawn: true } : work)),
    seriesWork('SR1', ['A05', 'A06'], 'A06'),
    seriesWork('SR2', ['A07', 'A08'], null),
    seriesWork('SR3', ['A09', 'A10'], 'A09'),
  ];
  const collections: Collection[] = [
    {
      id: 'C1',
      parentId: null,
      name: 'root',
      order: 0,
      workIds: ['SR1', 'W01', 'SR2'],
      withdrawn: false,
    },
    {
      id: 'C2',
      parentId: 'C1',
      name: 'child',
      order: 0,
      workIds: ['SR2', 'SR3'],
      withdrawn: false,
    },
    { id: 'C3', parentId: null, name: 'retired', order: 1, workIds: ['W02'], withdrawn: false },
  ];
  const selected = blockPage(resource, [
    designBlock(resource, { type: 'works', workIds: ['SR1', 'W01', 'SR2'] }, 'A'),
    designBlock(
      resource,
      { type: 'collection', collectionId: 'C1', includeDescendants: false, selection: 'all' },
      'B',
    ),
    designBlock(
      resource,
      { type: 'collection', collectionId: 'C1', includeDescendants: true, selection: 'all' },
      'C',
    ),
    designBlock(resource, { type: 'works', workIds: ['SR1', 'W01', 'SR2', 'SR1'] }, 'D'),
    designBlock(resource, { type: 'works', workIds: ['W02'] }, 'E'),
    designBlock(
      resource,
      { type: 'collection', collectionId: 'C3', includeDescendants: false, selection: 'all' },
      'F',
    ),
  ]);
  return { selected, input: sourceSnapshot(resource, { pages: [selected], works, collections }) };
}

interface DetailContextFixture {
  readonly selected: PageV2;
  readonly input: BlockSourceSnapshot;
  readonly count: number;
  readonly firstMembers: readonly string[];
  readonly secondMembers: readonly string[];
}

function detailContextFixture(
  contract: BlockReviewDeclaration,
  resource: BlockResourceView,
): DetailContextFixture {
  const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
  const firstMembers = membersFor(count, 0);
  const secondMembers = membersFor(count, 8);
  const first = seriesWork('DW1', firstMembers, count > 1 ? firstMembers[count - 1]! : null);
  const second = seriesWork('DW2', secondMembers, null);
  const selected = blockPage(resource, [
    designBlock(resource, { type: 'current-work', fields: ['members'] }, 'I1'),
  ]);
  return {
    selected,
    input: createBlockSourceSnapshot(
      sourceSnapshot(resource, { pages: [selected], works: [first, second] }),
    ),
    count,
    firstMembers,
    secondMembers,
  };
}

function detailPartner(contract: BlockReviewDeclaration): BlockReviewDeclaration {
  const index = detailContracts.findIndex((item) => item.blockId === contract.blockId);
  if (index < 0) throw new Error('detail contract not found');
  return detailContracts[(index + 1) % detailContracts.length]!;
}

function expectedScenes(contract: BlockReviewDeclaration): Record<SceneName, MatrixScene> {
  const detail = contract.inputs[0]?.type === 'context';
  const baselineName =
    contract.projection.mode === 'indexed' ? IT.indexedBaseline : IT.repeatBaseline;
  return {
    baseline: { status: 'covered', test: sceneTest(BASELINE_SUITE, baselineName) },
    fixedVsFollow: detail
      ? { status: 'not-applicable', reason: DETAIL_FIXED_FOLLOW_REASON }
      : { status: 'covered', test: sceneTest(COMBINED_SUITE, IT.fixedFollow) },
    detailContext: detail
      ? { status: 'covered', test: sceneTest(COMBINED_SUITE, IT.detailContext) }
      : { status: 'not-applicable', reason: WORKS_DETAIL_REASON },
    multiInstance: {
      status: 'covered',
      test: sceneTest(COMBINED_SUITE, detail ? IT.detailInstances : IT.worksInstances),
    },
  };
}

describe(SUITE, () => {
  describe(MATRIX_SUITE, () => {
    it(IT.agreement, () => {
      const adapted = s3.blocks.filter((row) => row.adaptationStatus === 'adapted');
      const rejected = s3.blocks.filter((row) => row.adaptationStatus === 'adaptation-rejected');
      expect(adapted).toHaveLength(85);
      expect(rejected).toHaveLength(16);
      expect(s3.totals['total']).toBe(101);
      expect(s3.totals['adapted']).toBe(85);
      expect(s3.totals['rejected']).toBe(16);
      expect(adapted.every((row) => row.adaptedPath !== null)).toBe(true);
      expect(rejected.every((row) => row.adaptedPath === null)).toBe(true);

      const rejectionKinds = rejected.map((row) => row.diagnostic[0]?.params['reason']);
      expect(rejectionKinds.filter((kind) => kind === 'html-reference')).toHaveLength(15);
      expect(rejectionKinds.filter((kind) => kind === 'selector-global')).toHaveLength(1);
      expect(
        rejected.every((row) => row.diagnostic[0]?.code === 'block.adaptation_unsupported'),
      ).toBe(true);

      const adaptedIds = adapted.map((row) => row.blockId).sort();
      const rejectedIds = rejected.map((row) => row.blockId).sort();
      expect(contracts.map((contract) => contract.blockId).sort()).toEqual(adaptedIds);
      expect(rejectedIds.filter((id) => adaptedIds.includes(id))).toEqual([]);
      expect([...reviewed.keys()].sort()).toEqual(adaptedIds);
      expect(reviewed.size).toBe(85);

      // 16 个拒收 blockId 绝不进入成功解析输入：既不在声明里，也不在装载结果里。
      const successfulIds = new Set(contracts.map((contract) => contract.blockId));
      for (const id of rejectedIds) {
        expect(successfulIds.has(id), id).toBe(false);
        expect(reviewed.has(id), id).toBe(false);
      }

      expect(indexedContracts).toHaveLength(63);
      expect(repeatContracts).toHaveLength(22);
      expect(detailContracts).toHaveLength(45);
      expect(worksContracts).toHaveLength(40);

      const expectedTotals = {
        total: 85,
        indexed: 63,
        repeat: 22,
        contextInputs: 45,
        worksInputs: 40,
        rejected: 16,
        rejectionKinds: { 'html-reference': 15, 'selector-global': 1 },
        scenes: { baseline: 85, fixedVsFollow: 40, detailContext: 45, multiInstance: 85 },
      };
      expect(matrix.totals).toEqual(expectedTotals);
      expect(matrix.rejected.map((row) => row.blockId)).toEqual(rejectedIds);
      for (const row of matrix.rejected) {
        const source = rejected.find((item) => item.blockId === row.blockId)!;
        expect(row.rejectionKind).toBe(source.diagnostic[0]?.params['reason']);
        expect(row.code).toBe(source.diagnostic[0]?.code);
      }
    });

    it(IT.records, () => {
      expect(matrix.blocks.map((row) => row.blockId)).toEqual(
        contracts.map((contract) => contract.blockId),
      );
      expect(new Set(matrix.blocks.map((row) => row.blockId)).size).toBe(85);

      const sceneNames: readonly SceneName[] = [
        'baseline',
        'fixedVsFollow',
        'detailContext',
        'multiInstance',
      ];
      const covered: Record<SceneName, number> = {
        baseline: 0,
        fixedVsFollow: 0,
        detailContext: 0,
        multiInstance: 0,
      };
      for (const row of matrix.blocks) {
        const contract = contractsById.get(row.blockId);
        expect(contract, row.blockId).toBeDefined();
        if (contract === undefined) continue;
        const entry = reviewedContract(row.blockId);
        expect(row.mode, row.blockId).toBe(contract.projection.mode);
        expect(row.imageCount, row.blockId).toBe(contract.projection.imageCount ?? null);
        const s3Row = s3.blocks.find((item) => item.blockId === row.blockId);
        expect(s3Row, row.blockId).toBeDefined();
        expect(row.pageKinds, row.blockId).toEqual([...(s3Row?.pageKinds ?? [])]);
        expect(row.pageKinds, row.blockId).toEqual([...entry.resource.pageKinds]);
        expect(row.inputName, row.blockId).toBe(inputNameOf(entry.resource));
        expect(row.inputType, row.blockId).toBe(contract.inputs[0]?.type);
        expect(Object.keys(row.scenes).sort(), row.blockId).toEqual([...sceneNames].sort());
        expect(row.scenes, row.blockId).toEqual(expectedScenes(contract));
        for (const name of sceneNames) {
          const scene = row.scenes[name];
          expect(
            ['covered', 'not-applicable', 'existing-coverage'],
            `${row.blockId}/${name}`,
          ).toContain(scene.status);
          if (scene.status === 'covered') {
            covered[name] += 1;
            expect(scene.test, `${row.blockId}/${name}`).toBeDefined();
            expect(scene.test, `${row.blockId}/${name}`).toContain(TEST_FILE);
          } else {
            expect(scene.reason, `${row.blockId}/${name}`).toBeTruthy();
          }
        }
        // 适用性由声明本身推导，不靠矩阵自证。
        expect(row.scenes.fixedVsFollow.status, row.blockId).toBe(
          contract.inputs[0]?.type === 'works' ? 'covered' : 'not-applicable',
        );
        expect(row.scenes.detailContext.status, row.blockId).toBe(
          contract.inputs[0]?.type === 'context' ? 'covered' : 'not-applicable',
        );
      }
      expect(covered).toEqual(matrix.totals.scenes);
    });
  });

  describe(BASELINE_SUITE, () => {
    it.each(indexedContracts)(IT.indexedBaseline, (contract) => {
      assertBaseline(contract);
    });

    it.each(repeatContracts)(IT.repeatBaseline, (contract) => {
      assertBaseline(contract);
    });
  });

  describe(COMBINED_SUITE, () => {
    it.each(worksContracts)(IT.fixedFollow, (contract) => {
      const entry = reviewedContract(contract.blockId);
      const fixture = worksCombinationScene(entry.resource);
      const result = resolvePageBlocks(fixture.selected, fixture.input, review);
      expect(
        result.blocks.map((block) => block.instanceId),
        contract.blockId,
      ).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
      const at = (index: number) => inputOf(result, index, entry.resource);
      const photosAt = (index: number) => photosOf(at(index));

      expect(photosAt(0), contract.blockId).toEqual(['A06', 'A01', 'A07']);
      // fixed 与 follow：同一有序内容给出同一照片集合与顺序。
      expect(workIdsOf(at(1)), contract.blockId).toEqual(workIdsOf(at(0)));
      expect(photosAt(1), contract.blockId).toEqual(['A06', 'A01', 'A07']);
      expect(photosAt(1), contract.blockId).toEqual(photosAt(0));
      // 封面视图只取封面，不把未选中的成员带进来。
      expect(photosAt(0), contract.blockId).not.toContain('A05');
      expect(photosAt(0), contract.blockId).not.toContain('A08');
      // includeDescendants：子合集追加 SR3，重复的 SR2 被去重。
      expect(photosAt(2), contract.blockId).toEqual(['A06', 'A01', 'A07', 'A09']);
      expect(workIdsOf(at(2)), contract.blockId).toEqual(['SR1', 'W01', 'SR2', 'SR3']);
      // fixed 内重复的 workId 同样只消费一次。
      expect(photosAt(3), contract.blockId).toEqual(photosAt(0));
      expect(at(3).count, contract.blockId).toBe(3);
      // 撤下作品：fixed 与 follow 都不产生照片。
      expect(photosAt(4), contract.blockId).toEqual([]);
      expect(photosAt(5), contract.blockId).toEqual([]);
      expect(at(4).status, contract.blockId).toBe('empty');
      expect(at(5).status, contract.blockId).toBe('empty');

      // 封面取 coverAssetId，否则取 members[0]；封面视图不再展开成员。
      const fixedViews = workViews(at(0));
      expect(
        fixedViews[0]?.images.map((image) => image.assetId),
        contract.blockId,
      ).toEqual(['A06']);
      expect(fixedViews[0]?.cover?.assetId, contract.blockId).toBe('A06');
      expect(
        fixedViews[2]?.images.map((image) => image.assetId),
        contract.blockId,
      ).toEqual(['A07']);
      expect(fixedViews[2]?.cover?.assetId, contract.blockId).toBe('A07');

      // 每个实例自己的闭包；页级闭包是并集且有序去重。
      expect(at(0).dependencies.assetIds, contract.blockId).toEqual(['A01', 'A06', 'A07']);
      expect(at(2).dependencies.assetIds, contract.blockId).toEqual(['A01', 'A06', 'A07', 'A09']);
      expect(at(4).dependencies.assetIds, contract.blockId).toEqual([]);
      expect(at(5).dependencies.assetIds, contract.blockId).toEqual([]);
      expect(at(1).dependencies.collectionIds, contract.blockId).toEqual(['C1']);
      expect(at(2).dependencies.collectionIds, contract.blockId).toEqual(['C1', 'C2']);
      expect(result.dependencies.collectionIds, contract.blockId).toEqual(['C1', 'C2', 'C3']);
      expect(result.dependencies.assetIds, contract.blockId).toEqual(['A01', 'A06', 'A07', 'A09']);
    });

    it.each(detailContracts)(IT.detailContext, (contract) => {
      const entry = reviewedContract(contract.blockId);
      const fixture = detailContextFixture(contract, entry.resource);
      const first = resolvePageBlocks(fixture.selected, fixture.input, {
        ...review,
        currentWorkId: 'DW1',
      });
      const second = resolvePageBlocks(fixture.selected, fixture.input, {
        ...review,
        currentWorkId: 'DW2',
      });
      expect(first.diagnostics, contract.blockId).toEqual([]);
      expect(second.diagnostics, contract.blockId).toEqual([]);
      const firstInput = inputOf(first, 0, entry.resource);
      const secondInput = inputOf(second, 0, entry.resource);
      expect(firstInput.status, contract.blockId).toBe('ready');
      expect(secondInput.status, contract.blockId).toBe('ready');
      expect(firstInput.count, contract.blockId).toBe(fixture.count);
      expect(secondInput.count, contract.blockId).toBe(fixture.count);

      const firstView = currentWorkView(firstInput);
      const secondView = currentWorkView(secondInput);
      expect(firstView.id, contract.blockId).toBe('DW1');
      expect(secondView.id, contract.blockId).toBe('DW2');
      // 成员顺序来自作品本身，不重排。
      expect(
        firstView.images.map((image) => image.assetId),
        contract.blockId,
      ).toEqual(fixture.firstMembers);
      expect(
        secondView.images.map((image) => image.assetId),
        contract.blockId,
      ).toEqual(fixture.secondMembers);
      // 封面 vs 成员：封面可以是 members 里的非首张，也可以跟随首张。
      expect(firstView.cover?.assetId, contract.blockId).toBe(
        fixture.count > 1 ? fixture.firstMembers[fixture.count - 1] : fixture.firstMembers[0],
      );
      if (fixture.count > 1)
        expect(firstView.cover?.assetId, contract.blockId).not.toBe(fixture.firstMembers[0]);
      expect(secondView.cover?.assetId, contract.blockId).toBe(fixture.secondMembers[0]);

      // 上下文隔离：两个 currentWork 的照片不混入同一个详情闭包。
      expect(first.dependencies.assetIds, contract.blockId).toEqual(
        [...new Set(fixture.firstMembers)].sort(),
      );
      expect(second.dependencies.assetIds, contract.blockId).toEqual(
        [...new Set(fixture.secondMembers)].sort(),
      );
      expect(
        first.dependencies.assetIds.filter((id) => fixture.secondMembers.includes(id)),
        contract.blockId,
      ).toEqual([]);
      expect(
        second.dependencies.assetIds.filter((id) => fixture.firstMembers.includes(id)),
        contract.blockId,
      ).toEqual([]);
      expect(first.blocks[0]?.inputDigest, contract.blockId).not.toBe(
        second.blocks[0]?.inputDigest,
      );
    });

    it.each(worksContracts)(IT.worksInstances, (contract) => {
      const entry = reviewedContract(contract.blockId);
      const fixture = worksCombinationScene(entry.resource);
      const selected = blockPage(entry.resource, [
        designBlock(entry.resource, { type: 'works', workIds: ['SR3'] }, 'A'),
        designBlock(
          entry.resource,
          { type: 'collection', collectionId: 'C1', includeDescendants: false, selection: 'all' },
          'B',
        ),
      ]);
      const input = createBlockSourceSnapshot({
        ...fixture.input,
        pages: [selected],
      });
      const result = resolvePageBlocks(selected, input, review);
      expect(
        result.blocks.map((block) => block.instanceId),
        contract.blockId,
      ).toEqual(['A', 'B']);
      expect(
        result.blocks.map((block) => Object.keys(block.inputs)),
        contract.blockId,
      ).toEqual([['items'], ['items']]);
      const first = inputOf(result, 0, entry.resource);
      const second = inputOf(result, 1, entry.resource);
      // 同名 input 不串味：两个实例各自保留自己的绑定结果。
      expect(workIdsOf(first), contract.blockId).toEqual(['SR3']);
      expect(photosOf(first), contract.blockId).toEqual(['A09']);
      expect(workIdsOf(second), contract.blockId).toEqual(['SR1', 'W01', 'SR2']);
      expect(photosOf(second), contract.blockId).toEqual(['A06', 'A01', 'A07']);
      expect(first.count, contract.blockId).toBe(1);
      expect(second.count, contract.blockId).toBe(3);
      expect(result.blocks[0]?.inputDigest, contract.blockId).not.toBe(
        result.blocks[1]?.inputDigest,
      );
      // 闭包是并集，按资产 id 有序去重。
      expect(result.dependencies.assetIds, contract.blockId).toEqual(['A01', 'A06', 'A07', 'A09']);
    });

    it.each(detailContracts)(IT.detailInstances, (contract) => {
      const entry = reviewedContract(contract.blockId);
      const partner = detailPartner(contract);
      const partnerEntry = reviewedContract(partner.blockId);
      const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
      const members = membersFor(count, 16);
      const context = seriesWork(
        'CTX',
        members,
        members.length > 1 ? members[members.length - 1]! : null,
      );
      const selected = blockPage(entry.resource, [
        designBlock(entry.resource, { type: 'current-work', fields: ['members'] }, 'MX'),
        designBlock(partnerEntry.resource, { type: 'current-work', fields: ['members'] }, 'MY'),
      ]);
      const input: BlockSourceSnapshot = {
        ...sourceSnapshot(entry.resource, { pages: [selected], works: [context] }),
        resources: [entry.resource, partnerEntry.resource],
      };
      const result = resolvePageBlocks(selected, input, { ...review, currentWorkId: 'CTX' });
      expect(
        result.blocks.map((block) => block.instanceId),
        contract.blockId,
      ).toEqual(['MX', 'MY']);
      expect(
        result.blocks.map((block) => block.blockId),
        contract.blockId,
      ).toEqual([contract.blockId, partner.blockId]);
      // 实例顺序保持；每个实例按自己的 input 契约与数量要求判定状态。
      expect(inputOf(result, 0, entry.resource).status, contract.blockId).toBe(
        expectedStatus(contract, count),
      );
      expect(inputOf(result, 1, partnerEntry.resource).status, partner.blockId).toBe(
        expectedStatus(partner, count),
      );
      for (const [index, resource] of [
        [0, entry.resource],
        [1, partnerEntry.resource],
      ] as const) {
        const instanceInput = inputOf(result, index, resource);
        expect(instanceInput.count, contract.blockId).toBe(count);
        const view = currentWorkView(instanceInput);
        expect(view.id, contract.blockId).toBe('CTX');
        expect(
          view.images.map((image) => image.assetId),
          contract.blockId,
        ).toEqual(members);
      }
      expect(result.blocks[0]?.inputDigest, contract.blockId).not.toBe(
        result.blocks[1]?.inputDigest,
      );
      expect(result.dependencies.assetIds, contract.blockId).toEqual([...new Set(members)].sort());
    });

    it.each(detailContracts)(IT.detailRejectsWorks, (contract) => {
      const entry = reviewedContract(contract.blockId);
      const selected = blockPage(entry.resource, [
        designBlock(entry.resource, { type: 'works', workIds: ['W01'] }, 'I1'),
      ]);
      const result = resolvePageBlocks(
        selected,
        sourceSnapshot(entry.resource, { pages: [selected] }),
        review,
      );
      const reasons = result.diagnostics
        .filter((item) => item.code === 'block.incompatible')
        .map((item) => item.params['reason']);
      expect(reasons, contract.blockId).toContain('input-type:items');
    });

    it.each(worksContracts)(IT.worksRejectsDetail, (contract) => {
      const entry = reviewedContract(contract.blockId);
      const selected: PageV2 = {
        ...blockPage(entry.resource, [
          designBlock(entry.resource, { type: 'current-work', fields: ['members'] }, 'I1'),
        ]),
        kind: 'detail-preset',
      };
      const result = resolvePageBlocks(
        selected,
        sourceSnapshot(entry.resource, { pages: [selected] }),
        { ...review, currentWorkId: 'W01' },
      );
      const reasons = result.diagnostics
        .filter((item) => item.code === 'block.incompatible')
        .map((item) => item.params['reason']);
      expect(reasons, contract.blockId).toContain('page-kind');
      expect(reasons, contract.blockId).toContain('input-type:items');
    });
  });
});
