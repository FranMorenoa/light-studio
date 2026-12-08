import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { buildBlock, firstVariant, setupFamily } from '../../templates/block-helpers.js';
import { api, readBytes, startServerOnTypical, stopServer } from './helpers.js';

const ASSET_ID = '01JD8Q2W3X4Y5Z6A7B8C9DA001';
const MISSING_ASSET_ID = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';
const WORK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV701';
const INSTANCE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV702';

function makeV2Project(
  styleFamily: {
    readonly id: string;
    readonly version: string;
    readonly digest: string;
  } | null = null,
): Parameters<typeof writeProjectV2>[1] {
  return {
    schemaVersion: 2,
    site: {
      name: 'Stage 7 Asset & Fallback Test',
      author: 'Stage 7',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': { [PAGE_ID]: 'index' } },
  };
}

function extractCheckDiagnostics(payload: unknown): readonly Readonly<{
  code?: string;
  target?: { readonly id?: string };
  params?: Readonly<Record<string, unknown>>;
}>[] {
  const obj = payload as {
    readonly ok?: boolean;
    readonly errorKind?: string;
    readonly value?: { readonly report?: { readonly diagnostics?: readonly unknown[] } };
    readonly diagnostics?: readonly unknown[];
  };
  if (obj.ok === false && obj.errorKind !== 'diagnostics') {
    throw new Error(`unexpected check failure: ${JSON.stringify(obj)}`);
  }
  const list = obj.ok ? (obj.value?.report?.diagnostics ?? []) : (obj.diagnostics ?? []);
  return list as readonly Readonly<{
    code?: string;
    target?: { readonly id?: string };
    params?: Readonly<Record<string, unknown>>;
  }>[];
}

describe('S7-B1 asset projection and controlled save', () => {
  it('projects locationName/text/params with null GPS and saves controlled patches while preserving exif params', async () => {
    const { server, root } = await startServerOnTypical('s7-b1-asset-save');
    try {
      await writeProjectV2(root, makeV2Project());

      const assetsFile = join(root, 'content', 'assets.json');
      const rawAssets = JSON.parse(await readFile(assetsFile, 'utf8')) as Record<string, unknown>[];
      const idx = rawAssets.findIndex((item) => item['id'] === ASSET_ID);
      expect(idx).toBeGreaterThanOrEqual(0);
      rawAssets[idx] = {
        ...rawAssets[idx],
        title: '初始海潮',
        text: { 'zh-CN': '原始图注' },
        locationName: { 'zh-CN': '大连星海湾' },
        exif: {
          capturedAt: '2026-05-01T10:00:00.000Z',
          camera: 'Leica M11',
          lens: '35mm',
          focalLength: '35mm',
          aperture: 'f/2',
          shutter: '1/250',
          iso: 100,
          location: { lat: 31.2304, lon: 121.4737 },
          readOk: true,
        },
        params: [
          { key: 'camera', label: '相机', value: 'Leica M11', source: 'exif' },
          { key: 'film', label: '胶片', value: 'HP5', source: 'manual' },
        ],
      };
      await writeFile(assetsFile, `${JSON.stringify(rawAssets, null, 2)}\n`, 'utf8');

      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      const detailBefore = await api(server, 'GET', `/api/content/asset/${ASSET_ID}`);
      expect(detailBefore.json()).toMatchObject({
        ok: true,
        value: {
          id: ASSET_ID,
          title: '初始海潮',
          text: { 'zh-CN': '原始图注' },
          locationName: { 'zh-CN': '大连星海湾' },
          exif: { camera: 'Leica M11', location: null, readOk: true },
          params: [
            { key: 'camera', source: 'exif' },
            { key: 'film', value: 'HP5', source: 'manual' },
          ],
        },
      });
      const serializedBefore = JSON.stringify(detailBefore.json());
      expect(serializedBefore).not.toContain('31.2304');
      expect(serializedBefore).not.toContain('121.4737');

      const libBefore = await api(server, 'GET', '/api/library');
      const serializedLib = JSON.stringify(libBefore.json());
      expect(serializedLib).toContain('大连星海湾');
      expect(serializedLib).not.toContain('31.2304');
      expect(serializedLib).not.toContain('121.4737');

      const saveValid = await api(server, 'POST', '/api/save', {
        body: {
          kind: 'asset',
          id: ASSET_ID,
          patch: {
            title: '上海外滩晨光',
            text: { 'zh-CN': '清晨薄雾与外滩建筑剪影' },
            locationName: { 'zh-CN': '上海外滩' },
            params: [{ key: 'print', label: '暗房工艺', value: '手工银盐放大', source: 'manual' }],
          },
        },
      });
      expect(saveValid.json()).toMatchObject({ ok: true, value: { revision: 1 } });

      const diskAfterSave = JSON.parse(await readFile(assetsFile, 'utf8')) as Record<
        string,
        unknown
      >[];
      const savedAsset = diskAfterSave.find((item) => item['id'] === ASSET_ID);
      expect(savedAsset).toMatchObject({
        title: '上海外滩晨光',
        text: { 'zh-CN': '清晨薄雾与外滩建筑剪影' },
        locationName: { 'zh-CN': '上海外滩' },
        // 原始 GPS 仍在盘面（若原本带），但绝不外泄；同时保留原有 exif 来源参数
        exif: { location: { lat: 31.2304, lon: 121.4737 } },
        params: [
          { key: 'camera', label: '相机', value: 'Leica M11', source: 'exif' },
          { key: 'print', label: '暗房工艺', value: '手工银盐放大', source: 'manual' },
        ],
      });

      const detailAfter = await api(server, 'GET', `/api/content/asset/${ASSET_ID}`);
      expect(detailAfter.json()).toMatchObject({
        ok: true,
        value: {
          title: '上海外滩晨光',
          text: { 'zh-CN': '清晨薄雾与外滩建筑剪影' },
          locationName: { 'zh-CN': '上海外滩' },
          exif: { location: null },
        },
      });
      expect(JSON.stringify(detailAfter.json())).not.toContain('31.2304');

      // 传空白 locationName 会移除该字段
      const clearLoc = await api(server, 'POST', '/api/save', {
        body: {
          kind: 'asset',
          id: ASSET_ID,
          patch: { locationName: { 'zh-CN': '   ' } },
        },
      });
      expect(clearLoc.json()).toMatchObject({ ok: true });
      const detailCleared = await api(server, 'GET', `/api/content/asset/${ASSET_ID}`);
      const detailClearedValue = (detailCleared.json() as { value: Record<string, unknown> }).value;
      expect('locationName' in detailClearedValue).toBe(false);

      // 传 null locationName 同样允许
      await api(server, 'POST', '/api/save', {
        body: { kind: 'asset', id: ASSET_ID, patch: { locationName: { 'zh-CN': '临时地点' } } },
      });
      expect(
        (
          await api(server, 'POST', '/api/save', {
            body: { kind: 'asset', id: ASSET_ID, patch: { locationName: null } },
          })
        ).json(),
      ).toMatchObject({ ok: true });

      const snapshotBytes = await readBytes(assetsFile);

      // 拒绝技术字段 / 非法 source:'exif' / 非法 ULID / 不存在的 id
      for (const badBody of [
        { kind: 'asset', id: ASSET_ID, patch: { mime: 'image/webp' } },
        { kind: 'asset', id: ASSET_ID, patch: { sha256: '0'.repeat(64) } },
        { kind: 'asset', id: ASSET_ID, patch: { exif: null } },
        {
          kind: 'asset',
          id: ASSET_ID,
          patch: {
            params: [{ key: 'camera', label: '相机', value: 'Mock', source: 'exif' }],
          },
        },
        { kind: 'asset', id: 'not-a-ulid', patch: { title: 'x' } },
      ]) {
        const res = await api(server, 'POST', '/api/save', { body: badBody });
        expect(res.json()).toMatchObject({ ok: false, errorKind: 'usage' });
        expect(await readBytes(assetsFile)).toEqual(snapshotBytes);
      }

      const missingRes = await api(server, 'POST', '/api/save', {
        body: { kind: 'asset', id: MISSING_ASSET_ID, patch: { title: 'x' } },
      });
      expect(missingRes.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      expect(await readBytes(assetsFile)).toEqual(snapshotBytes);

      // 锁互斥拒写且零改盘
      const lockFile = join(root, '.lock');
      await writeFile(
        lockFile,
        JSON.stringify({
          pid: 999_999,
          host: 'OTHER-HOST',
          startedAt: '2026-10-18T00:00:00.000Z',
          appVersion: '0.0.0',
          mode: 'process',
        }),
        'utf8',
      );
      try {
        const lockedRes = await api(server, 'POST', '/api/save', {
          body: { kind: 'asset', id: ASSET_ID, patch: { title: '锁持有期不可写' } },
        });
        expect(lockedRes.json()).toMatchObject({ ok: false, errorKind: 'locked' });
        expect(await readBytes(assetsFile)).toEqual(snapshotBytes);
      } finally {
        await rm(lockFile, { force: true });
      }
    } finally {
      await stopServer(server, root);
    }
  });

  it('rejects asset save on v1 project with invalid-state and zero bytes touched', async () => {
    const { server, root } = await startServerOnTypical('s7-b1-v1-guard');
    try {
      const assetsFile = join(root, 'content', 'assets.json');
      const before = await readBytes(assetsFile);
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const res = await api(server, 'POST', '/api/save', {
        body: { kind: 'asset', id: ASSET_ID, patch: { title: 'v1 不可改写' } },
      });
      expect(res.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      expect(await readBytes(assetsFile)).toEqual(before);
    } finally {
      await stopServer(server, root);
    }
  });
});

describe('S7-B2 server acknowledgementDigest projection and check clearing', () => {
  it('computes real-time fallbackDigests and clears block.content_insufficient and block.fallback_unconfirmed on save & publish check', async () => {
    const declared = buildBlock();
    declared.manifest.inputs = [
      {
        name: 'photos',
        type: 'works',
        required: true,
        role: 'content',
        localizable: false,
        expand: 'cover',
      },
    ];
    const variant = firstVariant(declared.manifest);
    variant.paramsSchema = {
      type: 'object',
      additionalProperties: false,
      properties: {
        columns: {
          type: 'number',
          default: 2,
          title: { 'zh-CN': '列数', 'en-US': 'Columns' },
        },
      },
    };
    variant.contentRequirements = {
      photos: {
        capacityMode: 'flexible',
        minItems: 2,
        preferredItems: 3,
        insufficient: 'neutral-insufficient',
      },
    };

    const family = await setupFamily({
      blocks: [{ build: declared }],
      family: (value) => {
        value.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnTypical('s7-b2-fallback-digest', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      await writeProjectV2(
        root,
        makeV2Project({
          id: family.family.id,
          version: family.family.version,
          digest: family.family.digest,
        }),
      );
      const pagesDir = join(root, 'content', 'pages');
      await rm(pagesDir, { recursive: true, force: true });
      await mkdir(pagesDir, { recursive: true });
      const initialPage = {
        id: PAGE_ID,
        kind: 'home',
        title: '首页',
        intro: { 'zh-CN': '' },
        parentId: null,
        inNavigation: false,
        withdrawn: false,
        order: 0,
        layout: {
          mode: 'blocks',
          blocks: [
            {
              source: 'design',
              instanceId: INSTANCE_ID,
              family: {
                id: family.family.id,
                version: family.family.version,
                digest: family.family.digest,
              },
              blockId: 'fixture-block-1',
              blockVersion: '1.0.0',
              variantId: 'default',
              params: { columns: 2 },
              bindings: {
                photos: { type: 'works', workIds: [WORK_ID] },
              },
            },
          ],
          chrome: { navigation: 'neutral', footer: 'neutral' },
        },
      };
      const pageFile = join(pagesDir, `${PAGE_ID}.md`);
      await writeFile(pageFile, writeFrontMatter(initialPage, ''), 'utf8');

      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      // 未确认时 check(publish) 必然报 block.content_insufficient
      const beforeCheck = await api(server, 'POST', '/api/check', { body: { level: 'publish' } });
      const beforeCodes = extractCheckDiagnostics(beforeCheck.json())
        .filter((d) => d.target?.id === PAGE_ID)
        .map((d) => d.code);
      expect(beforeCodes).toContain('block.content_insufficient');

      // GET /api/content/page/:id 必须返回服务端真实 fallbackDigests
      const pageRes = await api(server, 'GET', `/api/content/page/${PAGE_ID}`);
      expect(pageRes.json()).toMatchObject({
        ok: true,
        value: {
          id: PAGE_ID,
          fallbackDigests: {
            [INSTANCE_ID]: {
              photos: expect.stringMatching(/^[0-9a-f]{64}$/u) as unknown,
            },
          },
        },
      });
      const initialDigest = (
        pageRes.json() as {
          value: { fallbackDigests: Record<string, Record<string, string>> };
        }
      ).value.fallbackDigests[INSTANCE_ID]!['photos']!;

      // 以服务端摘要写入 fallbacks 后保存，save/publish 两档 check 均应清零少图和未确认诊断
      const layoutWithConfirm = {
        ...initialPage.layout,
        blocks: [
          {
            ...initialPage.layout.blocks[0]!,
            fallbacks: {
              photos: {
                mode: 'neutral-insufficient',
                acknowledgedDigest: initialDigest,
              },
            },
          },
        ],
      };
      expect(
        (
          await api(server, 'POST', '/api/save', {
            body: { kind: 'page', id: PAGE_ID, patch: { layout: layoutWithConfirm } },
          })
        ).json(),
      ).toMatchObject({ ok: true });

      for (const level of ['save', 'publish'] as const) {
        const res = await api(server, 'POST', '/api/check', { body: { level } });
        const pageCodes = extractCheckDiagnostics(res.json())
          .filter((d) => d.target?.id === PAGE_ID)
          .map((d) => d.code);
        expect(pageCodes).not.toContain('block.content_insufficient');
        expect(pageCodes).not.toContain('block.fallback_unconfirmed');
      }

      // 仅改参数 columns: 3 但保留旧 digest → 实时只读接口给出新摘要；若直接不更新摘要保存，check 应重新暴露 block.fallback_unconfirmed
      const modifiedDraftLayout = {
        ...initialPage.layout,
        blocks: [
          {
            ...layoutWithConfirm.blocks[0]!,
            params: { columns: 3 },
          },
        ],
      };
      const pageBytesBeforeRealtime = await readBytes(pageFile);
      const realtimeRes = await api(
        server,
        'POST',
        `/api/content/page/${PAGE_ID}/fallback-digests`,
        {
          body: { locale: 'zh-CN', layout: modifiedDraftLayout },
        },
      );
      expect(realtimeRes.json()).toMatchObject({
        ok: true,
        value: {
          digests: {
            [INSTANCE_ID]: {
              photos: expect.stringMatching(/^[0-9a-f]{64}$/u) as unknown,
            },
          },
        },
      });
      // 只读接口不写盘、不取锁
      expect(await readBytes(pageFile)).toEqual(pageBytesBeforeRealtime);
      const nextDigest = (
        realtimeRes.json() as { value: { digests: Record<string, Record<string, string>> } }
      ).value.digests[INSTANCE_ID]!['photos']!;
      expect(nextDigest).not.toBe(initialDigest);

      expect(
        (
          await api(server, 'POST', '/api/save', {
            body: { kind: 'page', id: PAGE_ID, patch: { layout: modifiedDraftLayout } },
          })
        ).json(),
      ).toMatchObject({ ok: true });

      const staleCheck = await api(server, 'POST', '/api/check', { body: { level: 'publish' } });
      const staleCodes = extractCheckDiagnostics(staleCheck.json())
        .filter((d) => d.target?.id === PAGE_ID)
        .map((d) => d.code);
      expect(staleCodes).toContain('block.content_insufficient');
      expect(staleCodes).toContain('block.fallback_unconfirmed');

      // 用实时接口拿到新摘要重新确认并保存，诊断再次彻底清零
      const refreshedLayout = {
        ...initialPage.layout,
        blocks: [
          {
            ...modifiedDraftLayout.blocks[0]!,
            fallbacks: {
              photos: {
                mode: 'neutral-insufficient',
                acknowledgedDigest: nextDigest,
              },
            },
          },
        ],
      };
      expect(
        (
          await api(server, 'POST', '/api/save', {
            body: { kind: 'page', id: PAGE_ID, patch: { layout: refreshedLayout } },
          })
        ).json(),
      ).toMatchObject({ ok: true });

      for (const level of ['save', 'publish'] as const) {
        const res = await api(server, 'POST', '/api/check', { body: { level } });
        const pageCodes = extractCheckDiagnostics(res.json())
          .filter((d) => d.target?.id === PAGE_ID)
          .map((d) => d.code);
        expect(pageCodes).not.toContain('block.content_insufficient');
        expect(pageCodes).not.toContain('block.fallback_unconfirmed');
      }
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });

  it('clears bilingual (zh-CN + en-US) publish checks with a single acknowledgementDigest and invalidates when en-US asset text changes', async () => {
    const declared = buildBlock();
    declared.manifest.inputs = [
      {
        name: 'photos',
        type: 'works',
        required: true,
        role: 'content',
        localizable: false,
        expand: 'cover',
      },
    ];
    firstVariant(declared.manifest).contentRequirements = {
      photos: {
        capacityMode: 'flexible',
        minItems: 2,
        insufficient: 'neutral-insufficient',
      },
    };
    const family = await setupFamily({
      blocks: [{ build: declared }],
      family: (value) => {
        value.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnTypical('s7-b2-bilingual-digest', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const baseProject = makeV2Project({
        id: family.family.id,
        version: family.family.version,
        digest: family.family.digest,
      });
      await writeProjectV2(root, {
        ...baseProject,
        site: {
          ...baseProject.site,
          locales: ['zh-CN', 'en-US'],
          footer: { 'zh-CN': '', 'en-US': '' },
        },
        addresses: {
          'zh-CN': { [PAGE_ID]: 'index', [WORK_ID]: 'work-1' },
          'en-US': { [PAGE_ID]: 'en-home', [WORK_ID]: 'en-work-1' },
        },
      });
      const pagesDir = join(root, 'content', 'pages');
      await rm(pagesDir, { recursive: true, force: true });
      await mkdir(pagesDir, { recursive: true });
      const initialPage = {
        id: PAGE_ID,
        kind: 'home',
        title: '双语首页',
        intro: { 'zh-CN': '', 'en-US': '' },
        parentId: null,
        inNavigation: false,
        withdrawn: false,
        order: 0,
        layout: {
          mode: 'blocks',
          blocks: [
            {
              source: 'design',
              instanceId: INSTANCE_ID,
              family: {
                id: family.family.id,
                version: family.family.version,
                digest: family.family.digest,
              },
              blockId: 'fixture-block-1',
              blockVersion: '1.0.0',
              variantId: 'default',
              params: {},
              bindings: {
                photos: { type: 'works', workIds: [WORK_ID] },
              },
            },
          ],
          chrome: { navigation: 'neutral', footer: 'neutral' },
        },
      };
      await writeFile(join(pagesDir, `${PAGE_ID}.md`), writeFrontMatter(initialPage, ''), 'utf8');
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      const zhPageRes = await api(server, 'GET', `/api/content/page/${PAGE_ID}`);
      const digest = (
        zhPageRes.json() as {
          value: { fallbackDigests: Record<string, Record<string, string>> };
        }
      ).value.fallbackDigests[INSTANCE_ID]!['photos']!;

      const enRealtimeRes = await api(
        server,
        'POST',
        `/api/content/page/${PAGE_ID}/fallback-digests`,
        { body: { locale: 'en-US' } },
      );
      expect(
        (
          enRealtimeRes.json() as {
            value: { digests: Record<string, Record<string, string>> };
          }
        ).value.digests[INSTANCE_ID]!['photos'],
      ).toBe(digest);

      expect(
        (
          await api(server, 'POST', '/api/save', {
            body: {
              kind: 'page',
              id: PAGE_ID,
              patch: {
                layout: {
                  ...initialPage.layout,
                  blocks: [
                    {
                      ...initialPage.layout.blocks[0]!,
                      fallbacks: {
                        photos: { mode: 'neutral-insufficient', acknowledgedDigest: digest },
                      },
                    },
                  ],
                },
              },
            },
          })
        ).json(),
      ).toMatchObject({ ok: true });

      const passCheck = await api(server, 'POST', '/api/check', { body: { level: 'publish' } });
      const passCodes = extractCheckDiagnostics(passCheck.json())
        .filter((d) => d.target?.id === PAGE_ID)
        .map((d) => d.code);
      expect(passCodes).not.toContain('block.content_insufficient');
      expect(passCodes).not.toContain('block.fallback_unconfirmed');

      expect(
        (
          await api(server, 'POST', '/api/save', {
            body: {
              kind: 'asset',
              id: '01JD8Q2W3X4Y5Z6A7B8C9DA009',
              patch: { text: { 'zh-CN': '中文注解', 'en-US': 'Updated English caption' } },
            },
          })
        ).json(),
      ).toMatchObject({ ok: true });

      const invalidatedCheck = await api(server, 'POST', '/api/check', {
        body: { level: 'publish' },
      });
      const invalidatedCodes = extractCheckDiagnostics(invalidatedCheck.json())
        .filter((d) => d.target?.id === PAGE_ID)
        .map((d) => d.code);
      expect(invalidatedCodes).toContain('block.content_insufficient');
      expect(invalidatedCodes).toContain('block.fallback_unconfirmed');
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });
});
