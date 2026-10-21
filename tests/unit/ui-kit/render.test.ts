/**
 * @psb/ui-kit 布局与反馈组件的 SSR 渲染断言（packages.md §5.11）。
 *
 * 渲染统一走 `renderToStaticMarkup`（React 服务端渲染），不启 DOM、
 * 不用白名单之外的测试库；交互与回调接线见各自组件的专项测试文件。
 */
import { describe, expect, it } from 'vitest';

import {
  AppShell,
  DeviceFrame,
  EmptyState,
  FieldGroup,
  ImportQueueRow,
  PreviewFrame,
  ReadOnlyBanner,
  SplitPane,
  StatusBadge,
  ThemeProvider,
  Toolbar,
  WorkbenchTable,
  type StatusState,
} from '../../../packages/ui-kit/src/index.js';
import { renderToStaticMarkup } from '../../../packages/ui-kit/src/test-ssr.js';

describe('ThemeProvider', () => {
  it('渲染主题根并带出子内容', () => {
    const html = renderToStaticMarkup(ThemeProvider({ children: '内容' }));
    expect(html).toContain('data-psb="theme-provider"');
    expect(html).toContain('内容');
  });
});

describe('AppShell', () => {
  it('渲染侧栏导航与主区，未给 aside 时不渲染抽屉', () => {
    const html = renderToStaticMarkup(AppShell({ nav: '导航', main: '主区' }));
    expect(html).toContain('data-psb="app-shell"');
    expect(html).toContain('data-psb="sidebar"');
    expect(html).toContain('导航');
    expect(html).toContain('主区');
    expect(html).not.toContain('data-psb="drawer"');
  });

  it('提供 aside 时渲染抽屉与内容', () => {
    const html = renderToStaticMarkup(AppShell({ nav: '导航', main: '主区', aside: '右栏' }));
    expect(html).toContain('data-psb="drawer"');
    expect(html).toContain('右栏');
  });
});

describe('SplitPane', () => {
  it('ratio 落在栅格列宽上，缺省 0.5', () => {
    const html = renderToStaticMarkup(SplitPane({ left: '左', right: '右', ratio: 0.3 }));
    expect(html).toContain('data-psb="split-pane"');
    expect(html).toContain('grid-template-columns:0.3fr');
    const fallback = renderToStaticMarkup(SplitPane({ left: '左', right: '右' }));
    expect(fallback).toContain('grid-template-columns:0.5fr');
  });
});

describe('Toolbar', () => {
  it('渲染 role=toolbar 的工具条容器（Base UI 行为基元）', () => {
    const html = renderToStaticMarkup(Toolbar({ children: '按钮' }));
    expect(html).toContain('role="toolbar"');
    expect(html).toContain('data-psb="toolbar"');
    expect(html).toContain('按钮');
  });
});

describe('StatusBadge', () => {
  const states: readonly StatusState[] = [
    'idle',
    'dirty',
    'saved',
    'checked',
    'fresh',
    'stale',
    'failed',
  ];

  it('七种状态都落到 data-state', () => {
    for (const state of states) {
      const html = renderToStaticMarkup(StatusBadge({ state, label: '状态' }));
      expect(html).toContain(`data-state="${state}"`);
      expect(html).toContain('状态');
    }
  });
});

describe('DeviceFrame', () => {
  it('缺省 desktop，传入 tablet 落在 data-device', () => {
    const html = renderToStaticMarkup(DeviceFrame({ children: '画面' }));
    expect(html).toContain('data-device="desktop"');
    const tablet = renderToStaticMarkup(DeviceFrame({ children: '画面', device: 'tablet' }));
    expect(tablet).toContain('data-device="tablet"');
  });
});

describe('PreviewFrame', () => {
  it('iframe 的 src 与 kind 是调用方给的值', () => {
    const html = renderToStaticMarkup(
      PreviewFrame({ src: 'http://127.0.0.1:8642/preview/zh-CN/', kind: 'preview' }),
    );
    expect(html).toContain('src="http://127.0.0.1:8642/preview/zh-CN/"');
    expect(html).toContain('data-kind="preview"');
    expect(html).toContain('data-device="desktop"');
  });

  it('published 产物与平板设备都透传', () => {
    const html = renderToStaticMarkup(
      PreviewFrame({ src: 'http://127.0.0.1:8642/zh-CN/', kind: 'published', device: 'tablet' }),
    );
    expect(html).toContain('data-kind="published"');
    expect(html).toContain('data-device="tablet"');
  });
});

describe('EmptyState', () => {
  it('渲染标题、描述与可选操作', () => {
    const html = renderToStaticMarkup(
      EmptyState({ title: '还没有照片', description: '先导入一组作品', action: '导入照片' }),
    );
    expect(html).toContain('还没有照片');
    expect(html).toContain('先导入一组作品');
    expect(html).toContain('导入照片');
  });
});

describe('ReadOnlyBanner', () => {
  it('以 role=status 播报只读原因', () => {
    const html = renderToStaticMarkup(ReadOnlyBanner({ reason: '项目被另一个会话锁定' }));
    expect(html).toContain('role="status"');
    expect(html).toContain('项目被另一个会话锁定');
  });
});

describe('ImportQueueRow', () => {
  it('状态落在 data-status，进度落在原生 progress', () => {
    const html = renderToStaticMarkup(
      ImportQueueRow({ name: 'IMG_0001.jpg', status: 'running', progress: 0.4 }),
    );
    expect(html).toContain('data-status="running"');
    expect(html).toContain('IMG_0001.jpg');
    expect(html).toContain('value="0.4"');
    const pending = renderToStaticMarkup(
      ImportQueueRow({ name: 'IMG_0002.jpg', status: 'pending' }),
    );
    expect(pending).toContain('data-status="pending"');
    expect(pending).toContain('value="0"');
  });
});

describe('FieldGroup', () => {
  it('渲染 label 与子控件', () => {
    const html = renderToStaticMarkup(FieldGroup({ label: '站点地址', children: '输入框占位' }));
    expect(html).toContain('站点地址');
    expect(html).toContain('<label');
    expect(html).toContain('输入框占位');
  });

  it('给出 error 时渲染 role=alert 的错误位', () => {
    const html = renderToStaticMarkup(
      FieldGroup({ label: '站点地址', error: '地址已被占用', children: '输入框占位' }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain('地址已被占用');
  });

  it('没有 error 时不渲染错误位', () => {
    const html = renderToStaticMarkup(FieldGroup({ label: '站点地址', children: '输入框占位' }));
    expect(html).not.toContain('role="alert"');
  });
});

describe('WorkbenchTable', () => {
  it('渲染列头与行数据，缺格补空', () => {
    const html = renderToStaticMarkup(
      WorkbenchTable({
        columns: [
          { key: 'name', label: '作品' },
          { key: 'missing', label: '缺失列' },
        ],
        rows: [{ id: 'w-1', name: '海边' }],
      }),
    );
    expect(html).toContain('作品');
    expect(html).toContain('缺失列');
    expect(html).toContain('海边');
    expect(html).toContain('<td></td>');
  });
});
