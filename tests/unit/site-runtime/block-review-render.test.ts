import { describe, expect, it } from 'vitest';
import { prepareBlockMarkup } from '../../../packages/templates/src/block-render.js';
import { loadReviewContracts, loadReviewedBlock } from '../compose/s4-batch-support.js';
describe('S5 adapted review instantiation', () => {
  it('reinstances verified S3 markup without adding a second scope or changing the archive', async () => {
    const contract = (await loadReviewContracts()).find((item) => item.blockId === 'fp-new-25');
    if (!contract) throw new Error('missing review');
    const reviewed = await loadReviewedBlock(contract);
    const rendered = prepareBlockMarkup(reviewed.bundle, {
      instanceId: 's5-review',
      items: [{ image: '/photos/test.webp', alt: 'review image', title: 'review image' }],
      adapted: true,
    });
    expect(rendered.ok).toBe(true);
    if (!rendered.ok) throw new Error(JSON.stringify(rendered.diagnostics));
    expect(rendered.value.html).toContain('data-psb-instance="s5-review"');
    expect(rendered.value.css).not.toContain('w16s3-fp-new-25');
    expect(rendered.value.html).not.toContain('w16s3-fp-new-25');
  });
});
