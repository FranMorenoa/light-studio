/**
 * W16 S7 P5 批量派生测试：101 块重扫分类保持 + 85 块派生完整性 + 物化确定性。
 *
 * 默认运行（无 `W16_S7_P5_WRITE=1`）：内存派生并与已物化产物逐 bytes 比对；物化产物
 * 缺失时提示先跑物化命令（不自行写盘，保持测试只读语义）。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { KNOWN_ICON_TOKENS } from '../../../packages/templates/src/icon-geometry.js';
import {
  ADAPTED_ROOT,
  DERIVED_ROOT,
  REPO_ROOT,
  deriveAllBlocks,
  materialize,
  scanAdaptedBlocks,
  sha256Hex,
} from './block-derivation-batch.js';

const WRITE = process.env.W16_S7_P5_WRITE === '1';

/** 三类板块的名单（物化预览分组用），由盘面 adaptation.json 归集。 */
function collectCategories(): Record<string, string[]> {
  const categories: Record<string, string[]> = {};
  const root = join(REPO_ROOT, ADAPTED_ROOT);
  for (const name of readdirSync(root)) {
    const adaptation = join(root, name, 'adaptation.json');
    if (!existsSync(adaptation)) continue;
    const meta = JSON.parse(readFileSync(adaptation, 'utf8')) as { category?: string };
    const category = meta.category ?? 'unknown';
    (categories[category] ??= []).push(name);
  }
  for (const list of Object.values(categories)) list.sort();
  return categories;
}

describe('W16 S7 P5 批量派生', () => {
  it('101 块重扫保持 85 adapted / 16 rejected 分类', () => {
    const scan = scanAdaptedBlocks();
    expect(scan).toHaveLength(101);
    expect(scan.filter((entry) => entry.status === 'adapted')).toHaveLength(85);
    expect(scan.filter((entry) => entry.status !== 'adapted')).toHaveLength(16);
  });

  it('85 块全部派生成功；图标与字体总量与独立盘点一致', () => {
    const { manifest } = deriveAllBlocks();
    expect(manifest.adaptedCount).toBe(85);
    expect(manifest.rejectedCount).toBe(16);
    // 独立盘点（2026-11-17 grep 口径）：51 个 HTML 用图标字体类、18 个不同 token。
    expect(manifest.totals.htmlFilesWithIcons).toBe(51);
    expect(manifest.totals.distinctTokens).toEqual([...KNOWN_ICON_TOKENS]);
    // 字体替换总量 = 盘面 grep 口径 283 + 26 + 16 + 2 = 327 处 Space Grotesk 声明。
    expect(manifest.totals.fontReplacements).toBe(327);
    expect(manifest.totals.iconElements).toBeGreaterThan(0);
    // 每块派生摘要可复核：有图标 → HTML 必变；有字体替换 → CSS 必变。
    for (const record of manifest.blocks) {
      for (const kind of ['html', 'css'] as const) {
        expect(record.sourceSha256[kind]).toMatch(/^[0-9a-f]{64}$/u);
        expect(record.derivedSha256[kind]).toMatch(/^[0-9a-f]{64}$/u);
      }
      if (record.icons.elementCount > 0) {
        expect(record.derivedSha256.html).not.toBe(record.sourceSha256.html);
      }
      if (record.fonts.replacementCount > 0) {
        expect(record.derivedSha256.css).not.toBe(record.sourceSha256.css);
      }
    }
    // 全 85 块至少有一类替换发生在 CSS（字体栈替换总量来自 CSS）。
    expect(manifest.blocks.every((record) => record.fonts.replacementCount > 0)).toBe(true);
  });

  it('派生确定性：两次派生全部逐 bytes 一致', () => {
    const first = deriveAllBlocks();
    const second = deriveAllBlocks();
    expect(JSON.stringify(first.manifest)).toBe(JSON.stringify(second.manifest));
    expect(first.records.map((record) => record.derivedSha256)).toEqual(
      second.records.map((record) => record.derivedSha256),
    );
  });

  it('未派生的 16 个拒收块在清单里有状态且无派生产物', () => {
    const { manifest } = deriveAllBlocks();
    expect(manifest.rejected).toHaveLength(16);
    const rejectedIds = new Set(manifest.rejected.map((entry) => entry.blockId));
    expect(manifest.blocks.every((record) => !rejectedIds.has(record.blockId))).toBe(true);
    for (const entry of manifest.rejected) {
      expect(existsSync(join(REPO_ROOT, DERIVED_ROOT, entry.blockId))).toBe(false);
    }
  });

  const hasMaterializedDerived = existsSync(join(REPO_ROOT, DERIVED_ROOT, 'manifest.json'));

  it.skipIf(!WRITE && !hasMaterializedDerived)(
    WRITE
      ? '物化：85 块派生产物 + 清单 + 预览壳页写入 review-assets'
      : '物化产物与重新派生逐 bytes 一致（默认只读复核）',
    () => {
      const { manifest, derived } = deriveAllBlocks();
      const derivedMap = new Map(derived.map((value) => [value.blockId, value]));
      const root = join(REPO_ROOT, DERIVED_ROOT);
      if (WRITE) {
        const { files } = materialize(manifest, derivedMap, collectCategories());
        expect(files).toBe(85 * 4 + 2);
      } else {
        if (!existsSync(join(root, 'manifest.json'))) {
          throw new Error(
            `物化产物缺失：先运行 W16_S7_P5_WRITE=1 的本测试（见 docs/dev/w16-s7-p5-local-media-fonts-plan.md §5 A3）`,
          );
        }
      }
      // 物化产物逐 bytes 比对（两种模式下都执行；写模式下证明刚写的盘面就是内存派生）。
      const diskManifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8')) as unknown;
      expect(diskManifest).toEqual(manifest);
      for (const record of manifest.blocks) {
        const blockDir = join(root, record.blockId);
        for (const kind of ['html', 'css'] as const) {
          const bytes = statSync(
            join(blockDir, `${kind === 'html' ? 'index.html' : 'style.css'}`),
          ).size;
          expect(bytes).toBe(record.derivedBytes[kind]);
          const text = readFileSync(
            join(blockDir, kind === 'html' ? 'index.html' : 'style.css'),
            'utf8',
          );
          expect(sha256Hex(text)).toBe(record.derivedSha256[kind]);
        }
        expect(existsSync(join(blockDir, 'derivation.json'))).toBe(true);
        expect(existsSync(join(root, 'preview', `${record.blockId}.html`))).toBe(true);
      }
      expect(existsSync(join(root, 'review-index.html'))).toBe(true);
    },
  );
});
