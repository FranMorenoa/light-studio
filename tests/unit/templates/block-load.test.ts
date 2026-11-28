/**
 * `loadBlock(resourceSource, ref)`：文件校验、摘要复核、路径逃逸与 realpath 根校验。
 * 内存 source 覆盖纯声明反例；磁盘 source（宿主装配）覆盖符号链接。
 */
import { copyFile, mkdir, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { loadBlock } from '../../../packages/templates/src/index.js';
import { buildBlock, firstVariant, setupFamily, type FamilySetup } from './block-helpers.js';

async function withFamily(
  setup: Promise<FamilySetup>,
  run: (handle: FamilySetup) => Promise<void>,
): Promise<void> {
  const handle = await setup;
  try {
    await run(handle);
  } finally {
    await handle.cleanup();
  }
}

const SCRIPT = 'export function init() {}\n';

describe('loadBlock 文件校验', () => {
  it('普通块返回清单与已核验文件', async () => {
    await withFamily(setupFamily({ blocks: [{ build: buildBlock() }] }), async (handle) => {
      const result = await loadBlock(handle.source, {
        blockId: 'fixture-block-1',
        version: '1.0.0',
      });
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.manifest.id).toBe('fixture-block-1');
      expect(result.value.html).toContain('demo-plain');
      expect(result.value.css).toContain('color: inherit');
      expect(result.value.script).toBeUndefined();
      expect(result.value.variant.id).toBe('default');
      expect(result.value.files.map((file) => file.path).sort()).toEqual([
        'index.html',
        'style.css',
      ]);
    });
  });

  it('含脚本块带出 script 文本', async () => {
    await withFamily(
      setupFamily({ blocks: [{ build: buildBlock({ script: SCRIPT }) }] }),
      async (handle) => {
        const result = await loadBlock(handle.source, {
          blockId: 'fixture-block-1',
          version: '1.0.0',
        });
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.script).toBe(SCRIPT);
      },
    );
  });

  it('引用未登记的块：invalid_manifest / not-registered', async () => {
    await withFamily(
      setupFamily({ blocks: [{ build: buildBlock(), omitFromFamily: true }] }),
      async (handle) => {
        const result = await loadBlock(handle.source, {
          blockId: 'fixture-block-1',
          version: '1.0.0',
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.invalid_manifest',
          params: { reason: 'not-registered' },
        });
      },
    );
  });

  it('族级损坏时整单失败（family.json 损坏阻塞块加载）', async () => {
    await withFamily(setupFamily({ rawFamily: 'broken' }), async (handle) => {
      const result = await loadBlock(handle.source, {
        blockId: 'fixture-block-1',
        version: '1.0.0',
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'family-json-parse' });
    });
  });

  it('块 digest 与族登记不符：invalid_manifest / digest-mismatch', async () => {
    await withFamily(
      setupFamily({ blocks: [{ build: buildBlock(), familyDigest: 'f'.repeat(64) }] }),
      async (handle) => {
        const result = await loadBlock(handle.source, {
          blockId: 'fixture-block-1',
          version: '1.0.0',
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'digest-mismatch' });
      },
    );
  });

  it('block.json 缺失：invalid_manifest / block-json-missing', async () => {
    await withFamily(setupFamily({ blocks: [{ build: buildBlock() }] }), async (handle) => {
      await rm(`${handle.root}/blocks/fixture-block-1/1.0.0/block.json`);
      const result = await loadBlock(handle.source, {
        blockId: 'fixture-block-1',
        version: '1.0.0',
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'block-json-missing' });
    });
  });

  it('声明文件缺失：resource_invalid / missing', async () => {
    await withFamily(setupFamily({ blocks: [{ build: buildBlock() }] }), async (handle) => {
      await rm(`${handle.root}/blocks/fixture-block-1/1.0.0/style.css`);
      const result = await loadBlock(handle.source, {
        blockId: 'fixture-block-1',
        version: '1.0.0',
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.diagnostics[0]).toMatchObject({
        code: 'block.resource_invalid',
        params: { resource: 'style.css', reason: 'missing' },
      });
    });
  });

  it('声明文件摘要不符：resource_invalid / sha256', async () => {
    await withFamily(setupFamily({ blocks: [{ build: buildBlock() }] }), async (handle) => {
      // 等长改写：字节校验通过、摘要不符。
      await writeFile(
        `${handle.root}/blocks/fixture-block-1/1.0.0/style.css`,
        '.demo-plain { color: inh3rit; }',
      );
      const result = await loadBlock(handle.source, {
        blockId: 'fixture-block-1',
        version: '1.0.0',
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.diagnostics[0]?.params).toMatchObject({
        resource: 'style.css',
        reason: 'sha256',
      });
    });
  });

  it('变体缺席与歧义：invalid_manifest / variant-missing、variant-ambiguous', async () => {
    const missing = await loadWithVariant({ variantId: 'wide' });
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.diagnostics[0]?.params).toMatchObject({ reason: 'variant-missing' });
    }

    const ambiguous = await loadWithVariant({ addSecondVariant: true });
    expect(ambiguous.ok).toBe(false);
    if (!ambiguous.ok) {
      expect(ambiguous.diagnostics[0]?.params).toMatchObject({ reason: 'variant-ambiguous' });
    }
  });

  it('声明的字体引用缺族级字体：resource_invalid / font-missing', async () => {
    await withFamily(
      setupFamily({
        blocks: [
          {
            build: buildBlock(),
            mutate: (m) => {
              m.fonts = [{ id: 'missing-font' }];
            },
          },
        ],
      }),
      async (handle) => {
        const result = await loadBlock(handle.source, {
          blockId: 'fixture-block-1',
          version: '1.0.0',
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { reason: 'font-missing' },
        });
      },
    );
  });
});

async function loadWithVariant(spec: { variantId?: string; addSecondVariant?: boolean }) {
  const handle = await setupFamily({
    blocks: [
      {
        build: buildBlock(),
        mutate: (m) => {
          if (spec.addSecondVariant) {
            const base = firstVariant(m);
            m.variants.push({
              id: 'alt',
              name: { 'zh-CN': '备选' },
              // 与 default 共享同一组声明文件（内容与摘要完全一致，属合法共享）。
              files: { html: base.files.html, css: base.files.css },
              paramsSchema: { type: 'object', properties: {}, additionalProperties: false },
            });
          }
        },
      },
    ],
  });
  try {
    return await loadBlock(handle.source, {
      blockId: 'fixture-block-1',
      version: '1.0.0',
      ...(spec.variantId !== undefined ? { variantId: spec.variantId } : {}),
    });
  } finally {
    await handle.cleanup();
  }
}

describe('loadBlock 路径安全', () => {
  it.each([
    ['C:/evil.html', '盘符绝对路径'],
    ['/etc/passwd.html', '根绝对路径'],
    ['../../evil.html', '上跳路径'],
    ['a/../../evil.html', '规范化后上跳'],
    ['\\\\server\\share\\x.html', 'UNC 路径'],
    ['a//b.html', '空路径段'],
    ['./x.html', '当前目录段'],
  ])('清单声明非法路径（%s）：resource_invalid / invalid-path', async (badPath) => {
    await withFamily(
      setupFamily({
        blocks: [
          {
            build: buildBlock(),
            mutate: (m) => {
              firstVariant(m).files.html = { ...firstVariant(m).files.html, path: badPath };
            },
          },
        ],
      }),
      async (handle) => {
        const result = await loadBlock(handle.source, {
          blockId: 'fixture-block-1',
          version: '1.0.0',
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { reason: 'invalid-path' },
        });
      },
    );
  });

  it('符号链接指向族外：resource_invalid / escape', async () => {
    await withFamily(setupFamily({ blocks: [{ build: buildBlock() }] }), async (handle) => {
      // 目标放在族根之外（临时目录的父级），确保是真正的越界。
      const outside = join(dirname(handle.root), 'w16-s2-outside-target.css');
      await writeFile(outside, '.outside {}');
      try {
        const linkPath = join(handle.root, 'blocks', 'fixture-block-1', '1.0.0', 'style.css');
        await rm(linkPath);
        try {
          await symlink(outside, linkPath, 'file');
        } catch {
          // Windows 未开开发者模式/无特权时无法建文件符号链接：本用例跳过。
          return;
        }
        const result = await loadBlock(handle.source, {
          blockId: 'fixture-block-1',
          version: '1.0.0',
        });
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'escape' });
      } finally {
        await rm(outside, { force: true });
      }
    });
  });

  it('符号链接指向族内合法文件：允许通过', async () => {
    await withFamily(setupFamily({ blocks: [{ build: buildBlock() }] }), async (handle) => {
      await mkdir(join(handle.root, 'shared-assets'), { recursive: true });
      const shared = join(handle.root, 'shared-assets', 'style.css');
      await copyFile(join(handle.root, 'blocks', 'fixture-block-1', '1.0.0', 'style.css'), shared);
      const linkPath = join(handle.root, 'blocks', 'fixture-block-1', '1.0.0', 'style.css');
      await rm(linkPath);
      try {
        await symlink(shared, linkPath, 'file');
      } catch {
        return;
      }
      const result = await loadBlock(handle.source, {
        blockId: 'fixture-block-1',
        version: '1.0.0',
      });
      expect(result.ok).toBe(true);
    });
  });
});
