/**
 * 板块清单（block.json）的结构校验矩阵：版本、id/目录/族/版本引用一致、重复声明、
 * 参数 schema 与默认值、输入与内容约束、pageKinds。
 * 全部经 `loadBlock` 走内存 source，结构失败在文件读取前返回。
 */
import { describe, expect, it } from 'vitest';

import { loadBlock } from '../../../packages/templates/src/index.js';
import { ContentRequirementsSchema } from '../../../packages/templates/src/block-manifest.js';
import { buildBlock, firstVariant, setupFamily, type FamilySetupSpec } from './block-helpers.js';

describe('S4 variant quantity contract', () => {
  it('accepts omitted thresholds and ordered non-negative integers', () => {
    expect(ContentRequirementsSchema.safeParse({}).success).toBe(true);
    expect(
      ContentRequirementsSchema.safeParse({ minItems: 3, preferredItems: 18, maxItems: 18 })
        .success,
    ).toBe(true);
  });

  it.each([
    { minItems: -1 },
    { maxItems: 1.5 },
    { minItems: 18, preferredItems: 3 },
    { minItems: 18, maxItems: 3 },
    { preferredItems: 18, maxItems: 3 },
  ])('rejects invalid thresholds %o', (value) => {
    expect(ContentRequirementsSchema.safeParse(value).success).toBe(false);
  });
});

async function loadWith(spec: FamilySetupSpec, blockIndex = 0) {
  const handle = await setupFamily(spec);
  try {
    const entry = handle.family.blocks[blockIndex];
    expect(entry).toBeDefined();
    if (entry === undefined) {
      throw new Error('夹具未登记目标块');
    }
    return await loadBlock(handle.source, { blockId: entry.id, version: entry.version });
  } finally {
    await handle.cleanup();
  }
}

function expectInvalidManifest(reason: string, field?: string) {
  return {
    code: 'block.invalid_manifest',
    severity: 'error',
    params: field === undefined ? { reason } : { reason, field },
  };
}

describe('block manifest 结构校验', () => {
  it('合法清单通过（普通块与含脚本块）', async () => {
    const plain = await loadWith({ blocks: [{ build: buildBlock() }] });
    expect(plain.ok).toBe(true);
    const scripted = await loadWith({
      blocks: [{ build: buildBlock({ script: 'export const x = 1;\n' }) }],
    });
    expect(scripted.ok).toBe(true);
  });

  it('manifestVersion 不是 1：version_unsupported', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.manifestVersion = 2 as unknown as 1;
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]).toMatchObject({
      code: 'block.version_unsupported',
      params: { found: 2, supported: 1 },
    });
  });

  it('renderContractVersion 支持 v3 与 v4 双版本，其它版本报 version_unsupported', async () => {
    const v3 = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.renderContractVersion = 3;
          },
        },
      ],
    });
    expect(v3.ok).toBe(true);

    const v4 = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.renderContractVersion = 4;
          },
        },
      ],
    });
    expect(v4.ok).toBe(true);

    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.renderContractVersion = 9 as unknown as 4;
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]).toMatchObject({
      code: 'block.version_unsupported',
      params: { found: 9, supported: 4 },
    });
  });

  it('id 与目录名不一致：invalid_manifest / id-mismatch', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          directoryName: 'real-id',
          mutate: (m) => {
            m.id = 'other-id';
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'id-mismatch' });
  });

  it('清单 version 与目录/引用 version 不一致：invalid_manifest / version-mismatch', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          directoryVersion: '1.0.0',
          mutate: (m) => {
            m.version = '1.0.1';
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'version-mismatch' });
  });

  it('styleFamilyId 与族不符：invalid_manifest / family-mismatch', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.styleFamilyId = 'another-family';
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'family-mismatch' });
  });

  it('familyVersion 与族不符：invalid_manifest / family-version-mismatch', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.familyVersion = '9.9.9';
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'family-version-mismatch' });
  });

  it('pageKinds 重复：invalid_manifest / duplicate', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.pageKinds = ['home', 'home'];
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]).toMatchObject(expectInvalidManifest('duplicate', 'pageKinds'));
  });

  it('pageKinds 空数组：schema 违例', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.pageKinds = [];
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'schema' });
  });

  it('variants id 重复：invalid_manifest / duplicate', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.variants.push({ ...firstVariant(m), name: { 'zh-CN': '副本' } });
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]).toMatchObject(expectInvalidManifest('duplicate', 'variants'));
  });

  it('inputs name 重复：invalid_manifest / duplicate', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            m.inputs.push({
              name: 'gallery',
              type: 'collection',
              required: true,
              role: 'content',
              localizable: false,
            });
            m.inputs.push({
              name: 'gallery',
              type: 'works',
              required: true,
              role: 'content',
              localizable: false,
            });
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]).toMatchObject(expectInvalidManifest('duplicate', 'inputs'));
  });

  it('contentRequirements 引用未声明的输入：invalid_manifest / unknown-input', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            firstVariant(m).contentRequirements = { ghost: { overflow: 'reject' } };
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]).toMatchObject(
      expectInvalidManifest('unknown-input', 'contentRequirements'),
    );
  });

  it('paramsSchema 默认值不符合自身约束：invalid_manifest / default-mismatch', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            firstVariant(m).paramsSchema = {
              type: 'object',
              properties: { columns: { type: 'integer', minimum: 2, default: 1 } },
              additionalProperties: false,
            };
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]).toMatchObject(
      expectInvalidManifest('default-mismatch', 'paramsSchema'),
    );
  });

  it('paramsSchema 未知类型或远程引用：schema 违例', async () => {
    const bogus = (value: unknown) =>
      value as NonNullable<
        ReturnType<typeof buildBlock>['manifest']['variants'][number]['paramsSchema']
      >;
    const invalidType = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            firstVariant(m).paramsSchema = bogus({
              type: 'object',
              properties: { weird: { type: 'function' } },
              additionalProperties: false,
            });
          },
        },
      ],
    });
    expect(invalidType.ok).toBe(false);

    const remoteRef = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            firstVariant(m).paramsSchema = bogus({
              type: 'object',
              properties: { remote: { $ref: 'https://evil.example/schema' } },
              additionalProperties: false,
            });
          },
        },
      ],
    });
    expect(remoteRef.ok).toBe(false);
  });

  it('额外顶层字段被拒绝（严格 schema）', async () => {
    const result = await loadWith({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            (m as unknown as Record<string, unknown>).surprise = true;
          },
        },
      ],
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'schema' });
  });
});
