import { describe, expect, it } from 'vitest';

import {
  HEADING_GROUPS,
  HEADING_PRESETS,
  ParamsNodeSchema,
  SCROLL_TRANSITIONS,
  SITE_BUTTON_KITS,
  SITE_FONT_PAIRS,
  SITE_PALETTES,
  SITE_RADIUS_TIERS,
  SITE_SCALE_PRESETS,
  SURFACE_SEAMS,
  SURFACE_SPACINGS,
  SURFACE_TONES,
  SURFACE_WIDTHS,
  assembleItemCaption,
  assembleItemExifLine,
  blockResourceView,
  buildThemeTokensCss,
  loadBlock,
  loadProjectBlockVariants,
  projectBlockResourceView,
  renderHeadingLockupHtml,
  renderHeadingThumbnailSvg,
  renderRichTextHtml,
  sanitizeRichTextHtml,
} from '../../../packages/templates/src/index.js';
import { ContentRequirementsSchema } from '../../../packages/templates/src/block-manifest.js';
import { prepareBlockMarkup } from '../../../packages/templates/src/block-render.js';
import { MemoryResourceSource, buildBlock, firstVariant, setupFamily } from './block-helpers.js';

describe('Stage 4 templates v4 契约与渲染能力（ADR-0096）', () => {
  it('ParamsNodeSchema 支持中文 UI 元数据并拒绝非法 widget 或非正 step', () => {
    const valid = ParamsNodeSchema.safeParse({
      type: 'object',
      additionalProperties: false,
      properties: {
        columns: {
          type: 'integer',
          minimum: 1,
          maximum: 6,
          default: 3,
          title: { 'zh-CN': '列数', 'en-US': 'Columns' },
          description: { 'zh-CN': '每行展示照片数' },
          uiGroup: 'layout',
          widget: 'slider',
          step: 1,
          unit: 'col',
        },
        headerPreset: {
          type: 'string',
          default: 'lockup-editorial',
          widget: 'header-preset',
        },
      },
    });
    expect(valid.success).toBe(true);

    expect(
      ParamsNodeSchema.safeParse({
        type: 'integer',
        widget: 'unknown-widget',
      }).success,
    ).toBe(false);

    expect(
      ParamsNodeSchema.safeParse({
        type: 'number',
        step: 0,
      }).success,
    ).toBe(false);
  });

  it('ContentRequirementsSchema 支持容量模式、wide 画幅与 recommendedRange 顺序校验', () => {
    expect(
      ContentRequirementsSchema.safeParse({
        capacityMode: 'flexible',
        recommendedRange: [4, 16],
        allowUserLimit: true,
        preferredAspect: 'wide',
        requiresExifDate: true,
        requiresPairedCompare: false,
      }).success,
    ).toBe(true);

    expect(
      ContentRequirementsSchema.safeParse({
        recommendedRange: [12, 4],
      }).success,
    ).toBe(false);
  });

  it('Variant.header / defaultClickAction / Input.richText 在官方块与项目自定义块间一致透传', async () => {
    const built = buildBlock({
      html: '<section class="hero"><div>{{richtext.body}}</div><a href="{{link.cta.href}}" class="{{link.cta.role}}">{{link.cta.label}}</a></section>',
    });
    built.manifest.renderContractVersion = 4;
    built.manifest.inputs.push(
      {
        name: 'body',
        type: 'text',
        required: false,
        role: 'content',
        localizable: true,
        richText: true,
      },
      {
        name: 'cta',
        type: 'links',
        required: false,
        role: 'content',
        localizable: false,
      },
    );
    const variant = firstVariant(built.manifest);
    variant.header = {
      suppressesPageHeading: true,
      hasHeadingSlot: true,
      defaultPreset: 'lockup-editorial',
    };
    variant.defaultClickAction = 'lightbox';

    const handle = await setupFamily({
      family: (m) => {
        m.renderContractVersion = 4;
      },
      blocks: [{ build: built }],
      memory: true,
    });
    try {
      const loaded = await loadBlock(handle.source, {
        blockId: built.manifest.id,
        version: '1.0.0',
      });
      expect(loaded.ok).toBe(true);
      if (!loaded.ok) return;

      const view = blockResourceView(loaded.value, {
        adapterVersion: 'w16-s3-content-v1',
        admission: 'production-approved',
      });
      expect(view.header).toEqual({
        suppressesPageHeading: true,
        hasHeadingSlot: true,
        defaultPreset: 'lockup-editorial',
      });
      expect(view.defaultClickAction).toBe('lightbox');
      expect(view.inputs.find((i) => i.name === 'body')?.richText).toBe(true);
    } finally {
      await handle.cleanup();
    }

    // 项目自定义块同等支持 v4 元数据
    const projSource = new MemoryResourceSource('mem://proj-blocks');
    projSource.addFile(
      'custom-story/1.0.0/block.json',
      JSON.stringify({
        manifestVersion: 1,
        renderContractVersion: 4,
        id: 'custom-story',
        version: '1.0.0',
        name: { 'zh-CN': '自定义故事' },
        pageKinds: ['home'],
        inputs: [
          {
            name: 'story',
            type: 'text',
            required: false,
            role: 'content',
            localizable: true,
            richText: true,
          },
        ],
        variants: [
          {
            id: 'default',
            name: { 'zh-CN': '默认' },
            files: { html: { path: 'index.html' }, css: { path: 'style.css' } },
            header: { suppressesPageHeading: true, defaultPreset: 'lockup-split' },
            defaultClickAction: 'work-detail',
          },
        ],
      }),
    );
    projSource.addFile(
      'custom-story/1.0.0/index.html',
      '<div class="wrap">{{richtext.story}}</div>',
    );
    projSource.addFile('custom-story/1.0.0/style.css', '.wrap { color: inherit; }');

    const projLoaded = await loadProjectBlockVariants(
      projSource,
      { blockId: 'custom-story', version: '1.0.0' },
      { officialBlockIds: new Set() },
    );
    expect(projLoaded.ok).toBe(true);
    if (!projLoaded.ok) return;
    const projView = projectBlockResourceView(projLoaded.value[0]!);
    expect(projView.header?.suppressesPageHeading).toBe(true);
    expect(projView.defaultClickAction).toBe('work-detail');
    expect(projView.inputs[0]?.richText).toBe(true);
  });

  it('四级随图文字装配与 · 分隔符折叠（绝不以文件名兜底）', () => {
    // 1. itemOverrides > sceneNote > workText > asset.text
    expect(
      assembleItemCaption({
        textOverride: '局部覆写',
        sceneNote: '场景备注',
        workText: '作品说明',
        text: '照片说明',
        title: '照片标题',
        locationName: '京都',
      }),
    ).toBe('局部覆写');

    expect(
      assembleItemCaption({
        sceneNote: '场景备注',
        workText: '作品说明',
        text: '照片说明',
        title: '照片标题',
      }),
    ).toBe('场景备注');

    expect(
      assembleItemCaption({
        workText: '作品说明',
        text: '照片说明',
        title: '照片标题',
      }),
    ).toBe('作品说明');

    expect(
      assembleItemCaption({
        text: '照片说明',
        title: '照片标题',
        locationName: '京都',
      }),
    ).toBe('照片说明');

    expect(
      assembleItemCaption({
        title: '   ',
        locationName: '京都',
      }),
    ).toBe('京都');

    // 全空返回空串（无文件名兜底）
    expect(assembleItemCaption({ title: '', text: '  ' })).toBe('');

    // EXIF + locationName · 分隔符折叠：绝无前导/尾随/双点号
    expect(
      assembleItemExifLine(
        {
          capturedAt: null,
          camera: 'Leica M11',
          lens: '',
          focalLength: null,
          aperture: 'f/2',
          shutter: null,
          iso: 400,
          location: null,
          readOk: true,
        },
        'Tokyo',
      ),
    ).toBe('Tokyo · Leica M11 · f/2 · ISO 400');

    expect(assembleItemExifLine(null, '')).toBe('');
  });

  it('裁剪轻富文本白名单：保留合法排版与安全链接，拦截脚本/危险协议/属性注入', () => {
    const clean = sanitizeRichTextHtml(
      '<p class="evil" style="color:red" onclick="alert(1)">Hello <b>World</b> <i>Italic</i><br><a href="https://example.com/a" onclick="x()" class="bad">Ext</a> <a href="/about" id="k">In</a> <a href="javascript:alert(1)">BadJS</a> <a href="//evil.com/x">ProtoRel</a></p><script>alert(1)</script><style>body{}</style><iframe src="https://evil.com"></iframe><div>Unwrap</div>',
    );
    expect(clean).toBe(
      '<p>Hello <strong>World</strong> <em>Italic</em><br /><a href="https://example.com/a" target="_blank" rel="noopener noreferrer">Ext</a> <a href="/about">In</a> BadJS ProtoRel</p>Unwrap',
    );

    const md = renderRichTextHtml(
      '第一段 **加粗** 与 *斜体* 和 [安全外链](https://photo.example.org/work)\n\n第二段 [危险](data:text/html,payload)',
    );
    expect(md).toBe(
      '<p>第一段 <strong>加粗</strong> 与 <em>斜体</em> 和 <a href="https://photo.example.org/work" target="_blank" rel="noopener noreferrer">安全外链</a></p><p>第二段 危险</p>',
    );
    expect(sanitizeRichTextHtml('<a href="data:text/html,<script>1</script>">危险</a>')).toBe(
      '危险',
    );
  });

  it('prepareBlockMarkup 渲染 {{link.<name>.label/href/role}} 与 {{richtext.<name>}} 并拒绝静态嵌套 <a>/<button>', () => {
    const built = buildBlock({
      html: '<section class="card"><div class="bio">{{richtext.bio}}</div><a class="cta psb-btn" data-role="{{link.primary.role}}" href="{{link.primary.href}}">{{link.primary.label}}</a>{{#links.nav}}<a class="nav-{{link.role}}" href="{{link.href}}">{{link.label}}</a>{{/links.nav}}</section>',
    });
    const prepared = prepareBlockMarkup(
      {
        manifest: built.manifest,
        variant: firstVariant(built.manifest),
        html: built.files['index.html']!,
        css: built.files['style.css']!,
        files: [],
      },
      {
        instanceId: 'i-demo',
        items: [],
        text: { bio: '<p><strong>摄影师</strong><script>evil()</script></p>' },
        linkLists: {
          primary: [
            {
              label: '联系作者',
              href: 'https://example.com/contact',
              external: true,
              role: 'primary',
            },
          ],
          nav: [{ label: '画廊', href: '/gallery/', role: 'secondary' }],
        },
      },
    );
    expect(prepared.ok).toBe(true);
    if (!prepared.ok) return;
    expect(prepared.value.html).toMatch(/<strong[^>]*>摄影师<\/strong>/);
    expect(prepared.value.html).not.toContain('<script>');
    expect(prepared.value.html).toContain('data-role="primary"');
    expect(prepared.value.html).toContain('href="https://example.com/contact"');
    expect(prepared.value.html).toContain('>联系作者</a>');
    expect(prepared.value.html).toContain('target="_blank"');
    expect(prepared.value.html).toContain('rel="noopener noreferrer"');
    expect(prepared.value.html).toContain('<a class="nav-secondary" href="/gallery/"');
    expect(prepared.value.html).toContain('>画廊</a>');

    // 静态嵌套 interactive（<a> 内嵌 <button>）直接返回 block.resource_invalid / nested-interactive
    const nested = prepareBlockMarkup(
      {
        manifest: built.manifest,
        variant: firstVariant(built.manifest),
        html: '<a href="/about/"><button type="button">Nested</button></a>',
        css: built.files['style.css']!,
        files: [],
      },
      { instanceId: 'i-nested', items: [], links: { '/about/': '/about/' } },
    );
    expect(nested.ok).toBe(false);
    if (!nested.ok) {
      expect(nested.diagnostics[0]).toMatchObject({
        code: 'block.resource_invalid',
        params: { reason: 'nested-interactive' },
      });
    }
  });

  it('自定义块静态加载即拦截嵌套交互元素（block.resource_invalid / nested-interactive）', async () => {
    const source = new MemoryResourceSource('mem://nested-block');
    source.addFile(
      'bad-nested/1.0.0/block.json',
      JSON.stringify({
        manifestVersion: 1,
        renderContractVersion: 4,
        id: 'bad-nested',
        version: '1.0.0',
        name: { 'zh-CN': '嵌套坏块' },
        pageKinds: ['home'],
        inputs: [],
        variants: [
          {
            id: 'default',
            name: { 'zh-CN': '默认' },
            files: { html: { path: 'index.html' }, css: { path: 'style.css' } },
          },
        ],
      }),
    );
    source.addFile(
      'bad-nested/1.0.0/index.html',
      '<button type="button"><span role="button">Inner</span></button>',
    );
    source.addFile('bad-nested/1.0.0/style.css', '.x { color: inherit; }');

    const res = await loadProjectBlockVariants(
      source,
      { blockId: 'bad-nested', version: '1.0.0' },
      { officialBlockIds: new Set() },
    );
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.diagnostics[0]).toMatchObject({
        code: 'block.resource_invalid',
        params: { reason: 'nested-interactive' },
      });
    }
  });

  it('32 章头分组计数与精修样式、40 按钮家族令牌（含 dock/mini/lb 与深浅双主题）与 StyleFamily.tokens 分层安全注入', () => {
    expect(SITE_PALETTES).toHaveLength(4);
    expect(SITE_FONT_PAIRS).toHaveLength(3);
    expect(SITE_RADIUS_TIERS).toHaveLength(3);
    expect(SITE_BUTTON_KITS).toHaveLength(40);
    expect(new Set(SITE_BUTTON_KITS.map((k) => k.id)).size).toBe(40);
    expect(SITE_SCALE_PRESETS).toHaveLength(3);
    expect(SURFACE_SEAMS).toHaveLength(7);
    expect(SCROLL_TRANSITIONS).toHaveLength(14);

    expect(HEADING_PRESETS).toHaveLength(32);
    for (const group of HEADING_GROUPS) {
      expect(HEADING_PRESETS.filter((p) => p.group === group.id)).toHaveLength(group.count);
    }

    // 所有 32 款都有缩略 SVG 且可生成转义安全的 lockup HTML；全空时不占位
    for (const preset of HEADING_PRESETS) {
      expect(renderHeadingThumbnailSvg(preset)).toContain('<svg ');
      const html = renderHeadingLockupHtml(preset.id, {
        headerTitle: 'Title <ok>',
        headerNum: '01',
      });
      expect(html).toContain(`psb-lockup--${preset.id}`);
      expect(html).toContain('Title &lt;ok&gt;');
      expect(html).toContain('aria-hidden="true">01</span>');
      expect(renderHeadingLockupHtml(preset.id, {})).toBe('');
    }

    const css = buildThemeTokensCss(
      {
        palette: 'paper',
        fontPair: 'serif-editorial',
        radiusTier: 'round',
        buttonKit: 'curtain-fill',
        scalePreset: 'display',
      },
      {
        definitions: {},
        defaults: {
          gutter: '24px',
          badInjected: '10px; } body { background: url(https://evil.com) }',
          badImport: '@import "https://evil.com/a.css"',
        },
      },
    );

    expect(css).toContain('--psb-family-gutter:24px;');
    expect(css).not.toContain('evil.com');
    expect(css).not.toContain('@import');
    expect(css).toContain('--psb-bg:#F7F5F0;');
    expect(css).toContain('--psb-radius-card:12px;');
    expect(css).toContain('--psb-scale-mul:1.12;');
    expect(css).toContain('.psb-dock-btn');
    expect(css).toContain('.psb-mini-btn');
    expect(css).toContain('.psb-lb-btn');
    expect(css).toContain('body[data-psb-light="false"]');
    expect(css).toContain('body[data-psb-light="true"]');
    for (const kit of SITE_BUTTON_KITS) {
      expect(css).toContain(`data-button-kit='${kit.id}'`);
      expect(css).toContain(`data-button-kit='${kit.id}'`);
    }
    // 全部 32 套精修章头均有独立选择器，且包含双梁顶线/空心描边/十字象限/悬挂缩进/反色展牌/极简阶梯与窄屏回落
    for (const preset of HEADING_PRESETS) {
      expect(css).toContain(`.psb-lockup--${preset.id}`);
    }
    expect(css).toContain('.psb-lockup--lockup-kunsthalle-poster');
    expect(css).toContain('-webkit-text-stroke:');
    expect(css).toContain('.psb-lockup--lockup-crosshair-folio::after');
    expect(css).toContain('.psb-lockup--lockup-bookplate-hanging .psb-lk-sub::before');
    expect(css).toContain('.psb-lockup--lockup-inverted-slab');
    expect(css).toContain('.psb-lockup--lockup-minimal-stair .psb-lk-title::before');
    expect(css).toContain('@media(max-width:640px)');
    expect(css).toContain('overflow-x:clip');
    expect(css).toContain('100dvh');
    expect(css).toContain('prefers-reduced-motion:reduce');
  });

  it('theme-catalog 全部 12 组目录 100% 覆盖 zh-CN/zh-TW/en/ja 四语且无回落泄露', () => {
    const cjkOrKana = /[\u3040-\u30ff\u4e00-\u9fff]/u;
    const catalogs = [
      { label: 'SITE_PALETTES', items: SITE_PALETTES },
      { label: 'SITE_FONT_PAIRS', items: SITE_FONT_PAIRS },
      { label: 'SITE_RADIUS_TIERS', items: SITE_RADIUS_TIERS },
      { label: 'SITE_BUTTON_KITS', items: SITE_BUTTON_KITS },
      { label: 'SITE_SCALE_PRESETS', items: SITE_SCALE_PRESETS },
      { label: 'SURFACE_TONES', items: SURFACE_TONES },
      { label: 'SURFACE_SPACINGS', items: SURFACE_SPACINGS },
      { label: 'SURFACE_WIDTHS', items: SURFACE_WIDTHS },
      { label: 'SURFACE_SEAMS', items: SURFACE_SEAMS },
      { label: 'SCROLL_TRANSITIONS', items: SCROLL_TRANSITIONS },
      { label: 'HEADING_GROUPS', items: HEADING_GROUPS },
      { label: 'HEADING_PRESETS', items: HEADING_PRESETS },
    ] as const;

    for (const catalog of catalogs) {
      expect(catalog.items.length, catalog.label).toBeGreaterThan(0);
      for (const item of catalog.items) {
        const tag = `${catalog.label}:${item.id}`;
        const zhCn = item.names['zh-CN'];
        const zhTw = item.names['zh-TW'];
        const en = item.names.en;
        const ja = item.names.ja;
        expect(zhCn, tag).toBe(item.name);
        expect(zhCn.trim().length, tag).toBeGreaterThan(0);
        expect(zhTw.trim().length, tag).toBeGreaterThan(0);
        expect(en.trim().length, tag).toBeGreaterThan(0);
        expect(ja.trim().length, tag).toBeGreaterThan(0);
        expect(zhCn, `${tag} zh-CN fallback`).not.toBe(en);
        expect(zhTw, `${tag} zh-TW fallback`).not.toBe(en);
        expect(ja, `${tag} ja fallback`).not.toBe(en);
        expect(zhCn, `${tag} zh-CN CJK`).toMatch(cjkOrKana);
        expect(zhTw, `${tag} zh-TW CJK`).toMatch(cjkOrKana);
        expect(ja, `${tag} ja CJK/Kana`).toMatch(cjkOrKana);
        expect(en, `${tag} en CJK leak`).not.toMatch(cjkOrKana);
      }
    }
  });
});
