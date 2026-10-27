/**
 * 换版预检模型（纯函数）：把「现有内容能不能放进新模板」翻译成界面可展示的结构。
 *
 * 服务端仍是唯一判定方（`packages/templates/src/swap.ts`）；这里只做界面侧的
 * 可见性预检：契约版本与模块接受度能本地算，`layouts` 覆盖不能（GET /api/templates
 * 不带 layouts），所以 `blocked` 只覆盖已知不兼容，缺版式留给服务端在确认时拒绝。
 */
import { describe, expect, it } from 'vitest';

import {
  analyzeSwap,
  describeSwapDiagnostics,
} from '../../../../apps/studio/src/ui/features/templates/template-swap-model.js';
import type { PageUsage } from '../../../../apps/studio/src/ui/features/templates/template-swap-model.js';
import type {
  AppDiagnostic,
  PageSummaryView,
  TemplateSummaryView,
} from '../../../../apps/studio/src/ui/data/types.js';

function preset(overrides: Partial<TemplateSummaryView> = {}): TemplateSummaryView {
  return {
    templateId: 'next',
    name: { 'zh-CN': '下一个' },
    contractVersion: 1,
    slots: [
      { name: 'page.body', accepts: ['catalog', 'section', 'gallery'] },
      { name: 'page.aside', accepts: ['catalog'] },
    ],
    source: 'builtin',
    ...overrides,
  };
}

const USAGE: readonly PageUsage[] = [
  {
    pageId: 'P1',
    title: '首页',
    kind: 'home',
    moduleTypes: ['catalog', 'section', 'gallery'],
  },
  {
    pageId: 'P2',
    title: '关于',
    kind: 'about',
    moduleTypes: ['section'],
  },
  {
    pageId: 'P3',
    title: '空页',
    kind: 'custom',
    moduleTypes: [],
  },
];

const PAGES: readonly PageSummaryView[] = USAGE.map((page) => ({
  id: page.pageId,
  kind: page.kind as PageSummaryView['kind'],
  title: page.title,
  intro: { 'zh-CN': '' },
  parentId: null,
  order: 0,
  inNavigation: false,
  withdrawn: false,
}));

describe('analyzeSwap：本地可见的兼容性预检', () => {
  it('契约版本一致且模块全被接受：不阻断', () => {
    const check = analyzeSwap({ current: preset(), next: preset(), usage: USAGE });
    expect(check.status).toBe('ready');
    expect(check.versionMismatch).toBe(false);
    expect(check.missingModuleTypes).toEqual([]);
    expect(check.affectedPages).toEqual([]);
    expect(check.blocked).toBe(false);
  });

  it('新模板不接受某些模块：列出缺失类型与受影响页面（去重、保持出现顺序）', () => {
    const check = analyzeSwap({
      current: preset(),
      next: preset({
        slots: [{ name: 'page.body', accepts: ['catalog'] }],
      }),
      usage: USAGE,
    });
    expect(check.missingModuleTypes).toEqual(['section', 'gallery']);
    expect(check.affectedPages.map((page) => page.pageId)).toEqual(['P1', 'P2']);
    expect(check.blocked).toBe(true);
  });

  it('契约版本不一致：直接阻断，不依赖模块检查', () => {
    const check = analyzeSwap({
      current: preset({ templateId: 'old', contractVersion: 1 }),
      next: preset({ contractVersion: 2 }),
      usage: USAGE,
    });
    expect(check.versionMismatch).toBe(true);
    expect(check.blocked).toBe(true);
  });

  it('当前模板不可知时不把版本当成不兼容；读不出的页面单独记录', () => {
    const check = analyzeSwap({
      current: undefined,
      next: preset(),
      usage: USAGE,
      unreadPageIds: ['P9'],
    });
    expect(check.versionMismatch).toBe(false);
    expect(check.unreadPageIds).toEqual(['P9']);
    expect(check.blocked).toBe(false);
  });
});

describe('describeSwapDiagnostics：服务端诊断落到页面 / 模块', () => {
  const diagnostics: readonly AppDiagnostic[] = [
    {
      code: 'template.missing_layout',
      severity: 'error',
      params: { templateId: 'next', pageKind: 'about' },
      target: { kind: 'artifact', id: 'template.json' },
    },
    {
      code: 'template.module_not_accepted',
      severity: 'error',
      params: { templateId: 'next', slot: '', moduleType: 'gallery', pageId: '' },
      target: { kind: 'artifact', id: 'template.json' },
    },
  ];

  it('missing_layout 命中同 kind 的页面；module_not_accepted 命中用到该类型的页面', () => {
    const described = describeSwapDiagnostics(diagnostics, PAGES, USAGE);
    expect(described).toHaveLength(2);
    expect(described[0]?.code).toBe('template.missing_layout');
    expect(described[0]?.affectedPageTitles).toEqual(['关于']);
    expect(described[1]?.code).toBe('template.module_not_accepted');
    expect(described[1]?.affectedPageTitles).toEqual(['首页']);
  });

  it('未知 code 原样带出，不伪造页面', () => {
    const described = describeSwapDiagnostics(
      [
        {
          code: 'template.contract_mismatch',
          severity: 'error',
          params: { templateId: 'next', found: 2, supported: 1 },
          target: { kind: 'artifact', id: 'template.json' },
        },
      ],
      PAGES,
      USAGE,
    );
    expect(described[0]?.code).toBe('template.contract_mismatch');
    expect(described[0]?.affectedPageTitles).toEqual([]);
  });
});
