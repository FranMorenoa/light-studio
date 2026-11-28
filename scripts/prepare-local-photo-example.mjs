/**
 * W16 S7 P5 示例站点项目生成（ADR-0080 / D-231）。
 *
 * 从 `manifest/source-inventory.json` 的 54 张全量清单里**确定性**选出 32 张（2026-11-17
 * 用户拍板扩量：三档长宽比配额 1:1×11 / 2:3×11 / 3:2×10，桶配额 静物 7 / 山水 9 /
 * 几何 9 / 街景 1 / 人物 6——street 桶纯街景可用仅 1，带人物街景被 people 桶先收），
 * 派生预览级 WebP 原图（最长边 1600，质量 85）进 `site-project/assets/originals/`，
 * 并生成一个真正可构建的示例项目（project.json + content/，走既有正式模板
 * `editorial-black` 与既有构建函数；作品结构 4 组照 + 2 单张）。源目录全程只读；未选中
 * 的图在 selection.json 里有明确状态。调整规模只改下方配额常量后用 `--force` 重跑。
 *
 * 幂等：同一源根 + 同一清单 → 产物逐 bytes 一致（ID/时间戳全部确定性生成）。
 * 目标冲突：`site-project/` 已存在且内容与本轮生成不一致时默认报错退出（`--force` 整目录
 * 重建），绝不静默覆盖用户手工改动。
 *
 * 用法：
 *   node scripts/prepare-local-photo-example.mjs --source-root <目录> --out-root <目录> [--force]
 *
 * 退出码：0 成功；2 参数缺失；3 清单缺失或与源目录对不上；4 派生失败；5 目标冲突。
 */
import { createHash } from 'node:crypto';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createRequire } from 'node:module';

function argValue(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const sourceRoot = argValue('--source-root');
const outRoot = argValue('--out-root');
const force = process.argv.includes('--force');
if (sourceRoot === undefined || outRoot === undefined) {
  process.stderr.write('缺少 --source-root 或 --out-root（两者都必须显式给出）\n');
  process.exit(2);
}

const inventoryPath = join(outRoot, 'manifest', 'source-inventory.json');
if (!existsSync(inventoryPath)) {
  process.stderr.write(
    `清单缺失：先运行 scripts/build-local-photo-manifest.mjs（期望 ${inventoryPath}）\n`,
  );
  process.exit(3);
}
const inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
if (inventory.pngCount !== 54 || inventory.entries.length !== 54) {
  process.stderr.write(
    `清单不完整（期望 54，实际 ${String(inventory.entries.length)}），先重建清单\n`,
  );
  process.exit(3);
}
// 清单与源目录对账：每个名字都还能在源目录找到、SHA 一致才算数。
const sourceFiles = new Set(readdirSync(sourceRoot));
for (const entry of inventory.entries) {
  if (!sourceFiles.has(entry.name)) {
    process.stderr.write(`清单与源目录对不上：${entry.name} 不在源目录\n`);
    process.exit(3);
  }
  const bytes = readFileSync(join(sourceRoot, entry.name));
  if (createHash('sha256').update(bytes).digest('hex') !== entry.pngSha256) {
    process.stderr.write(`源图内容与清单 SHA 不一致：${entry.name}\n`);
    process.exit(3);
  }
}

// ---- 选图（确定性） ------------------------------------------------------------

const BUCKET_RULES = [
  [
    'architecture-geometry',
    /楼梯|百叶窗|美术馆|拱门|停车场|回廊|幕墙|外墙|看台|立柱|圆顶|路口|客机|停机坪|玻璃|栈桥的木质|建筑/,
  ],
  [
    'landscape',
    /湖面|孤舟|木屋|雪地|竹林|灯塔|海岸线|栈桥|芦苇|稻田|晒谷场|防波堤|渔村|海面|茶园|城墙|小镇|码头鱼市|港口/,
  ],
  [
    'people',
    /小号手|渔夫|女生|老人|匠人|摊主|采茶|缝纫|太极|行人|长椅|下棋|作画|垂钓|漫步者|人群|琴/,
  ],
  ['street', /便利店|食堂|石板路|早市|骑楼|街头|十字路口/],
  ['still', /怀表|书本|咖啡|砂锅|报纸|早餐|绿植|浇水壶|台灯|书架|书库|钢琴|琴谱|修表|表芯/],
];

function bucketOf(prompt) {
  for (const [bucket, pattern] of BUCKET_RULES) {
    if (pattern.test(prompt)) return bucket;
  }
  return 'other';
}

// 2026-11-17 用户拍板（待拍板项 2 选「扩量或调整桶配额后由脚本一键重建」）：由 16 张
// 扩到 32 张，三档长宽比 11/11/10，桶配额 7/9/9/1/6；站点作品结构相应扩为
// 4 组照 + 2 单张。后续再调整只改这批常量重跑本脚本（--force 重建）。
const ASPECT_QUOTA = { '1:1': 11, '2:3': 11, '3:2': 10 }; // 可用：19/19/16
const BUCKET_TARGET = {
  still: 7, // 桶内可用 9（8×1:1 + 1×3:2）
  landscape: 9, // 可用 14
  'architecture-geometry': 9, // 可用 18
  street: 1, // 带人物街景被 people 桶先收，纯街景可用仅 1
  people: 6, // 可用 10
  other: 0,
};
const TARGET_TOTAL = 32;

const withBucket = inventory.entries
  .map((entry) => ({ ...entry, bucket: bucketOf(entry.prompt ?? '') }))
  .sort((left, right) => left.name.localeCompare(right.name));

const selected = [];
const bucketCount = {};
const aspectCount = {};
const pickFromBucket = (bucket) => {
  // 组内偏好剩余配额最大的长宽比；并列时按名字序（确定性）。
  const candidates = withBucket
    .filter(
      (entry) =>
        entry.bucket === bucket &&
        !selected.some((item) => item.name === entry.name) &&
        (aspectCount[entry.aspect] ?? 0) < (ASPECT_QUOTA[entry.aspect] ?? 0),
    )
    .sort((left, right) => {
      const leftRemaining = (ASPECT_QUOTA[left.aspect] ?? 0) - (aspectCount[left.aspect] ?? 0);
      const rightRemaining = (ASPECT_QUOTA[right.aspect] ?? 0) - (aspectCount[right.aspect] ?? 0);
      if (leftRemaining !== rightRemaining) return rightRemaining - leftRemaining;
      return left.name.localeCompare(right.name);
    });
  return candidates[0];
};

const bucketRotation = ['still', 'landscape', 'architecture-geometry', 'street', 'people'];
let guard = 0;
while (selected.length < TARGET_TOTAL && guard < 200) {
  guard += 1;
  let picked = false;
  for (const bucket of bucketRotation) {
    if (selected.length >= TARGET_TOTAL) break;
    if ((bucketCount[bucket] ?? 0) >= (BUCKET_TARGET[bucket] ?? 0)) continue;
    const entry = pickFromBucket(bucket);
    if (entry === undefined) continue;
    selected.push(entry);
    bucketCount[bucket] = (bucketCount[bucket] ?? 0) + 1;
    aspectCount[entry.aspect] = (aspectCount[entry.aspect] ?? 0) + 1;
    picked = true;
  }
  if (!picked) break;
}

if (selected.length !== TARGET_TOTAL) {
  process.stderr.write(`选图不足：${String(selected.length)}/${String(TARGET_TOTAL)}\n`);
  process.exit(3);
}
const aspectsCovered = Object.keys(ASPECT_QUOTA).filter(
  (aspect) => (aspectCount[aspect] ?? 0) >= 4,
);
if (aspectsCovered.length !== 3) {
  process.stderr.write(`长宽比覆盖不足：${JSON.stringify(aspectCount)}\n`);
  process.exit(3);
}

// ---- 角色分配 ------------------------------------------------------------------

const ROLE_PLAN = [
  { work: 'still', title: '静物暗调', en: 'Still Lifes in Low Light', bucket: 'still', max: 7 },
  { work: 'journeys', title: '山水行旅', en: 'Landscape Journeys', bucket: 'landscape', max: 9 },
  {
    work: 'geometric-light',
    title: '几何光影',
    en: 'Geometric Light',
    bucket: 'architecture-geometry',
    max: 9,
  },
  { work: 'street-frame', title: '街角一帧', en: 'A Street Corner', bucket: 'street', max: 1 },
  { work: 'portrait-row', title: '人物侧写', en: 'Portrait Notes', bucket: 'people', max: 5 },
  { work: 'portrait-frame', title: '人物一帧', en: 'One Portrait', bucket: 'people', max: 1 },
];

const roleAssignments = [];
const used = new Set();
for (const plan of ROLE_PLAN) {
  const picks = selected
    .filter((entry) => entry.bucket === plan.bucket && !used.has(entry.name))
    .slice(0, plan.max);
  for (const entry of picks) used.add(entry.name);
  roleAssignments.push({ plan, entries: picks });
}
const unassigned = selected.filter((entry) => !used.has(entry.name));

// ---- 确定性 ID -----------------------------------------------------------------

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
function encodeBase32(value, length) {
  let out = '';
  let rest = value;
  for (let i = 0; i < length; i += 1) {
    out = ALPHABET[rest % ALPHABET.length] + out;
    rest = Math.floor(rest / ALPHABET.length);
  }
  return out;
}
let counter = 0;
function nextId(kindTag) {
  // kindTag: D=asset(series 成员) W=work C=collection P=page
  // 形如 01P5 + 类型位 + 19 位计数（base32）+ 2 位校验位 = 26 位 Crockford 集内 ULID。
  counter += 1;
  return `01P5${kindTag}${encodeBase32(counter, 19)}${ALPHABET[counter % ALPHABET.length]}${ALPHABET[(counter + 3) % ALPHABET.length]}`;
}

// ---- 派生预览原图 ---------------------------------------------------------------

function createSharp() {
  const requireFromMedia = createRequire(
    new URL('../packages/media/package.json', import.meta.url),
  );
  return requireFromMedia('sharp');
}
const sharp = createSharp();

const staging = mkdtempSync(join(tmpdir(), 'psb-p5-prepare-'));
let staged;
try {
  staged = [];
  for (const entry of selected) {
    const sourceBytes = readFileSync(join(sourceRoot, entry.name));
    const webp = await sharp(sourceBytes)
      .rotate()
      .resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    const metadata = await sharp(webp).metadata();
    staged.push({
      entry,
      webp,
      sha256: createHash('sha256').update(webp).digest('hex'),
      bytes: webp.byteLength,
      width: metadata.width,
      height: metadata.height,
    });
  }

  // ---- 组装项目内容 -----------------------------------------------------------

  const assets = staged.map((item) => ({
    id: nextId('D'),
    sha256: item.sha256,
    bytes: item.bytes,
    mime: 'image/webp',
    width: item.width,
    height: item.height,
    originalPath: `assets/originals/${item.sha256}.webp`,
    // z.iso.datetime() 只认 UTC Z 格式；sidecar 的纳秒 +08:00 归一化为毫秒 UTC。
    importedAt:
      item.entry.created === 'unknown'
        ? '2026-11-03T00:00:00.000Z'
        : new Date(item.entry.created).toISOString(),
    title: `示例 ${item.entry.name.slice(6, 17)}`,
    text: {
      'zh-CN': `AI 生成示例图（提示词见 manifest/source-inventory.json，seed ${String(item.entry.seed)}）。`,
      en: `AI-generated sample image (see manifest/source-inventory.json, seed ${String(item.entry.seed)}).`,
    },
    exif: null,
    params: [],
  }));

  const works = [];
  const addresses = { 'zh-CN': {}, en: {} };
  let workCounter = 0;
  const createdBase = Date.parse('2026-11-03T08:20:00.000Z');
  for (const { plan, entries: picks } of roleAssignments) {
    if (picks.length === 0) continue;
    workCounter += 1;
    const workId = nextId('W');
    const memberIds = picks.map(
      (pick) => assets[staged.findIndex((item) => item.entry === pick)].id,
    );
    const coverId = memberIds[0];
    const isSingle = picks.length === 1;
    const slug = plan.work;
    addresses['zh-CN'][workId] = slug;
    addresses.en[workId] = slug;
    const createdAtIso = new Date(createdBase + workCounter * 1000).toISOString();
    if (isSingle) {
      works.push({
        id: workId,
        kind: 'single',
        title: plan.title,
        text: {
          'zh-CN': `生成示例：${plan.title}。图片由本机 AI 生成，仅用于演示站点结构，非真实拍摄。`,
          en: `Generated sample: ${plan.en}. Images are AI-generated for demo purposes only.`,
        },
        customFields: [{ key: 'source', label: '来源', value: 'AI 生成示例' }],
        createdAt: createdAtIso,
        assetId: coverId,
      });
    } else {
      works.push({
        id: workId,
        kind: 'series',
        title: plan.title,
        text: {
          'zh-CN': `生成示例组照（${String(picks.length)} 帧）：${plan.title}。图片由本机 AI 生成，仅用于演示站点结构。`,
          en: `Generated sample series (${String(picks.length)} frames): ${plan.en}. AI-generated, demo only.`,
        },
        customFields: [{ key: 'source', label: '来源', value: 'AI 生成示例' }],
        createdAt: createdAtIso,
        members: memberIds,
        coverAssetId: coverId,
        sceneNotes: {},
      });
    }
  }
  if (unassigned.length > 0) {
    // 轮转选满 32 张时按设计不会出现；出现则报错而不是悄悄塞进某个组照。
    process.stderr.write(
      `角色分配后仍有未分配的选中图：${JSON.stringify(unassigned.map((entry) => entry.name))}\n`,
    );
    process.exit(3);
  }

  const pages = [
    {
      id: nextId('P'),
      kind: 'home',
      title: '首页',
      intro: {
        'zh-CN': '生成示例站点：由本机 AI 生成图片驱动，仅用于演示，不含真实摄影作者经历。',
        en: 'Sample site: powered by locally AI-generated images, for demo only.',
      },
      body: '本站全部照片为本机 AI 生成示例，用于演示站点结构与模板。',
      modules: [
        {
          type: 'catalog',
          entries: [
            {
              title: '近作章节',
              intro: '跳到本页的近作一章。',
              imageAssetId: assets[0].id,
              target: { kind: 'section', index: 1 },
              showCount: false,
            },
            {
              title: '关于页',
              intro: '打开关于页。',
              imageAssetId: null,
              target: { kind: 'page', pageId: '__ABOUT__' },
              showCount: true,
            },
          ],
        },
        {
          type: 'section',
          title: '近作',
          intro: {
            'zh-CN': '三组生成示例组照。',
            en: 'Three generated sample series.',
          },
          source: { mode: 'fixed', workIds: '__SERIES_WORKS__' },
        },
        {
          type: 'gallery',
          title: '山野与城',
          source: { mode: 'follow', collectionId: '__C1__', includeDescendants: true },
        },
      ],
      inNavigation: true,
      order: 0,
      withdrawn: false,
    },
    {
      id: '__GALLERY__',
      kind: 'gallery',
      title: '展列',
      intro: {
        'zh-CN': '静物与人物的展列页。',
        en: 'Gallery of still lifes and portraits.',
      },
      body: '展列正文（生成示例）。',
      modules: [
        {
          type: 'gallery',
          title: '静物与人',
          source: { mode: 'follow', collectionId: '__C2__', includeDescendants: false },
        },
      ],
      inNavigation: true,
      order: 1,
      withdrawn: false,
    },
    {
      id: '__ABOUT__',
      kind: 'custom',
      title: '关于',
      intro: {
        'zh-CN': '关于本示例站。',
        en: 'About this sample site.',
      },
      body: '本站是「摄影建站工具」的本地示例：全部照片由本机 AI 生成（清单见 manifest/source-inventory.json），文字为演示文案，不代表真实摄影作者经历。',
      modules: [
        {
          type: 'section',
          title: '示例说明',
          intro: {
            'zh-CN': '图片与文字均为生成示例。',
            en: 'Images and texts are generated samples.',
          },
          source: { mode: 'fixed', workIds: '__SINGLE_WORKS__' },
        },
      ],
      inNavigation: true,
      order: 2,
      withdrawn: false,
    },
    {
      id: '__DETAIL__',
      kind: 'detail-preset',
      title: '详情预设',
      intro: {
        'zh-CN': '结构占位页，只声明详情版式。',
        en: 'A structural page that only declares the detail layout.',
      },
      body: '详情预设正文（生成示例）。',
      modules: [],
      inNavigation: false,
      order: 3,
      withdrawn: false,
    },
  ];

  const homePage = pages[0];
  const aboutPage = pages[2];
  const galleryPage = pages[1];
  const detailPage = pages[3];
  const seriesWorks = works.filter((work) => work.kind === 'series');
  const singleWorks = works.filter((work) => work.kind === 'single');
  homePage.modules[2].source.collectionId = nextId('C');
  const collection1Id = homePage.modules[2].source.collectionId;
  const collection2Id = nextId('C');
  homePage.modules[1].source.workIds = seriesWorks.map((work) => work.id);
  aboutPage.modules[0].source.workIds = singleWorks.map((work) => work.id);
  aboutPage.id = nextId('P');
  galleryPage.id = nextId('P');
  detailPage.id = nextId('P');
  homePage.modules[0].entries[1].target.pageId = aboutPage.id;
  galleryPage.modules[0].source.collectionId = collection2Id;

  const collections = [
    {
      id: collection1Id,
      parentId: null,
      name: '山野与城（生成示例）',
      order: 0,
      workIds: seriesWorks.map((work) => work.id),
    },
    {
      id: collection2Id,
      parentId: null,
      name: '静物与人（生成示例）',
      order: 0,
      workIds: [
        ...seriesWorks.slice(0, 1).map((work) => work.id),
        ...singleWorks.map((work) => work.id),
      ],
    },
  ];

  addresses['zh-CN'][homePage.id] = 'index';
  addresses['zh-CN'][galleryPage.id] = 'gallery';
  addresses['zh-CN'][aboutPage.id] = 'studio';
  addresses['zh-CN'][detailPage.id] = 'detail';
  addresses.en[homePage.id] = 'index';
  addresses.en[galleryPage.id] = 'gallery';
  addresses.en[aboutPage.id] = 'studio';
  addresses.en[detailPage.id] = 'detail';

  const projectJson = {
    schemaVersion: 1,
    site: {
      name: '本地示例 · 生成图片演示站',
      author: 'AI 生成示例（非真实摄影作者）',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN', 'en'],
      preset: 'editorial-black',
      favicon: null,
      footer: {
        'zh-CN': '本地示例站 · 全部照片为本机 AI 生成，仅用于演示。',
        en: 'Local sample site. All photos are locally AI-generated, for demo only.',
      },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [
      { pageId: homePage.id, label: { 'zh-CN': '首页', en: 'Home' }, order: 0 },
      { pageId: galleryPage.id, label: { 'zh-CN': '展列', en: 'Gallery' }, order: 1 },
      { pageId: aboutPage.id, label: { 'zh-CN': '关于', en: 'About' }, order: 2 },
    ],
    addresses,
  };

  // ---- 写盘（staging 校验通过后一次落位） --------------------------------------

  const projectDir = join(outRoot, 'site-project');
  const yamlScalar = (value) => JSON.stringify(value);
  const serializeWork = (work) => {
    const lines = ['---'];
    lines.push(`id: ${work.id}`);
    lines.push(`kind: ${work.kind}`);
    lines.push(`title: ${yamlScalar(work.title)}`);
    lines.push('text:');
    lines.push(`  zh-CN: ${yamlScalar(work.text['zh-CN'])}`);
    lines.push(`  en: ${yamlScalar(work.text.en)}`);
    if (work.customFields.length > 0) {
      lines.push('customFields:');
      for (const field of work.customFields) {
        lines.push(`  - key: ${field.key}`);
        lines.push(`    label: ${yamlScalar(field.label)}`);
        lines.push(`    value: ${yamlScalar(field.value)}`);
      }
    }
    lines.push(`createdAt: ${work.createdAt}`);
    if (work.kind === 'series') {
      lines.push('members:');
      for (const member of work.members) lines.push(`  - ${member}`);
      lines.push(`coverAssetId: ${work.coverAssetId}`);
      lines.push('sceneNotes: {}');
    } else {
      lines.push(`assetId: ${work.assetId}`);
    }
    lines.push('---');
    lines.push('');
    lines.push(work.text['zh-CN']);
    lines.push('');
    return lines.join('\n');
  };
  const serializePage = (page) => {
    const yamlValue = (value) => JSON.stringify(value);
    const lines = ['---'];
    lines.push(`id: ${page.id}`);
    lines.push(`kind: ${page.kind}`);
    lines.push(`parentId: null`);
    lines.push(`title: ${yamlScalar(page.title)}`);
    lines.push('intro:');
    lines.push(`  zh-CN: ${yamlScalar(page.intro['zh-CN'])}`);
    lines.push(`  en: ${yamlScalar(page.intro.en)}`);
    if (page.modules.length === 0) {
      lines.push('modules: []');
    } else {
      lines.push('modules:');
    }
    for (const module of page.modules) {
      lines.push(`  - type: ${module.type}`);
      if (module.entries !== undefined) {
        lines.push('    entries:');
        for (const entry of module.entries) {
          lines.push(`      - title: ${entry.title}`);
          lines.push(`        intro: ${entry.intro}`);
          lines.push(
            `        imageAssetId: ${entry.imageAssetId === null ? 'null' : entry.imageAssetId}`,
          );
          lines.push('        target:');
          lines.push(`          kind: ${entry.target.kind}`);
          if (entry.target.kind === 'section')
            lines.push(`          index: ${String(entry.target.index)}`);
          if (entry.target.kind === 'page') lines.push(`          pageId: ${entry.target.pageId}`);
          lines.push(`        showCount: ${entry.showCount ? 'true' : 'false'}`);
        }
      }
      if (module.title !== undefined) lines.push(`    title: ${yamlValue(module.title)}`);
      if (module.intro !== undefined) {
        lines.push('    intro:');
        lines.push(`      zh-CN: ${module.intro['zh-CN']}`);
        lines.push(`      en: ${module.intro.en}`);
      }
      if (module.source !== undefined) {
        lines.push('    source:');
        lines.push(`      mode: ${module.source.mode}`);
        if (module.source.mode === 'fixed') {
          lines.push('      workIds:');
          for (const workId of module.source.workIds) lines.push(`        - ${workId}`);
        }
        if (module.source.collectionId !== undefined) {
          lines.push(`      collectionId: ${module.source.collectionId}`);
          lines.push(
            `      includeDescendants: ${module.source.includeDescendants ? 'true' : 'false'}`,
          );
        }
      }
    }
    lines.push(`inNavigation: ${page.inNavigation ? 'true' : 'false'}`);
    lines.push(`order: ${String(page.order)}`);
    lines.push(`withdrawn: false`);
    lines.push('---');
    lines.push('');
    lines.push(page.body);
    lines.push('');
    return lines.join('\n');
  };

  const files = new Map();
  files.set(join(projectDir, 'project.json'), `${JSON.stringify(projectJson, null, 2)}\n`);
  files.set(join(projectDir, 'content', 'assets.json'), `${JSON.stringify(assets, null, 2)}\n`);
  files.set(
    join(projectDir, 'content', 'collections.json'),
    `${JSON.stringify(collections, null, 2)}\n`,
  );
  for (const work of works) {
    files.set(join(projectDir, 'content', 'works', `${work.id}.md`), serializeWork(work));
  }
  for (const page of pages) {
    files.set(join(projectDir, 'content', 'pages', `${page.id}.md`), serializePage(page));
  }
  for (const item of staged) {
    files.set(join(projectDir, 'assets', 'originals', `${item.sha256}.webp`), item.webp);
  }
  const selection = {
    schemaVersion: 1,
    generatedWith: 'scripts/prepare-local-photo-example.mjs',
    rule: {
      total: TARGET_TOTAL,
      aspectQuota: ASPECT_QUOTA,
      bucketTarget: BUCKET_TARGET,
      bucketRules: BUCKET_RULES.map(([bucket]) => bucket),
      note: '确定性轮转：桶序 still→landscape→architecture-geometry→street→people，组内偏好剩余配额最大的长宽比，并列按文件名序',
    },
    selected: roleAssignments.flatMap(({ plan, entries: picks }) =>
      picks.map((entry) => ({
        name: entry.name,
        bucket: entry.bucket,
        aspect: entry.aspect,
        role: plan.work,
        roleTitle: plan.title,
        derived: {
          format: 'webp',
          longestSide: 1600,
          quality: 85,
        },
        derivedSha256: staged.find((item) => item.entry === entry)?.sha256 ?? 'unknown',
      })),
    ),
    notSelected: withBucket
      .filter((entry) => !used.has(entry.name))
      .map((entry) => ({
        name: entry.name,
        bucket: entry.bucket,
        aspect: entry.aspect,
        status:
          selected.some((item) => item.name === entry.name) === true
            ? 'selected-unassigned'
            : (bucketCount[entry.bucket] ?? 0) >= (BUCKET_TARGET[entry.bucket] ?? 0)
              ? 'not-selected:bucket-quota-filled'
              : 'not-selected:aspect-quota-filled',
      })),
  };

  // 目标冲突检测：现有 site-project 与本轮生成不一致 → 除非 --force。
  if (existsSync(projectDir) && !force) {
    let differs = false;
    for (const [path, content] of files) {
      if (!existsSync(path)) {
        differs = true;
        break;
      }
      const existing = readFileSync(path);
      const next = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
      if (!existing.equals(next)) {
        differs = true;
        break;
      }
    }
    // 现场文件计数忽略构建产物目录（dist/ 与 assets/public/ 由构建脚本产出，
    // 不属于本脚本的幂等对账范围）；其余多出/缺失文件都算冲突。
    const ARTIFACT_DIRS = new Set(['dist', 'public']);
    const existingCount = (dir) => {
      let n = 0;
      for (const item of readdirSync(dir, { withFileTypes: true })) {
        if (item.isDirectory()) {
          if (dir === projectDir && ARTIFACT_DIRS.has(item.name)) continue;
          if (dir.endsWith(join(projectDir, 'assets')) && ARTIFACT_DIRS.has(item.name)) continue;
          n += existingCount(join(dir, item.name));
        } else {
          n += 1;
        }
      }
      return n;
    };
    if (!differs && existingCount(projectDir) !== files.size) differs = true;
    if (differs) {
      process.stderr.write(
        `目标冲突：${projectDir} 已存在且与本轮生成不一致。确认重建请加 --force（整目录替换）。\n`,
      );
      rmSync(staging, { recursive: true, force: true });
      process.exit(5);
    }
    process.stdout.write('示例项目已是最新（幂等重跑，零改动）。\n');
    rmSync(staging, { recursive: true, force: true });
    writeFileSync(
      join(outRoot, 'manifest', 'selection.json'),
      `${JSON.stringify(selection, null, 2)}\n`,
      'utf8',
    );
    process.exit(0);
  }

  // 先写 staging，再整目录替换（失败不损坏已有产物）。
  for (const [path, content] of files) {
    const relative = path.slice(projectDir.length + 1);
    const stagedPath = join(staging, 'site-project', relative);
    mkdirSync(join(stagedPath, '..'), { recursive: true });
    writeFileSync(stagedPath, content);
  }
  const selectionOut = join(staging, 'manifest-selection.json');
  writeFileSync(selectionOut, `${JSON.stringify(selection, null, 2)}\n`, 'utf8');
  if (force && existsSync(projectDir)) rmSync(projectDir, { recursive: true, force: true });
  mkdirSync(outRoot, { recursive: true });
  // 移动 staging → 最终位置。
  const { cpSync } = await import('node:fs');
  // staging 可能在不同盘符的临时目录，统一复制落位（跨盘 rename 会 EXDEV）。
  cpSync(join(staging, 'site-project'), projectDir, { recursive: true });
  writeFileSync(
    join(outRoot, 'manifest', 'selection.json'),
    `${JSON.stringify(selection, null, 2)}\n`,
    'utf8',
  );
  rmSync(staging, { recursive: true, force: true });
  process.stdout.write(
    `示例项目完成：${String(files.size)} 个文件（${String(assets.length)} 图派生 WebP、${String(works.length)} 作品、${String(collections.length)} 合集、${String(pages.length)} 页面）→ ${projectDir}\n`,
  );
} catch (error) {
  rmSync(staging, { recursive: true, force: true });
  process.stderr.write(`派生失败：${error?.message ?? String(error)}\n`);
  process.exit(4);
}
