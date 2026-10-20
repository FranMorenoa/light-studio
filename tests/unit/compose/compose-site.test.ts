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
  defaultAssets,
  makeComposeInput,
  makePage,
  makeProject,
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
});
