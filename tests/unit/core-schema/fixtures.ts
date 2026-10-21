/**
 * 单测夹具：按 docs/specs/data-model.md §4–§6 各实体的最小合法样例。
 * 只放结构与边界，不放会变的业务参数；每个测试用例自己 spread 出坏样本。
 */
import type {
  Asset,
  Collection,
  Page,
  Project,
  SeriesWork,
  SingleWork,
} from '../../../packages/core-schema/src/index.js';

export const assetIdA = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
export const assetIdB = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
export const workIdA = '01ARZ3NDEKTSV4RRFFQ69G5FAX';
export const workIdB = '01ARZ3NDEKTSV4RRFFQ69G5FAY';
export const pageIdA = '01ARZ3NDEKTSV4RRFFQ69G5FAZ';
export const pageIdB = '01ARZ3NDEKTSV4RRFFQ69G5FB0';
export const collectionIdA = '01ARZ3NDEKTSV4RRFFQ69G5FB1';

export const assetFixture: Asset = {
  id: assetIdA,
  sha256: 'a'.repeat(64),
  bytes: 1024,
  mime: 'image/jpeg',
  width: 4000,
  height: 3000,
  originalPath: `assets/originals/${assetIdA}.jpg`,
  importedAt: '2026-10-18T10:00:00Z',
  title: '海边',
  text: { zh: '海边', en: 'Seaside' },
  exif: {
    capturedAt: '2026-10-18T09:00:00Z',
    camera: 'X-T5',
    lens: 'XF 23mm',
    focalLength: '23mm',
    aperture: 'f/2.8',
    shutter: '1/250',
    iso: 200,
    location: { lat: 31.2, lon: 121.5 },
    readOk: true,
  },
  params: [{ key: 'aperture', label: '光圈', value: 'f/2.8', source: 'exif' }],
};

export const singleWorkFixture: SingleWork = {
  id: workIdA,
  kind: 'single',
  title: '海边',
  text: { zh: '海边' },
  customFields: [{ key: 'location', label: '地点', value: '青岛' }],
  createdAt: '2026-10-18T10:00:00Z',
  withdrawn: false,
  assetId: assetIdA,
};

export const seriesWorkFixture: SeriesWork = {
  id: workIdB,
  kind: 'series',
  title: '一次旅行',
  text: { zh: '一次旅行' },
  customFields: [],
  createdAt: '2026-10-18T10:00:00Z',
  withdrawn: false,
  members: [assetIdA, assetIdB],
  coverAssetId: assetIdB,
  sceneNotes: { [assetIdA]: '清晨', [assetIdB]: '傍晚' },
};

export const collectionFixture: Collection = {
  id: collectionIdA,
  parentId: null,
  name: '旅行',
  order: 0,
  workIds: [workIdA, workIdB],
  withdrawn: false,
};

export const pageFixture: Page = {
  id: pageIdA,
  kind: 'gallery',
  parentId: null,
  title: '作品',
  intro: { zh: '作品合集' },
  modules: [
    {
      type: 'catalog',
      entries: [
        {
          title: '旅行',
          intro: '一次旅行',
          imageAssetId: assetIdA,
          target: { kind: 'page', pageId: pageIdA },
          showCount: true,
        },
      ],
    },
    {
      type: 'section',
      title: '精选',
      intro: {},
      source: { mode: 'follow', collectionId: collectionIdA, includeDescendants: true },
    },
    {
      type: 'gallery',
      title: '全部',
      source: { mode: 'fixed', workIds: [workIdA, workIdB] },
    },
  ],
  inNavigation: true,
  order: 0,
  withdrawn: false,
};

export const projectFixture: Project = {
  schemaVersion: 1,
  site: {
    name: '摄影集',
    author: '张三',
    sourceLocale: 'zh',
    locales: ['zh', 'en'],
    preset: 'default',
    favicon: null,
    footer: { zh: '© 2026' },
    basePath: '',
  },
  settings: { params: { enabled: true } },
  navigation: [{ pageId: pageIdB, label: { zh: '关于', en: 'About' }, order: 0 }],
  addresses: {
    zh: { [pageIdA]: 'works', [pageIdB]: 'about' },
    en: { [pageIdA]: 'works', [pageIdB]: 'about' },
  },
};
