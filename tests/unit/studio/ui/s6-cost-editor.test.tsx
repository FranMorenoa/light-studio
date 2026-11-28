/**
 * S6 性价比阶段 B 域：编辑器模型/组件批量单测（W16 S6）。
 *
 * 补既有覆盖的缺口（block-editor-model.test.ts / block-components.test.ts
 * 已盖的 ULID、过滤、v2 脏判定、replaceBlock、moveBlock、缺图绑定、空态等
 * 不在此重复计数），三个稳定场景 ID：
 *
 * - **S6C-UI-01** `installComposition` 完整语义：配方 params 覆盖 schema 默认
 *   值、context 输入默认 current-work 绑定（fields 取声明、缺省 ['title']）、
 *   chrome 整体替换、既有块在前新块追加在后、新实例 ID 全部来自注入的 newId
 *   且互不相同、与既有块 ID 不同；
 * - **S6C-UI-03** v1 兼容读取不隐式升级（界面层）：`LegacyPageSummary` 只读
 *   渲染——旧项目提示文案、标题/简介/模块仍展示、无任何板块编辑控件。判定
 *   权威在 PageEditorPage.tsx:512 的分支 `state.draft.layout === undefined`
 *   （无 layout 即旧页），本测试直接按该分支的落点组件渲染；
 * - **S6C-UI-04** 参数/绑定更新纯函数语义：null 移除绑定、设值深拷贝、params
 *   合并 patch 保兄弟键、两个函数都不原地改入参（深冻结后调用不抛错）、对
 *   数组中其它实例零影响。
 *
 * 环境约束：Node/SSR（仓库无 jsdom / @testing-library），渲染断言走
 * `renderToStaticMarkup`（同 block-components.test.ts 的模式）；交互型断言
 * （撤销删除的组件内状态）不在此域，已移交浏览器域。
 */
import { describe, expect, it } from 'vitest';

import { setUiLanguage } from '../../../../apps/studio/src/ui/app/messages.js';
import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { LegacyPageSummary } from '../../../../apps/studio/src/ui/features/page-editor/LegacyPageSummary.js';
import { blockText } from '../../../../apps/studio/src/ui/features/page-editor/block-editor-messages.js';
import {
  installComposition,
  updateBlockBinding,
  updateBlockParams,
} from '../../../../apps/studio/src/ui/features/page-editor/block-editor-model.js';
import type {
  BlockManifestView,
  CompositionView,
} from '../../../../apps/studio/src/ui/features/page-editor/block-editor-model.js';
import type { PageDraft } from '../../../../apps/studio/src/ui/features/page-editor/page-editor-model.js';
import type { DesignBlockInstance } from '../../../../packages/core-schema/src/index.js';

const BLOCK_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV301';
const OTHER_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV302';

/**
 * S6C-UI-01 用的扩展夹具：与 block-editor-model.test.ts 的 block()/recipe()
 * 同一模式，但变体 paramsSchema 的两个键**都是 required 且带 default**（实现
 * 的 defaultParams 只对 required 键落默认值），inputs 里有两条 context 输入
 * （一条声明 fields、一条缺省）与一条 text 输入（不应被自动绑定）。
 */
function block(id: string): BlockManifestView {
  return {
    blockId: id,
    version: '1.0.0',
    digest: 'a'.repeat(64),
    manifest: {
      id,
      version: '1.0.0',
      styleFamilyId: 'black-gold',
      pageKinds: ['home'],
      name: { 'zh-CN': id },
      inputs: [
        {
          name: 'main',
          type: 'context',
          required: true,
          role: 'content',
          localizable: true,
          fields: ['title', 'text'],
        },
        { name: 'aside', type: 'context', required: false, role: 'content', localizable: true },
        { name: 'copy', type: 'text', required: false, role: 'content', localizable: true },
      ],
      variants: [
        {
          id: 'default',
          name: { 'zh-CN': '默认' },
          paramsSchema: {
            type: 'object',
            properties: {
              density: { type: 'enum', values: ['compact', 'roomy'], default: 'compact' },
              caption: { type: 'enum', values: ['auto', 'hidden'], default: 'auto' },
            },
            required: ['density', 'caption'],
            additionalProperties: false,
          },
        },
      ],
    },
  };
}

/**
 * 无 context 输入的对照块（配方条目二用它）：变体参数 schema 与 hero 相同，
 * inputs 只剩一条 text 输入——用条目间 bindings 的差异把「哪条 entry 产出哪个
 * 实例」钉死，避免两个夹具长得一样导致断言巧合通过。
 */
function plainBlock(id: string): BlockManifestView {
  return {
    blockId: id,
    version: '1.0.0',
    digest: 'a'.repeat(64),
    manifest: {
      id,
      version: '1.0.0',
      styleFamilyId: 'black-gold',
      pageKinds: ['home'],
      name: { 'zh-CN': id },
      inputs: [{ name: 'copy', type: 'text', required: false, role: 'content', localizable: true }],
      variants: [
        {
          id: 'default',
          name: { 'zh-CN': '默认' },
          paramsSchema: {
            type: 'object',
            properties: {
              density: { type: 'enum', values: ['compact', 'roomy'], default: 'compact' },
              caption: { type: 'enum', values: ['auto', 'hidden'], default: 'auto' },
            },
            required: ['density', 'caption'],
            additionalProperties: false,
          },
        },
      ],
    },
  };
}

/** 双条目配方：条目一给了 density、没给 caption；条目二 params 全空。 */
function recipe(): CompositionView {
  return {
    compositionId: OTHER_ID,
    version: '1.0.0',
    digest: 'b'.repeat(64),
    recipe: {
      schemaVersion: 1,
      id: OTHER_ID,
      version: '1.0.0',
      styleFamilyId: 'black-gold',
      name: { 'zh-CN': '首页组合' },
      preview: 'previews/home.svg',
      pageKinds: ['home'],
      entries: [
        {
          key: 'hero',
          blockId: 'hero',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: { density: 'roomy' },
          bindingSlots: {},
        },
        {
          key: 'second',
          blockId: 'second',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindingSlots: {},
        },
      ],
      chrome: { navigation: 'auto', footer: 'auto' },
    },
  };
}

/** S6C-UI-04 用的双绑定实例。 */
function instance(instanceId: string): DesignBlockInstance {
  return {
    source: 'design',
    instanceId,
    blockId: 'hero',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: { density: 'roomy', caption: 'auto' },
    bindings: {
      copy: { type: 'text', value: { 'zh-CN': '标题' } },
      items: { type: 'works', workIds: [OTHER_ID] },
    },
  };
}

/** 深冻结：实现若原地写任何一层（含嵌套），严格模式下会当场抛错。 */
function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value as Record<string, unknown>)) {
      deepFreeze(child);
    }
    Object.freeze(value);
  }
  return value;
}

describe('S6 editor cost batch (W16 S6 B domain)', () => {
  it('S6C-UI-01 (a) recipe params override schema defaults; missing keys fall back to defaults', () => {
    const layout = installComposition(
      {
        mode: 'blocks',
        blocks: [],
        chrome: { navigation: 'neutral', footer: 'neutral' },
      },
      recipe(),
      [block('hero'), plainBlock('second')],
      () => BLOCK_ID,
    );
    // 空布局起步：blocks[0] 是条目一、blocks[1] 是条目二。
    // 条目一：配方给了 density，caption 没给 → 取 schema 默认。
    expect(layout.blocks[0]?.params).toEqual({ density: 'roomy', caption: 'auto' });
    // 条目二：配方 params 全空 → 两个键都取 schema 默认。
    expect(layout.blocks[1]?.params).toEqual({ density: 'compact', caption: 'auto' });
  });

  it('S6C-UI-01 (b) context inputs install current-work bindings with declared fields', () => {
    const layout = installComposition(
      { mode: 'blocks', blocks: [], chrome: { navigation: 'neutral', footer: 'neutral' } },
      recipe(),
      [block('hero'), plainBlock('second')],
      () => BLOCK_ID,
    );
    // 条目一（hero）的 context 输入默认生成 current-work 绑定：fields 取声明
    // 的 input.fields，缺省时回 ['title']；非 context 输入（copy，text 型）
    // 不自动绑定。
    expect(layout.blocks[0]?.bindings).toEqual({
      main: { type: 'current-work', fields: ['title', 'text'] },
      aside: { type: 'current-work', fields: ['title'] },
    });
    expect(layout.blocks[0]?.bindings['copy']).toBeUndefined();
    // 条目二（second）没有任何 context 输入 → bindings 全空。
    expect(layout.blocks[1]?.bindings).toEqual({});
  });

  it('S6C-UI-01 (c) chrome is wholly replaced by the recipe chrome', () => {
    const composition = recipe();
    const layout = installComposition(
      { mode: 'blocks', blocks: [], chrome: { navigation: 'neutral', footer: 'neutral' } },
      composition,
      [block('hero'), plainBlock('second')],
      () => BLOCK_ID,
    );
    // 前后值不同，且整体等于配方 chrome（不是逐键合并），并且是深拷贝。
    expect(layout.chrome).toEqual({ navigation: 'auto', footer: 'auto' });
    expect(layout.chrome).not.toEqual({ navigation: 'neutral', footer: 'neutral' });
    expect(layout.chrome).not.toBe(composition.recipe.chrome);
  });

  it('S6C-UI-01 (d) pre-existing blocks stay ahead and new blocks append in recipe order', () => {
    const existing = {
      source: 'design' as const,
      instanceId: BLOCK_ID,
      blockId: 'kept',
      blockVersion: '1.0.0',
      variantId: 'default',
      params: {},
      bindings: {},
    };
    const issued: string[] = [];
    const layout = installComposition(
      { mode: 'blocks', blocks: [existing], chrome: { navigation: 'neutral', footer: 'neutral' } },
      recipe(),
      [block('hero'), plainBlock('second')],
      () => {
        const id = `01JD8Q2W3X4Y5Z6A7B8C9DN${String(issued.length + 1).padStart(3, '0')}`;
        issued.push(id);
        return id;
      },
    );
    // 既有块保持在前（同一引用），新块按配方 entries 顺序追加在后。
    expect(layout.blocks[0]).toBe(existing);
    expect(layout.blocks.map((entry) => entry.blockId)).toEqual(['kept', 'hero', 'second']);
    expect(layout.blocks.map((entry) => entry.instanceId)).toEqual([
      BLOCK_ID,
      issued[0],
      issued[1],
    ]);
  });

  it('S6C-UI-01 (e) new instance IDs all come from the injected newId and stay pairwise distinct', () => {
    const issued: string[] = [];
    const layout = installComposition(
      { mode: 'blocks', blocks: [], chrome: { navigation: 'neutral', footer: 'neutral' } },
      recipe(),
      [block('hero'), plainBlock('second')],
      () => {
        const id = `01JD8Q2W3X4Y5Z6A7B8C9DN${String(issued.length + 1).padStart(3, '0')}`;
        issued.push(id);
        return id;
      },
    );
    const newIds = layout.blocks.map((entry) => entry.instanceId);
    // 每个新实例的 ID 与 newId 的发放序列一一对应，互不相同，也与既有块 ID 无交集。
    expect(newIds).toEqual(issued);
    expect(new Set(newIds).size).toBe(newIds.length);
    expect(newIds).not.toContain(BLOCK_ID);
    expect(newIds).not.toContain(OTHER_ID);
  });

  it('S6C-UI-03 legacy draft renders a read-only summary without block editing controls', () => {
    // 判定权威：PageEditorPage.tsx:512 的 `state.draft.layout === undefined`
    // ——无 layout 即旧页，直接落到 LegacyPageSummary（界面层不隐式升级）。
    setUiLanguage('zh-CN');
    const text = blockText();
    const draft: PageDraft = {
      title: '旧版首页',
      intro: '旧简介文字',
      introLocales: { 'zh-CN': '旧简介文字' },
      withdrawn: false,
      modules: [
        {
          raw: {},
          display: { type: 'gallery', title: '近作一组', entryCount: 4, sourceKind: 'fixed' },
          content: { type: 'gallery', title: '近作一组', source: null },
        },
        {
          raw: {},
          display: { type: 'catalog', title: null, entryCount: 6, sourceKind: null },
          content: { type: 'catalog', entries: [] },
        },
      ],
      // layout 故意缺省：旧页的形状。
    };
    const html = renderToStaticMarkup(createElement(LegacyPageSummary, { draft }));
    // 旧项目只读提示文案（取 messages 实值）与状态语义标记。
    expect(html).toContain(text.legacy);
    expect(html).toContain('role="status"');
    // 草稿字段仍展示：标题（h1 + 只读输入框）、简介（只读文本域）、模块清单。
    expect(html).toContain('旧版首页');
    expect(html).toContain('旧简介文字');
    expect(html).toContain('readOnly');
    expect(html).toContain('近作一组');
    expect(html).toContain('catalog');
    // 不含任何板块编辑控件：添加组合 / 添加板块 / 保存 / 检查器 / 板块库，无按钮。
    expect(html).not.toContain(text.install);
    expect(html).not.toContain(text.insert);
    expect(html).not.toContain(text.save);
    expect(html).not.toContain(text.inspector);
    expect(html).not.toContain(text.library);
    expect(html).not.toContain('<button');
  });

  it('S6C-UI-04 (a) updateBlockBinding removes on null and installs a deep copy otherwise', () => {
    const input = deepFreeze(instance(BLOCK_ID));
    const before = structuredClone(input);
    // null → 移除该绑定，兄弟键保留，返回新实例。
    const removed = updateBlockBinding(input, 'copy', null);
    expect('copy' in removed.bindings).toBe(false);
    expect(removed.bindings).toEqual({ items: { type: 'works', workIds: [OTHER_ID] } });
    expect(removed).not.toBe(input);
    // 设值 → 写入的是深拷贝：改原对象不再影响结果。
    const binding = deepFreeze({ type: 'works' as const, workIds: ['01JD8Q2W3X4Y5Z6A7B8C9DW001'] });
    const updated = updateBlockBinding(input, 'main', binding);
    expect(updated.bindings['main']).toEqual({
      type: 'works',
      workIds: ['01JD8Q2W3X4Y5Z6A7B8C9DW001'],
    });
    expect(updated.bindings['main']).not.toBe(binding);
    // 入参零改动（深冻结未抛错 + 值未变）。
    expect(input).toEqual(before);
  });

  it('S6C-UI-04 (b) updateBlockParams merges the patch keeping sibling keys; both leave inputs and sibling instances untouched', () => {
    // 合并语义：patch 只覆盖同名键，兄弟键保留。
    const paramsInput = deepFreeze(instance(OTHER_ID));
    const paramsBefore = structuredClone(paramsInput);
    const merged = updateBlockParams(paramsInput, { density: 'compact', note: '手记' });
    expect(merged.params).toEqual({ density: 'compact', caption: 'auto', note: '手记' });
    expect(merged).not.toBe(paramsInput);
    expect(paramsInput).toEqual(paramsBefore);

    // 双实例布局：操作其一，另一实例引用与值都不变，被操作实例自身也不变。
    const first = deepFreeze(instance(BLOCK_ID));
    const second = deepFreeze(instance(OTHER_ID));
    const secondBefore = structuredClone(second);
    const layout = {
      mode: 'blocks' as const,
      blocks: [first, second],
      chrome: { navigation: 'neutral' as const, footer: 'neutral' as const },
    };
    const updatedFirst = updateBlockParams(layout.blocks[0]!, { density: 'compact' });
    expect(updatedFirst.params).toEqual({ density: 'compact', caption: 'auto' });
    expect(layout.blocks[1]).toBe(second);
    expect(layout.blocks[1]).toEqual(secondBefore);
    expect(layout.blocks[0]).toEqual(structuredClone(first));
    const reboundFirst = updateBlockBinding(layout.blocks[0]!, 'items', null);
    expect('items' in reboundFirst.bindings).toBe(false);
    expect(layout.blocks[1]).toBe(second);
    expect(layout.blocks[1]).toEqual(secondBefore);
    expect(layout.blocks[0]).toEqual(structuredClone(first));
  });
});
