/**
 * 资源信任边界加固（冲突会话 2026-11-03 提出的行为经站长裁决采纳后的回归面）。
 *
 * 边界口径（与 block-provenance.test.ts 一致）：**准入归族清单**，provenance 证据字段缺席
 * 合法（S2 阶段本就没有适配证据）；本文件只验证被采纳的四项加固——
 * 族清单与组合文件的 realpath 根校验、来源 IO 故障的单块隔离、快照目标前缀校验、
 * 清单摘要自洽性复核（篡改内容但保留原 digest 值必须被识破），以及路径校验的
 * Windows 保留名扩展与清单内声明文件大小写碰撞。
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import {
  createBlockRegistry,
  loadBlock,
  loadStyleFamily,
  planFamilySnapshotInstall,
  validateRelativePath,
} from '../../../packages/templates/src/index.js';
import type { MemoryResourceSource } from './block-helpers.js';
import { buildBlock, firstVariant, setupFamily, type FamilySetup } from './block-helpers.js';

const handles: Awaited<ReturnType<typeof setupFamily>>[] = [];
afterEach(async () => {
  await Promise.all(handles.splice(0).map((handle) => handle.cleanup()));
});

async function setup(spec?: Parameters<typeof setupFamily>[0]): Promise<FamilySetup> {
  const handle = await setupFamily(spec);
  handles.push(handle);
  return handle;
}

const ref = { blockId: 'fixture-block-1', version: '1.0.0' };

describe('S2 资源信任边界（已采纳加固）', () => {
  it.each(['null', '[]', 'false'])(
    '族清单 JSON 形状非法（%s）返回诊断而非崩溃',
    async (rawFamily) => {
      const handle = await setup({ rawFamily });
      const result = await loadStyleFamily(handle.source);
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.diagnostics[0]?.code).toBe('block.invalid_manifest');
      }
    },
  );

  it('清单内容被篡改但保留原 digest 值：自洽性复核识破', async () => {
    const handle = await setup({ blocks: [{ build: buildBlock() }] });
    const file = join(handle.root, 'blocks/fixture-block-1/1.0.0/block.json');
    const registered = handle.family.blocks[0];
    expect(registered).toBeDefined();
    const tampered = buildBlock().manifest;
    tampered.digest = registered?.digest ?? '';
    tampered.name = { 'zh-CN': '被篡改的名字' };
    await writeFile(file, JSON.stringify(tampered));
    const result = await loadBlock(handle.source, ref);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'digest-mismatch' });
    }
  });

  it('来源 IO 故障只隔离受损块，其余块照常列出', async () => {
    const handle = await setup({
      memory: true,
      blocks: [{ build: buildBlock() }, { build: buildBlock({ id: 'good' }) }],
    });
    const memory = handle.source as MemoryResourceSource;
    const original = memory.readFile.bind(memory);
    memory.readFile = (path: string) => {
      if (path.includes('fixture-block-1')) {
        return Promise.reject(new Error('EIO'));
      }
      return original(path);
    };
    const registry = await createBlockRegistry(handle.source);
    expect(registry.ok).toBe(true);
    if (!registry.ok) return;
    expect(registry.value.listBlocks().map((item) => item.blockId)).toEqual(['good']);
    expect(registry.value.diagnostics).toHaveLength(1);
    expect(registry.value.diagnostics[0]).toMatchObject({
      code: 'block.resource_invalid',
      params: { blockId: 'fixture-block-1', reason: 'io' },
    });
  });

  it('族清单 realpath 越界：loadStyleFamily 整体失败（escape）', async () => {
    const handle = await setup({ memory: true });
    const memory = handle.source as MemoryResourceSource;
    const original = memory.realpath.bind(memory);
    memory.realpath = (path: string) =>
      Promise.resolve(path === 'family.json' ? '/outside/family.json' : original(path));
    const result = await loadStyleFamily(handle.source);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'escape' });
    }
  });

  it('快照拒绝调用方传入的上跳目标前缀', async () => {
    const handle = await setup();
    const result = await planFamilySnapshotInstall(handle.source, {
      familyId: 'demo-family',
      version: '1.0.0',
      targetPrefix: '../outside',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'invalid-path' });
    }
  });

  it.each([
    ['con.html', 'Windows 保留设备名'],
    ['x.', '结尾点'],
    ['x ', '结尾空格'],
    ['a|b.html', 'Windows 保留字符'],
  ])('路径校验加固拒绝 %s（%s）', (badPath) => {
    expect(validateRelativePath(badPath)).not.toBeNull();
  });

  it('同一块内声明文件大小写冲突且声明不一致：invalid_manifest / files case-collision', async () => {
    const handle = await setup({
      memory: true,
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            const base = firstVariant(m);
            m.variants.push({
              ...base,
              id: 'alt',
              name: { 'zh-CN': '大写变体' },
              files: {
                ...base.files,
                html: { ...base.files.html, path: 'INDEX.html' },
              },
            });
          },
        },
      ],
    });
    const entry = handle.family.blocks[0];
    expect(entry).toBeDefined();
    const result = await loadBlock(handle.source, {
      blockId: entry?.id ?? 'fixture-block-1',
      version: entry?.version ?? '1.0.0',
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.diagnostics[0]).toMatchObject({
        code: 'block.invalid_manifest',
        params: { field: 'files', reason: 'case-collision' },
      });
    }
  });

  it('登记块的适配证据字段缺席仍然可加载（准入归族清单，provenance 只是证据）', async () => {
    const handle = await setup({
      blocks: [
        {
          build: buildBlock(),
          mutate: (m) => {
            // S2 阶段没有适配与评审证据：字段缺席是合法状态。
            delete m.provenance.adapted;
            delete m.provenance.reviewedBy;
            delete m.provenance.reviewedAt;
          },
        },
      ],
    });
    const result = await loadBlock(handle.source, ref);
    expect(result.ok).toBe(true);
  });
});
