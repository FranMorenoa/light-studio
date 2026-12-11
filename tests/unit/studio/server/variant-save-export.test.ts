import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

import { afterAll, describe, expect, it } from 'vitest';

import { createStudioServer } from '../../../../apps/studio/src/server/index.js';
import {
  readPageDocuments,
  writeFrontMatter,
  writeProjectV2,
} from '../../../../packages/project-io/src/index.js';
import { buildBlock, declaredFile, setupFamily } from '../../templates/block-helpers.js';
import {
  api,
  BUILTIN_TEMPLATES,
  FIXED_NOW,
  freshDir,
  SseReader,
  stopServer,
  type StudioServer,
} from './helpers.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const RUNTIME_VENDORS_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'runtime-vendors');
const MINIMAL_WEBP = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');

const HOME_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV901';
const BLOCK_INSTANCE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV902';
const FAMILY_ID = 'demo-save-export-family';
const BLOCK_ID = 'hero-multi-stage';
const BLOCK_VERSION = '1.0.0';

interface ApiEnvelope {
  readonly ok: boolean;
  readonly errorKind?: string;
  readonly diagnostics?: readonly { readonly code: string }[];
  readonly value?: Record<string, unknown>;
}

/** Decode central-directory zip archive emitted by `@psb/skill-cli` (`createZip`). */
function readZip(bytes: Buffer): Map<string, Buffer> {
  const eocdSig = bytes.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  expect(eocdSig).toBeGreaterThan(0);
  const entryCount = bytes.readUInt16LE(eocdSig + 10);
  let offset = bytes.readUInt32LE(eocdSig + 16);

  const out = new Map<string, Buffer>();
  for (let index = 0; index < entryCount; index += 1) {
    expect(bytes.readUInt32LE(offset)).toBe(0x02014b50);
    const method = bytes.readUInt16LE(offset + 10);
    const compressedSize = bytes.readUInt32LE(offset + 20);
    const nameLength = bytes.readUInt16LE(offset + 28);
    const localOffset = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + nameLength).toString('utf8');

    expect(bytes.readUInt32LE(localOffset)).toBe(0x04034b50);
    const localNameLength = bytes.readUInt16LE(localOffset + 26);
    const localExtraLength = bytes.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = bytes.subarray(dataStart, dataStart + compressedSize);
    out.set(name, method === 8 ? Buffer.from(inflateRawSync(data)) : Buffer.from(data));
    offset += 46 + nameLength;
  }
  return out;
}

function extractHrefs(html: string, pattern: RegExp): string[] {
  const results: string[] = [];
  for (const match of html.matchAll(pattern)) {
    const href = match[1];
    if (href !== undefined) {
      results.push(href);
    }
  }
  return results;
}

function toPreviewRequestPath(href: string): string {
  const pathIndex = href.indexOf('/api/preview/');
  if (pathIndex >= 0) {
    return href.slice(pathIndex);
  }
  return href.startsWith('/') ? href : `/api/preview/zh-CN/${href}`;
}

async function fetchPreviewResources(
  server: StudioServer,
  html: string,
): Promise<{ readonly cssTexts: readonly string[]; readonly scriptTexts: readonly string[] }> {
  const cssHrefs = extractHrefs(html, /<link\s+rel="stylesheet"\s+href="([^"]+)"/gu).filter(
    (href) => href.includes('/assets/'),
  );
  const cssTexts: string[] = [];
  for (const href of cssHrefs) {
    const res = await api(server, 'GET', toPreviewRequestPath(href));
    expect(res.status).toBe(200);
    cssTexts.push(res.text);
  }

  const scriptSrcs = extractHrefs(html, /<script\s+type="module"\s+src="([^"]+)"/gu);
  const scriptTexts: string[] = [];
  const seenScriptPaths = new Set<string>();
  const queue = scriptSrcs.map((src) => toPreviewRequestPath(src));
  while (queue.length > 0) {
    const path = queue.shift()!;
    if (seenScriptPaths.has(path)) continue;
    seenScriptPaths.add(path);
    const res = await api(server, 'GET', path);
    expect(res.status).toBe(200);
    scriptTexts.push(res.text);
    // Follow `./<hash>.mjs` dynamic imports emitted inside boot/enhancement scripts.
    for (const match of res.text.matchAll(/import\("(\.\/[^"]+\.mjs)"\)/gu)) {
      const rel = match[1];
      if (rel !== undefined) {
        const assetPath = `/api/preview/zh-CN/assets/${rel.slice(2)}`;
        if (!seenScriptPaths.has(assetPath)) {
          queue.push(assetPath);
        }
      }
    }
  }
  return { cssTexts, scriptTexts };
}

async function runBuildAndWait(server: StudioServer): Promise<void> {
  const sse = await SseReader.open(server.url, server.token);
  try {
    const res = await api(server, 'POST', '/api/build', { body: {} });
    expect(res.status).toBe(202);
    const taskId = ((res.json() as ApiEnvelope).value?.['taskId'] as string | undefined) ?? '';
    expect(taskId).not.toBe('');
    const done = await sse.next(
      (event) => event.type === 'task.done' && event['taskId'] === taskId,
    );
    expect(done['ok'], JSON.stringify(done)).toBe(true);
    const ready = await sse.next((event) => event.type === 'preview.ready');
    expect(ready['locales']).toEqual(['zh-CN']);
  } finally {
    await sse.close();
  }
}

async function runPublishAndWait(server: StudioServer): Promise<void> {
  const sse = await SseReader.open(server.url, server.token);
  try {
    const res = await api(server, 'POST', '/api/publish', { body: {} });
    expect(res.status).toBe(202);
    const taskId = ((res.json() as ApiEnvelope).value?.['taskId'] as string | undefined) ?? '';
    expect(taskId).not.toBe('');
    const done = await sse.next(
      (event) => event.type === 'task.done' && event['taskId'] === taskId,
    );
    expect(done['ok'], JSON.stringify(done)).toBe(true);
  } finally {
    await sse.close();
  }
}

const cleanups: Array<() => Promise<void>> = [];
afterAll(async () => {
  for (const fn of cleanups.splice(0)) {
    await fn();
  }
});

describe('Studio multi-variant save -> build -> preview -> publish -> check-export -> export flow', () => {
  it('switches page block variantId + params via /api/save and updates preview HTML/CSS/scripts, exported ZIP, check-export, and per-variant thumb/preview routes', async () => {
    const defaultHtml =
      '<div class="hero-stage-default" data-variant-stage="default-stage"><h2>{{text.headline}}</h2></div>\n';
    const defaultCss =
      '.hero-stage-default { display: block; color: inherit; line-height: 1.735; }\n';
    const defaultScript =
      'export function init({ root, params }) {\n' +
      '  root.dataset.variantInit = "default-ribbon-init";\n' +
      '  root.dataset.ribbonLabel = String(params.ribbonLabel ?? "");\n' +
      '  return () => {};\n' +
      '}\n';

    const splitHtml =
      '<div class="hero-stage-split" data-variant-stage="split-stage"><h2>{{text.headline}}</h2></div>\n';
    const splitCss =
      '.hero-stage-split { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; color: inherit; }\n';
    const splitScript =
      'export function init({ root, params }) {\n' +
      '  root.dataset.variantInit = "split-grid-init";\n' +
      '  root.dataset.splitRatio = String(params.splitRatio ?? "");\n' +
      '  return () => {};\n' +
      '}\n';

    const defaultDarkThumb = Buffer.concat([MINIMAL_WEBP, Buffer.from('thumb-default-dark')]);
    const defaultLightThumb = Buffer.concat([MINIMAL_WEBP, Buffer.from('thumb-default-light')]);
    const splitDarkThumb = Buffer.concat([MINIMAL_WEBP, Buffer.from('thumb-split-dark')]);
    const splitLightThumb = Buffer.concat([MINIMAL_WEBP, Buffer.from('thumb-split-light')]);

    const multi = buildBlock({
      id: BLOCK_ID,
      version: BLOCK_VERSION,
      html: defaultHtml,
      css: defaultCss,
      script: defaultScript,
    });
    multi.files['variants/split/index.html'] = splitHtml;
    multi.files['variants/split/style.css'] = splitCss;
    multi.files['variants/split/script.mjs'] = splitScript;

    const family = await setupFamily({
      family: (manifest) => {
        manifest.id = FAMILY_ID;
        manifest.provenance = { status: 'approved', archiveBatch: 'w2-save-export-test' };
      },
      blocks: [
        {
          build: multi,
          mutate: (manifest) => {
            manifest.styleFamilyId = FAMILY_ID;
            manifest.provenance = { status: 'approved', archiveBatch: 'w2-save-export-test' };
            manifest.pageKinds = ['home', 'custom'];
            manifest.inputs = [
              {
                name: 'headline',
                type: 'text',
                required: true,
                role: 'content',
                localizable: true,
              },
            ];
            manifest.preview = {
              thumbnail: 'thumb-dark.webp',
              thumbnailDark: 'thumb-dark.webp',
              thumbnailLight: 'thumb-light.webp',
              sourceViewport: 'desktop-1280',
            };

            const defaultVariant = manifest.variants[0]!;
            defaultVariant.name = { 'zh-CN': '经典开场', en: 'Classic Stage' };
            defaultVariant.description = {
              'zh-CN': '单栏标准视觉舞台',
              en: 'Single-column classic hero stage',
            };
            defaultVariant.preview = {
              thumbnail: 'thumb-dark.webp',
              thumbnailDark: 'thumb-dark.webp',
              thumbnailLight: 'thumb-light.webp',
              sourceViewport: 'desktop-1280',
            };
            defaultVariant.paramsSchema = {
              type: 'object',
              properties: { ribbonLabel: { type: 'string', default: 'default-ribbon' } },
              additionalProperties: false,
            };

            manifest.variants.push({
              id: 'split',
              name: { 'zh-CN': '双栏对比', en: 'Split Stage' },
              description: {
                'zh-CN': '左右分栏非对称舞台',
                en: 'Asymmetric two-column split stage',
              },
              preview: {
                thumbnail: 'variants/split/thumb-dark.webp',
                thumbnailDark: 'variants/split/thumb-dark.webp',
                thumbnailLight: 'variants/split/thumb-light.webp',
                sourceViewport: 'desktop-1280',
              },
              files: {
                html: declaredFile('variants/split/index.html', splitHtml),
                css: declaredFile('variants/split/style.css', splitCss),
                script: declaredFile('variants/split/script.mjs', splitScript),
              },
              paramsSchema: {
                type: 'object',
                properties: {
                  splitRatio: { type: 'string', default: '50-50' },
                  columns: { type: 'integer', minimum: 2, maximum: 4, default: 2 },
                },
                additionalProperties: false,
              },
              capabilities: { provides: [] },
            });
          },
        },
      ],
      extraFiles: {
        [`blocks/${BLOCK_ID}/${BLOCK_VERSION}/thumb-dark.webp`]: defaultDarkThumb,
        [`blocks/${BLOCK_ID}/${BLOCK_VERSION}/thumb-light.webp`]: defaultLightThumb,
        [`blocks/${BLOCK_ID}/${BLOCK_VERSION}/variants/split/thumb-dark.webp`]: splitDarkThumb,
        [`blocks/${BLOCK_ID}/${BLOCK_VERSION}/variants/split/thumb-light.webp`]: splitLightThumb,
      },
    });
    cleanups.push(() => family.cleanup());

    const root = await freshDir('variant-save-export');
    await writeProjectV2(root, {
      schemaVersion: 2,
      site: {
        name: 'Variant Save Export Site',
        author: 'Studio QA',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: {
          id: family.family.id,
          version: family.family.version,
          digest: family.family.digest,
        },
        favicon: null,
        footer: { 'zh-CN': '页脚版权' },
        basePath: '',
      },
      settings: { params: { enabled: true } },
      navigation: [{ pageId: HOME_PAGE_ID, label: { 'zh-CN': '首页' }, order: 0 }],
      addresses: { 'zh-CN': { [HOME_PAGE_ID]: 'index' } },
    });

    await mkdir(join(root, 'content', 'pages'), { recursive: true });
    await mkdir(join(root, 'content', 'works'), { recursive: true });
    await writeFile(join(root, 'content', 'assets.json'), '[]', 'utf8');
    await writeFile(join(root, 'content', 'collections.json'), '[]', 'utf8');

    const baseLayout = {
      mode: 'blocks' as const,
      chrome: { navigation: 'neutral' as const, footer: 'neutral' as const },
    };
    const defaultBlock = {
      source: 'design' as const,
      instanceId: BLOCK_INSTANCE_ID,
      blockId: BLOCK_ID,
      blockVersion: BLOCK_VERSION,
      variantId: 'default',
      params: { ribbonLabel: 'obsidian-edition' },
      bindings: {
        headline: { type: 'text' as const, value: { 'zh-CN': '光影阶段测试' } },
      },
    };
    await writeFile(
      join(root, 'content', 'pages', `${HOME_PAGE_ID}.md`),
      writeFrontMatter(
        {
          id: HOME_PAGE_ID,
          kind: 'home',
          parentId: null,
          title: '首页',
          intro: { 'zh-CN': '' },
          inNavigation: true,
          order: 0,
          withdrawn: false,
          layout: { ...baseLayout, blocks: [defaultBlock] },
        },
        '',
      ),
      'utf8',
    );

    const server = await createStudioServer({
      root,
      appVersion: '0.0.0-test',
      builtinTemplatesDir: BUILTIN_TEMPLATES,
      productionStyleFamilyRoots: [family.root],
      runtimeVendorRoots: [RUNTIME_VENDORS_ROOT],
      backgroundDerivation: false,
      now: () => FIXED_NOW,
    });
    cleanups.push(() => stopServer(server, root));

    // Open project
    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect(opened.status).toBe(200);
    expect(opened.json()).toMatchObject({ ok: true });

    // Requirement 3: distinct per-variant thumbs & live block previews
    const defaultDarkRes = await fetch(
      `${server.url}/api/blocks/thumb/${FAMILY_ID}/${BLOCK_ID}/${BLOCK_VERSION}?variant=default&tone=dark`,
      { headers: { 'x-psb-token': server.token } },
    );
    const splitDarkRes = await fetch(
      `${server.url}/api/blocks/thumb/${FAMILY_ID}/${BLOCK_ID}/${BLOCK_VERSION}?variant=split&tone=dark`,
      { headers: { 'x-psb-token': server.token } },
    );
    const splitLightRes = await fetch(
      `${server.url}/api/blocks/thumb/${FAMILY_ID}/${BLOCK_ID}/${BLOCK_VERSION}?variant=split&tone=light`,
      { headers: { 'x-psb-token': server.token } },
    );
    expect(defaultDarkRes.status).toBe(200);
    expect(splitDarkRes.status).toBe(200);
    expect(splitLightRes.status).toBe(200);
    const defaultDarkBytes = Buffer.from(await defaultDarkRes.arrayBuffer());
    const splitDarkBytes = Buffer.from(await splitDarkRes.arrayBuffer());
    const splitLightBytes = Buffer.from(await splitLightRes.arrayBuffer());
    expect(defaultDarkBytes).toEqual(defaultDarkThumb);
    expect(splitDarkBytes).toEqual(splitDarkThumb);
    expect(splitLightBytes).toEqual(splitLightThumb);
    expect(splitDarkBytes.equals(defaultDarkBytes)).toBe(false);

    const blockPreviewDefault = await api(
      server,
      'GET',
      `/api/blocks/preview/${FAMILY_ID}/${BLOCK_ID}/${BLOCK_VERSION}?variant=default&locale=zh-CN`,
    );
    const blockPreviewSplit = await api(
      server,
      'GET',
      `/api/blocks/preview/${FAMILY_ID}/${BLOCK_ID}/${BLOCK_VERSION}?variant=split&locale=zh-CN`,
    );
    expect(blockPreviewDefault.status).toBe(200);
    expect(blockPreviewSplit.status).toBe(200);
    expect(blockPreviewDefault.text).toContain('data-variant-stage="default-stage"');
    expect(blockPreviewDefault.text).not.toContain('split-stage');
    expect(blockPreviewSplit.text).toContain('data-variant-stage="split-stage"');
    expect(blockPreviewSplit.text).not.toContain('default-stage');
    expect(blockPreviewDefault.text).not.toBe(blockPreviewSplit.text);

    const previewDefaultCssLinks = extractHrefs(
      blockPreviewDefault.text,
      /<link\s+rel="stylesheet"\s+href="([^"]+)"/gu,
    );
    const previewSplitCssLinks = extractHrefs(
      blockPreviewSplit.text,
      /<link\s+rel="stylesheet"\s+href="([^"]+)"/gu,
    );
    const previewDefaultCss = (
      await Promise.all(
        previewDefaultCssLinks.map(async (href) => (await api(server, 'GET', href)).text),
      )
    ).join('\n');
    const previewSplitCss = (
      await Promise.all(
        previewSplitCssLinks.map(async (href) => (await api(server, 'GET', href)).text),
      )
    ).join('\n');
    expect(previewDefaultCss).toContain('hero-stage-default');
    expect(previewDefaultCss).toContain('1.735');
    expect(previewDefaultCss).not.toContain('hero-stage-split');
    expect(previewSplitCss).toContain('hero-stage-split');
    expect(previewSplitCss).toContain('grid-template-columns: 1fr 1fr');
    expect(previewSplitCss).not.toContain('hero-stage-default');

    // Requirement 1: save layout with 'default' variant -> build -> preview & publish/check-export/export
    const saveDefault = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: HOME_PAGE_ID,
        patch: { layout: { ...baseLayout, blocks: [defaultBlock] } },
      },
    });
    expect(saveDefault.status).toBe(200);
    expect(saveDefault.json()).toMatchObject({ ok: true });

    await runBuildAndWait(server);
    const defaultPreviewHtml = await api(server, 'GET', '/api/preview/zh-CN/');
    expect(defaultPreviewHtml.status).toBe(200);
    expect(defaultPreviewHtml.text).toContain('data-variant-stage="default-stage"');
    expect(defaultPreviewHtml.text).toContain('hero-stage-default');
    expect(defaultPreviewHtml.text).not.toContain('split-stage');
    expect(defaultPreviewHtml.text).not.toContain('hero-stage-split');

    const defaultPreviewAssets = await fetchPreviewResources(server, defaultPreviewHtml.text);
    const defaultPreviewCss = defaultPreviewAssets.cssTexts.join('\n');
    const defaultPreviewJs = defaultPreviewAssets.scriptTexts.join('\n');
    expect(defaultPreviewCss).toContain('hero-stage-default');
    expect(defaultPreviewCss).toContain('1.735');
    expect(defaultPreviewCss).not.toContain('hero-stage-split');
    expect(defaultPreviewJs).toContain('"ribbonLabel":"obsidian-edition"');
    expect(defaultPreviewJs).toContain('default-ribbon-init');
    expect(defaultPreviewJs).not.toContain('split-grid-init');

    // Publish formal dist so check-export & export run against real 'default' artifacts
    await runPublishAndWait(server);
    const checkDefault = await api(server, 'POST', '/api/check-export', { body: {} });
    expect(checkDefault.status).toBe(200);
    expect(checkDefault.json()).toMatchObject({ ok: true, value: { counts: { problems: 0 } } });

    const exportDefault = await api(server, 'POST', '/api/export', { body: {} });
    expect(exportDefault.status).toBe(200);
    const exportDefaultBody = exportDefault.json() as ApiEnvelope;
    expect(exportDefaultBody.ok).toBe(true);
    const defaultZipPath = exportDefaultBody.value?.['out'] as string;
    expect(existsSync(defaultZipPath)).toBe(true);

    const defaultZip = readZip(await readFile(defaultZipPath));
    const defaultZipHtml = defaultZip.get('zh-CN/index.html')?.toString('utf8') ?? '';
    const defaultZipManifest = JSON.parse(
      defaultZip.get('zh-CN/site-manifest.json')?.toString('utf8') ?? '{}',
    ) as { pages?: Array<{ blocks?: Array<{ variantId: string }> }> };
    expect(defaultZipManifest.pages?.[0]?.blocks?.[0]?.variantId).toBe('default');
    expect(defaultZipHtml).toContain('data-variant-stage="default-stage"');
    expect(defaultZipHtml).not.toContain('split-stage');

    const defaultZipCss = [...defaultZip.entries()]
      .filter(([name]) => name.startsWith('zh-CN/assets/') && name.endsWith('.css'))
      .map(([, buf]) => buf.toString('utf8'))
      .join('\n');
    const defaultZipJs = [...defaultZip.entries()]
      .filter(([name]) => name.startsWith('zh-CN/assets/') && name.endsWith('.mjs'))
      .map(([, buf]) => buf.toString('utf8'))
      .join('\n');
    expect(defaultZipCss).toContain('hero-stage-default');
    expect(defaultZipCss).not.toContain('hero-stage-split');
    expect(defaultZipJs).toContain('"ribbonLabel":"obsidian-edition"');
    expect(defaultZipJs).toContain('default-ribbon-init');
    expect(defaultZipJs).not.toContain('split-grid-init');

    // Requirement 2: switch variantId + params via /api/save -> verify content/pages/*.md -> build -> preview -> publish -> export & check-export
    const splitBlock = {
      source: 'design' as const,
      instanceId: BLOCK_INSTANCE_ID,
      blockId: BLOCK_ID,
      blockVersion: BLOCK_VERSION,
      variantId: 'split',
      params: { splitRatio: '60-40', columns: 3 },
      bindings: {
        headline: { type: 'text' as const, value: { 'zh-CN': '光影阶段测试' } },
      },
    };
    const saveSplit = await api(server, 'POST', '/api/save', {
      body: {
        kind: 'page',
        id: HOME_PAGE_ID,
        patch: { layout: { ...baseLayout, blocks: [splitBlock] } },
      },
    });
    expect(saveSplit.status).toBe(200);
    expect(saveSplit.json()).toMatchObject({ ok: true });

    // Confirm persisted content/pages/<id>.md updated on disk
    const persistedRaw = await readFile(
      join(root, 'content', 'pages', `${HOME_PAGE_ID}.md`),
      'utf8',
    );
    expect(persistedRaw).toContain('variantId: split');
    expect(persistedRaw).toContain('splitRatio: 60-40');
    expect(persistedRaw).not.toContain('obsidian-edition');
    const pageDocs = await readPageDocuments(root);
    const savedDoc = pageDocs.find((doc) => doc.value.id === HOME_PAGE_ID);
    expect(savedDoc?.kind).toBe('v2');
    if (savedDoc?.kind === 'v2') {
      expect(savedDoc.value.layout.blocks[0]).toMatchObject({
        variantId: 'split',
        params: { splitRatio: '60-40', columns: 3 },
      });
    }

    // Build & verify /api/preview/ HTML, CSS, and scripts switched to 'split'
    await runBuildAndWait(server);
    const splitPreviewHtml = await api(server, 'GET', '/api/preview/zh-CN/');
    expect(splitPreviewHtml.status).toBe(200);
    expect(splitPreviewHtml.text).toContain('data-variant-stage="split-stage"');
    expect(splitPreviewHtml.text).toContain('hero-stage-split');
    expect(splitPreviewHtml.text).not.toContain('default-stage');
    expect(splitPreviewHtml.text).not.toContain('hero-stage-default');

    const splitPreviewAssets = await fetchPreviewResources(server, splitPreviewHtml.text);
    const splitPreviewCss = splitPreviewAssets.cssTexts.join('\n');
    const splitPreviewJs = splitPreviewAssets.scriptTexts.join('\n');
    expect(splitPreviewCss).toContain('hero-stage-split');
    expect(splitPreviewCss).toContain('grid-template-columns: 1fr 1fr');
    expect(splitPreviewCss).not.toContain('hero-stage-default');
    expect(splitPreviewCss).not.toContain('1.735');
    expect(splitPreviewJs).toContain('"splitRatio":"60-40"');
    expect(splitPreviewJs).toContain('"columns":3');
    expect(splitPreviewJs).toContain('split-grid-init');
    expect(splitPreviewJs).not.toContain('ribbonLabel');
    expect(splitPreviewJs).not.toContain('obsidian-edition');
    expect(splitPreviewJs).not.toContain('default-ribbon-init');

    // Publish switched formal dist -> check-export -> export ZIP
    await runPublishAndWait(server);
    const checkSplit = await api(server, 'POST', '/api/check-export', { body: {} });
    expect(checkSplit.status).toBe(200);
    expect(checkSplit.json()).toMatchObject({
      ok: true,
      value: {
        status: 'ok',
        counts: { pages: 1, problems: 0 },
      },
    });

    const exportSplit = await api(server, 'POST', '/api/export', { body: {} });
    expect(exportSplit.status).toBe(200);
    const exportSplitBody = exportSplit.json() as ApiEnvelope;
    expect(exportSplitBody.ok).toBe(true);
    const splitZipPath = exportSplitBody.value?.['out'] as string;
    expect(splitZipPath).not.toBe(defaultZipPath);
    expect(existsSync(splitZipPath)).toBe(true);

    const splitZip = readZip(await readFile(splitZipPath));
    const splitZipHtml = splitZip.get('zh-CN/index.html')?.toString('utf8') ?? '';
    const splitZipManifest = JSON.parse(
      splitZip.get('zh-CN/site-manifest.json')?.toString('utf8') ?? '{}',
    ) as { pages?: Array<{ blocks?: Array<{ variantId: string }> }> };
    expect(splitZipManifest.pages?.[0]?.blocks?.[0]?.variantId).toBe('split');
    expect(splitZipHtml).toContain('data-variant-stage="split-stage"');
    expect(splitZipHtml).toContain('hero-stage-split');
    expect(splitZipHtml).not.toContain('default-stage');
    expect(splitZipHtml).not.toContain('hero-stage-default');

    const splitZipCss = [...splitZip.entries()]
      .filter(([name]) => name.startsWith('zh-CN/assets/') && name.endsWith('.css'))
      .map(([, buf]) => buf.toString('utf8'))
      .join('\n');
    const splitZipJs = [...splitZip.entries()]
      .filter(([name]) => name.startsWith('zh-CN/assets/') && name.endsWith('.mjs'))
      .map(([, buf]) => buf.toString('utf8'))
      .join('\n');
    expect(splitZipCss).toContain('hero-stage-split');
    expect(splitZipCss).toContain('grid-template-columns: 1fr 1fr');
    expect(splitZipCss).not.toContain('hero-stage-default');
    expect(splitZipCss).not.toContain('1.735');
    expect(splitZipJs).toContain('"splitRatio":"60-40"');
    expect(splitZipJs).toContain('"columns":3');
    expect(splitZipJs).toContain('split-grid-init');
    expect(splitZipJs).not.toContain('ribbonLabel');
    expect(splitZipJs).not.toContain('obsidian-edition');
    expect(splitZipJs).not.toContain('default-ribbon-init');
  });
});
