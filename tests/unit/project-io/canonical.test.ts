/**
 * JSON 规范化（docs/specs/build-output.md §4.1）。
 *
 * 这一层只定字节，不哈希。键序与空白一旦漂移，全部指纹都会变——所以用例直接钉住
 * 输出字符串，而不是「解析再比较」。
 */

import { describe, expect, it } from 'vitest';

import { canonicalJson, stableJson } from '../../../packages/project-io/src/index.js';

describe('canonicalJson', () => {
  it('对象键升序、无空格无换行', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe('{"a":2,"b":1}');
  });

  it('嵌套对象与数组同样规范化', () => {
    const value = { z: [{ y: 1, x: 2 }], a: { d: 1, c: 2 } };
    expect(canonicalJson(value)).toBe('{"a":{"c":2,"d":1},"z":[{"x":2,"y":1}]}');
  });

  it('数组保序（不排序）', () => {
    expect(canonicalJson(['b', 'a'])).toBe('["b","a"]');
  });

  it('键的插入顺序不影响结果', () => {
    const first = { name: 'x', schemaVersion: 1, nested: { b: true, a: null } };
    const second = { nested: { a: null, b: true }, schemaVersion: 1, name: 'x' };
    expect(canonicalJson(first)).toBe(canonicalJson(second));
  });

  it('丢弃 undefined 值的键，但保留 null', () => {
    expect(canonicalJson({ a: undefined, b: null })).toBe('{"b":null}');
  });

  it('空对象与空数组', () => {
    expect(canonicalJson({})).toBe('{}');
    expect(canonicalJson([])).toBe('[]');
  });

  it('字符串按 JSON 转义规则处理中文与引号', () => {
    expect(canonicalJson({ name: '林小满"影"' })).toBe('{"name":"林小满\\"影\\""}');
  });

  it('非有限数字与不可序列化类型明确报错，不静默降级', () => {
    expect(() => canonicalJson({ n: Number.NaN })).toThrow(TypeError);
    expect(() => canonicalJson({ n: Number.POSITIVE_INFINITY })).toThrow(TypeError);
    expect(() => canonicalJson({ f: () => 1 })).toThrow(TypeError);
    expect(() => canonicalJson({ u: undefined, y: Symbol('s') })).toThrow(TypeError);
  });
});

describe('stableJson', () => {
  it('两空格缩进、末尾恰好一个换行', () => {
    const text = stableJson({ b: 1, a: { c: 2 } });
    expect(text).toBe('{\n  "a": {\n    "c": 2\n  },\n  "b": 1\n}\n');
    expect(text.endsWith('\n')).toBe(true);
    expect(text.endsWith('\n\n')).toBe(false);
  });

  it('与 canonicalJson 共用同一套键序', () => {
    const value = { z: 1, a: 2 };
    expect(stableJson(value).includes('"a": 2')).toBe(true);
    expect(canonicalJson(value)).toBe('{"a":2,"z":1}');
  });

  it('数组元素换行缩进，空数组仍是 []', () => {
    expect(stableJson([1, 2])).toBe('[\n  1,\n  2\n]\n');
    expect(stableJson([]).trim()).toBe('[]');
  });
});
