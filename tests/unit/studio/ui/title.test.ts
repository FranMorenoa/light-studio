/**
 * 标题字素计数（I-03：作品 / 组照标题上限按用户看到的字符算，不按 UTF-16 码元）。
 */
import { describe, expect, it } from 'vitest';

import { countGraphemes, TITLE_LIMIT } from '../../../../apps/studio/src/ui/app/title.js';

describe('countGraphemes', () => {
  it('汉字与拉丁字母各算一个', () => {
    expect(countGraphemes('山径八帧')).toBe(4);
    expect(countGraphemes('Ridge 08')).toBe(8);
  });

  it('emoji 组合序列按一个字素算（不是按码点）', () => {
    expect(countGraphemes('👨‍👩‍👧‍👦')).toBe(1);
    expect(countGraphemes('🇨🇳')).toBe(1);
  });

  it('组合附加符号与基字算一个', () => {
    expect(countGraphemes('e\u0301')).toBe(1);
  });

  it('标题上限是 20 个字素', () => {
    expect(TITLE_LIMIT).toBe(20);
    expect(countGraphemes('一二三四五六七八九十一二三四五六七八九十')).toBe(20);
  });
});
