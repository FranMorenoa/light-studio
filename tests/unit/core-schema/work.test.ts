import { describe, expect, it } from 'vitest';
import {
  SeriesWorkSchema,
  SingleWorkSchema,
  WorkSchema,
} from '../../../packages/core-schema/src/work.js';
import { seriesWorkFixture, singleWorkFixture } from './fixtures.js';

// U- 用例：覆盖 docs/specs/data-model.md §5 的判别联合与组照规则边界。
describe('WorkSchema', () => {
  it('单图与组照各自接受合法样例', () => {
    expect(WorkSchema.safeParse(singleWorkFixture).success).toBe(true);
    expect(WorkSchema.safeParse(seriesWorkFixture).success).toBe(true);
  });

  it('判别联合按 kind 分流：组照缺 members、单图缺 assetId 都拒绝', () => {
    const seriesRest: Record<string, unknown> = { ...seriesWorkFixture };
    delete seriesRest['members'];
    expect(WorkSchema.safeParse(seriesRest).success).toBe(false);

    const singleRest: Record<string, unknown> = { ...singleWorkFixture };
    delete singleRest['assetId'];
    expect(WorkSchema.safeParse(singleRest).success).toBe(false);
    expect(WorkSchema.safeParse({ ...singleWorkFixture, kind: 'unknown' }).success).toBe(false);
  });

  it('组照 members 至少一张（I-08 的一图组照可保存）', () => {
    expect(WorkSchema.safeParse({ ...seriesWorkFixture, members: [] }).success).toBe(false);
    expect(
      WorkSchema.safeParse({ ...seriesWorkFixture, members: [singleWorkFixture.assetId] }).success,
    ).toBe(true);
  });

  it('sceneNotes 的键是 assetId，不是任意字符串', () => {
    expect(
      WorkSchema.safeParse({ ...seriesWorkFixture, sceneNotes: { 'not-an-id': 'x' } }).success,
    ).toBe(false);
    expect(WorkSchema.safeParse({ ...seriesWorkFixture, sceneNotes: {} }).success).toBe(true);
  });

  it('coverAssetId 允许 null；不在 members 里仍通过（I-06 由校验器负责）', () => {
    expect(SeriesWorkSchema.safeParse({ ...seriesWorkFixture, coverAssetId: null }).success).toBe(
      true,
    );
    // 指向组外照片在 schema 层不拦：data-model.md §7 明说不变量不是 schema 保证
    expect(
      SeriesWorkSchema.safeParse({
        ...seriesWorkFixture,
        coverAssetId: '01ARZ3NDEKTSV4RRFFQ69G5FAZ',
      }).success,
    ).toBe(true);
  });

  it('自定义文字栏按 key/label/value 存，缺字段拒绝', () => {
    expect(SingleWorkSchema.safeParse({ ...singleWorkFixture, customFields: [] }).success).toBe(
      true,
    );
    expect(SingleWorkSchema.safeParse({ ...singleWorkFixture, customFields: [{}] }).success).toBe(
      false,
    );
  });

  it('createdAt 必须是 ISO 时间', () => {
    expect(WorkSchema.safeParse({ ...singleWorkFixture, createdAt: '2026-10-18' }).success).toBe(
      false,
    );
  });
});
