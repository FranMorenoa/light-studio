import { describe, expect, it } from 'vitest';

import { collectClosure } from '../../../packages/compose/src/index.js';
import {
  IDS,
  defaultAssets,
  defaultCollections,
  defaultPages,
  defaultWorks,
  fixedGallery,
  makeCollection,
  makePage,
  makeSingleWork,
  sectionModule,
} from './helpers.js';

function closureOf(overrides: {
  pages?: ReturnType<typeof defaultPages>;
  collections?: ReturnType<typeof defaultCollections>;
  works?: ReturnType<typeof defaultWorks>;
  assets?: ReturnType<typeof defaultAssets>;
  exclude?: { pageIds: readonly string[]; workIds: readonly string[] };
}) {
  return collectClosure({
    pages: overrides.pages ?? defaultPages(),
    collections: overrides.collections ?? defaultCollections(),
    works: overrides.works ?? defaultWorks(),
    assets: overrides.assets ?? defaultAssets(),
    ...(overrides.exclude === undefined ? {} : { exclude: overrides.exclude }),
  });
}

const assetIds = (result: ReturnType<typeof closureOf>): string[] =>
  result.ok ? result.value.map((asset) => asset.id) : [];

describe('collectClosure', () => {
  it('C-09：只返回页面引用到的素材，未引用的一律不出现', () => {
    const result = closureOf({});
    expect(result.ok).toBe(true);
    expect(assetIds(result)).toEqual([IDS.assetA, IDS.assetB]);
    // assetC 完全没被引用；assetD 只在撤下页的模块里，撤下页不参与取材。
    expect(assetIds(result)).not.toContain(IDS.assetC);
    expect(assetIds(result)).not.toContain(IDS.assetD);
  });

  it('follow 按 parentId 递归展开后代合集', () => {
    const collectionHome = makePage(IDS.pageHome, 'gallery', '首页', [
      sectionModule(IDS.collectionRoot, true),
    ]);
    const withDescendants = closureOf({ pages: [collectionHome] });
    expect(assetIds(withDescendants)).toEqual([IDS.assetA, IDS.assetB]);

    const withoutDescendants = closureOf({
      pages: [
        makePage(IDS.pageHome, 'gallery', '首页', [sectionModule(IDS.collectionRoot, false)]),
      ],
    });
    expect(assetIds(withoutDescendants)).toEqual([IDS.assetA]);
  });

  it('fixed 直接取 workIds，不读合集', () => {
    const page = makePage(IDS.pageGallery, 'gallery', '展列', [fixedGallery([IDS.workSeries])]);
    expect(assetIds(closureOf({ pages: [page] }))).toEqual([IDS.assetA, IDS.assetB]);

    const single = makePage(IDS.pageAbout, 'gallery', '关于', [fixedGallery([IDS.workSingle])]);
    expect(assetIds(closureOf({ pages: [single] }))).toEqual([IDS.assetA]);
  });

  it('exclude：被排除作品直接过滤，不报 work.missing，也不带出它的素材', () => {
    const page = makePage(IDS.pageGallery, 'gallery', '展列', [
      fixedGallery([IDS.workSeries, IDS.workSingle]),
    ]);
    const result = closureOf({
      pages: [page],
      exclude: { pageIds: [], workIds: [IDS.workSeries] },
    });
    expect(result.ok).toBe(true);
    expect(assetIds(result)).toEqual([IDS.assetA]);
  });

  it('exclude：被排除页面不参与取材', () => {
    const home = makePage(IDS.pageHome, 'home', '首页', [fixedGallery([IDS.workSeries])]);
    const gallery = makePage(IDS.pageGallery, 'gallery', '展列', [fixedGallery([IDS.workSingle])]);
    expect(assetIds(closureOf({ pages: [home, gallery] }))).toEqual([IDS.assetA, IDS.assetB]);
    expect(
      assetIds(
        closureOf({
          pages: [home, gallery],
          exclude: { pageIds: [IDS.pageHome], workIds: [] },
        }),
      ),
    ).toEqual([IDS.assetA]);
  });

  it('同一张图被多页引用时只出现一次', () => {
    const first = makePage(IDS.pageGallery, 'gallery', '一', [fixedGallery([IDS.workSingle])]);
    const second = makePage(IDS.pageAbout, 'about', '二', [fixedGallery([IDS.workSingle])]);
    expect(assetIds(closureOf({ pages: [first, second] }))).toEqual([IDS.assetA]);
  });

  it('合集缺失 → 失败，诊断 page.module_follow_missing', () => {
    const page = makePage(IDS.pageGallery, 'gallery', '展列', [
      sectionModule('01ARZ3NDEKTSV4RRFFQ69G5FC1', true),
    ]);
    const result = closureOf({ pages: [page] });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics.map((item) => item.code)).toContain('page.module_follow_missing');
    expect(result.diagnostics[0]?.params).toMatchObject({
      pageId: IDS.pageGallery,
      moduleIndex: 0,
      collectionId: '01ARZ3NDEKTSV4RRFFQ69G5FC1',
    });
  });

  it('作品缺失 → 失败，诊断 work.missing', () => {
    const page = makePage(IDS.pageGallery, 'gallery', '展列', [
      fixedGallery(['01ARZ3NDEKTSV4RRFFQ69G5FC2']),
    ]);
    const result = closureOf({ pages: [page] });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics.map((item) => item.code)).toContain('work.missing');
    expect(result.diagnostics[0]?.params).toMatchObject({
      workId: '01ARZ3NDEKTSV4RRFFQ69G5FC2',
      field: 'gallery.fixed.workIds',
    });
  });

  it('作品引用的素材缺失 → 失败，诊断 work.missing_asset', () => {
    const works = [makeSingleWork(IDS.workSingle, IDS.assetC)];
    const assets = defaultAssets().filter((asset) => asset.id !== IDS.assetC);
    const result = closureOf({ works, assets });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics.map((item) => item.code)).toContain('work.missing_asset');
    expect(result.diagnostics[0]?.params).toMatchObject({
      workId: IDS.workSingle,
      assetId: IDS.assetC,
      field: 'assetId',
    });
  });

  it('目录配图缺失 → 失败，诊断 media.missing_original', () => {
    const page = makePage(IDS.pageHome, 'home', '首页', [
      {
        type: 'catalog',
        entries: [
          {
            title: '坏图',
            intro: '',
            imageAssetId: '01ARZ3NDEKTSV4RRFFQ69G5FC3',
            target: { kind: 'missing' },
            showCount: false,
          },
        ],
      },
    ]);
    const result = closureOf({ pages: [page] });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics.map((item) => item.code)).toContain('media.missing_original');
  });

  it('合集父子成环 → 失败，诊断 collection.cycle 带环上 id', () => {
    const collections = [
      makeCollection(IDS.collectionRoot, IDS.collectionChild, [IDS.workSingle]),
      makeCollection(IDS.collectionChild, IDS.collectionRoot, [IDS.workSeries]),
    ];
    const page = makePage(IDS.pageGallery, 'gallery', '展列', [
      sectionModule(IDS.collectionRoot, true),
    ]);
    const result = closureOf({ pages: [page], collections });
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    const cycle = result.diagnostics.find((item) => item.code === 'collection.cycle');
    expect(cycle).toBeDefined();
    expect(cycle?.params['collectionId']).toBe(IDS.collectionRoot);
    expect(cycle?.params['ids']).toEqual([
      IDS.collectionRoot,
      IDS.collectionChild,
      IDS.collectionRoot,
    ]);
  });

  it('撤下页的模块不参与取材', () => {
    const withdrawn = makePage(
      IDS.pageWithdrawn,
      'custom',
      '撤下',
      [fixedGallery([IDS.workWithdrawn])],
      true,
    );
    expect(closureOf({ pages: [withdrawn] })).toEqual({ ok: true, value: [] });
  });

  it('空项目返回空闭包', () => {
    const result = closureOf({ pages: [], collections: [], works: [], assets: [] });
    expect(result).toEqual({ ok: true, value: [] });
  });
});
