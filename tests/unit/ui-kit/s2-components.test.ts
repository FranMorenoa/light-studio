/**
 * S2 新增展示件：MetricCard / Steps / AssetCard / Lightbox / ImportQueueRow 扩展。
 *
 * 约定同 ui-kit 其它单测：SSR 只断言结构与文案；灯箱的键盘与焦点回收
 * 由 e2e 证明，这里锁住纯导航函数与关闭态不渲染。Base UI 的 Popup 在
 * Portal 里，`renderToStaticMarkup` 会丢弃传送门内容（见 confirm-dialog）。
 * 测试目录解析不到 react（pnpm 严格 node_modules），统一用 ui-kit 的
 * `test-ssr` 转发；带 hooks 的组件必须经 `createElement` 交给渲染器。
 */
import { describe, expect, it } from 'vitest';

import {
  AssetCard,
  Badge,
  ImportQueueRow,
  lightboxIndex,
  Lightbox,
  MetricCard,
  Steps,
} from '../../../packages/ui-kit/src/index.js';
import { createElement, renderToStaticMarkup } from '../../../packages/ui-kit/src/test-ssr.js';

describe('MetricCard', () => {
  it('标签、数值与提示齐全；没有提示时不渲染空节点', () => {
    const html = renderToStaticMarkup(
      createElement(MetricCard, { hint: '本机项目内', label: '作品', value: 12 }),
    );
    expect(html).toContain('data-psb="metric-card"');
    expect(html).toContain('作品');
    expect(html).toContain('12');
    expect(html).toContain('本机项目内');

    const bare = renderToStaticMarkup(createElement(MetricCard, { label: '页面', value: 3 }));
    expect(bare).not.toContain('psb-metric-card-hint');
  });
});

describe('Steps', () => {
  it('三项步骤按 current 标记 done / current / todo，并给当前项 aria-current', () => {
    const html = renderToStaticMarkup(
      createElement(Steps, {
        current: 1,
        items: [
          { label: '选择目录' },
          { label: '扫描照片', description: '只读扫描，不改盘上文件' },
          { label: '导入项目' },
        ],
      }),
    );
    expect(html).toContain('data-psb="steps"');
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('data-state="done"');
    expect(html).toContain('data-state="current"');
    expect(html).toContain('data-state="todo"');
    expect(html).toContain('只读扫描，不改盘上文件');
  });
});

describe('AssetCard', () => {
  it('有图时渲染 img 与 4:3 媒体位；标题与元信息可见', () => {
    const html = renderToStaticMarkup(
      createElement(AssetCard, {
        fallbackLabel: 'ridge-01.png',
        imageUrl: 'blob:ridge',
        meta: '1200×800',
        title: '山径 01',
      }),
    );
    expect(html).toContain('data-psb="asset-card"');
    expect(html).toContain('data-image="ready"');
    expect(html).toContain('src="blob:ridge"');
    expect(html).toContain('alt="山径 01"');
    expect(html).toContain('1200×800');
  });

  it('无图时显示文件名占位，不伪造图片', () => {
    const html = renderToStaticMarkup(
      createElement(AssetCard, {
        fallbackLabel: 'ridge-01.png',
        imageUrl: null,
        title: '山径 01',
      }),
    );
    expect(html).toContain('data-image="placeholder"');
    expect(html).not.toContain('<img');
    expect(html).toContain('ridge-01.png');
  });

  it('视频只显示类型图标，不请求首帧', () => {
    const html = renderToStaticMarkup(
      createElement(AssetCard, {
        fallbackLabel: 'clip.mp4',
        kind: 'video',
        title: '街景短片',
      }),
    );
    expect(html).toContain('data-kind="video"');
    expect(html).toContain('data-psb="asset-card-video"');
    expect(html).not.toContain('<img');
  });

  it('选中显示金框角标与勾选态；勾选框有可访问名', () => {
    const html = renderToStaticMarkup(
      createElement(AssetCard, {
        fallbackLabel: 'ridge-01.png',
        onSelect: () => {},
        selected: true,
        selectionLabel: '选择「山径 01」',
        title: '山径 01',
      }),
    );
    expect(html).toContain('data-psb="asset-card-corner"');
    expect(html).toContain('data-selected="true"');
    expect(html).toContain('checked=""');
    expect(html).toContain('aria-label="选择「山径 01」"');
  });
});

describe('Badge 在 S2 的复用面', () => {
  it('warning / success 变体写进 data-tone，不拼内联颜色', () => {
    expect(
      renderToStaticMarkup(createElement(Badge, { tone: 'warning', children: '待检查' })),
    ).toContain('data-tone="warning"');
    expect(
      renderToStaticMarkup(createElement(Badge, { tone: 'success', children: '就绪' })),
    ).toContain('data-tone="success"');
  });
});

describe('Lightbox', () => {
  it('lightboxIndex 在首尾循环，空列表回 0', () => {
    expect(lightboxIndex(0, -1, 3)).toBe(2);
    expect(lightboxIndex(2, 1, 3)).toBe(0);
    expect(lightboxIndex(1, 1, 3)).toBe(2);
    expect(lightboxIndex(0, 1, 0)).toBe(0);
  });

  it('关闭时不渲染；开态标记被 Portal 丢弃（已知行为，钉住）', () => {
    const closed = renderToStaticMarkup(
      createElement(Lightbox, {
        closeLabel: '关闭',
        index: 0,
        items: [],
        label: '素材大图',
        nextLabel: '下一张',
        onClose: () => {},
        onIndexChange: () => {},
        open: false,
        prevLabel: '上一张',
      }),
    );
    expect(closed).toBe('');
  });
});

describe('ImportQueueRow 扩展', () => {
  it('65×65 缩略图、状态文案与详情一起出现', () => {
    const html = renderToStaticMarkup(
      createElement(ImportQueueRow, {
        detail: '1920×1080 · 2.4 MB',
        name: 'ridge-01.png',
        status: 'pending',
        statusLabel: '待导入',
        thumbnailUrl: 'blob:thumb',
      }),
    );
    expect(html).toContain('data-psb="import-queue-row"');
    expect(html).toContain('src="blob:thumb"');
    expect(html).toContain('待导入');
    expect(html).toContain('1920×1080 · 2.4 MB');
    expect(html).toContain('data-psb="import-queue-thumb"');
  });

  it('重复项用 skipped 状态与失败原因，不显示成进行中', () => {
    const html = renderToStaticMarkup(
      createElement(ImportQueueRow, {
        error: '与已有素材相同',
        name: 'ridge-02.png',
        status: 'skipped',
        statusLabel: '跳过',
      }),
    );
    expect(html).toContain('data-status="skipped"');
    expect(html).toContain('与已有素材相同');
    expect(html).not.toContain('<progress');
    expect(html).not.toContain('<img');
  });
});
