#!/usr/bin/env node
/**
 * W16 S7 P8「三类视觉问题返修」派生层确定性重建脚本（review-only）。
 *
 * 依据 docs/dev/w16-s7-p8-visual-layout-repair-plan.md §5/§6/§10：
 * - 只读保护面（design-exports / block-drafts / block-adapted / style-families），
 *   全部产物落在 review-assets/w16-s7-p8-visual-layout-repair/ 的 derived/ 与 previews/repaired/。
 * - --sync：按 §5 指纹表把源 index.html + style.css 原样复制到 derived/<id>/（目标已存在即报错），
 *   落 manifest.json（此时 editSummary 为 sync 占位，derivedSha256 为复制件哈希）。
 * - --apply：把 §4 逐对象最小修复（下方 EDIT_OPS 逐条带命中数断言）应用到派生复制件，
 *   并把 CSS_ADDITIONS 追加到派生 style.css 末尾（w16-s7-p8 repair additions 注释包裹），
 *   然后重写 manifest（editSummary 为真实改动摘要，derivedSha256 为修复后哈希）。
 * - --render [--write]：按 §6 确定性生成修复后预览页（一对 {{#items}} 循环语义对齐
 *   packages/templates/src/block-render.ts:66-96 与 P7 renderPreviewContent:863-951；
 *   渲染产物含 {{ 即报错；条目供给 = cross-index.images.selected 按 bucket 去重取前 5）。
 * - --verify（只读零写入）：manifest 源/派生哈希复算一致、derived 与 repaired 无清单外文件、
 *   预览在内存中重算与现存文件逐字节一致、预览零 {{ 残留。任一不符 exit 1。
 * - --backflow（2026-11-19 站长授权回流）：三重前置守卫（phase=apply / 仓外快照逐文件哈希相符 /
 *   原位未漂移）通过后把 derived 写回 block-adapted 原位，read-back 复核，manifest 升 phase=backflow
 *   并把变化项缺陷前哈希留档 preBackflow；快照目录用 PSB_P8_BACKFLOW_SNAPSHOT 指定，缺省拒绝执行。
 *
 * 确定性：模板、探针映射、条目口径、页面壳全部硬编码，产物不含时间戳——同输入重跑字节一致。
 * 不加依赖（node: 内置模块直跑）；不改 pnpm-lock.yaml。
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BLOCK_ADAPTED = 'apps/site-runtime/block-adapted';
const P8 = 'apps/site-runtime/review-assets/w16-s7-p8-visual-layout-repair';
const DERIVED_DIR = join(REPO, P8, 'derived');
const REPAIRED_DIR = join(REPO, P8, 'previews', 'repaired');
const CROSS_INDEX = join(
  REPO,
  'apps/site-runtime/review-assets/w16-s7-p6-asset-review/cross-index.json',
);
const MANIFEST_PATH = join(DERIVED_DIR, 'manifest.json');

// 单一权威：Material Symbols 图标替换几何直接取自生产派生模块（packages/templates/src/icon-geometry.ts，
// ADR-0080 / D-230；Node 24 原生类型剥离可直接 import .ts）。P7 预览与复现矩阵测量的页面均按此
// 约定把 material-symbols-outlined 裸 token 换成内联 SVG（无图标字体、零网络请求）；P8 渲染保持同约定。
const { KNOWN_ICON_TOKENS, renderIconSvg } = await import(
  pathToFileURL(join(REPO, 'packages/templates/src/icon-geometry.ts')).href
);

/** §5 修复对象总表（27 块；顺序即计划 §5 源指纹表）。 */
const BLOCKS = [
  'hl-new-50',
  'hl-new-51',
  'hl-new-56',
  'fp-new-08',
  'fp-new-29',
  'fp-new-32',
  'fp-new-34',
  'wf-old-01',
  'wf-old-02',
  'wf-old-03',
  'wf-old-04',
  'wf-old-06',
  'wf-old-07',
  'wf-old-08',
  'wf-old-09',
  'wf-old-10-mosaic',
  'wf-old-11',
  'wf-old-13',
  'wf-old-14',
  'wf-old-15',
  'wf-old-16',
  'fp-new-05',
  'fp-new-10',
  'fp-new-19',
  'fp-new-24',
  'fp-new-28',
  'fp-new-30',
];
const CLASS1 = [
  'hl-new-51',
  'hl-new-50',
  'hl-new-56',
  'fp-new-08',
  'fp-new-29',
  'fp-new-32',
  'fp-new-34',
];
const REJECTED_16 = [
  'fp-new-01',
  'fp-new-02',
  'fp-new-14',
  'fp-new-15',
  'fp-new-16',
  'fp-new-21',
  'fp-new-42',
  'fp-new-43',
  'fp-new-46',
  'fp-old-18',
  'fp-old-19',
  'fp-old-22',
  'fp-old-23',
  'fp-old-27',
  'fp-old-29',
  'hl-new-60',
];

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const srcPath = (id, file) => join(REPO, BLOCK_ADAPTED, id, file);
const derivedPath = (id, file) => join(DERIVED_DIR, id, file);

/** 转义正则元字符。 */
const esc = (text) => text.replaceAll(/[$()*+.?[\\]^{|}]/g, String.raw`\$&`);

/** 文本替换（严格命中数）。 */
function replaceCounted(html, find, replace, count, label) {
  const hits = html.split(find).length - 1;
  if (hits !== count) {
    throw new Error(`命中数不符 [${label}]：期望 ${String(count)}，实际 ${String(hits)}`);
  }
  return html.split(find).join(replace);
}

/** 正则替换（严格命中数；count>1 时强制全局标志；字符串替换保留 $1/$2 组引用语义）。 */
function replaceRegex(html, pattern, replace, count, label) {
  const hits = html.match(pattern)?.length ?? 0;
  if (hits !== count) {
    throw new Error(`正则命中数不符 [${label}]：期望 ${String(count)}，实际 ${String(hits)}`);
  }
  const effective =
    count > 1 && !pattern.global ? new RegExp(pattern.source, pattern.flags + 'g') : pattern;
  return typeof replace === 'function'
    ? html.replace(effective, replace)
    : html.replace(effective, replace);
}

/**
 * Material Symbols 裸 token → 内联 SVG（生产 icon-geometry 几何，与 P7 预览同约定）。
 * 未知 token 一律整体失败（模块契约：不允许半套产物或裸英文兜底）。
 */
function substituteIcons(html, label) {
  let out = html;
  const tokenPattern = /(<span\b[^>]*material-symbols-outlined[^>]*>)([a-z0-9_]+)(<\/span>)/g;
  const seen = new Map();
  out = out.replace(tokenPattern, (all, open, token, close) => {
    seen.set(token, (seen.get(token) ?? 0) + 1);
    if (!KNOWN_ICON_TOKENS.includes(token)) {
      throw new Error(`[${label}] 出现未知图标 token：${token}（不在 icon-geometry 表内）`);
    }
    return `${open}${renderIconSvg(token)}${close}`;
  });
  return out;
}

/**
 * button → span 中性化（去可点假象、保留文字视觉；type 属性一并移除）。
 * marker 优先按「开标签属性子串」定位；若无命中则退回「精确内文」定位
 * （<button …>TEXT</button>，禁止跨元素回溯）。
 */
function spanifyButton(html, marker, label) {
  const attrPattern = new RegExp(
    String.raw`<button\b([^>]*${esc(marker)}[^>]*)>([\s\S]*?)</button>`,
  );
  const textPattern = new RegExp(String.raw`<button\b([^>]*)>(\s*${esc(marker)}\s*)</button>`);
  const pattern = attrPattern.test(html) ? attrPattern : textPattern;
  const hits = html.match(new RegExp(pattern.source, 'g'))?.length ?? 0;
  if (hits !== 1) {
    throw new Error(`spanify 命中数不符 [${label}]：期望 1，实际 ${String(hits)}`);
  }
  return html.replace(pattern, (_all, attrs, inner) => {
    const cleaned = attrs.replace(/\s+type="button"/, '');
    return `<span${cleaned}>${inner}</span>`;
  });
}

/** 区段删除：从 startMarker 起到 endMarker 前止，保留 keepCloses 个 </div>。 */
function spliceDelete(html, startMarker, endMarker, keepCloses, label) {
  const start = html.indexOf(startMarker);
  const end = html.indexOf(endMarker);
  if (start === -1 || end === -1 || end <= start) {
    throw new Error(`区段定位失败 [${label}]：start=${String(start)} end=${String(end)}`);
  }
  const removed = html.slice(start, end);
  const closes = (removed.match(/<\/div>/g) ?? []).length;
  const closers = '</div>\n'.repeat(keepCloses);
  const tail = html.slice(start, end).slice(-40);
  if (!tail.trimEnd().endsWith('</div>')) {
    throw new Error(`区段结尾非 </div> [${label}]：…${JSON.stringify(tail)}`);
  }
  if (closes < keepCloses) {
    throw new Error(`区段 </div> 数不足 [${label}]：${String(closes)} < ${String(keepCloses)}`);
  }
  return html.slice(0, start) + closers + html.slice(end);
}

/* ------------------------------------------------------------------ */
/* §4 逐对象最小修复（每条 op 带严格命中数断言；来源 = 计划 §4.1-§4.3） */
/* ------------------------------------------------------------------ */
const EDIT_OPS = {
  'hl-new-51': [
    {
      find: 'class="w-full h-screen min-h-screen bg-[#0d0e0f] overflow-hidden flex flex-col items-stretch"',
      replace: 'class="w-full min-h-screen bg-[#0d0e0f] flex flex-col items-stretch"',
      count: 1,
    },
    {
      find: 'pb-3 sm:pb-4 md:pb-6 overflow-hidden flex-shrink-0 z-10',
      replace: 'pb-3 sm:pb-4 md:pb-6 z-10',
      count: 1,
    },
    {
      find: 'class="w-full h-[65%] relative bg-surface-lowest overflow-hidden flex-shrink-0"',
      replace: 'class="w-full min-h-[420px] relative bg-surface-lowest"',
      count: 1,
    },
    {
      find: 'class="w-full h-full object-cover object-center grayscale',
      replace: 'class="w-full h-[420px] object-cover object-center grayscale',
      count: 1,
    },
    { find: '<h1 class="flex flex-col', replace: '<h1 class="break-words flex flex-col', count: 1 },
  ],
  'hl-new-50': [
    {
      find: 'class="relative w-full h-screen min-h-screen bg-surface overflow-hidden flex flex-col"',
      replace: 'class="relative w-full min-h-screen bg-surface flex flex-col"',
      count: 1,
    },
    {
      find: ' select-none whitespace-nowrap text-center drop-shadow-2xl',
      replace: ' select-none text-center drop-shadow-2xl',
      count: 1,
    },
  ],
  'hl-new-56': [
    {
      find: '<h1 class="text-on-surface font-headline-xl',
      replace: '<h1 class="break-words text-on-surface font-headline-xl',
      count: 1,
    },
  ],
  'fp-new-08': [
    {
      find: '<aside class="absolute top-0 right-0 z-30 pt-6 pr-6 md:pt-10 md:pr-12 pointer-events-auto max-w-sm flex flex-col items-end text-right"',
      replace:
        '<aside class="p8-param-panel relative z-30 pt-6 pr-6 md:pt-10 md:pr-12 pointer-events-auto max-w-sm ml-auto w-full flex flex-col items-end text-right"',
      count: 1,
    },
    {
      find: ' flex flex-col justify-between overflow-hidden" data-psb-instance="w16s3-fp-new-08"',
      replace: ' flex flex-col justify-between" data-psb-instance="w16s3-fp-new-08"',
      count: 1,
    },
    // 去旋转 + 标题迁移：计划 §4.1.4「标题改水平排版」的最小完成形态。实测（2026-11-19，
    // 仓外 tmp/diag-overflow 记录）：只去旋转时 h1 在 80/112px 竖轨内以 flex 行排布，
    // 长标题探针下 h1 宽 465px、左伸至 -192px 越出视口左缘（与被修复的静默裁切同类）。
    // 故把标题容器整体移出绝对定位竖轨，改为画廊区上方的文档流水平标题带（flex-wrap +
    // 原字号阶梯原样保留），任意长度随文档增高，无裁切/无越界/无互相遮挡。
    {
      splice: {
        start: '<!-- 90-degree rotated typography tracking outer edge -->',
        end: '<div class="p-4 border-t border-outline/20 flex flex-col gap-1 font-code text-[10px] text-outline-strong" data-psb-instance="w16s3-fp-new-08">',
        keepCloses: 0,
      },
      label: 'fp-new-08 移出竖轨标题',
    },
    {
      insertBefore: '<section class="relative w-full flex-1 flex items-center justify-center pl-20',
      text: [
        '<!-- P8：标题改水平排版入文档流（去旋转后窄轨无法容纳任意长度，见 P8 证据文档） -->',
        '<div class="p8-title-band relative z-30 w-full px-6 md:px-10 lg:px-14 pt-8 pb-2" data-psb-instance="w16s3-fp-new-08">',
        '<h1 class="font-headline-xl text-3xl md:text-5xl lg:text-6xl tracking-[-0.04em] uppercase font-bold text-on-surface flex flex-wrap items-center gap-x-6 gap-y-2 m-0 p-0 select-none" data-psb-instance="w16s3-fp-new-08">',
        '<span class="text-on-surface" data-psb-instance="w16s3-fp-new-08">OPTICAL FLUX</span>',
        '<span class="text-primary-container tracking-widest text-xl md:text-2xl font-light font-code" data-psb-instance="w16s3-fp-new-08">// COUNTERPOINT</span>',
        '<span class="text-outline-strong text-xs tracking-widest font-code font-normal" data-psb-instance="w16s3-fp-new-08">SEC-09 // ASYMMETRIC BLEED</span>',
        '</h1>',
        '</div>',
        '',
      ].join('\n'),
    },
  ],
  'fp-new-29': [
    {
      find: 'class="relative w-full h-screen overflow-hidden flex flex-col justify-between bg-surface text-on-surface select-none"',
      replace:
        'class="relative w-full min-h-screen flex flex-col justify-between bg-surface text-on-surface select-none"',
      count: 1,
    },
    {
      find: 'pointer-events-none px-12 md:px-20 gap-3 md:gap-5 overflow-hidden',
      replace: 'pointer-events-none px-12 md:px-20 gap-3 md:gap-5',
      count: 1,
    },
    {
      find: 'class="relative h-full flex-1 overflow-hidden"',
      replace: 'class="relative h-full flex-1"',
      count: 2,
    },
    {
      find: 'class="relative h-full flex-[1.3] overflow-hidden"',
      replace: 'class="relative h-full flex-[1.3]"',
      count: 1,
    },
    {
      find: 'class="relative h-full flex-[1.4] overflow-hidden"',
      replace: 'class="relative h-full flex-[1.4]"',
      count: 1,
    },
    {
      find: 'class="relative h-full flex-[0.8] overflow-hidden hidden sm:block"',
      replace: 'class="relative h-full flex-[0.8] hidden sm:block"',
      count: 1,
    },
    {
      find: '<div class="absolute top-1/2 left-2 font-code text-[10px] text-secondary tracking-wider"',
      replace:
        '<div class="absolute top-8 left-2 font-code text-[10px] text-secondary tracking-wider"',
      count: 1,
    },
  ],
  'fp-new-32': [
    {
      find: 'class="relative w-full h-screen bg-[#121314] overflow-hidden flex flex-col justify-between select-none"',
      replace:
        'class="relative w-full min-h-screen bg-[#121314] flex flex-col justify-between select-none"',
      count: 1,
    },
    {
      find: 'divide-y lg:divide-y-0 lg:divide-x divide-outline/30 overflow-hidden"',
      replace: 'divide-y lg:divide-y-0 lg:divide-x divide-outline/30"',
      count: 1,
    },
    { find: ' leading-relaxed line-clamp-3"', replace: ' leading-relaxed"', count: 1 },
    {
      find: 'class="relative z-30 w-full h-[36vh] bg-[#121314] flex flex-col justify-between"',
      replace:
        'class="relative z-30 w-full min-h-[36vh] bg-[#121314] flex flex-col justify-between"',
      count: 1,
    },
  ],
  'fp-new-34': [
    {
      find: 'text-on-surface-variant line-clamp-2 mb-4',
      replace: 'text-on-surface-variant mb-4',
      count: 3,
    },
    {
      find: ' group overflow-hidden h-[62vh] sm:h-[65vh]"',
      replace: ' group min-h-[62vh] sm:min-h-[65vh]"',
      count: 3,
    },
  ],
  'wf-old-01': [
    {
      find: 'class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-3"',
      replace: 'class="columns-1 sm:columns-2 md:columns-3 lg:columns-4 xl:columns-6 gap-3"',
      count: 1,
    },
    {
      regex: /\{\{#items\}\}[\s\S]*?\{\{\/items\}\}/,
      count: 1,
      replace: [
        '{{#items}}',
        '<div class="p8-card relative w-full overflow-hidden bg-surface-container group break-inside-avoid" data-psb-instance="w16s3-wf-old-01">',
        '<img class="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" data-alt="High contrast architectural photography of brutalist concrete facade in sharp monochrome, deep shadows, geometric rhythm, overcast sky, minimalist urban fine art." alt="{{item.alt}}" src="{{item.image}}" data-psb-instance="w16s3-wf-old-01">',
        '</div>',
        '{{/items}}',
      ].join('\n'),
    },
  ],
  'wf-old-02': [
    {
      find: 'class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-1 bg-background"',
      replace: 'class="columns-2 md:columns-4 xl:columns-6 gap-1 bg-background"',
      count: 1,
    },
    {
      splice: { start: '<!-- 1 -->', end: '\n</div>\n</div></main>', keepCloses: 0 },
      label: 'wf-old-02 22 cells',
    },
    {
      insertBefore: '\n</div>\n</div></main>',
      text: [
        '<!-- 1 -->',
        '',
        '{{#items}}',
        '<div class="p8-cell aspect-[3/4] overflow-hidden bg-surface-container relative group cursor-pointer break-inside-avoid" data-psb-instance="w16s3-wf-old-02">',
        '<div class="bg-cover bg-center w-full h-full transition-transform duration-500 group-hover:scale-105" data-alt="A moody monochrome architectural shot of brutalist concrete facades under heavy fog, minimal stark geometry, high contrast technical noir aesthetic, deep shadows and sharp edges." style="background-image: url(\'{{item.image}}\')" data-psb-instance="w16s3-wf-old-02"></div>',
        '</div>',
        '{{/items}}',
        '',
      ].join('\n'),
    },
  ],
  'wf-old-04': [
    { find: '>24 ENTRIES CURATED<', replace: '>ENTRIES CURATED<', count: 1 },
    { find: '>INDEX 08 / 24<', replace: '>INDEX<', count: 1 },
    { find: '>FETCH NEXT BATCH [08 - 16]<', replace: '>FETCH NEXT BATCH<', count: 1 },
    { find: 'PH-#{{item.counter}}5 / 01', replace: 'PH-#{{item.counter}} / 01', count: 1 },
    {
      find: 'class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 md:gap-10 lg:gap-12 transition-all duration-300"',
      replace: 'class="columns-1 md:columns-2 lg:columns-3 transition-all duration-300"',
      count: 1,
    },
    {
      find: 'class="photo-card lg:col-span-2 flex flex-col group',
      replace: 'class="photo-card p8-card break-inside-avoid flex flex-col group',
      count: 1,
    },
    { spanify: 'w16s3-wf-old-04--view-rhythm', label: 'wf-old-04 view-rhythm' },
    { spanify: 'w16s3-wf-old-04--view-dense', label: 'wf-old-04 view-dense' },
    { spanify: 'w16s3-wf-old-04--load-more-btn', label: 'wf-old-04 load-more' },
  ],
  'wf-old-07': [
    {
      find: 'class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-[6px]"',
      replace: 'class="columns-1 sm:columns-2 md:columns-3 lg:columns-4 xl:columns-5 gap-[6px]"',
      count: 1,
    },
    {
      regex: /\{\{#items\}\}[\s\S]*?\{\{\/items\}\}/,
      count: 1,
      replace: [
        '{{#items}}',
        '<div class="p8-card relative w-full overflow-hidden bg-surface-container group break-inside-avoid" data-psb-instance="w16s3-wf-old-07">',
        '<img class="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105" data-alt="High contrast architectural photography of brutalist concrete facade in sharp monochrome, deep shadows, geometric rhythm, overcast sky, minimalist urban fine art." alt="{{item.alt}}" src="{{item.image}}" data-psb-instance="w16s3-wf-old-07">',
        '</div>',
        '{{/items}}',
      ].join('\n'),
    },
  ],
  'wf-old-11': [
    {
      find: 'class="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 auto-rows-[240px] md:auto-rows-[280px] xl:auto-rows-[310px] gap-2.5"',
      replace: 'class="columns-1 sm:columns-2 md:columns-3 lg:columns-4 xl:columns-6 gap-2.5"',
      count: 1,
    },
    {
      find: 'class="sm:col-span-2 row-span-2 relative w-full h-full overflow-hidden bg-surface-container group"',
      replace:
        'class="p8-card relative w-full overflow-hidden bg-surface-container group break-inside-avoid"',
      count: 1,
    },
  ],
  'wf-old-13': [
    { find: '>INDEX: 72 EXP (8 LOADED)<', replace: '>INDEX: DENSE STREAM<', count: 1 },
    { find: '>72 EXPOSURES IN ARCHIVE<', replace: '>EXPOSURES IN ARCHIVE<', count: 1 },
    { spanify: 'w16s3-wf-old-13--btn-mode-dense', label: 'wf-old-13 dense' },
    { spanify: 'w16s3-wf-old-13--btn-mode-compact', label: 'wf-old-13 compact' },
    { spanify: 'w16s3-wf-old-13--btn-scroll-left', label: 'wf-old-13 pan-left' },
    { spanify: 'w16s3-wf-old-13--btn-scroll-right', label: 'wf-old-13 pan-right' },
    {
      find: '<article class="h-[58%] relative border-b border-surface-variant/80 group overflow-hidden bg-surface-lowest"',
      replace:
        '<article class="h-full relative border-b border-surface-variant/80 group overflow-hidden bg-surface-lowest"',
      count: 1,
    },
    {
      splice: {
        start: '<div class="h-[42%] flex divide-x divide-surface-variant/80"',
        end: '{{/items}}',
        // 返工修正（2026-11-19）：r1 曾为 0——删区含下轨收口与簇收口两个 </div>，0 个
        // 回插使簇容器永不闭合、5 簇层层嵌套、横滚塌成单列（verify-waterfall §5 不通过项）。
        // 删区共 4 个 </div>（上轨 article、下轨两 article、下轨、簇），只需保留最后 1 个簇收口。
        keepCloses: 1,
      },
      label: 'wf-old-13 lower track',
    },
  ],
  'wf-old-14': [
    { spanify: 'data-filter="all"', label: 'wf-old-14 chip-all' },
    { spanify: 'data-filter="architecture"', label: 'wf-old-14 chip-arch' },
    { spanify: 'data-filter="monochrome"', label: 'wf-old-14 chip-mono' },
    { spanify: 'data-filter="street"', label: 'wf-old-14 chip-street' },
    { spanify: 'data-filter="nature"', label: 'wf-old-14 chip-nature' },
    { spanify: 'w16s3-wf-old-14--slide-left', label: 'wf-old-14 slide-left' },
    { spanify: 'w16s3-wf-old-14--slide-right', label: 'wf-old-14 slide-right' },
    {
      find: '<span class="text-[9px] bg-surface-container-lowest px-1 py-0.2 border border-[#2a2a2a] text-outline-strong" data-psb-instance="w16s3-wf-old-14">72</span>',
      replace: '',
      count: 1,
    },
    {
      find: '<span class="text-[9px] bg-surface-container-lowest px-1 py-0.2 border border-[#2a2a2a] text-outline-strong" data-psb-instance="w16s3-wf-old-14">24</span>',
      replace: '',
      count: 1,
    },
    {
      find: '<span class="text-[9px] text-primary w-8 text-right font-mono" id="w16s3-wf-old-14--scroll-percentage" data-psb-instance="w16s3-wf-old-14">15%</span>',
      replace: '',
      count: 1,
    },
    {
      find: '<div class="absolute top-0 left-0 bottom-0 bg-primary-container transition-all duration-75" id="w16s3-wf-old-14--scroll-progress-bar" style="width: 15%;" data-psb-instance="w16s3-wf-old-14"></div>\n',
      replace: '',
      count: 1,
    },
    { find: '>TOTAL ENTRIES: 72<', replace: '>TOTAL ENTRIES<', count: 1 },
    { find: '>TIERS: 3 INDEPENDENT ROWS<', replace: '>LAYOUT: SINGLE GRID<', count: 1 },
    {
      splice: {
        start: '<!-- ROW 2 (Height: 230px, Contrasting Breakpoints & Ratios) -->',
        end: '<!-- Bottom Horizontal Stream Metrics Ribbon -->',
        keepCloses: 2,
      },
      label: 'wf-old-14 rows 2-3',
    },
    {
      find: 'class="inline-flex flex-col gap-3 min-w-max"',
      replace: 'class="flex items-stretch gap-3"',
      count: 1,
    },
    {
      find: 'class="flex items-stretch gap-3 h-[230px]"',
      replace: 'class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 flex-1 items-start"',
      count: 1,
    },
    {
      find: '<div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 flex-1 items-start" data-psb-instance="w16s3-wf-old-14">',
      replace: [
        '<div class="w-7 bg-surface-container-lowest border border-[#2a2a2a] flex items-center justify-center shrink-0" data-psb-instance="w16s3-wf-old-14">',
        '<span class="text-[9px] font-mono text-outline-strong uppercase tracking-widest -rotate-90 select-none" data-psb-instance="w16s3-wf-old-14">TIER_01</span>',
        '</div>',
        '<div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 flex-1 items-start" data-psb-instance="w16s3-wf-old-14">',
      ].join('\n'),
      count: 1,
    },
    {
      find: '<!-- Row Label Micro-tag -->\n<div class="w-7 bg-surface-container-lowest border border-[#2a2a2a] flex items-center justify-center shrink-0" data-psb-instance="w16s3-wf-old-14">\n<span class="text-[9px] font-mono text-outline-strong uppercase tracking-widest -rotate-90 select-none" data-psb-instance="w16s3-wf-old-14">TIER_01</span>\n</div>\n',
      replace: '',
      count: 1,
    },
    {
      find: '<div class="photo-card relative h-full flex-none border border-[#2a2a2a] hover:border-primary-container bg-surface-container-low group overflow-hidden transition-all duration-200" data-category="architecture" data-psb-instance="w16s3-wf-old-14">',
      replace:
        '<div class="photo-card p8-card relative flex-none border border-[#2a2a2a] hover:border-primary-container bg-surface-container-low group overflow-hidden transition-all duration-200" data-category="architecture" data-psb-instance="w16s3-wf-old-14">',
      count: 1,
    },
  ],
  'wf-old-15': [
    {
      splice: { start: '<!-- Track B:', end: '<!-- Edge Vignette Fades', keepCloses: 1 },
      label: 'wf-old-15 track-b',
    },
    {
      find: 'class="relative flex-none h-full aspect-[16/9] overflow-hidden bg-surface-container-lowest"',
      replace:
        'class="p8-card relative flex-none h-full aspect-[16/9] overflow-hidden bg-surface-container-lowest"',
      count: 1,
    },
  ],
  'wf-old-16': [
    {
      splice: { start: '<!-- Tier 2 -->', end: '<!-- Edge Vignette Fades', keepCloses: 1 },
      label: 'wf-old-16 tiers 2-3',
    },
    {
      find: 'class="relative flex-none h-full aspect-[16/9] overflow-hidden bg-surface-container-lowest"',
      replace:
        'class="p8-card relative flex-none h-full aspect-[16/9] overflow-hidden bg-surface-container-lowest"',
      count: 1,
    },
  ],
  'fp-new-05': [
    {
      find: '[mask-image:radial-gradient(ellipse_at_center,rgba(0,0,0,1)_22%,rgba(0,0,0,0.85)_50%,rgba(0,0,0,0)_76%)] [-webkit-mask-image:radial-gradient(ellipse_at_center,rgba(0,0,0,1)_22%,rgba(0,0,0,0.85)_50%,rgba(0,0,0,0)_76%)] ',
      replace: '',
      count: 1,
    },
    {
      find: '<span data-psb-instance="w16s3-fp-new-05">MASK: ELLIPSE_CENTER</span>\n',
      replace: '',
      count: 1,
    },
  ],
  'fp-new-10': [
    {
      find: '[mask-image:radial-gradient(ellipse_at_center,transparent_0%,transparent_24%,rgba(0,0,0,0.5)_44%,rgba(0,0,0,0.92)_70%,rgba(0,0,0,1)_100%)] [-webkit-mask-image:radial-gradient(ellipse_at_center,transparent_0%,transparent_24%,rgba(0,0,0,0.5)_44%,rgba(0,0,0,0.92)_70%,rgba(0,0,0,1)_100%)] ',
      replace: '',
      count: 1,
    },
  ],
  'fp-new-19': [
    {
      find: '[mask-image:radial-gradient(ellipse_at_center,transparent_0%,transparent_20%,rgba(0,0,0,0.6)_50%,rgba(0,0,0,1)_100%)] [-webkit-mask-image:radial-gradient(ellipse_at_center,transparent_0%,transparent_20%,rgba(0,0,0,0.6)_50%,rgba(0,0,0,1)_100%)] ',
      replace: '',
      count: 1,
    },
  ],
  'fp-new-24': [
    {
      find: '[mask-image:radial-gradient(ellipse_at_center,transparent_0%,transparent_38%,rgba(0,0,0,0.5)_58%,rgba(0,0,0,0.95)_80%,rgba(0,0,0,1)_100%)] [-webkit-mask-image:radial-gradient(ellipse_at_center,transparent_0%,transparent_38%,rgba(0,0,0,0.5)_58%,rgba(0,0,0,0.95)_80%,rgba(0,0,0,1)_100%)] ',
      replace: '',
      count: 1,
    },
  ],
  'fp-new-28': [
    {
      find: '<div class="absolute inset-0 bg-gradient-to-t from-[#121314] via-[#121314]/75 to-transparent" data-psb-instance="w16s3-fp-new-28"></div>\n',
      replace: '',
      count: 1,
    },
    {
      find: '<div class="absolute inset-0 bg-[radial-gradient(ellipse_at_center,_var(--tw-gradient-stops))] from-transparent via-[#121314]/80 to-[#121314]" data-psb-instance="w16s3-fp-new-28"></div>\n',
      replace: '',
      count: 1,
    },
    {
      find: '<div class="absolute inset-0 bg-gradient-to-r from-[#121314]/90 via-transparent to-[#121314]/90" data-psb-instance="w16s3-fp-new-28"></div>\n',
      replace: '',
      count: 1,
    },
  ],
  'fp-new-30': [
    {
      find: 'filter grayscale contrast-150 brightness-75 scale-x-[-1]"',
      replace: 'filter grayscale contrast-150 brightness-75"',
      count: 1,
    },
    {
      find: '<div class="absolute inset-0 z-1 bg-gradient-to-t from-[#0d0e0f] via-transparent to-[#0d0e0f]/80 pointer-events-none" data-psb-instance="w16s3-fp-new-30"></div>\n',
      replace: '',
      count: 1,
    },
    {
      find: '<div class="absolute inset-0 z-1 bg-gradient-to-r from-[#0d0e0f]/90 via-transparent to-transparent pointer-events-none" data-psb-instance="w16s3-fp-new-30"></div>\n',
      replace: '',
      count: 1,
    },
    {
      find: '<div class="absolute inset-0 z-1 bg-gradient-to-t from-[#121314] via-transparent to-[#121314]/80 pointer-events-none" data-psb-instance="w16s3-fp-new-30"></div>\n',
      replace: '',
      count: 1,
    },
    {
      find: '<div class="absolute inset-0 z-1 bg-gradient-to-l from-[#121314]/90 via-transparent to-transparent pointer-events-none" data-psb-instance="w16s3-fp-new-30"></div>\n',
      replace: '',
      count: 1,
    },
  ],
};

/* ------------------------------------------------------------------ */
/* CSS 增补（计划 §4 通用手法：缺失工具类按 :where 作用域等值增补）      */
/* ------------------------------------------------------------------ */
const CSS_MARKER_START = '/* w16-s7-p8 repair additions (w16-s7-p8-build-derived.mjs --apply) */';
const CSS_MARKER_END = '/* end w16-s7-p8 repair additions */';

const scope = (id, selector) => `:where([data-psb-instance="w16s3-${id}"]) ${selector}`;

/** 每块规则表：base 规则 + media 断点规则。 */
const CSS_RULES = {
  'hl-new-51': {
    base: [
      ['.break-words', 'overflow-wrap: anywhere'],
      ['.min-h-\\[420px\\]', 'min-height: 420px'],
      ['.h-\\[420px\\]', 'height: 420px'],
    ],
    media: [],
  },
  'hl-new-56': { base: [['.break-words', 'overflow-wrap: anywhere']], media: [] },
  'fp-new-08': {
    base: [
      // 标题带所需工具类（源块未用过 → 未编译；按 §4.1 通用手法等值增补）
      ['.flex-wrap', 'flex-wrap: wrap'],
      ['.gap-x-6', 'column-gap: 24px'],
      ['.gap-y-2', 'row-gap: 8px'],
      ['.pt-8', 'padding-top: 32px'],
      // r5：参数面板入文档流后的右对齐（源块未编译 ml-auto → 等值增补，恢复右上构图）
      ['.p8-param-panel', 'margin-left: auto'],
    ],
    media: [],
  },
  'fp-new-32': { base: [['.min-h-\\[36vh\\]', 'min-height: 36vh']], media: [] },
  'fp-new-34': {
    base: [
      ['.min-h-\\[62vh\\]', 'min-height: 62vh'],
      ['.min-h-\\[65vh\\]', 'min-height: 65vh'],
    ],
    media: [],
  },
  'wf-old-01': {
    base: [
      ['.h-full', 'height: 100%'],
      ['.columns-1', 'columns: 1'],
      ['.break-inside-avoid', 'break-inside: avoid; margin-bottom: 12px'],
      ['.p8-card:nth-child(3n+1)', 'height: 480px'],
      ['.p8-card:nth-child(3n+2)', 'height: 320px'],
      ['.p8-card:nth-child(3n)', 'height: 400px'],
    ],
    media: [
      [640, '.sm\\:columns-2', 'columns: 2'],
      [768, '.md\\:columns-3', 'columns: 3'],
      [1024, '.lg\\:columns-4', 'columns: 4'],
      [1280, '.xl\\:columns-6', 'columns: 6'],
    ],
  },
  'wf-old-02': {
    base: [
      ['.columns-2', 'columns: 2'],
      ['.break-inside-avoid', 'break-inside: avoid; margin-bottom: 4px'],
      ['.p8-cell:nth-child(6n+2)', 'aspect-ratio: 1/1'],
      ['.p8-cell:nth-child(6n+3)', 'aspect-ratio: 4/5'],
      ['.p8-cell:nth-child(6n+4)', 'aspect-ratio: 2/3'],
      ['.p8-cell:nth-child(6n+5)', 'aspect-ratio: 1/1'],
      ['.p8-cell:nth-child(6n)', 'aspect-ratio: 4/3'],
    ],
    media: [
      [768, '.md\\:columns-4', 'columns: 4'],
      [1280, '.xl\\:columns-6', 'columns: 6'],
    ],
  },
  'wf-old-04': {
    base: [
      ['.columns-1', 'columns: 1'],
      ['.break-inside-avoid', 'break-inside: avoid; margin-bottom: 2rem'],
    ],
    media: [
      [768, '.md\\:columns-2', 'columns: 2'],
      [768, '.break-inside-avoid', 'margin-bottom: 2.5rem'],
      [1024, '.lg\\:columns-3', 'columns: 3'],
      [1024, '.break-inside-avoid', 'margin-bottom: 3rem'],
    ],
  },
  'wf-old-07': {
    base: [
      ['.h-full', 'height: 100%'],
      ['.columns-1', 'columns: 1'],
      ['.break-inside-avoid', 'break-inside: avoid; margin-bottom: 6px'],
      ['.p8-card:nth-child(4n+1)', 'height: 580px'],
      ['.p8-card:nth-child(4n+2)', 'height: 260px'],
      ['.p8-card:nth-child(4n+3)', 'height: 390px'],
      ['.p8-card:nth-child(4n)', 'height: 310px'],
    ],
    media: [
      [640, '.sm\\:columns-2', 'columns: 2'],
      [768, '.md\\:columns-3', 'columns: 3'],
      [1024, '.lg\\:columns-4', 'columns: 4'],
      [1280, '.xl\\:columns-5', 'columns: 5'],
    ],
  },
  'wf-old-11': {
    base: [
      ['.columns-1', 'columns: 1'],
      ['.break-inside-avoid', 'break-inside: avoid; margin-bottom: 10px'],
      ['.p8-card:nth-child(3n+1)', 'height: 310px'],
      ['.p8-card:nth-child(3n+2)', 'height: 240px'],
      ['.p8-card:nth-child(3n)', 'height: 280px'],
    ],
    media: [
      [640, '.sm\\:columns-2', 'columns: 2'],
      [768, '.md\\:columns-3', 'columns: 3'],
      [1024, '.lg\\:columns-4', 'columns: 4'],
      [1280, '.xl\\:columns-6', 'columns: 6'],
    ],
  },
  'wf-old-14': {
    base: [
      ['.grid-cols-2', 'grid-template-columns: repeat(2, minmax(0, 1fr))'],
      ['.p8-card:nth-child(3n+1)', 'height: 230px'],
      ['.p8-card:nth-child(3n+2)', 'height: 260px'],
      ['.p8-card:nth-child(3n)', 'height: 200px'],
    ],
    media: [
      [768, '.md\\:grid-cols-3', 'grid-template-columns: repeat(3, minmax(0, 1fr))'],
      [1024, '.lg\\:grid-cols-5', 'grid-template-columns: repeat(5, minmax(0, 1fr))'],
    ],
  },
  'wf-old-15': {
    base: [['.p8-card:nth-child(2n)', 'aspect-ratio: 3/4']],
    media: [],
  },
  'wf-old-16': {
    base: [
      ['.p8-card:nth-child(3n+2)', 'aspect-ratio: 3/4'],
      ['.p8-card:nth-child(3n)', 'aspect-ratio: 1/1'],
    ],
    media: [],
  },
};

/** 逐块改动摘要（manifest editSummary；§4.2.13 改前→改后文案也在此列明）。 */
const EDIT_SUMMARY = {
  'hl-new-51':
    'RC-1a：根去 h-screen/overflow-hidden；标题带去 h-[35%]/overflow-hidden/flex-shrink-0；图带 h-[65%]→min-h-[420px]、img h-full→h-[420px]；h1 加 break-words + CSS overflow-wrap:anywhere（字号阶梯原样）',
  'hl-new-50':
    'RC-1b：h1 去 whitespace-nowrap；根去 h-screen/overflow-hidden（min-h-screen 保留、字号 7.2vw 原样）',
  'hl-new-56':
    'RC-1c：h1 加 break-words + CSS overflow-wrap:anywhere（68-210px 字号阶梯原样，根无裁切墙保持）',
  'fp-new-08':
    'RC-1d：标题容器去 -rotate-90/origin-center/whitespace-nowrap；main 去 overflow-hidden（字号阶梯与画廊双栏保留）',
  'fp-new-29':
    'r5 追加：APEX_NODE 装饰标签 top-1/2→top-8（390 视口实测压正文 63.5×15px，paircheck-r5 复现），移出正文区、不隐藏不缩字；RC-1a：内层锁屏 h-screen/overflow-hidden→min-h-screen；矩阵外层与 5 个竖条容器全部去 overflow-hidden（竖条线性 mask 渐隐保留，标签偏移不动）',
  'fp-new-32':
    'RC-1a+RC-1e：内层锁屏→min-h-screen；:48 网格去 overflow-hidden；:55 去 line-clamp-3；下区 h-[36vh]→min-h-[36vh]（随内容增高，同锁屏语义；64vh 全景带保留）',
  'fp-new-34':
    'RC-1e：三处 line-clamp-2 移除；三联卡 h-[62vh]/sm:h-[65vh]→min-h-[62vh]/sm:min-h-[65vh] 并去 overflow-hidden（计划「分列自适应增高」语义，去 clamp 后防卡片墙接力裁切）',
  'wf-old-01':
    'RC-2a：循环体整列 3 img→每条目 1 卡 1 img（画幅阶梯 480/320/400 改 p8-card nth-child 3n 三档）；网格→columns-1 sm:2 md:3 lg:4 xl:6 + break-inside-avoid（列数链与原断点映射）',
  'wf-old-02':
    'RC-2c：22 个索引写定格→{{#items}} 单循环每条目 1 背景图格（bg-cover div 形态保留）；容器→columns-2 md:4 xl:6 + break-inside-avoid + p8-cell 6n 画幅循环档；任何条目数可渲染',
  'wf-old-03':
    'r5 验收划定现象类（画幅偏好/统计文案，非空列/空框/重复/缺图布局缺陷）——不修复，派生副本与源一致',
  'wf-old-04':
    'RC-2b/RC-2f：去 lg:col-span-2；网格→columns-1 md:2 lg:3 + break-inside-avoid（间距随原 gap 断点 2/2.5/3rem）；「24 ENTRIES CURATED」→「ENTRIES CURATED」、「INDEX 08 / 24」→「INDEX」、「FETCH NEXT BATCH [08 - 16]」→「FETCH NEXT BATCH」、PH-#counter5 拼接去尾数 5；3 个死按钮 button→span',
  'wf-old-06': 'r5 验收划定现象类（统计文案/画幅偏好）——不修复，派生副本与源一致',
  'wf-old-07':
    'RC-2a：循环体 4 img→每条目 1 卡 1 img（画幅阶梯 580/260/390/310 改 p8-card nth-child 4n 四档）；网格→columns-1 sm:2 md:3 lg:4 xl:5 + break-inside-avoid',
  'wf-old-08': 'r5 验收划定现象类（画幅偏好/统计文案）——不修复，派生副本与源一致',
  'wf-old-09': 'r5 验收划定现象类（画幅偏好）——不修复，派生副本与源一致',
  'wf-old-10-mosaic': 'r5 验收划定现象类（统计文案/死控件，布局零缺陷）——不修复，派生副本与源一致',
  'wf-old-11':
    'RC-2b：去 sm:col-span-2 row-span-2；网格→columns-1 sm:2 md:3 lg:4 xl:6 + break-inside-avoid；p8-card nth-child 3n 画幅 310/240/280 三档恢复错落',
  'wf-old-13':
    'RC-2a/RC-2f：簇内下轨双格删除、上轨 h-[58%]→h-full（每簇 1 img，簇宽 480px 与横滚容器保留）；「INDEX: 72 EXP (8 LOADED)」→「INDEX: DENSE STREAM」、「72 EXPOSURES IN ARCHIVE」→「EXPOSURES IN ARCHIVE」；4 个死按钮 button→span',
  'wf-old-14':
    'RC-2d/RC-2f：TIER_02/TIER_03 幽灵卡删除，三行合并单区单循环 5 卡（TIER_01 标签保留并移至网格外 flex 行）；外层网格 grid-cols-2 md:3 lg:5 + p8-card nth-child 3n 画幅 230/260/200 三档；「TOTAL ENTRIES: 72」→「TOTAL ENTRIES」、「TIERS: 3 INDEPENDENT ROWS」→「LAYOUT: SINGLE GRID」（结构变化后如实），「ALL 72」「ARCHITECTURE 24」徽标移除，「15%」死读数移除（进度条轨道保留）；7 个死按钮 button→span',
  'wf-old-15':
    'RC-2d：Track B 12 个空画框删除，双轨合并单条横滚轨 + 单循环；p8-card nth-child 2n 画幅 16/9 与 3/4 两档交替',
  'wf-old-16':
    'RC-2d：Tier2/Tier3 共 16 个空画框删除，三层合并单轨单循环；p8-card nth-child 3n 画幅 16/9、3/4、1/1 三档交替',
  'fp-new-05':
    'RC-3b：照片层椭圆 mask 两配对类移除（边缘溶解消除、照片完整矩形）；:37 圆环层 mask 保留（装饰未误伤）；失实标签「MASK: ELLIPSE_CENTER」移除并记录',
  'fp-new-10': 'RC-3b：照片层椭圆 mask 两配对类移除（挖空 0-24% 消除）',
  'fp-new-19': 'RC-3b：照片层椭圆 mask 两配对类移除（挖空 0-20% 消除）',
  'fp-new-24': 'RC-3b：照片层椭圆 mask 两配对类移除（挖空 0-38% 消除）',
  'fp-new-28': 'RC-3a：:9/:10/:11 三个 absolute inset-0 前景渐变叠加层移除（两照片层与版式不动）',
  'fp-new-30':
    'RC-3a/RC-3c：右幅照片层去 scale-x-[-1]（镜像消除）；左右幅共 4 个渐变压顶层移除；PLATE A/B 版式保留',
};

/** 追加 CSS 文本（不存在规则表时返回 null）。 */
function buildCssAdditions(id) {
  const table = CSS_RULES[id];
  if (!table) return null;
  const lines = [CSS_MARKER_START];
  for (const [selector, declaration] of table.base) {
    lines.push(`${scope(id, selector)} { ${declaration} }`);
  }
  const byBreakpoint = new Map();
  for (const [px, selector, declaration] of table.media) {
    if (!byBreakpoint.has(px)) byBreakpoint.set(px, []);
    byBreakpoint.get(px).push(`${scope(id, selector)} { ${declaration} }`);
  }
  for (const [px, rules] of [...byBreakpoint.entries()].sort((a, b) => a[0] - b[0])) {
    lines.push(`@media (min-width: ${String(px)}px) {`);
    for (const rule of rules) lines.push(`  ${rule}`);
    lines.push('}');
  }
  lines.push(CSS_MARKER_END);
  return lines.join('\n') + '\n';
}

/** 把 op 列表应用到 HTML。 */
function applyOps(html, blockId) {
  let out = html;
  for (const op of EDIT_OPS[blockId]) {
    if (op.find !== undefined) {
      out = replaceCounted(
        out,
        op.find,
        op.replace,
        op.count,
        `${blockId}:${op.find.slice(0, 48)}`,
      );
    } else if (op.regex) {
      out = replaceRegex(out, op.regex, op.replace, op.count, `${blockId}:${String(op.regex)}`);
    } else if (op.spanify) {
      out = spanifyButton(out, op.spanify, op.label);
    } else if (op.splice) {
      out = spliceDelete(out, op.splice.start, op.splice.end, op.splice.keepCloses, op.label);
    } else if (op.insertBefore !== undefined) {
      const anchor = op.insertBefore;
      const at = out.indexOf(anchor);
      if (at === -1) throw new Error(`insertBefore 锚点缺失 [${blockId}]`);
      out = out.slice(0, at) + op.text + out.slice(at);
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* §6 渲染器（语义对齐 P7 renderPreviewContent / block-render.ts:66-96） */
/* ------------------------------------------------------------------ */
const escapePreviewText = (value) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');

/** 渲染派生模板：仅一对 {{#items}}；counter/index/image/alt/title 透传（image 相对化）。 */
function renderContent(html, samples, imagePrefix) {
  const markers = [];
  let inItems = false;
  let repeated = false;
  for (const match of html.matchAll(/\{\{[\s\S]*?\}\}/g)) {
    const token = match[0];
    const start = match.index;
    const base = { start, end: start + token.length, token };
    if (token === '{{#items}}') {
      if (inItems || repeated) throw new Error('派生模板循环格式不受支持');
      inItems = true;
      repeated = true;
      markers.push({ ...base, kind: 'start' });
    } else if (token === '{{/items}}') {
      if (!inItems) throw new Error('派生模板循环格式不受支持');
      inItems = false;
      markers.push({ ...base, kind: 'end' });
    } else {
      const value = /^\{\{item\.(?:(\d+)\.)?(image|alt|counter|title|index)\}\}$/.exec(token);
      if (!value || (value[1] === undefined) !== inItems) {
        throw new Error(`派生模板含未知绑定：${token}`);
      }
      const index = value[1] === undefined ? undefined : Number(value[1]);
      if (
        index !== undefined &&
        (!Number.isSafeInteger(index) || !['image', 'alt'].includes(value[2]))
      ) {
        throw new Error(`派生模板固定绑定不合法：${token}`);
      }
      markers.push({
        ...base,
        kind: 'value',
        field: value[2],
        ...(index === undefined ? {} : { index }),
      });
    }
  }
  const remainder = html.replaceAll(/\{\{[\s\S]*?\}\}/g, '');
  if (inItems || remainder.includes('{{') || remainder.includes('}}')) {
    throw new Error('派生模板标记不完整');
  }
  const start = markers.find((marker) => marker.kind === 'start');
  const end = markers.find((marker) => marker.kind === 'end');
  if (Boolean(start) !== Boolean(end) || markers.every((marker) => marker.field !== 'image')) {
    throw new Error('派生模板缺少图片绑定或循环结束标记');
  }
  if (start && markers.some((marker) => marker.index !== undefined)) {
    throw new Error('循环模板不能混用固定索引绑定');
  }
  const makeItem = (sample, index) => ({
    image: `${imagePrefix}${sample.sampleImage}`,
    alt: `本地生成示例：${sample.roleTitle}`,
    title: `本地生成示例：${sample.roleTitle}`,
    counter: String(index + 1).padStart(2, '0'),
    index: String(index + 1),
  });
  const replaceValues = (fragment, loopIndex, itemSet = samples) =>
    fragment.replace(
      /\{\{item\.(?:(\d+)\.)?(image|alt|counter|title|index)\}\}/g,
      (token, fixed, field) => {
        const index = fixed === undefined ? loopIndex : Number(fixed);
        if (!Number.isInteger(index) || index < 0 || index >= itemSet.length) {
          throw new Error(`派生模板引用了不存在的示例图片：${token}`);
        }
        const value = makeItem(itemSet[index], index)[field];
        return field === 'image' ? value : escapePreviewText(value);
      },
    );
  let rendered;
  if (start && end) {
    const prefix = html.slice(0, start.start);
    const template = html.slice(start.end, end.start);
    const suffix = html.slice(end.end);
    const repeated = samples
      .map((_sample, index) => replaceValues(template, index, samples))
      .join('');
    rendered = replaceValues(prefix, 0) + repeated + replaceValues(suffix, 0);
  } else {
    rendered = replaceValues(html, 0);
  }
  if (/\{\{|\}\}/.test(rendered)) throw new Error('渲染仍有未替换的模板占位符');
  return rendered;
}

/** 确定性页面壳（结构照抄 P7 §1 亲读；CSP 禁脚本 + 示例声明条 + 派生样式链接）。 */
function pageShell(blockId, variant, content) {
  const title = `${escapePreviewText(blockId)} - ${escapePreviewText(variant)}`;
  return [
    '<!doctype html><html lang="zh-CN"><head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1">',
    "<meta http-equiv=\"Content-Security-Policy\" content=\"script-src 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'\">",
    `<title>${title}</title>`,
    '<link rel="stylesheet" href="../../derived/' + blockId + '/style.css">',
    '<style>body{margin:0}.sample-notice{box-sizing:border-box;padding:8px 12px;background:#fff7d6;color:#493b00;font:14px/1.4 system-ui,sans-serif}</style>',
    '</head><body>',
    '<aside class="sample-notice">以下图片为本地生成的示例填充，不是原设计图片；仅用于查看版面。本页为 W16-S7-P8 修复后派生预览（review-only）。</aside>',
    content,
    '</body></html>',
  ].join('');
}

/** 修复后预览产物全集（文件名 → 生成函数）。 */
function buildRepairOutputs(crossIndex, derivedHtml) {
  const selected = crossIndex.images.selected;
  const bucketDedup = [...new Map(selected.map((sample) => [sample.bucket, sample])).values()];
  const items5 = bucketDedup.slice(0, 5);
  const IMAGE_PREFIX = '../../../w16-s7-p6-asset-review/';
  const outputs = new Map();
  const emit = (name, content) => {
    if (/\{\{|\}\}/.test(content)) throw new Error(`产物残留占位符：${name}`);
    outputs.set(name, Buffer.from(content, 'utf8'));
  };

  for (const blockId of BLOCKS) {
    const html = substituteIcons(derivedHtml(blockId), blockId);
    if (blockId === 'wf-old-02') {
      emit(
        `${blockId}.html`,
        pageShell(blockId, 'repaired', renderContent(html, items5, IMAGE_PREFIX)),
      );
      emit(
        `${blockId}-5items.html`,
        pageShell(
          blockId,
          'repaired-5items',
          renderContent(html, selected.slice(0, 5), IMAGE_PREFIX),
        ),
      );
      emit(
        `${blockId}-22items.html`,
        pageShell(
          blockId,
          'repaired-22items',
          renderContent(html, selected.slice(0, 22), IMAGE_PREFIX),
        ),
      );
      continue;
    }
    const sample = renderContent(html, items5, IMAGE_PREFIX);
    emit(`${blockId}.html`, pageShell(blockId, 'repaired', sample));
    if (CLASS1.includes(blockId)) {
      emit(
        `${blockId}-stress.html`,
        pageShell(blockId, 'repaired-stress', applyStressEdits(blockId, sample)),
      );
    }
  }
  return outputs;
}

/* ------------------------------------------------------------------ */
/* 探针文案映射（与 scripts/w16-s7-p8-repro-minimal-title.mjs:50-139   */
/* 逐条相同；仅 fp-new-32/34 的描述锚点随修复后 DOM 调整——line-clamp   */
/* 类已被本轮修复移除，锚点改用其余类串，探针文案本身不变）            */
/* ------------------------------------------------------------------ */
const T = {
  twoWordA: '结构与瞬间的构成',
  twoWordB: '透视与叙事的边界',
  site16: '山川与日常：一个摄影师的行走笔记',
  desc90:
    '混凝土表面在低角度晨光下显出细密的颗粒与裂隙，阴影沿着结构的缝隙缓慢移动，画面在严格的秩序与偶然的光斑之间保持着一种克制的平衡，近乎沉默地记录下城市清晨的姿态。',
};

const STRESS_EDITS = {
  'hl-new-51': [
    { find: 'STRUCTURAL', replace: T.twoWordA, count: 1 },
    { find: 'PERSPECTIVE', replace: T.twoWordB, count: 1 },
  ],
  'hl-new-50': [{ find: 'MONOLITHIC HORIZON', replace: T.site16, count: 1 }],
  'hl-new-56': [{ find: 'MONOLITH // 01', replace: '结构与瞬间 // 01', count: 1 }],
  'fp-new-08': [
    { find: 'OPTICAL FLUX', replace: '光学流变：非对称出血的构图实验与反差叙事', count: 1 },
  ],
  'fp-new-29': [
    { regex: /(w16s3-fp-new-29">\s*)RASTER(\s*<)/g, replace: '$1序列与节奏$2', count: 1 },
    { find: 'CADENCE', replace: '城市的几何秩序', count: 1 },
  ],
  'fp-new-32': [
    { find: 'INVERTED', replace: '倒置的虚空', count: 1 },
    { regex: /(w16s3-fp-new-32">)VOID(<\/span>)/g, replace: '$1城市的几何秩序$2', count: 1 },
    {
      regex:
        /(<p class="font-body-sm text-body-sm text-on-surface-variant mt-2\.5 max-w-lg leading-relaxed" data-psb-instance="w16s3-fp-new-32">)[^<]*(<\/p>)/g,
      replace: `$1${T.desc90}$2`,
      count: 1,
    },
  ],
  'fp-new-34': [
    { find: 'VERTICAL CANTILEVER', replace: '竖向悬挑的混凝土结构', count: 1 },
    { find: 'DIALECTIC MASS', replace: '对偶质量与力学平衡', count: 1 },
    { find: 'OBLIQUE HORIZON', replace: '斜向地平线与消失点', count: 1 },
    {
      regex:
        /(<p class="font-body-sm text-on-surface-variant mb-4" data-psb-instance="w16s3-fp-new-34">)[^<]*(<\/p>)/g,
      replace: `$1${T.desc90}$2`,
      count: 3,
    },
  ],
};

function applyStressEdits(blockId, rendered) {
  let out = rendered;
  for (const edit of STRESS_EDITS[blockId]) {
    if (edit.regex) {
      out = replaceRegex(
        out,
        edit.regex,
        edit.replace,
        edit.count,
        `${blockId}-stress:${String(edit.regex)}`,
      );
    } else {
      out = replaceCounted(
        out,
        edit.find,
        edit.replace,
        edit.count,
        `${blockId}-stress:${edit.find}`,
      );
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* manifest                                                            */
/* ------------------------------------------------------------------ */
function writeManifest(phase) {
  const entries = BLOCKS.map((id) => {
    const files = ['index.html', 'style.css'].map((role) => {
      const source = readFileSync(srcPath(id, role));
      const derived = readFileSync(derivedPath(id, role));
      return {
        role,
        sourceRelPath: `${BLOCK_ADAPTED}/${id}/${role}`,
        sourceSha256: sha256(source),
        derivedRelPath: `${P8}/derived/${id}/${role}`,
        derivedSha256: sha256(derived),
        ...(role === 'index.html'
          ? { editSummary: phase === 'sync' ? '(sync：源样复制，未修复)' : EDIT_SUMMARY[id] }
          : {}),
      };
    });
    return { id, files };
  });
  const manifest = { generatedBy: 'scripts/w16-s7-p8-build-derived.mjs', phase, entries };
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  return manifest;
}

function listFilesRecursive(dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name).replaceAll('\\', '/');
    if (entry.isDirectory()) out.push(...listFilesRecursive(full));
    else out.push(full);
  }
  return out.sort();
}

/* ------------------------------------------------------------------ */
/* 模式分发                                                            */
/* ------------------------------------------------------------------ */
const args = process.argv.slice(2);
const has = (flag) => args.includes(flag);
const mode = has('--sync')
  ? 'sync'
  : has('--apply')
    ? 'apply'
    : has('--render-source')
      ? 'render-source'
      : has('--render')
        ? 'render'
        : has('--verify')
          ? 'verify'
          : has('--backflow')
            ? 'backflow'
            : null;
if (
  !mode ||
  args.filter((arg) => arg.startsWith('--')).length !==
    ((has('--render') || has('--render-source')) && has('--write') ? 2 : 1)
) {
  console.error(
    '用法：node scripts/w16-s7-p8-build-derived.mjs --sync | --apply | --render [--write] | --render-source [--write] | --verify | --backflow',
  );
  process.exit(2);
}

const loadDerived = (id) => readFileSync(derivedPath(id, 'index.html'), 'utf8');

if (mode === 'sync') {
  if (existsSync(DERIVED_DIR)) {
    console.error(
      `--sync 目标目录已存在，禁止覆盖：${DERIVED_DIR}（如需重建先整目录删除本轮 derived/）`,
    );
    process.exit(1);
  }
  mkdirSync(DERIVED_DIR, { recursive: true });
  for (const id of BLOCKS) {
    mkdirSync(derivedPath(id, ''), { recursive: true });
    for (const role of ['index.html', 'style.css']) {
      const source = readFileSync(srcPath(id, role));
      writeFileSync(derivedPath(id, role), source);
    }
  }
  const manifest = writeManifest('sync');
  console.log(
    `--sync 完成：${String(BLOCKS.length)} 块 × 2 文件复制，manifest 记 ${String(manifest.entries.length)} 项（sync 阶段哈希）`,
  );
} else if (mode === 'apply') {
  if (!existsSync(MANIFEST_PATH)) {
    console.error('--apply 前须先 --sync（manifest 缺失）');
    process.exit(1);
  }
  let cssBlocks = 0;
  let unchangedBlocks = 0;
  for (const id of BLOCKS) {
    const ops = EDIT_OPS[id];
    if (ops === undefined) {
      // r5 验收划定现象类：零改动（派生副本与源一致），manifest editSummary 已注明
      unchangedBlocks += 1;
      continue;
    }
    if (!Array.isArray(ops)) throw new Error(`EDIT_OPS[${String(id)}] 不是操作数组`);
    const html = loadDerived(id);
    const edited = applyOps(html, id);
    writeFileSync(derivedPath(id, 'index.html'), edited, 'utf8');
    const additions = buildCssAdditions(id);
    if (additions !== null) {
      const cssPath = derivedPath(id, 'style.css');
      const css = readFileSync(cssPath, 'utf8');
      if (css.includes(CSS_MARKER_START)) {
        throw new Error(`派生 CSS 已含增补标记，疑似重复 --apply：${id}`);
      }
      writeFileSync(cssPath, css + additions, 'utf8');
      cssBlocks += 1;
    }
  }
  writeManifest('apply');
  console.log(
    `--apply 完成：${String(BLOCKS.length - unchangedBlocks)} 块修复应用（${String(cssBlocks)} 块追加了 CSS 增补；${String(unchangedBlocks)} 块现象类零改动），manifest 更新为修复后哈希`,
  );
} else if (mode === 'render-source') {
  // r5 同输入前后配对：用与 --render 完全相同的渲染器、条目集（bucket 去重前 5 / wf-old-02 前 22）
  // 与页面壳渲染「源模板」（block-adapted 缺陷态原件），输出 previews/source-r5/——
  // before 与 repaired 的唯一差异即模板修复本身（照片、顺序、文案、视端口径一致）。
  const crossIndex = JSON.parse(readFileSync(CROSS_INDEX, 'utf8'));
  const selected = crossIndex.images.selected;
  const bucketDedup = [...new Map(selected.map((sample) => [sample.bucket, sample])).values()];
  const items5 = bucketDedup.slice(0, 5);
  const IMAGE_PREFIX = '../../../w16-s7-p6-asset-review/';
  const SOURCE_R5_IDS = [
    'hl-new-50',
    'hl-new-51',
    'hl-new-56',
    'fp-new-08',
    'fp-new-29',
    'fp-new-32',
    'fp-new-34',
    'fp-new-05',
    'fp-new-10',
    'fp-new-19',
    'fp-new-24',
    'fp-new-28',
    'fp-new-30',
  ];
  const SOURCE_R5_DIR = join(REPO, P8, 'previews', 'source-r5');
  const emitSource = (name, content) => {
    if (/\{\{|\}\}/.test(content)) throw new Error(`源渲染残留占位符：${name}`);
    const target = join(SOURCE_R5_DIR, name);
    if (existsSync(target)) throw new Error(`目标已存在，禁止覆盖：${target}`);
    writeFileSync(target, Buffer.from(content, 'utf8'));
  };
  mkdirSync(SOURCE_R5_DIR, { recursive: true });
  let rendered = 0;
  for (const id of SOURCE_R5_IDS) {
    emitSource(
      `${id}.html`,
      pageShell(
        id,
        'source-r5',
        renderContent(
          substituteIcons(readFileSync(srcPath(id, 'index.html'), 'utf8'), id),
          items5,
          IMAGE_PREFIX,
        ),
      ),
    );
    rendered += 1;
  }
  // wf-old-02：22 容量源渲染（可渲染，作 before）；5 容量源渲染预期失败——失败原文即
  // 「真实项目照片不足 22 张整块不渲染」的直接证据，写入 evidence。
  const wf02Source = substituteIcons(
    readFileSync(srcPath('wf-old-02', 'index.html'), 'utf8'),
    'wf-old-02',
  );
  emitSource(
    'wf-old-02-22items.html',
    pageShell(
      'wf-old-02',
      'source-r5-22items',
      renderContent(wf02Source, selected.slice(0, 22), IMAGE_PREFIX),
    ),
  );
  rendered += 1;
  const failPath = join(REPO, P8, 'evidence', 'r5-wf-old-02-source-5items-render-failure.txt');
  if (existsSync(failPath)) throw new Error(`目标已存在，禁止覆盖：${failPath}`);
  try {
    renderContent(wf02Source, selected.slice(0, 5), IMAGE_PREFIX);
    writeFileSync(
      failPath,
      '意外：源模板以 5 条目渲染成功（与 r1 复现结论不符），需人工复核',
      'utf8',
    );
    console.log('警告：wf-old-02 源 5 条目渲染未按预期失败，已留档');
  } catch (error) {
    writeFileSync(
      failPath,
      `源模板 + 5 条目输入渲染失败（预期，整块不渲染缺陷的直接证据）：
${String(error)}`,
      'utf8',
    );
  }
  console.log(
    `--render-source 完成：${String(rendered)} 份源态渲染页 → previews/source-r5/（${String(SOURCE_R5_IDS.length)} 对象 + wf-old-02 22 容量版；5 容量失败证据另存 evidence）`,
  );
} else if (mode === 'render') {
  const crossIndex = JSON.parse(readFileSync(CROSS_INDEX, 'utf8'));
  const outputs = buildRepairOutputs(crossIndex, loadDerived);
  if (has('--write')) {
    mkdirSync(REPAIRED_DIR, { recursive: true });
    for (const [name, bytes] of outputs) {
      const target = join(REPAIRED_DIR, name);
      if (existsSync(target)) throw new Error(`目标已存在，禁止覆盖：${name}`);
      writeFileSync(target, bytes);
    }
    console.log(`--render --write 完成：${String(outputs.size)} 份修复后预览 → ${REPAIRED_DIR}`);
  } else {
    console.log(`--render 试算完成：${String(outputs.size)} 份（未写盘）`);
  }
} else if (mode === 'backflow') {
  // 授权回流（2026-11-19 站长拍板「授权回流」）：把 derived 修复副本写回 block-adapted 原位。
  // 前置守卫（任一不符即整批中止、零写入）：
  //   1) manifest 存在且 phase === 'apply'（防止重复回流/跳步）；
  //   2) 仓外 pre-backflow 快照逐文件存在且哈希 == manifest.sourceSha256（回滚唯一依据，PSB_P8_BACKFLOW_SNAPSHOT 指定）；
  //   3) 原位当前字节 == 快照（即与 manifest 源哈希一致，未被漂移）。
  // 动作：derived → 原位（字节已同则跳过记 no-op）；写后逐文件 read-back 复核原位 == derived；
  //       manifest 更新 phase='backflow'，sourceSha256 ← 回流后哈希（== derivedSha256），
  //       变化项的缺陷前哈希留档 manifest.preBackflow。
  if (!existsSync(MANIFEST_PATH)) {
    console.error('--backflow 前须先 --sync/--apply（manifest 缺失）');
    process.exit(1);
  }
  const prev = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  if (prev.phase !== 'apply') {
    console.error(
      `--backflow 仅允许在 phase='apply' 清单上执行（当前 phase=${String(prev.phase)}）`,
    );
    process.exit(1);
  }
  const SNAP = (process.env.PSB_P8_BACKFLOW_SNAPSHOT ?? '').replace(/\/+$/, '');
  if (!SNAP) {
    console.error('--backflow 需要 PSB_P8_BACKFLOW_SNAPSHOT=<仓外 pre-backflow 快照目录>');
    process.exit(2);
  }
  const prevSha = new Map();
  for (const entry of prev.entries) {
    for (const file of entry.files) prevSha.set(`${entry.id}/${file.role}`, file.sourceSha256);
  }
  const problems = [];
  for (const id of BLOCKS) {
    for (const role of ['index.html', 'style.css']) {
      const key = `${id}/${role}`;
      const snapFile = join(SNAP, `${BLOCK_ADAPTED}/${id}/${role}`);
      const snapBuf = existsSync(snapFile) ? readFileSync(snapFile) : null;
      if (!snapBuf || sha256(snapBuf) !== prevSha.get(key)) {
        problems.push(`快照缺失或不符：${key}`);
        continue;
      }
      const srcBuf = readFileSync(srcPath(id, role));
      if (!srcBuf.equals(snapBuf)) problems.push(`原位已漂移（与快照不符）：${key}`);
    }
  }
  if (problems.length > 0) {
    console.error(`--backflow 前置守卫未过，零写入：\n${problems.join('\n')}`);
    process.exit(1);
  }
  let written = 0;
  let noop = 0;
  for (const id of BLOCKS) {
    for (const role of ['index.html', 'style.css']) {
      const derivedBuf = readFileSync(derivedPath(id, role));
      const sourcePath = srcPath(id, role);
      if (!readFileSync(sourcePath).equals(derivedBuf)) {
        writeFileSync(sourcePath, derivedBuf);
        written += 1;
      } else {
        noop += 1;
      }
    }
  }
  const readback = [];
  for (const id of BLOCKS) {
    for (const role of ['index.html', 'style.css']) {
      if (!readFileSync(srcPath(id, role)).equals(readFileSync(derivedPath(id, role)))) {
        readback.push(`${id}/${role}`);
      }
    }
  }
  if (readback.length > 0) {
    console.error(`--backflow 写后复核失败（原位 != 派生）：\n${readback.join('\n')}`);
    process.exit(1);
  }
  const manifest = writeManifest('backflow');
  const pre = {};
  for (const entry of manifest.entries) {
    for (const file of entry.files) {
      const old = prevSha.get(`${entry.id}/${file.role}`);
      if (old !== undefined && old !== file.sourceSha256) pre[`${entry.id}/${file.role}`] = old;
    }
  }
  manifest.preBackflow = {
    note: '回流前缺陷态源哈希（原位修复前），供回滚对账；仓外 pre-backflow/ 快照为其字节原件',
    hashes: pre,
  };
  writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(
    `--backflow 完成：写回 ${String(written)}、字节已同跳过 ${String(noop)}；read-back 全符；manifest phase=backflow（${String(Object.keys(pre).length)} 项缺陷前哈希留档）`,
  );
} else {
  // --verify：只读
  const problems = [];
  if (!existsSync(MANIFEST_PATH)) {
    console.error('--verify：manifest 缺失（先 --sync / --apply）');
    process.exit(1);
  }
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  if (manifest.generatedBy !== 'scripts/w16-s7-p8-build-derived.mjs')
    problems.push('manifest.generatedBy 不符');
  if (manifest.entries.length !== BLOCKS.length)
    problems.push(`manifest 条目数 ${String(manifest.entries.length)} ≠ ${String(BLOCKS.length)}`);
  for (const entry of manifest.entries) {
    if (!BLOCKS.includes(entry.id)) problems.push(`manifest 含未知块：${entry.id}`);
    for (const file of entry.files) {
      const sourceNow = sha256(readFileSync(join(REPO, file.sourceRelPath)));
      const derivedNow = sha256(readFileSync(join(REPO, file.derivedRelPath)));
      if (sourceNow !== file.sourceSha256)
        problems.push(`${entry.id}/${file.role}：源哈希漂移（保护面被改写？）`);
      if (derivedNow !== file.derivedSha256)
        problems.push(`${entry.id}/${file.role}：派生哈希不符（被手改？）`);
    }
  }
  if (manifest.phase === 'backflow') {
    for (const entry of manifest.entries) {
      for (const file of entry.files) {
        if (file.sourceSha256 !== file.derivedSha256)
          problems.push(
            `${entry.id}/${file.role}：backflow 阶段源哈希应等于派生哈希（原位==副本）`,
          );
      }
    }
    if (!manifest.preBackflow || manifest.preBackflow.hashes === undefined)
      problems.push('backflow 阶段 manifest 应带 preBackflow.hashes 缺陷前留档');
  }
  const derivedFiles = listFilesRecursive(DERIVED_DIR).map((full) =>
    full.slice(DERIVED_DIR.length + 1),
  );
  const derivedExpected = [
    ...BLOCKS.flatMap((id) => [`${id}/index.html`, `${id}/style.css`]),
    'manifest.json',
  ].sort();
  if (derivedFiles.join('|') !== derivedExpected.join('|'))
    problems.push('derived/ 目录含清单外或缺失文件');
  const repairedOnDisk = existsSync(REPAIRED_DIR)
    ? listFilesRecursive(REPAIRED_DIR).map((full) => full.slice(REPAIRED_DIR.length + 1))
    : [];
  const crossIndex = JSON.parse(readFileSync(CROSS_INDEX, 'utf8'));
  const expectedOutput = buildRepairOutputs(crossIndex, loadDerived);
  const expected = [...expectedOutput.keys()].sort();
  if (repairedOnDisk.join('|') !== expected.join('|')) {
    problems.push(
      `previews/repaired/ 与清单不符：盘上 ${String(repairedOnDisk.length)} 份，期望 ${String(expected.length)} 份`,
    );
  }
  for (const name of expected) {
    const onDisk = readFileSync(join(REPAIRED_DIR, name));
    const rerendered = expectedOutput.get(name);
    if (rerendered === undefined || onDisk.compare(rerendered) !== 0)
      problems.push(`${name}：重算与盘上字节不一致`);
    if (onDisk.includes('{{')) problems.push(`${name}：残留 {{ 占位符`);
  }
  // 16 拒收块零进入（计划 §10.5）
  const repairedText = expected.map((name) => name).join('|');
  for (const rejected of REJECTED_16) {
    if (repairedText.includes(rejected)) problems.push(`拒收块 ${rejected} 出现在 repaired 清单`);
  }
  for (const name of expected) {
    const bytes = readFileSync(join(REPAIRED_DIR, name), 'utf8');
    for (const rejected of REJECTED_16) {
      if (bytes.includes(`w16s3-${rejected}`))
        problems.push(`${name}：残留拒收块实例属性 ${rejected}`);
    }
  }
  if (problems.length > 0) {
    console.error(`--verify 失败（${String(problems.length)} 项）：`);
    for (const problem of problems) console.error(`  - ${problem}`);
    process.exit(1);
  }
  console.log(
    `--verify 通过：${String(BLOCKS.length)} 块源/派生哈希一致，${String(expected.length)} 份预览重算逐字节一致，拒收块 16 个零进入`,
  );
}
