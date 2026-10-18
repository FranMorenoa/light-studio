import { afterEach, describe, expect, it } from 'vitest';

import type { SiteManifest } from '../../../packages/core-schema/src/index.js';
import {
  composeSite,
  computeFreshness,
  finalizeManifest,
} from '../../../packages/compose/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';
import { makeComposeInput } from './helpers.js';

const BUILT_AT = '2026-10-18T10:00:00.000Z';

async function makeManifest(): Promise<SiteManifest> {
  const result = await composeSite(makeComposeInput());
  if (!result.ok) {
    throw new Error('composeSite 失败');
  }
  return finalizeManifest({
    composed: result.value,
    rendered: result.value.pages.map((page) => ({
      kind: page.kind,
      path: page.path,
      html: `<html>${page.path}</html>`,
    })),
    sha256Hex,
    builtAt: BUILT_AT,
  });
}

afterEach(() => {
  delete process.env.PSB_TOOL_VERSION;
});

describe('computeFreshness', () => {
  it('五类指纹全等且版本一致 → fresh', async () => {
    const manifest = await makeManifest();
    process.env.PSB_TOOL_VERSION = manifest.toolVersion;
    expect(computeFreshness(manifest, { ...manifest.sourceFingerprints })).toEqual({
      state: 'fresh',
    });
  });

  it('一个 scope 不等 → stale，并只报该 scope', async () => {
    const manifest = await makeManifest();
    process.env.PSB_TOOL_VERSION = manifest.toolVersion;
    const current = { ...manifest.sourceFingerprints, content: '0'.repeat(64) };
    expect(computeFreshness(manifest, current)).toEqual({
      state: 'stale',
      scopes: ['content'],
    });
  });

  it('多个 scope 不等 → 按 content/project/templates/renderer/assets 固定顺序', async () => {
    const manifest = await makeManifest();
    process.env.PSB_TOOL_VERSION = manifest.toolVersion;
    const current = {
      ...manifest.sourceFingerprints,
      project: '1'.repeat(64),
      assets: '2'.repeat(64),
    };
    expect(computeFreshness(manifest, current)).toEqual({
      state: 'stale',
      scopes: ['project', 'assets'],
    });
  });

  it('schemaVersion 不是 1 → unknown/schema-version', async () => {
    const manifest = await makeManifest();
    process.env.PSB_TOOL_VERSION = manifest.toolVersion;
    const broken = { ...manifest, schemaVersion: 2 } as unknown as SiteManifest;
    expect(computeFreshness(broken, { ...manifest.sourceFingerprints })).toEqual({
      state: 'unknown',
      reason: 'schema-version',
    });
  });

  it('toolVersion 不一致 → unknown/tool-version，优先于 scope 比较', async () => {
    const manifest = await makeManifest();
    process.env.PSB_TOOL_VERSION = 'other-tool';
    const current = { ...manifest.sourceFingerprints, content: '3'.repeat(64) };
    expect(computeFreshness(manifest, current)).toEqual({
      state: 'unknown',
      reason: 'tool-version',
    });
  });
});
