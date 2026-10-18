import { describe, expect, it } from 'vitest';

import { SiteManifestSchema } from '../../../packages/core-schema/src/index.js';
import type { RenderedPage, SiteManifest } from '../../../packages/core-schema/src/index.js';
import {
  composeSite,
  finalizeManifest,
  serializeManifest,
} from '../../../packages/compose/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';
import { canonicalJson } from '../../../packages/project-io/src/index.js';
import { IDS, catalogEntry, makeComposeInput, makePage, utf8 } from './helpers.js';

const BUILT_AT = '2026-10-18T10:00:00.000Z';

async function composeWithWarning() {
  const pages = [
    makePage(IDS.pageHome, 'home', '首页', [
      { type: 'catalog', entries: [catalogEntry({ title: '缺目标' })] },
    ]),
  ];
  const result = await composeSite(
    makeComposeInput({ pages, works: [], collections: [], assets: [] }),
  );
  if (!result.ok) {
    throw new Error('composeSite 失败');
  }
  return result.value;
}

function renderAll(pages: readonly { kind: RenderedPage['kind']; path: string }[]): RenderedPage[] {
  return pages.map((page) => ({
    kind: page.kind,
    path: page.path,
    html: `<!doctype html><title>${page.path}</title>`,
  }));
}

describe('finalizeManifest', () => {
  it('回填 bytes/sha256/builtAt/warnings 后能通过 SiteManifestSchema', async () => {
    const site = await composeWithWarning();
    const manifest = finalizeManifest({
      composed: site,
      rendered: renderAll(site.pages),
      sha256Hex,
      builtAt: BUILT_AT,
    });

    expect(SiteManifestSchema.safeParse(manifest).success).toBe(true);
    expect(manifest.builtAt).toBe(BUILT_AT);
    expect(manifest.warnings).toEqual({ 'page.catalog_target_missing': 1 });
    expect(manifest.pages).toHaveLength(site.pages.length);
    expect(manifest.assets).toEqual(site.assets);

    const first = manifest.pages[0];
    expect(first).toBeDefined();
    const rendered = renderAll(site.pages)[0];
    expect(rendered).toBeDefined();
    if (first !== undefined && rendered !== undefined) {
      const bytes = utf8(rendered.html);
      expect(first.bytes).toBe(bytes.byteLength);
      expect(first.sha256).toBe(sha256Hex(bytes));
    }
  });

  it('bytes 是 UTF-8 字节数，不是字符串长度', async () => {
    const pages = [makePage(IDS.pageHome, 'home', '首页')];
    const result = await composeSite(
      makeComposeInput({ pages, works: [], collections: [], assets: [] }),
    );
    if (!result.ok) {
      throw new Error('composeSite 失败');
    }
    const manifest = finalizeManifest({
      composed: result.value,
      rendered: [{ kind: 'page', path: 'index.html', html: '南方见' }],
      sha256Hex,
      builtAt: BUILT_AT,
    });
    expect(manifest.pages[0]?.bytes).toBe(9);
  });

  it('serializeManifest 幂等，且与 canonicalJson 同一口径', async () => {
    const site = await composeWithWarning();
    const manifest = finalizeManifest({
      composed: site,
      rendered: renderAll(site.pages),
      sha256Hex,
      builtAt: BUILT_AT,
    });
    const once = serializeManifest(manifest);
    expect(serializeManifest(manifest)).toBe(once);
    expect(once).toBe(canonicalJson(manifest));
    expect(once.startsWith('{')).toBe(true);
    expect(once).not.toContain('\n');
  });

  it('改一个字段后序列化结果变化', async () => {
    const site = await composeWithWarning();
    const manifest = finalizeManifest({
      composed: site,
      rendered: renderAll(site.pages),
      sha256Hex,
      builtAt: BUILT_AT,
    });
    const changed: SiteManifest = { ...manifest, buildId: '01ARZ3NDEKTSV4RRFFQ69G5FC5' };
    expect(serializeManifest(changed)).not.toBe(serializeManifest(manifest));
  });

  it('渲染结果缺页 → 抛错并写清 path', async () => {
    const site = await composeWithWarning();
    expect(() =>
      finalizeManifest({ composed: site, rendered: [], sha256Hex, builtAt: BUILT_AT }),
    ).toThrow(/index\.html/u);
  });

  it('渲染结果多出计划外页面 → 抛错', async () => {
    const site = await composeWithWarning();
    const rendered = renderAll(site.pages);
    rendered.push({ kind: 'page', path: 'extra/index.html', html: '<html></html>' });
    expect(() =>
      finalizeManifest({ composed: site, rendered, sha256Hex, builtAt: BUILT_AT }),
    ).toThrow(/extra\/index\.html/u);
  });

  it('同一路径渲染两次 → 抛错', async () => {
    const site = await composeWithWarning();
    const rendered = renderAll(site.pages);
    rendered.push({ kind: 'page', path: 'index.html', html: '<html></html>' });
    expect(() =>
      finalizeManifest({ composed: site, rendered, sha256Hex, builtAt: BUILT_AT }),
    ).toThrow(/同一路径/u);
  });
});
