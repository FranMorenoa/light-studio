/**
 * 导航编辑器（Wave 12 S2，ADR-0057 / D-196）：纯函数模型 + 页面 SSR。
 *
 * 模型覆盖：读入排序、跨多位移动、增删、label 更新与空键省略、补丁序号归一、
 * 脏标记与源语言 label 必填。SSR 覆盖：条目行（槽位 / 标题 / 地址 / S9 同口径
 * 语言页签）、未填标记与回退提示、从源语言复制、撤下条目提示、添加区置灰、
 * 空态文案与保存条。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { zhCNMessages } from '../../../../apps/studio/src/ui/app/messages.js';
import { NavigationPage } from '../../../../apps/studio/src/ui/routes/NavigationPage.js';
import { createClientFixture } from './client-fixture.js';
import {
  addEntry,
  buildNavigationPatch,
  hasMissingSourceLabel,
  isNavigationDirty,
  moveEntryTo,
  readNavigationDraft,
  removeEntryAt,
  updateEntryLabel,
} from '../../../../apps/studio/src/ui/features/navigation/navigation-model.js';

const P1 = '01JD8Q2W3X4Y5Z6A7B8C9DP001';
const P2 = '01JD8Q2W3X4Y5Z6A7B8C9DP002';
const P3 = '01JD8Q2W3X4Y5Z6A7B8C9DP003';

const SOURCE = [
  { pageId: P2, label: { 'zh-CN': '展列' }, order: 2 },
  { pageId: P1, label: { 'zh-CN': '首页' }, order: 0 },
  { pageId: P3, label: { 'zh-CN': '关于' }, order: 1 },
];

describe('navigation-model：读入与排序', () => {
  it('按 order 升序读入；同 order 按出现顺序', () => {
    expect(readNavigationDraft(SOURCE).map((entry) => entry.pageId)).toEqual([P1, P3, P2]);
    const tied = readNavigationDraft([
      { pageId: P1, label: {}, order: 1 },
      { pageId: P2, label: {}, order: 1 },
    ]);
    expect(tied.map((entry) => entry.pageId)).toEqual([P1, P2]);
  });
});

describe('navigation-model：增删与移动', () => {
  it('moveEntryTo 跨多位移动（先摘再插）；越界与原位返回原数组', () => {
    const draft = readNavigationDraft(SOURCE);
    expect(moveEntryTo(draft, 2, 0).map((entry) => entry.pageId)).toEqual([P2, P1, P3]);
    expect(moveEntryTo(draft, 0, 2).map((entry) => entry.pageId)).toEqual([P3, P2, P1]);
    expect(moveEntryTo(draft, 1, 1)).toBe(draft);
    expect(moveEntryTo(draft, -1, 0)).toBe(draft);
    expect(moveEntryTo(draft, 0, 3)).toBe(draft);
  });

  it('addEntry 追加末尾，label 只种源语言 = 页面标题（不代写其它语言）', () => {
    const draft = readNavigationDraft(SOURCE);
    const next = addEntry(draft, P3, 'zh-CN', '关于');
    expect(next).toHaveLength(4);
    expect(next[3]).toEqual({ pageId: P3, label: { 'zh-CN': '关于' } });
  });

  it('removeEntryAt 删除指定条；越界原样返回', () => {
    const draft = readNavigationDraft(SOURCE);
    expect(removeEntryAt(draft, 1).map((entry) => entry.pageId)).toEqual([P1, P2]);
    expect(removeEntryAt(draft, 9)).toBe(draft);
  });
});

describe('navigation-model：label 与补丁', () => {
  it('updateEntryLabel 写一条语言键、其它键保留；同值返回原数组', () => {
    const draft = readNavigationDraft(SOURCE);
    const next = updateEntryLabel(draft, 0, 'en', 'Home');
    expect(next[0]?.label).toEqual({ 'zh-CN': '首页', en: 'Home' });
    expect(updateEntryLabel(draft, 0, 'zh-CN', '首页')).toBe(draft);
  });

  it('buildNavigationPatch：order 按下标归一，label 省略空串语言键', () => {
    const draft = updateEntryLabel(readNavigationDraft(SOURCE), 1, 'en', '');
    expect(buildNavigationPatch(draft)).toEqual([
      { pageId: P1, label: { 'zh-CN': '首页' }, order: 0 },
      { pageId: P3, label: { 'zh-CN': '关于' }, order: 1 },
      { pageId: P2, label: { 'zh-CN': '展列' }, order: 2 },
    ]);
    // 源语言留空且传入原标题回退表时，保存补丁自动回退到页面原标题
    const cleared = updateEntryLabel(draft, 0, 'zh-CN', '');
    expect(
      buildNavigationPatch(cleared, {
        sourceLocale: 'zh-CN',
        fallbackTitles: { [P1]: '首页原标题', [P2]: '展列', [P3]: '关于' },
      }),
    ).toEqual([
      { pageId: P1, label: { 'zh-CN': '首页原标题' }, order: 0 },
      { pageId: P3, label: { 'zh-CN': '关于' }, order: 1 },
      { pageId: P2, label: { 'zh-CN': '展列' }, order: 2 },
    ]);
  });

  it('hasMissingSourceLabel：源语言 label 为空串或缺失时为 true', () => {
    expect(hasMissingSourceLabel(readNavigationDraft(SOURCE), 'zh-CN')).toBe(false);
    expect(
      hasMissingSourceLabel(
        [
          { pageId: P1, label: { 'zh-CN': '' } },
          { pageId: P2, label: { en: 'x' } },
        ],
        'zh-CN',
      ),
    ).toBe(true);
  });

  it('isNavigationDirty：条目数 / 顺序 / label 任一变化即脏', () => {
    const draft = readNavigationDraft(SOURCE);
    expect(isNavigationDirty(draft, readNavigationDraft(SOURCE))).toBe(false);
    expect(isNavigationDirty(moveEntryTo(draft, 0, 1), draft)).toBe(true);
    expect(isNavigationDirty(updateEntryLabel(draft, 0, 'en', 'Home'), draft)).toBe(true);
    expect(isNavigationDirty(removeEntryAt(draft, 0), draft)).toBe(true);
    // 空串键与省略键在补丁形状下等价（保存归一后不再脏）
    const emptied = updateEntryLabel(
      [{ pageId: P1, label: { 'zh-CN': '首页', en: 'Home' } }],
      0,
      'en',
      '',
    );
    expect(isNavigationDirty(emptied, [{ pageId: P1, label: { 'zh-CN': '首页' } }])).toBe(true); // 草稿层面仍算不同（空串键存在）
  });
});

describe('NavigationPage（renderToStaticMarkup）', () => {
  const TEXT = zhCNMessages.navigationEditor;

  const PAGES = [
    {
      id: P1,
      kind: 'home',
      title: '首页',
      intro: {},
      parentId: null,
      order: 0,
      inNavigation: true,
      withdrawn: false,
    },
    {
      id: P2,
      kind: 'gallery',
      title: '展列',
      intro: {},
      parentId: null,
      order: 1,
      inNavigation: true,
      withdrawn: true,
    },
    {
      id: P3,
      kind: 'about',
      title: '关于',
      intro: {},
      parentId: null,
      order: 2,
      inNavigation: false,
      withdrawn: false,
    },
  ] as const;

  function render(props: Partial<Parameters<typeof NavigationPage>[0]> = {}): string {
    return renderToStaticMarkup(
      createElement(NavigationPage, {
        client: createClientFixture(),
        navigation: [
          { pageId: P1, label: { 'zh-CN': '首页' }, order: 0 },
          { pageId: P2, label: { 'zh-CN': '展列' }, order: 1 },
        ],
        pages: PAGES,
        addresses: { 'zh-CN': { [P1]: 'index', [P2]: 'portfolio' } },
        locales: ['zh-CN', 'en'],
        sourceLocale: 'zh-CN',
        locale: 'zh-CN',
        ...props,
      }),
    );
  }

  it('条目行：槽位序号、标题、当前语言地址、语言页签与激活输入框、上移/下移/移除', () => {
    const html = render();
    expect(html).toContain('data-psb="navigation-page"');
    expect(html).toContain('data-psb="navigation-entry"');
    expect(html).toContain('>首页</span>');
    expect(html).toContain('>index</span>');
    // S9 同口径：每条目按 site.locales 出两个页签，默认激活源语言 → 只渲染源输入框。
    expect(html.match(/data-psb="navigation-label-tab"/gu)).toHaveLength(4);
    expect(html.match(/data-psb="navigation-label"/gu)).toHaveLength(2);
    expect(html).toContain('data-psb="navigation-label" data-locale="zh-CN"');
    expect(html).not.toContain('data-psb="navigation-label" data-locale="en"');
    expect(html).toContain('data-psb="navigation-move-up"');
    expect(html).toContain('data-psb="navigation-move-down"');
    expect(html).toContain('data-psb="navigation-remove"');
    expect(html).toContain('psb-button--subtle');
    expect(html).toContain('placeholder="首页"');
    // 不在导航里的「关于」是候选；前两行已在导航 → 只剩一个可选项
    expect(html).toContain('>选择页面…</option>');
    expect(html).toContain(`<option value="${P3}">关于</option>`);
  });

  it('语言页签（S9 同口径）：未填的非源语言 tab 带「未填写」标记，默认激活源语言', () => {
    const html = render();
    expect(html).toContain('data-psb="navigation-label-tabs"');
    expect(html).toContain('data-psb="navigation-label-tab" data-locale="zh-CN"');
    expect(html).toContain('data-psb="navigation-label-tab" data-locale="en"');
    // 夹具的条目都只有 zh-CN label → en tab 文案带标记；aria-pressed 只落在源语言。
    expect(html).toContain('>en · 未填写</button>');
    expect(html.match(/aria-pressed="true"/gu)).toHaveLength(2);
    // 默认源语言态：回退提示与复制按钮都不出现（激活 en 后才有，见下条）。
    expect(html).not.toContain('data-psb="navigation-label-copy"');
    expect(html).not.toContain('未填写（构建时回退到源语言）');
  });

  it('未填提示与从源语言复制：激活非源语言时出现；源语言为空则复制禁用', () => {
    // 正常数据激活态默认源语言，提示与按钮归交互路径（S9 同口径）；SSR 下唯一
    // 能静态呈现「激活非源语言」的是语言集不含源语言的防御回退分支，借它断言。
    const filled = render({ locales: ['en'], sourceLocale: 'zh-CN' });
    expect(filled).toContain('data-psb="navigation-label" data-locale="en"');
    expect(filled).toContain('未填写（构建时回退到源语言）');
    expect(filled).toContain('data-psb="navigation-label-copy" data-locale="en">');
    // 源语言 label 为空的条目：提示仍在，复制按钮禁用（没有可复制的内容）。
    const emptySource = render({
      locales: ['en'],
      sourceLocale: 'zh-CN',
      navigation: [
        { pageId: P1, label: {}, order: 0 },
        { pageId: P2, label: { en: 'Gallery' }, order: 1 },
      ],
    });
    expect(emptySource).toContain('data-psb="navigation-label-copy" data-locale="en" disabled');
  });

  it('撤下中的条目：提示「撤下中，站点不显示」，不自动删除', () => {
    const html = render();
    expect(html).toContain(TEXT.withdrawnHint);
    expect(html).toContain('>展列');
  });

  it('空导航：显示空态文案与说明；没有条目行', () => {
    const html = render({ navigation: [] });
    expect(html).toContain(TEXT.emptyDescription);
    expect(html).not.toContain('data-psb="navigation-entry"');
  });

  it('所有页面都已在导航里：添加区给「都在导航里」说明', () => {
    const html = render({
      navigation: [
        { pageId: P1, label: { 'zh-CN': '首页' }, order: 0 },
        { pageId: P2, label: { 'zh-CN': '展列' }, order: 1 },
        { pageId: P3, label: { 'zh-CN': '关于' }, order: 2 },
      ],
    });
    expect(html).toContain(TEXT.noCandidates);
  });

  it('保存条：干净态显示「已是保存后的内容」、保存禁用；源语言为空时不报「必填」阻断且占位为原标题', () => {
    const html = render();
    expect(html).toContain('data-testid="navigation-save"');
    expect(html).toContain('disabled');
    expect(html).toContain(TEXT.unchanged);

    const emptyLabelHtml = render({
      navigation: [{ pageId: P1, label: {}, order: 0 }],
    });
    expect(emptyLabelHtml).not.toContain(TEXT.labelRequired);
    expect(emptyLabelHtml).toContain('placeholder="首页"');
  });
});
