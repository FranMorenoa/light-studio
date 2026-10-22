/**
 * S4 搭建器组件（B1）：SegmentedControl 的分段语义、DeviceFrame 的手机形态、
 * PreviewFrame 的设备透传、SaveDock 的可注入测试 id 与富文本错误。
 *
 * 交互（点击换分段、快捷键触发）仍归 e2e；这里只锁 SSR 输出与可访问性属性。
 */
import { describe, expect, it } from 'vitest';

import {
  DeviceFrame,
  PreviewFrame,
  SaveDock,
  SegmentedControl,
} from '../../../packages/ui-kit/src/index.js';
import { createElement, renderToStaticMarkup } from '../../../packages/ui-kit/src/test-ssr.js';

describe('SegmentedControl', () => {
  it('渲染带标签的按钮组，当前段 aria-pressed=true', () => {
    const html = renderToStaticMarkup(
      createElement(SegmentedControl, {
        label: '预览设备',
        value: 'desktop',
        options: [
          { value: 'desktop', label: '桌面' },
          { value: 'mobile', label: '手机' },
        ],
        onChange: () => undefined,
      }),
    );
    expect(html).toContain('data-psb="segmented-control"');
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-label="预览设备"');
    expect(html).toContain('<button');
    expect(html).toMatch(/aria-pressed="true"[^>]*>桌面</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>手机</);
  });
});

describe('DeviceFrame / PreviewFrame', () => {
  it('DeviceFrame 缺省桌面，device=mobile 落在 data-device', () => {
    const desktop = renderToStaticMarkup(DeviceFrame({ children: 'x' }));
    expect(desktop).toContain('data-device="desktop"');

    const mobile = renderToStaticMarkup(DeviceFrame({ device: 'mobile', children: 'x' }));
    expect(mobile).toContain('data-device="mobile"');
  });

  it('PreviewFrame 把设备形态透传给设备框', () => {
    const html = renderToStaticMarkup(
      createElement(PreviewFrame, {
        src: '/api/preview/zh-CN/',
        kind: 'preview',
        device: 'mobile',
      }),
    );
    expect(html).toContain('data-psb="preview-frame"');
    expect(html).toContain('data-psb="device-frame"');
    expect(html).toContain('data-device="mobile"');
  });
});

describe('SaveDock 扩展位', () => {
  it('saveTestId 与富文本错误：测试 id 落在主按钮，错误区可放列表', () => {
    const html = renderToStaticMarkup(
      createElement(SaveDock, {
        state: 'failed',
        message: '保存失败',
        error: createElement(
          'ul',
          { 'data-testid': 'issues' },
          createElement('li', null, 'modules.0.entries.0.target'),
        ),
        saveLabel: '保存',
        saveTestId: 'page-save',
        onSave: () => undefined,
      }),
    );
    expect(html).toContain('data-testid="page-save"');
    expect(html).toContain('data-testid="issues"');
    expect(html).toContain('modules.0.entries.0.target');
    expect(html).toContain('role="alert"');
  });
});
