import { describe, expect, it } from 'vitest';

import type { BlockInstance } from '../../../packages/core-schema/src/index.js';
import {
  DIAGNOSTIC_CODES,
  checkBlockEditorialReadiness,
  detectConsecutiveHeadings,
} from '../../../packages/checks/src/index.js';

const ID_1 = '01ARZ3NDEKTSV4RRFFQ69G5FA1';
const ID_2 = '01ARZ3NDEKTSV4RRFFQ69G5FA2';
const ID_3 = '01ARZ3NDEKTSV4RRFFQ69G5FA3';
const ID_4 = '01ARZ3NDEKTSV4RRFFQ69G5FA4';

function makeBlock(
  instanceId: string,
  blockId: string,
  params: Record<string, string> = {},
  bindings: Extract<BlockInstance, { source: 'design' }>['bindings'] = {},
): BlockInstance {
  return {
    source: 'design',
    instanceId,
    blockId,
    blockVersion: '1.0.0',
    variantId: 'default',
    params,
    bindings,
  };
}

describe('Stage 4 编辑护栏与冻结诊断口径保持', () => {
  it('DIAGNOSTIC_CODES 保持严格 62 条冻结数量不变', () => {
    expect(DIAGNOSTIC_CODES).toHaveLength(62);
  });

  it('detectConsecutiveHeadings 检出 duplicate-page-heading 与 consecutive-heading，并在无标题块间隔时复位', () => {
    const blocks: BlockInstance[] = [
      makeBlock(ID_1, 'gallery-grid', { headerPreset: 'lockup-editorial', headerTitle: '春山' }),
      makeBlock(ID_2, 'hero-banner', { title: '接续主标' }),
      makeBlock(ID_3, 'gallery-grid', {}),
      makeBlock(
        ID_4,
        'gallery-grid',
        { headerPreset: 'lockup-split' },
        {
          title: { type: 'text', value: { 'zh-CN': '分栏标题' } },
        },
      ),
      {
        source: 'system',
        instanceId: '01ARZ3NDEKTSV4RRFFQ69G5FA5',
        blockId: 'system.legacy-body',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindings: {},
        legacyPayload: 'text',
      },
    ];

    expect(detectConsecutiveHeadings(blocks, 'show')).toEqual([
      { kind: 'duplicate-page-heading', instanceId: ID_1 },
      { kind: 'consecutive-heading', instanceId: ID_2, previousInstanceId: ID_1 },
    ]);

    expect(detectConsecutiveHeadings(blocks, 'auto')).toEqual([
      { kind: 'consecutive-heading', instanceId: ID_2, previousInstanceId: ID_1 },
    ]);
  });

  it('checkBlockEditorialReadiness 覆盖容量区间、wide 画幅、EXIF 日期与双图对比提示', () => {
    expect(
      checkBlockEditorialReadiness({
        blockId: 'story-strip',
        instanceId: ID_1,
        inputName: 'items',
        count: 2,
        requirement: {
          recommendedRange: [4, 12],
          preferredAspect: 'wide',
          requiresExifDate: true,
          requiresPairedCompare: true,
        },
        items: [
          { width: 800, height: 1000, hasExifDate: true, isPaired: true },
          { width: 2000, height: 1000, hasExifDate: false, isPaired: true },
        ],
      }),
    ).toEqual([
      {
        blockId: 'story-strip',
        instanceId: ID_1,
        inputName: 'items',
        kind: 'below-recommended-range',
        actual: 2,
        expected: [4, 12],
      },
      {
        blockId: 'story-strip',
        instanceId: ID_1,
        inputName: 'items',
        kind: 'missing-exif-date',
        actual: 1,
        expected: 'exif-date>=4',
      },
      {
        blockId: 'story-strip',
        instanceId: ID_1,
        inputName: 'items',
        kind: 'missing-paired-compare',
        actual: 2,
        expected: 'paired-2',
      },
    ]);

    expect(
      checkBlockEditorialReadiness({
        blockId: 'story-strip',
        instanceId: ID_1,
        inputName: 'items',
        count: 3,
        requirement: {
          preferredAspect: 'wide',
        },
        items: [
          { width: 800, height: 1000 },
          { width: 2000, height: 1000 },
          { width: 1000, height: 1000 },
        ],
      }),
    ).toEqual([
      {
        blockId: 'story-strip',
        instanceId: ID_1,
        inputName: 'items',
        kind: 'aspect-mismatch',
        actual: 1,
        expected: 'wide',
      },
    ]);

    expect(
      checkBlockEditorialReadiness({
        blockId: 'story-strip',
        inputName: 'items',
        count: 15,
        requirement: {
          recommendedRange: [4, 12],
          preferredAspect: 'wide',
        },
        items: [
          { width: 2000, height: 1000 },
          { width: 1800, height: 1000 },
        ],
      }),
    ).toEqual([
      {
        blockId: 'story-strip',
        inputName: 'items',
        kind: 'above-recommended-range',
        actual: 15,
        expected: [4, 12],
      },
    ]);
  });
});
