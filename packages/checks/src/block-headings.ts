import type { BlockContentRequirement, BlockInstance, PageHeadingMode } from '@psb/core-schema';

export interface ConsecutiveHeadingAdvisory {
  readonly kind: 'duplicate-page-heading' | 'consecutive-heading';
  readonly instanceId: string;
  readonly previousInstanceId?: string;
}

export interface EditorialItemHint {
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly hasExifDate?: boolean | undefined;
  readonly isPaired?: boolean | undefined;
}

export interface BlockEditorialAdvisory {
  readonly kind:
    | 'below-recommended-range'
    | 'above-recommended-range'
    | 'aspect-mismatch'
    | 'missing-exif-date'
    | 'missing-paired-compare';
  readonly blockId: string;
  readonly instanceId?: string;
  readonly inputName: string;
  readonly actual: number;
  readonly expected?: readonly [number, number] | string;
}

const HEADING_BLOCK_ID_PREFIXES = ['heading-', 'title-', 'hero-', 'folio-intro'] as const;

function nonEmptyParam(params: Readonly<Record<string, unknown>>, key: string): boolean {
  const value = params[key];
  return typeof value === 'string' && value.trim() !== '';
}

function hasTextBindingContent(block: BlockInstance): boolean {
  if (block.source === 'system') return false;
  for (const [key, binding] of Object.entries(block.bindings)) {
    if (
      binding.type === 'text' &&
      ['title', 'heading', 'headline', 'headerTitle'].includes(key) &&
      Object.values(binding.value).some((text) => text.trim() !== '')
    ) {
      return true;
    }
  }
  return false;
}

function blockHasProminentHeading(block: BlockInstance): boolean {
  if (block.source === 'system') return false;
  const params = block.params as Readonly<Record<string, unknown>>;
  if (nonEmptyParam(params, 'headerTitle')) return true;
  if (
    nonEmptyParam(params, 'headerPreset') &&
    (nonEmptyParam(params, 'title') ||
      nonEmptyParam(params, 'heading') ||
      nonEmptyParam(params, 'headline') ||
      hasTextBindingContent(block))
  ) {
    return true;
  }
  if (
    HEADING_BLOCK_ID_PREFIXES.some((prefix) => block.blockId.startsWith(prefix)) &&
    (nonEmptyParam(params, 'title') ||
      nonEmptyParam(params, 'heading') ||
      hasTextBindingContent(block))
  ) {
    return true;
  }
  return false;
}

/**
 * 纯函数编辑护栏（不发冻结诊断 code）：检测同页 `.psb-page-heading` 重复大标题或相邻板块连续大标题。
 */
export function detectConsecutiveHeadings(
  blocks: readonly BlockInstance[],
  pageHeading: PageHeadingMode = 'auto',
): ConsecutiveHeadingAdvisory[] {
  const advisories: ConsecutiveHeadingAdvisory[] = [];
  if (blocks.length === 0) return advisories;

  const first = blocks[0]!;
  if (pageHeading === 'show' && blockHasProminentHeading(first)) {
    advisories.push({
      kind: 'duplicate-page-heading',
      instanceId: first.instanceId,
    });
  }

  let previousWithHeading: BlockInstance | null = null;
  for (const block of blocks) {
    const hasHeading = blockHasProminentHeading(block);
    if (hasHeading) {
      if (previousWithHeading !== null) {
        advisories.push({
          kind: 'consecutive-heading',
          instanceId: block.instanceId,
          previousInstanceId: previousWithHeading.instanceId,
        });
      }
      previousWithHeading = block;
    } else {
      previousWithHeading = null;
    }
  }

  return advisories;
}

function matchesPreferredAspect(
  item: EditorialItemHint,
  aspect: NonNullable<BlockContentRequirement['preferredAspect']>,
): boolean {
  if (aspect === 'any') return true;
  if (
    typeof item.width !== 'number' ||
    typeof item.height !== 'number' ||
    item.width <= 0 ||
    item.height <= 0
  ) {
    return true;
  }
  const ratio = item.width / item.height;
  switch (aspect) {
    case 'wide':
      return ratio >= 1.65;
    case 'landscape':
      return ratio > 1.05;
    case 'portrait':
      return ratio < 0.95;
    case 'square':
      return ratio >= 0.85 && ratio <= 1.15;
  }
}

/**
 * 纯函数编辑护栏（不发冻结诊断 code）：按 `ContentRequirements` 给出容量建议区间、画幅、EXIF 日期与双图对比温和提示。
 */
export function checkBlockEditorialReadiness(input: {
  readonly blockId: string;
  readonly instanceId?: string;
  readonly inputName: string;
  readonly count: number;
  readonly requirement?: BlockContentRequirement;
  readonly items?: readonly EditorialItemHint[];
  readonly datedAssetCount?: number;
}): BlockEditorialAdvisory[] {
  const advisories: BlockEditorialAdvisory[] = [];
  const req = input.requirement;
  if (req === undefined) return advisories;

  const base = {
    blockId: input.blockId,
    ...(input.instanceId === undefined ? {} : { instanceId: input.instanceId }),
    inputName: input.inputName,
  };

  if (req.recommendedRange !== undefined) {
    const [minRec, maxRec] = req.recommendedRange;
    if (input.count > 0 && input.count < minRec) {
      advisories.push({
        ...base,
        kind: 'below-recommended-range',
        actual: input.count,
        expected: req.recommendedRange,
      });
    } else if (input.count > maxRec) {
      advisories.push({
        ...base,
        kind: 'above-recommended-range',
        actual: input.count,
        expected: req.recommendedRange,
      });
    }
  }

  if (req.requiresExifDate) {
    const dated =
      input.datedAssetCount ?? input.items?.filter((item) => item.hasExifDate === true).length ?? 0;
    if (dated < 4) {
      advisories.push({
        ...base,
        kind: 'missing-exif-date',
        actual: dated,
        expected: 'exif-date>=4',
      });
    }
  }

  if (req.requiresPairedCompare) {
    const items = input.items ?? [];
    const sameAspect =
      items.length === 2 &&
      items[0]?.width &&
      items[0]?.height &&
      items[1]?.width &&
      items[1]?.height
        ? Math.abs(items[0].width / items[0].height - items[1].width / items[1].height) <= 0.08
        : true;
    const explicitPaired = items.length === 0 || items.every((item) => item.isPaired !== false);
    if (input.count !== 2 || !sameAspect || !explicitPaired) {
      advisories.push({
        ...base,
        kind: 'missing-paired-compare',
        actual: input.count,
        expected: 'paired-2',
      });
    }
  }

  if (
    req.preferredAspect &&
    req.preferredAspect !== 'any' &&
    input.items &&
    input.items.length > 0
  ) {
    const matching = input.items.filter((item) =>
      matchesPreferredAspect(item, req.preferredAspect!),
    ).length;
    if (matching * 2 < input.items.length) {
      advisories.push({
        ...base,
        kind: 'aspect-mismatch',
        actual: matching,
        expected: req.preferredAspect,
      });
    }
  }

  return advisories;
}
