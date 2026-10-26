import { describe, expect, it } from 'vitest';

import type { ComposedModuleData, ComposedWork } from '../../../packages/core-schema/src/index.js';
import type { Work } from '../../../packages/core-schema/src/index.js';
import { loadTemplate } from '../../../packages/templates/src/index.js';
import { renderPage } from '../../../packages/site-runtime/src/index.js';

import { BUILTIN_TEMPLATES_DIR, CONTRACT_VERSION, failureCodes } from '../templates/helpers.js';
import {
  catalogEntry,
  catalogModule,
  composedImage,
  composedPage,
  composedSite,
  galleryModule,
  pageOf,
  renderContext,
  sectionModule,
  templateBundle,
  templateManifest,
} from './fixtures.js';

/** 真实内置预设：渲染标记必须能被它发布的 CSS 命中（template-contract §7）。 */
async function loadPreset(preset: string) {
  const result = await loadTemplate(`${BUILTIN_TEMPLATES_DIR}/${preset}`, {
    renderContractVersion: CONTRACT_VERSION,
  });
  if (!result.ok) {
    throw new Error(`预设 ${preset} 未通过加载校验：${failureCodes(result).join(', ')}`);
  }
  return result.value;
}

function catalogData(entries: ReturnType<typeof catalogEntry>[]): ComposedModuleData {
  return { type: 'catalog', entries, works: [] };
}

function homeOf(): ReturnType<typeof composedPage> {
  const entries = [
    catalogEntry(),
    catalogEntry({
      title: '无图',
      targetPath: 'gallery/index.html',
      image: { ...catalogEntry().image!, files: [], assetId: 'asset-no-files' },
    }),
    catalogEntry({ title: '无去向', targetPath: null, targetAddress: null, image: null }),
  ];
  return composedPage({
    modules: [catalogModule()],
    moduleData: [catalogData(entries)],
  });
}

function aboutOf(): ReturnType<typeof composedPage> {
  return composedPage({
    id: 'page-about',
    address: 'about',
    path: 'about/index.html',
    title: '关于',
    layout: 'about',
    page: pageOf({ id: 'p-about', kind: 'about', title: '关于', order: 1 }),
    modules: [sectionModule('关于')],
    moduleData: [{ type: 'section', entries: [], works: [] }],
    hreflang: [{ locale: 'zh-CN', address: 'about' }],
  });
}

describe('renderPage / 内置预设 editorial-black', () => {
  it('产出整页 HTML：lang / title / data-slot / 内联 CSS / 令牌块齐全', async () => {
    const bundle = await loadPreset('editorial-black');
    const site = composedSite([homeOf(), aboutOf()]);

    const result = await renderPage({ site, bundle, page: site.pages[0]!, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { html } = result.value;
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<html lang="zh-CN"');
    expect(html).toContain('<title>首页</title>');
    for (const slot of ['site.header', 'page.hero', 'page.body', 'page.footer']) {
      expect(html).toContain(`data-slot="${slot}"`);
    }
    // 内联 CSS 原样进入 <style>，textarea 之外不再改写。
    expect(html).toContain('.tpl-canvas {');
    expect(html).toContain("[data-slot='site.header']");
    // 令牌块 = tokenNames ∩ tokens.defaults（本夹具 ctx 只点名 4 个令牌；B2 S1 起
    // editorial-black 的 tokens.defaults 声明全部 23 个 allowed 令牌的黑金默认值，值与
    // packages/ui-tokens/src/tokens.css 逐字同源。升级裁决 2026-10-23：原断言
    // `:root{--radius: 0px;}` 随 defaults 扩充同步更新）。
    expect(html).toContain(
      ':root{--canvas: #111211;--ink: #f0eee6;--radius: 0px;--gold: #ddc28e;}',
    );
    expect(result.value).toMatchObject({ kind: 'page', path: 'index.html' });
  });

  it('链接是相对路径：可解析、不以 / 开头、指向 about/index.html', async () => {
    const bundle = await loadPreset('editorial-black');
    const site = composedSite([homeOf(), aboutOf()]);

    const result = await renderPage({ site, bundle, page: site.pages[0]!, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('href="about/index.html"');
    expect(result.value.html).not.toMatch(/href="\/[^/]/);
    expect(result.value.html).not.toContain('./../');
    expect(result.value.html).toContain('rel="alternate"');
  });

  it('hreflang alternate 目标跨语言（wave3 S4-c）：zh↔en 双向都指向对方语言的产物', async () => {
    const bundle = await loadPreset('editorial-black');
    // 双语 hreflang 集：本页 zh-CN 首页，en 侧地址 index-en；自指条目也在（D-018 含自身）。
    const home = composedPage({
      hreflang: [
        { locale: 'zh-CN', address: 'index' },
        { locale: 'en', address: 'index-en' },
      ],
    });
    const about = composedPage({
      id: 'page-about',
      address: 'about',
      path: 'about/index.html',
      title: '关于',
      layout: 'about',
      page: pageOf({ id: 'p-about', kind: 'about', title: '关于', order: 1 }),
      modules: [sectionModule('关于')],
      moduleData: [{ type: 'section', entries: [], works: [] }],
      hreflang: [
        { locale: 'zh-CN', address: 'about' },
        { locale: 'en', address: 'about-en' },
      ],
    });
    const site = composedSite([home, about]);

    // 首页（zh-CN 根）：自指 → 本语言根 index.html；en → ../en/index-en/index.html。
    const homeResult = await renderPage({
      site,
      bundle,
      page: site.pages[0]!,
      ctx: renderContext(),
    });
    expect(homeResult.ok).toBe(true);
    if (!homeResult.ok) {
      return;
    }
    expect(homeResult.value.html).toContain(
      '<link rel="alternate" hrefLang="zh-CN" href="index.html"/>',
    );
    expect(homeResult.value.html).toContain(
      '<link rel="alternate" hrefLang="en" href="../en/index-en/index.html"/>',
    );

    // 子目录页（zh-CN/about/）：自指 → 本语言该页（index.html，即自身）；en → ../../en/about-en/。
    const aboutResult = await renderPage({
      site,
      bundle,
      page: site.pages[1]!,
      ctx: renderContext(),
    });
    expect(aboutResult.ok).toBe(true);
    if (!aboutResult.ok) {
      return;
    }
    expect(aboutResult.value.html).toContain(
      '<link rel="alternate" hrefLang="zh-CN" href="index.html"/>',
    );
    expect(aboutResult.value.html).toContain(
      '<link rel="alternate" hrefLang="en" href="../../en/about-en/index.html"/>',
    );

    // basePath 非空：一律站根绝对路径（§8 互斥策略），en 目标带 basePath 与语言段。
    const basePathResult = await renderPage({
      site,
      bundle,
      page: site.pages[0]!,
      ctx: renderContext({ basePath: '/psb-site' }),
    });
    expect(basePathResult.ok).toBe(true);
    if (!basePathResult.ok) {
      return;
    }
    expect(basePathResult.value.html).toContain(
      '<link rel="alternate" hrefLang="en" href="/psb-site/en/index-en/index.html"/>',
    );
  });

  it('图片带 srcset / sizes；无文件或无图时不留残缺 <img>', async () => {
    const bundle = await loadPreset('editorial-black');
    const site = composedSite([homeOf()]);

    const result = await renderPage({ site, bundle, page: site.pages[0]!, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { html } = result.value;
    expect(html).toContain('srcset="assets/aaaaaaaaaaaa-480.webp 480w');
    expect(html).toContain('sizes="(min-width: 767px) 50vw, 100vw"');
    expect(html).toContain('width="1440"');
    expect(html).toContain('height="960"');
    // 没有原图路径 → 只有 data-asset-id 的容器，不引用不存在的文件。
    expect(html).toContain('data-asset-id="asset-no-files"');
    expect(html).not.toContain('src=""');
    // 目标为 missing（targetPath=null）的目录项不得变成可点链接。
    expect(html).toContain('无去向');
    expect(html).not.toContain('href=""');
  });

  it('子目录页面里的图片按页面深度推路径；basePath 非空时改站根绝对路径（D-099）', async () => {
    const bundle = await loadPreset('editorial-black');
    const nestedPage = composedPage({ address: 'one', path: 'works/one/index.html' });
    const nestedSite = composedSite([nestedPage]);
    const nested = await renderPage({
      site: nestedSite,
      bundle,
      page: nestedSite.pages[0]!,
      ctx: renderContext(),
    });
    expect(nested.ok).toBe(true);
    if (!nested.ok) {
      return;
    }
    // 页面在 works/one/ 下（两级深），图在站根的 assets/ 下 → 必须往上走两级，
    // 否则浏览器会去 works/one/assets/ 找。
    expect(nested.value.html).toContain('src="../../assets/aaaaaaaaaaaa-480.webp"');
    expect(nested.value.html).toContain('srcset="../../assets/aaaaaaaaaaaa-480.webp 480w');
    expect(nested.value.html).not.toContain('src="assets/');

    const basedSite = composedSite([nestedPage], { basePath: '/portfolio' });
    const based = await renderPage({
      site: basedSite,
      bundle,
      page: basedSite.pages[0]!,
      ctx: renderContext({ basePath: '/portfolio' }),
    });
    expect(based.ok).toBe(true);
    if (!based.ok) {
      return;
    }
    expect(based.value.html).toContain('src="/portfolio/assets/aaaaaaaaaaaa-480.webp"');
  });

  it('basePath 非空时所有站内链接改用站根绝对路径', async () => {
    const bundle = await loadPreset('editorial-black');
    const site = composedSite([homeOf(), aboutOf()], { basePath: '/portfolio' });
    site.manifest.site.basePath = '/portfolio';

    const result = await renderPage({
      site,
      bundle,
      page: site.pages[0]!,
      ctx: renderContext({ basePath: '/portfolio' }),
    });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('href="/portfolio/about/index.html"');
    expect(result.value.html).not.toContain('href="../');
  });

  it('indexable=false 的页面输出 noindex', async () => {
    const bundle = await loadPreset('editorial-black');
    const about = aboutOf();
    about.indexable = false;
    const site = composedSite([about]);

    const result = await renderPage({ site, bundle, page: about, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('<meta name="robots" content="noindex"/>');
  });
});

describe('renderPage / 未映射模块与渲染脚本', () => {
  it('未被插槽接受的模块兜底渲染并标 data-unmapped（§10.3）', async () => {
    const bundle = templateBundle({
      manifest: templateManifest({
        layouts: { home: ['site.header', 'page.body', 'page.footer'] },
        slots: [
          { name: 'site.header', accepts: [], required: true },
          { name: 'page.body', accepts: ['catalog'], required: true },
          { name: 'page.footer', accepts: [], required: true },
        ],
      }),
    });
    const page = composedPage({
      modules: [catalogModule(), sectionModule('未映射章节')],
      moduleData: [catalogData([catalogEntry()]), { type: 'section', entries: [], works: [] }],
    });
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('data-unmapped="true"');
    expect(result.value.html).toContain('未映射章节');
  });

  it('有 rendererScript 时把片段插进 data-renderer 容器', async () => {
    const bundle = templateBundle({
      rendererScript:
        'function render(data) { return "<p class=\\"renderer\\">" + data.title + "</p>"; }',
    });
    const page = composedPage();
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('data-renderer="test-preset"');
    expect(result.value.html).toContain('<p class="renderer">首页</p>');
  });

  it('渲染脚本逃逸时整页失败，并把 templateId 回填进诊断', async () => {
    const bundle = templateBundle({
      rendererScript: 'function render() { return require("fs").readFileSync("/etc/passwd"); }',
    });
    const page = composedPage();
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page, ctx: renderContext() });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(failureCodes(result)).toEqual(['template.renderer_escape']);
    expect(result.diagnostics[0]?.params).toMatchObject({
      templateId: 'test-preset',
      capability: 'require(',
    });
  });
});

/** 一件作品的渲染视图（`ComposedWork`）：模板按 `cover.files[].path` 取图片。 */
function composedWork(): ComposedWork {
  return {
    work: {
      id: 'w-snow',
      kind: 'single',
      title: '雪线',
      text: { 'zh-CN': '雪地里的脚印' },
      customFields: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      withdrawn: false,
      assetId: 'asset-snow',
    },
    cover: composedImage(),
    images: [composedImage()],
    detailAddress: 'snow',
    detailPath: 'snow/index.html',
  };
}

/** 一页同时带正文（section 的文字）与图片（gallery 作品的封面档位）。 */
function textAndImagePage(): ReturnType<typeof composedPage> {
  return composedPage({
    modules: [sectionModule('山雪'), galleryModule('雪线')],
    moduleData: [
      { type: 'section', entries: [], works: [] },
      { type: 'gallery', entries: [], works: [composedWork()] },
    ],
  });
}

describe('renderPage / renderer.mjs 数据面（ADR-0018 / D-084）', () => {
  it('模块正文与图片档位对模板可见（data = ComposedPage 全量投影）', async () => {
    const bundle = templateBundle({
      rendererScript: `
        function render(data) {
          var text = data.modules[0];
          var gallery = data.modules[1];
          var cover = data.moduleData[1].works[0].cover;
          return '<p class="text">' + text.title + ' / ' + text.intro['zh-CN'] + '</p>' +
            '<p class="image">' + gallery.title + ' / ' + cover.alt + ' / ' +
            cover.files[0].path + ' @ ' + cover.files[0].w + '</p>' +
            '<p class="raw">' + data.page.title + ' / ' + data.page.intro['zh-CN'] + '</p>';
        }
      `,
    });
    const page = textAndImagePage();
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { html } = result.value;
    // 文字：section 模块的标题与本地化正文。
    expect(html).toContain('<p class="text">山雪 / 在北方拍雪</p>');
    // 图片：作品的封面档位路径与宽度，模板能直接引用。
    expect(html).toContain(
      '<p class="image">雪线 / 雪地里的脚印 / assets/aaaaaaaaaaaa-480.webp @ 480</p>',
    );
    // `ComposedPage.page` 里那份原始 `Page` 也原样在场（不裁成摘要）。
    expect(html).toContain('<p class="raw">首页 / 雪与山</p>');
  });

  it('字段集合 = ComposedPage ∪ {site, ctx}：不裁剪、不重排', async () => {
    const bundle = templateBundle({
      rendererScript: 'function render(data) { return Object.keys(data).sort().join(","); }',
    });
    const page = composedPage();
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    // 期望值不手抄第二份字段清单：取调用方那份 ComposedPage 的键，再加两个命名空间。
    const expected = [...Object.keys(page), 'site', 'ctx'].sort().join(',');
    expect(result.value.html).toContain(`<div data-renderer="test-preset">${expected}</div>`);
  });

  it('site / ctx 命名空间沿用原有字段名（name / author / basePath 等）', async () => {
    const bundle = templateBundle({
      rendererScript: `
        function render(data) {
          return JSON.stringify({
            name: data.site.name,
            author: data.site.author,
            basePath: data.site.basePath,
            preset: data.site.preset,
            locale: data.site.locale,
            ctxLocale: data.ctx.locale,
            ctxToken: data.ctx.tokenNames[0]
          });
        }
      `,
    });
    const page = composedPage();
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const { html } = result.value;
    expect(html).toContain('"name":"山雪"');
    expect(html).toContain('"author":"沈见山"');
    expect(html).toContain('"basePath":""');
    expect(html).toContain('"preset":"editorial-black"');
    expect(html).toContain('"locale":"zh-CN"');
    expect(html).toContain('"ctxLocale":"zh-CN"');
    expect(html).toContain('"ctxToken":"--canvas"');
  });

  it('模板内改 data 不回流：沙箱拿到的是深拷贝快照', async () => {
    const bundle = templateBundle({
      rendererScript: `
        function render(data) {
          var before = data.title;
          data.title = '被模板改掉';
          data.modules.length = 0;
          data.moduleData[0].works.push({});
          return '<p class="before">' + before + '</p><p class="after">' + data.title + '</p>';
        }
      `,
    });
    const page = composedPage();
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page, ctx: renderContext() });

    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    // 沙箱内确实改了（片段里能看到新值）……
    expect(result.value.html).toContain('<p class="after">被模板改掉</p>');
    // ……但调用方持有的对象原样不动，React 渲染仍用原值。
    expect(page.title).toBe('首页');
    expect(page.modules).toHaveLength(1);
    expect(page.moduleData[0]?.works).toHaveLength(0);
    expect(result.value.html).toContain('<p class="before">首页</p>');
    expect(result.value.html).toContain('<title>首页</title>');
  });

  it('ComposedPage 里混进不可序列化值 → renderer_invalid（data.not-serializable），不降级', async () => {
    const bundle = templateBundle({ rendererScript: 'function render() { return ""; }' });
    const page = composedPage();
    // BigInt 是 `JSON.stringify` 会抛的值：证明数据面不被悄悄剔除或替换成字符串。
    Object.assign(page, { inputDigest: 1n });
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page, ctx: renderContext() });

    expect(result.ok).toBe(false);
    if (result.ok) {
      return;
    }
    expect(failureCodes(result)).toEqual(['template.renderer_invalid']);
    expect(result.diagnostics[0]?.params).toMatchObject({
      templateId: 'test-preset',
      reason: 'data.not-serializable',
    });
  });
});

describe('detail 渲染（G-1 详情相册 / G-8 标题块 / G-4 参数开关）', () => {
  function detailWork(
    customFields: readonly { key: string; label: string; value: string }[],
  ): Work {
    return {
      id: 'w-snow',
      kind: 'series',
      title: '雪后',
      text: {},
      customFields: customFields as Work['customFields'],
      createdAt: '2026-10-18T00:00:00.000Z',
      withdrawn: false,
      members: ['asset-snow', 'asset-dusk'],
      coverAssetId: null,
      sceneNotes: {},
    };
  }

  function detailOf(work: Work, images: ComposedWork['images']): ReturnType<typeof composedPage> {
    return composedPage({
      id: 'page-detail',
      kind: 'detail',
      address: 'snow',
      path: 'snow/index.html',
      title: work.title,
      layout: 'detail-preset',
      page: null,
      work,
      modules: [],
      // compose 注入的作品自带投影（G-1 数据面）：组照成员按序两张。
      moduleData: [
        {
          type: 'gallery',
          entries: [],
          works: [
            {
              work,
              cover: images[0] ?? null,
              images,
              detailAddress: 'snow',
              detailPath: 'snow/index.html',
            },
          ],
        },
      ],
      hreflang: [{ locale: 'zh-CN', address: 'snow' }],
    });
  }

  it('G-1：detail.gallery 渲染本页作品的全组图序列（每张一个 figure）', async () => {
    const bundle = await loadPreset('editorial-black');
    const images = [
      composedImage({ assetId: 'asset-snow', alt: '雪地脚印' }),
      composedImage({ assetId: 'asset-dusk', sha256: 'b'.repeat(64), alt: '暮色' }),
    ];
    const page = detailOf(detailWork([]), images);
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page: site.pages[0]!, ctx: renderContext() });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const gallery = result.value.html;
    expect(gallery).toContain('data-slot="detail.gallery"');
    expect(gallery).toContain('alt="雪地脚印"');
    expect(gallery).toContain('alt="暮色"');
    // 两张图各成一个 figure（组照成员按序，不再只有 cover 一张）。
    const figures = gallery.match(/<figure class="tpl-item"/g) ?? [];
    expect(figures).toHaveLength(2);
  });

  it('G-8：detail.meta 首部输出作品标题块（h1.tpl-title），<title> 仍同源', async () => {
    const bundle = await loadPreset('editorial-black');
    const page = detailOf(detailWork([]), [composedImage()]);
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page: site.pages[0]!, ctx: renderContext() });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('<title>雪后</title>');
    expect(result.value.html).toContain('<h1 class="tpl-title">雪后</h1>');
  });

  it('G-4：参数为空只余标题块——不输出参数行，容器不缺席', async () => {
    const bundle = await loadPreset('editorial-black');
    const page = detailOf(detailWork([]), [composedImage()]);
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page: site.pages[0]!, ctx: renderContext() });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    expect(result.value.html).toContain('data-slot="detail.meta"');
    expect(result.value.html).not.toMatch(/<p class="tpl-caption">[^<]+: /);
  });

  it('G-4：有参数时参数行在标题块之后（settings.params.enabled 由 compose 侧把关）', async () => {
    const bundle = await loadPreset('editorial-black');
    const work = detailWork([{ key: 'aperture', label: '光圈', value: 'f/2.8' }]);
    const page = detailOf(work, [composedImage()]);
    const site = composedSite([page]);

    const result = await renderPage({ site, bundle, page: site.pages[0]!, ctx: renderContext() });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const h1 = result.value.html.indexOf('<h1 class="tpl-title">雪后</h1>');
    const param = result.value.html.indexOf('<p class="tpl-caption">光圈: f/2.8</p>');
    expect(h1).toBeGreaterThanOrEqual(0);
    expect(param).toBeGreaterThan(h1);
  });
});

describe('叙事页页题（wave3 S4-b：about/custom 版式补 page.hero）', () => {
  it('about 页经 heroSlot 输出唯一 <h1>（页题）与导语，九套版式同手法', async () => {
    const bundle = await loadPreset('editorial-black');
    const site = composedSite([aboutOf()]);

    const result = await renderPage({ site, bundle, page: site.pages[0]!, ctx: renderContext() });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      return;
    }
    const h1s = result.value.html.match(/<h1 class="tpl-title">/g) ?? [];
    expect(h1s).toHaveLength(1);
    expect(result.value.html).toContain('<h1 class="tpl-title">关于</h1>');
    // 导语走 hero 的 tpl-lede（intro 存在时）。
    expect(result.value.html).toContain('data-slot="page.hero"');
  });
});
