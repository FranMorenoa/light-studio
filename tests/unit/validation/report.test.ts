import { describe, expect, it } from 'vitest';

import {
  adoptDiagnostic,
  aggregateDiagnostics,
  assembleReport,
  countDiagnostics,
  createDiagnostic,
  fromZodIssues,
  isBlocking,
} from '../../../packages/validation/src/index.js';
import type {
  Diagnostic,
  DiagnosticLike,
  DiagnosticTarget,
} from '../../../packages/validation/src/index.js';

function diagnostic(
  code: string,
  params: Readonly<Record<string, unknown>>,
  target: DiagnosticTarget,
): DiagnosticLike {
  return { code, params, target };
}

const addressTarget: DiagnosticTarget = { kind: 'address', id: 'zh:too-long' };
const assetTarget: DiagnosticTarget = { kind: 'asset', id: 'a1' };
const workTarget: DiagnosticTarget = { kind: 'work', id: 'w1' };

describe('诊断构造与查表', () => {
  it('adoptDiagnostic 从 code 表补 severity 并保留 evidence', () => {
    const adopted = adoptDiagnostic({
      code: 'address.too_long',
      params: { slug: 'x'.repeat(61), length: 61, max: 60 },
      target: addressTarget,
      evidence: {
        path: 'project.json',
        // evidence.range 的唯一形状是 core-schema 的 [start, end]（packages.md §5.1）
        range: [3, 12],
      },
    });
    expect(adopted.severity).toBe('error');
    expect(adopted.evidence?.path).toBe('project.json');
    expect(adopted.target).toEqual(addressTarget);
  });

  it('createDiagnostic 拒绝未知 code、参数键不符与非法的 target 种类', () => {
    expect(() =>
      createDiagnostic({ code: 'nope.nope', params: {}, target: addressTarget }),
    ).toThrow(/unknown diagnostic code/u);
    expect(() =>
      createDiagnostic({
        code: 'address.too_long',
        params: { slug: 'x', length: 61 },
        target: addressTarget,
      }),
    ).toThrow(/params keys/u);
    expect(() =>
      createDiagnostic({
        code: 'address.too_long',
        params: { slug: 'x', length: 61, max: 60, extra: true },
        target: addressTarget,
      }),
    ).toThrow(/params keys/u);
    expect(() =>
      createDiagnostic({
        code: 'address.too_long',
        params: { slug: 'x', length: {}, max: 60 },
        target: addressTarget,
      }),
    ).toThrow(/param length/u);
    expect(() =>
      createDiagnostic({
        code: 'media.sha256_mismatch',
        params: { assetId: 'a1', expected: 'a', actual: 'b' },
        target: addressTarget,
      }),
    ).toThrow(/target\.kind/u);
  });

  it('isBlocking：保存级拦所有 error，发布级只拦 build.*', () => {
    const buildError = adoptDiagnostic(
      diagnostic(
        'build.asset_hash_mismatch',
        { path: 'dist/zh/x', expected: 'a', actual: 'b' },
        {
          kind: 'artifact',
          id: 'dist/zh/x',
        },
      ),
    );
    const templateError = adoptDiagnostic(
      diagnostic(
        'template.slot_unknown',
        { templateId: 't', slot: 'x', location: 'slots[0]' },
        {
          kind: 'artifact',
          id: 'templates/t',
        },
      ),
    );
    const warning = adoptDiagnostic(
      diagnostic(
        'build.stale',
        { scopes: 'assets', manifestPath: 'm' },
        {
          kind: 'artifact',
          id: 'm',
        },
      ),
    );
    expect(isBlocking(buildError, 'save')).toBe(true);
    expect(isBlocking(buildError, 'publish')).toBe(true);
    expect(isBlocking(templateError, 'save')).toBe(true);
    expect(isBlocking(templateError, 'publish')).toBe(false);
    expect(isBlocking(warning, 'publish')).toBe(false);
  });
});

describe('聚合与计数', () => {
  it('同 code 同 target 同 params 去重，保留首次顺序', () => {
    const first = adoptDiagnostic(
      diagnostic('address.too_long', { slug: 'x', length: 61, max: 60 }, addressTarget),
    );
    const duplicate = adoptDiagnostic(
      diagnostic('address.too_long', { slug: 'x', length: 61, max: 60 }, addressTarget),
    );
    const otherParams = adoptDiagnostic(
      diagnostic('address.too_long', { slug: 'y', length: 62, max: 60 }, addressTarget),
    );
    const otherTarget = adoptDiagnostic(
      diagnostic(
        'address.too_long',
        { slug: 'x', length: 61, max: 60 },
        {
          kind: 'address',
          id: 'en:too-long',
        },
      ),
    );
    const aggregated = aggregateDiagnostics([first, duplicate, otherParams, otherTarget]);
    expect(aggregated).toHaveLength(3);
    expect(aggregated[0]).toBe(first);
  });

  it('countDiagnostics 分出三级与总数', () => {
    const list: Diagnostic[] = [
      adoptDiagnostic(
        diagnostic('address.too_long', { slug: 'x', length: 61, max: 60 }, addressTarget),
      ),
      adoptDiagnostic(
        diagnostic('work.series_single_member', { workId: 'w1', memberCount: 1 }, workTarget),
      ),
      adoptDiagnostic(
        diagnostic(
          'media.duplicate_suspected',
          { assetId: 'a1', candidateId: 'a2', width: 10, height: 20 },
          assetTarget,
        ),
      ),
    ];
    expect(countDiagnostics(list)).toEqual({ error: 1, warning: 1, info: 1, total: 3 });
  });
});

describe('assembleReport 分级别装配', () => {
  it('保存级：error 拦实体、warning/info 不拦，schema 错误也进阻塞', () => {
    const report = assembleReport({
      level: 'save',
      diagnostics: [
        diagnostic('address.too_long', { slug: 'x', length: 61, max: 60 }, addressTarget),
        diagnostic('address.too_long', { slug: 'x', length: 61, max: 60 }, addressTarget),
        diagnostic('work.series_single_member', { workId: 'w1', memberCount: 1 }, workTarget),
        diagnostic(
          'media.duplicate_suspected',
          { assetId: 'a1', candidateId: 'a2', width: 10, height: 20 },
          assetTarget,
        ),
      ],
      schemaIssues: [{ code: 'schema.invalid', path: 'site.locales', expected: 'array' }],
    });
    expect(report.counts).toEqual({ error: 1, warning: 1, info: 1, total: 3 });
    expect(report.schemaCount).toBe(1);
    expect(report.items).toHaveLength(4);
    expect(report.blocking).toHaveLength(2);
    expect(report.blocking[0]).toEqual({
      code: 'schema.invalid',
      target: { kind: 'project', id: 'project.json' },
      gate: 'save',
      scope: 'site',
      blocked: true,
      wouldBlock: false,
    });
    expect(report.blocking[1]).toMatchObject({
      code: 'address.too_long',
      gate: 'save',
      scope: 'entity',
      blocked: true,
    });
    expect(report.excluded).toEqual([]);
  });

  it('只读模式保留 error，只标 wouldBlock', () => {
    const report = assembleReport({
      level: 'save',
      readOnly: true,
      diagnostics: [
        diagnostic('address.too_long', { slug: 'x', length: 61, max: 60 }, addressTarget),
      ],
      schemaIssues: [{ code: 'schema.invalid', path: 'schemaVersion' }],
    });
    expect(report.diagnostics).toHaveLength(1);
    expect(report.diagnostics[0]?.severity).toBe('error');
    expect(report.blocking).toHaveLength(2);
    for (const item of report.blocking) {
      expect(item.blocked).toBe(false);
      expect(item.wouldBlock).toBe(true);
    }
  });

  it('发布级：build.* 拦整站，其余 error 记为「该件不进产物」', () => {
    const report = assembleReport({
      level: 'publish',
      diagnostics: [
        diagnostic(
          'build.asset_hash_mismatch',
          { path: 'dist/zh/a', expected: 'a', actual: 'b' },
          {
            kind: 'artifact',
            id: 'dist/zh/a',
          },
        ),
        diagnostic(
          'template.slot_unknown',
          { templateId: 't', slot: 'x', location: 'slots[0]' },
          {
            kind: 'artifact',
            id: 'templates/t',
          },
        ),
        diagnostic(
          'check.rule_crashed',
          { ruleId: 'CHK-10', stage: 'source', errorKind: 'TypeError' },
          {
            kind: 'check',
            id: 'CHK-10',
          },
        ),
        diagnostic(
          'page.catalog_target_missing',
          { pageId: 'p1', moduleIndex: 0, entryIndex: 1, entryTitle: 'gone' },
          { kind: 'module', id: 'p1#0' },
        ),
      ],
    });
    expect(report.blocking).toHaveLength(1);
    expect(report.blocking[0]).toMatchObject({
      code: 'build.asset_hash_mismatch',
      gate: 'publish',
      scope: 'site',
      blocked: true,
    });
    expect(report.excluded.map((item) => item.code)).toEqual([
      'template.slot_unknown',
      'check.rule_crashed',
    ]);
    for (const item of report.excluded) {
      expect(item.reason).toBe('entity-not-in-artifact');
    }
    expect(report.counts).toEqual({ error: 3, warning: 1, info: 0, total: 4 });
  });
});

describe('schema 错误适配', () => {
  it('fromZodIssues 拍平成 path 字符串并保留 expected/received', () => {
    const issues = fromZodIssues([
      {
        code: 'invalid_type',
        path: ['site', 'locales', 0],
        expected: 'string',
        received: 'number',
      },
      { code: 'too_small', path: ['schemaVersion'] },
    ]);
    expect(issues[0]).toEqual({
      code: 'schema.invalid',
      path: 'site.locales.0',
      expected: 'string',
      received: 'number',
    });
    expect(issues[1]).toEqual({ code: 'schema.invalid', path: 'schemaVersion' });
    expect(issues[1]).not.toHaveProperty('expected');
  });
});
