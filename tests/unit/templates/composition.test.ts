/**
 * `listCompositions` / `createBlockRegistry`：组合资源清单读取、族归属、摘要一致与引用闭包。
 * 组合资源文件形状直接复用 core-schema 的 `PageCompositionSchema`，不另造第二份。
 * 单组合的隔离诊断经 registry 暴露（Result 成功态不携带 warning，D-051）。
 */
import { describe, expect, it } from 'vitest';

import type { PageComposition } from '../../../packages/core-schema/src/index.js';

import {
  computeManifestDigest,
  createBlockRegistry,
  listCompositions,
} from '../../../packages/templates/src/index.js';
import { FAMILY_ID, buildBlock, setupFamily } from './block-helpers.js';

const COMPOSITION_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAV';

function validComposition(overrides?: Partial<PageComposition>): PageComposition {
  return {
    schemaVersion: 1,
    id: COMPOSITION_ID,
    version: '1.0.0',
    styleFamilyId: FAMILY_ID,
    name: { 'zh-CN': '夹具组合', 'en-US': 'Fixture Composition' },
    preview: 'previews/composition.svg',
    pageKinds: ['home'],
    entries: [
      {
        key: 'entry-1',
        blockId: 'fixture-block-1',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindingSlots: {},
      },
    ],
    chrome: { navigation: 'neutral', footer: 'neutral' },
    ...overrides,
  };
}

async function setupWithComposition(
  mutate?: (composition: PageComposition) => void,
  familyMutate?: (family: {
    compositions: { id: string; version: string; digest: string }[];
  }) => void,
) {
  const composition = validComposition();
  mutate?.(composition);
  const digest = computeManifestDigest(composition);
  return setupFamily({
    blocks: [{ build: buildBlock() }],
    family: (m) => {
      m.compositions.push({ id: composition.id, version: composition.version, digest });
      familyMutate?.(m);
    },
    extraFiles: { [`compositions/${composition.id}.json`]: JSON.stringify(composition, null, 2) },
  });
}

describe('listCompositions', () => {
  it('列出族登记且磁盘有效的组合', async () => {
    const handle = await setupWithComposition();
    try {
      const result = await listCompositions(handle.source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value).toHaveLength(1);
      expect(result.value[0]?.compositionId).toBe(COMPOSITION_ID);
      expect(result.value[0]?.version).toBe('1.0.0');
      expect(result.value[0]?.digest).toMatch(/^[0-9a-f]{64}$/);
    } finally {
      await handle.cleanup();
    }
  });

  it('组合 JSON 损坏被隔离并出 invalid_manifest / composition-json-parse', async () => {
    const composition = validComposition();
    const handle = await setupFamily({
      blocks: [{ build: buildBlock() }],
      family: (m) => {
        m.compositions.push({
          id: composition.id,
          version: composition.version,
          digest: computeManifestDigest(composition),
        });
      },
      extraFiles: { [`compositions/${composition.id}.json`]: '{ broken' },
    });
    try {
      const registry = await createBlockRegistry(handle.source);
      expect(registry.ok).toBe(true);
      if (!registry.ok) return;
      expect(registry.value.listCompositions()).toEqual([]);
      expect(registry.value.diagnostics).toHaveLength(1);
      expect(registry.value.diagnostics[0]).toMatchObject({
        code: 'block.invalid_manifest',
        params: {
          blockId: COMPOSITION_ID,
          reason: 'composition-json-parse',
        },
      });
    } finally {
      await handle.cleanup();
    }
  });

  it('组合 styleFamilyId 与族不符：invalid_manifest / family-mismatch', async () => {
    const handle = await setupWithComposition((composition) => {
      composition.styleFamilyId = 'another-family';
    });
    try {
      const registry = await createBlockRegistry(handle.source);
      expect(registry.ok).toBe(true);
      if (!registry.ok) return;
      expect(registry.value.listCompositions()).toEqual([]);
      expect(registry.value.diagnostics[0]?.params).toMatchObject({ reason: 'family-mismatch' });
    } finally {
      await handle.cleanup();
    }
  });

  it('组合 digest 与族登记不符：invalid_manifest / digest-mismatch', async () => {
    const handle = await setupWithComposition(undefined, (family) => {
      const registered = family.compositions[0];
      if (registered === undefined) {
        throw new Error('夹具未登记组合');
      }
      registered.digest = 'e'.repeat(64);
    });
    try {
      const registry = await createBlockRegistry(handle.source);
      expect(registry.ok).toBe(true);
      if (!registry.ok) return;
      expect(registry.value.listCompositions()).toEqual([]);
      expect(registry.value.diagnostics[0]?.params).toMatchObject({ reason: 'digest-mismatch' });
    } finally {
      await handle.cleanup();
    }
  });

  it('组合引用未登记的块：invalid_manifest / entry-unregistered', async () => {
    const handle = await setupWithComposition((composition) => {
      const entry = composition.entries[0];
      if (entry === undefined) {
        throw new Error('夹具组合至少要有一个条目');
      }
      entry.blockId = 'ghost-block';
    });
    try {
      const registry = await createBlockRegistry(handle.source);
      expect(registry.ok).toBe(true);
      if (!registry.ok) return;
      expect(registry.value.listCompositions()).toEqual([]);
      expect(registry.value.diagnostics[0]?.params).toMatchObject({ reason: 'entry-unregistered' });
    } finally {
      await handle.cleanup();
    }
  });

  it('磁盘组合文件未登记进族：invalid_manifest / unregistered-file', async () => {
    const composition = validComposition();
    const handle = await setupFamily({
      blocks: [{ build: buildBlock() }],
      extraFiles: { [`compositions/${composition.id}.json`]: JSON.stringify(composition) },
    });
    try {
      const registry = await createBlockRegistry(handle.source);
      expect(registry.ok).toBe(true);
      if (!registry.ok) return;
      expect(registry.value.listCompositions()).toEqual([]);
      expect(registry.value.diagnostics[0]?.params).toMatchObject({ reason: 'unregistered-file' });
    } finally {
      await handle.cleanup();
    }
  });
});
