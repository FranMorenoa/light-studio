import { describe, expect, it } from 'vitest';
import { AssetSchema } from '../../../packages/core-schema/src/asset.js';
import { seriesWorkFixture, assetFixture, pageIdA, projectFixture } from './fixtures.js';
import { ProjectSchema } from '../../../packages/core-schema/src/project.js';
import { WorkSchema } from '../../../packages/core-schema/src/work.js';
import {
  toSchemaDiagnostics,
  type DiagnosticTarget,
} from '../../../packages/core-schema/src/schema-diagnostics.js';

// U- 用例：覆盖 docs/specs/diagnostics.md §7 的 schema 级诊断映射。
// 只断言 code / severity / params / target，不断言文案；不 import zod（包内测试无法解析根依赖）。

const target: DiagnosticTarget = { kind: 'asset', id: '01ARZ3NDEKTSV4RRFFQ69G5FAV' };
type ZodErrorLike = Parameters<typeof toSchemaDiagnostics>[0];

/** 用合成 issue 覆盖真实 schema 不易触发的 code 分支（映射器只读 error.issues）。 */
function mapIssues(issues: unknown[]) {
  return toSchemaDiagnostics({ issues } as unknown as ZodErrorLike, target);
}

function expectFailure<T extends { success: boolean }>(
  result: T,
): asserts result is Extract<T, { success: false }> {
  if (result.success) throw new Error('expected schema failure');
}

describe('toSchemaDiagnostics', () => {
  it('invalid_type：根级与字段级都给 path 与 expected', () => {
    const root = AssetSchema.safeParse('not-an-object');
    expectFailure(root);
    expect(toSchemaDiagnostics(root.error, target)).toEqual([
      {
        code: 'schema.invalid_type',
        severity: 'error',
        params: { path: '', expected: 'object' },
        target,
      },
    ]);

    const field = AssetSchema.safeParse({ ...assetFixture, bytes: 'x' });
    expectFailure(field);
    const [diagnostic] = toSchemaDiagnostics(field.error, target);
    expect(diagnostic?.code).toBe('schema.invalid_type');
    expect(diagnostic?.params).toEqual({ path: '/bytes', expected: 'number' });
  });

  it('invalid_format：正则失配带 format 与 pattern', () => {
    const result = AssetSchema.safeParse({ ...assetFixture, id: 'bad' });
    expectFailure(result);
    const [diagnostic] = toSchemaDiagnostics(result.error, target);
    expect(diagnostic?.code).toBe('schema.invalid_format');
    expect(diagnostic?.params['path']).toBe('/id');
    expect(diagnostic?.params['format']).toBe('regex');
    expect(diagnostic?.params['pattern']).toBe('/^[0-9A-HJKMNP-TV-Z]{26}$/');
  });

  it('too_small：数组下限给 origin / minimum / inclusive', () => {
    const result = WorkSchema.safeParse({ ...seriesWorkFixture, members: [] });
    expectFailure(result);
    const [diagnostic] = toSchemaDiagnostics(result.error, target);
    expect(diagnostic?.code).toBe('schema.too_small');
    expect(diagnostic?.params).toEqual({
      path: '/members',
      origin: 'array',
      minimum: 1,
      inclusive: true,
    });
  });

  it('invalid_value：字面量失配给允许值', () => {
    const result = ProjectSchema.safeParse({ ...projectFixture, schemaVersion: 2 });
    expectFailure(result);
    const [diagnostic] = toSchemaDiagnostics(result.error, target);
    expect(diagnostic?.code).toBe('schema.invalid_value');
    expect(diagnostic?.params).toEqual({ path: '/schemaVersion', values: ['1'] });
  });

  it('invalid_key：地址的语言层键不合法时给 record 来源', () => {
    const result = ProjectSchema.safeParse({
      ...projectFixture,
      addresses: { 'zh-cn': { [pageIdA]: 'works' } },
    });
    expectFailure(result);
    const [diagnostic] = toSchemaDiagnostics(result.error, target);
    expect(diagnostic?.code).toBe('schema.invalid_key');
    expect(diagnostic?.params['path']).toBe('/addresses/zh-cn');
    expect(diagnostic?.params['origin']).toBe('record');
  });

  it('invalid_union：判别值不匹配时带 discriminator 与 options', () => {
    const result = WorkSchema.safeParse({ ...seriesWorkFixture, kind: 'unknown' });
    expectFailure(result);
    const [diagnostic] = toSchemaDiagnostics(result.error, target);
    expect(diagnostic?.code).toBe('schema.invalid_union');
    expect(diagnostic?.params).toEqual({
      path: '/kind',
      discriminator: 'kind',
      options: ['single', 'series'],
    });
  });

  it('invalid_element / unrecognized_keys / not_multiple_of 的结构字段', () => {
    const [element] = mapIssues([
      { code: 'invalid_element', origin: 'set', path: ['a'], message: 'x' },
    ]);
    expect(element?.code).toBe('schema.invalid_element');
    expect(element?.params).toEqual({ path: '/a', origin: 'set' });

    const [unrecognized] = mapIssues([
      { code: 'unrecognized_keys', keys: ['b', 'c'], path: [], message: 'x' },
    ]);
    expect(unrecognized?.code).toBe('schema.unrecognized_keys');
    expect(unrecognized?.params).toEqual({ path: '', keys: ['b', 'c'] });

    const [multiple] = mapIssues([
      { code: 'not_multiple_of', divisor: 3, path: ['n'], message: 'x' },
    ]);
    expect(multiple?.code).toBe('schema.not_multiple_of');
    expect(multiple?.params).toEqual({ path: '/n', divisor: 3 });
  });

  it('custom：保留数字与布尔参数，丢弃可能夹带用户文本的字符串', () => {
    const [diagnostic] = mapIssues([
      {
        code: 'custom',
        path: [],
        message: 'x',
        params: { max: 20, flag: true, title: '用户标题', list: ['用户标题'] },
      },
    ]);
    expect(diagnostic?.code).toBe('schema.custom');
    expect(diagnostic?.params).toEqual({ path: '', max: 20, flag: true });
  });

  it('path 用 JSON Pointer 转义，根为空串', () => {
    const [diagnostic] = mapIssues([
      { code: 'invalid_type', expected: 'string', path: ['a/b', 'c~d'], message: 'x' },
    ]);
    expect(diagnostic?.params['path']).toBe('/a~1b/c~0d');
  });

  it('未知 issue code 退到 schema.custom，保持闭集', () => {
    const [diagnostic] = mapIssues([{ code: 'something_new', path: [], message: 'x' }]);
    expect(diagnostic?.code).toBe('schema.custom');
    expect(diagnostic?.params).toEqual({ path: '' });
  });

  it('绝不输出 message / input，目标由调用方给定', () => {
    const moduleTarget: DiagnosticTarget = { kind: 'module', id: '01ARZ3NDEKTSV4RRFFQ69G5FAV#0' };
    const diagnostics = toSchemaDiagnostics(
      {
        issues: [
          {
            code: 'invalid_type',
            expected: 'string',
            path: [],
            message: '用户标题',
            input: '用户标题',
          },
        ],
      } as unknown as ZodErrorLike,
      moduleTarget,
    );
    const [diagnostic] = diagnostics;
    expect(diagnostic === undefined).toBe(false);
    expect(Object.keys(diagnostic ?? {})).toEqual(['code', 'severity', 'params', 'target']);
    expect(diagnostic?.target).toBe(moduleTarget);
    expect(JSON.stringify(diagnostics)).not.toContain('用户标题');
    expect(JSON.stringify(diagnostics)).not.toContain('message');
  });

  it('多个 issue 保持 zod 原始顺序', () => {
    const result = AssetSchema.safeParse({ ...assetFixture, bytes: 'x', width: -1 });
    expectFailure(result);
    const diagnostics = toSchemaDiagnostics(result.error, target);
    expect(diagnostics.map((diagnostic) => diagnostic.params['path'])).toEqual([
      '/bytes',
      '/width',
    ]);
  });
});
