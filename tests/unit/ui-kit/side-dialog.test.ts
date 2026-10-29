/**
 * SideDialog 的专项断言（W12 S2-R1）。
 *
 * 已知边界与 ConfirmDialog 同：Base UI 1.9 的 Dialog.Popup 强制包在 Portal 里，
 * `renderToStaticMarkup` 丢弃传送门内容——开态 markup 恒为空串。开态结构与回调
 * 接线用「直接调用组件函数」断言元素树（SideDialog 自身不调 hooks）。
 */
import { describe, expect, it } from 'vitest';

import { SideDialog } from '../../../packages/ui-kit/src/index.js';
import { renderToStaticMarkup } from '../../../packages/ui-kit/src/test-ssr.js';
import { findByPsb, invokeProp, walkElements } from './helpers.js';

function baseProps() {
  return {
    open: true,
    onClose: () => {},
    title: '新建页面',
    children: '向导内容',
  };
}

describe('SideDialog', () => {
  it('关闭时不渲染任何内容', () => {
    const html = renderToStaticMarkup(SideDialog({ ...baseProps(), open: false }));
    expect(html).toBe('');
  });

  it('开启时 markup 为空是 Portal 的已知行为（钉住，防 Base UI 变更无感）', () => {
    const html = renderToStaticMarkup(SideDialog(baseProps()));
    expect(html).toBe('');
  });

  it('开态结构：标题、关闭按钮（带可访问名）、内容与默认 data-psb', () => {
    const tree = SideDialog(baseProps());
    const popup = findByPsb(tree, 'side-dialog');
    expect(popup).toBeDefined();
    expect(JSON.stringify(tree)).toContain('新建页面');
    expect(JSON.stringify(tree)).toContain('向导内容');
    const close = findByPsb(tree, 'side-dialog-close');
    expect(close).toBeDefined();
    expect(JSON.stringify(close)).toContain('关闭');
  });

  it('footer 给了才渲染底栏；className 与 dataPsb 透传到弹层根', () => {
    const tree = SideDialog({
      ...baseProps(),
      footer: '动作条',
      className: 'psb-page-create-shell',
      dataPsb: 'page-create-drawer',
    });
    expect(findByPsb(tree, 'page-create-drawer')).toBeDefined();
    expect(JSON.stringify(tree)).toContain('psb-page-create-shell');
    expect(JSON.stringify(tree)).toContain('footer');
    expect(JSON.stringify(tree)).toContain('动作条');
  });

  it('回调接线：onOpenChange(false)（Esc / 点背景路径）与关闭按钮都归到 onClose', () => {
    const calls: string[] = [];
    const tree = SideDialog({ ...baseProps(), onClose: () => calls.push('close') });
    let rootOpenChange: ((next: boolean) => void) | undefined;
    walkElements(tree, (element) => {
      if (typeof element.props['onOpenChange'] === 'function') {
        rootOpenChange = element.props['onOpenChange'] as (next: boolean) => void;
      }
    });
    expect(rootOpenChange).toBeDefined();
    rootOpenChange?.(false);
    // onOpenChange(true)（确认打开）不触发 onClose——只有关闭请求才走回调。
    rootOpenChange?.(true);
    expect(calls).toEqual(['close']);

    const close = findByPsb(tree, 'side-dialog-close');
    expect(close).toBeDefined();
    if (close !== undefined) {
      invokeProp(close, 'onClick');
    }
    expect(calls).toEqual(['close', 'close']);
  });

  it('closeLabel 定制关闭按钮的可访问名', () => {
    const tree = SideDialog({ ...baseProps(), closeLabel: '取消' });
    const close = findByPsb(tree, 'side-dialog-close');
    expect(JSON.stringify(close)).toContain('取消');
  });
});
