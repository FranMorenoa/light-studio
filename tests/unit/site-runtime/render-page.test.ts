import { describe, expect, it } from 'vitest';

import type { ComposedModuleData } from '../../../packages/core-schema/src/index.js';
import { loadTemplate } from '../../../packages/templates/src/index.js';
import { renderPage } from '../../../packages/site-runtime/src/index.js';

import { BUILTIN_TEMPLATES_DIR, CONTRACT_VERSION, failureCodes } from '../templates/helpers.js';
import {
  catalogEntry,
  catalogModule,
  composedPage,
  composedSite,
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
    // 令牌块 = tokenNames ∩ tokens.defaults（editorial-black 只给 --radius）。
    expect(html).toContain(':root{--radius: 0px;}');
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
        'function render(data) { return "<p class=\\"renderer\\">" + data.page.title + "</p>"; }',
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
