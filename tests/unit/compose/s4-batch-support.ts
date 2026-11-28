/**
 * S4 性价比阶段三个分片共用的 review-only 资源装载器。
 *
 * 只做读盘与既有入口调用：声明解析复用 `BlockReviewDeclarationSchema`，
 * 资源投影复用 `reviewBlockResourceView`；不实现摘要、解析或准入逻辑。
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { BlockResourceView, PageKind } from '../../../packages/core-schema/src/index.js';
import { BlockManifestSchema } from '../../../packages/templates/src/index.js';
import type { BlockBundle } from '../../../packages/templates/src/index.js';
import {
  BlockReviewDeclarationSchema,
  reviewBlockResourceView,
} from '../../../packages/templates/src/block-review.js';
import type {
  BlockReviewDeclaration,
  BlockReviewEvidence,
  BlockReviewMarker,
} from '../../../packages/templates/src/block-review.js';

export const REPO_ROOT = process.cwd();

export interface ReviewedBlock {
  readonly contract: BlockReviewDeclaration;
  readonly bundle: BlockBundle;
  readonly resource: BlockResourceView;
  readonly markers: readonly BlockReviewMarker[];
}

let contractsPromise: Promise<readonly BlockReviewDeclaration[]> | undefined;

export function loadReviewContracts(): Promise<readonly BlockReviewDeclaration[]> {
  contractsPromise ??= readFile(
    join(REPO_ROOT, 'docs/dev/w16-s4-review-content.json'),
    'utf8',
  ).then((text) => {
    const parsed = JSON.parse(text) as { blocks: unknown[] };
    return parsed.blocks.map((item) => BlockReviewDeclarationSchema.parse(item));
  });
  return contractsPromise;
}

async function loadEvidence(blockId: string): Promise<BlockReviewEvidence> {
  const draftPath = join(REPO_ROOT, 'apps/site-runtime/block-drafts', blockId, 'block.json');
  const sourceRoot = join(REPO_ROOT, 'apps/site-runtime/design-exports', blockId);
  const adaptedRoot = join(REPO_ROOT, 'apps/site-runtime/block-adapted', blockId);
  const [draft, sourceHtml, sourceCss, archiveManifest, adaptation] = await Promise.all([
    readFile(draftPath),
    readFile(join(sourceRoot, 'index.html')),
    readFile(join(sourceRoot, 'style.css')),
    readFile(join(sourceRoot, 'block.json')),
    readFile(join(adaptedRoot, 'adaptation.json')),
  ]);
  return { draft, sourceHtml, sourceCss, archiveManifest, adaptation };
}

export async function loadReviewedBlock(contract: BlockReviewDeclaration): Promise<ReviewedBlock> {
  const bundleRoot = join(REPO_ROOT, 'apps/site-runtime/block-adapted', contract.blockId);
  const evidence = await loadEvidence(contract.blockId);
  const [manifestText, html, css] = await Promise.all([
    readFile(
      join(REPO_ROOT, 'apps/site-runtime/block-drafts', contract.blockId, 'block.json'),
      'utf8',
    ),
    readFile(join(bundleRoot, 'index.html'), 'utf8'),
    readFile(join(bundleRoot, 'style.css'), 'utf8'),
  ]);
  const manifest = BlockManifestSchema.parse(JSON.parse(manifestText) as unknown);
  const variant = manifest.variants.find((item) => item.id === contract.variantId);
  if (variant === undefined)
    throw new Error(`review block ${contract.blockId} has no variant ${contract.variantId}`);
  const bundle: BlockBundle = { manifest, variant, html, css, files: [] };
  const reviewed = reviewBlockResourceView(bundle, contract, evidence);
  if (!reviewed.ok)
    throw new Error(
      `review block ${contract.blockId} rejected: ${JSON.stringify(reviewed.diagnostics)}`,
    );
  return { contract, bundle, resource: reviewed.value.resource, markers: reviewed.value.markers };
}

let reviewedPromise: Promise<ReadonlyMap<string, ReviewedBlock>> | undefined;

export function loadReviewedBlocks(): Promise<ReadonlyMap<string, ReviewedBlock>> {
  reviewedPromise ??= (async () => {
    const contracts = await loadReviewContracts();
    const loaded = await Promise.all(contracts.map((contract) => loadReviewedBlock(contract)));
    return new Map(loaded.map((item) => [item.contract.blockId, item]));
  })();
  return reviewedPromise;
}

export function pageKindOf(resource: BlockResourceView): PageKind {
  const kind = resource.pageKinds[0];
  if (kind === undefined) throw new Error(`review block ${resource.blockId} declares no page kind`);
  return kind;
}
