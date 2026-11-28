/**
 * W16 S7 P7「全量人工视觉审阅记录工作流」生成器（review-only）。
 *
 * 只读消费 P6 交叉索引 `cross-index.json` 与既有预览目标，产出三份文件：
 *   - index.html                     自包含离线记录页（数据 + 记录格式核心 + UI 全内联）
 *   - review-record.schema.json      记录格式 v1 的机器可读 schema
 *   - review-record.template.json    空记录模板（133 项全部 not-reviewed）
 *
 * 边界：
 *   - 不写 P6 目录、不写归档/草稿/适配/派生/示例图/registry，全部只读；
 *   - 不联网、不生成图片、不执行适配、不产生任何人工观察结论；
 *   - fail-closed：任一校验失败即整批失败、不落盘。
 *
 * 用法：
 *   node scripts/w16-s7-p7-human-review.mjs            只计算与校验，不落盘
 *   node scripts/w16-s7-p7-human-review.mjs --write    写入默认输出目录（幂等）
 *   node scripts/w16-s7-p7-human-review.mjs --verify   比对既有输出与重生成结果
 *   node scripts/w16-s7-p7-human-review.mjs --out DIR  指定输出目录（单测用）
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runInNewContext } from 'node:vm';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR_REL = 'apps/site-runtime/review-assets/w16-s7-p7-human-review';
const DEFAULT_OUT_DIR = join(REPO_ROOT, ...OUT_DIR_REL.split('/'));
const P6_DIR_REL = 'apps/site-runtime/review-assets/w16-s7-p6-asset-review';
const CROSS_INDEX_REL = `${P6_DIR_REL}/cross-index.json`;
const P6_PAGE_REL = `${P6_DIR_REL}/index.html`;
const REGISTRY_REL = 'apps/site-runtime/style-families/black-gold/family.json';
const CORE_PATH = join(REPO_ROOT, 'scripts', 'w16-s7-p7-page-core.js');
const UI_PATH = join(REPO_ROOT, 'scripts', 'w16-s7-p7-page-ui.js');

const PHASE = 'W16-S7-P7';
const BATCH_DATE = '2026-11-18';
const RECORD_FORMAT = 'psb-w16-s7-p7-human-visual-review';
const RECORD_SCHEMA_VERSION = 1;

/**
 * 继承基线：P6 终态清单（3,159 文件 / 聚合 737f47b4…），与执行令、P6 final-manifest 逐字一致。
 * 仓外校验脚本 `verify-inherited.mjs` 会用「当前树 + 四个改动前快照」重建该清单并逐字比对。
 */
const INHERITED_BASELINE = {
  files: 3159,
  aggregate: '737f47b4c2ca0a688c4e3ac4e1fb5a0aef66b0d9e542f2f9cfa71622706314eb',
};
const REGISTRY_SHA256 = 'cc5d0e813c0ef7c398717318abed9d7fd178930588dd56e7c34fcab9a6f3a6f6';

const STATUS_LABELS = {
  'not-reviewed': '未审阅',
  'looks-consistent': '看起来一致',
  'issue-found': '发现问题',
  'cannot-determine': '无法判断',
};

function sha256Bytes(bytes) {
  return createHash('sha256').update(bytes).digest('hex');
}

function repoPath(rel) {
  return join(REPO_ROOT, ...rel.split('/'));
}

/** 与 P6 同构的校验账本：每条 id 只登记一次，失败逐条列出。 */
class Checks {
  constructor() {
    this.list = [];
    this.failures = [];
  }

  ok(id, condition, detail) {
    this.list.push(id);
    if (!condition) this.failures.push({ id, detail });
    return condition;
  }

  equal(id, actual, expected) {
    return this.ok(
      id,
      actual === expected,
      `期望 ${JSON.stringify(expected)}，实际 ${JSON.stringify(actual)}`,
    );
  }

  get passedCount() {
    return this.list.length - this.failures.length;
  }
}

/** 载入记录格式核心（classic script）：生成器与页面用同一份源码，避免两套校验。 */
function loadCore() {
  const source = readFileSync(CORE_PATH, 'utf8');
  const sandbox = {};
  runInNewContext(source, sandbox, { filename: CORE_PATH });
  const core = sandbox.PsbP7Core;
  if (!core || typeof core.validateRecord !== 'function') {
    throw new Error(`记录格式核心加载失败：${CORE_PATH}`);
  }
  return { core, source };
}

function objectDigest(objects) {
  const lines = objects
    .slice()
    .sort((left, right) => (left.id < right.id ? -1 : left.id > right.id ? 1 : 0))
    .map((object) => `${object.id}\u0000${object.subjectSha}\n`)
    .join('');
  return createHash('sha256').update(lines, 'utf8').digest('hex');
}

function blockSubjectSha(shas) {
  return Object.keys(shas)
    .sort()
    .map((key) => `${key}=${shas[key]}`)
    .join(';');
}

function projectBlock(block, checks) {
  const adapted = block.status === 'adapted';
  const rejected = block.status === 'rejected';
  checks.ok(
    `block:${block.blockId}:status`,
    adapted || rejected,
    `状态既不是 adapted 也不是 rejected：${String(block.status)}`,
  );
  checks.ok(
    `block:${block.blockId}:license`,
    block.facts && block.facts.license === 'unknown',
    '许可状态不是 unknown（不得由审阅批改写）',
  );
  checks.ok(
    `block:${block.blockId}:design-origin`,
    block.facts && block.facts.designOrigin === 'declared-only',
    '设计来源不是 declared-only',
  );
  checks.ok(
    `block:${block.blockId}:production`,
    block.facts && block.facts.productionAdmission === 'blocked',
    '生产准入不是 blocked',
  );
  // P4 的两个抽样块记为 automated-pixel-pair-sampled-not-manual（自动像素抽样、明确非人工）；
  // 其余为 not-executed。任何暗示「人工已完成」的值都必须在此拦下。
  const humanVisual = block.facts ? block.facts.humanSourceVisual : null;
  checks.ok(
    `block:${block.blockId}:human-visual`,
    humanVisual === 'not-executed' || humanVisual === 'automated-pixel-pair-sampled-not-manual',
    `人工源稿视觉状态被改动（本批不得预填人工结论）：${String(humanVisual)}`,
  );

  let previews = null;
  if (adapted) {
    const original = block.previews && block.previews.original;
    const adaptedHref = block.previews && block.previews.adapted;
    const derivedHref = block.previews && block.previews.derived;
    checks.ok(
      `block:${block.blockId}:previews`,
      Boolean(original && original.kind === 'sandbox-iframe' && original.safe === true),
      '已适配块缺少安全的原稿预览分类',
    );
    checks.ok(
      `block:${block.blockId}:previews-adapted`,
      typeof adaptedHref === 'string' && adaptedHref.endsWith('/index.html'),
      '已适配块缺少适配稿预览路径',
    );
    checks.ok(
      `block:${block.blockId}:previews-derived`,
      typeof derivedHref === 'string' && derivedHref.endsWith('/index.html'),
      '已适配块缺少派生稿预览路径',
    );
    for (const rel of [`${block.source.archive}/index.html`, adaptedHref, derivedHref]) {
      if (typeof rel === 'string') {
        checks.ok(
          `block:${block.blockId}:preview-exists:${rel}`,
          existsSync(repoPath(rel)),
          `预览目标不存在：${rel}`,
        );
      }
    }
    previews = {
      original: {
        href: `${block.source.archive}/index.html`,
        files: original && Array.isArray(original.files) ? original.files.slice() : [],
      },
      adapted: adaptedHref,
      derived: derivedHref,
    };
  } else {
    checks.ok(
      `block:${block.blockId}:no-fake-preview`,
      !block.previews || (!block.previews.adapted && !block.previews.derived),
      '拒收块出现了适配/派生预览（不得伪造成功产物）',
    );
    const disposition = block.disposition;
    checks.ok(
      `block:${block.blockId}:disposition`,
      Boolean(disposition) && disposition.decision === 'keep-rejected',
      '拒收块缺少 2026-11-18「保持拒收」处置记录',
    );
  }

  return {
    id: `block:${block.blockId}`,
    kind: 'block',
    label: block.blockId,
    blockStatus: block.status,
    category: block.category,
    pageKinds: Array.isArray(block.pageKinds) ? block.pageKinds.slice() : [],
    sourceFamily: block.sourceFamily,
    facts: {
      designOrigin: block.facts.designOrigin,
      designOriginDeclared: block.facts.designOriginDeclared,
      license: block.facts.license,
      humanSourceVisual: block.facts.humanSourceVisual,
      productionAdmission: block.facts.productionAdmission,
    },
    rejection: rejected
      ? {
          code: block.rejection.code,
          reasons: block.rejection.reasons.slice(),
          note: block.rejection.note,
        }
      : null,
    disposition: rejected
      ? {
          decision: block.disposition.decision,
          decidedAt: block.disposition.decidedAt,
          decidedBy: block.disposition.decidedBy,
        }
      : null,
    previews,
    evidence: Array.isArray(block.evidence) ? block.evidence.slice() : [],
    shas: { ...block.shas },
    subjectSha: blockSubjectSha(block.shas),
  };
}

function projectImage(image, checks) {
  const sampleRel = `${P6_DIR_REL}/${image.sampleImage}`;
  const absolute = repoPath(sampleRel);
  checks.ok(
    `image:${image.assetId}:sample-named-by-sha`,
    image.sampleImage === `sample-images/${image.derivedSha256}.webp`,
    '示例图文件名与派生根指纹不一致',
  );
  if (existsSync(absolute)) {
    const bytes = readFileSync(absolute);
    checks.ok(
      `image:${image.assetId}:sha`,
      sha256Bytes(bytes) === image.derivedSha256,
      '示例图盘上字节与登记指纹不一致',
    );
    checks.ok(
      `image:${image.assetId}:bytes`,
      bytes.length === image.derivedBytes,
      '示例图字节数与登记值不一致',
    );
  } else {
    checks.ok(`image:${image.assetId}:exists`, false, `示例图不存在：${sampleRel}`);
  }
  checks.ok(
    `image:${image.assetId}:prompt`,
    typeof image.source.prompt === 'string' && image.source.prompt.length > 0,
    '缺少提示词记录',
  );

  return {
    id: `image:${image.assetId}`,
    kind: 'image',
    label: `${image.roleTitle}（${image.name}）`,
    assetId: image.assetId,
    role: image.role,
    roleTitle: image.roleTitle,
    aspect: image.aspect,
    derivedSha256: image.derivedSha256,
    derivedBytes: image.derivedBytes,
    imageRel: sampleRel,
    source: {
      name: image.name,
      pngSha256: image.source.pngSha256,
      pngBytes: image.source.pngBytes,
      model: image.source.model,
      prompt: image.source.prompt,
    },
    subjectSha: image.derivedSha256,
  };
}

function buildReviewData() {
  const checks = new Checks();
  const { core, source: coreSource } = loadCore();
  const uiSource = readFileSync(UI_PATH, 'utf8');

  const crossIndexPath = repoPath(CROSS_INDEX_REL);
  checks.ok('inputs:cross-index-exists', existsSync(crossIndexPath), `缺少 ${CROSS_INDEX_REL}`);
  const crossIndexBytes = readFileSync(crossIndexPath);
  let crossIndex;
  try {
    crossIndex = JSON.parse(crossIndexBytes.toString('utf8'));
  } catch (cause) {
    checks.ok('inputs:cross-index-json', false, `交叉索引不是合法 JSON：${String(cause)}`);
    return { checks, data: null, coreSource, uiSource };
  }
  checks.ok('inputs:cross-index-json', true, '');
  checks.equal('inputs:phase', crossIndex.phase, 'W16-S7-P6');
  checks.equal('inputs:totals-blocks', crossIndex.totals.blocks, 101);
  checks.equal('inputs:totals-adapted', crossIndex.totals.adapted, 85);
  checks.equal('inputs:totals-rejected', crossIndex.totals.rejected, 16);
  checks.equal('inputs:totals-images', crossIndex.totals.selected, 32);

  const blocks = Array.isArray(crossIndex.blocks) ? crossIndex.blocks : [];
  const images =
    crossIndex.images && Array.isArray(crossIndex.images.selected)
      ? crossIndex.images.selected
      : [];

  const blockIds = blocks.map((block) => block.blockId);
  checks.equal('blocks:unique-ids', new Set(blockIds).size, blockIds.length);
  checks.ok(
    'blocks:id-pattern',
    blockIds.every((id) => /^[a-z0-9][a-z0-9-]*$/.test(id)),
    '存在不合法的块 ID',
  );

  const blockObjects = blocks.map((block) => projectBlock(block, checks));
  const imageObjects = images.map((image) => projectImage(image, checks));

  const objects = blockObjects
    .slice()
    .sort((left, right) => (left.id < right.id ? -1 : 1))
    .concat(imageObjects.slice().sort((left, right) => (left.id < right.id ? -1 : 1)));

  checks.equal('objects:total', objects.length, 133);
  checks.equal('objects:blocks', blockObjects.length, 101);
  checks.equal(
    'objects:adapted',
    blockObjects.filter((o) => o.blockStatus === 'adapted').length,
    85,
  );
  checks.equal(
    'objects:rejected',
    blockObjects.filter((o) => o.blockStatus === 'rejected').length,
    16,
  );
  checks.equal('objects:images', imageObjects.length, 32);
  checks.equal('objects:unique-ids', new Set(objects.map((o) => o.id)).size, objects.length);

  const crossIndexSha256 = sha256Bytes(crossIndexBytes);
  const objectsDigest = objectDigest(objects);

  const baseline = {
    phase: PHASE,
    inherited: { files: INHERITED_BASELINE.files, aggregate: INHERITED_BASELINE.aggregate },
    crossIndexSha256,
    objectsDigest,
    objects: {
      total: objects.length,
      blocks: blockObjects.length,
      adapted: blockObjects.filter((o) => o.blockStatus === 'adapted').length,
      rejected: blockObjects.filter((o) => o.blockStatus === 'rejected').length,
      images: imageObjects.length,
    },
  };

  const registryBytes = readFileSync(repoPath(REGISTRY_REL));
  const registry = JSON.parse(registryBytes.toString('utf8'));
  checks.equal('registry:sha', sha256Bytes(registryBytes), REGISTRY_SHA256);
  checks.equal('registry:quarantined', registry.provenance.status, 'quarantined');
  checks.equal('registry:blocks', registry.blocks.length, 0);
  checks.equal('registry:compositions', registry.compositions.length, 0);
  checks.equal('registry:fonts', registry.fonts.length, 0);

  const declarations = {
    userDeclaration: crossIndex.declarations.userDeclaration,
    notClaimed: crossIndex.declarations.notClaimed,
    boundaries:
      '人工视觉观察只回答「看起来如何」：它不核实来源、不做许可或版权结论、不判断设计真实性、不构成适配批准或生产准入。' +
      '本页不代替任何人工判断，也不推断截图内容。',
  };

  const data = {
    phase: PHASE,
    task: '全量人工视觉审阅记录（review-only；不是审阅结论、不是来源/许可核实、不是生产准入）',
    batchDate: BATCH_DATE,
    page: { dir: OUT_DIR_REL, depthFromRepoRoot: OUT_DIR_REL.split('/').length },
    counts: {
      total: objects.length,
      blocks: blockObjects.length,
      adapted: baseline.objects.adapted,
      rejected: baseline.objects.rejected,
      images: imageObjects.length,
    },
    baseline,
    declarations,
    source: {
      crossIndex: CROSS_INDEX_REL,
      crossIndexSha256,
      reviewPage: P6_PAGE_REL,
      registry: {
        path: REGISTRY_REL,
        sha256: REGISTRY_SHA256,
        blocks: 0,
        compositions: 0,
        fonts: 0,
        provenanceStatus: 'quarantined',
      },
    },
    objects,
  };

  // 空记录模板：由同一份 core 生成，并用同一份 core 自校验（生成器与页面零分歧）。
  const template = core.buildEmptyRecord(objects, baseline);
  const expected = {
    phase: PHASE,
    baseline,
    objects: objects.map((o) => ({ id: o.id, kind: o.kind })),
  };
  const templateCheck = core.validateRecord(template, expected);
  checks.ok(
    'template:validates',
    templateCheck.ok,
    `空模板未通过核心校验：${templateCheck.errors.map((e) => e.code).join(', ')}`,
  );
  checks.equal(
    'template:all-unreviewed',
    core.countStatuses(template.observations)['not-reviewed'],
    133,
  );
  checks.equal(
    'template:recorded',
    133 - core.countStatuses(template.observations)['not-reviewed'],
    0,
  );

  return {
    checks,
    data,
    template,
    coreSource,
    uiSource,
    crossIndex,
    crossIndexSha256,
    objectsDigest,
  };
}

// ---------- 页面与 schema ----------

/** JSON 内嵌进 <script> 前的转义：`<` 一律 \u003c，杜绝 `</script>` 提前闭合。 */
function escapeJsonForHtml(json) {
  return json
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function renderSchema(data) {
  const schema = {
    $comment:
      'W16 S7 P7 人工视觉审阅记录格式 v1（JSON Schema 2020-12 子集）。' +
      '本文件由 scripts/w16-s7-p7-human-review.mjs 生成；记录校验的实际执行者是同源的 scripts/w16-s7-p7-page-core.js。',
    title: 'W16 S7 P7 人工视觉审阅记录',
    description:
      '只记录人工视觉观察，不含任何批准/生产准入语义。133 个审阅对象 = 101 个设计块（85 已适配 + 16 保持拒收）+ 32 张示例成品图。',
    type: 'object',
    additionalProperties: false,
    required: [
      'format',
      'schemaVersion',
      'createdAt',
      'updatedAt',
      'reviewer',
      'baseline',
      'observations',
      'counts',
    ],
    properties: {
      format: { const: RECORD_FORMAT },
      schemaVersion: { const: RECORD_SCHEMA_VERSION },
      createdAt: { type: ['string', 'null'], format: 'date-time' },
      updatedAt: { type: ['string', 'null'], format: 'date-time' },
      reviewer: { type: 'string', maxLength: 200 },
      baseline: {
        type: 'object',
        additionalProperties: false,
        required: ['phase', 'inherited', 'crossIndexSha256', 'objectsDigest', 'objects'],
        properties: {
          phase: { const: PHASE },
          inherited: {
            type: 'object',
            additionalProperties: false,
            required: ['files', 'aggregate'],
            properties: {
              files: { const: data.baseline.inherited.files },
              aggregate: { const: data.baseline.inherited.aggregate },
            },
          },
          crossIndexSha256: { const: data.baseline.crossIndexSha256 },
          objectsDigest: { const: data.baseline.objectsDigest },
          objects: {
            type: 'object',
            additionalProperties: false,
            required: ['total', 'blocks', 'adapted', 'rejected', 'images'],
            properties: {
              total: { const: data.baseline.objects.total },
              blocks: { const: data.baseline.objects.blocks },
              adapted: { const: data.baseline.objects.adapted },
              rejected: { const: data.baseline.objects.rejected },
              images: { const: data.baseline.objects.images },
            },
          },
        },
      },
      observations: {
        type: 'array',
        minItems: data.baseline.objects.total,
        maxItems: data.baseline.objects.total,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['objectId', 'kind', 'status', 'note', 'observedAt'],
          properties: {
            objectId: {
              type: 'string',
              pattern: '^(?:block:[a-z0-9][a-z0-9-]*|image:[A-Z0-9]{16,32})$',
            },
            kind: { enum: ['block', 'image'] },
            status: {
              enum: ['not-reviewed', 'looks-consistent', 'issue-found', 'cannot-determine'],
            },
            note: { type: 'string', maxLength: 2000 },
            observedAt: { type: ['string', 'null'], format: 'date-time' },
          },
        },
      },
      counts: {
        type: 'object',
        additionalProperties: false,
        required: ['not-reviewed', 'looks-consistent', 'issue-found', 'cannot-determine'],
        properties: {
          'not-reviewed': { type: 'integer', minimum: 0, maximum: data.baseline.objects.total },
          'looks-consistent': { type: 'integer', minimum: 0, maximum: data.baseline.objects.total },
          'issue-found': { type: 'integer', minimum: 0, maximum: data.baseline.objects.total },
          'cannot-determine': { type: 'integer', minimum: 0, maximum: data.baseline.objects.total },
        },
      },
    },
    'x-status-labels': STATUS_LABELS,
    'x-objects-digest': {
      algorithm:
        'SHA256( concat( objectId + "\\u0000" + subjectSha + "\\n" ), objects sorted by objectId in UTF-16 code unit order )',
      subjectShaForBlock:
        'all keys of the block sha set, sorted by key name, joined as k1=v1;k2=v2;…',
      subjectShaForImage: 'derivedSha256',
      value: data.baseline.objectsDigest,
    },
    'x-object-catalog': {
      total: data.baseline.objects.total,
      blocks: data.baseline.objects.blocks,
      adapted: data.baseline.objects.adapted,
      rejected: data.baseline.objects.rejected,
      images: data.baseline.objects.images,
    },
  };
  return `${JSON.stringify(schema, null, 2)}\n`;
}

const CSS = `
:root{--ink:#1a1a1a;--muted:#5f6368;--line:#dadce0;--panel:#f8f9fa;--accent:#0b57d0;--ok:#188038;--bad:#c5221f;--warn:#8a4b00;--bg:#fff}
*{box-sizing:border-box}
html,body{margin:0}
body{font:14px/1.55 ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;color:var(--ink);background:var(--bg)}
h1{font-size:21px;margin:0 0 6px}
h2{font-size:17px;margin:0}
h3{font-size:14px;margin:18px 0 6px}
code{font:12px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;background:#f1f3f4;padding:1px 4px;border-radius:4px;overflow-wrap:anywhere}
.top{max-width:1240px;margin:0 auto;padding:18px 16px 8px}
.phase{font-size:12px;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:2px 8px;vertical-align:middle}
.lede{margin:6px 0;color:#333}
.lede.warn{color:var(--warn)}
.toolbar{display:flex;align-items:flex-start;flex-wrap:wrap;gap:8px;margin:14px 0 6px}
button{font:inherit;padding:6px 12px;border:1px solid var(--line);border-radius:8px;background:#fff;color:var(--ink);cursor:pointer}
button:hover{border-color:#9aa0a6}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff}
button.danger{color:var(--bad);border-color:#f0c2c0}
.savestate{margin:4px 0;font-size:13px;color:var(--muted)}
.savestate.dirty{color:var(--warn);font-weight:600}
.statusline{margin:4px 0;font-size:13px;min-height:18px}
.statusline.ok{color:var(--ok)}
.statusline.bad{color:var(--bad)}
.meta{color:var(--muted);font-size:12.5px;margin:4px 0}
.quick-guide{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;margin:14px 0}
.quick-guide p{margin:0;padding-left:12px;border-left:3px solid #9aa0a6}
.scope{margin:8px 0;font-weight:600}
.review-instruction{padding:9px 12px;margin:10px 0;background:#f3f6f9;border-left:3px solid #527a91}
.technical,.more-actions{margin:12px 0;border-top:1px solid var(--line);padding-top:8px}
.technical summary,.more-actions summary{cursor:pointer;color:#455a64}
.more-actions .actions{margin-top:8px}
.handoff{margin:6px 0;color:#174ea6;font-weight:600}
.intro-notes{margin-top:10px}
main{max-width:1240px;margin:0 auto;padding:8px 16px 60px}
.filters{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--panel);margin-bottom:12px}
.primary-filters{width:100%}
.advanced-filters{width:100%;border-top:1px solid var(--line);padding-top:8px}
.advanced-content{display:grid;gap:10px;padding-top:10px}
.chiprow{display:flex;flex-wrap:wrap;gap:6px}
.chip{border-radius:999px;padding:4px 10px;font-size:13px;background:#fff}
.chip.active{border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent);font-weight:600}
.searchlabel{display:flex;flex-direction:column;gap:4px;font-size:12.5px;color:var(--muted)}
input[type=search]{font:inherit;padding:6px 10px;border:1px solid var(--line);border-radius:8px;min-width:260px}
.listhead,.row{display:grid;grid-template-columns:minmax(190px,1.2fr) 100px 150px minmax(120px,1fr);gap:10px;align-items:center}
.listhead{padding:6px 10px;color:var(--muted);font-size:12px;border-bottom:1px solid var(--line)}
.list{display:flex;flex-direction:column;border:1px solid var(--line);border-radius:10px;overflow:hidden}
.row{width:100%;text-align:left;border:0;border-bottom:1px solid #eee;border-radius:0;padding:8px 10px;background:#fff;font:inherit}
.row:last-child{border-bottom:0}
.row:hover{background:#f6f9fe}
.row.selected{background:#e8f0fe;box-shadow:inset 3px 0 0 var(--accent)}
.row:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
.cell-title{font-weight:600;overflow-wrap:anywhere}
.cell-note{color:#444;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.badge{display:inline-block;font-size:11.5px;padding:1px 7px;border-radius:999px;border:1px solid var(--line);text-align:center;white-space:nowrap}
.kind-adapted{background:#e6f4ea;border-color:#b7e1c1;color:#137333}
.kind-rejected{background:#fce8e6;border-color:#f3c1bd;color:#a50e0e}
.kind-image{background:#e8f0fe;border-color:#c6dafc;color:#174ea6}
.status-not-reviewed{color:var(--muted)}
.status-looks-consistent{color:var(--ok);font-weight:600}
.status-issue-found{color:var(--bad);font-weight:600}
.status-cannot-determine{color:var(--warn);font-weight:600}
.empty{padding:18px;color:var(--muted)}
.draft,.importpanel{border:1px solid var(--line);border-radius:10px;padding:12px;margin:0 0 12px;background:#fffdf5}
.draft.invalid,.importpanel.invalid{background:#fff5f5;border-color:#f0c2c0}
.importpanel.ok{background:#f3faf5;border-color:#b7e1c1}
.actions{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}
.errors{margin:6px 0;padding-left:18px}
.errors li{margin:3px 0}
.warn{color:var(--warn)}
.detail{position:fixed;top:0;right:0;bottom:0;width:min(820px,100%);overflow:auto;background:#fff;border-left:1px solid var(--line);box-shadow:-8px 0 24px rgba(0,0,0,.12);padding:16px 18px 60px;z-index:50}
.detailhead{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.detailhead h2{flex:1 1 auto;min-width:200px;word-break:break-all}
.closebtn{margin-left:auto}
.mono{font:12px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace;color:var(--muted)}
.facts{width:100%;border-collapse:collapse;margin:10px 0}
.facts th,.facts td{border-bottom:1px solid #eee;padding:5px 8px;text-align:left;vertical-align:top;font-size:12.8px}
.facts th{width:190px;color:var(--muted);font-weight:500}
.frames{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:10px 0}
.framebox{border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#fff}
.framebox .cap{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 8px;padding:6px 8px;font-size:12px;background:var(--panel);border-bottom:1px solid var(--line)}
.framebox .cap a{white-space:nowrap}
.framebox iframe{width:100%;height:380px;border:0;display:block;background:#fff}
.framebox .files{padding:4px 8px;font-size:11.5px;color:var(--muted)}
.rejectbox{border:1px solid #f3c1bd;background:#fff5f5;border-radius:8px;padding:10px 12px;margin:10px 0}
.rejectbox h3{margin-top:0}
.strong{font-weight:600}
.evidence{padding-left:18px;margin:6px 0}
.evidence li{margin:3px 0;font:12px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace;word-break:break-all}
.imagebox{margin:10px 0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--panel)}
.imagebox img{display:block;width:100%;max-height:520px;object-fit:contain;background:#fff}
.imagebox figcaption{padding:6px 10px}
.form{border-top:1px solid var(--line);margin-top:18px;padding-top:8px}
fieldset{border:0;padding:0;margin:0 0 8px}
legend{font-weight:600;padding:0;margin-bottom:6px}
.options{display:flex;flex-wrap:wrap;gap:8px}
.option{display:flex;align-items:flex-start;gap:8px;border:1px solid var(--line);border-radius:8px;padding:8px 10px;cursor:pointer;flex:1 1 210px}
.option input{margin-top:4px}
.option-copy{display:flex;flex-direction:column;gap:2px}
.option-copy small{font-size:12px;color:var(--muted)}
.option:has(input:checked){border-color:var(--accent);box-shadow:inset 0 0 0 1px var(--accent)}
.notelabel{display:flex;flex-direction:column;gap:4px;font-size:13px}
textarea{font:inherit;padding:8px 10px;border:1px solid var(--line);border-radius:8px;resize:vertical;min-height:92px}
footer{max-width:1240px;margin:0 auto;padding:0 16px 40px;color:var(--muted);font-size:12px;overflow-wrap:anywhere}
@media (max-width:820px){
  .quick-guide{grid-template-columns:1fr;gap:8px}
  .listhead{display:none}
  .row{grid-template-columns:1fr auto;grid-template-areas:"title badge" "status status" "note note";row-gap:2px}
  .cell-title{grid-area:title}.badge{grid-area:badge}.cell-status{grid-area:status}.cell-note{grid-area:note;white-space:normal}
  .frames{grid-template-columns:1fr}
  .framebox iframe{height:300px}
  input[type=search]{min-width:0;width:100%}
  .searchlabel{width:100%}
}
`.trim();

function renderHtml(data, coreSource, uiSource) {
  const dataJson = escapeJsonForHtml(JSON.stringify(data));
  const template = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>设计和示例图片检查</title>
<style>
__P7_CSS__
</style>
</head>
<body>
<header class="top">
  <h1>请帮我检查设计和示例图片是否正常显示</h1>
  <p class="lede">不用懂设计，也不用读英文。只需指出明显问题：版面错位、文字被切掉或挤在一起、图片缺失。</p>
  <div class="quick-guide" aria-label="审阅步骤">
    <p><strong>1. 点“从第一项开始”</strong><br>页面会自动打开第一项。</p>
    <p><strong>2. 看画面</strong><br>设计看三张对比图；示例图片看一张。</p>
    <p><strong>3. 选一种感受</strong><br>没把握就选“不确定”；也可留空。</p>
    <p><strong>4. 下载并发回</strong><br>可分次看；每次结束先下载记录文件，再发回这段对话。</p>
  </div>
  <p class="scope">需要你看的共 117 项：85 项设计对比 + 32 张示例图片。另有 16 项已决定保持拒收，不用审阅。</p>
  <div class="toolbar">
    <button id="btnstart" class="primary" type="button">从第一项开始</button>
    <button id="btnexport" type="button">下载记录文件</button>
    <details class="more-actions">
      <summary>其他操作（通常不用）</summary>
      <div class="actions">
        <button id="btnsave" type="button">暂存在这台电脑</button>
        <button id="btnreload" type="button">找回本机暂存</button>
        <button id="btnimport" type="button">读取已有记录文件</button>
        <button id="btnclear" class="danger" type="button">清空本页记录</button>
      </div>
    </details>
    <input id="fileinput" type="file" accept=".json,application/json" hidden>
  </div>
  <p class="handoff">看完或暂告一段落后，请把下载的记录文件作为附件发回这段对话。只保存在浏览器里，我收不到。</p>
  <p id="savestate" class="savestate">尚未保存（初始为 133 项未审阅）</p>
  <p id="statusline" class="statusline" role="status" aria-live="polite"></p>
  <details class="intro-notes">
    <summary>补充说明（可不看）</summary>
    <p class="lede">这项工作只记录你看到的外观，不判断图片或设计是否真实、不确认来源与版权，也不批准进入产品。任何填写都不会改变生产登记状态。</p>
    <p class="lede">用户声明（2026-11-17）：设计导出由 Google Stitch AI 生成并允许用于本项目；示例图片由 Qwen Image Local 本地生成并允许用于本项目。许可与来源没有在本页重新核实。</p>
    <p class="lede">浏览器暂存不是唯一副本：换浏览器、清缓存或换设备都会丢。下载的记录文件才是可交回的副本。</p>
  </details>
</header>
<main>
  <section class="filters" aria-label="筛选">
    <div class="chiprow primary-filters" role="group" aria-label="选择要看的内容">
      <button id="chipkindall" class="chip active" type="button">全部要看 117</button>
      <button id="chipkindblock" class="chip" type="button">设计对比 85</button>
      <button id="chipkindimage" class="chip" type="button">示例图片 32</button>
    </div>
    <details id="advancedfilters" class="advanced-filters">
      <summary>查找某一项或查看不用审阅的内容（可不使用）</summary>
      <div class="advanced-content">
        <button id="chiprejected" class="chip" type="button">查看 16 项保持拒收内容（不用审阅）</button>
        <label class="searchlabel">查找某一项（可选）
          <input id="search" type="search" placeholder="输入名称或编号" autocomplete="off">
        </label>
        <details class="status-filters">
          <summary>按记录情况筛选（可不使用）</summary>
          <div class="chiprow" role="group" aria-label="按记录情况筛选">
            <button id="chipall" class="chip active" type="button">全部记录 117</button>
            <button id="chip-not-reviewed" class="chip status-not-reviewed" type="button">还没看</button>
            <button id="chip-looks-consistent" class="chip status-looks-consistent" type="button">没看到明显问题</button>
            <button id="chip-issue-found" class="chip status-issue-found" type="button">我看到了问题</button>
            <button id="chip-cannot-determine" class="chip status-cannot-determine" type="button">我不确定</button>
          </div>
        </details>
      </div>
    </details>
    <div>
      <p id="progress" class="meta"></p>
      <p id="listcount" class="meta"></p>
    </div>
  </section>
  <section id="draftbanner" class="draft" hidden></section>
  <section id="importpanel" class="importpanel" hidden></section>
  <div class="listhead" aria-hidden="true"><span>要看的内容</span><span>类别</span><span>记录情况</span><span>你的补充</span></div>
  <div id="listbody" class="list" role="list" aria-label="需要查看的内容"></div>
  <aside id="detail" class="detail" hidden aria-label="审阅详情">
    <div id="detailbody"></div>
  </aside>
</main>
<footer>
  <p>这里只收集你的外观观察，不代表版权核实、正式批准或生产准入。</p>
  <details><summary>记录文件信息</summary><p>格式 <code>__P7_FORMAT__</code> v__P7_VERSION__；绑定继承基线 __P7_FILES__ 文件 / <code>__P7_AGG__</code>。</p></details>
</footer>
<script id="p7-data" type="application/json">__P7_DATA__</script>
<script id="p7-core">__P7_CORE__</script>
<script id="p7-ui">__P7_UI__</script>
</body>
</html>
`;
  return template
    .split('__P7_CSS__')
    .join(CSS)
    .split('__P7_DATA__')
    .join(dataJson)
    .split('__P7_CORE__')
    .join(coreSource)
    .split('__P7_UI__')
    .join(uiSource)
    .split('__P7_FORMAT__')
    .join(RECORD_FORMAT)
    .split('__P7_VERSION__')
    .join(String(RECORD_SCHEMA_VERSION))
    .split('__P7_FILES__')
    .join(String(INHERITED_BASELINE.files))
    .split('__P7_AGG__')
    .join(INHERITED_BASELINE.aggregate);
}

/** 页面级断言（生成时执行，失败即整批失败）。 */
function assertPage(html, data, coreSource) {
  const checks = new Checks();
  checks.ok(
    'page:objects-embedded',
    data.objects.every((o) => html.includes(o.id)),
    '有对象 ID 未进入页面数据',
  );
  checks.ok('page:no-remote-url', !/https?:\/\//.test(html), '页面出现远程 URL');
  checks.ok(
    'page:no-font-face',
    !/@font-face|\.woff2?|\.ttf|\.otf/i.test(html),
    '页面引用字体文件',
  );
  checks.ok(
    'page:no-html-sinks',
    !/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\s*\(|new Function|fetch\s*\(|XMLHttpRequest/.test(
      html,
    ),
    '页面出现 HTML 注入面或网络调用',
  );
  checks.ok('page:no-forbidden-words', !/approved|production-ready/i.test(html), '页面出现禁用词');
  checks.ok('page:core-verbatim', html.includes(coreSource), '页面内联核心与源文件不一致');
  checks.ok('page:escaped-json', !html.includes('</script><script'), '内嵌 JSON 未做脚本闭合转义');
  for (const label of [
    '请帮我检查设计和示例图片是否正常显示',
    '不用懂设计，也不用读英文',
    '85 项设计对比 + 32 张示例图片',
    '16 项已决定保持拒收',
    '从第一项开始',
    '不要评判设计好不好',
    '不用读懂或检查英文内容',
    '下载记录文件',
    '发回这段对话',
    '补充说明（可不看）',
    '未审阅',
    '看起来一致',
    '发现问题',
    '无法判断',
    '保持拒收',
    'unknown',
    'declared-only',
    'quarantined',
  ]) {
    checks.ok(`page:label:${label}`, html.includes(label), `缺少必需文案：${label}`);
  }
  checks.ok(
    'page:counts-133',
    data.counts.total === 133 && data.objects.length === 133,
    '对象计数不是 133',
  );
  return checks;
}

function escapePreviewText(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderPreviewContent(html, samples) {
  const markers = [];
  let inItems = false;
  let repeated = false;
  for (const match of html.matchAll(/\{\{[\s\S]*?\}\}/g)) {
    const token = match[0];
    const start = match.index;
    const base = { start, end: start + token.length, token };
    if (token === '{{#items}}') {
      if (inItems || repeated) throw new Error('预览模板循环格式不受支持');
      inItems = true;
      repeated = true;
      markers.push({ ...base, kind: 'start' });
    } else if (token === '{{/items}}') {
      if (!inItems) throw new Error('预览模板循环格式不受支持');
      inItems = false;
      markers.push({ ...base, kind: 'end' });
    } else {
      const value = /^\{\{item\.(?:(\d+)\.)?(image|alt|counter|title|index)\}\}$/.exec(token);
      if (!value || (value[1] === undefined) !== inItems)
        throw new Error(`预览模板含未知绑定：${token}`);
      const index = value[1] === undefined ? undefined : Number(value[1]);
      if (
        index !== undefined &&
        (!Number.isSafeInteger(index) || !['image', 'alt'].includes(value[2]))
      )
        throw new Error(`预览模板固定绑定不合法：${token}`);
      markers.push({
        ...base,
        kind: 'value',
        field: value[2],
        ...(index === undefined ? {} : { index }),
      });
    }
  }
  const remainder = html.replace(/\{\{[\s\S]*?\}\}/g, '');
  if (inItems || remainder.includes('{{') || remainder.includes('}}'))
    throw new Error('预览模板标记不完整');
  const start = markers.find((marker) => marker.kind === 'start');
  const end = markers.find((marker) => marker.kind === 'end');
  if (Boolean(start) !== Boolean(end) || markers.every((marker) => marker.field !== 'image'))
    throw new Error('预览模板缺少图片绑定或循环结束标记');
  if (start && markers.some((marker) => marker.index !== undefined))
    throw new Error('循环预览不能混用固定索引绑定');
  const fixedImages = markers.filter(
    (marker) => marker.field === 'image' && marker.index !== undefined,
  );
  if (!start) {
    const indices = fixedImages.map((marker) => marker.index);
    const maxIndex = Math.max(...indices);
    if (indices.length !== maxIndex + 1 || !indices.every((index, position) => index === position))
      throw new Error('固定图片绑定不是从 0 开始的连续序列');
  }
  const makeItem = (sample, index) => ({
    image: `../../w16-s7-p6-asset-review/${sample.sampleImage}`,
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
        if (!Number.isInteger(index) || index < 0 || index >= itemSet.length)
          throw new Error(`预览模板引用了不存在的示例图片：${token}`);
        const value = makeItem(itemSet[index], index)[field];
        return field === 'image' ? value : escapePreviewText(value);
      },
    );
  let rendered;
  if (start && end) {
    const prefix = html.slice(0, start.start);
    const template = html.slice(start.end, end.start);
    const suffix = html.slice(end.end);
    const loopSamples = [
      ...new Map(samples.map((sample) => [sample.bucket, sample])).values(),
    ].slice(0, 5);
    const repeated = loopSamples
      .slice(0, 5)
      .map((_sample, index) => replaceValues(template, index, loopSamples))
      .join('');
    rendered = replaceValues(prefix, 0) + repeated + replaceValues(suffix, 0);
  } else {
    rendered = replaceValues(html, 0);
  }
  if (/\{\{|\}\}/.test(rendered)) throw new Error('预览仍有未替换的模板占位符');
  return rendered;
}

function buildPreviewOutputs(crossIndex) {
  const samples = crossIndex.images.selected;
  const previews = [];
  for (const block of crossIndex.blocks.filter((item) => item.status === 'adapted')) {
    const variants = [
      ['original', `${block.source.archive}/index.html`, 'design-exports'],
      ['adapted', `${block.source.adaptedDir}/index.html`, 'block-adapted'],
      ['derived', block.previews.derived, 'review-assets/system-fonts'],
    ];
    for (const [variant, sourceRel, root] of variants) {
      const sourcePath = repoPath(sourceRel);
      const cssRel = `${sourceRel.slice(0, sourceRel.lastIndexOf('/'))}/style.css`;
      const cssPath = repoPath(cssRel);
      if (!existsSync(sourcePath) || !existsSync(cssPath))
        throw new Error(`预览源文件或样式缺失：${sourceRel} / ${cssRel}`);
      const htmlSource = readFileSync(sourcePath, 'utf8');
      const css = readFileSync(cssPath, 'utf8');
      if (/<\s*(?:script|iframe|object|embed)\b/i.test(htmlSource))
        throw new Error(`预览 HTML 含不允许的可执行或嵌套内容：${sourceRel}`);
      if (/(?:src|poster)\s*=\s*["']\s*(?:https?:|\/\/)/i.test(htmlSource))
        throw new Error(`预览 HTML 含远程媒体引用：${sourceRel}`);
      if (/@import\b|url\s*\(/i.test(css))
        throw new Error(`预览样式含未审核的外部资源引用：${cssRel}`);
      const staticHtml = htmlSource.replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*')/gi, '');
      if (/\son[a-z]+\s*=/i.test(staticHtml))
        throw new Error(`预览 HTML 含无法安全移除的事件属性：${sourceRel}`);
      const content = renderPreviewContent(staticHtml, samples);
      const cssHref =
        root === 'design-exports'
          ? `../../../design-exports/${block.blockId}/style.css`
          : root === 'block-adapted'
            ? `../../../block-adapted/${block.blockId}/style.css`
            : `../../../review-assets/system-fonts/${block.blockId}/style.css`;
      const document = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="script-src 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'"><title>${escapePreviewText(block.blockId)} - ${variant}</title><link rel="stylesheet" href="${cssHref}"><style>body{margin:0}.sample-notice{box-sizing:border-box;padding:8px 12px;background:#fff7d6;color:#493b00;font:14px/1.4 system-ui,sans-serif}</style></head><body><aside class="sample-notice">以下图片为本地生成的示例填充，不是原设计图片；仅用于查看版面。</aside>${content}</body></html>`;
      const filename = `previews/${block.blockId}-${variant}.html`;
      previews.push({ rel: filename, bytes: Buffer.from(document, 'utf8') });
    }
  }
  if (previews.length !== 255) throw new Error(`预览数量不是 255：${previews.length}`);
  return previews;
}

function buildOutputs(built) {
  const { data, template, coreSource, uiSource } = built;
  const html = renderHtml(data, coreSource, uiSource);
  const pageChecks = assertPage(html, data, coreSource);
  const schemaText = renderSchema(data);
  const templateText = `${JSON.stringify(template, null, 2)}\n`;
  const previewOutputs = buildPreviewOutputs(built.crossIndex);
  return {
    pageChecks,
    outputs: [
      { rel: 'index.html', bytes: Buffer.from(html, 'utf8') },
      { rel: 'review-record.schema.json', bytes: Buffer.from(schemaText, 'utf8') },
      { rel: 'review-record.template.json', bytes: Buffer.from(templateText, 'utf8') },
      ...previewOutputs,
    ],
  };
}

// ---------- 写盘 ----------

function resolveInside(outDir, rel) {
  const target = resolve(outDir, rel);
  const base = resolve(outDir);
  if (target !== base && !target.startsWith(base + sep)) {
    throw new Error(`输出路径越界：${rel}`);
  }
  return target;
}

function writeOutputs(outDir, outputs) {
  if (existsSync(outDir)) {
    const expected = new Set(outputs.map((output) => output.rel));
    const walkUnexpected = (dir, relBase) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const rel = relBase === '' ? entry.name : `${relBase}/${entry.name}`;
        if (entry.isDirectory()) walkUnexpected(join(dir, entry.name), rel);
        else if (!expected.has(rel)) {
          throw new Error(
            `输出目录存在非本生成器的文件，拒绝覆盖：${rel}。请人工确认后清理，或改用 --out 指定空目录。`,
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
    if (!readFileSync(target).equals(output.bytes)) different.push(output.rel);
  }
  const expected = new Set(outputs.map((output) => output.rel));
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

// ---------- 主流程 ----------

function buildReviewPage() {
  const built = buildReviewData();
  if (built.data === null) return { checks: built.checks, outputs: [], pageChecks: new Checks() };
  const { pageChecks, outputs } = buildOutputs(built);
  return { checks: built.checks, outputs, pageChecks, data: built.data };
}

function main() {
  const argv = process.argv.slice(2);
  const write = argv.includes('--write');
  const verify = argv.includes('--verify');
  const outIndex = argv.indexOf('--out');
  const outDir = outIndex >= 0 ? resolve(process.cwd(), argv[outIndex + 1]) : DEFAULT_OUT_DIR;

  const result = buildReviewPage();
  const checks = result.checks;
  const pageChecks = result.pageChecks;
  const failures = checks.failures.concat(pageChecks.failures);

  if (result.data) {
    const counts = result.data.counts;
    console.log(
      `对象 ${counts.total}（块 ${counts.blocks}：适配 ${counts.adapted} / 拒收 ${counts.rejected}；图 ${counts.images}）；` +
        `registry ${result.data.source.registry.provenanceStatus} ${result.data.source.registry.blocks}/${result.data.source.registry.compositions}/${result.data.source.registry.fonts}`,
    );
  }
  const totalChecks = checks.list.length + pageChecks.list.length;
  console.log(
    `校验 ${String(totalChecks - failures.length)}/${String(totalChecks)} 通过，失败 ${String(failures.length)} 项`,
  );
  for (const failure of failures) console.error(`FAIL ${failure.id}: ${failure.detail}`);
  if (failures.length > 0) {
    console.error('存在校验失败：不产出、不落盘（fail-closed）。');
    return 1;
  }

  if (verify) {
    const outcome = verifyOutputs(outDir, result.outputs);
    const bad = outcome.missing.length + outcome.different.length + outcome.extra.length;
    console.log(
      `verify: missing ${String(outcome.missing.length)} / different ${String(outcome.different.length)} / extra ${String(outcome.extra.length)} → ${bad === 0 ? '一致' : '不一致'}`,
    );
    for (const rel of outcome.missing) console.error(`MISSING ${rel}`);
    for (const rel of outcome.different) console.error(`DIFFERENT ${rel}`);
    for (const rel of outcome.extra) console.error(`EXTRA ${rel}`);
    return bad === 0 ? 0 : 1;
  }

  if (write) {
    const count = writeOutputs(outDir, result.outputs);
    const totalBytes = result.outputs.reduce((sum, output) => sum + output.bytes.length, 0);
    console.log(`write: ${String(count)} 个文件（${String(totalBytes)} 字节）→ ${outDir}`);
    const recheck = verifyOutputs(outDir, result.outputs);
    const bad = recheck.missing.length + recheck.different.length + recheck.extra.length;
    console.log(`write 后复检：${bad === 0 ? '一致（幂等）' : '不一致'}`);
    return bad === 0 ? 0 : 1;
  }

  console.log('（未加 --write：只计算与校验，不落盘；加 --verify 可比对既有输出）');
  return 0;
}

export {
  buildReviewData,
  buildReviewPage,
  buildOutputs,
  renderHtml,
  renderSchema,
  verifyOutputs,
  writeOutputs,
  objectDigest,
  blockSubjectSha,
  escapeJsonForHtml,
  DEFAULT_OUT_DIR,
  OUT_DIR_REL,
  CROSS_INDEX_REL,
  P6_DIR_REL,
  REGISTRY_REL,
  CORE_PATH,
  UI_PATH,
  INHERITED_BASELINE,
  PHASE,
  BATCH_DATE,
  RECORD_FORMAT,
  RECORD_SCHEMA_VERSION,
  STATUS_LABELS,
  Checks,
};

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  process.exit(main());
}
