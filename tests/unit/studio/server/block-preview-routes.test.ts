import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { createStudioServer } from '../../../../apps/studio/src/server/index.js';
import { computeManifestDigest } from '../../../../packages/templates/src/index.js';
import {
  addBlockVariant,
  buildBlock,
  declaredFile,
  setupFamily,
} from '../../templates/block-helpers.js';
import { FIXED_NOW, freshDir, stopServer } from './helpers.js';

const REPO_ROOT = resolve(fileURLToPath(new URL('../../../..', import.meta.url)));
const SWISS_FAMILY_ROOT = join(
  REPO_ROOT,
  'apps',
  'site-runtime',
  'style-families',
  'swiss-editorial',
);
const SOFT_FAMILY_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'style-families', 'soft-minimal');
const RUNTIME_VENDORS_ROOT = join(REPO_ROOT, 'apps', 'site-runtime', 'runtime-vendors');

const MINIMAL_WEBP = Buffer.from('UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=', 'base64');

async function makeTempVendorRoot(): Promise<{ root: string; cleanup: () => Promise<void> }> {
  const root = await mkdtemp(join(tmpdir(), 'psb-vendor-test-'));
  await mkdir(join(root, 'three'), { recursive: true });
  await writeFile(
    join(root, 'three', 'three.min.js'),
    'window.THREE = { REVISION: "test" };\n',
    'utf8',
  );
  return {
    root,
    cleanup: async () => {
      await rm(root, { recursive: true, force: true });
    },
  };
}

describe('Studio B1-4 read-only block thumb & live preview routes', () => {
  it('enforces desktop-token auth, blocks path traversal, and serves official dark/light thumbs with 200/304/404/400 without opening a project', async () => {
    const block = buildBlock({ id: 'thumb-demo' });
    const noThumbBlock = buildBlock({ id: 'no-thumb-demo' });
    const family = await setupFamily({
      family: (manifest) => {
        manifest.id = 'demo-thumb-family';
        manifest.provenance = { status: 'approved', archiveBatch: 'test-batch' };
      },
      blocks: [
        {
          build: block,
          mutate: (manifest) => {
            manifest.styleFamilyId = 'demo-thumb-family';
            manifest.provenance = { status: 'approved', archiveBatch: 'test-batch' };
            manifest.preview = {
              thumbnail: 'thumb-dark.webp',
              thumbnailDark: 'thumb-dark.webp',
              thumbnailLight: 'thumb-light.webp',
              sourceViewport: 'desktop-1280',
            };
          },
        },
        {
          build: noThumbBlock,
          mutate: (manifest) => {
            manifest.styleFamilyId = 'demo-thumb-family';
            manifest.provenance = { status: 'approved', archiveBatch: 'test-batch' };
          },
        },
      ],
    });
    const blockDir = join(family.root, 'blocks', 'thumb-demo', '1.0.0');
    const darkBytes = Buffer.concat([MINIMAL_WEBP, Buffer.from('dark')]);
    const lightBytes = Buffer.concat([MINIMAL_WEBP, Buffer.from('light')]);
    await writeFile(join(blockDir, 'thumb-dark.webp'), darkBytes);
    await writeFile(join(blockDir, 'thumb-light.webp'), lightBytes);

    const projectDir = await freshDir('thumb-unopened');
    const server = await createStudioServer({
      root: projectDir,
      appVersion: '0.0.0-test',
      productionStyleFamilyRoots: [family.root],
      now: () => FIXED_NOW,
    });

    try {
      // 1) Auth check: missing token -> 401; cross-site -> 403
      const noAuth = await fetch(
        `${server.url}/api/blocks/thumb/demo-thumb-family/thumb-demo/1.0.0`,
      );
      expect(noAuth.status).toBe(401);

      const crossSite = await fetch(
        `${server.url}/api/blocks/thumb/demo-thumb-family/thumb-demo/1.0.0`,
        {
          headers: { 'x-psb-token': server.token, 'sec-fetch-site': 'cross-site' },
        },
      );
      expect(crossSite.status).toBe(403);

      // 2) Dark thumb -> 200 + image/webp + ETag + Cache-Control (NO /api/open needed!)
      const darkRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-thumb-family/thumb-demo/1.0.0?tone=dark`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(darkRes.status).toBe(200);
      expect(darkRes.headers.get('content-type')).toBe('image/webp');
      expect(darkRes.headers.get('cache-control')).toBe('private, max-age=86400');
      const darkEtag = darkRes.headers.get('etag');
      expect(darkEtag).toBeTruthy();
      expect(Buffer.from(await darkRes.arrayBuffer())).toEqual(darkBytes);

      // 3) Conditional 304 on If-None-Match
      const notModified = await fetch(
        `${server.url}/api/blocks/thumb/demo-thumb-family/thumb-demo/1.0.0?tone=dark`,
        {
          headers: { 'x-psb-token': server.token, 'if-none-match': darkEtag! },
        },
      );
      expect(notModified.status).toBe(304);

      // 4) Light thumb -> 200 with distinct light bytes
      const lightRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-thumb-family/thumb-demo/1.0.0?tone=light`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(lightRes.status).toBe(200);
      expect(Buffer.from(await lightRes.arrayBuffer())).toEqual(lightBytes);

      // 5) Missing thumb -> 404; invalid query -> 400
      const missingRes = await fetch(
        `${server.url}/api/blocks/thumb/demo-thumb-family/no-thumb-demo/1.0.0`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(missingRes.status).toBe(404);

      const badTone = await fetch(
        `${server.url}/api/blocks/thumb/demo-thumb-family/thumb-demo/1.0.0?tone=sepia`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(badTone.status).toBe(400);

      // 6) Path traversal & invalid slug attempts -> 404
      for (const badPath of [
        '/api/blocks/thumb/demo-thumb-family/%2e%2e/1.0.0',
        '/api/blocks/thumb/..%2fdemo/thumb-demo/1.0.0',
        '/api/blocks/thumb/demo-thumb-family/thumb-demo/1.0',
        '/api/blocks/thumb/INVALID/thumb-demo/1.0.0',
      ]) {
        const res = await fetch(`${server.url}${badPath}`, {
          headers: { 'x-psb-token': server.token },
        });
        expect(res.status).toBe(404);
      }

      // 7) Zero unexpected disk writes in projectDir (only desktop .studio/session.json)
      const entries = await readdir(projectDir);
      expect(entries).toEqual(['.studio']);
    } finally {
      await stopServer(server, projectDir);
      await family.cleanup();
    }
  });

  it('renders official live preview HTML + subresources (CSS, WebP, MJS, on-demand three.js) with strict zero-unsafe-inline CSP', async () => {
    const vendor = await makeTempVendorRoot();
    const scriptSource =
      'export function init({ root }) { root.dataset.mounted = "yes"; return () => {}; }\n';
    const scriptedBlock = buildBlock({ id: 'stage-three-demo' });
    scriptedBlock.files['script.mjs'] = scriptSource;
    addBlockVariant(scriptedBlock, { id: 'compact' });
    const family = await setupFamily({
      family: (manifest) => {
        manifest.id = 'demo-preview-family';
        manifest.provenance = { status: 'approved', archiveBatch: 'test-batch' };
      },
      blocks: [
        {
          build: scriptedBlock,
          mutate: (manifest) => {
            manifest.styleFamilyId = 'demo-preview-family';
            manifest.provenance = { status: 'approved', archiveBatch: 'test-batch' };
            const firstVariant = manifest.variants[0]!;
            firstVariant.files.script = declaredFile('script.mjs', scriptSource);
            firstVariant.runtimeAssets = ['three'];
          },
        },
      ],
    });
    const projectDir = await freshDir('preview-official');
    const server = await createStudioServer({
      root: projectDir,
      appVersion: '0.0.0-test',
      productionStyleFamilyRoots: [SWISS_FAMILY_ROOT, SOFT_FAMILY_ROOT, family.root],
      runtimeVendorRoots: [vendor.root, RUNTIME_VENDORS_ROOT],
      now: () => FIXED_NOW,
    });

    try {
      // 1) Real official block (swiss-editorial/hero-scroll-aperture) without opening any project
      const heroRes = await fetch(
        `${server.url}/api/blocks/preview/swiss-editorial/hero-scroll-aperture/1.0.0?tone=light&locale=en&buttonKit=liquid-glass`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(heroRes.status).toBe(200);
      expect(heroRes.headers.get('content-type')).toBe('text/html; charset=utf-8');
      expect(heroRes.headers.get('cache-control')).toBe('no-store');
      const heroHtml = await heroRes.text();
      expect(heroHtml).toContain('Quiet Order in Natural Light');
      expect(heroHtml).not.toContain('unsafe-inline');
      expect(heroHtml).not.toContain('psb-neutral-state');
      // Normal block must NOT emit any .js vendor script
      expect(heroHtml).not.toMatch(/\/api\/blocks\/preview-asset\/[a-f0-9]+\.js/);

      // Fetch every referenced CSS and WebP asset from /api/blocks/preview-asset/:hash
      const heroAssets = [
        ...heroHtml.matchAll(
          /\/api\/blocks\/preview-asset\/([a-f0-9][a-f0-9_-]*\.(?:css|mjs|js|webp|woff2))/gu,
        ),
      ].map((m) => m[1]!);
      expect(heroAssets.some((key) => key.endsWith('.css'))).toBe(true);
      expect(heroAssets.some((key) => key.endsWith('.webp'))).toBe(true);

      for (const assetKey of new Set(heroAssets)) {
        const assetRes = await fetch(`${server.url}/api/blocks/preview-asset/${assetKey}`, {
          headers: { 'x-psb-token': server.token },
        });
        expect(assetRes.status).toBe(200);
        expect(assetRes.headers.get('cache-control')).toBe('private, max-age=3600, immutable');
        const etag = assetRes.headers.get('etag');
        expect(etag).toBeTruthy();
        if (assetKey.endsWith('.css')) {
          expect(assetRes.headers.get('content-type')).toBe('text/css; charset=utf-8');
        } else if (assetKey.endsWith('.webp')) {
          expect(assetRes.headers.get('content-type')).toBe('image/webp');
        }
        const recheck = await fetch(`${server.url}/api/blocks/preview-asset/${assetKey}`, {
          headers: { 'x-psb-token': server.token, 'if-none-match': etag! },
        });
        expect(recheck.status).toBe(304);
      }

      // 2) Official scripted + runtimeAssets:['three'] block loads both .js vendor and .mjs modules
      const threeRes = await fetch(
        `${server.url}/api/blocks/preview/demo-preview-family/stage-three-demo/1.0.0?variant=default&tone=dark&locale=zh-CN`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(threeRes.status).toBe(200);
      const threeHtml = await threeRes.text();
      const threeAssets = [
        ...threeHtml.matchAll(
          /\/api\/blocks\/preview-asset\/([a-f0-9][a-f0-9_-]*\.(?:css|mjs|js|webp|woff2))/gu,
        ),
      ].map((m) => m[1]!);
      const vendorJsKey = threeAssets.find((key) => key.endsWith('.js'));
      const bootMjsKey = threeAssets.find((key) => key.endsWith('.mjs'));
      expect(vendorJsKey).toBeTruthy();
      expect(bootMjsKey).toBeTruthy();

      const vendorRes = await fetch(`${server.url}/api/blocks/preview-asset/${vendorJsKey!}`, {
        headers: { 'x-psb-token': server.token },
      });
      expect(vendorRes.status).toBe(200);
      expect(vendorRes.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
      expect(await vendorRes.text()).toContain('window.THREE');

      const bootRes = await fetch(`${server.url}/api/blocks/preview-asset/${bootMjsKey!}`, {
        headers: { 'x-psb-token': server.token },
      });
      expect(bootRes.status).toBe(200);
      expect(bootRes.headers.get('content-type')).toBe('text/javascript; charset=utf-8');
      const bootSource = await bootRes.text();
      // Every relative "./<hash>.mjs" imported by boot.mjs must also resolve cleanly!
      for (const relMatch of bootSource.matchAll(/\.\/([a-f0-9]+\.mjs)/gu)) {
        const subRes = await fetch(`${server.url}/api/blocks/preview-asset/${relMatch[1]!}`, {
          headers: { 'x-psb-token': server.token },
        });
        expect(subRes.status).toBe(200);
      }

      // 3) Unknown variant / unknown block / invalid preview-asset hash -> 404
      const missingVariant = await fetch(
        `${server.url}/api/blocks/preview/demo-preview-family/stage-three-demo/1.0.0?variant=nonexistent`,
        { headers: { 'x-psb-token': server.token } },
      );
      expect(missingVariant.status).toBe(404);

      for (const badAsset of ['../secret.js', 'bad.html', 'not-found-1234.css', '%2e%2e.css']) {
        const res = await fetch(`${server.url}/api/blocks/preview-asset/${badAsset}`, {
          headers: { 'x-psb-token': server.token },
        });
        expect(res.status).toBe(404);
      }
    } finally {
      await stopServer(server, projectDir);
      await family.cleanup();
      await vendor.cleanup();
    }
  });

  it('supports server-session cookie auth AND origin=project custom block thumbs + live preview', async () => {
    const projectDir = await freshDir('preview-server-session');
    // Create a minimal valid v2 project with a private custom block
    const blockDir = join(projectDir, 'blocks', 'my-custom-card', '1.0.0');
    await mkdir(blockDir, { recursive: true });
    await writeFile(
      join(blockDir, 'index.html'),
      '<div class="my-card"><h2>{{text.title}}</h2></div>\n',
      'utf8',
    );
    await writeFile(join(blockDir, 'style.css'), '.my-card { padding: 24px; }\n', 'utf8');
    await writeFile(
      join(blockDir, 'script.mjs'),
      'export function init({ root }) { root.dataset.ok = "1"; return () => {}; }\n',
      'utf8',
    );
    await writeFile(join(blockDir, 'thumb-dark.webp'), MINIMAL_WEBP);
    const customManifest = {
      manifestVersion: 1,
      renderContractVersion: 4,
      id: 'my-custom-card',
      version: '1.0.0',
      name: { 'zh-CN': '我的私有卡片', en: 'My Custom Card' },
      category: 'custom',
      preview: {
        thumbnail: 'thumb-dark.webp',
        thumbnailDark: 'thumb-dark.webp',
      },
      pageKinds: ['home', 'custom'],
      inputs: [
        { name: 'title', type: 'text', required: false, role: 'content', localizable: true },
      ],
      variants: [
        {
          id: 'default',
          name: { 'zh-CN': '默认', en: 'Default' },
          files: {
            html: { path: 'index.html' },
            css: { path: 'style.css' },
            script: { path: 'script.mjs' },
          },
        },
      ],
    };
    await writeFile(
      join(blockDir, 'block.json'),
      JSON.stringify({ ...customManifest, digest: computeManifestDigest(customManifest) }, null, 2),
      'utf8',
    );
    await writeFile(
      join(projectDir, 'project.json'),
      JSON.stringify(
        {
          schemaVersion: 2,
          site: {
            name: 'Self-Hosted Demo',
            author: 'Tester',
            sourceLocale: 'zh-CN',
            locales: ['zh-CN'],
            styleFamily: null,
            favicon: null,
            footer: { 'zh-CN': 'Footer' },
            basePath: '',
          },
          settings: { params: { enabled: true } },
          navigation: [],
          addresses: { 'zh-CN': {} },
        },
        null,
        2,
      ),
      'utf8',
    );

    const server = await createStudioServer({
      root: projectDir,
      appVersion: '0.0.0-test',
      runtimeMode: 'server',
      authMode: 'server-session',
      productionStyleFamilyRoots: [SWISS_FAMILY_ROOT, SOFT_FAMILY_ROOT],
      now: () => FIXED_NOW,
    });

    try {
      // Unauthenticated -> 401
      const unauth = await fetch(
        `${server.url}/api/blocks/preview/soft-minimal/sm-open-stage/1.0.0`,
      );
      expect(unauth.status).toBe(401);

      // Setup password to receive psb_session cookie
      const setupRes = await fetch(`${server.url}/api/auth/setup`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: server.url,
          'sec-fetch-site': 'same-origin',
        },
        body: JSON.stringify({ password: 'TestPassword123!' }),
      });
      expect(setupRes.status).toBe(200);
      const setCookie = setupRes.headers.get('set-cookie');
      expect(setCookie).toContain('psb_session=');
      const cookieHeader = setCookie!.split(';')[0]!;

      // Official preview works with session cookie
      const previewRes = await fetch(
        `${server.url}/api/blocks/preview/soft-minimal/sm-open-stage/1.0.0?tone=dark&locale=ja`,
        { headers: { cookie: cookieHeader } },
      );
      expect(previewRes.status).toBe(200);
      const previewHtml = await previewRes.text();
      expect(previewHtml).toContain('北方の冬と都市の断片');

      // Project custom block thumb & live preview work with origin=project
      const projThumb = await fetch(
        `${server.url}/api/blocks/thumb/project/my-custom-card/1.0.0?origin=project&tone=dark`,
        { headers: { cookie: cookieHeader } },
      );
      expect(projThumb.status).toBe(200);
      expect(projThumb.headers.get('content-type')).toBe('image/webp');

      const projPreview = await fetch(
        `${server.url}/api/blocks/preview/project/my-custom-card/1.0.0?origin=project&locale=zh-CN`,
        { headers: { cookie: cookieHeader } },
      );
      expect(projPreview.status).toBe(200);
      const projHtml = await projPreview.text();
      expect(projHtml).toContain('光影之间的静默秩序');
      expect(projHtml).toMatch(/\/api\/blocks\/preview-asset\/[a-f0-9]+\.mjs/);
    } finally {
      await stopServer(server, projectDir);
    }
  });
});
