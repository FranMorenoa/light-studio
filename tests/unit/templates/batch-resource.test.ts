/**
 * W16 S2 批次 C：批量资源闭包、目录顺序与失败隔离的补充矩阵。
 *
 * 只覆盖既有测试没有的六个分支：
 * 1. 同一 block id 的 1.0.0 / 2.0.0 两个精确版本并存；
 * 2. 组合多 entry（跨块、跨版本）闭包与单组合隔离；
 * 3. 族两级字体的多字体闭包与块级 font-missing；
 * 4. listDir 反序输入下的确定性与正序一致（宿主契约承诺排序，此处模拟不守约输入）；
 * 5. 变体文件 statFile 返回 'other' 的 not-file 隔离；
 * 6. 缺文件块与摘要不符块并存时的失败隔离不污染。
 *
 * 纪律：只用内存 source 与夹具构造（block-helpers.ts），不读真实 apps 目录；
 * 发现实现问题只留最小失败用例，不改 packages 实现。
 */
import { describe, expect, it } from 'vitest';

import type { PageComposition } from '../../../packages/core-schema/src/index.js';

import {
  computeManifestDigest,
  createBlockRegistry,
  listBlocks,
  listCompositions,
  loadBlock,
  type ResourceSource,
} from '../../../packages/templates/src/index.js';
import {
  FAMILY_ID,
  buildBlock,
  encoder,
  setupFamily,
  sha256Hex,
  type FamilySetup,
  type MemoryResourceSource,
  type MutableFamilyManifest,
} from './block-helpers.js';

// ---- 组合夹具（形状复用 core-schema 的 PageCompositionSchema，不另造第二份）--------

const COMPOSITION_GOOD = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const COMPOSITION_ORPHAN = '01ARZ3NDEKTSV4RRFFQ69G5FAW';
const COMPOSITION_SORTED = '01ARZ3NDEKTSV4RRFFQ69G5FAX';

function compositionEntry(
  key: string,
  blockId: string,
  blockVersion: string,
): PageComposition['entries'][number] {
  return {
    key,
    blockId,
    blockVersion,
    variantId: 'default',
    params: {},
    bindingSlots: {},
  };
}

function makeComposition(id: string, entries: PageComposition['entries']): PageComposition {
  return {
    schemaVersion: 1,
    id,
    version: '1.0.0',
    styleFamilyId: FAMILY_ID,
    name: { 'zh-CN': '夹具组合', 'en-US': 'Fixture Composition' },
    preview: 'previews/composition.svg',
    pageKinds: ['home'],
    entries,
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };
}

function registerComposition(family: MutableFamilyManifest, composition: PageComposition): void {
  family.compositions.push({
    id: composition.id,
    version: composition.version,
    digest: computeManifestDigest(composition),
  });
}

// ---- source 代理：只改一个维度，其余原样转发 ---------------------------------------

class SourceProxy implements ResourceSource {
  readonly #inner: ResourceSource;

  constructor(inner: ResourceSource) {
    this.#inner = inner;
  }

  readFile(relativePath: string): Promise<Uint8Array | null> {
    return this.#inner.readFile(relativePath);
  }

  statFile(relativePath: string): Promise<'file' | 'directory' | 'other' | null> {
    return this.#inner.statFile(relativePath);
  }

  listDir(relativePath: string): Promise<string[] | null> {
    return this.#inner.listDir(relativePath);
  }

  realpath(relativePath: string): Promise<string | null> {
    return this.#inner.realpath(relativePath);
  }

  rootPath(): Promise<string> {
    return this.#inner.rootPath();
  }
}

/** 反序 listDir：模拟不守排序契约的输入，验证 registry 自己重排序后的结果不变。 */
class ReversedListDirSource extends SourceProxy {
  override listDir(relativePath: string): Promise<string[] | null> {
    return super
      .listDir(relativePath)
      .then((names) => (names === null ? null : [...names].reverse()));
  }
}

/** 指定路径 statFile 返回 'other'：非常规文件（目录占位、设备文件等）的隔离面。 */
class OtherStatSource extends SourceProxy {
  readonly #otherPath: string;

  constructor(inner: ResourceSource, otherPath: string) {
    super(inner);
    this.#otherPath = otherPath;
  }

  override statFile(relativePath: string): Promise<'file' | 'directory' | 'other' | null> {
    if (relativePath === this.#otherPath) {
      return Promise.resolve<'file' | 'directory' | 'other' | null>('other');
    }
    return super.statFile(relativePath);
  }
}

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

// ---- 1. 同一 block id 的多个精确版本并存 -------------------------------------------

describe('同一 block id 的多个精确版本并存', () => {
  it('两个版本目录都登记时各自可列可载；未登记版本按 not-registered 失败', async () => {
    const v1 = buildBlock({
      id: 'dual-block',
      version: '1.0.0',
      html: '<section class="dual-v1">版本一</section>',
    });
    const v2 = buildBlock({
      id: 'dual-block',
      version: '2.0.0',
      html: '<section class="dual-v2">版本二</section>',
    });
    await withFamily(
      setupFamily({ memory: true, blocks: [{ build: v1 }, { build: v2 }] }),
      async (handle) => {
        const listed = await listBlocks(handle.source);
        expect(listed.ok).toBe(true);
        if (!listed.ok) return;
        expect(listed.value).toEqual([
          { blockId: 'dual-block', version: '1.0.0', digest: v1.manifest.digest },
          { blockId: 'dual-block', version: '2.0.0', digest: v2.manifest.digest },
        ]);

        const first = await loadBlock(handle.source, { blockId: 'dual-block', version: '1.0.0' });
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        expect(first.value.manifest.version).toBe('1.0.0');
        expect(first.value.html).toContain('dual-v1');

        const second = await loadBlock(handle.source, {
          blockId: 'dual-block',
          version: '2.0.0',
        });
        expect(second.ok).toBe(true);
        if (!second.ok) return;
        expect(second.value.manifest.version).toBe('2.0.0');
        expect(second.value.html).toContain('dual-v2');

        const missing = await loadBlock(handle.source, {
          blockId: 'dual-block',
          version: '3.0.0',
        });
        expect(missing.ok).toBe(false);
        if (missing.ok) return;
        expect(missing.diagnostics[0]).toMatchObject({
          code: 'block.invalid_manifest',
          params: { blockId: 'dual-block', field: 'family.blocks', reason: 'not-registered' },
        });
      },
    );
  });
});

// ---- 2. 组合多 entry 闭包 ------------------------------------------------------------

describe('组合多 entry 闭包', () => {
  it('跨块跨版本的 entry 全部登记时组合列出；单个未登记 entry 只隔离该组合', async () => {
    const alphaV1 = buildBlock({ id: 'alpha-block', version: '1.0.0' });
    const alphaV2 = buildBlock({ id: 'alpha-block', version: '2.0.0' });
    const beta = buildBlock({ id: 'beta-block' });
    const good = makeComposition(COMPOSITION_GOOD, [
      compositionEntry('hero', 'alpha-block', '1.0.0'),
      compositionEntry('showcase', 'alpha-block', '2.0.0'),
      compositionEntry('cta', 'beta-block', '1.0.0'),
    ]);
    const orphan = makeComposition(COMPOSITION_ORPHAN, [
      compositionEntry('hero', 'beta-block', '1.0.0'),
      compositionEntry('ghost', 'ghost-block', '1.0.0'),
    ]);
    await withFamily(
      setupFamily({
        memory: true,
        blocks: [{ build: alphaV1 }, { build: alphaV2 }, { build: beta }],
        family: (family) => {
          registerComposition(family, good);
          registerComposition(family, orphan);
        },
        extraFiles: {
          [`compositions/${good.id}.json`]: JSON.stringify(good, null, 2),
          [`compositions/${orphan.id}.json`]: JSON.stringify(orphan, null, 2),
        },
      }),
      async (handle) => {
        const registry = await createBlockRegistry(handle.source);
        expect(registry.ok).toBe(true);
        if (!registry.ok) return;
        expect(
          registry.value.listBlocks().map((entry) => `${entry.blockId}@${entry.version}`),
        ).toEqual(['alpha-block@1.0.0', 'alpha-block@2.0.0', 'beta-block@1.0.0']);
        expect(registry.value.listCompositions()).toEqual([
          {
            compositionId: COMPOSITION_GOOD,
            version: '1.0.0',
            digest: computeManifestDigest(good),
          },
        ]);
        expect(registry.value.diagnostics).toHaveLength(1);
        expect(registry.value.diagnostics[0]).toMatchObject({
          code: 'block.invalid_manifest',
          params: { blockId: COMPOSITION_ORPHAN, field: 'entries', reason: 'entry-unregistered' },
        });

        const standalone = await listCompositions(handle.source);
        expect(standalone.ok).toBe(true);
        if (standalone.ok) {
          expect(standalone.value.map((entry) => entry.compositionId)).toEqual([COMPOSITION_GOOD]);
        }
      },
    );
  });
});

// ---- 3. 多字体闭包 ------------------------------------------------------------------

describe('多字体闭包', () => {
  it('族登记两个字体、块声明两个：加载成功并带出两份字体引用', async () => {
    const fontA = encoder.encode('FONT-A-BYTES');
    const fontB = encoder.encode('FONT-B-BYTES');
    await withFamily(
      setupFamily({
        memory: true,
        blocks: [
          {
            build: buildBlock(),
            mutate: (manifest) => {
              manifest.fonts = [{ id: 'font-a' }, { id: 'font-b' }];
            },
          },
        ],
        family: (family) => {
          family.fonts.push(
            {
              id: 'font-a',
              path: 'fonts/a.woff2',
              sha256: sha256Hex(fontA),
              bytes: fontA.byteLength,
              license: 'OFL-1.1',
            },
            {
              id: 'font-b',
              path: 'fonts/b.woff2',
              sha256: sha256Hex(fontB),
              bytes: fontB.byteLength,
              license: 'OFL-1.1',
            },
          );
        },
        extraFiles: { 'fonts/a.woff2': fontA, 'fonts/b.woff2': fontB },
      }),
      async (handle) => {
        const result = await loadBlock(handle.source, {
          blockId: 'fixture-block-1',
          version: '1.0.0',
        });
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.value.manifest.fonts).toEqual([{ id: 'font-a' }, { id: 'font-b' }]);
        expect(result.value.html).toContain('demo-plain');
      },
    );
  });

  it('族只登记其中一个字体：声明两者的块按 font-missing 隔离，单字体块不受影响', async () => {
    const fontA = encoder.encode('FONT-A-BYTES');
    const both = buildBlock({ id: 'both-fonts' });
    const single = buildBlock({ id: 'single-font' });
    await withFamily(
      setupFamily({
        memory: true,
        blocks: [
          {
            build: both,
            mutate: (manifest) => {
              manifest.fonts = [{ id: 'font-a' }, { id: 'font-b' }];
            },
          },
          {
            build: single,
            mutate: (manifest) => {
              manifest.fonts = [{ id: 'font-a' }];
            },
          },
        ],
        family: (family) => {
          family.fonts.push({
            id: 'font-a',
            path: 'fonts/a.woff2',
            sha256: sha256Hex(fontA),
            bytes: fontA.byteLength,
            license: 'OFL-1.1',
          });
        },
        extraFiles: { 'fonts/a.woff2': fontA },
      }),
      async (handle) => {
        const registry = await createBlockRegistry(handle.source);
        expect(registry.ok).toBe(true);
        if (!registry.ok) return;
        expect(registry.value.listBlocks().map((entry) => entry.blockId)).toEqual(['single-font']);
        expect(registry.value.diagnostics).toHaveLength(1);
        expect(registry.value.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { blockId: 'both-fonts', resource: 'font-b', reason: 'font-missing' },
        });

        const failed = await loadBlock(handle.source, {
          blockId: 'both-fonts',
          version: '1.0.0',
        });
        expect(failed.ok).toBe(false);
        if (failed.ok) return;
        expect(failed.diagnostics[0]?.params).toMatchObject({
          resource: 'font-b',
          reason: 'font-missing',
        });

        const loaded = await loadBlock(handle.source, {
          blockId: 'single-font',
          version: '1.0.0',
        });
        expect(loaded.ok).toBe(true);
      },
    );
  });
});

// ---- 4. 目录返回顺序无关性 ----------------------------------------------------------

describe('listDir 顺序无关性', () => {
  it('反序输入下 registry 的 list 与诊断与正序完全一致', async () => {
    const composition = makeComposition(COMPOSITION_SORTED, [
      compositionEntry('hero', 'alpha-block', '1.0.0'),
    ]);
    await withFamily(
      setupFamily({
        memory: true,
        blocks: [
          { build: buildBlock({ id: 'charlie-block' }) },
          { build: buildBlock({ id: 'alpha-block' }) },
          { build: buildBlock({ id: 'bravo-block' }) },
        ],
        family: (family) => {
          registerComposition(family, composition);
        },
        extraFiles: {
          [`compositions/${composition.id}.json`]: JSON.stringify(composition, null, 2),
          'compositions/aaa-unregistered.json': '{}',
          'compositions/zzz-unregistered.json': '{}',
        },
      }),
      async (handle) => {
        const memory = handle.source as MemoryResourceSource;
        memory.addFile('blocks/delta-block/1.0.0/block.json', '{}');
        memory.addFile('blocks/bravo-block/2.0.0/block.json', '{}');

        // 夹具自检：反序 source 的 listDir 确实是正序结果的逆序（否则本用例会空转）。
        const reversedSource = new ReversedListDirSource(handle.source);
        const plainNames = (await handle.source.listDir('blocks')) ?? [];
        expect(await reversedSource.listDir('blocks')).toEqual([...plainNames].reverse());

        const forward = await createBlockRegistry(handle.source);
        const reversed = await createBlockRegistry(reversedSource);
        expect(forward.ok).toBe(true);
        expect(reversed.ok).toBe(true);
        if (!forward.ok || !reversed.ok) return;

        expect(reversed.value.listBlocks()).toEqual(forward.value.listBlocks());
        expect(reversed.value.listCompositions()).toEqual(forward.value.listCompositions());
        expect(reversed.value.diagnostics).toEqual(forward.value.diagnostics);

        expect(
          forward.value.listBlocks().map((entry) => `${entry.blockId}@${entry.version}`),
        ).toEqual(['alpha-block@1.0.0', 'bravo-block@1.0.0', 'charlie-block@1.0.0']);
        expect(forward.value.listCompositions().map((entry) => entry.compositionId)).toEqual([
          COMPOSITION_SORTED,
        ]);
        expect(forward.value.diagnostics).toHaveLength(4);
        expect(
          forward.value.diagnostics.find((entry) => entry.params['blockId'] === 'delta-block'),
        ).toMatchObject({
          code: 'block.invalid_manifest',
          params: { blockId: 'delta-block', reason: 'unregistered-directory' },
        });
        expect(
          forward.value.diagnostics.find((entry) => entry.params['blockId'] === 'bravo-block'),
        ).toMatchObject({
          code: 'block.invalid_manifest',
          params: { blockId: 'bravo-block', reason: 'unregistered-directory' },
        });
        expect(
          forward.value.diagnostics.find((entry) => entry.params['blockId'] === 'aaa-unregistered'),
        ).toMatchObject({
          code: 'block.invalid_manifest',
          params: { blockId: 'aaa-unregistered', reason: 'unregistered-file' },
        });
        expect(
          forward.value.diagnostics.find((entry) => entry.params['blockId'] === 'zzz-unregistered'),
        ).toMatchObject({
          code: 'block.invalid_manifest',
          params: { blockId: 'zzz-unregistered', reason: 'unregistered-file' },
        });
      },
    );
  });
});

// ---- 5. statFile 返回 'other' -------------------------------------------------------

describe('statFile 返回 other', () => {
  it('变体文件是非常规文件时按 not-file 隔离该块，其他块正常', async () => {
    const good = buildBlock({ id: 'good-block' });
    const other = buildBlock({ id: 'other-block' });
    await withFamily(
      setupFamily({ memory: true, blocks: [{ build: good }, { build: other }] }),
      async (handle) => {
        const source = new OtherStatSource(handle.source, 'blocks/other-block/1.0.0/style.css');

        const registry = await createBlockRegistry(source);
        expect(registry.ok).toBe(true);
        if (!registry.ok) return;
        expect(registry.value.listBlocks().map((entry) => entry.blockId)).toEqual(['good-block']);
        expect(registry.value.diagnostics).toHaveLength(1);
        expect(registry.value.diagnostics[0]).toMatchObject({
          code: 'block.resource_invalid',
          params: { blockId: 'other-block', resource: 'style.css', reason: 'not-file' },
          target: { kind: 'artifact', id: 'blocks/other-block/1.0.0/block.json' },
        });

        const blocked = await loadBlock(source, { blockId: 'other-block', version: '1.0.0' });
        expect(blocked.ok).toBe(false);
        if (blocked.ok) return;
        expect(blocked.diagnostics[0]?.params).toMatchObject({
          resource: 'style.css',
          reason: 'not-file',
        });

        const loaded = await loadBlock(source, { blockId: 'good-block', version: '1.0.0' });
        expect(loaded.ok).toBe(true);
        if (loaded.ok) {
          expect(loaded.value.html).toContain('demo-plain');
        }
      },
    );
  });
});

// ---- 6. 失败隔离不污染 --------------------------------------------------------------

describe('失败隔离不污染', () => {
  it('缺文件块与摘要不符块并存时，多个好块全部可载，坏块只产生自身诊断', async () => {
    const goodA = buildBlock({ id: 'good-a', html: '<section class="good-a">A</section>' });
    const goodB = buildBlock({ id: 'good-b', script: 'export const ok = true;\n' });
    const goodC = buildBlock({ id: 'good-c' });
    const missingFile = buildBlock({ id: 'bad-missing' });
    // 只从待写入的文件表里拿掉声明文件，清单仍声明它：加载期按 missing 失败。
    delete missingFile.files['style.css'];
    const digestBad = buildBlock({ id: 'bad-digest' });
    await withFamily(
      setupFamily({
        memory: true,
        blocks: [
          { build: goodA },
          { build: goodB },
          { build: goodC },
          { build: missingFile },
          { build: digestBad, familyDigest: 'f'.repeat(64) },
        ],
      }),
      async (handle) => {
        const registry = await createBlockRegistry(handle.source);
        expect(registry.ok).toBe(true);
        if (!registry.ok) return;

        expect(registry.value.listBlocks().map((entry) => entry.blockId)).toEqual([
          'good-a',
          'good-b',
          'good-c',
        ]);
        expect(registry.value.diagnostics).toHaveLength(2);
        expect(
          registry.value.diagnostics.find((entry) => entry.params['blockId'] === 'bad-missing'),
        ).toMatchObject({
          code: 'block.resource_invalid',
          params: { blockId: 'bad-missing', resource: 'style.css', reason: 'missing' },
        });
        expect(
          registry.value.diagnostics.find((entry) => entry.params['blockId'] === 'bad-digest'),
        ).toMatchObject({
          code: 'block.invalid_manifest',
          params: { blockId: 'bad-digest', field: 'digest', reason: 'digest-mismatch' },
        });

        for (const blockId of ['good-a', 'good-b', 'good-c']) {
          const loaded = await loadBlock(handle.source, { blockId, version: '1.0.0' });
          expect(loaded.ok).toBe(true);
        }
        const loadedA = await loadBlock(handle.source, { blockId: 'good-a', version: '1.0.0' });
        if (loadedA.ok) {
          expect(loadedA.value.html).toContain('good-a');
        }
      },
    );
  });
});
