import { describe, expect, it } from 'vitest';
import {
  graphemeCount,
  zDisplayText,
  zId,
  zLocale,
  zLocalized,
  zSha256,
} from '../../../packages/core-schema/src/primitives.js';

// U- 用例：覆盖 docs/specs/data-model.md §3 的基础类型，只断言结构与边界，不断言文案。
describe('primitives', () => {
  it('zId 只接受 26 位 Crockford Base32', () => {
    expect(zId.safeParse('01ARZ3NDEKTSV4RRFFQ69G5FAV').success).toBe(true);
    expect(zId.safeParse('01arZ3ndektsv4rrffq69g5fav').success).toBe(false);
    expect(zId.safeParse('01ARZ3NDEKTSV4RRFFQ69G5FA').success).toBe(false);
    expect(zId.safeParse('01ARZ3NDEKTSV4RRFFQ69G5FAVX').success).toBe(false);
    // I/L/O/U 不在 Crockford Base32 里
    expect(zId.safeParse('01ARZ3NDEKTSV4RRFFQ69G5FAI').success).toBe(false);
  });

  it('zLocale 只接受 data-model.md §3 的 BCP-47 子集', () => {
    expect(zLocale.safeParse('zh').success).toBe(true);
    expect(zLocale.safeParse('zh-CN').success).toBe(true);
    expect(zLocale.safeParse('zh-cn').success).toBe(false);
    expect(zLocale.safeParse('zh-Hans').success).toBe(false);
    expect(zLocale.safeParse('zho').success).toBe(false);
  });

  it('zSha256 只接受 64 位小写十六进制', () => {
    expect(zSha256.safeParse('a'.repeat(64)).success).toBe(true);
    expect(zSha256.safeParse('A'.repeat(64)).success).toBe(false);
    expect(zSha256.safeParse('a'.repeat(63)).success).toBe(false);
    expect(zSha256.safeParse('a'.repeat(65)).success).toBe(false);
  });

  it('graphemeCount 按字素簇计数，不按 UTF-16 长度', () => {
    expect(graphemeCount('')).toBe(0);
    expect(graphemeCount('a')).toBe(1);
    expect(graphemeCount('攝影')).toBe(2);
    expect(graphemeCount('👨‍👩‍👧‍👦')).toBe(1);
    expect(graphemeCount('e\u0301')).toBe(1);
  });

  it('zDisplayText 用字素簇算上限（I-03 口径）', () => {
    expect(zDisplayText(20).safeParse('a'.repeat(20)).success).toBe(true);
    expect(zDisplayText(20).safeParse('a'.repeat(21)).success).toBe(false);
    expect(zDisplayText(2).safeParse('攝影').success).toBe(true);
    expect(zDisplayText(2).safeParse('攝影師').success).toBe(false);
    // 4 个 emoji 组成的家庭只是 1 个显示字符
    expect(zDisplayText(1).safeParse('👨‍👩‍👧‍👦').success).toBe(true);
  });

  it('zLocalized 按语言存值，键受 zLocale 约束', () => {
    const schema = zLocalized(zId);
    const id = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
    expect(schema.safeParse({ zh: id, en: id }).success).toBe(true);
    expect(schema.safeParse({}).success).toBe(true);
    expect(schema.safeParse({ 'zh-cn': id }).success).toBe(false);
    expect(schema.safeParse({ zh: 'not-a-ulid' }).success).toBe(false);

    // 输出类型是 Localized<string>：缺键即 undefined，调用方必须回退。
    const parsed = schema.parse({ zh: id });
    expect(parsed.zh).toBe(id);
    expect(parsed.en).toBeUndefined();
  });
});
