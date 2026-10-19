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
    onSelect: () => undefined,
    onSubmit: () => undefined,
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

describe('mock 客户端的换版往返', () => {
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
});
