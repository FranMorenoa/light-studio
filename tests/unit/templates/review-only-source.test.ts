import { describe, expect, it } from 'vitest';

import {
  computeFileSha256,
  computeManifestDigest,
} from '../../../packages/templates/src/family.js';
import { verifyReviewOnlyFiles } from '../../visual/support/review-only-source.js';
import { buildBlock } from './block-helpers.js';

function reviewFixture() {
  const built = buildBlock({ id: 'fp-new-25', script: 'throw new Error("must not execute")' });
  const sha256 = Object.fromEntries(
    Object.entries(built.files).map(([file, text]) => [file, computeFileSha256(Buffer.from(text))]),
  );
  built.manifest.provenance.status = 'quarantined';
  built.manifest.provenance.archiveKey = 'design-exports/fp-new-25';
  built.manifest.provenance.license = { status: 'unknown' };
  built.manifest.provenance.sourceSha256 = {
    html: sha256['index.html'] ?? '',
    css: sha256['style.css'] ?? '',
    script: sha256['script.mjs'] ?? '',
  };
  built.manifest.digest = computeManifestDigest(built.manifest);
  return {
    manifest: built.manifest,
    files: new Map(Object.entries(built.files).map(([file, text]) => [file, Buffer.from(text)])),
  };
}

describe('review-only 原稿校验', () => {
  it('核对正式草稿摘要与字节，仅返回 HTML/CSS 束，不暴露脚本文本', async () => {
    const fixture = reviewFixture();
    const result = await verifyReviewOnlyFiles('fp-new-25', fixture.manifest, fixture.files);
    expect(result.bundle.manifest.provenance.status).toBe('quarantined');
    expect('script' in result.bundle).toBe(false);
    expect(result.sourceSha256.script).toMatch(/^[a-f0-9]{64}$/u);
    expect(result.scriptLoaded).toBe(false);
  });

  it('拒绝篡改、缺件、manifest 摘要不符与非审查样本', async () => {
    const fixture = reviewFixture();
    const tampered = new Map(fixture.files).set('index.html', Buffer.from('tampered'));
    await expect(verifyReviewOnlyFiles('fp-new-25', fixture.manifest, tampered)).rejects.toThrow();
    const missing = new Map(fixture.files);
    missing.delete('script.mjs');
    await expect(verifyReviewOnlyFiles('fp-new-25', fixture.manifest, missing)).rejects.toThrow();
    await expect(
      verifyReviewOnlyFiles(
        'fp-new-25',
        { ...fixture.manifest, digest: '0'.repeat(64) },
        fixture.files,
      ),
    ).rejects.toThrow();
    await expect(
      verifyReviewOnlyFiles('../fp-new-25', fixture.manifest, fixture.files),
    ).rejects.toThrow();
    await expect(
      verifyReviewOnlyFiles('fp-new-26', fixture.manifest, fixture.files),
    ).rejects.toThrow();
  });

  it('拒绝 source SHA 与 variant SHA 分叉，即使 manifest digest 已重算', async () => {
    const fixture = reviewFixture();
    fixture.manifest.provenance.sourceSha256 = {
      ...(fixture.manifest.provenance.sourceSha256 ?? {}),
      html: '0'.repeat(64),
    };
    fixture.manifest.digest = computeManifestDigest(fixture.manifest);
    await expect(
      verifyReviewOnlyFiles('fp-new-25', fixture.manifest, fixture.files),
    ).rejects.toThrow();
  });
});
