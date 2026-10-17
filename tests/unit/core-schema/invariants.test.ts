import { describe, expect, it } from 'vitest';
import { CollectionSchema } from '../../../packages/core-schema/src/collection.js';
import { GallerySourceSchema, PageSchema } from '../../../packages/core-schema/src/page.js';
import { graphemeCount, zDisplayText } from '../../../packages/core-schema/src/primitives.js';
import { ProjectSchema } from '../../../packages/core-schema/src/project.js';
import { SeriesWorkSchema, WorkSchema } from '../../../packages/core-schema/src/work.js';
import {
  assetIdA,
  assetIdB,
  collectionFixture,
  pageFixture,
  pageIdA,
  pageIdB,
  projectFixture,
  seriesWorkFixture,
  singleWorkFixture,
  workIdB,
} from './fixtures.js';

// I-01～I-12 在 docs/specs/data-model.md §7 里明确「必须由校验器保证，不是 schema 保证」。
// 本文件逐条固定边界：schema 管到形状就停，跨字段 / 跨文件判定归 checks 与 validation；
// 这样加载项目不会因业务不变量拒绝打开，也防止后续误把 refine 塞进 schema。

/** 语法合法但项目里不存在的 id，用来证明 schema 不解析引用。 */
const unknownId = '01ARZ3NDEKTSV4RRFFQ69G5FZZ';

describe('data-model 不变量边界', () => {
  it('I-01 同语言地址唯一、跨语言可同名：schema 只存两层地址，不判重', () => {
    const result = ProjectSchema.safeParse({
      ...projectFixture,
      addresses: { zh: { [pageIdA]: 'works' }, en: { [pageIdA]: 'works' } },
    });
    expect(result.success).toBe(true);
    // 同一语言内的重复地址在 Record 形状里无法表达；判重由 validation 执行。
  });

  it('I-02 地址格式与长度：schema 层地址是 string，格式在 validation', () => {
    const result = ProjectSchema.safeParse({
      ...projectFixture,
      addresses: { zh: { [pageIdA]: 'Upper/Space.DOMAIN' } },
    });
    expect(result.success).toBe(true);
    // 小写字母数字连字符、≤60、不含域名与斜杠由 checkAddressFormat 一侧校验。
  });

  it('I-03 标题显示字符 ≤20：schema 不截断，字素计数供校验器使用', () => {
    expect(zDisplayText(20).safeParse('a'.repeat(21)).success).toBe(false);
    expect(graphemeCount('👨‍👩‍👧‍👦')).toBe(1);
    // 21 个显示字符在 schema 层仍然通过：I-03 由校验器拦保存。
    expect(WorkSchema.safeParse({ ...singleWorkFixture, title: 'a'.repeat(21) }).success).toBe(
      true,
    );
  });

  it('I-04 被引用 Asset 不可删：schema 不解析引用，删除拦截在 validation', () => {
    expect(WorkSchema.safeParse({ ...singleWorkFixture, assetId: unknownId }).success).toBe(true);
    expect(CollectionSchema.safeParse({ ...collectionFixture, workIds: [unknownId] }).success).toBe(
      true,
    );
  });

  it('I-05 一图多组且各组顺序独立：两个组照的 members 顺序各自保留', () => {
    const first = SeriesWorkSchema.safeParse({
      ...seriesWorkFixture,
      id: workIdB,
      members: [assetIdA, assetIdB],
    });
    const second = SeriesWorkSchema.safeParse({
      ...seriesWorkFixture,
      id: unknownId,
      members: [assetIdB, assetIdA],
    });
    expect(first.success && second.success).toBe(true);
    if (!first.success || !second.success) throw new Error('fixture shape changed');
    expect(first.data.members).toEqual([assetIdA, assetIdB]);
    expect(second.data.members).toEqual([assetIdB, assetIdA]);
  });

  it('I-06 coverAssetId 必须在 members：schema 不校验，保持保存宽容', () => {
    const result = SeriesWorkSchema.safeParse({
      ...seriesWorkFixture,
      members: [assetIdA],
      coverAssetId: assetIdB,
    });
    expect(result.success).toBe(true);
  });

  it('I-07 子页地址以父页地址开头：schema 存扁平地址，前缀联动在 validation', () => {
    const child = PageSchema.safeParse({ ...pageFixture, id: pageIdB, parentId: pageIdA });
    const addresses = ProjectSchema.safeParse({
      ...projectFixture,
      addresses: { zh: { [pageIdB]: 'team' } },
    });
    expect(child.success).toBe(true);
    expect(addresses.success).toBe(true);
    // 「team」没有父页前缀也能落盘；改父地址时的联动确认由 validation 负责。
  });

  it('I-08 一图组照可保存、发布检查才阻塞：members 长度为 1 合法', () => {
    const result = SeriesWorkSchema.safeParse({ ...seriesWorkFixture, members: [assetIdA] });
    expect(result.success).toBe(true);
    // members 为空数组由形状层拒绝（min(1)），见 work.test.ts。
  });

  it('I-09 detail-preset 至多一个：页面各自成文件，schema 不做跨页计数', () => {
    const pages = [pageIdA, pageIdB].map((id) =>
      PageSchema.safeParse({ ...pageFixture, id, kind: 'detail-preset' }),
    );
    expect(pages.every((page) => page.success)).toBe(true);
  });

  it('I-10 navigation[].pageId 必须存在：schema 不解析引用', () => {
    const result = ProjectSchema.safeParse({
      ...projectFixture,
      navigation: [{ pageId: unknownId, label: { zh: 'x' }, order: 0 }],
    });
    expect(result.success).toBe(true);
  });

  it('I-11 follow.collectionId 必须存在：schema 不解析引用', () => {
    const result = GallerySourceSchema.safeParse({
      mode: 'follow',
      collectionId: unknownId,
      includeDescendants: true,
    });
    expect(result.success).toBe(true);
  });

  it('I-12 params.enabled=false 渲染层不出空容器：schema 只存开关', () => {
    const result = ProjectSchema.safeParse({
      ...projectFixture,
      settings: { params: { enabled: false } },
    });
    expect(result.success).toBe(true);
  });
});
