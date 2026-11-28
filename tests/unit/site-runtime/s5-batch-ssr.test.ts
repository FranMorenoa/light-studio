/**
 * W16 S5 性价比阶段子代理 A：85 项 review-only 声明的 SSR 级批量矩阵。
 *
 * 只读仓库：声明来自 `docs/dev/w16-s4-review-content.json`，资源来自 S3 适配产物，
 * 拒收元数据只来自 `docs/dev/w16-s3-batch-matrix.json`。内容夹具全在内存里，
 * 不写盘、不联网、不改 registry / family / 保护树。
 *
 * 断言走真实入口链 `resolvePageBlocks → createBlockPageView → renderBlockPage`，
 * 只覆盖 SSR 输出（内容标记、顺序、cover、实例命名空间、CSS、状态、生产拒绝），
 * 不重复 S4 的解析级断言，也不复制解析、摘要或准入逻辑。
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createBlockPageView, resolvePageBlocks } from '../../../packages/compose/src/index.js';
import type {
  Asset,
  Binding,
  BlockInstance,
  BlockSourceSnapshot,
  PageV2,
  ResolveBlockOptions,
  ResolvedPageBlocks,
  Work,
} from '../../../packages/core-schema/src/index.js';
import { renderBlockPage } from '../../../packages/site-runtime/src/index.js';
import type {
  BlockOutputFile,
  BlockRenderBundle,
} from '../../../packages/site-runtime/src/index.js';
import type {
  BlockReviewDeclaration,
  BlockReviewMarker,
} from '../../../packages/templates/src/block-review.js';

import { hash, instance, page, review, snapshot } from '../compose/block-helpers.js';
import {
  loadReviewContracts,
  loadReviewedBlocks,
  pageKindOf,
} from '../compose/s4-batch-support.js';
import type { ReviewedBlock } from '../compose/s4-batch-support.js';

const SUITE = 'S5 batch SSR review matrix';

interface S3Diagnostic {
  readonly code: string;
  readonly params: Readonly<Record<string, unknown>>;
}

interface S3Row {
  readonly blockId: string;
  readonly adaptationStatus: string;
  readonly adaptedPath: string | null;
  readonly diagnostic: readonly S3Diagnostic[];
}

interface S3Matrix {
  readonly totals: Readonly<Record<string, number>>;
  readonly blocks: readonly S3Row[];
}

const s3 = JSON.parse(
  await readFile(join(process.cwd(), 'docs/dev/w16-s3-batch-matrix.json'), 'utf8'),
) as S3Matrix;

const contracts: readonly BlockReviewDeclaration[] = [...(await loadReviewContracts())].sort(
  (left, right) => (left.blockId < right.blockId ? -1 : left.blockId > right.blockId ? 1 : 0),
);
const reviewed = await loadReviewedBlocks();

const worksContracts = contracts.filter((contract) => contract.inputs[0]?.type === 'works');
const contextContracts = contracts.filter((contract) => contract.inputs[0]?.type === 'context');
const indexedContracts = contracts.filter((contract) => contract.projection.mode === 'indexed');
const repeatContracts = contracts.filter((contract) => contract.projection.mode === 'repeat');

type ContractRow = [string, BlockReviewDeclaration];

const contractRows: ContractRow[] = contracts.map((contract) => [contract.blockId, contract]);
const worksRows: ContractRow[] = worksContracts.map((contract) => [contract.blockId, contract]);
const contextRows: ContractRow[] = contextContracts.map((contract) => [contract.blockId, contract]);
const indexedRows: ContractRow[] = indexedContracts.map((contract) => [contract.blockId, contract]);
const repeatRows: ContractRow[] = repeatContracts.map((contract) => [contract.blockId, contract]);

const ASSET_COUNT = 24;
const REPEAT_BASELINE_COUNT = 4;
const REPEAT_MULTI_COUNT = 3;

const ASSET_IDS = Array.from(
  { length: ASSET_COUNT },
  (_, index) => 'A' + String(index + 1).padStart(2, '0'),
);
const WORK_IDS = Array.from(
  { length: ASSET_COUNT },
  (_, index) => 'W' + String(index + 1).padStart(2, '0'),
);

const fixtureBase = snapshot();
const baseAsset = fixtureBase.assets[0]!;
const baseSingle = fixtureBase.works[0]!;
const baseSeries = fixtureBase.works[1]!;

/** 每个素材的 sha256 前缀就是它自己的序号，便于把“URL 顺序”稳定读成“照片顺序”。 */
function assetSha(index: number): string {
  return (index + 1).toString(16).padStart(2, '0').repeat(32);
}

function assetFixture(): Asset[] {
  return ASSET_IDS.map((id, index) => ({
    ...baseAsset,
    id,
    sha256: assetSha(index),
    title: 'alt ' + id,
    text: { zh: '文字' + id, en: 'text ' + id },
    originalPath: 'assets/originals/private-' + id + '.jpg',
  }));
}

function assetFiles(): Readonly<
  Record<
    string,
    readonly { path: string; format: 'webp'; w: number; bytes: number; sha256: string }[]
  >
> {
  return Object.fromEntries(
    ASSET_IDS.map((id, index) => [
      id,
      [
        {
          path: 'derived/' + id + '.webp',
          format: 'webp' as const,
          w: 100,
          bytes: 10,
          sha256: assetSha(index),
        },
      ],
    ]),
  );
}

function singleWorks(): Work[] {
  return WORK_IDS.map((id, index) => ({
    ...baseSingle,
    id,
    kind: 'single',
    assetId: ASSET_IDS[index]!,
    withdrawn: false,
    title: 'work ' + id,
    text: { zh: '作品' + id, en: 'work ' + id },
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
    title: 'series ' + id,
    text: { zh: '组照' + id, en: 'series ' + id },
  };
}

/** 单图作品 Wnn 固定使用 Ann，便于把“作品顺序”直接映射成“照片顺序”。 */
function singlePhoto(workId: string): string {
  return 'A' + workId.slice(1);
}

/** 与 id 顺序不同的一列作品，证明渲染顺序来自绑定而不是作品索引。 */
function workIdsFor(count: number): string[] {
  return Array.from({ length: count }, (_, index) => WORK_IDS[(index * 5 + 3) % WORK_IDS.length]!);
}

/** 成员顺序刻意与 id 顺序不同；count>1 时至少交换前两张。 */
function membersFor(count: number, offset = 0): string[] {
  const ids = ASSET_IDS.slice(offset, offset + count);
  if (ids.length !== count) throw new Error('asset pool exhausted');
  return count > 1 ? [ids[1]!, ids[0]!, ...ids.slice(2)] : [...ids];
}

/**
 * 产物里的图片 URL 形状来自 build-output 的现有约定：`assets/<sha256 前 12>-<w>.<format>`，
 * 再经 `blockHref` 加上 `/photos` 的 basePath。这里用它反向读出渲染顺序。
 */
function photoUrl(assetId: string): string {
  const index = ASSET_IDS.indexOf(assetId);
  if (index < 0) throw new Error('unknown fixture asset ' + assetId);
  return '/photos/assets/' + assetSha(index).slice(0, 12) + '-100.webp';
}

interface ItemView {
  readonly url: string;
  readonly alt: string;
  readonly title: string;
}

function worksItems(workIds: readonly string[]): ItemView[] {
  return workIds.map((workId) => {
    const assetId = singlePhoto(workId);
    return { url: photoUrl(assetId), alt: 'alt ' + assetId, title: 'work ' + workId };
  });
}

function memberItems(members: readonly string[], seriesTitle: string): ItemView[] {
  return members.map((assetId) => ({
    url: photoUrl(assetId),
    alt: 'alt ' + assetId,
    title: seriesTitle,
  }));
}

function reviewedEntry(blockId: string): ReviewedBlock {
  const entry = reviewed.get(blockId);
  if (entry === undefined) throw new Error('missing reviewed block ' + blockId);
  return entry;
}

function inputNameOf(resource: ReviewedBlock['resource']): string {
  const name = resource.inputs[0]?.name;
  if (name === undefined)
    throw new Error('review block ' + resource.blockId + ' declares no input');
  return name;
}

type DesignBlock = Extract<BlockInstance, { source: 'design' }>;

function designBlock(
  resource: ReviewedBlock['resource'],
  binding: Binding,
  instanceId: string,
): DesignBlock {
  return instance(binding, {
    instanceId,
    blockId: resource.blockId,
    blockVersion: resource.blockVersion,
    variantId: resource.variantId,
    bindings: { [inputNameOf(resource)]: binding },
  });
}

function blockPage(
  resource: ReviewedBlock['resource'],
  blocks: BlockInstance[],
  id = 'P1',
): PageV2 {
  return { ...page(blocks, id), kind: pageKindOf(resource) };
}

function pageSnapshot(
  resource: ReviewedBlock['resource'],
  content: { readonly pages: readonly PageV2[]; readonly works?: readonly Work[] },
): BlockSourceSnapshot {
  const base = snapshot([...content.pages]);
  return {
    ...base,
    pages: content.pages,
    assets: assetFixture(),
    assetFiles: assetFiles(),
    works: content.works ?? singleWorks(),
    collections: [],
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

interface Scenario {
  readonly selected: PageV2;
  readonly source: BlockSourceSnapshot;
  readonly options: ResolveBlockOptions;
  readonly items: readonly ItemView[];
  readonly count: number;
}

function worksScenario(resource: ReviewedBlock['resource'], workIds: readonly string[]): Scenario {
  const selected = blockPage(resource, [
    designBlock(resource, { type: 'works', workIds: [...workIds] }, 'I1'),
  ]);
  return {
    selected,
    source: pageSnapshot(resource, { pages: [selected] }),
    options: review,
    items: worksItems(workIds),
    count: workIds.length,
  };
}

function contextScenario(
  resource: ReviewedBlock['resource'],
  members: readonly string[],
  coverAssetId: string | null,
  instanceId = 'I1',
): Scenario {
  const work = seriesWork('S1', members, coverAssetId);
  const selected = blockPage(resource, [
    designBlock(resource, { type: 'current-work', fields: ['members'] }, instanceId),
  ]);
  return {
    selected,
    source: pageSnapshot(resource, { pages: [selected], works: [work] }),
    options: { ...review, currentWorkId: 'S1' },
    items: memberItems(members, work.title),
    count: members.length,
  };
}

function renderScenario(
  scenario: Scenario,
  entry: ReviewedBlock,
  options?: {
    readonly purpose?: 'review' | 'production';
    readonly bundles?: readonly BlockRenderBundle[];
  },
) {
  const purpose = options?.purpose ?? 'review';
  const resolvedOptions: ResolveBlockOptions =
    purpose === 'review' ? scenario.options : { ...scenario.options, purpose };
  const resolved = resolvePageBlocks(scenario.selected, scenario.source, resolvedOptions);
  const view = createBlockPageView(scenario.source, resolved);
  const bundles = options?.bundles ?? [{ resource: entry.resource, bundle: entry.bundle }];
  const rendered = renderBlockPage({ page: view, bundles, purpose, sha256Hex: hash });
  return { resolved, view, rendered };
}

function renderedValue(rendered: ReturnType<typeof renderBlockPage>) {
  expect(rendered.ok).toBe(true);
  if (!rendered.ok) throw new Error(JSON.stringify(rendered.diagnostics));
  return rendered.value;
}

function renderedHtml(rendered: ReturnType<typeof renderBlockPage>): string {
  return renderedValue(rendered).rendered.html;
}

function blockInput(resolved: ResolvedPageBlocks, index = 0) {
  const block = resolved.blocks[index];
  if (block === undefined) throw new Error('missing resolved block ' + String(index));
  return block;
}

function inputOf(resolved: ResolvedPageBlocks, resource: ReviewedBlock['resource'], index = 0) {
  const block = blockInput(resolved, index);
  const input = block.inputs[inputNameOf(resource)];
  if (input === undefined) throw new Error('missing resolved input');
  return input;
}

function diagnosticCodes(resolved: ResolvedPageBlocks): string[] {
  return resolved.diagnostics.map((item) => item.code);
}

function diagnosticParams(
  resolved: ResolvedPageBlocks,
  code: string,
): Readonly<Record<string, unknown>> | undefined {
  return resolved.diagnostics.find((item) => item.code === code)?.params;
}

function assetUrlsIn(html: string): string[] {
  return [...html.matchAll(/\/photos\/assets\/[0-9a-f]{12}-100\.webp/g)].map((match) => match[0]);
}

/** 按适配 HTML 里标记的文档顺序，逐项算出应当出现在 SSR 输出里的图片与文本值。 */
function markerExpectation(
  markers: readonly BlockReviewMarker[],
  items: readonly ItemView[],
  mode: BlockReviewDeclaration['projection']['mode'],
): { readonly urls: string[]; readonly values: string[] } {
  const urls: string[] = [];
  const values: string[] = [];
  const record = (marker: BlockReviewMarker, item: ItemView, index: number): void => {
    switch (marker.field) {
      case 'image':
        urls.push(item.url);
        break;
      case 'alt':
        values.push(item.alt);
        break;
      case 'title':
        values.push(item.title);
        break;
      case 'counter':
        values.push(String(index + 1).padStart(2, '0'));
        break;
      case 'index':
        values.push(String(index + 1));
        break;
      default:
        break;
    }
  };
  if (mode === 'indexed') {
    for (const marker of markers) {
      if (marker.kind !== 'value') continue;
      const index = marker.index;
      const item = index === undefined ? undefined : items[index];
      if (index === undefined || item === undefined)
        throw new Error('indexed marker has no matching item');
      record(marker, item, index);
    }
  } else {
    for (let index = 0; index < items.length; index += 1)
      for (const marker of markers) {
        if (marker.kind !== 'value') continue;
        record(marker, items[index]!, index);
      }
  }
  return { urls, values };
}

function decodeCss(file: BlockOutputFile): string {
  return new TextDecoder().decode(file.bytes);
}

function assertInstanceMarkup(input: {
  readonly html: string;
  readonly resources: readonly BlockOutputFile[];
  readonly instanceId: string;
  readonly bundleHtml: string;
}): void {
  const renderedId = 'i-' + input.instanceId;
  expect(input.html).toContain(
    '<section id="block-' + input.instanceId + '" data-block-instance="' + input.instanceId + '">',
  );
  expect(input.html).toContain('data-psb-instance="' + renderedId + '"');
  // 适配时的临时命名空间不得漏进产物，标记也不得残留。
  expect(input.html).not.toContain('w16s3-');
  expect(input.html).not.toContain('{{');
  expect(input.html).not.toContain('}}');
  expect(input.html).not.toContain('originals');
  expect(input.html).not.toContain('private-');
  const blockStyle = input.resources
    .filter((file) => file.kind === 'style')
    .find((file) => decodeCss(file).includes('data-psb-instance="' + renderedId + '"'));
  expect(blockStyle, input.instanceId).toBeDefined();
  if (blockStyle === undefined) throw new Error('missing block css for ' + input.instanceId);
  const css = decodeCss(blockStyle);
  expect(css).not.toContain('w16s3-');
  expect(css).toContain('data-psb-instance="' + renderedId + '"');
  expect(css).toContain('--' + renderedId + '-');
  expect(input.html).toContain('<link rel="stylesheet" href="/photos/' + blockStyle.path + '">');
  const classMatch = /class="([^"]+)"/.exec(input.bundleHtml);
  if (classMatch !== null) expect(input.html).toContain(classMatch[1]!);
}

function assertTwoInstanceStyles(resources: readonly BlockOutputFile[]): void {
  const styles = resources.filter((file) => file.kind === 'style').map(decodeCss);
  const first = styles.filter((css) => css.includes('data-psb-instance="i-M1"'));
  const second = styles.filter((css) => css.includes('data-psb-instance="i-M2"'));
  expect(first.length).toBeGreaterThan(0);
  expect(second.length).toBeGreaterThan(0);
  // 两个实例各自一份 scoped CSS，互不共享同一个命名空间。
  expect(first.every((css) => !css.includes('data-psb-instance="i-M2"'))).toBe(true);
  expect(second.every((css) => !css.includes('data-psb-instance="i-M1"'))).toBe(true);
  for (const css of [...first, ...second]) expect(css).not.toContain('w16s3-');
}

function assertReviewOnlyProductionRefusal(scenario: Scenario, entry: ReviewedBlock): void {
  const production = renderScenario(scenario, entry, { purpose: 'production' });
  expect(production.resolved.contentReady, entry.contract.blockId).toBe(false);
  expect(production.resolved.publishable, entry.contract.blockId).toBe(false);
  const reasons = production.resolved.diagnostics
    .filter((item) => item.code === 'block.incompatible')
    .map((item) => item.params['reason']);
  expect(reasons, entry.contract.blockId).toContain('review-only');
  expect(production.rendered.ok, entry.contract.blockId).toBe(false);
  if (!production.rendered.ok)
    expect(
      production.rendered.diagnostics.some(
        (item) => item.code === 'block.incompatible' && item.params['reason'] === 'review-only',
      ),
      entry.contract.blockId,
    ).toBe(true);
}

function assertBaseline(contract: BlockReviewDeclaration): void {
  const entry = reviewedEntry(contract.blockId);
  const isContext = contract.inputs[0]?.type === 'context';
  const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
  const members = membersFor(count);
  const workIds = workIdsFor(count);
  const scenario = isContext
    ? contextScenario(entry.resource, members, count > 1 ? members[count - 1]! : null)
    : worksScenario(entry.resource, workIds);
  const { resolved, rendered } = renderScenario(scenario, entry);
  expect(resolved.diagnostics, contract.blockId).toEqual([]);
  expect(resolved.contentReady, contract.blockId).toBe(true);
  // review-only 资源永远不满足生产准入，即使页面内容本身 ready。
  expect(resolved.publishable, contract.blockId).toBe(false);
  expect(resolved.blocks, contract.blockId).toHaveLength(1);
  const block = blockInput(resolved);
  expect(block.state, contract.blockId).toBe('ready');
  const input = inputOf(resolved, entry.resource);
  expect(input.status, contract.blockId).toBe('ready');
  expect(input.count, contract.blockId).toBe(count);
  const html = renderedHtml(rendered);
  const expectation = markerExpectation(entry.markers, scenario.items, contract.projection.mode);
  expect(assetUrlsIn(html), contract.blockId).toEqual(expectation.urls);
  expect(expectation.urls.length, contract.blockId).toBeGreaterThan(0);
  for (const value of expectation.values)
    expect(html, contract.blockId + ' renders marker value ' + value).toContain(value);
  expect(html, contract.blockId).not.toContain('data-neutral-state');
  assertInstanceMarkup({
    html,
    resources: renderedValue(rendered).resources,
    instanceId: 'I1',
    bundleHtml: entry.bundle.html,
  });
  if (isContext) {
    const view = input.value as {
      members?: { images: readonly { assetId: string }[]; cover?: { assetId: string } | null };
    };
    expect(
      view.members?.images.map((image) => image.assetId),
      contract.blockId,
    ).toEqual([...members]);
    expect(view.members?.cover?.assetId, contract.blockId).toBe(
      count > 1 ? members[count - 1]! : members[0]!,
    );
  } else {
    const views = input.value as readonly {
      images: readonly { assetId: string }[];
      cover?: { assetId: string } | null;
    }[];
    expect(
      views.map((work) => work.cover?.assetId),
      contract.blockId,
    ).toEqual(workIds.map(singlePhoto));
    expect(
      views.map((work) => work.images.map((image) => image.assetId)),
      contract.blockId,
    ).toEqual(workIds.map((workId) => [singlePhoto(workId)]));
  }
  assertReviewOnlyProductionRefusal(scenario, entry);
}

describe(SUITE, () => {
  describe('matrix agreement', () => {
    it('keeps 85 review-only declarations consistent with S3 and isolates 16 rejections', () => {
      const adapted = s3.blocks.filter((row) => row.adaptationStatus === 'adapted');
      const rejected = s3.blocks.filter((row) => row.adaptationStatus === 'adaptation-rejected');
      expect(s3.blocks).toHaveLength(101);
      expect(adapted).toHaveLength(85);
      expect(rejected).toHaveLength(16);
      expect(s3.totals['total']).toBe(101);
      expect(s3.totals['adapted']).toBe(85);
      expect(s3.totals['rejected']).toBe(16);
      expect(s3.totals['productionApproved']).toBe(0);
      expect(s3.totals['productionQuarantined']).toBe(101);
      expect(adapted.every((row) => row.adaptedPath !== null)).toBe(true);
      expect(rejected.every((row) => row.adaptedPath === null)).toBe(true);

      const adaptedIds = adapted.map((row) => row.blockId).sort();
      const rejectedIds = rejected.map((row) => row.blockId).sort();
      expect(contracts.map((contract) => contract.blockId).sort()).toEqual(adaptedIds);
      expect(reviewed.size).toBe(85);

      // 63 indexed / 22 repeat、45 context / 40 works 由声明本身推导，不复制不存在的计数。
      expect(indexedContracts).toHaveLength(63);
      expect(repeatContracts).toHaveLength(22);
      expect(contextContracts).toHaveLength(45);
      expect(worksContracts).toHaveLength(40);
      expect(indexedContracts.length + repeatContracts.length).toBe(contracts.length);
      expect(contextContracts.length + worksContracts.length).toBe(contracts.length);

      // 16 个拒收块不得进入任何成功输入：不装载、不渲染、不出现在 85 个 adapted 里。
      const successfulIds = new Set(contracts.map((contract) => contract.blockId));
      for (const row of rejected) {
        expect(successfulIds.has(row.blockId), row.blockId).toBe(false);
        expect(reviewed.has(row.blockId), row.blockId).toBe(false);
        expect(row.diagnostic[0]?.code, row.blockId).toBe('block.adaptation_unsupported');
        expect(row.diagnostic[0]?.params['reason'], row.blockId).toBeDefined();
      }
      expect(rejectedIds.filter((id) => adaptedIds.includes(id))).toEqual([]);
      const rejectionKinds = rejected.map((row) => row.diagnostic[0]?.params['reason']);
      expect(rejectionKinds.filter((kind) => kind === 'html-reference')).toHaveLength(15);
      expect(rejectionKinds.filter((kind) => kind === 'selector-global')).toHaveLength(1);
    });
  });

  describe('baseline review SSR', () => {
    it.each(contractRows)('renders %s baseline review SSR', (_blockId, contract) => {
      assertBaseline(contract);
    });
  });

  describe('binding order', () => {
    it.each(worksRows)(
      'reverses %s works photo order when the binding is reversed',
      (_blockId, contract) => {
        const entry = reviewedEntry(contract.blockId);
        const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
        const forwardIds = workIdsFor(count);
        const reversedIds = [...forwardIds].reverse();
        const forwardScenario = worksScenario(entry.resource, forwardIds);
        const reversedScenario = worksScenario(entry.resource, reversedIds);
        const forward = renderScenario(forwardScenario, entry);
        const reversed = renderScenario(reversedScenario, entry);
        expect(forward.resolved.diagnostics, contract.blockId).toEqual([]);
        expect(reversed.resolved.diagnostics, contract.blockId).toEqual([]);
        const forwardUrls = assetUrlsIn(renderedHtml(forward.rendered));
        const reversedUrls = assetUrlsIn(renderedHtml(reversed.rendered));
        expect(forwardUrls, contract.blockId).toEqual(
          markerExpectation(entry.markers, forwardScenario.items, contract.projection.mode).urls,
        );
        expect(reversedUrls, contract.blockId).toEqual(
          markerExpectation(entry.markers, reversedScenario.items, contract.projection.mode).urls,
        );
        if (count > 1) {
          expect(reversedUrls, contract.blockId).not.toEqual(forwardUrls);
          // 作品级顺序整体反转（每个作品的图片标记块一起翻转）。
          const perItem = forwardUrls.length / count;
          expect(Number.isInteger(perItem), contract.blockId).toBe(true);
          const forwardItems = Array.from({ length: count }, (_, index) =>
            forwardUrls.slice(index * perItem, (index + 1) * perItem),
          );
          expect(reversedUrls, contract.blockId).toEqual(forwardItems.reverse().flat());
        }
      },
    );

    it.each(contextRows)(
      'reverses %s members photo order when the current work members are reversed',
      (_blockId, contract) => {
        const entry = reviewedEntry(contract.blockId);
        const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
        const forwardMembers = membersFor(count);
        const reversedMembers = [...forwardMembers].reverse();
        const coverAssetId = forwardMembers[0]!;
        const forwardScenario = contextScenario(entry.resource, forwardMembers, coverAssetId);
        const reversedScenario = contextScenario(entry.resource, reversedMembers, coverAssetId);
        const forward = renderScenario(forwardScenario, entry);
        const reversed = renderScenario(reversedScenario, entry);
        expect(forward.resolved.diagnostics, contract.blockId).toEqual([]);
        expect(reversed.resolved.diagnostics, contract.blockId).toEqual([]);
        const forwardUrls = assetUrlsIn(renderedHtml(forward.rendered));
        const reversedUrls = assetUrlsIn(renderedHtml(reversed.rendered));
        expect(forwardUrls, contract.blockId).toEqual(
          markerExpectation(entry.markers, forwardScenario.items, contract.projection.mode).urls,
        );
        expect(reversedUrls, contract.blockId).toEqual(
          markerExpectation(entry.markers, reversedScenario.items, contract.projection.mode).urls,
        );
        // cover 不受成员顺序影响：同一声明封面在正反两种绑定下都指向同一个素材。
        const forwardCover = (
          inputOf(forward.resolved, entry.resource).value as {
            members?: { cover?: { assetId: string } | null };
          }
        ).members?.cover?.assetId;
        const reversedCover = (
          inputOf(reversed.resolved, entry.resource).value as {
            members?: { cover?: { assetId: string } | null };
          }
        ).members?.cover?.assetId;
        expect(forwardCover, contract.blockId).toBe(coverAssetId);
        expect(reversedCover, contract.blockId).toBe(coverAssetId);
        if (count > 1) {
          expect(reversedUrls, contract.blockId).not.toEqual(forwardUrls);
          // 成员级顺序整体反转（每个成员的图片标记块一起翻转）。
          const perItem = forwardUrls.length / count;
          expect(Number.isInteger(perItem), contract.blockId).toBe(true);
          const forwardItems = Array.from({ length: count }, (_, index) =>
            forwardUrls.slice(index * perItem, (index + 1) * perItem),
          );
          expect(reversedUrls, contract.blockId).toEqual(forwardItems.reverse().flat());
        }
      },
    );

    it.each(worksRows)(
      'renders %s declared series cover instead of the first member',
      (_blockId, contract) => {
        const entry = reviewedEntry(contract.blockId);
        const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
        const series = seriesWork('S1', ['A05', 'A06'], 'A06');
        const singles = workIdsFor(Math.max(0, count - 1));
        const workIds = ['S1', ...singles];
        const selected = blockPage(entry.resource, [
          designBlock(entry.resource, { type: 'works', workIds }, 'I1'),
        ]);
        const source = pageSnapshot(entry.resource, {
          pages: [selected],
          works: [series, ...singleWorks()],
        });
        const scenario: Scenario = {
          selected,
          source,
          options: review,
          items: [
            { url: photoUrl('A06'), alt: 'alt A06', title: 'series S1' },
            ...worksItems(singles),
          ],
          count: workIds.length,
        };
        const { resolved, rendered } = renderScenario(scenario, entry);
        expect(resolved.diagnostics, contract.blockId).toEqual([]);
        expect(resolved.contentReady, contract.blockId).toBe(true);
        const html = renderedHtml(rendered);
        const urls = assetUrlsIn(html);
        expect(urls, contract.blockId).toEqual(
          markerExpectation(entry.markers, scenario.items, contract.projection.mode).urls,
        );
        const views = inputOf(resolved, entry.resource).value as readonly {
          id: string;
          images: readonly { assetId: string }[];
          cover?: { assetId: string } | null;
        }[];
        expect(views[0]?.id, contract.blockId).toBe('S1');
        expect(views[0]?.cover?.assetId, contract.blockId).toBe('A06');
        expect(
          views[0]?.images.map((image) => image.assetId),
          contract.blockId,
        ).toEqual(['A06']);
        if (count > 1) expect(views[0]?.cover?.assetId, contract.blockId).not.toBe('A05');
      },
    );
  });

  describe('repeated instances', () => {
    it.each(worksRows)(
      'isolates two %s instances with different works bindings',
      (_blockId, contract) => {
        const entry = reviewedEntry(contract.blockId);
        const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
        const firstIds = workIdsFor(count);
        const secondIds =
          count > 1
            ? [...firstIds].reverse()
            : [WORK_IDS[(WORK_IDS.indexOf(firstIds[0]!) + 1) % WORK_IDS.length]!];
        const selected = blockPage(entry.resource, [
          designBlock(entry.resource, { type: 'works', workIds: firstIds }, 'M1'),
          designBlock(entry.resource, { type: 'works', workIds: secondIds }, 'M2'),
        ]);
        const source = pageSnapshot(entry.resource, { pages: [selected] });
        const firstScenario: Scenario = {
          selected,
          source,
          options: review,
          items: worksItems(firstIds),
          count: firstIds.length,
        };
        const { resolved, rendered } = renderScenario(firstScenario, entry);
        expect(resolved.diagnostics, contract.blockId).toEqual([]);
        expect(resolved.contentReady, contract.blockId).toBe(true);
        expect(
          resolved.blocks.map((block) => block.instanceId),
          contract.blockId,
        ).toEqual(['M1', 'M2']);
        expect(inputOf(resolved, entry.resource, 0).status, contract.blockId).toBe('ready');
        expect(inputOf(resolved, entry.resource, 1).status, contract.blockId).toBe('ready');
        const html = renderedHtml(rendered);
        const firstSection = sectionHtml(html, 'M1', 'M2');
        const secondSection = sectionHtml(html, 'M2', undefined);
        const firstUrls = assetUrlsIn(firstSection);
        const secondUrls = assetUrlsIn(secondSection);
        expect(firstUrls, contract.blockId + ' M1').toEqual(
          markerExpectation(entry.markers, worksItems(firstIds), contract.projection.mode).urls,
        );
        expect(secondUrls, contract.blockId + ' M2').toEqual(
          markerExpectation(entry.markers, worksItems(secondIds), contract.projection.mode).urls,
        );
        expect(firstUrls, contract.blockId).not.toEqual(secondUrls);
        expect(firstSection).toContain('data-psb-instance="i-M1"');
        expect(firstSection).not.toContain('data-psb-instance="i-M2"');
        expect(secondSection).toContain('data-psb-instance="i-M2"');
        expect(secondSection).not.toContain('data-psb-instance="i-M1"');
        const instances = blockInstanceIds(html);
        expect(instances, contract.blockId).toEqual(['M1', 'M2']);
        expect(new Set(instances).size, contract.blockId).toBe(2);
        expect(blockNamespaces(html), contract.blockId).toEqual(['i-M1', 'i-M2']);
        assertTwoInstanceStyles(renderedValue(rendered).resources);
        assertReviewOnlyProductionRefusal(firstScenario, entry);
      },
    );

    it.each(contextRows)(
      'renders two %s instances sharing one current work context',
      (_blockId, contract) => {
        const entry = reviewedEntry(contract.blockId);
        const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
        const members = membersFor(count);
        const selected = blockPage(entry.resource, [
          designBlock(entry.resource, { type: 'current-work', fields: ['members'] }, 'M1'),
          designBlock(entry.resource, { type: 'current-work', fields: ['members'] }, 'M2'),
        ]);
        const work = seriesWork('S1', members, count > 1 ? members[count - 1]! : null);
        const source = pageSnapshot(entry.resource, { pages: [selected], works: [work] });
        const scenario: Scenario = {
          selected,
          source,
          options: { ...review, currentWorkId: 'S1' },
          items: memberItems(members, work.title),
          count: members.length,
        };
        const { resolved, rendered } = renderScenario(scenario, entry);
        expect(resolved.diagnostics, contract.blockId).toEqual([]);
        expect(
          resolved.blocks.map((block) => block.instanceId),
          contract.blockId,
        ).toEqual(['M1', 'M2']);
        expect(inputOf(resolved, entry.resource, 0).status, contract.blockId).toBe('ready');
        expect(inputOf(resolved, entry.resource, 1).status, contract.blockId).toBe('ready');
        const html = renderedHtml(rendered);
        const firstUrls = assetUrlsIn(sectionHtml(html, 'M1', 'M2'));
        const secondUrls = assetUrlsIn(sectionHtml(html, 'M2', undefined));
        // 契约只允许 current-work/members，同一页两个实例拿到同一上下文（内容差异 notApplicable）。
        expect(firstUrls, contract.blockId).toEqual(
          markerExpectation(entry.markers, scenario.items, contract.projection.mode).urls,
        );
        expect(secondUrls, contract.blockId).toEqual(firstUrls);
        expect(firstUrls.length, contract.blockId).toBeGreaterThan(0);
        expect(sectionHtml(html, 'M1', 'M2')).not.toContain('data-psb-instance="i-M2"');
        expect(sectionHtml(html, 'M2', undefined)).not.toContain('data-psb-instance="i-M1"');
        const instances = blockInstanceIds(html);
        expect(instances, contract.blockId).toEqual(['M1', 'M2']);
        expect(new Set(instances).size, contract.blockId).toBe(2);
        expect(blockNamespaces(html), contract.blockId).toEqual(['i-M1', 'i-M2']);
        assertTwoInstanceStyles(renderedValue(rendered).resources);
        assertReviewOnlyProductionRefusal(scenario, entry);
      },
    );
  });

  describe('binding boundaries', () => {
    it.each(indexedRows)(
      'applies %s indexed shortfall and overflow semantics',
      (_blockId, contract) => {
        const entry = reviewedEntry(contract.blockId);
        const isContext = contract.inputs[0]?.type === 'context';
        const imageCount = contract.projection.imageCount;
        if (imageCount === undefined) throw new Error('indexed contract without imageCount');
        const makeScenario = (count: number): Scenario =>
          isContext
            ? contextScenario(
                entry.resource,
                membersFor(count),
                count > 1 ? membersFor(count)[count - 1]! : null,
              )
            : worksScenario(entry.resource, workIdsFor(count));

        const shortCount = imageCount - 1;
        const short = makeScenario(shortCount);
        const shortRender = renderScenario(short, entry);
        const shortBlock = blockInput(shortRender.resolved);
        const shortInput = inputOf(shortRender.resolved, entry.resource);
        expect(shortInput.count, contract.blockId).toBe(shortCount);
        if (shortCount === 0) {
          // imageCount=1 时 count-1 先命中 empty：warning、page 仍 contentReady、渲染中性空态。
          expect(shortInput.status, contract.blockId).toBe('empty');
          expect(shortBlock.state, contract.blockId).toBe('neutral-empty');
          expect(shortRender.resolved.contentReady, contract.blockId).toBe(true);
          expect(diagnosticCodes(shortRender.resolved), contract.blockId).toEqual(['block.empty']);
          expect(
            diagnosticParams(shortRender.resolved, 'block.empty')?.['mode'],
            contract.blockId,
          ).toBe('neutral-empty');
          const html = renderedHtml(shortRender.rendered);
          expect(html, contract.blockId).toContain('data-neutral-state="empty"');
          expect(assetUrlsIn(html), contract.blockId).toEqual([]);
        } else {
          expect(shortInput.status, contract.blockId).toBe('insufficient');
          expect(shortBlock.state, contract.blockId).toBe('blocked');
          expect(shortRender.resolved.contentReady, contract.blockId).toBe(false);
          expect(diagnosticCodes(shortRender.resolved), contract.blockId).toContain(
            'block.content_insufficient',
          );
          expect(
            diagnosticParams(shortRender.resolved, 'block.content_insufficient'),
            contract.blockId,
          ).toEqual(expect.objectContaining({ actual: shortCount, min: imageCount }));
          const html = renderedHtml(shortRender.rendered);
          // 未确认的 insufficient 走 blocked → invalid 中性态（insufficient 中性态需确认摘要）。
          expect(html, contract.blockId).toContain('data-neutral-state="invalid"');
          expect(assetUrlsIn(html), contract.blockId).toEqual([]);
        }
        assertReviewOnlyProductionRefusal(short, entry);

        const overCount = imageCount + 1;
        const over = makeScenario(overCount);
        const overRender = renderScenario(over, entry);
        const overBlock = blockInput(overRender.resolved);
        const overInput = inputOf(overRender.resolved, entry.resource);
        expect(overInput.count, contract.blockId).toBe(overCount);
        expect(overInput.status, contract.blockId).toBe('overflow');
        expect(overBlock.state, contract.blockId).toBe('blocked');
        expect(overRender.resolved.contentReady, contract.blockId).toBe(false);
        expect(diagnosticCodes(overRender.resolved), contract.blockId).toContain('block.overflow');
        expect(diagnosticParams(overRender.resolved, 'block.overflow'), contract.blockId).toEqual(
          expect.objectContaining({ actual: overCount, max: imageCount }),
        );
        const overHtml = renderedHtml(overRender.rendered);
        expect(overHtml, contract.blockId).toContain('data-neutral-state="invalid"');
        expect(assetUrlsIn(overHtml), contract.blockId).toEqual([]);
        assertReviewOnlyProductionRefusal(over, entry);
      },
    );

    it.each(repeatRows)(
      'renders %s repeat empty, single and multi bindings',
      (_blockId, contract) => {
        const entry = reviewedEntry(contract.blockId);
        const isContext = contract.inputs[0]?.type === 'context';
        const makeScenario = (count: number): Scenario =>
          isContext
            ? contextScenario(
                entry.resource,
                membersFor(count),
                count > 1 ? membersFor(count)[count - 1]! : null,
              )
            : worksScenario(entry.resource, workIdsFor(count));

        const empty = makeScenario(0);
        const emptyRender = renderScenario(empty, entry);
        const emptyBlock = blockInput(emptyRender.resolved);
        const emptyInput = inputOf(emptyRender.resolved, entry.resource);
        expect(emptyInput.count, contract.blockId).toBe(0);
        expect(emptyInput.status, contract.blockId).toBe('empty');
        expect(emptyBlock.state, contract.blockId).toBe('neutral-empty');
        expect(emptyRender.resolved.contentReady, contract.blockId).toBe(true);
        expect(diagnosticCodes(emptyRender.resolved), contract.blockId).toEqual(['block.empty']);
        expect(
          diagnosticParams(emptyRender.resolved, 'block.empty')?.['mode'],
          contract.blockId,
        ).toBe('neutral-empty');
        const emptyHtml = renderedHtml(emptyRender.rendered);
        expect(emptyHtml, contract.blockId).toContain('data-neutral-state="empty"');
        expect(assetUrlsIn(emptyHtml), contract.blockId).toEqual([]);
        expect(renderedValue(emptyRender.rendered).blocks, contract.blockId).toEqual([]);
        // 空循环不把 review 资源变成生产成功：真实入口在 production 下仍拒绝。
        assertReviewOnlyProductionRefusal(empty, entry);

        const single = makeScenario(1);
        const singleRender = renderScenario(single, entry);
        const singleInput = inputOf(singleRender.resolved, entry.resource);
        expect(singleInput.status, contract.blockId).toBe('ready');
        expect(singleInput.count, contract.blockId).toBe(1);
        expect(singleRender.resolved.diagnostics, contract.blockId).toEqual([]);
        expect(singleRender.resolved.contentReady, contract.blockId).toBe(true);
        const singleHtml = renderedHtml(singleRender.rendered);
        expect(assetUrlsIn(singleHtml), contract.blockId).toEqual(
          markerExpectation(entry.markers, single.items, contract.projection.mode).urls,
        );
        expect(singleHtml, contract.blockId).not.toContain('data-neutral-state');
        assertReviewOnlyProductionRefusal(single, entry);

        const multi = makeScenario(REPEAT_MULTI_COUNT);
        const multiRender = renderScenario(multi, entry);
        const multiInput = inputOf(multiRender.resolved, entry.resource);
        expect(multiInput.status, contract.blockId).toBe('ready');
        expect(multiInput.count, contract.blockId).toBe(REPEAT_MULTI_COUNT);
        expect(multiRender.resolved.diagnostics, contract.blockId).toEqual([]);
        const multiHtml = renderedHtml(multiRender.rendered);
        expect(assetUrlsIn(multiHtml), contract.blockId).toEqual(
          markerExpectation(entry.markers, multi.items, contract.projection.mode).urls,
        );
        expect(assetUrlsIn(multiHtml).length, contract.blockId).toBeGreaterThan(
          assetUrlsIn(singleHtml).length,
        );
        assertReviewOnlyProductionRefusal(multi, entry);
      },
    );
  });

  describe('missing or invalid resources', () => {
    const samples = [
      contracts.find(
        (contract) =>
          contract.projection.mode === 'indexed' && contract.inputs[0]?.type === 'works',
      ),
      contracts.find(
        (contract) =>
          contract.projection.mode === 'indexed' && contract.inputs[0]?.type === 'context',
      ),
      contracts.find(
        (contract) => contract.projection.mode === 'repeat' && contract.inputs[0]?.type === 'works',
      ),
      contracts.find(
        (contract) =>
          contract.projection.mode === 'repeat' && contract.inputs[0]?.type === 'context',
      ),
    ].filter((contract): contract is BlockReviewDeclaration => contract !== undefined);

    it('keeps review output invalid and never production success when asset files are missing', () => {
      expect(samples).toHaveLength(4);
      for (const contract of samples) {
        const entry = reviewedEntry(contract.blockId);
        const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
        const isContext = contract.inputs[0]?.type === 'context';
        const members = membersFor(count);
        const scenario = isContext
          ? contextScenario(entry.resource, members, count > 1 ? members[count - 1]! : null)
          : worksScenario(entry.resource, workIdsFor(count));
        const source: BlockSourceSnapshot = { ...scenario.source, assetFiles: {} };
        const target: Scenario = { ...scenario, source };
        const { resolved, rendered } = renderScenario(target, entry);
        expect(resolved.diagnostics, contract.blockId).toEqual([]);
        expect(resolved.contentReady, contract.blockId).toBe(true);
        const value = renderedValue(rendered);
        expect(value.blocks, contract.blockId).toEqual([]);
        expect(value.imagePaths, contract.blockId).toEqual([]);
        expect(value.rendered.html, contract.blockId).toContain('data-neutral-state="invalid"');
        expect(assetUrlsIn(value.rendered.html), contract.blockId).toEqual([]);
        expect(value.rendered.html, contract.blockId).not.toContain('private-');
        assertReviewOnlyProductionRefusal(target, entry);
      }
    });

    it('keeps review output invalid and never production success when no bundle matches', () => {
      expect(samples).toHaveLength(4);
      for (const contract of samples) {
        const entry = reviewedEntry(contract.blockId);
        const count = contract.projection.imageCount ?? REPEAT_BASELINE_COUNT;
        const isContext = contract.inputs[0]?.type === 'context';
        const members = membersFor(count);
        const scenario = isContext
          ? contextScenario(entry.resource, members, count > 1 ? members[count - 1]! : null)
          : worksScenario(entry.resource, workIdsFor(count));
        const { resolved, rendered } = renderScenario(scenario, entry, { bundles: [] });
        expect(resolved.diagnostics, contract.blockId).toEqual([]);
        expect(resolved.contentReady, contract.blockId).toBe(true);
        const value = renderedValue(rendered);
        expect(value.blocks, contract.blockId).toEqual([]);
        expect(value.rendered.html, contract.blockId).toContain('data-neutral-state="invalid"');
        expect(assetUrlsIn(value.rendered.html), contract.blockId).toEqual([]);
        assertReviewOnlyProductionRefusal(scenario, entry);
      }
    });
  });
});

function blockInstanceIds(html: string): string[] {
  return [...html.matchAll(/data-block-instance="([^"]+)"/g)].map((match) => match[1]!);
}

function blockNamespaces(html: string): string[] {
  return [
    ...new Set([...html.matchAll(/data-psb-instance="(i-[^"]+)"/g)].map((match) => match[1]!)),
  ].sort();
}

function sectionHtml(html: string, instanceId: string, nextInstanceId: string | undefined): string {
  const marker = '<section id="block-' + instanceId + '" data-block-instance="' + instanceId + '">';
  const start = html.indexOf(marker);
  if (start < 0) throw new Error('missing block section ' + instanceId);
  if (nextInstanceId !== undefined) {
    const nextMarker =
      '<section id="block-' + nextInstanceId + '" data-block-instance="' + nextInstanceId + '">';
    const end = html.indexOf(nextMarker, start);
    if (end < 0) throw new Error('missing next block section ' + nextInstanceId);
    return html.slice(start, end);
  }
  const end = html.indexOf('</main>', start);
  if (end < 0) throw new Error('missing main close after ' + instanceId);
  return html.slice(start, end);
}
