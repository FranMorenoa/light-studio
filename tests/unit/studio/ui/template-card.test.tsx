/**
 * 设置页的版式卡（S4-C）：2×2 静态示意、当前标记、四块变更预览、复制校验。
 *
 * 列表与卡片用 `renderToStaticMarkup`；同一文件里的弹层内容单独渲染纯组件
 * `SwapPreviewContent`（Base UI 的 Portal 不进 SSR 输出），确认按钮的禁用逻辑用
 * 直接调用 `TemplateSwapCardView` 的元素树断言。
 *
 * 容器副作用（读清单、读页面、提交）归 e2e；这里也锁 mock 客户端的模板往返。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import {
  SwapPreviewContent,
  TemplateSwapCardView,
} from '../../../../apps/studio/src/ui/features/templates/TemplateSwapCard.js';
import type { TemplateSwapCardViewProps } from '../../../../apps/studio/src/ui/features/templates/TemplateSwapCard.js';
import type {
  PageUsage,
  SwapCheck,
} from '../../../../apps/studio/src/ui/features/templates/template-swap-model.js';
import { createClientFixture } from './client-fixture.js';
import { BlocksStyleCard } from '../../../../apps/studio/src/ui/features/templates/BlocksStyleCard.js';
import { RuntimeProvider } from '../../../../apps/studio/src/ui/data/runtime-context.js';
import { interpolate, messages } from '../../../../apps/studio/src/ui/app/messages.js';
import { ConfirmDialog } from '../../../../packages/ui-kit/src/index.js';
import type {
  PageSummaryView,
  TemplateSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';
import { findByPsb, findElement } from '../../ui-kit/helpers.js';

const TEXT = messages.templates;

const PRESETS: readonly TemplateSummaryView[] = [
  {
    templateId: 'editorial-black',
    name: { 'zh-CN': '编辑黑金', 'en-US': 'Editorial Black' },
    contractVersion: 1,
    slots: [{ name: 'page.body', accepts: ['catalog', 'section', 'gallery'] }],
    source: 'builtin',
  },
  {
    templateId: 'user-xx',
    name: { 'zh-CN': '用户模板 XX', en: 'User XX' },
    contractVersion: 1,
    slots: [{ name: 'page.body', accepts: ['catalog', 'section', 'gallery'] }],
    source: 'project',
  },
];

const PAGES: readonly PageSummaryView[] = [
  {
    id: 'P1',
    kind: 'home',
    title: '首页',
    intro: { 'zh-CN': '' },
    parentId: null,
    order: 0,
    inNavigation: true,
    withdrawn: false,
  },
  {
    id: 'P2',
    kind: 'about',
    title: '关于',
    intro: { 'zh-CN': '' },
    parentId: null,
    order: 1,
    inNavigation: true,
    withdrawn: false,
  },
];

const USAGE: readonly PageUsage[] = [
  { pageId: 'P1', title: '首页', kind: 'home', moduleTypes: ['catalog', 'section'] },
  { pageId: 'P2', title: '关于', kind: 'about', moduleTypes: ['section'] },
];

const COMPATIBLE: SwapCheck = {
  status: 'ready',
  versionMismatch: false,
  missingModuleTypes: [],
  affectedPages: [],
  unreadPageIds: [],
  blocked: false,
};

const INCOMPATIBLE: SwapCheck = {
  status: 'ready',
  versionMismatch: false,
  missingModuleTypes: ['section'],
  affectedPages: [USAGE[0]!, USAGE[1]!],
  unreadPageIds: [],
  blocked: true,
};

function viewProps(overrides: Partial<TemplateSwapCardViewProps> = {}): TemplateSwapCardViewProps {
  return {
    presets: PRESETS,
    current: 'user-xx',
    selected: 'user-xx',
    lang: 'zh-CN',
    loadFailed: null,
    swap: { status: 'idle' },
    copyFrom: 'editorial-black',
    copyTo: 'demo-copy',
    copy: { status: 'idle' },
    canReveal: false,
    pages: PAGES,
    previewOpen: false,
    check: COMPATIBLE,
    usage: USAGE,
    selectedPreset: PRESETS[1],
    currentPreset: PRESETS[1],
    rebuildRequested: false,
    failure: null,
    onSelect: () => undefined,
    onOpenPreview: () => undefined,
    onClosePreview: () => undefined,
    onSubmit: () => undefined,
    onCopyFromChange: () => undefined,
    onCopyToChange: () => undefined,
    onCopy: () => undefined,
    onReveal: () => undefined,
    onRebuildPreview: undefined,
    ...overrides,
  };
}

function previewProps(overrides: Partial<Parameters<typeof SwapPreviewContent>[0]> = {}) {
  return {
    from: PRESETS[1]!,
    to: PRESETS[0]!,
    check: COMPATIBLE,
    usage: USAGE,
    pages: PAGES,
    failure: null,
    lang: 'zh-CN',
    ...overrides,
  };
}

/** 直接调用 ConfirmDialog：Portal 内容不进 SSR，但元素树里有真实按钮。 */
function confirmTree(tree: unknown): unknown {
  const element = findElement(
    tree,
    (node) => node.props['title'] === TEXT.previewTitle && 'confirmDisabled' in node.props,
  );
  expect(element).toBeDefined();
  return ConfirmDialog(element!.props as unknown as Parameters<typeof ConfirmDialog>[0]) as unknown;
}

describe('S4-C 模板卡与当前标记', () => {
  it('当前模板能力行（S10）：slots.accepts 的并集翻成模块中文名', () => {
    const out = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps()));
    expect(out).toContain('data-testid="template-capability"');
    expect(out).toContain('当前模板接受的内容模块：目录、章节、展列');
  });

  it('2×2 卡片列出名称、id、版本、来源，当前项带「当前 · vN」', () => {
    const out = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps()));
    expect(out).toContain('data-testid="template-card-editorial-black"');
    expect(out).toContain('data-testid="template-card-user-xx"');
    expect(out).toContain('编辑黑金');
    expect(out).toContain('user-xx');
    expect(out).toContain(TEXT.currentMark);
    expect(out).toContain('v1');
    expect(out).toContain(TEXT.sourceBuiltin);
    expect(out).toContain(TEXT.sourceProject);
    // 每张卡都有静态示意，且明确标注「示意」。
    expect(out.match(/data-psb="template-schematic"/gu)).toHaveLength(2);
    expect(out.match(new RegExp(TEXT.schematicLabel, 'gu'))).toHaveLength(2);
  });

  it('lang 挑键：支持 en-US / ja-JP / zh-Hant 等 BCP-47 同源回退，缺键回退第一条', () => {
    const en = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps({ lang: 'en' })));
    expect(en).toContain('Editorial Black');
    expect(en).toContain('User XX');

    const cognatePresets = [
      {
        ...PRESETS[0]!,
        name: {
          'en-US': 'BCP Editorial US',
          'ja-JP': 'スイス編集JP',
          'zh-Hant': '瑞士編輯繁體',
        },
      },
    ] as const;
    expect(
      renderToStaticMarkup(
        createElement(TemplateSwapCardView, viewProps({ lang: 'en', presets: cognatePresets })),
      ),
    ).toContain('BCP Editorial US');
    expect(
      renderToStaticMarkup(
        createElement(TemplateSwapCardView, viewProps({ lang: 'ja', presets: cognatePresets })),
      ),
    ).toContain('スイス編集JP');
    expect(
      renderToStaticMarkup(
        createElement(TemplateSwapCardView, viewProps({ lang: 'zh-TW', presets: cognatePresets })),
      ),
    ).toContain('瑞士編輯繁體');
  });

  it('选中项与当前项决定「预览变更」是否可点', () => {
    const same = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps()));
    expect(same).toMatch(/data-testid="template-preview-button"[^>]*disabled/u);

    const changed = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ selected: 'editorial-black' })),
    );
    expect(changed).toContain('data-testid="template-preview-button"');
    expect(changed).not.toMatch(/data-testid="template-preview-button"[^>]*disabled/u);
  });

  it('打开目录按钮只在桌面壳且为项目模板时出现', () => {
    const browser = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps()));
    expect(browser).not.toContain('template-reveal-user-xx');

    const desktop = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ canReveal: true })),
    );
    expect(desktop).toContain('data-testid="template-reveal-user-xx"');
    expect(desktop).not.toContain('template-reveal-editorial-black');
  });

  it('清单读取失败：显示带 errorKind 的失败文案', () => {
    const out = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ presets: null, loadFailed: 'env' })),
    );
    expect(out).toContain(TEXT.loadFailed.replace('{kind}', 'env'));
  });
});

describe('S4-C 变更预览四块', () => {
  it('兼容时四块齐全：兼容性、内容保留、版式差异、影响面', () => {
    const out = renderToStaticMarkup(createElement(SwapPreviewContent, previewProps()));
    expect(out).toContain('data-testid="swap-block-compatibility"');
    expect(out).toContain(TEXT.compatibilityHeading);
    expect(out).toContain(TEXT.retentionHeading);
    expect(out).toContain(TEXT.schematicHeading);
    expect(out).toContain(TEXT.impactHeading);
    // 换前 / 换后两张示意，并明确不是实际截图。
    expect(out).toContain('data-testid="swap-schematic-before"');
    expect(out).toContain('data-testid="swap-schematic-after"');
    expect(out).toContain(TEXT.schematicNote);
    expect(out).toContain(TEXT.schematicBefore);
    expect(out).toContain(TEXT.schematicAfter);
    expect(out).toContain(TEXT.compatibilityOk.replace('{version}', '1'));
    expect(out).toContain(TEXT.impactOk);
  });

  it('不兼容：列出缺失模块类型与受影响页面', () => {
    const out = renderToStaticMarkup(
      createElement(SwapPreviewContent, previewProps({ check: INCOMPATIBLE })),
    );
    expect(out).toContain(TEXT.compatibilityBlocked);
    expect(out).toContain('section');
    expect(out).toContain('首页');
    expect(out).toContain('关于');
    expect(out).toContain(TEXT.impactBlocked.replace('{count}', '2'));
    expect(out).not.toContain(TEXT.compatibilityOk.replace('{version}', '1'));
  });

  it('契约版本不一致：直接给出阻断原因', () => {
    const out = renderToStaticMarkup(
      createElement(
        SwapPreviewContent,
        previewProps({
          to: { ...PRESETS[0]!, contractVersion: 2 },
          check: {
            ...COMPATIBLE,
            versionMismatch: true,
            blocked: true,
          },
        }),
      ),
    );
    expect(out).toContain(interpolate(TEXT.compatibilityVersionMismatch, { from: 1, to: 2 }));
  });

  it('服务端拒绝：诊断 code 原样保留，并翻译成页面 / 模块', () => {
    const out = renderToStaticMarkup(
      createElement(
        SwapPreviewContent,
        previewProps({
          failure: {
            status: 'failed',
            errorKind: 'precondition',
            reason: 'incompatible',
            diagnostics: [
              {
                code: 'template.module_not_accepted',
                severity: 'error',
                params: {
                  templateId: 'editorial-black',
                  slot: '',
                  moduleType: 'section',
                  pageId: '',
                },
                target: { kind: 'artifact', id: 'template.json' },
              },
            ],
          },
        }),
      ),
    );
    expect(out).toContain('data-testid="template-swap-failure"');
    expect(out).toContain(TEXT.failures['precondition:incompatible']);
    expect(out).toContain('data-testid="template-swap-diagnostics"');
    expect(out).toContain('template.module_not_accepted');
    expect(out).toContain(TEXT.diagnosticModule.replace('{type}', 'section'));
  });
});

describe('S4-C 确认按钮与复制校验', () => {
  it('不兼容时确认按钮禁用（元素树，Portal 内容不进 SSR）', () => {
    const tree = TemplateSwapCardView(
      viewProps({ selected: 'editorial-black', previewOpen: true, check: INCOMPATIBLE }),
    ) as unknown;
    const dialog = confirmTree(tree);
    expect(findByPsb(dialog, 'confirm-dialog-confirm')!.props['disabled']).toBe(true);
  });

  it('预检读取中也要禁用确认', () => {
    const tree = TemplateSwapCardView(
      viewProps({
        selected: 'editorial-black',
        previewOpen: true,
        check: { ...COMPATIBLE, status: 'checking' },
      }),
    ) as unknown;
    const dialog = confirmTree(tree);
    expect(findByPsb(dialog, 'confirm-dialog-confirm')!.props['disabled']).toBe(true);
  });

  it('兼容且预检完成时可确认', () => {
    const tree = TemplateSwapCardView(
      viewProps({ selected: 'editorial-black', previewOpen: true }),
    ) as unknown;
    const dialog = confirmTree(tree);
    expect(findByPsb(dialog, 'confirm-dialog-confirm')!.props['disabled']).toBe(false);
    expect(findByPsb(dialog, 'confirm-dialog-body')).toBeDefined();
  });

  it('复制 id 形状非法：提示并禁用复制', () => {
    const out = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ copyTo: 'Bad_ID' })),
    );
    expect(out).toContain('data-testid="template-copy-id-error"');
    expect(out).toContain(TEXT.copyIdShape);
    expect(out).toContain('data-testid="template-copy-button"');
    expect(out).toContain('disabled');
  });

  it('复制 id 与项目模板重名：提示并禁用；与内置同名给出覆盖提示但允许', () => {
    const duplicate = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ copyTo: 'user-xx' })),
    );
    expect(duplicate).toContain('data-testid="template-copy-id-error"');
    expect(duplicate).toContain(TEXT.copyIdDuplicate);

    const shadow = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ copyTo: 'editorial-black' })),
    );
    expect(shadow).toContain('data-testid="template-copy-shadow"');
    expect(shadow).toContain(TEXT.copyShadowHint);
    expect(shadow).not.toContain('data-testid="template-copy-id-error"');
  });

  it('复制成功显示新模板 id，不自动换版', () => {
    const out = renderToStaticMarkup(
      createElement(
        TemplateSwapCardView,
        viewProps({ copy: { status: 'done', templateId: 'my-black' } }),
      ),
    );
    expect(out).toContain('data-testid="template-copy-done"');
    expect(out).toContain(TEXT.copyDone.replace('{id}', 'my-black'));
    expect(out).not.toContain('data-testid="template-swap-done"');
  });
});

describe('S4-C 换版成功状态', () => {
  it('显示已换目标、重建提示与「重建预览」按钮', () => {
    const out = renderToStaticMarkup(
      createElement(
        TemplateSwapCardView,
        viewProps({
          current: 'editorial-black',
          swap: { status: 'done' },
          onRebuildPreview: () => undefined,
        }),
      ),
    );
    expect(out).toContain('data-testid="template-swap-done"');
    expect(out).toContain(TEXT.rebuildHint);
    expect(out).toContain('data-testid="template-rebuild"');
  });

  it('普通失败（无 reason 分流）回退通用文案', () => {
    const out = renderToStaticMarkup(
      createElement(
        SwapPreviewContent,
        previewProps({
          failure: { status: 'failed', errorKind: 'locked', diagnostics: [] },
        }),
      ),
    );
    expect(out).toContain(TEXT.failures['locked']);
  });
});

describe('mock 客户端的模板往返', () => {
  it('templates() 列内置预设、swapTemplate() 改 current', async () => {
    const client = createClientFixture();
    const listed = await client.templates();
    expect(listed.ok).toBe(true);
    if (listed.ok) {
      expect(listed.value.current).toBe('editorial-black');
    }
    const swapped = await client.swapTemplate('full-frame');
    expect(swapped.ok).toBe(true);
    const again = await client.templates();
    if (again.ok) {
      expect(again.value.current).toBe('full-frame');
    }
  });

  it('duplicateTemplate() 增加项目模板；项目内重名 / 非内置源被拒', async () => {
    const client = createClientFixture();
    const copied = await client.duplicateTemplate({ from: 'editorial-black', to: 'my-black' });
    expect(copied.ok).toBe(true);
    if (copied.ok) {
      expect(copied.value).toEqual({
        templateId: 'my-black',
        source: 'project',
        shadowsBuiltin: false,
      });
    }
    const listed = await client.templates();
    if (listed.ok) {
      const mine = listed.value.presets.find((preset) => preset.templateId === 'my-black');
      expect(mine?.source).toBe('project');
    }

    const duplicateTarget = await client.duplicateTemplate({
      from: 'editorial-black',
      to: 'my-black',
    });
    expect(duplicateTarget.ok).toBe(false);
    if (!duplicateTarget.ok) {
      expect(duplicateTarget.precondition?.reason).toBe('target-not-empty');
    }

    const projectSource = await client.duplicateTemplate({ from: 'my-black', to: 'other-id' });
    expect(projectSource.ok).toBe(false);
    if (!projectSource.ok) {
      expect(projectSource.precondition?.reason).toBe('not-found');
    }

    // 与内置同名：允许，清单里该 id 只剩一条 project。
    const shadow = await client.duplicateTemplate({ from: 'full-frame', to: 'editorial-black' });
    expect(shadow.ok).toBe(true);
    if (shadow.ok) {
      expect(shadow.value.shadowsBuiltin).toBe(true);
    }
    const final = await client.templates();
    if (final.ok) {
      const matches = final.value.presets.filter(
        (preset) => preset.templateId === 'editorial-black',
      );
      expect(matches).toHaveLength(1);
      expect(matches[0]?.source).toBe('project');
    }
  });
});

describe('BlocksStyleCard 双端模式守卫', () => {
  it('server 模式不展示旧版迁移升级控件，只展示只读风格与次按钮入口', () => {
    const html = renderToStaticMarkup(
      createElement(
        RuntimeProvider,
        {
          value: {
            runtimeMode: 'server',
            authMode: 'server-session',
            authenticated: true,
            initialized: true,
            onLogout: () => Promise.resolve(),
          },
        },
        createElement(BlocksStyleCard, {
          client: createClientFixture(),
          schemaVersion: 1,
          site: {
            name: '临水映像',
            author: '林晚',
            sourceLocale: 'zh-CN',
            locales: ['zh-CN'],
            preset: 'editorial-black',
            styleFamily: null,
            favicon: null,
            footer: {},
            basePath: '',
          },
        }),
      ),
    );
    expect(html).toContain('editorial-black');
    expect(html).toContain('psb-button--secondary');
    expect(html).not.toContain('查看升级计划');
  });
});
