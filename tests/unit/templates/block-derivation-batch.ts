/**
 * W16 S7 P5 批量派生 runner（仅测试侧使用，不进入任何包公开面）。
 *
 * 职责：重扫 `apps/site-runtime/block-adapted/` 的 101 项分类（85 adapted / 16 rejected）
 * → 对 85 个已适配块调用派生层 → 物化到 `apps/site-runtime/review-assets/system-fonts/`
 * （仅在 `W16_S7_P5_WRITE=1` 时写盘；默认运行只做内存派生与逐 bytes 比对，证明确定性）。
 *
 * 硬边界：
 * - `block-adapted/` 只读：源 HTML/CSS 只读入内存，摘要独立重算，不回写；
 * - 物化目标是 review-only 资产目录，不在 `style-families/` 扫描根内、不进生产 registry；
 * - 全部派生成功才落盘（先派生全部、再统一写盘），任一失败本轮零写入。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  DERIVATION_VERSION,
  deriveSystemFontAssets,
  type DerivedAssets,
} from '../../../packages/templates/src/block-derivation.js';

export const REPO_ROOT = process.cwd();
export const ADAPTED_ROOT = 'apps/site-runtime/block-adapted';
export const DERIVED_ROOT = 'apps/site-runtime/review-assets/system-fonts';
export const REVIEW_PURPOSE = 'review' as const;

export interface BlockScanEntry {
  readonly blockId: string;
  readonly status: 'adapted' | 'adaptation-rejected';
  readonly category: string;
}

export interface DerivedBlockRecord {
  readonly blockId: string;
  readonly sourceSha256: { readonly html: string; readonly css: string };
  readonly sourceBytes: { readonly html: number; readonly css: number };
  readonly derivedSha256: { readonly html: string; readonly css: string };
  readonly derivedBytes: { readonly html: number; readonly css: number };
  readonly fonts: {
    readonly replacementCount: number;
    readonly sansCount: number;
    readonly monoCount: number;
    readonly skipCount: number;
  };
  readonly icons: {
    readonly elementCount: number;
    readonly tokens: Readonly<Record<string, number>>;
  };
}

export interface DerivationManifest {
  readonly schemaVersion: 1;
  readonly derivationVersion: typeof DERIVATION_VERSION;
  readonly fontSourceStatus: 'user-approved-system-substitution';
  readonly purpose: typeof REVIEW_PURPOSE;
  readonly generatedFrom: string;
  readonly adaptedCount: number;
  readonly rejectedCount: number;
  readonly blocks: readonly DerivedBlockRecord[];
  readonly rejected: readonly { readonly blockId: string; readonly status: string }[];
  readonly totals: {
    readonly fontReplacements: number;
    readonly iconElements: number;
    readonly htmlFilesWithIcons: number;
    readonly distinctTokens: readonly string[];
  };
}

export function sha256Hex(value: string | Uint8Array): string {
  return createHash('sha256').update(value).digest('hex');
}

/** 重扫 101 项分类；任何分类漂移由调用方断言。 */
export function scanAdaptedBlocks(): BlockScanEntry[] {
  const root = join(REPO_ROOT, ADAPTED_ROOT);
  const entries: BlockScanEntry[] = [];
  for (const name of readdirSync(root)) {
    if (name === 'README.md') continue;
    const adaptation = join(root, name, 'adaptation.json');
    const rejection = join(root, name, 'rejection.json');
    if (existsSync(adaptation)) {
      const meta = JSON.parse(readFileSync(adaptation, 'utf8')) as {
        adaptationStatus?: string;
        category?: string;
      };
      entries.push({
        blockId: name,
        status: meta.adaptationStatus === 'adapted' ? 'adapted' : 'adaptation-rejected',
        category: meta.category ?? 'unknown',
      });
    } else if (existsSync(rejection)) {
      entries.push({ blockId: name, status: 'adaptation-rejected', category: 'unknown' });
    }
  }
  return entries.sort((left, right) => left.blockId.localeCompare(right.blockId));
}

/** 派生全部 85 块；返回记录与内存派生结果（供物化与比对共用）。 */
export function deriveAllBlocks(): {
  readonly records: readonly DerivedBlockRecord[];
  readonly derived: readonly DerivedAssets[];
  readonly manifest: DerivationManifest;
} {
  const scan = scanAdaptedBlocks();
  const adapted = scan.filter((entry) => entry.status === 'adapted');
  const rejected = scan.filter((entry) => entry.status !== 'adapted');
  const records: DerivedBlockRecord[] = [];
  const derived: DerivedAssets[] = [];
  for (const entry of adapted) {
    const dir = join(REPO_ROOT, ADAPTED_ROOT, entry.blockId);
    const html = readFileSync(join(dir, 'index.html'), 'utf8');
    const css = readFileSync(join(dir, 'style.css'), 'utf8');
    const result = deriveSystemFontAssets({ blockId: entry.blockId, html, css });
    if (!result.ok) {
      throw new Error(`derivation failed for ${entry.blockId}: ${JSON.stringify(result.failures)}`);
    }
    const value = result.value;
    derived.push(value);
    const tokenCounts: Record<string, number> = {};
    for (const token of value.icons.tokens) tokenCounts[token.token] = token.count;
    records.push({
      blockId: entry.blockId,
      sourceSha256: { html: sha256Hex(html), css: sha256Hex(css) },
      sourceBytes: {
        html: Buffer.byteLength(html, 'utf8'),
        css: Buffer.byteLength(css, 'utf8'),
      },
      derivedSha256: { html: sha256Hex(value.html), css: sha256Hex(value.css) },
      derivedBytes: {
        html: Buffer.byteLength(value.html, 'utf8'),
        css: Buffer.byteLength(value.css, 'utf8'),
      },
      fonts: {
        replacementCount: value.fonts.replacements.length,
        sansCount: value.fonts.replacements.filter((item) => item.stack === 'sans').length,
        monoCount: value.fonts.replacements.filter((item) => item.stack === 'mono').length,
        skipCount: value.fonts.skips.length,
      },
      icons: { elementCount: value.icons.replacedElements, tokens: tokenCounts },
    });
  }
  records.sort((left, right) => left.blockId.localeCompare(right.blockId));
  const distinctTokens = new Map<string, number>();
  let iconElements = 0;
  let htmlFilesWithIcons = 0;
  for (const record of records) {
    iconElements += record.icons.elementCount;
    if (record.icons.elementCount > 0) htmlFilesWithIcons += 1;
    for (const [token, count] of Object.entries(record.icons.tokens)) {
      distinctTokens.set(token, (distinctTokens.get(token) ?? 0) + count);
    }
  }
  const manifest: DerivationManifest = {
    schemaVersion: 1,
    derivationVersion: DERIVATION_VERSION,
    fontSourceStatus: 'user-approved-system-substitution',
    purpose: REVIEW_PURPOSE,
    generatedFrom: ADAPTED_ROOT,
    adaptedCount: adapted.length,
    rejectedCount: rejected.length,
    blocks: records,
    rejected: rejected.map((entry) => ({ blockId: entry.blockId, status: entry.status })),
    totals: {
      fontReplacements: records.reduce((sum, record) => sum + record.fonts.replacementCount, 0),
      iconElements,
      htmlFilesWithIcons,
      distinctTokens: [...distinctTokens.keys()].sort(),
    },
  };
  return { records, derived, manifest };
}

const REVIEW_BANNER =
  '<div class="p5-review-banner" data-purpose="review">REVIEW ONLY · 系统字体 / 本地图标派生预览（ADR-0080 / D-230）——非生产构建，不构成来源或许可结论</div>';
const REVIEW_CSS =
  '.p5-review-banner{position:sticky;top:0;z-index:9;padding:8px 14px;background:#111;color:#ffde59;font:600 13px/1.4 ui-sans-serif,system-ui,sans-serif;letter-spacing:.02em}';
/** 内容绑定占位（`{{item.N.image}}`）在 review 预览里未注入内容：摘掉 src 防止对占位名发请求。 */
const REVIEW_NEUTRALIZE_SCRIPT =
  '<script>document.querySelectorAll("img").forEach(function(img){var src=img.getAttribute("src")||"";if(src.indexOf("{{")!==-1){img.removeAttribute("src");img.setAttribute("data-psb-binding","unfilled");}});</script>';

/** 单块预览壳页（引用派生 CSS，不复制内容）。 */
export function renderPreviewPage(record: DerivedBlockRecord, derivedHtml: string): string {
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<link rel="icon" href="data:,">',
    `<title>REVIEW · ${record.blockId}</title>`,
    `<link rel="stylesheet" href="../${record.blockId}/style.css">`,
    `<style>${REVIEW_CSS}body{margin:0}</style>`,
    '</head>',
    '<body>',
    REVIEW_BANNER,
    derivedHtml,
    REVIEW_NEUTRALIZE_SCRIPT,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** review-index.html：purpose=review 壳页，按类别分组链接全部预览页。 */
export function renderReviewIndex(
  manifest: DerivationManifest,
  categories: Readonly<Record<string, readonly string[]>>,
): string {
  const sections = Object.entries(categories)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([category, blockIds]) => {
      const items = blockIds
        .map((blockId) => `<li><a href="./preview/${blockId}.html">${blockId}</a></li>`)
        .join('');
      return `<section><h2>${category}（${blockIds.length}）</h2><ul>${items}</ul></section>`;
    })
    .join('\n');
  return [
    '<!doctype html>',
    '<html lang="zh-CN">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    '<link rel="icon" href="data:,">',
    '<title>REVIEW · W16 S7 P5 系统字体/本地图标派生预览</title>',
    `<style>${REVIEW_CSS}body{margin:0;padding:0 0 40px;font-family:ui-sans-serif,system-ui,sans-serif;color:#1a1a1a}main{max-width:960px;margin:0 auto;padding:16px}h1{font-size:20px}section{margin-top:24px}h2{font-size:16px;margin-bottom:8px}ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:6px}a{color:#0b57d0;text-decoration:none}a:hover{text-decoration:underline}</style>`,
    '</head>',
    '<body>',
    REVIEW_BANNER,
    '<main>',
    `<h1>W16 S7 P5 派生预览（${String(manifest.adaptedCount)} 块 · 派生版本 ${manifest.derivationVersion}）</h1>`,
    `<p>拒收 ${String(manifest.rejectedCount)} 块不参与派生；图标 ${String(manifest.totals.iconElements)} 处 / 字体替换 ${String(manifest.totals.fontReplacements)} 处。来源/许可结论不在本页闭合。</p>`,
    sections,
    '</main>',
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** 物化（先派生全部成功后统一写盘；目录整建，失败零写入由调用顺序保证）。 */
export function materialize(
  manifest: DerivationManifest,
  derived: ReadonlyMap<string, DerivedAssets>,
  categories: Readonly<Record<string, readonly string[]>>,
): { readonly files: number } {
  const root = join(REPO_ROOT, DERIVED_ROOT);
  if (existsSync(root)) rmSync(root, { recursive: true, force: true });
  mkdirSync(join(root, 'preview'), { recursive: true });
  let files = 0;
  for (const record of manifest.blocks) {
    const value = derived.get(record.blockId);
    if (value === undefined) throw new Error(`missing derived assets for ${record.blockId}`);
    const blockDir = join(root, record.blockId);
    mkdirSync(blockDir, { recursive: true });
    writeFileSync(join(blockDir, 'index.html'), value.html, 'utf8');
    writeFileSync(join(blockDir, 'style.css'), value.css, 'utf8');
    writeFileSync(
      join(blockDir, 'derivation.json'),
      `${JSON.stringify(
        {
          blockId: record.blockId,
          derivationVersion: manifest.derivationVersion,
          fontSourceStatus: manifest.fontSourceStatus,
          purpose: REVIEW_PURPOSE,
          sourceSha256: record.sourceSha256,
          sourceBytes: record.sourceBytes,
          derivedSha256: record.derivedSha256,
          derivedBytes: record.derivedBytes,
          fonts: record.fonts,
          icons: record.icons,
        },
        null,
        2,
      )}\n`,
      'utf8',
    );
    writeFileSync(
      join(root, 'preview', `${record.blockId}.html`),
      renderPreviewPage(record, value.html),
      'utf8',
    );
    files += 4;
  }
  writeFileSync(join(root, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  writeFileSync(join(root, 'review-index.html'), renderReviewIndex(manifest, categories), 'utf8');
  files += 2;
  return { files };
}
