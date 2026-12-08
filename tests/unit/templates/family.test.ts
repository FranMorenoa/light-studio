/**
 * `loadStyleFamily` / `computeManifestDigest` / `planFamilySnapshotInstall`：
 * 族清单校验矩阵、规范化摘要与精确版本快照计划。
 */
import { rm } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import {
  BLOCK_RESOURCE_MANIFEST_VERSION,
  BLOCK_RESOURCE_RENDER_CONTRACT_VERSION,
  computeManifestDigest,
  loadStyleFamily,
  planFamilySnapshotInstall,
} from '../../../packages/templates/src/index.js';
import {
  FAMILY_ID,
  FAMILY_VERSION,
  buildBlock,
  setupFamily,
  sha256Hex,
  validFamilyManifest,
  type FamilySetup,
} from './block-helpers.js';

const fontBytes = new TextEncoder().encode('font-bytes');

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

describe('loadStyleFamily', () => {
  it('加载结构合法的族清单并复核自述摘要（兼容 v3 与 v4）', async () => {
    await withFamily(setupFamily({ blocks: [{ build: buildBlock() }] }), async (handle) => {
      const result = await loadStyleFamily(handle.source);
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(result.value.id).toBe(FAMILY_ID);
      expect(result.value.version).toBe(FAMILY_VERSION);
      expect(result.value.manifestVersion).toBe(BLOCK_RESOURCE_MANIFEST_VERSION);
      expect(result.value.renderContractVersion).toBe(3);
      expect(result.value.digest).toBe(computeManifestDigest(result.value));
    });

    await withFamily(
      setupFamily({
        family: (m) => {
          m.renderContractVersion = BLOCK_RESOURCE_RENDER_CONTRACT_VERSION;
        },
        blocks: [{ build: buildBlock() }],
      }),
      async (handle) => {
        const result = await loadStyleFamily(handle.source);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.renderContractVersion).toBe(BLOCK_RESOURCE_RENDER_CONTRACT_VERSION);
        expect(result.value.digest).toBe(computeManifestDigest(result.value));
      },
    );
  });

  it('family.json 缺失：invalid_manifest / family-json-missing', async () => {
    await withFamily(setupFamily({ rawFamily: null }), async (handle) => {
      const result = await loadStyleFamily(handle.source);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.diagnostics[0]).toMatchObject({
        code: 'block.invalid_manifest',
        severity: 'error',
        params: { reason: 'family-json-missing' },
        target: { kind: 'artifact', id: 'family.json' },
      });
    });
  });

  it('family.json 不是合法 JSON：invalid_manifest / family-json-parse', async () => {
    await withFamily(setupFamily({ rawFamily: '{ not json' }), async (handle) => {
      const result = await loadStyleFamily(handle.source);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'family-json-parse' });
    });
  });

  it('manifestVersion 不是 1：version_unsupported', async () => {
    await withFamily(
      setupFamily({
        family: (m) => {
          m.manifestVersion = 2 as unknown as 1;
        },
      }),
      async (handle) => {
        const result = await loadStyleFamily(handle.source);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.version_unsupported',
          params: { blockId: FAMILY_ID, found: 2, supported: 1 },
        });
      },
    );
  });

  it('renderContractVersion 不是 3 或 4：version_unsupported', async () => {
    await withFamily(
      setupFamily({
        family: (m) => {
          m.renderContractVersion = 2 as unknown as 4;
        },
      }),
      async (handle) => {
        const result = await loadStyleFamily(handle.source);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.version_unsupported',
          params: { found: 2, supported: BLOCK_RESOURCE_RENDER_CONTRACT_VERSION },
        });
      },
    );
  });

  it('schema 违例（缺 name）：invalid_manifest / schema', async () => {
    await withFamily(
      setupFamily({
        family: (m) => {
          delete (m as unknown as Record<string, unknown>).name;
        },
      }),
      async (handle) => {
        const result = await loadStyleFamily(handle.source);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.invalid_manifest',
          params: { reason: 'schema' },
        });
      },
    );
  });

  it('digest 与内容不符：invalid_manifest / digest-mismatch', async () => {
    await withFamily(
      setupFamily({
        family: (m) => {
          m.name = { 'zh-CN': '改过的名字' };
        },
        familyDigest: '0'.repeat(64),
      }),
      async (handle) => {
        const result = await loadStyleFamily(handle.source);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'digest-mismatch' });
      },
    );
  });

  it('字体文件缺失：resource_invalid / missing', async () => {
    await withFamily(
      setupFamily({
        family: (m) => {
          m.fonts.push({
            id: 'demo-font',
            path: 'fonts/demo.woff2',
            sha256: sha256Hex(fontBytes),
            bytes: fontBytes.byteLength,
            license: 'OFL-1.1',
          });
        },
      }),
      async (handle) => {
        const result = await loadStyleFamily(handle.source);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { resource: 'fonts/demo.woff2', reason: 'missing' },
        });
      },
    );
  });

  it('字体摘要不符：resource_invalid / sha256', async () => {
    await withFamily(
      setupFamily({
        family: (m) => {
          m.fonts.push({
            id: 'demo-font',
            path: 'fonts/demo.woff2',
            sha256: sha256Hex(fontBytes),
            bytes: fontBytes.byteLength,
            license: 'OFL-1.1',
          });
        },
        // 等长不同内容：字节校验通过、摘要不符（先 bytes 后 sha256 的顺序才有意义）。
        extraFiles: { 'fonts/demo.woff2': 'font-byt3s' },
      }),
      async (handle) => {
        const result = await loadStyleFamily(handle.source);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]?.params).toMatchObject({
          resource: 'fonts/demo.woff2',
          reason: 'sha256',
        });
      },
    );
  });

  it('字体路径越界（..）：resource_invalid / invalid-path', async () => {
    await withFamily(
      setupFamily({
        family: (m) => {
          m.fonts.push({
            id: 'demo-font',
            path: '../evil.woff2',
            sha256: sha256Hex(fontBytes),
            bytes: fontBytes.byteLength,
            license: 'unknown',
          });
        },
      }),
      async (handle) => {
        const result = await loadStyleFamily(handle.source);
        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.diagnostics[0]?.params).toMatchObject({
          resource: '../evil.woff2',
          reason: 'invalid-path',
        });
      },
    );
  });

  it('内存 source 与磁盘 source 结果一致', async () => {
    const disk = await setupFamily({ blocks: [{ build: buildBlock() }] });
    const memory = await setupFamily({ blocks: [{ build: buildBlock() }], memory: true });
    try {
      const fromDisk = await loadStyleFamily(disk.source);
      const fromMemory = await loadStyleFamily(memory.source);
      expect(fromDisk.ok).toBe(true);
      expect(fromMemory.ok).toBe(true);
      if (fromDisk.ok && fromMemory.ok) {
        expect(computeManifestDigest(fromDisk.value)).toBe(computeManifestDigest(fromMemory.value));
      }
    } finally {
      await disk.cleanup();
      await memory.cleanup();
    }
  });
});

describe('computeManifestDigest', () => {
  it('排除 digest 字段：键序不影响结果', () => {
    const base = validFamilyManifest();
    base.digest = '0'.repeat(64);
    base.blocks.push({ id: 'a', version: '1.0.0', digest: '1'.repeat(64) });
    const reordered = {
      digest: base.digest,
      provenance: base.provenance,
      fonts: base.fonts,
      compositions: base.compositions,
      blocks: base.blocks,
      tokens: base.tokens,
      name: base.name,
      version: base.version,
      id: base.id,
      renderContractVersion: base.renderContractVersion,
      manifestVersion: base.manifestVersion,
    };
    expect(computeManifestDigest(reordered)).toBe(computeManifestDigest(base));
  });

  it('内容变化则摘要变化', () => {
    const left = validFamilyManifest();
    const right = validFamilyManifest();
    right.version = '1.0.1';
    expect(computeManifestDigest(left)).not.toBe(computeManifestDigest(right));
  });
});

describe('planFamilySnapshotInstall', () => {
  it('按精确版本生成确定性写入计划（族 + 块 + 字体）', async () => {
    const block = buildBlock({ id: 'plain-block' });
    const scripted = buildBlock({ id: 'script-block', script: 'export const x = 1;\n' });
    await withFamily(
      setupFamily({
        blocks: [{ build: block }, { build: scripted }],
        family: (m) => {
          m.fonts.push({
            id: 'demo-font',
            path: 'fonts/demo.woff2',
            sha256: sha256Hex(fontBytes),
            bytes: fontBytes.byteLength,
            license: 'OFL-1.1',
          });
        },
        extraFiles: { 'fonts/demo.woff2': 'font-bytes' },
      }),
      async (handle) => {
        const plan = await planFamilySnapshotInstall(handle.source, {
          familyId: FAMILY_ID,
          version: FAMILY_VERSION,
          targetPrefix: 'installed/demo-family/1.0.0',
        });
        expect(plan.ok).toBe(true);
        if (!plan.ok) return;
        const paths = plan.value.files.map((file) => file.path);
        expect(paths[0]).toBe('installed/demo-family/1.0.0/family.json');
        expect(paths).toContain('installed/demo-family/1.0.0/blocks/plain-block/1.0.0/block.json');
        expect(paths).toContain('installed/demo-family/1.0.0/blocks/script-block/1.0.0/script.mjs');
        expect(paths).toContain('installed/demo-family/1.0.0/fonts/demo.woff2');
        // family.json 之外的部分按路径字典序。
        expect([...paths.slice(1)].sort((left, right) => (left < right ? -1 : 1))).toEqual(
          paths.slice(1),
        );
        for (const file of plan.value.files) {
          expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
        }
      },
    );
  });

  it('familyId 或 version 与磁盘族不符：invalid_manifest', async () => {
    await withFamily(setupFamily({}), async (handle) => {
      const mismatched = await planFamilySnapshotInstall(handle.source, {
        familyId: 'other-family',
        version: FAMILY_VERSION,
        targetPrefix: 'installed/other',
      });
      expect(mismatched.ok).toBe(false);
      if (!mismatched.ok) {
        expect(mismatched.diagnostics[0]?.code).toBe('block.invalid_manifest');
      }
    });
  });

  it('计划内资源缺失：resource_invalid，不出计划', async () => {
    const block = buildBlock({ id: 'plain-block' });
    await withFamily(setupFamily({ blocks: [{ build: block }] }), async (handle) => {
      await rm(`${handle.root}/blocks/plain-block/1.0.0/style.css`);
      const plan = await planFamilySnapshotInstall(handle.source, {
        familyId: FAMILY_ID,
        version: FAMILY_VERSION,
        targetPrefix: 'installed/demo-family/1.0.0',
      });
      expect(plan.ok).toBe(false);
      if (!plan.ok) {
        expect(plan.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { reason: 'missing' },
        });
      }
    });
  });
});
