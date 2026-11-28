import { describe, expect, it } from 'vitest';

import { checkBlockContent } from '../../../packages/checks/src/index.js';
import { resolvePageBlocks } from '../../../packages/compose/src/index.js';
import { instance, page, resource, review, snapshot } from '../compose/block-helpers.js';

describe('block check stages consume the resolved snapshot', () => {
  it('keeps save, relation and publication diagnostics separate', () => {
    const content = {
      ...snapshot(),
      resources: [resource({ contentRequirements: { content: { minItems: 18 } } })],
    };
    const short = resolvePageBlocks(page(), content, review);
    expect(checkBlockContent([short], 'publish').map((item) => item.code)).toEqual([
      'block.content_insufficient',
    ]);
    expect(checkBlockContent([short], 'save')).toEqual([]);
    const missing = resolvePageBlocks(
      page([instance({ type: 'works', workIds: ['absent'] })]),
      content,
      review,
    );
    expect(checkBlockContent([missing], 'relation').map((item) => item.code)).toEqual([
      'block.binding_missing',
    ]);
    const incompatible = resolvePageBlocks(
      page([instance(undefined, { variantId: 'absent' })]),
      content,
      review,
    );
    expect(checkBlockContent([incompatible], 'save').map((item) => item.code)).toEqual([
      'block.incompatible',
    ]);
  });

  it('keeps neutral empty and preferred shortage non-blocking and review assets quarantined', () => {
    const input = {
      ...snapshot(),
      resources: [
        resource({ contentRequirements: { content: { minItems: 1, preferredItems: 18 } } }),
      ],
    };
    const preferred = resolvePageBlocks(page(), input, review);
    expect(preferred.blocks[0]?.inputs['content']?.status).toBe('preferred-shortfall');
    expect(preferred.contentReady).toBe(true);
    expect(preferred.publishable).toBe(false);
    const empty = resolvePageBlocks(
      page([instance({ type: 'works', workIds: [] })]),
      input,
      review,
    );
    expect(checkBlockContent([empty], 'publish')).toMatchObject([
      { code: 'block.empty', severity: 'warning' },
    ]);
  });
});
