/**
 * 来源与准入边界：provenance 状态与族登记共同决定准入；
 * 原始档案（design-exports）不在生产读取面；不伪造许可与适配证据。
 */
import { describe, expect, it } from 'vitest';

import { loadBlock, loadStyleFamily } from '../../../packages/templates/src/index.js';
import { buildBlock, fixtureText, setupFamily } from './block-helpers.js';

describe('来源与准入边界', () => {
  it('provenance.status=approved 且族登记才准入；缺一即隔离', async () => {
    const quarantined = buildBlock({ id: 'quarantined-block' });
    const handle = await setupFamily({
      blocks: [
        {
          build: quarantined,
          mutate: (m) => {
            m.provenance.status = 'quarantined';
          },
          // 族清单仍不含它（准入归族清单，provenance 只是证据）。
          omitFromFamily: true,
        },
      ],
    });
    try {
      const registry = await import('../../../packages/templates/src/index.js').then((m) =>
        m.createBlockRegistry(handle.source),
      );
      expect(registry.ok).toBe(true);
      if (!registry.ok) return;
      expect(registry.value.listBlocks()).toEqual([]);
      const load = await loadBlock(handle.source, {
        blockId: 'quarantined-block',
        version: '1.0.0',
      });
      expect(load.ok).toBe(false);
    } finally {
      await handle.cleanup();
    }
  });

  it('许可状态 unknown 的块不因目录存在而准入', async () => {
    const externalFontHtml = await fixtureText('external-font', 'index.html');
    const externalFontCss = await fixtureText('external-font', 'style.css');
    const pending = buildBlock({
      id: 'external-font-block',
      html: externalFontHtml,
      css: externalFontCss,
    });
    const handle = await setupFamily({
      blocks: [
        {
          build: pending,
          mutate: (m) => {
            m.provenance.license = { status: 'unknown' };
            m.provenance.status = 'quarantined';
          },
          omitFromFamily: true,
        },
      ],
    });
    try {
      const load = await loadBlock(handle.source, {
        blockId: 'external-font-block',
        version: '1.0.0',
      });
      expect(load.ok).toBe(false);
      if (load.ok) return;
      expect(load.diagnostics[0]?.params).toMatchObject({ reason: 'not-registered' });
    } finally {
      await handle.cleanup();
    }
  });

  it('适配证据字段缺席合法；出现时必须是精确版本与摘要', async () => {
    const withAdapted = buildBlock({ id: 'adapted-block' });
    const handle = await setupFamily({
      blocks: [
        {
          build: withAdapted,
          mutate: (m) => {
            m.provenance.adapted = { adapterVersion: '1.0.0', digest: 'a'.repeat(64) };
          },
        },
      ],
    });
    try {
      const load = await loadBlock(handle.source, { blockId: 'adapted-block', version: '1.0.0' });
      expect(load.ok).toBe(true);
    } finally {
      await handle.cleanup();
    }

    const badAdapter = await setupFamily({
      blocks: [
        {
          build: buildBlock({ id: 'bad-adapter' }),
          mutate: (m) => {
            m.provenance.adapted = { adapterVersion: 'latest', digest: 'a'.repeat(64) };
          },
        },
      ],
    });
    try {
      const entry = badAdapter.family.blocks[0];
      expect(entry).toBeDefined();
      if (entry === undefined) {
        throw new Error('夹具未登记目标块');
      }
      const load = await loadBlock(badAdapter.source, {
        blockId: entry.id,
        version: entry.version,
      });
      expect(load.ok).toBe(false);
      if (load.ok) return;
      expect(load.diagnostics[0]?.params).toMatchObject({ reason: 'schema' });
    } finally {
      await badAdapter.cleanup();
    }
  });

  it('原始档案目录不是族根：loadStyleFamily 拒绝（design-exports 不在生产读取面）', async () => {
    // 用 design-exports 的形状（只有 block 文件与 block.json，没有 family.json）当 source root。
    const handle = await setupFamily({ blocks: [{ build: buildBlock() }], rawFamily: null });
    try {
      const result = await loadStyleFamily(handle.source);
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.diagnostics[0]?.params).toMatchObject({ reason: 'family-json-missing' });
    } finally {
      await handle.cleanup();
    }
  });

  it('provenance 不写入伪造的确认记录：reviewedBy/At 只有真实确认才填', async () => {
    const block = buildBlock({ id: 'evidence-block' });
    const handle = await setupFamily({ blocks: [{ build: block }] });
    try {
      const load = await loadBlock(handle.source, { blockId: 'evidence-block', version: '1.0.0' });
      expect(load.ok).toBe(true);
      if (!load.ok) return;
      expect(load.value.manifest.provenance.reviewedBy).toBeUndefined();
      expect(load.value.manifest.provenance.reviewedAt).toBeUndefined();
    } finally {
      await handle.cleanup();
    }
  });
});
