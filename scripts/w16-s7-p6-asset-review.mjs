/**
 * W16 S7 P6 全量资产审阅交叉索引与离线审阅页生成器（review-only）。
 *
 * 职责（执行令里程碑 M1/M2）：
 *   1. 把 P4 的 101 项权威矩阵、85 个适配产物、16 个拒收项、P5 的 85 个系统字体派生、
 *      54 张生成图来源清单、32 张示例站选图对齐成一份机器交叉索引（cross-index.json）。
 *   2. 生成一个自包含的本地审阅页（index.html，数据内嵌，双击即可离线打开）：
 *      按 ID 搜索、按状态过滤；85 个适配项并列查看原稿（沙箱禁脚本）与适配稿并可打开
 *      P5 派生稿及其指纹/处置；16 个拒收项只显示拒收原因与既有证据，不伪造预览。
 *   3. 32 张示例站成品图本地副本（sample-images/，复制而非移动，源不动）。
 *
 * 边界（执行令硬约束，本脚本逐条落实）：
 *   - 只写输出目录（默认 apps/site-runtime/review-assets/w16-s7-p6-asset-review/），
 *     输出目录出现非本脚本产物即中止；绝不触碰归档/草稿/适配/派生/registry/源图目录。
 *   - 不访问网络；页面零远程资源；归档原稿加载前逐块核验「无脚本标签 + 无外链引用」，
 *     不满足则该块标记为不可安全预览，页面改示文件清单与原因。
 *   - 用户声明（2026-11-17：Stitch 设计导出与 Qwen 生成图允许用于本项目）只记为用户声明，
 *     不同时改写 license=unknown / designOrigin=declared-only / productionAdmission=blocked。
 *   - 幂等：输出只由输入决定，无时钟；`--verify` 逐字节比对既有输出；`--write` 才落盘。
 *
 * 用法：
 *   node scripts/w16-s7-p6-asset-review.mjs             # 计算 + 全量校验 + 报告（不写盘）
 *   node scripts/w16-s7-p6-asset-review.mjs --write     # 落盘到输出目录（幂等，可重跑）
 *   node scripts/w16-s7-p6-asset-review.mjs --verify    # 与既有输出逐字节比对（只读）
 *   node scripts/w16-s7-p6-asset-review.mjs --out <dir> # 输出到指定目录（单测用临时目录）
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR_REL = 'apps/site-runtime/review-assets/w16-s7-p6-asset-review';
const DEFAULT_OUT_DIR = join(REPO_ROOT, ...OUT_DIR_REL.split('/'));
/** 批日期（执行令声明日），固定常量——输出不含任何运行时时钟，保证幂等。 */
const BATCH_DATE = '2026-11-17';

/**
 * 16 个拒收项的处置裁定（2026-11-18 站长当场裁定，固定常量保证确定性）：
 * 全部「保持拒收」。这不是重判也不是升格——拒收结论与登记隔离状态原样保持；
 * 裁定闭合的是 P4 遗留的「处置未定」缺口（rejection-disposition-decision）。
 * 重开条件：仅当修复所需材料/工具到位并另开适配批次，或站长明确要求淘汰/替换时，
 * 方可另行处置；在此之前 16 项不进入 review 构建、不进入生产候选、registry 不动。
 */
const REJECTION_DISPOSITION = {
  decision: 'keep-rejected',
  decidedAt: '2026-11-18',
  decidedBy: '站长（用户，2026-11-18 当场裁定）',
  scope: 'all-16',
  note: '16 项全部保持 adaptation-rejected：不重判、不升格、不重跑适配、不删除资产；本次裁定只闭合 P4 的 rejection-disposition-decision 缺口，不改变任何拒收结论与登记隔离状态。',
  reopenConditions: [
    '修复所需材料或适配工具到位，并另开适配批次（不由审阅批执行）',
    '站长明确要求淘汰或替换（另行决策，不改变本裁定记录）',
  ],
  effects: ['不进入 review 构建与派生', '不进入生产候选', '生产 registry 与官方组合门槛不动'],
};

// ---- 规范 JSON 与草稿 digest（与 packages/templates/src/family.ts 同一规范，§16.4）----

function canonicalJson(value) {
  if (value === null) return 'null';
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) {
        throw new TypeError('canonical json does not support non-finite numbers');
      }
      return JSON.stringify(value);
    case 'object':
      break;
    default:
      throw new TypeError(`canonical json does not support ${typeof value}`);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

function computeManifestDigest(manifest) {
  const copy = { ...manifest };
  delete copy.digest;
  return createHash('sha256').update(canonicalJson(copy)).digest('hex');
}

// ---- 小工具 ----

function sha256Bytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function readRepoFile(rel) {
  return readFileSync(join(REPO_ROOT, ...rel.split('/')));
}

function readRepoJson(rel) {
  return JSON.parse(readRepoFile(rel).toString('utf8'));
}

function repoFileExists(rel) {
  return existsSync(join(REPO_ROOT, ...rel.split('/')));
}

/** blockId 只允许小写字母数字与连字符，防止路径注入。 */
function assertSafeBlockId(id) {
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error(`非法 blockId：${id}`);
}

/** 生成图文件名只允许字母数字点连字符下划线（清单登记名形态）。 */
function assertSafeImageName(name) {
  if (!/^[A-Za-z0-9._-]+$/.test(name)) throw new Error(`非法图片文件名：${name}`);
}

class Checks {
  constructor() {
    this.list = [];
  }

  add(id, pass, detail = '') {
    this.list.push({ id, pass, detail });
    return pass;
  }

  get failures() {
    return this.list.filter((item) => !item.pass);
  }

  get passedCount() {
    return this.list.filter((item) => item.pass).length;
  }
}

// ---- 输入（只读；逐个登记指纹）----

const INPUT_PATHS = {
  p4Matrix: 'docs/dev/w16-s7-p4-provenance-audit-matrix.json',
  p5Manifest: 'apps/site-runtime/review-assets/system-fonts/manifest.json',
  sourceInventory: 'examples/local-photo-site/manifest/source-inventory.json',
  selection: 'examples/local-photo-site/manifest/selection.json',
  assets: 'examples/local-photo-site/site-project/content/assets.json',
  registry: 'apps/site-runtime/style-families/black-gold/family.json',
};

function loadInputs() {
  const fingerprints = {};
  const loaded = {};
  for (const [key, rel] of Object.entries(INPUT_PATHS)) {
    const bytes = readRepoFile(rel);
    fingerprints[key] = { path: rel, sha256: sha256Bytes(bytes), bytes: bytes.length };
    loaded[key] = JSON.parse(bytes.toString('utf8'));
  }
  return { ...loaded, fingerprints };
}

// ---- 块级校验与条目构建（101 项）----

const ORIGINAL_PREVIEW_CHECKS = [
  { id: 'html-no-script-tag', target: 'html', test: (text) => !/<script[\s>]/i.test(text) },
  {
    id: 'html-no-remote-attr',
    target: 'html',
    test: (text) => !/(?:\s(?:src|href|poster)\s*=\s*["']?\s*)(?:https?:)?\/\//i.test(text),
  },
  { id: 'css-no-import', target: 'css', test: (text) => !/@import\b/i.test(text) },
  {
    id: 'css-no-remote-url',
    target: 'css',
    test: (text) => !/url\(\s*["']?\s*(?:https?:)?\/\//i.test(text),
  },
];

/**
 * 原稿可否安全预览的分类（纯函数，便于单测）：禁脚本沙箱只挡脚本，挡不住子资源请求，
 * 因此归档 HTML/CSS 必须先核验「无脚本标签 + 无外链引用」；任一命中即不可安全预览，
 * 页面改示文件清单与原因。这不是失败检查，是分类事实。
 */
function classifyOriginalPreview(archiveHtmlText, archiveCssText) {
  const failed = [];
  for (const check of ORIGINAL_PREVIEW_CHECKS) {
    const text = check.target === 'html' ? archiveHtmlText : archiveCssText;
    if (!check.test(text)) failed.push(check.id);
  }
  return failed;
}

/** 逐块核对四级指纹并产出交叉索引条目；任何不一致都记为失败检查。 */
function buildBlockEntry(matrix, p5ManifestByBlock, p5DerivationVersion, checks) {
  const id = matrix.blockId;
  assertSafeBlockId(id);
  const entry = {
    blockId: id,
    partition: matrix.partition,
    category: matrix.category,
    sourceFamily: matrix.sourceFamily,
    pageKinds: matrix.pageKinds,
    status: matrix.adaptationStatus === 'adaptation-rejected' ? 'rejected' : 'adapted',
    source: {
      archive: matrix.paths.archive,
      archiveManifest: matrix.paths.archiveManifest,
      draft: matrix.paths.draft,
    },
    script: { present: Boolean(matrix.script?.present), status: matrix.script?.status ?? null },
    facts: {
      designOrigin: matrix.designOrigin?.status ?? 'unknown',
      designOriginDeclared: matrix.designOrigin?.declared ?? null,
      license: matrix.license?.status ?? 'unknown',
      humanSourceVisual: matrix.humanSourceVisual?.status ?? 'not-executed',
      productionAdmission: matrix.productionAdmission?.status ?? 'unknown',
      adaptedFontStatus: matrix.fonts?.adaptedFontStatus ?? null,
    },
    gaps: Array.isArray(matrix.gaps) ? matrix.gaps : [],
    rejection: null,
    derivation: null,
    previews: { original: null, adapted: null, derived: null, derivedPreviewPage: null },
    evidence: [],
    shas: {},
    bytes: {},
  };

  // 归档三件套存在性与 SHA（归档字节即证据）
  const archiveHtmlRel = `${matrix.paths.archive}/index.html`;
  const archiveCssRel = `${matrix.paths.archive}/style.css`;
  for (const rel of [
    archiveHtmlRel,
    archiveCssRel,
    matrix.paths.archiveManifest,
    matrix.paths.draft,
  ]) {
    if (!checks.add(`block:${id}:file-exists`, repoFileExists(rel), rel)) return entry;
  }
  const archiveHtml = readRepoFile(archiveHtmlRel);
  const archiveCss = readRepoFile(archiveCssRel);
  const archiveManifest = readRepoJson(matrix.paths.archiveManifest);
  const draft = readRepoJson(matrix.paths.draft);

  entry.shas.archiveHtml = sha256Bytes(archiveHtml);
  entry.shas.archiveCss = sha256Bytes(archiveCss);
  entry.bytes.archiveHtml = archiveHtml.length;
  entry.bytes.archiveCss = archiveCss.length;
  checks.add(
    `block:${id}:archive-html-sha`,
    entry.shas.archiveHtml === matrix.copyChain.archive.html.sha256 &&
      entry.shas.archiveHtml === archiveManifest.source?.sha256?.html &&
      entry.shas.archiveHtml === draft.provenance?.sourceSha256?.html,
    `实际 ${entry.shas.archiveHtml}`,
  );
  checks.add(
    `block:${id}:archive-css-sha`,
    entry.shas.archiveCss === matrix.copyChain.archive.css.sha256 &&
      entry.shas.archiveCss === archiveManifest.source?.sha256?.css &&
      entry.shas.archiveCss === draft.provenance?.sourceSha256?.css,
    `实际 ${entry.shas.archiveCss}`,
  );

  // 草稿 digest 规范重算（排除 digest 字段后的规范 JSON SHA-256）
  const recomputedDigest = computeManifestDigest(draft);
  entry.shas.draftDigest = recomputedDigest;
  checks.add(
    `block:${id}:draft-digest`,
    recomputedDigest === draft.digest && recomputedDigest === matrix.copyChain.draft.digest,
    `重算 ${recomputedDigest}`,
  );

  // 原稿可否安全预览（分类事实，不是失败检查；不可安全预览时页面示文件清单与原因）
  const previewFailures = classifyOriginalPreview(
    archiveHtml.toString('utf8'),
    archiveCss.toString('utf8'),
  );
  const archiveFiles = ['index.html', 'style.css'];
  if (entry.script.present) archiveFiles.push('script.mjs');
  entry.previews.original =
    previewFailures.length === 0
      ? { kind: 'sandbox-iframe', safe: true, files: archiveFiles }
      : { kind: 'not-previewable', safe: false, reason: previewFailures, files: archiveFiles };
  checks.add(
    `block:${id}:original-preview-classification`,
    true,
    previewFailures.length === 0 ? 'safe' : `not-previewable:${previewFailures.join(',')}`,
  );

  // 拒收项：只核对拒收记录一致性与「无适配产物、无派生物」；绝不产出任何预览
  if (entry.status === 'rejected') {
    const rejectionRel = matrix.paths.rejectionRecord;
    checks.add(
      `block:${id}:rejection-record-exists`,
      Boolean(rejectionRel) && repoFileExists(rejectionRel),
      rejectionRel ?? '矩阵未登记拒收记录路径',
    );
    if (rejectionRel && repoFileExists(rejectionRel)) {
      const record = readRepoJson(rejectionRel);
      checks.add(
        `block:${id}:rejection-record-matches-matrix`,
        record.adaptationStatus === 'adaptation-rejected' &&
          matrix.rejection?.code === 'block.adaptation_unsupported' &&
          Array.isArray(record.diagnostics) &&
          record.diagnostics.length > 0,
        `code=${String(record.adaptationStatus)}`,
      );
      entry.rejection = {
        code: matrix.rejection?.code ?? 'block.adaptation_unsupported',
        reasons: matrix.rejection?.reasons ?? [],
        s7Reasons: matrix.rejection?.s7Reasons ?? [],
        diagnostics: (record.diagnostics ?? []).map((d) => ({
          code: d.code,
          reason: d.params?.reason ?? null,
        })),
        record: rejectionRel,
        note: matrix.rejection?.note ?? null,
      };
      entry.disposition = {
        decision: REJECTION_DISPOSITION.decision,
        decidedAt: REJECTION_DISPOSITION.decidedAt,
        decidedBy: REJECTION_DISPOSITION.decidedBy,
      };
    }
    const adaptedDirRel = matrix.paths.adapted ?? adaptedDirFromArchive(matrix.paths.archive);
    const derivedDirRel = `apps/site-runtime/review-assets/system-fonts/${id}`;
    const previewRel = `apps/site-runtime/review-assets/system-fonts/preview/${id}.html`;
    const leaked = [
      `${adaptedDirRel}/index.html`,
      `${adaptedDirRel}/style.css`,
      derivedDirRel,
      previewRel,
    ].filter((rel) => repoFileExists(rel));
    checks.add(
      `block:${id}:rejected-no-artifacts`,
      leaked.length === 0,
      leaked.join(',') || '无适配/派生物',
    );
    entry.evidence = [
      matrix.paths.archiveManifest,
      matrix.paths.draft,
      rejectionRel,
      `${INPUT_PATHS.p4Matrix}#blocks.${id}`,
    ].filter(Boolean);
    return entry;
  }

  // 适配项：适配产物 SHA 与记录/矩阵一致
  const adaptedDirRel = matrix.paths.adapted ?? adaptedDirFromArchive(matrix.paths.archive);
  const adaptationRel = matrix.paths.adaptationRecord ?? `${adaptedDirRel}/adaptation.json`;
  const adaptedHtmlRel = `${adaptedDirRel}/index.html`;
  const adaptedCssRel = `${adaptedDirRel}/style.css`;
  for (const rel of [adaptedDirRel, adaptationRel, adaptedHtmlRel, adaptedCssRel]) {
    if (!checks.add(`block:${id}:adapted-file-exists`, repoFileExists(rel), rel)) return entry;
  }
  const adaptation = readRepoJson(adaptationRel);
  const adaptedHtml = readRepoFile(adaptedHtmlRel);
  const adaptedCss = readRepoFile(adaptedCssRel);
  entry.shas.adaptedHtml = sha256Bytes(adaptedHtml);
  entry.shas.adaptedCss = sha256Bytes(adaptedCss);
  entry.bytes.adaptedHtml = adaptedHtml.length;
  entry.bytes.adaptedCss = adaptedCss.length;
  entry.source.adaptedDir = adaptedDirRel;
  checks.add(
    `block:${id}:adapted-html-sha`,
    entry.shas.adaptedHtml === adaptation.adaptedHtmlSha256 &&
      entry.shas.adaptedHtml === matrix.copyChain.adapted?.adaptedHtmlSha256,
    `实际 ${entry.shas.adaptedHtml}`,
  );
  checks.add(
    `block:${id}:adapted-css-sha`,
    entry.shas.adaptedCss === adaptation.adaptedCssSha256 &&
      entry.shas.adaptedCss === matrix.copyChain.adapted?.adaptedCssSha256,
    `实际 ${entry.shas.adaptedCss}`,
  );
  checks.add(
    `block:${id}:adapted-source-sha-chain`,
    adaptation.sourceHtmlSha256 === entry.shas.archiveHtml &&
      adaptation.sourceCssSha256 === entry.shas.archiveCss,
    '适配记录的来源 SHA 与归档一致',
  );

  // P5 派生稿：目录、派生 SHA 与两处清单（derivation.json + P5 manifest）三方一致
  const derivedDirRel = `apps/site-runtime/review-assets/system-fonts/${id}`;
  const derivationRel = `${derivedDirRel}/derivation.json`;
  const derivedHtmlRel = `${derivedDirRel}/index.html`;
  const derivedCssRel = `${derivedDirRel}/style.css`;
  const derivedPreviewRel = `apps/site-runtime/review-assets/system-fonts/preview/${id}.html`;
  for (const rel of [
    derivedDirRel,
    derivationRel,
    derivedHtmlRel,
    derivedCssRel,
    derivedPreviewRel,
  ]) {
    if (!checks.add(`block:${id}:derived-file-exists`, repoFileExists(rel), rel)) return entry;
  }
  const derivation = readRepoJson(derivationRel);
  const derivedHtml = readRepoFile(derivedHtmlRel);
  const derivedCss = readRepoFile(derivedCssRel);
  const derivedPreviewSha = sha256Bytes(readRepoFile(derivedPreviewRel));
  const p5Entry = p5ManifestByBlock.get(id);
  entry.shas.derivedHtml = sha256Bytes(derivedHtml);
  entry.shas.derivedCss = sha256Bytes(derivedCss);
  entry.shas.derivedPreviewPage = derivedPreviewSha;
  entry.bytes.derivedHtml = derivedHtml.length;
  entry.bytes.derivedCss = derivedCss.length;
  checks.add(
    `block:${id}:derived-sha`,
    entry.shas.derivedHtml === derivation.derivedSha256?.html &&
      entry.shas.derivedCss === derivation.derivedSha256?.css &&
      entry.shas.derivedHtml === p5Entry?.derivedSha256?.html &&
      entry.shas.derivedCss === p5Entry?.derivedSha256?.css,
    `实际 ${entry.shas.derivedHtml}/${entry.shas.derivedCss}`,
  );
  checks.add(
    `block:${id}:derived-source-chain`,
    derivation.sourceSha256?.html === entry.shas.adaptedHtml &&
      derivation.sourceSha256?.css === entry.shas.adaptedCss &&
      p5Entry?.sourceSha256?.html === entry.shas.adaptedHtml,
    '派生记录的来源 SHA 与适配产物一致',
  );
  checks.add(
    `block:${id}:derivation-purpose`,
    derivation.purpose === 'review' &&
      derivation.fontSourceStatus === 'user-approved-system-substitution' &&
      derivation.derivationVersion === p5DerivationVersion,
    `purpose=${String(derivation.purpose)} fontSourceStatus=${String(derivation.fontSourceStatus)}`,
  );
  entry.derivation = {
    version: derivation.derivationVersion,
    fontSourceStatus: derivation.fontSourceStatus,
    purpose: derivation.purpose,
    fonts: derivation.fonts ?? null,
    icons: derivation.icons ?? null,
    record: derivationRel,
  };
  entry.previews.adapted = adaptedHtmlRel;
  entry.previews.derived = derivedHtmlRel;
  entry.previews.derivedPreviewPage = derivedPreviewRel;
  entry.evidence = [
    matrix.paths.archiveManifest,
    matrix.paths.draft,
    adaptationRel,
    derivationRel,
    derivedPreviewRel,
    `${INPUT_PATHS.p5Manifest}#blocks.${id}`,
    `${INPUT_PATHS.p4Matrix}#blocks.${id}`,
  ];
  return entry;
}

/** 归档路径 → 适配目录路径（同一 blockId 平移）。 */
function adaptedDirFromArchive(archiveRel) {
  return archiveRel.replace('apps/site-runtime/design-exports', 'apps/site-runtime/block-adapted');
}

function buildBlocks(inputs, checks) {
  const matrixBlocks = inputs.p4Matrix.blocks;
  const ids = matrixBlocks.map((b) => b.blockId);
  checks.add(
    'blocks:count-101',
    matrixBlocks.length === 101,
    `矩阵 ${String(matrixBlocks.length)} 项`,
  );
  checks.add(
    'blocks:unique-ids',
    new Set(ids).size === 101,
    `${String(new Set(ids).size)} 个唯一 ID`,
  );
  checks.add(
    'blocks:totals-85-16',
    inputs.p4Matrix.totals?.blocks === 101 &&
      inputs.p4Matrix.totals?.adapted === 85 &&
      inputs.p4Matrix.totals?.rejected === 16,
    'P4 totals 101/85/16',
  );

  const p5ManifestByBlock = new Map(inputs.p5Manifest.blocks.map((b) => [b.blockId, b]));
  checks.add(
    'p5:manifest-counts',
    inputs.p5Manifest.adaptedCount === 85 && inputs.p5Manifest.rejectedCount === 16,
    `manifest ${String(inputs.p5Manifest.adaptedCount)}/${String(inputs.p5Manifest.rejectedCount)}`,
  );

  const entries = matrixBlocks
    .slice()
    .sort((a, b) => (a.blockId < b.blockId ? -1 : a.blockId > b.blockId ? 1 : 0))
    .map((b) => buildBlockEntry(b, p5ManifestByBlock, inputs.p5Manifest.derivationVersion, checks));

  const safeOriginalCount = entries.filter(
    (e) => e.previews.original?.kind === 'sandbox-iframe',
  ).length;
  checks.add(
    'blocks:original-preview-all-safe',
    safeOriginalCount === 101,
    `当前语料 101/101 原稿可安全预览（无脚本标签、无外链引用），实测 ${String(safeOriginalCount)}`,
  );

  const adapted = entries.filter((e) => e.status === 'adapted');
  const rejected = entries.filter((e) => e.status === 'rejected');
  checks.add('blocks:adapted-85', adapted.length === 85, `实际 ${String(adapted.length)}`);
  checks.add('blocks:rejected-16', rejected.length === 16, `实际 ${String(rejected.length)}`);
  checks.add(
    'blocks:rejection-reasons',
    rejected.filter((e) => e.rejection?.reasons?.includes('html-reference')).length === 15 &&
      rejected.filter((e) => e.rejection?.reasons?.includes('selector-global')).length === 1,
    'html-reference 15 + selector-global 1',
  );
  checks.add(
    'rejection:disposition-decision',
    REJECTION_DISPOSITION.decision === 'keep-rejected' &&
      rejected.every(
        (e) =>
          e.disposition?.decision === 'keep-rejected' && e.disposition?.decidedAt === '2026-11-18',
      ) &&
      rejected.every((e) => e.previews.adapted === null && e.previews.derived === null),
    `16/16 处置 = keep-rejected（${REJECTION_DISPOSITION.decidedAt} 站长裁定），无任何预览入口`,
  );
  return entries;
}

// ---- 图像对账（54 / 32 / 22）----

function buildImages(inputs, checks) {
  const inventory = inputs.sourceInventory.entries ?? [];
  const selection = inputs.selection;
  const assets = inputs.assets;
  checks.add('images:inventory-54', inventory.length === 54, `清单 ${String(inventory.length)} 项`);
  checks.add(
    'images:sidecar-54',
    inventory.every((e) => typeof e.sidecar === 'string' && e.sidecar.length > 0) &&
      inputs.sourceInventory.sidecarCount === 54 &&
      inputs.sourceInventory.pngCount === 54,
    '54 PNG + 54 sidecar（P5 已登记；原图在本机源目录，不入仓，SHA 以清单为准）',
  );
  const names = inventory.map((e) => e.name);
  checks.add(
    'images:inventory-unique',
    new Set(names).size === 54,
    `${String(new Set(names).size)} 个唯一名`,
  );
  for (const entry of inventory) assertSafeImageName(entry.name);

  const byName = new Map(inventory.map((e) => [e.name, e]));
  const selected = selection.selected ?? [];
  const notSelected = selection.notSelected ?? [];
  checks.add('images:selected-32', selected.length === 32, `实际 ${String(selected.length)}`);
  checks.add(
    'images:not-selected-22',
    notSelected.length === 22,
    `实际 ${String(notSelected.length)}`,
  );
  checks.add(
    'images:selected-in-inventory',
    selected.every((e) => byName.has(e.name)),
    '32 张入选全部命中来源清单',
  );
  checks.add(
    'images:not-selected-have-status',
    notSelected.every((e) => typeof e.status === 'string' && e.status.startsWith('not-selected:')),
    notSelected.filter((e) => !(e.status ?? '').startsWith('not-selected:')).length === 0
      ? '22 张未选全部带状态'
      : '存在缺状态项',
  );
  checks.add(
    'images:selected-disjoint-not-selected',
    new Set(selected.map((e) => e.name)).size === 32 &&
      selected.every((s) => !notSelected.some((n) => n.name === s.name)),
    '入选与未选零交集',
  );

  const assetsBySha = new Map(assets.map((a) => [a.sha256, a]));
  checks.add('images:assets-32', assets.length === 32, `assets.json ${String(assets.length)} 项`);

  const selectedEntries = selected.map((sel) => {
    const webpRel = `examples/local-photo-site/site-project/assets/originals/${sel.derivedSha256}.webp`;
    checks.add(`image:${sel.name}:webp-exists`, repoFileExists(webpRel), webpRel);
    let diskSha = null;
    let diskBytes = 0;
    if (repoFileExists(webpRel)) {
      const bytes = readRepoFile(webpRel);
      diskSha = sha256Bytes(bytes);
      diskBytes = bytes.length;
    }
    checks.add(
      `image:${sel.name}:webp-sha`,
      diskSha === sel.derivedSha256 && diskSha === assetsBySha.get(sel.derivedSha256)?.sha256,
      `盘上 ${String(diskSha)}`,
    );
    const asset = assetsBySha.get(sel.derivedSha256);
    return {
      name: sel.name,
      bucket: sel.bucket,
      aspect: sel.aspect,
      role: sel.role,
      roleTitle: sel.roleTitle ?? null,
      derivedSha256: sel.derivedSha256,
      derivedBytes: diskBytes,
      assetId: asset?.id ?? null,
      sampleImage: `sample-images/${sel.derivedSha256}.webp`,
      source: {
        pngSha256: byName.get(sel.name)?.pngSha256 ?? null,
        pngBytes: byName.get(sel.name)?.pngBytes ?? null,
        sidecar: byName.get(sel.name)?.sidecar ?? null,
        sidecarSha256: byName.get(sel.name)?.sidecarSha256 ?? null,
        width: byName.get(sel.name)?.width ?? null,
        height: byName.get(sel.name)?.height ?? null,
        model: byName.get(sel.name)?.model ?? null,
        prompt: byName.get(sel.name)?.prompt ?? null,
        seed: byName.get(sel.name)?.seed ?? null,
        created: byName.get(sel.name)?.created ?? null,
      },
    };
  });

  const notSelectedEntries = notSelected.map((n) => ({
    name: n.name,
    bucket: n.bucket ?? null,
    aspect: n.aspect ?? null,
    status: n.status,
    source: {
      pngSha256: byName.get(n.name)?.pngSha256 ?? null,
      model: byName.get(n.name)?.model ?? null,
    },
  }));
  checks.add(
    'images:assets-match-selected',
    assetsBySha.size === 32 && selectedEntries.every((e) => assetsBySha.has(e.derivedSha256)),
    'assets.json 与入选派生 SHA 一一对应',
  );
  return {
    inventoryCount: inventory.length,
    selected: selectedEntries,
    notSelected: notSelectedEntries,
  };
}

// ---- registry 快照（只读，字节级）----

function buildRegistrySnapshot(inputs, checks) {
  const registryBytes = readRepoFile(INPUT_PATHS.registry);
  const sha = sha256Bytes(registryBytes);
  const recorded = inputs.p4Matrix.productionAdmissionFacts?.registry;
  const registry = inputs.registry;
  const facts = {
    path: INPUT_PATHS.registry,
    familyId: registry.familyId,
    version: registry.version,
    blocks: registry.blocks?.length ?? 0,
    compositions: registry.compositions?.length ?? 0,
    fonts: registry.fonts?.length ?? 0,
    provenanceStatus: registry.provenance?.status ?? null,
    licenseStatus: registry.license?.status ?? null,
    sha256: sha,
    bytes: registryBytes.length,
  };
  checks.add(
    'registry:quarantined-0-0-0',
    facts.provenanceStatus === 'quarantined' &&
      facts.blocks === 0 &&
      facts.compositions === 0 &&
      facts.fonts === 0,
    `${String(facts.provenanceStatus)} / ${String(facts.blocks)}/${String(facts.compositions)}/${String(facts.fonts)}`,
  );
  checks.add('registry:sha-matches-p4-record', sha === recorded?.sha256, `实际 ${sha}`);
  return facts;
}

// ---- 审阅页（数据内嵌的自包含 HTML；数据一律走 DOM API 注入，无字符串拼 HTML）----

function renderHtml(index) {
  const embedded = JSON.stringify(index).replace(/<\//g, '<\\/');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<title>REVIEW · W16 S7 P6 全量资产审阅</title>
<style>
:root{--ink:#1a1a1a;--muted:#5f6368;--line:#dadce0;--ok:#188038;--bad:#c5221f;--accent:#0b57d0;--bg:#fff;--panel:#f8f9fa}
*{box-sizing:border-box}
body{margin:0;font:14px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;color:var(--ink);background:var(--bg)}
.banner{position:sticky;top:0;z-index:20;background:#111;color:#ffde59;padding:8px 14px;font:600 13px/1.4 ui-sans-serif,system-ui,sans-serif}
main{max-width:1180px;margin:0 auto;padding:18px 14px 60px}
h1{font-size:21px;margin:14px 0 6px}
h2{font-size:16px;margin:28px 0 8px}
.notice{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;margin:10px 0;color:#333}
.notice b{color:#111}
.stats{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
.stat{border:1px solid var(--line);border-radius:8px;padding:6px 12px;background:var(--panel)}
.stat b{font-size:18px}
.controls{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin:12px 0}
.controls input[type="search"]{flex:1 1 240px;max-width:360px;padding:7px 10px;border:1px solid var(--line);border-radius:8px;font:inherit}
.controls label{display:inline-flex;gap:5px;align-items:center;white-space:nowrap}
.list{border:1px solid var(--line);border-radius:8px;overflow:hidden}
.row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;width:100%;padding:7px 12px;border:0;border-bottom:1px solid var(--line);background:#fff;font:inherit;text-align:left;cursor:pointer}
.row:last-child{border-bottom:0}
.row:hover,.row:focus-visible{background:#eef3fd;outline:none}
.badge{font-size:12px;font-weight:600;border-radius:999px;padding:2px 9px;white-space:nowrap}
.badge.adapted{background:#e6f4ea;color:var(--ok)}
.badge.rejected{background:#fce8e6;color:var(--bad)}
.meta{color:var(--muted);font-size:12px}
.detail{border:1px solid var(--line);border-radius:10px;background:var(--panel);padding:14px;margin:14px 0}
.detail h3{margin:4px 0 10px;font-size:16px}
.frames{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.frames.three{grid-template-columns:1fr 1fr 1fr}
.framebox{background:#fff;border:1px solid var(--line);border-radius:8px;overflow:hidden}
.framebox .cap{padding:6px 10px;font-size:12px;color:var(--muted);border-bottom:1px solid var(--line);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;overflow-wrap:anywhere}
.framebox iframe{width:100%;height:430px;border:0;display:block;background:#fff}
table{border-collapse:collapse;width:100%;font-size:13px}
th,td{border:1px solid var(--line);padding:5px 8px;text-align:left;vertical-align:top;overflow-wrap:anywhere}
th{background:var(--panel)}
.hscroll{overflow-x:auto}
.sha{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;word-break:break-all}
a{color:var(--accent);overflow-wrap:anywhere}
.hidden{display:none}
.gap-tag{display:inline-block;background:#fef7e0;border:1px solid #f9ab00;color:#b06000;border-radius:6px;padding:1px 7px;font-size:12px;margin:2px 4px 2px 0}
img.thumb{width:120px;height:90px;object-fit:cover;border-radius:6px;border:1px solid var(--line);display:block}
@media (max-width:900px){.frames,.frames.three{grid-template-columns:1fr}.framebox iframe{height:340px}}
/* 窄屏隐藏图像表的次要列（模型/派生指纹），把宽度让给可读信息 */
@media (max-width:720px){
#img-table th:nth-child(6),#img-table td:nth-child(6),#img-table th:nth-child(7),#img-table td:nth-child(7){display:none}
}
footer{margin-top:32px;color:var(--muted);font-size:12px}
</style>
</head>
<body>
<div class="banner" data-purpose="review">REVIEW ONLY · W16 S7 P6 全量资产审阅与离线证据（不是生产构建，不构成来源/许可结论或生产准入）</div>
<main>
<h1>全量资产审阅（101 项 · review-only）</h1>
<div class="notice">
<b>来源声明（用户声明，2026-11-17）</b>：设计导出由 Google Stitch AI 生成并允许用于本项目；示例图片由 Qwen Image Local 本地生成并允许用于本项目。
以上为<b>用户声明/用户授权</b>，不是平台条款的独立核实、不是第三方许可、不是法律结论。
<b>独立许可状态：101/101 项 license = unknown</b>，设计来源 101/101 项 declared-only（仅声明）；生产准入 101/101 项 blocked，生产登记表保持 <span class="sha">quarantined</span> / 0 块 / 0 组合 / 0 字体。
本页是审阅准备与证据整合：不是法律审查、不是人工源稿视觉验收（人工视觉 0/101 未做）、不是生产准入、不是阶段关闭、不是发布授权。
</div>
<div class="stats" id="stats"></div>
<div class="controls">
  <input type="search" id="search" placeholder="按 ID 搜索（如 fp-new-03）" aria-label="按 ID 搜索">
  <label><input type="radio" name="filter" value="all" checked>全部 <span class="meta">101</span></label>
  <label><input type="radio" name="filter" value="adapted">已适配 <span class="meta">85</span></label>
  <label><input type="radio" name="filter" value="rejected">已拒收 <span class="meta">16</span></label>
  <span class="meta" id="count"></span>
</div>
<div class="list" id="list"></div>
<div class="detail hidden" id="detail" tabindex="-1"></div>

<h2 id="images">生成图来源清单（54 张，全部为本机 AI 生成示例，用户声明可用）</h2>
<div class="notice">54 张 PNG + 54 份旁证说明已全量登记（模型、提示词、种子等取自旁证声明，未经独立核实）；其中 32 张确定性入选示例站，22 张未选（附原因）。原始 PNG 不入仓，盘内指纹以清单登记值为准。</div>
<div class="hscroll" data-hscroll="ok"><table id="img-table"></table></div>

<h2>示例站成品（双语）</h2>
<div class="notice">
32 张入选图已构建进双语示例站（页面文案明确标注「生成示例 / AI-generated」）。
中文入口：<a href="../../../../examples/local-photo-site/site-project/dist/zh-CN/index.html">打开 zh-CN 示例站</a> ·
英文入口：<a href="../../../../examples/local-photo-site/site-project/dist/en/index.html">打开 en 示例站</a>。
若在纯文件方式打开时链接无效，请直接用浏览器打开仓库内 <span class="sha">examples/local-photo-site/site-project/dist/zh-CN/index.html</span>。
</div>

<h2>缺口总表（来自 P4 权威矩阵，本轮不裁决）</h2>
<div class="hscroll" data-hscroll="ok"><table id="gaps-table"></table></div>

<footer id="footer"></footer>
</main>
<script type="application/json" id="review-data">${embedded}</script>
<script>
'use strict';
(function () {
  var DATA = JSON.parse(document.getElementById('review-data').textContent);
  var blocks = DATA.blocks;
  var $ = function (id) { return document.getElementById(id); };
  var search = $('search');
  var countLabel = $('count');
  var listEl = $('list');
  var detailEl = $('detail');

  function stat(label, value) {
    var d = document.createElement('div');
    d.className = 'stat';
    var b = document.createElement('b');
    b.textContent = String(value);
    d.appendChild(b);
    d.appendChild(document.createTextNode(' ' + label));
    return d;
  }
  var stats = $('stats');
  stats.appendChild(stat('项总数', DATA.totals.blocks));
  stats.appendChild(stat('已适配', DATA.totals.adapted));
  stats.appendChild(stat('已拒收', DATA.totals.rejected));
  stats.appendChild(stat('生成图', DATA.totals.images));
  stats.appendChild(stat('入选示例站', DATA.totals.selected));
  stats.appendChild(stat('未选', DATA.totals.notSelected));

  function currentFilter() {
    var checked = document.querySelector('input[name="filter"]:checked');
    return checked ? checked.value : 'all';
  }
  function renderList() {
    var q = search.value.trim().toLowerCase();
    var filter = currentFilter();
    listEl.textContent = '';
    var shown = 0;
    blocks.forEach(function (entry) {
      if (filter !== 'all' && entry.status !== filter) return;
      if (q !== '' && entry.blockId.toLowerCase().indexOf(q) === -1) return;
      shown += 1;
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'row';
      row.setAttribute('data-block-id', entry.blockId);
      row.setAttribute('data-status', entry.status);
      var id = document.createElement('span');
      id.className = 'sha';
      id.textContent = entry.blockId;
      var badge = document.createElement('span');
      badge.className = 'badge ' + entry.status;
      badge.textContent = entry.status === 'adapted' ? '已适配' : '已拒收';
      var meta = document.createElement('span');
      meta.className = 'meta';
      meta.textContent = entry.category + ' · ' + entry.partition + ' · ' + entry.sourceFamily;
      row.appendChild(id);
      row.appendChild(badge);
      row.appendChild(meta);
      row.addEventListener('click', function () { openDetail(entry.blockId); });
      listEl.appendChild(row);
    });
    countLabel.textContent = '显示 ' + shown + ' / ' + blocks.length + ' 项';
  }
  search.addEventListener('input', renderList);
  search.addEventListener('keydown', function (event) {
    if (event.key === 'Escape') { search.value = ''; renderList(); }
  });
  Array.prototype.forEach.call(document.querySelectorAll('input[name="filter"]'), function (radio) {
    radio.addEventListener('change', renderList);
  });

  function shaRow(label, value) {
    var tr = document.createElement('tr');
    var th = document.createElement('th');
    th.textContent = label;
    var td = document.createElement('td');
    td.className = 'sha';
    td.textContent = value === null || value === undefined ? '—' : String(value);
    tr.appendChild(th);
    tr.appendChild(td);
    return tr;
  }
  function relLink(rel, text) {
    var a = document.createElement('a');
    a.href = relHref(rel);
    a.textContent = text || rel;
    return a;
  }
  function relHref(repoRel) {
    var parts = repoRel.split('/');
    var up = DATA.output.depthFromRepoRoot;
    for (var i = 0; i < up; i += 1) parts.unshift('..');
    return parts.join('/');
  }
  function gapTags(gaps) {
    var wrap = document.createElement('div');
    gaps.forEach(function (g) {
      var s = document.createElement('span');
      s.className = 'gap-tag';
      s.textContent = g;
      wrap.appendChild(s);
    });
    return wrap;
  }
  function frameBox(caption, repoRel, linkText) {
    var box = document.createElement('div');
    box.className = 'framebox';
    var cap = document.createElement('div');
    cap.className = 'cap';
    var t = document.createElement('span');
    t.textContent = caption;
    var a = relLink(repoRel, linkText || '新窗口打开');
    a.target = '_blank';
    a.rel = 'noopener';
    cap.appendChild(t);
    cap.appendChild(a);
    var frame = document.createElement('iframe');
    frame.setAttribute('sandbox', '');
    frame.setAttribute('loading', 'lazy');
    frame.setAttribute('title', caption);
    frame.src = relHref(repoRel);
    box.appendChild(cap);
    box.appendChild(frame);
    return box;
  }

  function openDetail(blockId) {
    var entry = null;
    for (var i = 0; i < blocks.length; i += 1) if (blocks[i].blockId === blockId) { entry = blocks[i]; break; }
    if (!entry) return;
    detailEl.textContent = '';
    detailEl.classList.remove('hidden');
    var h = document.createElement('h3');
    h.textContent = entry.blockId + '（' + (entry.status === 'adapted' ? '已适配' : '已拒收') + '）';
    var close = document.createElement('button');
    close.type = 'button';
    close.textContent = '关闭（Esc）';
    close.addEventListener('click', closeDetail);
    h.appendChild(document.createTextNode(' '));
    h.appendChild(close);
    detailEl.appendChild(h);

    var facts = document.createElement('table');
    facts.appendChild(shaRow('分区 / 类别 / 家族', entry.partition + ' · ' + entry.category + ' · ' + entry.sourceFamily));
    facts.appendChild(shaRow('原稿 HTML SHA-256', entry.shas.archiveHtml));
    facts.appendChild(shaRow('原稿 CSS SHA-256', entry.shas.archiveCss));
    facts.appendChild(shaRow('草稿清单摘要（digest）', entry.shas.draftDigest));
    if (entry.status === 'adapted') {
      facts.appendChild(shaRow('适配稿 HTML SHA-256', entry.shas.adaptedHtml));
      facts.appendChild(shaRow('适配稿 CSS SHA-256', entry.shas.adaptedCss));
      facts.appendChild(shaRow('派生稿 HTML SHA-256', entry.shas.derivedHtml));
      facts.appendChild(shaRow('派生稿 CSS SHA-256', entry.shas.derivedCss));
    }
    facts.appendChild(shaRow('设计来源', entry.facts.designOrigin + (entry.facts.designOriginDeclared ? '（声明：' + entry.facts.designOriginDeclared + '）' : '') + '——仅声明，无独立来源证据'));
    facts.appendChild(shaRow('许可', entry.facts.license + '——独立许可未知，不以用户声明或来源核验代替'));
    facts.appendChild(shaRow('人工源稿视觉', entry.facts.humanSourceVisual + '（人工源稿视觉 0/101 未做，不由本页闭合）'));
    facts.appendChild(shaRow('生产准入', entry.facts.productionAdmission + '（生产登记表 quarantined / 0/0/0）'));
    facts.appendChild(shaRow('适配字体状态', entry.facts.adaptedFontStatus === null ? 'not-reached（拒收项未触及）' : entry.facts.adaptedFontStatus));
    detailEl.appendChild(facts);

    var gapTitle = document.createElement('p');
    gapTitle.className = 'meta';
    gapTitle.textContent = '缺口（' + entry.gaps.length + ' 项，P4 权威口径，本轮不裁决）：';
    detailEl.appendChild(gapTitle);
    detailEl.appendChild(gapTags(entry.gaps));

    var evTitle = document.createElement('p');
    evTitle.className = 'meta';
    evTitle.textContent = '证据路径（仓库内相对路径）：';
    detailEl.appendChild(evTitle);
    var evList = document.createElement('ul');
    entry.evidence.forEach(function (rel) {
      var li = document.createElement('li');
      li.className = 'sha';
      li.appendChild(relLink(rel));
      evList.appendChild(li);
    });
    detailEl.appendChild(evList);

    if (entry.status === 'rejected') {
      var rejTitle = document.createElement('p');
      var b = document.createElement('b');
      b.textContent = '拒收说明';
      rejTitle.appendChild(b);
      rejTitle.appendChild(document.createTextNode('：代码 ' + entry.rejection.code + '；原因 ' + entry.rejection.reasons.join(', ') + '。'));
      detailEl.appendChild(rejTitle);
      if (entry.rejection.note) {
        var note = document.createElement('p');
        note.className = 'meta';
        note.textContent = entry.rejection.note;
        detailEl.appendChild(note);
      }
      var noPreview = document.createElement('p');
      var strong = document.createElement('b');
      strong.textContent = '无适配产物（拒收）——本页不提供任何伪造的适配或派生预览。';
      noPreview.appendChild(strong);
      detailEl.appendChild(noPreview);
      var disp = document.createElement('p');
      var dispB = document.createElement('b');
      dispB.textContent = '处置（' + DATA.rejectionDisposition.decidedAt + ' 站长裁定）：保持拒收';
      disp.appendChild(dispB);
      disp.appendChild(
        document.createTextNode(
          '——不重判、不升格、不重跑适配、不删除资产；本裁定闭合 P4 的处置未定缺口，拒收结论与登记隔离状态不变。重开条件：' +
            DATA.rejectionDisposition.reopenConditions.join('；') +
            '。',
        ),
      );
      detailEl.appendChild(disp);
    } else {
      var frames = document.createElement('div');
      frames.className = 'frames three';
      if (entry.previews.original && entry.previews.original.kind === 'sandbox-iframe') {
        frames.appendChild(frameBox('原稿（沙箱：禁脚本）· ' + entry.previews.original.files.join(' / '), entry.source.archive + '/index.html'));
      } else {
        var np = document.createElement('div');
        np.className = 'framebox';
        var cap = document.createElement('div');
        cap.className = 'cap';
        cap.textContent = '原稿无法安全预览';
        var body = document.createElement('div');
        body.style.padding = '10px';
        body.appendChild(document.createTextNode('原因：原稿命中安全核验项 ' + (entry.previews.original ? entry.previews.original.reason.join(', ') : '未知') + '。为遵守「不执行归档脚本、不加载外链资源」的边界，本页不渲染它，仅列文件清单：'));
        var ul = document.createElement('ul');
        (entry.previews.original ? entry.previews.original.files : []).forEach(function (f) {
          var li = document.createElement('li');
          li.className = 'sha';
          li.textContent = entry.source.archive + '/' + f;
          ul.appendChild(li);
        });
        body.appendChild(ul);
        np.appendChild(cap);
        np.appendChild(body);
        frames.appendChild(np);
      }
      frames.appendChild(frameBox('适配稿（沙箱：禁脚本）', entry.previews.adapted));
      frames.appendChild(
        frameBox(
          'P5 派生稿（沙箱：禁脚本）· 系统字体/本地图标（REVIEW 横幅版：' + entry.previews.derivedPreviewPage + '）',
          entry.previews.derived,
        ),
      );
      detailEl.appendChild(frames);
      var ph = document.createElement('p');
      ph.className = 'meta';
      ph.textContent =
        '预览说明：帧内出现的 {{item.*}} 是归档/适配稿自带的图片绑定占位（原稿如此）；本页按字节展示原稿，不注入内容、不伪造预览。沙箱禁脚本，归档中分离外挂的脚本文件一律不加载。';
      detailEl.appendChild(ph);
      if (entry.derivation) {
        var dTitle = document.createElement('p');
        dTitle.className = 'meta';
        dTitle.textContent = '派生处置：版本 ' + entry.derivation.version + '；用途 ' + entry.derivation.purpose +
          '；字体状态 ' + entry.derivation.fontSourceStatus +
          '；字体替换 ' + (entry.derivation.fonts ? entry.derivation.fonts.replacementCount : '—') + ' 处' +
          '（sans ' + (entry.derivation.fonts ? entry.derivation.fonts.sansCount : '—') + ' / mono ' + (entry.derivation.fonts ? entry.derivation.fonts.monoCount : '—') + ' / 跳过 ' + (entry.derivation.fonts ? entry.derivation.fonts.skipCount : '—') + '）' +
          '；本地图标 ' + (entry.derivation.icons ? entry.derivation.icons.elementCount : '—') + ' 处 / ' +
          Object.keys(entry.derivation.icons ? entry.derivation.icons.tokens || {} : {}).length + ' 个 token。派生不闭合来源/许可事实。';
        detailEl.appendChild(dTitle);
      }
    }
    detailEl.focus();
  }
  function closeDetail() {
    detailEl.classList.add('hidden');
    detailEl.textContent = '';
  }
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && !detailEl.classList.contains('hidden')) closeDetail();
  });

  // 图像区
  var imgTable = $('img-table');
  var head = document.createElement('tr');
  ['缩略', '文件名', '长宽比', '桶 / 角色', '状态', '模型', '入选派生 SHA-256'].forEach(function (t) {
    var th = document.createElement('th');
    th.textContent = t;
    head.appendChild(th);
  });
  imgTable.appendChild(head);
  DATA.images.selected.forEach(function (img) {
    var tr = document.createElement('tr');
    var tdThumb = document.createElement('td');
    var im = document.createElement('img');
    im.className = 'thumb';
    im.loading = 'lazy';
    im.alt = '生成示例：' + (img.roleTitle || img.bucket);
    im.src = img.sampleImage;
    tdThumb.appendChild(im);
    tr.appendChild(tdThumb);
    function cell(t) { var td = document.createElement('td'); td.textContent = t === null || t === undefined ? '—' : String(t); tr.appendChild(td); }
    cell(img.name);
    cell(img.aspect);
    cell((img.bucket || '—') + ' / ' + (img.roleTitle || img.role || '—'));
    cell('已入选（' + img.sampleImage + '）');
    cell(img.source.model);
    var shaTd = document.createElement('td');
    shaTd.className = 'sha';
    shaTd.textContent = img.derivedSha256;
    tr.appendChild(shaTd);
    imgTable.appendChild(tr);
  });
  DATA.images.notSelected.forEach(function (img) {
    var tr = document.createElement('tr');
    var tdThumb = document.createElement('td');
    tdThumb.textContent = '—';
    tr.appendChild(tdThumb);
    function cell(t) { var td = document.createElement('td'); td.textContent = t === null || t === undefined ? '—' : String(t); tr.appendChild(td); }
    cell(img.name);
    cell(img.aspect);
    cell(img.bucket);
    cell('未入选 · ' + img.status);
    cell(img.source.model);
    var srcTd = document.createElement('td');
    srcTd.className = 'sha';
    srcTd.textContent = img.source.pngSha256 || '—';
    tr.appendChild(srcTd);
    imgTable.appendChild(tr);
  });

  // 缺口总表
  var gapsTable = $('gaps-table');
  var gHead = document.createElement('tr');
  ['缺口', '影响块数', '归属', '最小补充材料'].forEach(function (t) {
    var th = document.createElement('th');
    th.textContent = t;
    gHead.appendChild(th);
  });
  gapsTable.appendChild(gHead);
  DATA.gapsSummary.forEach(function (g) {
    var tr = document.createElement('tr');
    function cell(t) { var td = document.createElement('td'); td.textContent = String(t); tr.appendChild(td); }
    cell(g.gap);
    cell(g.affectedBlocks);
    cell(g.owner);
    cell(g.requiredMaterial);
    gapsTable.appendChild(tr);
  });

  var footer = $('footer');
  footer.textContent = '数据与页面由 scripts/w16-s7-p6-asset-review.mjs 确定性生成（批日期 ' + DATA.batchDate +
    '）；校验 ' + DATA.verification.checksPassed + '/' + DATA.verification.checksTotal + ' 项通过，失败 ' +
    DATA.verification.checksFailed + ' 项。旧矩阵与旧回执零改动；本页只读本地登记材料，零远程资源。';

  renderList();
})();
</script>
</body>
</html>
`;
}

// ---- 输出物 ----

function computeOutputs(index) {
  const outputs = [
    { rel: 'cross-index.json', bytes: Buffer.from(`${JSON.stringify(index, null, 2)}\n`, 'utf8') },
    { rel: 'index.html', bytes: Buffer.from(renderHtml(index), 'utf8') },
  ];
  for (const img of index.images.selected) {
    // sampleImage 形如 sample-images/<derivedSha>.webp；逐段校验，防路径注入
    const segments = img.sampleImage.split('/');
    if (segments.length !== 2 || segments[0] !== 'sample-images') {
      throw new Error(`非法 sampleImage 路径：${img.sampleImage}`);
    }
    assertSafeImageName(segments[1]);
    outputs.push({
      rel: img.sampleImage,
      bytes: readRepoFile(
        `examples/local-photo-site/site-project/assets/originals/${img.derivedSha256}.webp`,
      ),
    });
  }
  return outputs;
}

function resolveInside(outDir, rel) {
  const target = resolve(outDir, ...rel.split('/'));
  const prefix = outDir.endsWith(sep) ? outDir : outDir + sep;
  if (!target.startsWith(prefix)) throw new Error(`输出越界：${rel}`);
  return target;
}

function writeOutputs(outDir, outputs) {
  const expected = new Set(outputs.map((o) => o.rel.replace(/\\/g, '/')));
  if (existsSync(outDir)) {
    const walkUnexpected = (dir, relBase) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const rel = relBase === '' ? entry.name : `${relBase}/${entry.name}`;
        if (entry.isDirectory()) {
          walkUnexpected(join(dir, entry.name), rel);
        } else if (!expected.has(rel)) {
          throw new Error(
            `输出目录存在非本生成器的文件，拒绝覆盖源材料：${rel}。请人工确认后清理，或改用 --out 指定空目录。`,
          );
        }
      }
    };
    walkUnexpected(outDir, '');
  }
  mkdirSync(outDir, { recursive: true });
  for (const output of outputs) {
    const target = resolveInside(outDir, output.rel);
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, output.bytes);
  }
  return outputs.length;
}

function verifyOutputs(outDir, outputs) {
  const missing = [];
  const different = [];
  for (const output of outputs) {
    const target = resolveInside(outDir, output.rel);
    if (!existsSync(target)) {
      missing.push(output.rel);
      continue;
    }
    const current = readFileSync(target);
    if (!current.equals(output.bytes)) different.push(output.rel);
  }
  const expected = new Set(outputs.map((o) => o.rel.replace(/\\/g, '/')));
  const extra = [];
  const walkExtra = (dir, relBase) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = relBase === '' ? entry.name : `${relBase}/${entry.name}`;
      if (entry.isDirectory()) walkExtra(join(dir, entry.name), rel);
      else if (!expected.has(rel)) extra.push(rel);
    }
  };
  if (existsSync(outDir)) walkExtra(outDir, '');
  return { missing, different, extra };
}

// ---- 主流程 ----

function buildReviewIndex() {
  const checks = new Checks();
  const inputs = loadInputs();

  const blocks = buildBlocks(inputs, checks);
  const images = buildImages(inputs, checks);
  const registry = buildRegistrySnapshot(inputs, checks);

  const index = {
    schemaVersion: 1,
    phase: 'W16-S7-P6',
    task: '全量资产审阅交叉索引（review-only；不是生产准入、不是法律结论、不是人工视觉验收）',
    batchDate: BATCH_DATE,
    purpose: 'review',
    output: { dir: OUT_DIR_REL, depthFromRepoRoot: OUT_DIR_REL.split('/').length },
    declarations: {
      userDeclaration:
        '用户声明（2026-11-17）：设计导出由 Google Stitch AI 生成并允许用于本项目；示例图片由 Qwen Image Local 本地生成并允许用于本项目。',
      notClaimed:
        '不声明：平台条款已独立核实、第三方许可已取得、法律结论成立。license 101/101 仍为 unknown；designOrigin 101/101 仍为 declared-only。',
      boundaries:
        'review-only：不进生产 loader/registry/打包闭包；不执行归档脚本；不加载外链资源；人工源稿视觉 0/101 不由本批闭合。',
    },
    inputs: inputs.fingerprints,
    totals: {
      blocks: blocks.length,
      adapted: blocks.filter((b) => b.status === 'adapted').length,
      rejected: blocks.filter((b) => b.status === 'rejected').length,
      images: images.inventoryCount,
      selected: images.selected.length,
      notSelected: images.notSelected.length,
    },
    registry,
    rejectionDisposition: REJECTION_DISPOSITION,
    blocks,
    images: { selected: images.selected, notSelected: images.notSelected },
    gapsSummary: inputs.p4Matrix.gapsSummary ?? [],
    materialsCatalog: inputs.p4Matrix.materialsCatalog ?? [],
    verification: {
      generator: 'scripts/w16-s7-p6-asset-review.mjs',
      checksTotal: checks.list.length,
      checksPassed: checks.passedCount,
      checksFailed: checks.failures.length,
      failures: checks.failures.map((f) => `${f.id}: ${f.detail}`),
    },
  };
  return { index, checks };
}

function main() {
  const argv = process.argv.slice(2);
  const write = argv.includes('--write');
  const verify = argv.includes('--verify');
  const outIndex = argv.indexOf('--out');
  const outDir = outIndex >= 0 ? resolve(process.cwd(), argv[outIndex + 1]) : DEFAULT_OUT_DIR;

  const { index, checks } = buildReviewIndex();
  const outputs = computeOutputs(index);
  const failures = checks.failures;

  console.log(
    `块 ${index.totals.blocks}（适配 ${index.totals.adapted} / 拒收 ${index.totals.rejected}）；` +
      `图 ${index.totals.images}（入选 ${index.totals.selected} / 未选 ${index.totals.notSelected}）；` +
      `registry ${index.registry.provenanceStatus} ${index.registry.blocks}/${index.registry.compositions}/${index.registry.fonts}`,
  );
  console.log(`校验 ${checks.passedCount}/${checks.list.length} 通过，失败 ${failures.length} 项`);
  for (const failure of failures) console.error(`FAIL ${failure.id}: ${failure.detail}`);
  if (failures.length > 0) {
    console.error('存在校验失败：不产出、不落盘（fail-closed）。');
    return 1;
  }

  if (verify) {
    const result = verifyOutputs(outDir, outputs);
    const bad = result.missing.length + result.different.length + result.extra.length;
    console.log(
      `verify: missing ${result.missing.length} / different ${result.different.length} / extra ${result.extra.length}` +
        ` → ${bad === 0 ? '一致' : '不一致'}`,
    );
    for (const rel of result.missing) console.error(`MISSING ${rel}`);
    for (const rel of result.different) console.error(`DIFFERENT ${rel}`);
    for (const rel of result.extra) console.error(`EXTRA ${rel}`);
    return bad === 0 ? 0 : 1;
  }

  if (write) {
    const count = writeOutputs(outDir, outputs);
    const totalBytes = outputs.reduce((sum, o) => sum + o.bytes.length, 0);
    console.log(`write: ${String(count)} 个文件（${String(totalBytes)} 字节）→ ${outDir}`);
    const recheck = verifyOutputs(outDir, outputs);
    const bad = recheck.missing.length + recheck.different.length + recheck.extra.length;
    console.log(
      `write 后复检：${bad === 0 ? '一致（幂等）' : `不一致（missing ${recheck.missing.length} / different ${recheck.different.length} / extra ${recheck.extra.length}）`}`,
    );
    return bad === 0 ? 0 : 1;
  }

  console.log('（未加 --write：只计算与校验，不落盘；加 --verify 可比对既有输出）');
  return 0;
}

export {
  buildReviewIndex,
  computeOutputs,
  renderHtml,
  verifyOutputs,
  writeOutputs,
  canonicalJson,
  computeManifestDigest,
  classifyOriginalPreview,
  DEFAULT_OUT_DIR,
  OUT_DIR_REL,
  BATCH_DATE,
  REJECTION_DISPOSITION,
};

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exit(main());
}
