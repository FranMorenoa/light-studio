/**
 * DiagnosisList 的专项断言：severity 展示与跳转回调接线（packages.md §5.11）。
 *
 * markup 断言走 renderToStaticMarkup；跳转回调通过「直接调用组件函数」拿元素树
 * 断言（DiagnosisList 自身不调 hooks，直接调用只创建元素，见 helpers.ts 的说明）。
 */
import { describe, expect, it } from 'vitest';

import { DiagnosisList, type DiagnosisView } from '../../../packages/ui-kit/src/index.js';
import { renderToStaticMarkup } from '../../../packages/ui-kit/src/test-ssr.js';
import { findByPsb, findAllByPsb, invokeProp } from './helpers.js';

const items: readonly DiagnosisView[] = [
  {
    code: 'asset.missing-file',
    severity: 'error',
    message: '引用的原图不存在',
    targetLabel: '作品「海边」',
    evidencePath: 'assets/originals/missing.jpg',
  },
  {
    code: 'address.reserved',
    severity: 'warning',
    message: '地址与保留词冲突',
    targetLabel: '作品「约拍」',
  },
];

describe('DiagnosisList', () => {
  it('每条诊断的 severity 落在 data-severity 上', () => {
    const html = renderToStaticMarkup(DiagnosisList({ items }));
    expect(html).toContain('data-severity="error"');
    expect(html).toContain('data-severity="warning"');
    expect(html).toContain('引用的原图不存在');
    expect(html).toContain('作品「约拍」');
  });

  it('提供 onJump 时消息是按钮，点击把 evidencePath 交给回调', () => {
    const jumped: string[] = [];
    const tree = DiagnosisList({
      items,
      onJump: (path) => {
        jumped.push(path);
      },
    });
    const buttons = findAllByPsb(tree, 'diagnosis-message');
    expect(buttons).toHaveLength(2);
    invokeProp(buttons[0]!, 'onClick');
    expect(jumped).toEqual(['assets/originals/missing.jpg']);
  });

  it('没有 evidencePath 的诊断回退到 targetLabel 作为跳转标识', () => {
    const jumped: string[] = [];
    const tree = DiagnosisList({
      items: [items[1]!],
      onJump: (path) => {
        jumped.push(path);
      },
    });
    invokeProp(findByPsb(tree, 'diagnosis-message')!, 'onClick');
    expect(jumped).toEqual(['作品「约拍」']);
  });

  it('不提供 onJump 时不渲染跳转按钮', () => {
    const tree = DiagnosisList({ items });
    expect(findAllByPsb(tree, 'diagnosis-message')).toHaveLength(0);
    const html = renderToStaticMarkup(DiagnosisList({ items }));
    expect(html).toContain('<span class="psb-diagnosis-message"');
  });

  it('evidencePath 有 Tooltip 完整路径（关闭态只渲染触发器）', () => {
    const html = renderToStaticMarkup(DiagnosisList({ items }));
    // Base UI 的 tooltip 触发器带这个属性；Portal 里的弹层内容不进 SSR 输出。
    expect(html).toContain('data-base-ui-tooltip-trigger');
    expect(html).toContain('assets/originals/missing.jpg');
  });
});
