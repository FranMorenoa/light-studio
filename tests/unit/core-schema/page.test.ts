import { describe, expect, it } from 'vitest';
import {
  CatalogEntrySchema,
  GallerySourceSchema,
  ModuleSchema,
  PageKindSchema,
  PageSchema,
} from '../../../packages/core-schema/src/page.js';
import { collectionIdA, pageFixture, workIdA } from './fixtures.js';

// U- 用例：覆盖 docs/specs/data-model.md §6.2–§6.3 的页面与模块形状。
describe('PageSchema', () => {
  it('接受含目录 / 章节 / 展列三类模块的合法页面', () => {
    expect(PageSchema.safeParse(pageFixture).success).toBe(true);
  });

  it('PageKind 只接受契约里的五种', () => {
    for (const kind of ['home', 'about', 'gallery', 'detail-preset', 'custom']) {
      expect(PageKindSchema.safeParse(kind).success).toBe(true);
    }
    expect(PageKindSchema.safeParse('detail').success).toBe(false);
  });

  it('目录项目标三态：page / section / missing', () => {
    const base = pageFixture.modules[0];
    if (base?.type !== 'catalog') throw new Error('fixture shape changed');
    const entry = base.entries[0];
    if (entry === undefined) throw new Error('fixture shape changed');

    for (const target of [
      { kind: 'page', pageId: workIdA },
      { kind: 'section', index: 0 },
      { kind: 'missing' },
    ]) {
      expect(CatalogEntrySchema.safeParse({ ...entry, target }).success).toBe(true);
    }
    expect(
      CatalogEntrySchema.safeParse({ ...entry, target: { kind: 'work', workId: workIdA } }).success,
    ).toBe(false);
  });

  it('展列取材判别联合：follow 要 collectionId，fixed 要 workIds', () => {
    expect(
      GallerySourceSchema.safeParse({
        mode: 'follow',
        collectionId: collectionIdA,
        includeDescendants: true,
      }).success,
    ).toBe(true);
    expect(GallerySourceSchema.safeParse({ mode: 'fixed', workIds: [workIdA] }).success).toBe(true);
    expect(
      GallerySourceSchema.safeParse({ mode: 'follow', collectionId: collectionIdA }).success,
    ).toBe(false);
    expect(GallerySourceSchema.safeParse({ mode: 'fixed' }).success).toBe(false);
  });

  it('三种模块缺必填字段时拒绝', () => {
    expect(ModuleSchema.safeParse({ type: 'catalog' }).success).toBe(false);
    expect(ModuleSchema.safeParse({ type: 'section', title: 'x' }).success).toBe(false);
    expect(ModuleSchema.safeParse({ type: 'gallery', title: 'x' }).success).toBe(false);
    expect(ModuleSchema.safeParse({ type: 'html', html: '<p>x</p>' }).success).toBe(false);
  });

  it('withdrawn 缺省 false，显式 true 保留', () => {
    const withoutWithdrawn: Record<string, unknown> = { ...pageFixture };
    delete withoutWithdrawn['withdrawn'];
    expect(PageSchema.parse(withoutWithdrawn).withdrawn).toBe(false);
    expect(PageSchema.parse({ ...pageFixture, withdrawn: true }).withdrawn).toBe(true);
    expect(PageSchema.safeParse({ ...pageFixture, withdrawn: 'true' }).success).toBe(false);
  });

  it('intro 可为空对象；modules / inNavigation / order 必填', () => {
    expect(PageSchema.safeParse({ ...pageFixture, intro: {} }).success).toBe(true);
    expect(PageSchema.safeParse({ ...pageFixture, modules: [] }).success).toBe(true);

    const withoutInNavigation: Record<string, unknown> = { ...pageFixture };
    delete withoutInNavigation['inNavigation'];
    expect(PageSchema.safeParse(withoutInNavigation).success).toBe(false);

    expect(PageSchema.safeParse({ ...pageFixture, order: 0.5 }).success).toBe(false);
  });
});
