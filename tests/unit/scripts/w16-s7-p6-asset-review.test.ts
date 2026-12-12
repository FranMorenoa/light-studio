/**
 * W16 S7 P6 全量资产审阅交叉索引与审阅页生成器的单测。
 *
 * 全部断言直接落在真实仓库文件与真实生成产物上（零 mock、零夹具替身）：
 *   - 101 唯一 / 85+16 / 54+32+22 计数与 P4、P5 权威清单一致；
 *   - 四级指纹（归档→草稿→适配→派生）在本测试内独立重算，不信任生成器的自报；
 *   - 拒收项没有适配/派生物、没有伪造预览入口；
 *   - 产物无机器绝对路径、无远程 URL、无字体引用；
 *   - 生成确定性（两次构建逐字节一致）与幂等（重复写盘一致、外来文件拒绝覆盖）。
 *
 * 运行：`pnpm exec vitest run tests/unit/scripts/w16-s7-p6-asset-review.test.ts`
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { beforeAll, describe, expect, test } from 'vitest';

import {
  BATCH_DATE,
  DEFAULT_OUT_DIR,
  buildReviewIndex,
  canonicalJson,
  classifyOriginalPreview,
  computeManifestDigest,
  computeOutputs,
  renderHtml,
  verifyOutputs,
  writeOutputs,
} from '../../../scripts/w16-s7-p6-asset-review.mjs';
import type { ReviewIndex, ReviewOutput } from '../../../scripts/w16-s7-p6-asset-review.d.mts';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

function sha256Of(rel: string): string {
  return createHash('sha256')
    .update(readFileSync(join(REPO_ROOT, ...rel.split('/'))))
    .digest('hex');
}

function readRepoJson<T>(rel: string): T {
  return JSON.parse(readFileSync(join(REPO_ROOT, ...rel.split('/')), 'utf8')) as T;
}

/** 独立复算用到的最小输入形状（只声明测试关心的字段）。 */
interface P4MatrixShape {
  totals: { blocks: number; adapted: number; rejected: number };
  blocks: { blockId: string }[];
  productionAdmissionFacts: { registry: { sha256: string } };
}
interface InventoryShape {
  pngCount: number;
  sidecarCount: number;
  entries: { name: string }[];
}
interface SelectionShape {
  selected: { name: string; derivedSha256: string }[];
  notSelected: { name: string; status: string }[];
}
interface AssetsShape {
  id: string;
  sha256: string;
}
interface P5ManifestShape {
  derivationVersion: string;
  adaptedCount: number;
  rejectedCount: number;
  blocks: {
    blockId: string;
    sourceSha256: { html: string; css: string };
    derivedSha256: { html: string; css: string };
  }[];
}
interface DraftShape {
  digest: string;
}
interface DerivationShape {
  purpose: string;
  fontSourceStatus: string;
  sourceSha256: { html: string; css: string };
  derivedSha256: { html: string; css: string };
}

function makeTempDir(label: string): string {
  const dir = join(tmpdirForTest(), `psb-p6-ut-${label}-${process.pid}-${String(Date.now())}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

function tmpdirForTest(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'tests', '.tmp');
}

const P5_MANIFEST = join(
  REPO_ROOT,
  'apps',
  'site-runtime',
  'review-assets',
  'system-fonts',
  'manifest.json',
);
const HAS_REVIEW_ASSETS = existsSync(P5_MANIFEST) && existsSync(DEFAULT_OUT_DIR);

let built!: ReturnType<typeof buildReviewIndex>;
let index!: ReviewIndex;
let outputs!: readonly ReviewOutput[];
let html!: string;
let jsonText!: string;

describe.skipIf(!HAS_REVIEW_ASSETS)('W16 S7 P6（本地 review-assets 归档存在时运行）', () => {
  beforeAll(() => {
    built = buildReviewIndex();
    index = built.index;
    outputs = computeOutputs(index);
    html = renderHtml(index);
    jsonText = `${JSON.stringify(index, null, 2)}\n`;
  });

  describe('W16 S7 P6 交叉索引：计数与唯一性', () => {
    test('101 项唯一；85 adapted / 16 rejected 与 P4 权威 totals 一致', () => {
      const p4 = readRepoJson<P4MatrixShape>('docs/dev/w16-s7-p4-provenance-audit-matrix.json');
      expect(index.totals.blocks).toBe(101);
      expect(index.totals.adapted).toBe(85);
      expect(index.totals.rejected).toBe(16);
      expect(p4.totals).toMatchObject({ blocks: 101, adapted: 85, rejected: 16 });
      const ids = index.blocks.map((block) => block.blockId);
      expect(new Set(ids).size).toBe(101);
      expect(new Set(ids)).toEqual(new Set(p4.blocks.map((block) => block.blockId)));
    });

    test('拒收原因 15 html-reference + 1 selector-global', () => {
      const rejected = index.blocks.filter((block) => block.status === 'rejected');
      expect(
        rejected.filter((block) => block.rejection?.reasons.includes('html-reference')),
      ).toHaveLength(15);
      expect(
        rejected.filter((block) => block.rejection?.reasons.includes('selector-global')),
      ).toHaveLength(1);
    });

    test('54 张来源图、32 张入选、22 张未选（未选全带状态）', () => {
      const inventory = readRepoJson<InventoryShape>(
        'examples/local-photo-site/manifest/source-inventory.json',
      );
      const selection = readRepoJson<SelectionShape>(
        'examples/local-photo-site/manifest/selection.json',
      );
      expect(index.totals.images).toBe(54);
      expect(inventory.entries).toHaveLength(54);
      expect(inventory.pngCount).toBe(54);
      expect(inventory.sidecarCount).toBe(54);
      expect(index.totals.selected).toBe(32);
      expect(index.totals.notSelected).toBe(22);
      expect(selection.selected).toHaveLength(32);
      expect(selection.notSelected).toHaveLength(22);
      const names = new Set(inventory.entries.map((entry) => entry.name));
      for (const image of index.images.selected) expect(names.has(image.name)).toBe(true);
      for (const image of index.images.notSelected)
        expect(image.status.startsWith('not-selected:')).toBe(true);
    });

    test('registry 快照保持 quarantined / 0/0/0，且 SHA 与 P4 记录一致', () => {
      expect(index.registry.provenanceStatus).toBe('quarantined');
      expect(index.registry.blocks).toBe(0);
      expect(index.registry.compositions).toBe(0);
      expect(index.registry.fonts).toBe(0);
      const p4Registry = readRepoJson<P4MatrixShape>(
        'docs/dev/w16-s7-p4-provenance-audit-matrix.json',
      ).productionAdmissionFacts.registry;
      expect(index.registry.sha256).toBe(p4Registry.sha256);
      expect(sha256Of('apps/site-runtime/style-families/black-gold/family.json')).toBe(
        p4Registry.sha256,
      );
    });

    test('生成器校验自报为零失败（且校验总量在千级，防退化为空转）', () => {
      expect(built.checks.failures).toEqual([]);
      expect(built.checks.passedCount).toBe(built.checks.list.length);
      expect(index.verification.checksFailed).toBe(0);
      expect(index.verification.checksTotal).toBeGreaterThan(1000);
    });
  });

  describe('W16 S7 P6 交叉索引：指纹独立复算（不信任生成器自报）', () => {
    test('101/101 归档 HTML/CSS SHA、草稿 digest 本测试内重算一致', () => {
      for (const block of index.blocks) {
        expect(sha256Of(`${block.source.archive}/index.html`), `${block.blockId} html`).toBe(
          block.shas.archiveHtml,
        );
        expect(sha256Of(`${block.source.archive}/style.css`), `${block.blockId} css`).toBe(
          block.shas.archiveCss,
        );
        const draft = readRepoJson<DraftShape>(block.source.draft);
        expect(computeManifestDigest(draft), `${block.blockId} digest`).toBe(
          block.shas.draftDigest,
        );
        expect(draft.digest, `${block.blockId} 草稿自记 digest`).toBe(block.shas.draftDigest);
        expect(canonicalJson({ a: 1 })).toBe('{"a":1}');
      }
    });

    test('85/85 适配稿与派生稿 SHA 本测试内重算一致，且与 P5 派生记录对上', () => {
      const p5 = readRepoJson<P5ManifestShape>(
        'apps/site-runtime/review-assets/system-fonts/manifest.json',
      );
      const p5ByBlock = new Map(p5.blocks.map((block) => [block.blockId, block]));
      const adapted = index.blocks.filter((block) => block.status === 'adapted');
      expect(adapted).toHaveLength(85);
      for (const block of adapted) {
        const adaptedDir = block.source.adaptedDir;
        expect(adaptedDir, `${block.blockId} 有适配目录`).toBeTruthy();
        expect(sha256Of(`${adaptedDir}/index.html`), `${block.blockId} 适配 html`).toBe(
          block.shas.adaptedHtml,
        );
        expect(sha256Of(`${adaptedDir}/style.css`), `${block.blockId} 适配 css`).toBe(
          block.shas.adaptedCss,
        );
        const derivedDir = `apps/site-runtime/review-assets/system-fonts/${block.blockId}`;
        expect(sha256Of(`${derivedDir}/index.html`), `${block.blockId} 派生 html`).toBe(
          block.shas.derivedHtml,
        );
        expect(sha256Of(`${derivedDir}/style.css`), `${block.blockId} 派生 css`).toBe(
          block.shas.derivedCss,
        );
        const p5Entry = p5ByBlock.get(block.blockId);
        expect(p5Entry, `${block.blockId} 在 P5 manifest`).toBeTruthy();
        expect(p5Entry?.sourceSha256.html).toBe(block.shas.adaptedHtml);
        expect(p5Entry?.derivedSha256.css).toBe(block.shas.derivedCss);
        const derivation = readRepoJson<DerivationShape>(`${derivedDir}/derivation.json`);
        expect(derivation.purpose).toBe('review');
        expect(derivation.fontSourceStatus).toBe('user-approved-system-substitution');
        expect(derivation.sourceSha256.html).toBe(block.shas.adaptedHtml);
        expect(derivation.derivedSha256.css).toBe(block.shas.derivedCss);
        const previewRel = `apps/site-runtime/review-assets/system-fonts/preview/${block.blockId}.html`;
        expect(block.previews.derivedPreviewPage).toBe(previewRel);
        expect(sha256Of(previewRel)).toBe(block.shas.derivedPreviewPage);
      }
    });

    test('32 张入选图：盘上 WebP SHA = 入选记录 = 示例项目 assets.json，副本逐字节一致', () => {
      const assets = readRepoJson<AssetsShape[]>(
        'examples/local-photo-site/site-project/content/assets.json',
      );
      const assetsBySha = new Map(assets.map((asset) => [asset.sha256, asset]));
      expect(assets).toHaveLength(32);
      for (const image of index.images.selected) {
        const original = `examples/local-photo-site/site-project/assets/originals/${image.derivedSha256}.webp`;
        expect(existsSync(join(REPO_ROOT, ...original.split('/'))), image.name).toBe(true);
        expect(sha256Of(original), image.name).toBe(image.derivedSha256);
        expect(assetsBySha.has(image.derivedSha256), image.name).toBe(true);
        const copy = outputs.find((output) => output.rel === image.sampleImage);
        expect(copy, image.sampleImage).toBeTruthy();
        expect(copy!.bytes.equals(readFileSync(join(REPO_ROOT, ...original.split('/'))))).toBe(
          true,
        );
      }
    });

    test('101/101 原稿安全分类：无脚本标签、无外链引用（沙箱前置条件成立）', () => {
      for (const block of index.blocks) {
        expect(block.previews.original?.kind, `${block.blockId} 原稿可安全预览`).toBe(
          'sandbox-iframe',
        );
      }
      expect(classifyOriginalPreview('<p>ok</p>', 'body{color:red}').length, '干净稿通过').toBe(0);
      expect(
        classifyOriginalPreview('<script>alert(1)</script>', '').length,
        '带脚本标签被拦',
      ).toBeGreaterThan(0);
      expect(
        classifyOriginalPreview('<img src="https://example.com/a.png">', '').length,
        '外链图片被拦',
      ).toBeGreaterThan(0);
      expect(
        classifyOriginalPreview('', '@import url("https://fonts.example/x.css");').length,
        '外链字体被拦',
      ).toBeGreaterThan(0);
      expect(
        classifyOriginalPreview('', 'background:url(https://cdn.example/x.png)').length,
        '外链背景被拦',
      ).toBeGreaterThan(0);
    });
  });

  describe('W16 S7 P6 拒收项：无伪造预览', () => {
    test('16 项全部没有适配/派生/预览入口，盘上也没有对应产物', () => {
      const rejected = index.blocks.filter((block) => block.status === 'rejected');
      expect(rejected).toHaveLength(16);
      for (const block of rejected) {
        expect(block.previews.adapted).toBeNull();
        expect(block.previews.derived).toBeNull();
        expect(block.previews.derivedPreviewPage).toBeNull();
        expect(block.rejection).not.toBeNull();
        expect(block.rejection?.reasons.length).toBeGreaterThan(0);
        expect(block.shas.adaptedHtml).toBeUndefined();
        expect(block.shas.derivedHtml).toBeUndefined();
        expect(
          existsSync(
            join(REPO_ROOT, 'apps/site-runtime/block-adapted', block.blockId, 'index.html'),
          ),
          `${block.blockId} 不应有适配产物`,
        ).toBe(false);
        expect(
          existsSync(
            join(REPO_ROOT, 'apps/site-runtime/review-assets/system-fonts', block.blockId),
          ),
          `${block.blockId} 不应有派生目录`,
        ).toBe(false);
        expect(
          existsSync(
            join(
              REPO_ROOT,
              'apps/site-runtime/review-assets/system-fonts/preview',
              `${block.blockId}.html`,
            ),
          ),
          `${block.blockId} 不应有派生预览页`,
        ).toBe(false);
      }
    });

    test('16 项处置裁定：全部保持拒收（2026-11-18 站长裁定），且不产生任何预览入口', () => {
      const rejected = index.blocks.filter((block) => block.status === 'rejected');
      expect(index.rejectionDisposition.decision).toBe('keep-rejected');
      expect(index.rejectionDisposition.decidedAt).toBe('2026-11-18');
      expect(index.rejectionDisposition.scope).toBe('all-16');
      for (const block of rejected) {
        expect(block.disposition?.decision, `${block.blockId} 处置`).toBe('keep-rejected');
        expect(block.disposition?.decidedAt, `${block.blockId} 裁定日`).toBe('2026-11-18');
        expect(block.previews.adapted).toBeNull();
        expect(block.previews.derived).toBeNull();
      }
      expect(html.includes('保持拒收')).toBe(true);
      expect(html.includes('站长裁定')).toBe(true);
    });

    test('审阅页数据内嵌层不含拒收块的任何预览引用', () => {
      const embeddedMatch = html.match(
        /<script type="application\/json" id="review-data">([\s\S]*?)<\/script>/,
      );
      expect(embeddedMatch).toBeTruthy();
      const embeddedJson = (embeddedMatch ?? [])[1] ?? '';
      const embedded = JSON.parse(embeddedJson.replace(/<\\\//g, '</')) as ReviewIndex;
      for (const block of embedded.blocks.filter((item) => item.status === 'rejected')) {
        // 拒收项允许出现的是「拒收记录 rejection.json」（block-adapted 下的证据）与
        // 原稿文件清单名（index.html/style.css），不允许任何适配产物/派生/预览引用。
        expect(JSON.stringify(block).includes('preview/')).toBe(false);
        expect(JSON.stringify(block).includes('adaptation.json')).toBe(false);
        expect(JSON.stringify(block.source).includes('block-adapted')).toBe(false);
        expect(JSON.stringify(block.previews).includes('block-adapted')).toBe(false);
        expect(JSON.stringify(block.previews).includes('system-fonts')).toBe(false);
        expect(block.previews.adapted).toBeNull();
        expect(block.previews.derived).toBeNull();
      }
    });
  });

  describe('W16 S7 P6 产物边界：无机器路径、无远程资源、无字体文件', () => {
    test('交叉索引与审阅页不含盘符路径 / 用户目录 / 本阶段仓库路径', () => {
      for (const [label, text] of [
        ['cross-index.json', jsonText],
        ['index.html', html],
      ] as const) {
        expect(text.match(/[A-Za-z]:[\\/]/), `${label} 盘符路径`).toBeNull();
        expect(text.includes('fzpfile'), `${label} 用户目录`).toBe(false);
        expect(text.includes('w16-s7-p6-visual-provenance'), `${label} 本工作树绝对名`).toBe(false);
        expect(text.includes('Qwen Image Local/'), `${label} 源目录路径形态`).toBe(false);
      }
      expect(html.includes('fzp')).toBe(false);
    });

    test('审阅页零远程引用、零字体文件、零外挂脚本', () => {
      expect(html.match(/(?:src|href)="https?:/)).toBeNull();
      expect(html.match(/url\(\s*["']?\s*(?:https?:)?\/\//i)).toBeNull();
      expect(html.match(/@import\b/i)).toBeNull();
      expect(html.match(/\.(?:woff2?|ttf|otf)/i)).toBeNull();
      expect(html.match(/<script[^>]+src=/i)).toBeNull();
    });

    test('交叉索引 JSON 零远程 URL', () => {
      expect(jsonText.includes('http://')).toBe(false);
      expect(jsonText.includes('https://')).toBe(false);
    });

    test('审阅页声明边界：用户声明、许可 unknown、非生产准入齐备，且无 approved 结论', () => {
      for (const needle of [
        '用户声明',
        '2026-11-17',
        'license = unknown',
        'declared-only',
        'blocked',
        'quarantined',
        '不是法律审查',
        '0/101',
      ]) {
        expect(html.includes(needle), `页面应含「${needle}」`).toBe(true);
      }
      expect(html.match(/license[^<]{0,40}approved/i)).toBeNull();
      expect(html.includes('已批准')).toBe(false);
      expect(BATCH_DATE).toBe('2026-11-17');
    });
  });

  describe('W16 S7 P6 确定性与幂等', () => {
    test('两次构建逐字节一致（输出不含时钟）', () => {
      const again = buildReviewIndex();
      const againOutputs = computeOutputs(again.index);
      expect(JSON.stringify(again.index)).toBe(JSON.stringify(index));
      expect(againOutputs.map((output) => output.rel)).toEqual(outputs.map((output) => output.rel));
      for (let i = 0; i < outputs.length; i += 1) {
        const left = againOutputs[i];
        const right = outputs[i];
        expect(left && right && left.bytes.equals(right.bytes), right?.rel).toBe(true);
      }
    });

    test('临时目录重复写盘幂等；外来文件出现即拒绝覆盖（防覆盖源材料）', () => {
      const dir = makeTempDir('idem');
      try {
        writeOutputs(dir, outputs);
        expect(verifyOutputs(dir, outputs)).toEqual({ missing: [], different: [], extra: [] });
        writeOutputs(dir, outputs);
        expect(verifyOutputs(dir, outputs)).toEqual({ missing: [], different: [], extra: [] });
        const foreign = join(dir, 'someone-elses-file.txt');
        writeFileSync(foreign, 'not generated by the review tool');
        expect(() => writeOutputs(dir, outputs)).toThrow(/拒绝覆盖源材料/);
        expect(readFileSync(foreign, 'utf8')).toBe('not generated by the review tool');
        rmSync(foreign);
        expect(verifyOutputs(dir, outputs)).toEqual({ missing: [], different: [], extra: [] });
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test('输出路径不得越界（防写入输出目录之外）', () => {
      const dir = makeTempDir('escape');
      try {
        expect(() =>
          writeOutputs(dir, [{ rel: '../outside.txt', bytes: Buffer.from('x') }]),
        ).toThrow(/越界/);
        expect(existsSync(join(dir, '..', 'outside.txt'))).toBe(false);
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });

    test('真实输出目录与重新生成逐字节一致（提交物 = 生成器产物）', () => {
      const result = verifyOutputs(DEFAULT_OUT_DIR, outputs);
      expect(result.missing).toEqual([]);
      expect(result.different).toEqual([]);
      expect(result.extra).toEqual([]);
    });

    test('输出清单恰为 34 个文件：cross-index + index.html + 32 张示例图', () => {
      expect(outputs).toHaveLength(34);
      const rels = outputs.map((output) => output.rel);
      expect(rels).toContain('cross-index.json');
      expect(rels).toContain('index.html');
      expect(rels.filter((rel) => rel.startsWith('sample-images/'))).toHaveLength(32);
      expect(readdirSync(join(DEFAULT_OUT_DIR, 'sample-images'))).toHaveLength(32);
    });
  });
});
