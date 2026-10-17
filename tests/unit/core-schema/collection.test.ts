import { describe, expect, it } from 'vitest';
import { CollectionSchema } from '../../../packages/core-schema/src/collection.js';
import { collectionFixture, workIdA } from './fixtures.js';

// U- 用例：覆盖 docs/specs/data-model.md §6.1 的合集字段。
describe('CollectionSchema', () => {
  it('接受最小合法样例，parentId 允许 null', () => {
    expect(CollectionSchema.safeParse(collectionFixture).success).toBe(true);
    expect(CollectionSchema.safeParse({ ...collectionFixture, parentId: workIdA }).success).toBe(
      true,
    );
  });

  it('order 必须是整数', () => {
    expect(CollectionSchema.safeParse({ ...collectionFixture, order: 1 }).success).toBe(true);
    expect(CollectionSchema.safeParse({ ...collectionFixture, order: 1.5 }).success).toBe(false);
    expect(CollectionSchema.safeParse({ ...collectionFixture, order: '0' }).success).toBe(false);
  });

  it('name 的 20 显示字符由校验器 I-03 负责，schema 不截断', () => {
    expect(CollectionSchema.safeParse({ ...collectionFixture, name: 'a'.repeat(21) }).success).toBe(
      true,
    );
  });

  it('workIds 是 id 引用数组，非法 id 拒绝', () => {
    expect(CollectionSchema.safeParse({ ...collectionFixture, workIds: [] }).success).toBe(true);
    expect(CollectionSchema.safeParse({ ...collectionFixture, workIds: ['bad'] }).success).toBe(
      false,
    );
  });
});
