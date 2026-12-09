/**
 * U3 概览页单测：大照片墙直达照片定位、变更记录去技术词清洗、折叠图标与去内码抬头。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import {
  formatCommitSummary,
  ProjectOverviewPage,
} from '../../../../apps/studio/src/ui/routes/ProjectOverviewPage.js';
import { ImageStoreContext } from '../../../../apps/studio/src/ui/data/image-context.js';
import { createImageStore } from '../../../../apps/studio/src/ui/data/images.js';
import type {
  AssetSummaryView,
  CountsPayload,
  ProjectView,
} from '../../../../apps/studio/src/ui/data/types.js';

const PROJECT: ProjectView = {
  schemaVersion: 2,
  site: {
    name: '山海摄影集',
    author: '林晚',
    sourceLocale: 'zh-CN',
    locales: ['zh-CN', 'en'],
    preset: 'quiet-editorial',
    favicon: null,
    footer: {},
    basePath: '',
  },
  settings: { params: { enabled: true } },
  navigation: [],
  addresses: {},
};

const COUNTS: CountsPayload = { pages: 4, works: 6, collections: 2, assets: 9 };

const ASSETS: readonly AssetSummaryView[] = [
  {
    id: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
    path: 'assets/originals/aa.jpg',
    mime: 'image/jpeg',
    width: 1600,
    height: 1200,
    sha256: 'a'.repeat(64),
    title: '夜雨站台',
  },
];

function renderWithImages(node: React.ReactElement): string {
  const store = createImageStore({
    assetImage: () => Promise.resolve(null),
    importThumb: () => Promise.resolve(null),
  });
  return renderToStaticMarkup(createElement(ImageStoreContext.Provider, { value: store }, node));
}

describe('ProjectOverviewPage（U3 重构版）', () => {
  it('照片墙每张缩略图可点击跳至照片与作品工作台定位该照片，并显示查看全部入口', () => {
    const html = renderWithImages(
      createElement(ProjectOverviewPage, {
        project: PROJECT,
        counts: COUNTS,
        assets: ASSETS,
      }),
    );
    expect(html).toContain('href="#/media?selected=01JD8Q2W3X4Y5Z6A7B8C9DA001"');
    expect(html).toContain('href="#/media"');
    expect(html).toContain('JPEG');
    expect(html).toContain('夜雨站台');
  });

  it('可见副标题去除工程版本号与模板内码，且可清洗变更记录里的 ULID 与文件路径', () => {
    const html = renderWithImages(
      createElement(ProjectOverviewPage, {
        project: PROJECT,
        counts: COUNTS,
        timeline: {
          status: 'ready',
          commits: [
            {
              id: 'deadbeef'.repeat(5),
              summary:
                'deadbeef - feat(studio): 保存作品 content/works/01JD8Q2W3X4Y5Z6A7B8C9DW001.md 标题',
              author: '林晚',
              date: '2026-12-08T19:40:00+08:00',
            },
          ],
        },
      }),
    );
    expect(html).toContain('data-psb="overview-toggle-changelog"');
    expect(html).toContain('data-psb="overview-changelog-pane"');
    expect(html).toContain('林晚 · zh-CN + en');
    // 可见副标题元素内不露出 v2 与模板内码
    expect(html).toContain('<p class="psb-overview-site-meta">林晚 · zh-CN + en</p>');
    expect(html).toContain('保存作品 标题');
    expect(html).not.toContain('content/works/');
    expect(
      formatCommitSummary('a1b2c3d · psb publish --force 01JD8Q2W3X4Y5Z6A7B8C9DW001 完成导出'),
    ).toBe('完成导出');
  });
});
