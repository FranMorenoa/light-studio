import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import {
  AssetSchema,
  type Asset,
  type ParamItem,
} from '../../../../packages/core-schema/src/index.js';
import { canonicalJson, writeTextAtomic } from '../../../../packages/project-io/src/index.js';
import {
  api,
  freshDir,
  gitChangedPaths,
  gitCommitCount,
  initGitRepo,
  startServerOnTypical,
  startServerOnV2Site,
  stopServer,
  type StudioServer,
} from './helpers.js';

interface SharpExifOptions {
  readonly IFD0?: Readonly<Record<string, string>>;
  readonly IFD2?: Readonly<Record<string, string>>;
  readonly IFD3?: Readonly<Record<string, string>>;
}

interface SharpInstance {
  withExif(exif: SharpExifOptions): SharpInstance;
  jpeg(): SharpInstance;
  png(): SharpInstance;
  toFile(path: string): Promise<unknown>;
}

type SharpFactory = (input: {
  create: {
    width: number;
    height: number;
    channels: 3 | 4;
    background: { r: number; g: number; b: number; alpha?: number };
  };
}) => SharpInstance;

const MEDIA_PACKAGE_JSON = fileURLToPath(
  new URL('../../../../packages/media/package.json', import.meta.url),
);
const sharp = createRequire(MEDIA_PACKAGE_JSON)('sharp') as SharpFactory;

const cleanupList: Array<{ server: StudioServer; root: string }> = [];

afterEach(async () => {
  for (const item of cleanupList.splice(0)) {
    await stopServer(item.server, item.root);
  }
});

describe('Studio EXIF 导入入库、投影与老照片一键补扫', () => {
  it('v2 导入即真实写入 exif（禁止 GPS）与 params，并在 /api/state 与 /api/library 透传完整元数据', async () => {
    const { server, root } = await startServerOnV2Site('v2-import-exif', { git: true });
    cleanupList.push({ server, root });
    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect((opened.json() as { ok: boolean }).ok).toBe(true);

    const importSrc = await freshDir('v2-import-exif-src');
    const photoPath = join(importSrc, 'sunset.jpg');
    const plainPath = join(importSrc, 'plain.png');

    await sharp({
      create: { width: 16, height: 12, channels: 3, background: { r: 120, g: 80, b: 40 } },
    })
      .withExif({
        IFD0: { Make: 'NIKON CORPORATION', Model: 'NIKON Z f' },
        IFD2: {
          LensModel: 'NIKKOR Z 40mm f/2',
          FocalLength: '40/1',
          FNumber: '2/1',
          ExposureTime: '1/125',
          ISOSpeedRatings: '200',
          DateTimeOriginal: '2026:11:02 17:45:10',
        },
        IFD3: {
          GPSLatitudeRef: 'N',
          GPSLatitude: '31/1 14/1 12/1',
          GPSLongitudeRef: 'E',
          GPSLongitude: '121/1 28/1 36/1',
        },
      })
      .jpeg()
      .toFile(photoPath);

    await sharp({
      create: { width: 8, height: 8, channels: 4, background: { r: 20, g: 30, b: 40, alpha: 1 } },
    })
      .png()
      .toFile(plainPath);

    const scan = await api(server, 'POST', '/api/import/scan', { body: { directory: importSrc } });
    expect(scan.status).toBe(200);
    const scanPayload = scan.json() as {
      ok: boolean;
      value: { candidates: Array<{ path: string; fileName: string }> };
    };
    expect(scanPayload.ok).toBe(true);
    expect(scanPayload.value.candidates).toHaveLength(2);

    const apply = await api(server, 'POST', '/api/import/apply', {
      body: {
        directory: importSrc,
        files: scanPayload.value.candidates.map((candidate) => candidate.path),
        createWorks: false,
      },
    });
    expect(apply.status).toBe(200);
    const applyPayload = apply.json() as {
      ok: boolean;
      value: { imported: Array<{ assetId: string; originalPath: string }> };
    };
    expect(applyPayload.ok).toBe(true);
    expect(applyPayload.value.imported).toHaveLength(2);

    const assetsDisk = JSON.parse(
      await readFile(join(root, 'content', 'assets.json'), 'utf8'),
    ) as Asset[];
    const jpgAsset = assetsDisk.find((asset) => asset.title === 'sunset');
    const pngAsset = assetsDisk.find((asset) => asset.title === 'plain');

    expect(jpgAsset?.exif?.readOk).toBe(true);
    expect(jpgAsset?.exif?.location).toBeNull();
    expect(jpgAsset?.exif?.camera).toBe('NIKON Z f');
    expect(jpgAsset?.exif?.focalLength).toBe('40mm');
    expect(jpgAsset?.exif?.aperture).toBe('f/2');
    expect(jpgAsset?.exif?.shutter).toBe('1/125s');
    expect(jpgAsset?.exif?.iso).toBe(200);
    expect(jpgAsset?.params.some((item) => item.key === 'camera' && item.source === 'exif')).toBe(
      true,
    );
    expect(JSON.stringify(jpgAsset)).not.toMatch(/121\.|31\.2|gps/iu);

    expect(pngAsset?.exif?.readOk).toBe(false);
    expect(pngAsset?.exif?.location).toBeNull();
    expect(pngAsset?.params).toEqual([]);

    const state = await api(server, 'GET', '/api/state');
    const statePayload = state.json() as {
      ok: boolean;
      value: {
        assets?: Array<{
          id: string;
          importedAt: string;
          text: Record<string, string>;
          exif: Asset['exif'];
          params: ParamItem[];
        }>;
      };
    };
    expect(statePayload.ok).toBe(true);
    const stateSunset = statePayload.value.assets?.find((item) => item.id === jpgAsset?.id);
    expect(stateSunset?.importedAt).toBe(jpgAsset?.importedAt);
    expect(stateSunset?.text).toEqual({});
    expect(stateSunset?.exif?.location).toBeNull();
    expect(stateSunset?.exif?.camera).toBe('NIKON Z f');
    expect(stateSunset?.params).toEqual(jpgAsset?.params);

    const library = await api(server, 'GET', '/api/library');
    const libPayload = library.json() as {
      ok: boolean;
      value: {
        assets: Array<{
          id: string;
          importedAt: string;
          text: Record<string, string>;
          exif: Asset['exif'];
          params: ParamItem[];
        }>;
      };
    };
    expect(libPayload.ok).toBe(true);
    const libSunset = libPayload.value.assets.find((item) => item.id === jpgAsset?.id);
    expect(libSunset?.exif?.camera).toBe('NIKON Z f');
    expect(libSunset?.exif?.location).toBeNull();
    expect(libSunset?.params).toEqual(jpgAsset?.params);
  });

  it('POST /api/assets/rescan-exif 补扫缺失项、保留 manual、隔离提交、重复零提交，并拒 v1 与坏载荷', async () => {
    const { server, root } = await startServerOnV2Site('v2-rescan-exif', { git: false });
    cleanupList.push({ server, root });

    await mkdir(join(root, 'assets', 'originals'), { recursive: true });

    const oldJpgName = '0000000000000000000000000000000000000000000000000000000000000001.jpg';
    const oldJpgAbs = join(root, 'assets', 'originals', oldJpgName);
    await sharp({
      create: { width: 16, height: 12, channels: 3, background: { r: 80, g: 100, b: 120 } },
    })
      .withExif({
        IFD0: { Make: 'Leica Camera AG', Model: 'M11' },
        IFD2: { FocalLength: '35/1', FNumber: '2/1', ISOSpeedRatings: '64' },
        IFD3: {
          GPSLatitudeRef: 'N',
          GPSLatitude: '30/1 15/1 0/1',
          GPSLongitudeRef: 'E',
          GPSLongitude: '120/1 10/1 0/1',
        },
      })
      .jpeg()
      .toFile(oldJpgAbs);
    const oldBytes = await readFile(oldJpgAbs);
    const oldSha = createHash('sha256').update(oldBytes).digest('hex');

    const noExifPngName = '0000000000000000000000000000000000000000000000000000000000000002.png';
    const noExifPngAbs = join(root, 'assets', 'originals', noExifPngName);
    await sharp({
      create: { width: 8, height: 8, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } },
    })
      .png()
      .toFile(noExifPngAbs);
    const noExifBytes = await readFile(noExifPngAbs);
    const noExifSha = createHash('sha256').update(noExifBytes).digest('hex');

    const assets: Asset[] = [
      AssetSchema.parse({
        id: '01JD8Q2W3X4Y5Z6A7B8C9RESC1',
        sha256: oldSha,
        bytes: oldBytes.byteLength,
        mime: 'image/jpeg',
        width: 16,
        height: 12,
        originalPath: `assets/originals/${oldJpgName}`,
        importedAt: '2026-10-18T00:00:00.000Z',
        title: '老照片有相机',
        text: {},
        exif: null,
        params: [
          { key: 'camera', label: '相机', value: '手填徕卡 M11-P', source: 'manual' },
          { key: 'film', label: '胶片', value: 'Portra 400', source: 'manual' },
        ],
      }),
      AssetSchema.parse({
        id: '01JD8Q2W3X4Y5Z6A7B8C9RESC2',
        sha256: 'b'.repeat(64),
        bytes: 128,
        mime: 'image/jpeg',
        width: 10,
        height: 10,
        originalPath: 'assets/originals/already-valid.jpg',
        importedAt: '2026-10-18T00:00:00.000Z',
        title: '已有有效参数',
        text: {},
        exif: {
          capturedAt: null,
          camera: 'FUJIFILM GFX100 II',
          lens: null,
          focalLength: '55mm',
          aperture: null,
          shutter: null,
          iso: 100,
          location: null,
          readOk: true,
        },
        params: [{ key: 'camera', label: '相机', value: 'FUJIFILM GFX100 II', source: 'exif' }],
      }),
      AssetSchema.parse({
        id: '01JD8Q2W3X4Y5Z6A7B8C9RESC3',
        sha256: 'c'.repeat(64),
        bytes: 128,
        mime: 'image/jpeg',
        width: 10,
        height: 10,
        originalPath: 'assets/originals/missing-original.jpg',
        importedAt: '2026-10-18T00:00:00.000Z',
        title: '缺失原图',
        text: {},
        exif: null,
        params: [],
      }),
      AssetSchema.parse({
        id: '01JD8Q2W3X4Y5Z6A7B8C9RESC4',
        sha256: noExifSha,
        bytes: noExifBytes.byteLength,
        mime: 'image/png',
        width: 8,
        height: 8,
        originalPath: `assets/originals/${noExifPngName}`,
        importedAt: '2026-10-18T00:00:00.000Z',
        title: '老图无EXIF',
        text: {},
        exif: {
          capturedAt: null,
          camera: null,
          lens: null,
          focalLength: null,
          aperture: null,
          shutter: null,
          iso: null,
          location: null,
          readOk: false,
        },
        params: [],
      }),
    ];

    const assetsJsonPath = join(root, 'content', 'assets.json');
    await writeTextAtomic(assetsJsonPath, canonicalJson(assets));
    initGitRepo(root);
    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect((opened.json() as { ok: boolean }).ok).toBe(true);
    // 放一个无关未跟踪文件，验证只提交 content/assets.json 而不夹带无关改动。
    await writeFile(join(root, 'unrelated-note.txt'), 'keep out of git commit', 'utf8');

    const badPayload = await api(server, 'POST', '/api/assets/rescan-exif', {
      body: { unknownKey: true },
    });
    expect(badPayload.status).toBe(200);
    expect((badPayload.json() as { ok: boolean; errorKind?: string }).ok).toBe(false);
    expect((badPayload.json() as { ok: boolean; errorKind?: string }).errorKind).toBe('usage');

    const commitsBefore = gitCommitCount(root);
    const firstRescan = await api(server, 'POST', '/api/assets/rescan-exif', { body: {} });
    expect(firstRescan.status).toBe(200);
    expect(firstRescan.json()).toEqual({
      ok: true,
      value: {
        scanned: 3,
        updated: 1,
        skipped: 2,
        failed: 1,
        updatedIds: ['01JD8Q2W3X4Y5Z6A7B8C9RESC1'],
      },
    });

    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    expect(gitChangedPaths(root)).toEqual(['content/assets.json']);

    const afterDisk = JSON.parse(await readFile(assetsJsonPath, 'utf8')) as Asset[];
    const updatedAsset = afterDisk.find((item) => item.id === '01JD8Q2W3X4Y5Z6A7B8C9RESC1');
    expect(updatedAsset?.exif?.readOk).toBe(true);
    expect(updatedAsset?.exif?.location).toBeNull();
    expect(updatedAsset?.exif?.camera).toContain('M11');
    expect(updatedAsset?.exif?.focalLength).toBe('35mm');
    // 手填同键 camera 保留手填值，film 保留；其余参数由 EXIF 补齐。
    expect(updatedAsset?.params.filter((p) => p.key === 'camera')).toEqual([
      { key: 'camera', label: '相机', value: '手填徕卡 M11-P', source: 'manual' },
    ]);
    expect(updatedAsset?.params.some((p) => p.key === 'film' && p.source === 'manual')).toBe(true);
    expect(updatedAsset?.params.some((p) => p.key === 'focalLength' && p.source === 'exif')).toBe(
      true,
    );
    expect(JSON.stringify(afterDisk)).not.toMatch(/120\.|30\.25|gps/iu);

    const assetsBeforeSecond = await readFile(assetsJsonPath, 'utf8');
    const statBeforeSecond = await stat(assetsJsonPath);
    const secondRescan = await api(server, 'POST', '/api/assets/rescan-exif', { body: {} });
    expect(secondRescan.status).toBe(200);
    expect(secondRescan.json()).toEqual({
      ok: true,
      value: {
        scanned: 2,
        updated: 0,
        skipped: 3,
        failed: 1,
        updatedIds: [],
      },
    });
    expect(gitCommitCount(root)).toBe(commitsBefore + 1);
    expect(await readFile(assetsJsonPath, 'utf8')).toBe(assetsBeforeSecond);
    expect((await stat(assetsJsonPath)).mtimeMs).toBe(statBeforeSecond.mtimeMs);

    // v1 站点必须安全拒绝。
    const v1 = await startServerOnTypical('rescan-v1-reject');
    cleanupList.push(v1);
    const v1Open = await api(v1.server, 'POST', '/api/open', { body: { root: v1.root } });
    expect((v1Open.json() as { ok: boolean }).ok).toBe(true);
    const v1AssetsPath = join(v1.root, 'content', 'assets.json');
    const v1AssetsBefore = await readFile(v1AssetsPath, 'utf8');
    const v1Res = await api(v1.server, 'POST', '/api/assets/rescan-exif', { body: {} });
    expect(v1Res.status).toBe(200);
    expect((v1Res.json() as { ok: boolean; errorKind?: string }).ok).toBe(false);
    expect(['version', 'precondition']).toContain(
      (v1Res.json() as { errorKind?: string }).errorKind,
    );
    expect(await readFile(v1AssetsPath, 'utf8')).toBe(v1AssetsBefore);
  });
});
