/**
 * `createBlockRegistry` / `listBlocks`：族级错误与单块错误的隔离边界、
 * 大小写碰撞、未登记目录与确定顺序。
 */
import { mkdir, rm, writeFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import { createBlockRegistry, listBlocks } from '../../../packages/templates/src/index.js';
import type { MemoryResourceSource } from './block-helpers.js';
import { buildBlock, setupFamily, type FamilySetup } from './block-helpers.js';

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

describe('createBlockRegistry', () => {
  it('列出族登记且磁盘有效的全部块，顺序按 blockId 字典序', async () => {
    const c = buildBlock({ id: 'c-block' });
    const a = buildBlock({ id: 'a-block' });
    const b = buildBlock({ id: 'b-block', script: 'export const y = 2;\n' });
    await withFamily(
      setupFamily({ blocks: [{ build: c }, { build: a }, { build: b }] }),
      async (handle) => {
        const result = await createBlockRegistry(handle.source);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.listBlocks().map((entry) => entry.blockId)).toEqual([
          'a-block',
          'b-block',
          'c-block',
        ]);
        expect(result.value.diagnostics).toHaveLength(0);
      },
    );
  });

  it('单个坏块被隔离：其余块仍列出且可加载', async () => {
    const good = buildBlock({ id: 'good-block' });
    const corrupt = buildBlock({ id: 'corrupt-block' });
    await withFamily(
      setupFamily({ blocks: [{ build: good }, { build: corrupt }] }),
      async (handle) => {
        await writeFile(`${handle.root}/blocks/corrupt-block/1.0.0/block.json`, '{ broken');
        const result = await createBlockRegistry(handle.source);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.listBlocks().map((entry) => entry.blockId)).toEqual(['good-block']);
        expect(result.value.diagnostics).toHaveLength(1);
        expect(result.value.diagnostics[0]).toMatchObject({
          code: 'block.invalid_manifest',
          params: { blockId: 'corrupt-block', reason: 'block-json-parse' },
        });
        const loaded = await result.value.loadBlock({ blockId: 'good-block', version: '1.0.0' });
        expect(loaded.ok).toBe(true);
      },
    );
  });

  it('资源级坏块被隔离并给出 resource_invalid', async () => {
    const good = buildBlock({ id: 'good-block' });
    const hashBad = buildBlock({ id: 'hash-bad' });
    await withFamily(
      setupFamily({ blocks: [{ build: good }, { build: hashBad }] }),
      async (handle) => {
        // 等长改写：字节校验通过、摘要不符。
        await writeFile(
          `${handle.root}/blocks/hash-bad/1.0.0/style.css`,
          '.demo-plain { color: inh3rit; }',
        );
        const result = await createBlockRegistry(handle.source);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.listBlocks().map((entry) => entry.blockId)).toEqual(['good-block']);
        expect(result.value.diagnostics).toHaveLength(1);
        expect(result.value.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { blockId: 'hash-bad', reason: 'sha256' },
        });
      },
    );
  });

  it('族级损坏时整体失败（族错误不静默成空列表）', async () => {
    await withFamily(setupFamily({ rawFamily: null }), async (handle) => {
      const result = await createBlockRegistry(handle.source);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.diagnostics[0]?.code).toBe('block.invalid_manifest');
      const standalone = await listBlocks(handle.source);
      expect(standalone.ok).toBe(false);
    });
  });

  it('登记块的版本目录缺失：resource_invalid / missing', async () => {
    const good = buildBlock({ id: 'good-block' });
    const vanished = buildBlock({ id: 'vanished-block' });
    await withFamily(
      setupFamily({ blocks: [{ build: good }, { build: vanished }] }),
      async (handle) => {
        await rm(`${handle.root}/blocks/vanished-block/1.0.0`, { recursive: true });
        const result = await createBlockRegistry(handle.source);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.listBlocks().map((entry) => entry.blockId)).toEqual(['good-block']);
        expect(result.value.diagnostics).toHaveLength(1);
        expect(result.value.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { blockId: 'vanished-block', reason: 'missing' },
        });
      },
    );
  });

  it('块目录大小写碰撞（内存 source 模拟）：两侧都不列出并出 case-collision', async () => {
    const lower = buildBlock({ id: 'hero' });
    const handle = await setupFamily({ blocks: [{ build: lower }], memory: true });
    try {
      const memory = handle.source as MemoryResourceSource;
      memory.addFile('blocks/HERO/1.0.0/block.json', JSON.stringify(lower.manifest));
      for (const [rel, content] of Object.entries(lower.files)) {
        memory.addFile(`blocks/HERO/1.0.0/${rel}`, content);
      }
      const result = await createBlockRegistry(handle.source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.listBlocks()).toEqual([]);
      expect(result.value.diagnostics).toHaveLength(1);
      expect(result.value.diagnostics[0]).toMatchObject({
        code: 'block.invalid_manifest',
        params: { reason: 'case-collision' },
      });
    } finally {
      await handle.cleanup();
    }
  });

  it('版本目录大小写碰撞同样拒绝（semver 大小写变体）', async () => {
    const beta = buildBlock({ id: 'hero', version: '1.0.0-beta' });
    const handle = await setupFamily({ blocks: [{ build: beta }], memory: true });
    try {
      const memory = handle.source as MemoryResourceSource;
      memory.addFile('blocks/hero/1.0.0-BETA/block.json', JSON.stringify(beta.manifest));
      for (const [rel, content] of Object.entries(beta.files)) {
        memory.addFile(`blocks/hero/1.0.0-BETA/${rel}`, content);
      }
      const result = await createBlockRegistry(handle.source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.listBlocks()).toEqual([]);
      expect(result.value.diagnostics).toHaveLength(1);
      expect(result.value.diagnostics[0]).toMatchObject({
        code: 'block.invalid_manifest',
        params: { reason: 'case-collision' },
      });
    } finally {
      await handle.cleanup();
    }
  });

  it('磁盘目录未登记进族：invalid_manifest / unregistered-directory，不影响已登记块', async () => {
    const registered = buildBlock({ id: 'registered-block' });
    await withFamily(setupFamily({ blocks: [{ build: registered }] }), async (handle) => {
      const unlisted = buildBlock({ id: 'stray-block' });
      // 直接落盘，不登记进族。
      const dir = `${handle.root}/blocks/stray-block/1.0.0`;
      await mkdir(dir, { recursive: true });
      await writeFile(`${dir}/block.json`, JSON.stringify(unlisted.manifest));
      const result = await createBlockRegistry(handle.source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.listBlocks().map((entry) => entry.blockId)).toEqual(['registered-block']);
      expect(result.value.diagnostics).toHaveLength(1);
      expect(result.value.diagnostics[0]).toMatchObject({
        code: 'block.invalid_manifest',
        params: {
          blockId: 'stray-block',
          reason: 'unregistered-directory',
        },
      });
    });
  });

  it('listBlocks 便捷函数与注册表视图一致', async () => {
    const block = buildBlock();
    await withFamily(setupFamily({ blocks: [{ build: block }] }), async (handle) => {
      const standalone = await listBlocks(handle.source);
      expect(standalone.ok).toBe(true);
      if (!standalone.ok) return;
      expect(standalone.value).toEqual([
        { blockId: 'fixture-block-1', version: '1.0.0', digest: block.manifest.digest },
      ]);
    });
  });
});
