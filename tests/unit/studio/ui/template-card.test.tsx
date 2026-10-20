/**
 * 版式卡片的选择与提示（renderToStaticMarkup，纯 props 驱动，Wave 5 S4）。
 *
 * 覆盖任务书 S4 验收的「组件测试覆盖选择与提示」三个局面：
 * 1. 清单就绪：预设列出（中文名 + templateId + 当前标记），选中项受控；
 * 2. 不兼容拒绝：failure 的 reason 分流文案 + 诊断 code 列表；
 * 3. 换版成功：重建提示出现（不自动构建的口径在界面上可读）。
 *
 * 容器的网络副作用归 e2e（S6）；这里也顺带锁 mock 客户端的换版往返。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { TemplateSwapCardView } from '../../../../apps/studio/src/ui/features/templates/TemplateSwapCard.js';
import type { TemplateSwapCardViewProps } from '../../../../apps/studio/src/ui/features/templates/TemplateSwapCard.js';
import { createMockClient } from '../../../../apps/studio/src/ui/data/mock.js';
import { messages } from '../../../../apps/studio/src/ui/app/messages.js';

const TEXT = messages.templates;

const PRESETS = [
  {
    templateId: 'editorial-black',
    name: { 'zh-CN': '编辑黑金', 'en-US': 'Editorial Black' },
    contractVersion: 1,
    slots: [{ name: 'page.body', accepts: ['catalog', 'section', 'gallery'] }],
    source: 'builtin' as const,
  },
  {
    templateId: 'user-xx',
    name: { 'zh-CN': '用户模板 XX', en: 'User XX' },
    contractVersion: 1,
    slots: [{ name: 'page.body', accepts: ['catalog', 'section', 'gallery'] }],
    source: 'project' as const,
  },
];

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
    onSelect: () => undefined,
    onSubmit: () => undefined,
    onCopyFromChange: () => undefined,
    onCopyToChange: () => undefined,
    onCopy: () => undefined,
    onReveal: () => undefined,
    ...overrides,
  };
}

describe('S4 清单与选择', () => {
  it('预设列出中文名、templateId、契约版本；当前项带「当前」标记', () => {
    const out = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps()));
    expect(out).toContain('编辑黑金');
    expect(out).toContain('user-xx');
    expect(out).toContain(TEXT.currentMark);
    expect(out).toContain('v1');
  });

  it('lang 挑键：en 环境走 en 条目，缺键回退第一条', () => {
    const en = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps({ lang: 'en' })));
    expect(en).toContain('Editorial Black');
    // user-xx 只有 zh-CN + en（不是 en-US）：en 前缀匹配命中「User XX」。
    expect(en).toContain('User XX');
  });

  it('来源徽标：内置与项目分开；打开目录按钮只在桌面壳（canReveal）出现', () => {
    const browser = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps()));
    expect(browser).toContain(TEXT.sourceBuiltin);
    expect(browser).toContain(TEXT.sourceProject);
    expect(browser).not.toContain('template-reveal-user-xx');

    const desktop = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ canReveal: true })),
    );
    expect(desktop).toContain('data-testid="template-reveal-user-xx"');
    // 内置模板没有项目目录可打开。
    expect(desktop).not.toContain('template-reveal-editorial-black');
  });

  it('选中非当前项时按钮可点；选中当前项时按钮禁用', () => {
    const changed = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ selected: 'editorial-black' })),
    );
    expect(changed).not.toContain('disabled');
    const same = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ selected: 'user-xx' })),
    );
    expect(same).toContain('disabled');
  });

  it('清单读取失败：显示带 errorKind 的失败文案', () => {
    const out = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ presets: null, loadFailed: 'env' })),
    );
    expect(out).toContain(TEXT.loadFailed.replace('{kind}', 'env'));
  });
});

describe('S4 兼容性提示', () => {
  it('不兼容拒绝：reason 分流文案 + 诊断 code 列表', () => {
    const out = renderToStaticMarkup(
      createElement(
        TemplateSwapCardView,
        viewProps({
          selected: 'editorial-black',
          swap: {
            status: 'failed',
            errorKind: 'precondition',
            reason: 'incompatible',
            diagnostics: [
              {
                code: 'template.module_not_accepted',
                severity: 'error',
                params: {},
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
  });

  it('换版成功：重建提示出现（不自动构建）', () => {
    const out = renderToStaticMarkup(
      createElement(
        TemplateSwapCardView,
        viewProps({ current: 'editorial-black', swap: { status: 'done' } }),
      ),
    );
    expect(out).toContain('data-testid="template-swap-done"');
    expect(out).toContain(TEXT.rebuildHint);
  });

  it('普通失败（无 reason 分流）回退通用文案', () => {
    const out = renderToStaticMarkup(
      createElement(
        TemplateSwapCardView,
        viewProps({
          swap: { status: 'failed', errorKind: 'locked', diagnostics: [] },
        }),
      ),
    );
    expect(out).toContain(TEXT.failures.locked);
  });
});

describe('S2 复制内置模板', () => {
  it('源下拉只列内置模板；新 id 与内置同名时提示「覆盖内置」', () => {
    const out = renderToStaticMarkup(
      createElement(TemplateSwapCardView, viewProps({ copyTo: 'editorial-black' })),
    );
    expect(out).toContain('data-testid="template-copy"');
    expect(out).toContain('data-testid="template-copy-shadow"');
    expect(out).toContain(TEXT.copyShadowHint);
    // 源只认内置：项目模板 user-xx 不能当复制源。
    expect(out).not.toContain('<option value="user-xx"');
  });

  it('与内置不同名时不显示覆盖提示', () => {
    const out = renderToStaticMarkup(createElement(TemplateSwapCardView, viewProps()));
    expect(out).not.toContain('data-testid="template-copy-shadow"');
  });

  it('目标已存在：target-not-empty 文案 + 诊断 code', () => {
    const out = renderToStaticMarkup(
      createElement(
        TemplateSwapCardView,
        viewProps({
          copy: {
            status: 'failed',
            errorKind: 'precondition',
            reason: 'target-not-empty',
            diagnostics: [
              {
                code: 'template.duplicate_id',
                severity: 'error',
                params: {},
                target: { kind: 'artifact', id: 'template.json' },
              },
            ],
          },
        }),
      ),
    );
    expect(out).toContain('data-testid="template-copy-failure"');
    expect(out).toContain(TEXT.copyFailures['precondition:target-not-empty']);
    expect(out).toContain('data-testid="template-copy-diagnostics"');
    expect(out).toContain('template.duplicate_id');
  });

  it('复制成功：显示新模板 id，不自动换版', () => {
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

describe('mock 客户端的模板往返', () => {
  it('templates() 列内置预设、swapTemplate() 改 current', async () => {
    const client = createMockClient();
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
    const client = createMockClient();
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
