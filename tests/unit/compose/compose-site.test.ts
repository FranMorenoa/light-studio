import { describe, expect, it } from 'vitest';

import { composeSite, finalizeManifest } from '../../../packages/compose/src/index.js';
import type {
  ComposedSite,
  RenderedPage,
  SiteManifest,
} from '../../../packages/core-schema/src/index.js';
import { sha256Hex } from '../../../packages/media/src/index.js';
import {
  IDS,
  catalogEntry,
  catalogModule,
  defaultAssets,
  defaultPages,
  fixedGallery,
  galleryModule,
  makeCollection,
  makeComposeInput,
  makePage,
  makeProject,
  makeSeriesWork,
  makeSingleWork,
  sectionModule,
  utf8,
} from './helpers.js';

const BUILT_AT = '2026-10-18T10:00:00.000Z';

async function compose(input = makeComposeInput()): Promise<ComposedSite> {
  const result = await composeSite(input);
  if (!result.ok) {
    throw new Error(`composeSite 失败：${result.diagnostics.map((item) => item.code).join(',')}`);
  }
  return result.value;
}

function renderAll(site: ComposedSite): RenderedPage[] {
  return site.pages.map((page) => ({
    kind: page.kind,
    path: page.path,
    html: `<!doctype html><title>${page.title}</title>`,
  }));
}

function finalize(site: ComposedSite): SiteManifest {
  return finalizeManifest({
    composed: site,
    rendered: renderAll(site),
    sha256Hex,
    builtAt: BUILT_AT,
  });
}

const pageById = (site: ComposedSite, id: string) => site.pages.find((page) => page.id === id);

describe('composeSite', () => {
  it('页面清单：首页落 index.html，其余落 <slug>/index.html，无地址的页不产出', async () => {
    const site = await compose();
    expect(pageById(site, IDS.pageHome)?.path).toBe('index.html');
    expect(pageById(site, IDS.pageGallery)?.path).toBe('gallery/index.html');
    expect(pageById(site, IDS.pageAbout)?.path).toBe('about/index.html');
    expect(pageById(site, IDS.pageDraft)).toBeUndefined();

    for (const page of site.pages) {
      if (page.path === 'index.html') {
        continue;
      }
      expect(page.path).toBe(`${page.address}/index.html`);
    }
    expect(site.pages.map((page) => page.path)).toEqual(
      [...site.pages.map((page) => page.path)].sort(),
    );
  });

  it('作品详情：本语言有地址的作品都产出 detail 页，layout 固定 detail-preset', async () => {
    const site = await compose();
    const single = pageById(site, IDS.workSingle);
    expect(single?.kind).toBe('detail');
    expect(single?.layout).toBe('detail-preset');
    expect(single?.page).toBeNull();
    expect(single?.work?.id).toBe(IDS.workSingle);
    expect(single?.title).toBe('单图作品');
    expect(single?.path).toBe('photo-one/index.html');

    const series = pageById(site, IDS.workSeries);
    expect(series?.kind).toBe('detail');
    expect(series?.path).toBe('photo-two/index.html');
  });

  it('详情页自带作品投影（G-1）：moduleData 单元素 gallery，组照全成员按序、cover 就位', async () => {
    const site = await compose();
    const series = pageById(site, IDS.workSeries);
    expect(series?.moduleData).toHaveLength(1);
    const data = series?.moduleData[0];
    expect(data?.type).toBe('gallery');
    expect(data?.entries).toEqual([]);
    const work = data?.works[0];
    expect(work?.work.id).toBe(IDS.workSeries);
    expect(work?.images.map((image) => image.assetId)).toEqual([IDS.assetA, IDS.assetB]);
    expect(work?.cover?.assetId).toBe(IDS.assetB);
    // 单图作品同样自带（一张）。
    const single = pageById(site, IDS.workSingle);
    expect(single?.moduleData[0]?.works[0]?.images.map((image) => image.assetId)).toEqual([
      IDS.assetA,
    ]);
  });

  it('参数开关（G-4）：enabled=false 时详情页 work 投影不带 customFields，true 时原样', async () => {
    const fields = [{ key: 'aperture', label: '光圈', value: 'f/2.8' }];
    const works = [{ ...makeSingleWork(IDS.workSingle, IDS.assetA), customFields: fields }];
    const off = await compose(makeComposeInput({ works }));
    expect(pageById(off, IDS.workSingle)?.work?.customFields).toEqual([]);

    const on = await compose(
      makeComposeInput({
        works,
        project: { ...makeProject(), settings: { params: { enabled: true } } },
      }),
    );
    expect(pageById(on, IDS.workSingle)?.work?.customFields).toEqual(fields);
  });

  it('撤下页：kind withdrawn、indexable false、modules 与 moduleData 置空', async () => {
    const site = await compose();
    const withdrawn = pageById(site, IDS.pageWithdrawn);
    expect(withdrawn?.kind).toBe('withdrawn');
    expect(withdrawn?.indexable).toBe(false);
    expect(withdrawn?.modules).toEqual([]);
    expect(withdrawn?.moduleData).toEqual([]);
    expect(withdrawn?.path).toBe('draft/index.html');

    const homeWorks = pageById(site, IDS.pageHome)?.moduleData.flatMap((data) =>
      data.works.map((work) => work.work.id),
    );
    expect(homeWorks).not.toContain(IDS.workWithdrawn);
  });

  it('hreflang：所有已发布同 id 的语言按 locale 升序，含自身', async () => {
    const site = await compose();
    expect(pageById(site, IDS.pageGallery)?.hreflang).toEqual([
      { locale: 'en', address: 'gallery-en' },
      { locale: 'zh', address: 'gallery' },
    ]);
    expect(pageById(site, IDS.pageHome)?.hreflang).toEqual([
      { locale: 'en', address: 'index' },
      { locale: 'zh', address: 'index' },
    ]);
    expect(pageById(site, IDS.workSingle)?.hreflang).toEqual([
      { locale: 'zh', address: 'photo-one' },
    ]);
  });

  it('五类 sourceFingerprints 齐全，renderer 按 D-067-6 公式计算', async () => {
    const site = await compose();
    expect(Object.keys(site.manifest.sourceFingerprints).sort()).toEqual([
      'assets',
      'content',
      'project',
      'renderer',
      'templates',
    ]);
    expect(site.manifest.sourceFingerprints.renderer).toBe(sha256Hex(utf8('v1\n1\ntool\n')));
    expect(site.manifest.presetDigest).toBe(site.manifest.sourceFingerprints.templates);
  });

  it('同输入两次构建，指纹与每页 inputDigest 完全相等', async () => {
    const input = makeComposeInput();
    const first = await compose(input);
    const second = await compose(input);
    expect(second.manifest.sourceFingerprints).toEqual(first.manifest.sourceFingerprints);
    expect(second.manifest.pages).toEqual(first.manifest.pages);
    expect(second.pages.map((page) => [page.id, page.inputDigest])).toEqual(
      first.pages.map((page) => [page.id, page.inputDigest]),
    );
  });

  it('每页 inputs 按 path 严格升序，含页面/作品/素材与 project.json、模板', async () => {
    const site = await compose();
    const gallery = pageById(site, IDS.pageGallery);
    expect(gallery).toBeDefined();
    const inputs = gallery?.inputs ?? [];
    const paths = inputs.map((entry) => entry.path);
    expect(paths).toContain(`content/pages/${IDS.pageGallery}.md`);
    expect(paths).toContain(`content/works/${IDS.workSeries}.md`);
    expect(paths).toContain('content/assets.json');
    expect(paths).toContain('project.json');
    expect(paths).toContain('templates/default/template.json');
    const assetA = defaultAssets().find((asset) => asset.id === IDS.assetA);
    expect(assetA).toBeDefined();
    if (assetA !== undefined) {
      expect(paths).toContain(assetA.originalPath);
    }
    for (let index = 1; index < paths.length; index += 1) {
      expect((paths[index - 1] ?? '') < (paths[index] ?? '')).toBe(true);
    }

    const detail = pageById(site, IDS.workSingle);
    const detailPaths = detail?.inputs.map((entry) => entry.path) ?? [];
    expect(detailPaths).toContain(`content/works/${IDS.workSingle}.md`);
  });

  it('assets 只含闭包内的图，按 assetId 升序，usedBy 是引用它的页面 id', async () => {
    const site = await compose();
    expect(site.assets.map((asset) => asset.assetId)).toEqual([IDS.assetA, IDS.assetB]);

    const artifactA = site.assets.find((asset) => asset.assetId === IDS.assetA);
    expect(artifactA?.files).toHaveLength(1);
    expect(artifactA?.files[0]?.w).toBe(480);
    // 清单里是产物路径（内容寻址短名），不是项目里的 `assets/public/<sha>/<w>.webp`（D-099）。
    expect(artifactA?.files[0]?.path).toBe(
      `assets/${(artifactA?.sha256 ?? '').slice(0, 12)}-480.webp`,
    );
    expect(artifactA?.usedBy).toEqual([...(artifactA?.usedBy ?? [])].sort());
    expect(artifactA?.usedBy).toContain(IDS.pageGallery);
    expect(artifactA?.usedBy).toContain(IDS.workSingle);
    expect(artifactA?.usedBy).toContain(IDS.workSeries);
  });

  it('inputCounts 统计去重实体数', async () => {
    const site = await compose();
    expect(site.manifest.inputCounts).toEqual({
      works: 2,
      assets: 2,
      pages: 4,
      collections: 2,
    });
  });

  it('exclude 作品：不进 fixed/follow 展开与详情页，专属素材与 inputCounts 一并裁剪', async () => {
    const site = await compose(
      makeComposeInput({ exclude: { pageIds: [], workIds: [IDS.workSeries] } }),
    );

    expect(pageById(site, IDS.workSeries)).toBeUndefined();
    expect(site.manifest.pages.some((page) => page.id === IDS.workSeries)).toBe(false);
    expect(site.manifest.inputCounts.works).toBe(1);

    const homeWorks =
      pageById(site, IDS.pageHome)?.moduleData.flatMap((data) =>
        data.works.map((work) => work.work.id),
      ) ?? [];
    expect(homeWorks).not.toContain(IDS.workSeries);
    const gallery = pageById(site, IDS.pageGallery)?.moduleData[0];
    expect(gallery?.works).toEqual([]);

    // assetB 只被 workSeries 使用；assetA 还被 workSingle 使用，所以只剩一张。
    expect(site.assets.map((asset) => asset.assetId)).toEqual([IDS.assetA]);
    expect(site.blocking.map((item) => item.code)).not.toContain('work.missing');
  });

  it('exclude 页面：页面与导航项消失，地址不输出，指向它的目录项目标置空', async () => {
    const project = makeProject();
    project.navigation = [
      { pageId: IDS.pageGallery, label: { zh: '展列' }, order: 1 },
      { pageId: IDS.pageHome, label: { zh: '首页' }, order: 0 },
    ];
    const site = await compose(
      makeComposeInput({
        project,
        exclude: { pageIds: [IDS.pageGallery], workIds: [] },
      }),
    );

    expect(pageById(site, IDS.pageGallery)).toBeUndefined();
    expect(site.manifest.pages.some((page) => page.id === IDS.pageGallery)).toBe(false);
    expect(site.navigation.map((entry) => entry.pageId)).toEqual([IDS.pageHome]);
    expect(site.pages.some((page) => page.address === 'gallery')).toBe(false);

    const homeCatalog = pageById(site, IDS.pageHome)?.moduleData[0];
    expect(homeCatalog?.entries[0]?.targetAddress).toBeNull();
    expect(site.warnings.map((item) => item.code)).toContain('page.catalog_target_missing');
  });

  it('exclude 页面：上一版 manifest 里该实体的 moved-alias 不结转', async () => {
    const first = finalize(await compose());
    const movedProject = makeProject();
    const zh = movedProject.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.pageGallery] = 'photos';
    }
    const second = await compose(
      makeComposeInput({
        project: movedProject,
        prevManifest: first,
        exclude: { pageIds: [IDS.pageGallery], workIds: [] },
      }),
    );
    expect(second.pages.some((page) => page.id === IDS.pageGallery)).toBe(false);
    expect(second.pages.some((page) => page.address === 'gallery')).toBe(false);
  });

  it('旧地址页：首构建不生成，第二次地址变化生成旧 slug 的 moved-alias', async () => {
    const first = await compose();
    expect(first.pages.some((page) => page.kind === 'moved-alias')).toBe(false);
    const firstManifest = finalize(first);

    const movedProject = makeProject();
    const zh = movedProject.addresses['zh'];
    expect(zh).toBeDefined();
    if (zh !== undefined) {
      zh[IDS.pageGallery] = 'photos';
    }

    const second = await compose(
      makeComposeInput({ project: movedProject, prevManifest: firstManifest }),
    );
    const alias = second.pages.find(
      (page) => page.kind === 'moved-alias' && page.address === 'gallery',
    );
    expect(alias).toBeDefined();
    expect(alias?.id).toBe(IDS.pageGallery);
    expect(alias?.path).toBe('gallery/index.html');
    expect(alias?.movedFrom).toBe('gallery');
    expect(alias?.movedTo).toEqual({
      address: 'photos',
      path: 'photos/index.html',
      title: '展列',
    });
    expect(alias?.indexable).toBe(false);
    expect(alias?.hreflang).toEqual([]);
    expect(alias?.modules).toEqual([]);
    expect(alias?.moduleData).toEqual([]);
    const movedPage = second.pages.find(
      (page) => page.id === IDS.pageGallery && page.kind === 'page',
    );
    expect(movedPage?.path).toBe('photos/index.html');
  });

  it('旧地址页结转：第三次改地址保留最近两次的旧 slug，movedTo 不重算', async () => {
    const first = finalize(await compose());
    const photosProject = makeProject();
    const zh = photosProject.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.pageGallery] = 'photos';
    }
    const second = await compose(makeComposeInput({ project: photosProject, prevManifest: first }));
    const secondManifest = finalize(second);

    const portfolioProject = makeProject();
    const zh2 = portfolioProject.addresses['zh'];
    if (zh2 !== undefined) {
      zh2[IDS.pageGallery] = 'portfolio';
    }
    const third = await compose(
      makeComposeInput({ project: portfolioProject, prevManifest: secondManifest }),
    );
    const aliases = third.pages.filter((page) => page.kind === 'moved-alias');
    expect(aliases.map((page) => page.address).sort()).toEqual(['gallery', 'photos']);

    const carried = aliases.find((page) => page.address === 'gallery');
    expect(carried?.movedTo).toEqual({
      address: 'photos',
      path: 'photos/index.html',
      title: '展列',
    });
    const fresh = aliases.find((page) => page.address === 'photos');
    expect(fresh?.movedTo?.address).toBe('portfolio');
  });

  it('目录目标缺失：warning 进 ComposedSite.warnings，目标地址为 null', async () => {
    const pages = [
      makePage(IDS.pageHome, 'home', '首页', [
        { type: 'catalog', entries: [catalogEntry({ title: '缺目标' })] },
      ]),
    ];
    const input = makeComposeInput({ pages, works: [], collections: [], assets: [] });
    const site = await compose(input);
    const codes = site.warnings.map((item) => item.code);
    expect(codes).toContain('page.catalog_target_missing');
    const entry = site.pages[0]?.moduleData[0]?.entries[0];
    expect(entry?.targetAddress).toBeNull();
    expect(entry?.targetPath).toBeNull();
  });

  it('合集缺失：页面仍产出，阻塞诊断记在该页 blocking 与 site.blocking', async () => {
    const pages = [
      makePage(IDS.pageGallery, 'gallery', '展列', [
        sectionModule('01ARZ3NDEKTSV4RRFFQ69G5FC4', true),
      ]),
    ];
    const site = await compose(makeComposeInput({ pages }));
    const gallery = pageById(site, IDS.pageGallery);
    expect(gallery).toBeDefined();
    expect(gallery?.blocking.map((item) => item.code)).toContain('page.module_follow_missing');
    expect(gallery?.moduleData).toEqual([{ type: 'section', entries: [], works: [] }]);
    expect(site.blocking.length).toBeGreaterThan(0);
  });

  it('locale 未声明 → 整体失败，诊断 project.locale_not_declared', async () => {
    const result = await composeSite(makeComposeInput({ locale: 'fr' }));
    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(result.diagnostics.map((item) => item.code)).toContain('project.locale_not_declared');
  });

  it('骨架 manifest 不含 builtAt/warnings，页面骨架不含 bytes/sha256', async () => {
    const site = await compose();
    expect('builtAt' in site.manifest).toBe(false);
    expect('warnings' in site.manifest).toBe(false);
    expect(site.manifest.schemaVersion).toBe(1);
    expect(site.manifest.locale).toBe('zh');
    expect(site.manifest.sourceLocale).toBe('zh');
    expect(site.manifest.preset).toBe('editorial-black');
    expect(site.manifest.site).toEqual({ name: '南方见', author: '测试作者', basePath: '' });
    const skeleton = site.manifest.pages[0];
    expect(skeleton).toBeDefined();
    expect(skeleton !== undefined && 'bytes' in skeleton).toBe(false);
    expect(skeleton !== undefined && 'sha256' in skeleton).toBe(false);
  });

  it('重名/重复地址不因排序丢失页面', async () => {
    const site = await compose();
    const ids = site.pages.map((page) => page.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain(IDS.pageHome);
    expect(ids).toContain(IDS.pageGallery);
    expect(ids).toContain(IDS.workSingle);
    expect(ids).toContain(IDS.workSeries);
  });

  it('撤下作品：详情地址落「此页已撤下」说明页，取材与素材按撤下过滤，取回后恢复 detail（ADR-0041）', async () => {
    const project = makeProject();
    const zh = project.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.workWithdrawn] = 'hidden-one';
    }
    const works = [
      makeSingleWork(IDS.workWithdrawn, IDS.assetD, '撤下作品', true),
      makeSingleWork(IDS.workSingle, IDS.assetA),
    ];
    const pages = [
      makePage(IDS.pageGallery, 'gallery', '展列', [
        fixedGallery([IDS.workWithdrawn, IDS.workSingle]),
      ]),
    ];
    const hidden = await compose(
      makeComposeInput({ project, pages, works, collections: [], assets: defaultAssets() }),
    );

    const landing = pageById(hidden, IDS.workWithdrawn);
    expect(landing?.kind).toBe('withdrawn');
    expect(landing?.indexable).toBe(false);
    expect(landing?.path).toBe('hidden-one/index.html');
    expect(landing?.work?.id).toBe(IDS.workWithdrawn);
    expect(landing?.modules).toEqual([]);
    expect(landing?.inputs.map((entry) => entry.path)).toContain(
      `content/works/${IDS.workWithdrawn}.md`,
    );

    // 引用它的页面按撤下语义呈现：fixed 展开静默过滤（同 D-162 排除口径），不报缺件。
    const galleryWorks =
      pageById(hidden, IDS.pageGallery)?.moduleData[0]?.works.map((item) => item.work.id) ?? [];
    expect(galleryWorks).toEqual([IDS.workSingle]);
    expect(hidden.blocking).toEqual([]);
    expect(hidden.warnings).toEqual([]);
    // 撤下作品的专属素材不进产物（站点不出现，ADR-0038 §2.6）。
    expect(hidden.assets.map((asset) => asset.assetId)).not.toContain(IDS.assetD);

    // restore：置回 false 后详情页恢复 kind detail。
    const restored = await compose(
      makeComposeInput({
        project,
        pages,
        works: works.map((work) => ({ ...work, withdrawn: false })),
        collections: [],
        assets: defaultAssets(),
      }),
    );
    expect(pageById(restored, IDS.workWithdrawn)?.kind).toBe('detail');
  });

  it('撤下合集：follow 不再展开其成员，子合集成员不受牵连（D-131 不级联，ADR-0041）', async () => {
    const collections = [
      makeCollection(IDS.collectionRoot, null, [IDS.workSingle], '根合集', true),
      makeCollection(IDS.collectionChild, IDS.collectionRoot, [IDS.workSeries]),
    ];
    const pages = [
      makePage(IDS.pageGallery, 'gallery', '展列', [galleryModule(IDS.collectionRoot, true)]),
    ];
    const site = await compose(makeComposeInput({ pages, collections }));

    const galleryWorks =
      pageById(site, IDS.pageGallery)?.moduleData[0]?.works.map((item) => item.work.id) ?? [];
    expect(galleryWorks).toEqual([IDS.workSeries]);
    // 撤下的合集不计入 inputCounts.collections（成员与合集本体都不参与取材）。
    expect(site.manifest.inputCounts.collections).toBe(1);
    // 引用处静默过滤，不报缺件。
    expect(site.blocking).toEqual([]);
  });

  it('目录计数：撤下的合集按「算不出」返回 null；正常合集中撤下作品不计入数字（ADR-0041）', async () => {
    const homeCatalog = catalogModule([
      catalogEntry({
        title: '作品',
        target: { kind: 'page', pageId: IDS.pageGallery },
        showCount: true,
      }),
    ]);
    const pages = [
      makePage(IDS.pageHome, 'home', '首页', [homeCatalog]),
      makePage(IDS.pageGallery, 'gallery', '展列', [galleryModule(IDS.collectionDraft)]),
    ];

    const hiddenCollection = await compose(
      makeComposeInput({
        pages,
        collections: [
          makeCollection(
            IDS.collectionDraft,
            null,
            [IDS.workSingle, IDS.workWithdrawn],
            '合集',
            true,
          ),
        ],
      }),
    );
    expect(pageById(hiddenCollection, IDS.pageHome)?.moduleData[0]?.entries[0]?.count).toBeNull();

    const mixed = await compose(
      makeComposeInput({
        pages,
        collections: [
          makeCollection(IDS.collectionDraft, null, [IDS.workSingle, IDS.workWithdrawn]),
        ],
        works: [
          makeSingleWork(IDS.workSingle, IDS.assetA),
          makeSingleWork(IDS.workWithdrawn, IDS.assetD, '撤下作品', true),
        ],
      }),
    );
    expect(pageById(mixed, IDS.pageHome)?.moduleData[0]?.entries[0]?.count).toBe(1);
  });

  it('删除页面落点：旧地址产物为 withdrawn 说明页，不进导航，manifest 含该产物（ADR-0041 §2.1）', async () => {
    const project = makeProject();
    const zh = project.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.pageDraft] = 'gone-page';
    }
    // 被删页面的陈旧导航条目：产物按 kind 过滤，落点页不进导航。
    project.navigation = [{ pageId: IDS.pageDraft, label: { zh: '旧页' }, order: 0 }];
    const site = await compose(
      makeComposeInput({
        project,
        pages: [makePage(IDS.pageHome, 'home', '首页')],
        works: [],
        collections: [],
        assets: [],
        deletedPages: [{ id: IDS.pageDraft, title: '草稿' }],
      }),
    );

    const landing = pageById(site, IDS.pageDraft);
    expect(landing?.kind).toBe('withdrawn');
    expect(landing?.path).toBe('gone-page/index.html');
    expect(landing?.title).toBe('草稿');
    expect(landing?.indexable).toBe(false);
    expect(landing?.movedTo).toBeNull();
    expect(landing?.modules).toEqual([]);
    expect(site.navigation).toEqual([]);
    expect(
      site.manifest.pages.some((page) => page.id === IDS.pageDraft && page.kind === 'withdrawn'),
    ).toBe(true);
  });

  it('删除页面落点：回收区缺失不生成；无本语言地址不生成；空标题回退 id（ADR-0038 §2.4 退化）', async () => {
    const project = makeProject();
    const zh = project.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.pageDraft] = 'gone-page';
    }
    const base = {
      project,
      pages: [makePage(IDS.pageHome, 'home', '首页')],
      works: [],
      collections: [],
      assets: [],
    };

    // 回收区缺失（deletedPages 缺省）→ 不生成、不报错。
    const withoutTrash = await compose(makeComposeInput(base));
    expect(pageById(withoutTrash, IDS.pageDraft)).toBeUndefined();

    // 清单有条目但该页在本语言无地址 → 无地址可落（D-021），不生成。
    const noAddress = await compose(
      makeComposeInput({
        ...base,
        project: makeProject(),
        deletedPages: [{ id: IDS.pageDraft, title: '草稿' }],
      }),
    );
    expect(pageById(noAddress, IDS.pageDraft)).toBeUndefined();

    // 空标题 → 回退 id 作兜底标题（与 trash.ts 的 subject 兜底同口径）。
    const fallbackTitle = await compose(
      makeComposeInput({ ...base, deletedPages: [{ id: IDS.pageDraft, title: '' }] }),
    );
    expect(pageById(fallbackTitle, IDS.pageDraft)?.title).toBe(IDS.pageDraft);
  });

  it('删除页面落点与 moved-alias 同址：地址变化场景优先，删除落点让位（ADR-0041 §2.1）', async () => {
    const first = finalize(await compose());
    const movedProject = makeProject();
    const zh = movedProject.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.pageGallery] = 'photos';
      // 被删除的页面恰好保留了 pageGallery 改地址前的旧 slug。
      zh[IDS.pageDraft] = 'gallery';
    }
    const second = await compose(
      makeComposeInput({
        project: movedProject,
        pages: defaultPages().filter((page) => page.id !== IDS.pageDraft),
        prevManifest: first,
        deletedPages: [{ id: IDS.pageDraft, title: '草稿' }],
      }),
    );
    expect(
      second.pages.some((page) => page.kind === 'moved-alias' && page.address === 'gallery'),
    ).toBe(true);
    expect(pageById(second, IDS.pageDraft)).toBeUndefined();
  });

  it('删除作品落点：照片在组照里 → moved-alias 落旧详情地址，去向指回组照详情（ADR-0038 §2.4 组照优先）', async () => {
    const site = await compose(
      makeComposeInput({
        // workSingle 已删（不在 works 里），其照片 assetA 是 workSeries 的成员。
        works: [makeSeriesWork(IDS.workSeries, [IDS.assetA, IDS.assetB], IDS.assetB)],
        collections: [],
        deletedWorks: [
          {
            id: IDS.workSingle,
            title: '单图作品',
            assetId: IDS.assetA,
            collectionIds: [],
          },
        ],
      }),
    );

    const landing = pageById(site, IDS.workSingle);
    expect(landing?.kind).toBe('moved-alias');
    expect(landing?.path).toBe('photo-one/index.html');
    expect(landing?.indexable).toBe(false);
    expect(landing?.movedTo?.address).toBe('photo-two');
    expect(landing?.movedTo?.path).toBe('photo-two/index.html');
    expect(landing?.movedTo?.title).toBe('组照作品');
    expect(
      site.manifest.pages.some((page) => page.id === IDS.workSingle && page.kind === 'moved-alias'),
    ).toBe(true);
  });

  it('删除作品落点：无组照 → 指回所属合集的呈现页（follow 该合集的页面，pages 顺序第一个）', async () => {
    const project = makeProject();
    const zh = project.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.pageCollection] = 'col-page';
      zh[IDS.pageAbout] = 'col-page-too';
    }
    const followColRoot = galleryModule(IDS.collectionRoot);
    const pages = [
      makePage(IDS.pageCollection, 'gallery', '合集呈现页', [followColRoot]),
      makePage(IDS.pageAbout, 'about', '另一个呈现页', [galleryModule(IDS.collectionRoot)]),
    ];
    const site = await compose(
      makeComposeInput({
        project,
        // workSingle 已删；assetId 为 null（照片不在任何组照）；合集的 workIds 在删除时
        // 已摘除该作品——落点只用 manifest 快照的 collectionIds。
        pages,
        works: [],
        collections: [makeCollection(IDS.collectionRoot, null, [])],
        assets: [],
        deletedWorks: [
          {
            id: IDS.workSingle,
            title: '单图作品',
            assetId: null,
            collectionIds: [IDS.collectionRoot],
          },
        ],
      }),
    );

    const landing = pageById(site, IDS.workSingle);
    expect(landing?.kind).toBe('moved-alias');
    expect(landing?.movedTo?.address).toBe('col-page');
    expect(landing?.movedTo?.title).toBe('合集呈现页');
  });

  it('删除作品落点：组照已撤下跳过、合集无呈现页/合集已删除退化 → 无去向 withdrawn 说明页', async () => {
    const project = makeProject();
    const zh = project.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.pageCollection] = 'col-page';
    }
    // ① 组照撤下 → 组照候选跳过，合集呈现页接住。
    const withWithdrawnSeries = await compose(
      makeComposeInput({
        project,
        pages: [
          makePage(IDS.pageCollection, 'gallery', '合集呈现页', [
            galleryModule(IDS.collectionRoot),
          ]),
        ],
        works: [
          makeSeriesWork(IDS.workSeries, [IDS.assetA, IDS.assetB], IDS.assetB, '组照作品', true),
        ],
        collections: [makeCollection(IDS.collectionRoot, null, [])],
        assets: [],
        deletedWorks: [
          {
            id: IDS.workSingle,
            title: '单图作品',
            assetId: IDS.assetA,
            collectionIds: [IDS.collectionRoot],
          },
        ],
      }),
    );
    const fallback = pageById(withWithdrawnSeries, IDS.workSingle);
    expect(fallback?.kind).toBe('moved-alias');
    expect(fallback?.movedTo?.address).toBe('col-page');

    // ② 合集自身已删除（不在 collections 里）且无组照 → 无去向 withdrawn。
    const degraded = await compose(
      makeComposeInput({
        project: makeProject(),
        pages: [],
        works: [],
        collections: [],
        assets: [],
        deletedWorks: [
          {
            id: IDS.workSingle,
            title: '单图作品',
            assetId: null,
            collectionIds: [IDS.collectionDraft],
          },
        ],
      }),
    );
    const withdrawn = pageById(degraded, IDS.workSingle);
    expect(withdrawn?.kind).toBe('withdrawn');
    expect(withdrawn?.movedTo).toBeNull();
    expect(withdrawn?.indexable).toBe(false);
    expect(withdrawn?.path).toBe('photo-one/index.html');
  });

  it('删除作品落点：回收区缺省不生成；无本语言地址不生成；地址被现有产物占用让位', async () => {
    // ① 回收区缺省（deletedWorks 缺省）→ 地址在、实体不在，也不生成落点。
    const withoutTrash = await compose(
      makeComposeInput({ pages: [], works: [], collections: [], assets: [] }),
    );
    expect(pageById(withoutTrash, IDS.workSingle)).toBeUndefined();

    // ② 被删作品在本语言没有地址 → 无地址可落（D-021）。
    const noAddress = await compose(
      makeComposeInput({
        pages: [],
        works: [],
        collections: [],
        assets: [],
        deletedWorks: [
          { id: IDS.workWithdrawn, title: '撤下作品', assetId: null, collectionIds: [] },
        ],
      }),
    );
    expect(pageById(noAddress, IDS.workWithdrawn)).toBeUndefined();

    // ③ 地址被现有产物占用（组照改用 photo-one）→ 落点让位。
    const project = makeProject();
    const zh = project.addresses['zh'];
    if (zh !== undefined) {
      zh[IDS.workSeries] = 'photo-one';
    }
    const occupied = await compose(
      makeComposeInput({
        project,
        works: [makeSeriesWork(IDS.workSeries, [IDS.assetB], IDS.assetB)],
        collections: [],
        assets: [],
        deletedWorks: [
          {
            id: IDS.workSingle,
            title: '单图作品',
            assetId: IDS.assetA,
            collectionIds: [],
          },
        ],
      }),
    );
    expect(pageById(occupied, IDS.workSingle)).toBeUndefined();
    expect(occupied.pages.filter((page) => page.address === 'photo-one')).toHaveLength(1);
  });
});
