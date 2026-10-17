/**
 * `scopeDigest` / `pageDigest` 的单测（build-output.md §4.3 / §4.4，ADR-0008）。
 *
 * 断言的是**字节拼接口径**，不是哈希算法本身：哈希由调用方注入，所以这里既用
 * `node:crypto` 的独立实现交叉验证 golden 值（testing.md §11 反例 7：期望值来自
 * 一次独立计算后固化的常量，不在测试里重算），也用「记录型 hasher」直接看它收到的字节。
 */

import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  pageDigest,
  scopeDigest,
  type ScopeDigestEntry,
} from '../../../packages/project-io/src/index.js';

/** 独立实现：直接照 build-output.md §4.3 的公式算，用来固化 golden 值。 */
function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** 记录型 hasher：返回固定串，把收到的字节留下来供断言。 */
function recordingHasher(): { seen: Uint8Array[]; hash: (bytes: Uint8Array) => string } {
  const seen: Uint8Array[] = [];
  return {
    seen,
    hash: (bytes: Uint8Array): string => {
      seen.push(bytes);
      return 'fixed-digest';
    },
  };
}

const A = 'a'.repeat(64);
const B = 'b'.repeat(64);
const C = 'c'.repeat(64);

describe('scopeDigest：拼接口径', () => {
  it('空集合也有固定前缀 `v1\\n` 与末尾换行', () => {
    // golden：sha256("v1\n\n")，由 node:crypto 独立算出后固化
    expect(scopeDigest([], sha256Hex)).toBe(
      '749e7071c753fe7c76f7504d295f7d6661aa16db311c45a1fa1a076681370f7a',
    );
  });

  it('单条输入 = sha256("v1\\n<path>\\u0000<sha256>\\n")', () => {
    expect(scopeDigest([{ path: 'works/a.md', sha256: A }], sha256Hex)).toBe(
      '7700c6ce391646eae6d70d18e0c036a312341008aac9bcb18c61084e5381c147',
    );
  });

  it('按 path 排序后拼接，输入顺序不影响结果', () => {
    const ordered: ScopeDigestEntry[] = [
      { path: 'content/x.json', sha256: C },
      { path: 'works/b.md', sha256: B },
    ];
    const reversed: ScopeDigestEntry[] = [...ordered].reverse();

    // golden：sha256("v1\ncontent/x.json\0c…\nworks/b.md\0b…\n")
    const expected = '059d6a8e842d16b030df8d9761fd76d1caa4f480ac4bac12bafd34a35e56d92b';
    expect(scopeDigest(ordered, sha256Hex)).toBe(expected);
    expect(scopeDigest(reversed, sha256Hex)).toBe(expected);
  });

  it('不就地排序：传进来的数组保持原顺序', () => {
    const entries: ScopeDigestEntry[] = [
      { path: 'works/b.md', sha256: B },
      { path: 'content/x.json', sha256: C },
    ];
    scopeDigest(entries, sha256Hex);
    expect(entries.map((entry) => entry.path)).toEqual(['works/b.md', 'content/x.json']);
  });

  it('排序与 locale 无关：按 UTF-16 码元比较（z 在 ä 之前）', () => {
    const recorder = recordingHasher();
    scopeDigest(
      [
        { path: 'ä.md', sha256: A },
        { path: 'z.md', sha256: B },
      ],
      recorder.hash,
    );
    // 'z' = 122，'ä' = 228：码元序是 z 先。用 localeCompare 的实现在 zh/de 下会反过来。
    expect(new TextDecoder().decode(recorder.seen[0])).toContain('z.md\u0000');
    expect(new TextDecoder().decode(recorder.seen[0]).indexOf('z.md')).toBeLessThan(
      new TextDecoder().decode(recorder.seen[0]).indexOf('ä.md'),
    );
  });

  it('交给注入 hasher 的字节就是 `v1\\n…\\n` 的 UTF-8 编码', () => {
    const recorder = recordingHasher();
    scopeDigest(
      [
        { path: 'works/b.md', sha256: B },
        { path: 'content/x.json', sha256: C },
      ],
      recorder.hash,
    );

    expect(recorder.seen).toHaveLength(1);
    expect(new TextDecoder().decode(recorder.seen[0])).toBe(
      `v1\ncontent/x.json\u0000${C}\nworks/b.md\u0000${B}\n`,
    );
  });

  it('只调用一次哈希，返回值原样透出（本包不做二次加工）', () => {
    const recorder = recordingHasher();
    expect(scopeDigest([{ path: 'works/a.md', sha256: A }], recorder.hash)).toBe('fixed-digest');
    expect(recorder.seen).toHaveLength(1);
  });

  it('同一输入重复调用结果稳定（纯函数）', () => {
    const entries: ScopeDigestEntry[] = [{ path: 'works/a.md', sha256: A }];
    expect(scopeDigest(entries, sha256Hex)).toBe(scopeDigest(entries, sha256Hex));
  });
});

describe('pageDigest：与 scopeDigest 同算法', () => {
  it('同一组输入，两个函数结果一致', () => {
    const inputs: ScopeDigestEntry[] = [
      { path: 'works/b.md', sha256: B },
      { path: 'project.json', sha256: A },
    ];
    expect(pageDigest(inputs, sha256Hex)).toBe(scopeDigest(inputs, sha256Hex));
  });

  it('注入的 hasher 对两者收到相同字节', () => {
    const inputs: ScopeDigestEntry[] = [{ path: 'works/a.md', sha256: A }];
    const viaScope = recordingHasher();
    const viaPage = recordingHasher();

    scopeDigest(inputs, viaScope.hash);
    pageDigest(inputs, viaPage.hash);

    expect(new TextDecoder().decode(viaPage.seen[0])).toBe(
      new TextDecoder().decode(viaScope.seen[0]),
    );
  });
});
