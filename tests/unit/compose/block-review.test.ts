import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { composeBlockPages, resolvePageBlocks } from '../../../packages/compose/src/index.js';
import type {
  Binding,
  BlockResourceView,
  BlockSourceSnapshot,
  Work,
} from '../../../packages/core-schema/src/index.js';
import { BlockManifestSchema } from '../../../packages/templates/src/index.js';
import type { BlockBundle } from '../../../packages/templates/src/index.js';
import {
  BlockReviewDeclarationSchema,
  reviewBlockResourceView,
} from '../../../packages/templates/src/block-review.js';
import type {
  BlockReviewDeclaration,
  BlockReviewEvidence,
} from '../../../packages/templates/src/block-review.js';
import { hash, instance, page, review, snapshot } from './block-helpers.js';

const root = process.cwd();
const declarations = (
  JSON.parse(await readFile(join(root, 'docs/dev/w16-s4-review-content.json'), 'utf8')) as {
    blocks: unknown[];
  }
).blocks.map((item) => BlockReviewDeclarationSchema.parse(item));

async function loadReview(contract: BlockReviewDeclaration) {
  const source = join(root, 'apps/site-runtime/design-exports', contract.blockId);
  const adapted = join(root, 'apps/site-runtime/block-adapted', contract.blockId);
  const [draft, sourceHtml, sourceCss, archiveManifest, adaptation, html, css] = await Promise.all([
    readFile(join(root, 'apps/site-runtime/block-drafts', contract.blockId, 'block.json')),
    readFile(join(source, 'index.html')),
    readFile(join(source, 'style.css')),
    readFile(join(source, 'block.json')),
    readFile(join(adapted, 'adaptation.json')),
    readFile(join(adapted, 'index.html'), 'utf8'),
    readFile(join(adapted, 'style.css'), 'utf8'),
  ]);
  const manifest = BlockManifestSchema.parse(JSON.parse(draft.toString()));
  const variant = manifest.variants.find((item) => item.id === contract.variantId);
  if (variant === undefined) throw new Error('fixture variant');
  const bundle: BlockBundle = { manifest, variant, html, css, files: [] };
  const evidence: BlockReviewEvidence = {
    draft,
    sourceHtml,
    sourceCss,
    archiveManifest,
    adaptation,
  };
  return { bundle, evidence };
}

function content(resource: BlockResourceView, count: number) {
  const detail = resource.inputs[0]?.type === 'context';
  const base = snapshot();
  const asset = base.assets[0]!;
  const assets = Array.from({ length: Math.max(count, 1) }, (_, index) => ({
    ...asset,
    id: `A${index + 1}`,
    title: `alt ${index + 1}`,
    sha256: hash(new TextEncoder().encode(`pixels ${index + 1}`)),
  }));
  const works: Work[] = detail
    ? [
        {
          ...base.works[1]!,
          id: 'W1',
          kind: 'series',
          members: assets.map((item) => item.id),
          coverAssetId: null,
          sceneNotes: {},
          withdrawn: count === 0,
        },
      ]
    : assets.slice(0, count).map((item, index) => ({
        ...base.works[0]!,
        id: `W${index + 1}`,
        kind: 'single',
        assetId: item.id,
      }));
  const binding: Binding = detail
    ? { type: 'current-work', fields: ['members'] }
    : { type: 'works', workIds: works.map((item) => item.id) };
  const selected = {
    ...page([
      instance(binding, {
        blockId: resource.blockId,
        blockVersion: resource.blockVersion,
        variantId: resource.variantId,
        bindings: { items: binding },
      }),
    ]),
    kind: resource.pageKinds[0]!,
  };
  const input: BlockSourceSnapshot = {
    ...base,
    pages: [selected],
    assets,
    works,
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
  const options = { ...review, ...(detail ? { currentWorkId: 'W1' } : {}) };
  return { selected, input, options, result: resolvePageBlocks(selected, input, options) };
}

describe('S4 authorized review content overlay', () => {
  it('covers exactly the 85 adapted entries and retains 63 indexed / 22 repeat contracts', async () => {
    const matrix = JSON.parse(
      await readFile(join(root, 'docs/dev/w16-s3-batch-matrix.json'), 'utf8'),
    ) as { blocks: { blockId: string; adaptationStatus: string }[] };
    expect(declarations.map((item) => item.blockId).sort()).toEqual(
      matrix.blocks
        .filter((item) => item.adaptationStatus === 'adapted')
        .map((item) => item.blockId)
        .sort(),
    );
    expect(new Set(declarations.map((item) => item.blockId)).size).toBe(85);
    expect(declarations.filter((item) => item.projection.mode === 'indexed')).toHaveLength(63);
    expect(declarations.filter((item) => item.projection.mode === 'repeat')).toHaveLength(22);
    expect(
      matrix.blocks.filter((item) => item.adaptationStatus === 'adaptation-rejected'),
    ).toHaveLength(16);
  });

  it.each(declarations)(
    '$blockId resolves actual declared markers, quantities and precise closure',
    async (contract) => {
      const fixture = await loadReview(contract);
      const loaded = reviewBlockResourceView(fixture.bundle, contract, fixture.evidence);
      if (!loaded.ok) throw new Error(JSON.stringify(loaded.diagnostics));
      const { resource, markers } = loaded.value;
      expect(resource.admission).toBe('review-only');
      for (const marker of markers)
        expect(fixture.bundle.html.slice(marker.start, marker.end)).toBe(marker.token);
      const count = contract.projection.imageCount ?? 4;
      const { result, selected, input, options } = content(resource, count);
      expect(result.diagnostics).toEqual([]);
      expect(result.contentReady).toBe(true);
      expect(result.publishable).toBe(false);
      expect(result.blocks[0]?.inputs.items?.count).toBe(count);
      expect(result.dependencies.assetIds).toEqual(input.assets.map((item) => item.id).sort());
      expect(JSON.stringify(result)).not.toMatch(
        /private-|originalPath|assets\/originals|[A-Z]:\\/,
      );
      expect(
        result.dependencies.entries.some(
          (entry) => entry.path === `templates/review/${resource.blockId}/content.json`,
        ),
      ).toBe(true);
      const production = resolvePageBlocks(selected, input, { ...options, purpose: 'production' });
      expect(production.publishable).toBe(false);
      expect(production.diagnostics.some((item) => item.code === 'block.incompatible')).toBe(true);
      const empty = content(resource, 0).result;
      expect(empty.blocks[0]?.inputs.items?.status).toBe('empty');
      expect(empty.contentReady).toBe(true);
      if (contract.projection.mode === 'indexed') {
        const overflow = content(resource, count + 1).result;
        expect(overflow.blocks[0]?.inputs.items?.status).toBe('overflow');
        expect(overflow.blocks[0]?.inputs.items?.count).toBe(count + 1);
        expect(overflow.contentReady).toBe(false);
        if (count > 1) {
          const shortfall = content(resource, count - 1).result;
          expect(shortfall.blocks[0]?.inputs.items?.status).toBe('insufficient');
          expect(shortfall.contentReady).toBe(false);
        }
      } else {
        expect(resource.contentRequirements.items?.preferredItems).toBeUndefined();
        expect(content(resource, 24).result.blocks[0]?.inputs.items?.count).toBe(24);
      }
    },
  );

  it.each(['draft', 'sourceHtml', 'sourceCss', 'archiveManifest', 'adaptation'] as const)(
    'fails closed for changed %s evidence with only four diagnostic fields',
    async (key) => {
      const contract = declarations[0]!;
      const fixture = await loadReview(contract);
      const changed = { ...fixture.evidence, [key]: new Uint8Array([1, 2, 3]) };
      const result = reviewBlockResourceView(fixture.bundle, contract, changed);
      expect(result.ok).toBe(false);
      if (result.ok) throw new Error('accepted changed evidence');
      expect(result.diagnostics[0]?.code).toBe('block.resource_invalid');
      expect(Object.keys(result.diagnostics[0]!).sort()).toEqual([
        'code',
        'params',
        'severity',
        'target',
      ]);
    },
  );

  it('rejects modified adapted bytes, admission, identity and quantity policy', async () => {
    const contract = declarations[0]!;
    const fixture = await loadReview(contract);
    expect(
      reviewBlockResourceView(
        { ...fixture.bundle, html: `${fixture.bundle.html} ` },
        contract,
        fixture.evidence,
      ).ok,
    ).toBe(false);
    for (const changed of [
      { ...contract, admission: 'production-approved' },
      { ...contract, blockId: 'fp-new-01' },
      { ...contract, contentRequirements: { items: { minItems: 0 } } },
      { ...contract, inputs: [...contract.inputs, { ...contract.inputs[0], name: 'future-slot' }] },
    ])
      expect(reviewBlockResourceView(fixture.bundle, changed, fixture.evidence).ok).toBe(false);
  });

  it.each([
    '{{item.2.image}}',
    '{{item.image}}',
    '{{#items}}',
    '{{item.0.href}}',
    '{{item.0.image}}}}',
  ])(
    'rejects unsupported marker grammar even if supplied digests match: %s',
    async (replacement) => {
      const original = declarations[0]!;
      const { bundle, evidence } = await loadReview(original);
      const html = bundle.html.replace('{{item.0.image}}', replacement);
      const contract = structuredClone(original);
      contract.evidence.adaptedHtmlSha256 = hash(new TextEncoder().encode(html));
      const adaptation = JSON.parse(new TextDecoder().decode(evidence.adaptation)) as Record<
        string,
        unknown
      >;
      adaptation.adaptedHtmlSha256 = contract.evidence.adaptedHtmlSha256;
      const changed = new TextEncoder().encode(JSON.stringify(adaptation));
      contract.evidence.adaptationSha256 = hash(changed);
      expect(
        reviewBlockResourceView({ ...bundle, html }, contract, { ...evidence, adaptation: changed })
          .ok,
      ).toBe(false);
    },
  );

  it('keeps 22 fixed slots at three actual inputs without duplicating or truncating', async () => {
    const contract = declarations.find((item) => item.blockId === 'wf-old-02')!;
    const fixture = await loadReview(contract);
    const loaded = reviewBlockResourceView(fixture.bundle, contract, fixture.evidence);
    if (!loaded.ok) throw new Error('review fixture');
    const result = content(loaded.value.resource, 3).result;
    expect(contract.projection.imageCount).toBe(22);
    expect(result.blocks[0]?.inputs.items?.count).toBe(3);
    expect(result.blocks[0]?.inputs.items?.value).toHaveLength(3);
    expect(result.diagnostics.map((item) => item.code)).toContain('block.content_insufficient');
  });

  it('uses the same detail preset for each current work and tracks only its members', async () => {
    const contract = declarations.find((item) => item.blockId === 'fp-new-03')!;
    const fixture = await loadReview(contract);
    const loaded = reviewBlockResourceView(fixture.bundle, contract, fixture.evidence);
    if (!loaded.ok) throw new Error('review fixture');
    const { input } = content(loaded.value.resource, 2);
    const composed = composeBlockPages(input, review);
    const detail = composed.find((item) => item.pageId === 'W1');
    expect(detail?.blocks[0]?.inputs.items?.count).toBe(2);
    expect(detail?.dependencies.assetIds).toEqual(['A1', 'A2']);
    const changed = {
      ...input,
      works: input.works.map((work) =>
        work.kind === 'series' ? { ...work, members: [...work.members].reverse() } : work,
      ),
    };
    const after = composeBlockPages(changed, review).find((item) => item.pageId === 'W1');
    expect(detail?.blocks[0]?.inputDigest).not.toBe(after?.blocks[0]?.inputDigest);
  });

  it('resolves a real gallery follow binding across descendants and invalidates only its page', async () => {
    const contract = declarations.find((item) => item.blockId === 'wf-old-01')!;
    const fixture = await loadReview(contract);
    const loaded = reviewBlockResourceView(fixture.bundle, contract, fixture.evidence);
    if (!loaded.ok) throw new Error('review fixture');
    const base = content(loaded.value.resource, 2);
    const follow: Binding = {
      type: 'collection',
      collectionId: 'C1',
      includeDescendants: true,
      selection: 'all',
    };
    const followed = {
      ...base.selected,
      layout: {
        ...base.selected.layout,
        blocks: [
          instance(follow, {
            blockId: loaded.value.resource.blockId,
            blockVersion: loaded.value.resource.blockVersion,
            variantId: loaded.value.resource.variantId,
            bindings: { items: follow },
          }),
        ],
      },
    };
    const unrelated = { ...base.selected, id: 'P2' };
    const input: BlockSourceSnapshot = {
      ...base.input,
      pages: [followed, unrelated],
      collections: [
        { id: 'C1', parentId: null, name: 'root', order: 0, workIds: ['W1'], withdrawn: false },
        { id: 'C2', parentId: 'C1', name: 'child', order: 0, workIds: ['W2'], withdrawn: false },
      ],
    };
    const first = resolvePageBlocks(followed, input, review);
    const second = resolvePageBlocks(unrelated, input, review);
    expect(first.blocks[0]?.inputs.items?.count).toBe(2);
    expect(first.dependencies.collectionIds).toEqual(['C1', 'C2']);
    const changed = {
      ...input,
      collections: input.collections.map((collection) =>
        collection.id === 'C2' ? { ...collection, workIds: [] } : collection,
      ),
    };
    expect(resolvePageBlocks(followed, changed, review).blocks[0]?.inputDigest).not.toBe(
      first.blocks[0]?.inputDigest,
    );
    expect(resolvePageBlocks(unrelated, changed, review).dependencies.digest).toBe(
      second.dependencies.digest,
    );
  });
});
