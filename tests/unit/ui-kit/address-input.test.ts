/**
 * AddressInput 的专项断言（packages.md §5.11）。
 *
 * markup 断言走 renderToStaticMarkup；受控回调接线通过元素树断言：
 * AddressInput 自身不调 hooks，直接调用只创建元素（见 helpers.ts 的说明）。
 */
import { describe, expect, it } from 'vitest';

import { AddressInput } from '../../../packages/ui-kit/src/index.js';
import { renderToStaticMarkup } from '../../../packages/ui-kit/src/test-ssr.js';
import { findElement, invokeProp } from './helpers.js';

describe('AddressInput', () => {
  it('受控值落在输入框上', () => {
    const html = renderToStaticMarkup(AddressInput({ value: 'gallery', onChange: () => {} }));
    expect(html).toContain('value="gallery"');
    expect(html).toContain('data-psb="address-input"');
  });

  it('invalid / disabled 落在原生 aria-invalid 与 disabled', () => {
    const html = renderToStaticMarkup(
      AddressInput({ value: 'home', onChange: () => {}, invalid: true, disabled: true }),
    );
    expect(html).toContain('aria-invalid="true"');
    expect(html).toContain('disabled');
  });

  it('输入回调把新值交给 onChange', () => {
    let received: string | undefined;
    const tree = AddressInput({
      value: 'gallery',
      onChange: (next) => {
        received = next;
      },
    });
    // Base UI Input（Field.Control）的受控回调叫 onValueChange。
    const input = findElement(tree, (element) => 'onValueChange' in element.props);
    expect(input).toBeDefined();
    invokeProp(input!, 'onValueChange', 'about');
    expect(received).toBe('about');
  });
});
