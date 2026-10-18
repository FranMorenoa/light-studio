/**
 * 集成用例：minimal 夹具 → composeSite → renderPage → finalizeManifest → 落盘。
 *
 * 这一条覆盖 P3 的完成判据（ROADMAP §4.3.2）：用 tests/fixtures/minimal 算出
 * ComposedSite、渲染 html 并落成能浏览器打开的静态站。落盘目录在 tests/.tmp 下。
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import type {
  AssetArtifactFile,
  ComposedSite,
  RenderedPage,
} from '../../../packages/core-schema/src/index.js';
import { SiteManifestSchema } from '../../../packages/core-schema/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';
import { canonicalJson, pageDigest } from '../../../packages/project-io/src/index.js';
import { TOKEN_NAMES } from '../../../packages/ui-tokens/src/index.js';
import { loadTemplate } from '../../../packages/templates/src/index.js';

import {
  composeSite,
  finalizeManifest,
  serializeManifest,
} from '../../../packages/compose/src/index.js';
import { RENDER_CONTRACT_VERSION, renderPage } from '../../../packages/site-runtime/src/index.js';
import {
  digestFile,
  loadMinimalFixture,
  minimalSourceFiles,
  templateSourceFiles,
} from './minimal-project.js';

const BUILTIN_TEMPLATE_DIR = join(
  process.cwd(),
  'apps',
  'site-runtime',
  'templates',
  'editorial-black',
);
const TOOL_VERSION = '0.1.0';
const BUILD_ID = '01JD8Q2W3X4Y5Z6A7B8C9D0F1G';
const BUILT_AT = '2026-10-18T00:00:00.000Z';

function toPosix(value: string): string {
  return sep === '/' ? value : value.split(sep).join('/');
}

function collectHrefs(html: string): string[] {
  return [...html.matchAll(/\shref="([^"]*)"/gu)].map((match) => match[1] ?? '');
}

/** 把产物写进 tests/.tmp/<case>/；返回目录。 */
function writeSite(caseName: string, files: readonly { path: string; html: string }[]): string {
  const outDir = join(process.cwd(), 'tests', '.tmp', 'render-chain', caseName);
  for (const file of files) {
    const absolute = join(outDir, file.path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, file.html, 'utf8');
  }
  return outDir;
}

async function buildMinimalSite(): Promise<{
  composed: ComposedSite;
  rendered: RenderedPage[];
  outDir: string;
}> {
  const fixture = loadMinimalFixture();
  const template = await loadTemplate(BUILTIN_TEMPLATE_DIR, {
    renderContractVersion: RENDER_CONTRACT_VERSION,
  });
  if (!template.ok) {
    throw new Error(`模板加载失败：${template.diagnostics.map((item) => item.code).join(', ')}`);
  }
  const bundle = template.value;

  const sourceFiles = [
    ...minimalSourceFiles().map((file) => ({
      path: file.path,
      sha256: digestFile(file.absolutePath, file.kind),
      scope: file.scope,
    })),
    ...templateSourceFiles(BUILTIN_TEMPLATE_DIR).map((entry) => ({
      path: entry.path,
      sha256: entry.sha256,
      scope: 'templates' as const,
    })),
  ];

  const assetFiles: Record<string, AssetArtifactFile[]> = {};
  for (const asset of fixture.assets) {
    const name = `${asset.sha256.slice(0, 12)}-480.webp`;
    assetFiles[asset.id] = [
      {
        path: `assets/${name}`,
        w: 480,
        format: 'webp',
        bytes: 1024,
        sha256: 'a'.repeat(64),
      },
    ];
  }

  const composed = await composeSite({
    project: fixture.project,
    pages: fixture.pages,
    works: fixture.works,
    collections: fixture.collections,
    assets: fixture.assets,
    locale: 'zh-CN',
    buildId: BUILD_ID,
    toolVersion: TOOL_VERSION,
    renderContractVersion: RENDER_CONTRACT_VERSION,
    template: bundle,
    sourceFiles,
    assetFiles,
    sha256Hex,
  });
  if (!composed.ok) {
    throw new Error(
      `composeSite 失败：${composed.diagnostics.map((item) => item.code).join(', ')}`,
    );
  }

  const manifestDigest = sha256Hex(
    new TextEncoder().encode(canonicalJson(composed.value.manifest)),
  );
  const ctx = {
    locale: 'zh-CN',
    sourceLocale: fixture.project.site.sourceLocale,
    basePath: fixture.project.site.basePath,
    manifestDigest,
    tokenNames: TOKEN_NAMES,
  };

  const rendered: RenderedPage[] = [];
  for (const page of composed.value.pages) {
    const result = await renderPage({
      site: composed.value,
      bundle,
      page,
      ctx,
    });
    if (!result.ok) {
      throw new Error(
        `renderPage 失败（${page.path}）：${result.diagnostics.map((item) => item.code).join(', ')}`,
      );
    }
    rendered.push(result.value);
  }

  const outDir = writeSite(
    'minimal',
    rendered.map(({ path, html }) => ({ path, html })),
  );
  return { composed: composed.value, rendered, outDir };
}

describe('渲染链集成（minimal 夹具）', () => {
  it('composeSite 产出首页与详情页，路径都是 <slug>/index.html 口径', async () => {
    const { composed } = await buildMinimalSite();
    const paths = composed.pages.map((page) => page.path).sort();
    expect(paths).toContain('index.html');
    expect(paths).toContain('morning/index.html');
    expect(composed.pages.every((page) => page.path.endsWith('index.html'))).toBe(true);
    // 干净态：minimal 样本零 error、零 warning（docs/dev/testing.md §4.2）。
    expect(composed.blocking).toEqual([]);
    expect(composed.warnings).toEqual([]);
    expect(composed.manifest.pages.every((page) => !('sha256' in page))).toBe(true);
  });

  it('渲染出 html，落盘文件存在且每页都能在清单里找到', async () => {
    const { composed, rendered, outDir } = await buildMinimalSite();
    expect(rendered).toHaveLength(composed.pages.length);
    for (const page of rendered) {
      const absolute = join(outDir, page.path);
      expect(readFileSync(absolute, 'utf8')).toBe(page.html);
    }
  });

  it('所有 href 都是相对路径，并且指到清单里存在的产物', async () => {
    const { composed, rendered, outDir } = await buildMinimalSite();
    const known = new Set(composed.pages.map((page) => page.path));
    for (const page of rendered) {
      for (const href of collectHrefs(page.html)) {
        if (href === '' || href.startsWith('#') || /^[a-z][a-z0-9+.-]*:/iu.test(href)) {
          continue;
        }
        expect(href.startsWith('/'), `${page.path} 出现了根绝对路径 ${href}`).toBe(false);
        const resolved = posix
          .normalize(posix.join(posix.dirname(page.path), href))
          .replace(/\/$/u, '');
        const target = resolved.endsWith('index.html') ? resolved : `${resolved}/index.html`;
        expect(known.has(target), `${page.path} → ${href} 找不到产物 ${target}`).toBe(true);
        // 文件确实落盘
        const normalized = toPosix(relative(outDir, join(outDir, target)));
        expect(readFileSync(join(outDir, normalized), 'utf8').length).toBeGreaterThan(0);
      }
    }
  });

  it('finalizeManifest 回填 bytes/sha256/builtAt/warnings，且 manifest 可复算', async () => {
    const { composed, rendered } = await buildMinimalSite();
    const manifest = finalizeManifest({
      composed,
      rendered,
      sha256Hex,
      builtAt: BUILT_AT,
    });

    expect(manifest.builtAt).toBe(BUILT_AT);
    expect(manifest.warnings).toEqual({});
    expect(() => SiteManifestSchema.parse(manifest)).not.toThrow();
    const renderedByPath = new Map(rendered.map((page) => [page.path, page.html]));
    for (const artifact of manifest.pages) {
      const html = renderedByPath.get(artifact.path);
      expect(html).toBeDefined();
      const bytes = Buffer.from(html ?? '', 'utf8');
      expect(artifact.bytes).toBe(bytes.length);
      expect(artifact.sha256).toBe(sha256Hex(bytes));
    }

    // 同一份 manifest 序列化两次结果相同，解析回来再序列化也不变（canonicalJson 口径）。
    const first = serializeManifest(manifest);
    const second = serializeManifest(SiteManifestSchema.parse(JSON.parse(first)));
    expect(second).toBe(first);

    // 页面级 inputDigest 可复算：同一份 inputs 再算一次必须相等（build-output.md §4.4）。
    for (const artifact of manifest.pages) {
      expect(artifact.inputDigest).toBe(pageDigest(artifact.inputs, sha256Hex));
    }
  });
});
