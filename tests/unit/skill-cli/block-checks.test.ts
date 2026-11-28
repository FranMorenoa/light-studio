import { describe, expect, it } from 'vitest';

import { buildBlockCheckInput } from '../../../packages/skill-cli/src/check-input.js';
import { runChecks } from '../../../packages/skill-cli/src/check-run.js';
import { hash, instance, page, resource, review, snapshot } from '../compose/block-helpers.js';

describe('v2 explicit check selection', () => {
  it('checks each declared locale against the same snapshot and catches a locale-specific missing address', async () => {
    const selected = page([
      instance({
        type: 'links',
        entries: [{ label: { zh: '链接', en: 'link' }, target: { type: 'page', pageId: 'P2' } }],
      }),
    ]);
    const content = snapshot([selected, page([], 'P2')]);
    const input = await buildBlockCheckInput(
      {
        ...content,
        project: {
          ...content.project,
          addresses: { zh: { P1: 'index', P2: 'photos' }, en: { P1: 'index' } },
        },
        resources: [resource({ inputs: [{ ...resource().inputs[0]!, type: 'links' }] })],
      },
      { ...review, locales: ['zh', 'en'] },
    );
    expect(
      input.blockPages
        ?.filter((resolved) => resolved.pageId === 'P1')
        .map((resolved) => [resolved.locale, resolved.contentReady]),
    ).toEqual([
      ['zh', true],
      ['en', false],
    ]);
  });

  it('runs resource and contract checks when CHK-10 is explicitly selected', async () => {
    const selected = page([instance(undefined, { variantId: 'absent' })]);
    const input = await buildBlockCheckInput(snapshot([selected]), review);
    const checked = runChecks(input, {
      only: ['CHK-10'],
      levels: ['source'],
      checkedAt: '2026-11-04T00:00:00.000Z',
      inputs: [],
      sha256Hex: hash,
    });
    expect(checked.exitCode).toBe(1);
    expect(checked.conclusions.map((item) => item.ruleId)).toEqual(['CHK-10']);
    expect(checked.diagnostics.map((item) => item.code)).toContain('block.incompatible');
  });
});
