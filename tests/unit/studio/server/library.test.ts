/**
 * Wave 4 S1 素材库只读面（studio-http.md §3）：
 * - `GET /api/state` 的 `assets` / `collections` 投影：字段照抄 AssetSummary /
 *   CollectionSummary，`counts` 四个数不受影响；
 * - `GET /api/content/asset/:id`：详情 + `usage` 反向引用（单图看 assetId、组照看
 *   members 含该 id），不在 assets.json 给 `not-found`；
 * - `GET /api/library`（ADR-0026 §3-5 拍板，2026-10-19）：素材带 usage 的聚合 +
 *   组照作品的 memberCount，支持 `?kind=` / `?q=` 服务端过滤。
 */

import { beforeAll, afterAll, describe, expect, it } from 'vitest';

import { api, startServerOnTypical, stopServer, type StudioServer } from './helpers.js';

const ASSET_RIDGE_01 = '01JD8Q2W3X4Y5Z6A7B8C9DA001';
const ASSET_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DA009';
const WORK_RIDGE_SERIES = '01JD8Q2W3X4Y5Z6A7B8C9DW001';
const WORK_SINGLE_FRAME = '01JD8Q2W3X4Y5Z6A7B8C9DW005';
const WORK_WILDERNESS = '01JD8Q2W3X4Y5Z6A7B8C9DW002';
const WORK_RIVERSIDE = '01JD8Q2W3X4Y5Z6A7B8C9DW003';
const WORK_NIGHT_WINDOW = '01JD8Q2W3X4Y5Z6A7B8C9DW004';
const COLLECTION_ROOT = '01JD8Q2W3X4Y5Z6A7B8C9DC001';
const COLLECTION_CHILD = '01JD8Q2W3X4Y5Z6A7B8C9DC002';
/** 合法 ULID 形状、夹具里没有的 id。 */
const MISSING_ASSET = '01JD8Q2W3X4Y5Z6A7B8C9DZZZZ';

let server: StudioServer;
let root: string;

interface Envelope {
  readonly ok: boolean;
  readonly value?: {
    readonly counts?: Record<string, number>;
    readonly assets?: readonly Record<string, unknown>[];
    readonly collections?: readonly Record<string, unknown>[];
    readonly series?: readonly Record<string, unknown>[];
    readonly id?: string;
    readonly path?: string;
    readonly mime?: string;
    readonly width?: number;
    readonly height?: number;
    readonly sha256?: string;
    readonly title?: string;
    readonly usage?: {
      readonly singleWorkId: string | null;
      readonly seriesWorkIds: readonly string[];
    };
  };
  readonly errorKind?: string;
  readonly precondition?: { readonly reason: string; readonly path?: string };
  readonly usage?: { readonly arg?: string };
}

beforeAll(async () => {
  const started = await startServerOnTypical('library-routes');
  server = started.server;
  root = started.root;
  const opened = await api(server, 'POST', '/api/open', { body: { root } });
  expect((opened.json() as { ok: boolean }).ok).toBe(true);
});

afterAll(async () => {
  if (server !== undefined && root !== undefined) {
    await stopServer(server, root);
  }
});

describe('GET /api/state 的 assets / collections 投影', () => {
  it('assets 字段照抄 AssetSummary（id, path, mime, width, height, sha256, title），path 是相对项目根的 originalPath', async () => {
    const response = await api(server, 'GET', '/api/state');
    const envelope = response.json() as Envelope;
    expect(response.status).toBe(200);
    expect(envelope.ok).toBe(true);
    const assets = envelope.value?.assets;
    expect(Array.isArray(assets)).toBe(true);
    expect(assets).toHaveLength(11);
    const first = assets?.find((asset) => asset['id'] === ASSET_RIDGE_01);
    expect(Object.keys(first ?? {}).sort()).toEqual(
      [
        'exif',
        'height',
        'id',
        'importedAt',
        'mime',
        'params',
        'path',
        'rawHeight',
        'rawWidth',
        'rotation',
        'sha256',
        'text',
        'title',
        'width',
      ].sort(),
    );
    expect(first).toEqual({
      id: ASSET_RIDGE_01,
      path: 'assets/originals/017f106070fc52d36283942ca5215e72bbf52dc864e8916fd84b39fbdb29fe07.png',
      mime: 'image/png',
      width: 8,
      height: 8,
      rawWidth: 8,
      rawHeight: 8,
      rotation: 0,
      sha256: '017f106070fc52d36283942ca5215e72bbf52dc864e8916fd84b39fbdb29fe07',
      title: '山径 01',
      importedAt: '2026-10-18T00:00:00.000Z',
      text: { 'zh-CN': '山径第一帧。', en: 'First frame on the ridge.' },
      exif: null,
      params: [],
    });
  });

  it('collections 字段照抄 CollectionSummary（id, parentId, name, order, memberCount, workIds），memberCount 是 workIds 长度（S4 起带 workIds）', async () => {
    const response = await api(server, 'GET', '/api/state');
    const envelope = response.json() as Envelope;
    const collections = envelope.value?.collections;
    expect(collections).toHaveLength(2);
    for (const collection of collections ?? []) {
      expect(Object.keys(collection).sort()).toEqual(
        ['id', 'memberCount', 'name', 'order', 'parentId', 'workIds'].sort(),
      );
    }
    expect(collections).toEqual([
      {
        id: COLLECTION_ROOT,
        parentId: null,
        name: '山野合集',
        order: 0,
        memberCount: 3,
        workIds: [WORK_RIDGE_SERIES, WORK_WILDERNESS, WORK_SINGLE_FRAME],
      },
      {
        id: COLLECTION_CHILD,
        parentId: COLLECTION_ROOT,
        name: '河岸子集',
        order: 0,
        memberCount: 2,
        workIds: [WORK_RIVERSIDE, WORK_NIGHT_WINDOW],
      },
    ]);
  });

  it('counts 四个数照旧，不受新列表影响', async () => {
    const response = await api(server, 'GET', '/api/state');
    const envelope = response.json() as Envelope;
    expect(envelope.value?.counts).toEqual({ pages: 4, works: 5, collections: 2, assets: 11 });
  });
});

describe('GET /api/content/asset/:id', () => {
  it('被组照引用的素材：usage.seriesWorkIds 列出引用它的组照，singleWorkId 为 null', async () => {
    const response = await api(server, 'GET', `/api/content/asset/${ASSET_RIDGE_01}`);
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value).toEqual({
      id: ASSET_RIDGE_01,
      path: 'assets/originals/017f106070fc52d36283942ca5215e72bbf52dc864e8916fd84b39fbdb29fe07.png',
      mime: 'image/png',
      width: 8,
      height: 8,
      rawWidth: 8,
      rawHeight: 8,
      rotation: 0,
      sha256: '017f106070fc52d36283942ca5215e72bbf52dc864e8916fd84b39fbdb29fe07',
      title: '山径 01',
      importedAt: '2026-10-18T00:00:00.000Z',
      text: { 'zh-CN': '山径第一帧。', en: 'First frame on the ridge.' },
      exif: null,
      params: [],
      usage: {
        singleWorkId: null,
        seriesWorkIds: [WORK_RIDGE_SERIES, WORK_SINGLE_FRAME],
      },
    });
  });

  it('被单图作品引用的素材：singleWorkId 命中，seriesWorkIds 为空', async () => {
    const response = await api(server, 'GET', `/api/content/asset/${ASSET_WILDERNESS}`);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    expect(envelope.value?.usage).toEqual({
      singleWorkId: WORK_WILDERNESS,
      seriesWorkIds: [],
    });
  });

  it('素材不在 assets.json → 200 { precondition: not-found, path 指向索引 }', async () => {
    const response = await api(server, 'GET', `/api/content/asset/${MISSING_ASSET}`);
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('precondition');
    expect(envelope.precondition).toEqual({ reason: 'not-found', path: 'content/assets.json' });
  });

  it('id 不是 ULID → 200 { errorKind: usage }', async () => {
    const response = await api(server, 'GET', '/api/content/asset/..%2Fescaped');
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('id');
  });
});

describe('GET /api/library（ADR-0026 §3-5 拍板：聚合路由）', () => {
  it('成功载荷：assets 带 usage（与 asset/:id 同一实现），series 是组照作品的 memberCount', async () => {
    const response = await api(server, 'GET', '/api/library');
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(true);
    const assets = envelope.value?.assets;
    expect(assets).toHaveLength(11);
    // LibraryAsset = AssetSummary 加 usage：字段集合 = 七字段 + usage。
    const ridge = assets?.find((asset) => asset['id'] === ASSET_RIDGE_01);
    expect(Object.keys(ridge ?? {}).sort()).toEqual(
      [
        'exif',
        'height',
        'id',
        'importedAt',
        'mime',
        'params',
        'path',
        'rawHeight',
        'rawWidth',
        'rotation',
        'sha256',
        'text',
        'title',
        'usage',
        'width',
      ].sort(),
    );
    expect(ridge?.['usage']).toEqual({
      singleWorkId: null,
      seriesWorkIds: [WORK_RIDGE_SERIES, WORK_SINGLE_FRAME],
    });
    // series 是组照作品（kind='series'）的 { id, memberCount }：夹具两条组照。
    expect(envelope.value?.series).toEqual([
      { id: WORK_RIDGE_SERIES, memberCount: 8 },
      { id: WORK_SINGLE_FRAME, memberCount: 1 },
    ]);
  });

  it('?kind=video 按 mime 前缀服务端过滤（夹具全是 png，命中 0）；?kind=image 全量', async () => {
    const videos = await api(server, 'GET', '/api/library?kind=video');
    const videosEnvelope = videos.json() as Envelope;
    expect(videosEnvelope.ok).toBe(true);
    expect(videosEnvelope.value?.assets).toHaveLength(0);
    expect(videosEnvelope.value?.series).toHaveLength(2);

    const images = await api(server, 'GET', '/api/library?kind=image');
    const imagesEnvelope = images.json() as Envelope;
    expect(imagesEnvelope.value?.assets).toHaveLength(11);
  });

  it('?q= 按标题与路径末段文件名大小写不敏感匹配', async () => {
    const byTitle = await api(server, 'GET', '/api/library?q=%E5%B1%B1%E5%BE%84');
    const byTitleEnvelope = byTitle.json() as Envelope;
    expect(byTitleEnvelope.ok).toBe(true);
    expect(byTitleEnvelope.value?.assets).toHaveLength(8);

    const byFileName = await api(server, 'GET', '/api/library?q=017f1060');
    const byFileNameEnvelope = byFileName.json() as Envelope;
    expect(byFileNameEnvelope.value?.assets).toHaveLength(1);
    expect(byFileNameEnvelope.value?.assets?.[0]?.['id']).toBe(ASSET_RIDGE_01);
  });

  it('kind 不是 image|video → 200 { errorKind: usage }', async () => {
    const response = await api(server, 'GET', '/api/library?kind=audio');
    expect(response.status).toBe(200);
    const envelope = response.json() as Envelope;
    expect(envelope.ok).toBe(false);
    expect(envelope.errorKind).toBe('usage');
    expect(envelope.usage?.arg).toBe('kind');
  });
});
