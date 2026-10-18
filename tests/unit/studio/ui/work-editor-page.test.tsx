/**
 * U-：作品编辑页的展示断言（renderToStaticMarkup，纯 props 驱动）。
 *
 * 覆盖三局面（loading / 读取失败 / 就绪）与就绪态下的脏标记、保存中、成功、
 * 三类失败信封（precondition / locked / schema）、文件路径提示与英文文案表；
 * 输入与点击的交互归 e2e（D-112），这里不引 testing-library。
 * 用 createElement 而非 JSX：JSX 运行时（react/jsx-runtime）要从 tests 目录向上
 * 解析，落不到 apps/studio 的依赖里（testing.ts 注释记了同一条教训）。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { WorkEditorView } from '../../../../apps/studio/src/ui/features/work-editor/WorkEditorView.js';
import type { WorkEditorViewState } from '../../../../apps/studio/src/ui/features/work-editor/WorkEditorView.js';
import { WorkEditorPage } from '../../../../apps/studio/src/ui/features/work-editor/WorkEditorPage.js';
import { workEditorMessages } from '../../../../apps/studio/src/ui/app/messages.js';
import { StudioClientContext } from '../../../../apps/studio/src/ui/data/context.js';
import { createMockClient } from '../../../../apps/studio/src/ui/data/mock.js';

const TEXT = workEditorMessages['zh-CN'];
const BODY = '山脊上的八帧，按拍摄顺序排列。';

const CLEAN: WorkEditorViewState = {
  status: 'ready',
  title: '山径八帧',
  body: BODY,
  savedTitle: '山径八帧',
  savedBody: BODY,
  saving: false,
  outcome: null,
};

function renderView(state: WorkEditorViewState, lang: 'zh-CN' | 'en' = 'zh-CN'): string {
  return renderToStaticMarkup(
    createElement(WorkEditorView, {
      lang,
      state,
      onTitleChange: () => undefined,
      onBodyChange: () => undefined,
      onSave: () => undefined,
    }),
  );
}

describe('WorkEditorView 就绪态', () => {
  it('标题在输入框、正文在多行文本域，保存按钮与返回链接都在', () => {
    const html = renderView(CLEAN);
    expect(html).toContain(TEXT.heading);
    expect(html).toContain(`value="山径八帧"`);
    expect(html).toContain(BODY);
    expect(html).toContain(TEXT.titleLabel);
    expect(html).toContain(TEXT.bodyLabel);
    expect(html).toContain(`>${TEXT.save}</button>`);
    expect(html).toContain('href="#/works"');
    expect(html).toContain(TEXT.backToList);
  });

  it('未落盘的改动显示脏标记，落盘一致时不显示', () => {
    const dirty: WorkEditorViewState = { ...CLEAN, title: '山径八帧（改）' };
    expect(renderView(dirty)).toContain(TEXT.dirty);
    expect(renderView(CLEAN)).not.toContain(TEXT.dirty);
  });

  it('保存中显示状态条、按钮换文案并禁用', () => {
    const html = renderView({ ...CLEAN, saving: true });
    expect(html).toContain(TEXT.saving);
    expect(html).not.toContain(`>${TEXT.save}</button>`);
    expect(html).toContain('disabled');
  });

  it('保存成功显示成功状态条', () => {
    const html = renderView({ ...CLEAN, outcome: { kind: 'saved' } });
    expect(html).toContain(TEXT.saved);
    expect(html).toContain('role="status"');
  });

  it('保存失败按信封 errorKind 显示：locked 与 schema 各自的文案', () => {
    const locked = renderView({
      ...CLEAN,
      outcome: { kind: 'failed', errorKind: 'locked' },
    });
    expect(locked).toContain(TEXT.errorKinds.locked);
    expect(locked).toContain('role="alert"');

    const schema = renderView({
      ...CLEAN,
      outcome: { kind: 'failed', errorKind: 'schema' },
    });
    expect(schema).toContain(TEXT.errorKinds.schema);
  });

  it('失败带 invalid-state 的文件路径时，把路径插值进提示', () => {
    const html = renderView({
      ...CLEAN,
      outcome: {
        kind: 'failed',
        errorKind: 'precondition',
        path: 'content/works/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md',
      },
    });
    expect(html).toContain(TEXT.errorKinds.precondition);
    expect(html).toContain('content/works/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md');
  });
});

describe('WorkEditorView 读取失败与语言', () => {
  it('loadFailed：errorKind 文案 + 文件路径提示', () => {
    const html = renderView({
      status: 'loadFailed',
      errorKind: 'precondition',
      path: 'content/works/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md',
    });
    expect(html).toContain(TEXT.loadFailed);
    expect(html).toContain(TEXT.errorKinds.precondition);
    expect(html).toContain('content/works/01JD8Q2W3X4Y5Z6A7B8C9DZZZZ.md');
  });

  it('loading：只显示读取中与返回链接', () => {
    const html = renderView({ status: 'loading' });
    expect(html).toContain(TEXT.loading);
    expect(html).toContain('href="#/works"');
    expect(html).not.toContain('<input');
  });

  it('en 表：标题、按钮与脏标记都是英文', () => {
    const html = renderView({ ...CLEAN, title: '山径八帧（改）' }, 'en');
    expect(html).toContain(workEditorMessages.en.heading);
    expect(html).toContain(workEditorMessages.en.dirty);
    expect(html).toContain(`>${workEditorMessages.en.save}</button>`);
    expect(html).not.toContain(TEXT.dirty);
  });
});

describe('WorkEditorPage 容器（mock client）', () => {
  it('初渲是读取中；SSR 不等 promise，不出现输入框', () => {
    const html = renderToStaticMarkup(
      createElement(
        StudioClientContext.Provider,
        { value: createMockClient() },
        createElement(WorkEditorPage, { workId: '01JD8Q2W3X4Y5Z6A7B8C9DW001' }),
      ),
    );
    expect(html).toContain(TEXT.heading);
    expect(html).toContain(TEXT.loading);
    expect(html).not.toContain('<input');
  });
});
