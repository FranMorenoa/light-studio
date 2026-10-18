/**
 * `TemplateManifestSchema`（docs/specs/template-contract.md §4）。
 *
 * 重点不是「合法 JSON 能过」，而是**严格**：§4 没有的字段一律判错。宽松解析会让拼错的
 * `requird` 静默失效——模板作者以为写了必填，运行时当成可缺省。
 */

import { describe, expect, it } from 'vitest';

import { TemplateManifestSchema } from '../../../packages/templates/src/index.js';
import { validManifestJson } from './helpers.js';

/** 把声明喂给 schema，返回是否通过。 */
function accepts(manifest: unknown): boolean {
  return TemplateManifestSchema.safeParse(manifest).success;
}

describe('TemplateManifestSchema / §4 template.json 字段', () => {
  it('正例：只含 §4 的字段时通过，且解析结果不多出字段', () => {
    const result = TemplateManifestSchema.safeParse(validManifestJson());
    expect(result.success).toBe(true);
    if (!result.success) {
      return;
    }
    expect(Object.keys(result.data).sort()).toEqual([
      'contractVersion',
      'layouts',
      'name',
      'slots',
      'styles',
      'templateId',
      'tokens',
      'version',
    ]);
  });

  it('正例：minRuntime 是可选的，给了也通过', () => {
    expect(accepts({ ...validManifestJson(), minRuntime: '0.1.0' })).toBe(true);
  });

  it('反例：§4 之外的字段（拼错的 requird）被判错', () => {
    const manifest = validManifestJson();
    manifest['requird'] = true;
    expect(accepts(manifest)).toBe(false);
  });

  it('反例：slots[].required 缺失被判错（不是默认为 false）', () => {
    const manifest = validManifestJson();
    manifest['slots'] = [{ name: 'site.header', accepts: [] }];
    expect(accepts(manifest)).toBe(false);
  });

  it('反例：accepts 不是字符串数组被判错', () => {
    const manifest = validManifestJson();
    manifest['slots'] = [{ name: 'page.body', accepts: 'catalog', required: true }];
    expect(accepts(manifest)).toBe(false);
  });

  it('反例：contractVersion 不是整数被判错（§2 要求整数）', () => {
    expect(accepts({ ...validManifestJson(), contractVersion: 1.5 })).toBe(false);
  });

  it('反例：layouts 的键只能是五类 Page.kind', () => {
    const manifest = validManifestJson();
    manifest['layouts'] = { ...(manifest['layouts'] as object), index: ['site.header'] };
    expect(accepts(manifest)).toBe(false);
  });

  it('反例：name 必须是 Localized 对象，不是裸字符串', () => {
    expect(accepts({ ...validManifestJson(), name: '演示预设' })).toBe(false);
  });

  it('反例：styles 必须是字符串数组', () => {
    expect(accepts({ ...validManifestJson(), styles: 'styles/main.css' })).toBe(false);
  });

  it('反例：tokens.defaults 的值必须是字符串（CSS 值原文）', () => {
    const manifest = validManifestJson();
    manifest['tokens'] = { allowed: ['--radius'], defaults: { '--radius': 0 } };
    expect(accepts(manifest)).toBe(false);
  });
});
