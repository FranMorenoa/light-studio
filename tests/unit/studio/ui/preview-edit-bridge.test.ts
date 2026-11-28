/** 预览点字桥的纯判定层：同页同类板块按 instanceId 分开，共用文字带来源。 */
import { describe, expect, it } from 'vitest';

import {
  describeTextSlots,
  resolveBindingText,
} from '../../../../apps/studio/src/ui/features/page-editor/preview-edit-bridge.js';
import type { PreviewBridgeInput } from '../../../../apps/studio/src/ui/features/page-editor/preview-edit-bridge.js';

const options = {
  pageId: '01JD8Q2W3X4Y5Z6A7B8C9D0E3H',
  pages: [{ id: '01JD8Q2W3X4Y5Z6A7B8C9D0E3H', title: '当前页' }],
  works: [{ id: 'W1', title: '共用作品' }],
  assets: [],
} as unknown as PreviewBridgeInput['options'];

function input(blocks: PreviewBridgeInput['blocks']): PreviewBridgeInput {
  return {
    blocks,
    manifests: [
      {
        blockId: 'hero',
        version: '1.0.0',
        digest: 'x',
        manifest: {
          id: 'hero',
          version: '1.0.0',
          styleFamilyId: 'f',
          pageKinds: ['home'],
          name: {},
          inputs: [
            { name: 'copy', type: 'text', required: true, role: 'content', localizable: true },
            {
              name: 'subtitle',
              type: 'text',
              required: false,
              role: 'decoration',
              localizable: true,
            },
          ],
          variants: [],
        },
      },
    ],
    locale: 'zh-CN',
    sourceLocale: 'zh-CN',
    options,
    labels: {
      editableHint: '点击编辑',
      emptySlot: '未填写：{name}',
      sourcePrefix: '来源：',
      sharedWarning: '共用内容',
    },
    onPick: () => undefined,
  };
}

const block = (instanceId: string, copy: string) =>
  ({
    source: 'design',
    instanceId,
    blockId: 'hero',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings: { copy: { type: 'text', value: { 'zh-CN': copy } } },
  }) as unknown as PreviewBridgeInput['blocks'][number];

describe('describeTextSlots', () => {
  it('两个同类板块按各自 instanceId 返回自己的文字位', () => {
    const slots = describeTextSlots(input([block('I1', '第一块'), block('I2', '第二块')]));
    expect(slots).toHaveLength(4);
    expect(slots.map((slot) => [slot.instanceId, slot.inputName, slot.value])).toEqual([
      ['I1', 'copy', '第一块'],
      ['I1', 'subtitle', ''],
      ['I2', 'copy', '第二块'],
      ['I2', 'subtitle', ''],
    ]);
    expect(
      slots.find((slot) => slot.inputName === 'copy' && slot.value === '第二块')?.required,
    ).toBe(true);
  });

  it('entity-field 带来源且标为共用，不把共享字段当本板块文字', () => {
    const shared = resolveBindingText(
      { type: 'entity-field', entity: 'work', id: 'W1', field: 'title' },
      options,
      'zh-CN',
      'zh-CN',
    );
    expect(shared).toEqual({
      value: '共用作品',
      source: 'work:W1.title',
      shared: true,
    });
  });
});
