/**
 * W16 S6 性价比阶段·浏览器域（C 域）夹具：板块编辑器成本验证专用。
 *
 * 与 tests/e2e/prepare-block-editor.mjs 同一套 vite ssrLoadModule 模式，但夹具构造
 * 写在本文件里（写域限制：不能新建 tests/support 下的文件），只**只读复用**既有入口：
 * - tests/unit/templates/block-helpers.ts 的 buildBlock / setupFamily / declaredFile；
 * - tests/support/block-build-fixture.ts 的 syntheticFixture（迁移后的 v2 项目根）；
 * - packages/project-io 的 writeProjectV2 / writeFrontMatter / writeTextAtomic；
 * - packages/templates 的 computeManifestDigest。
 *
 * 产出（全部带 cost 专用路径，不与既有 e2e-block-editor / s5-* 重名）：
 * 1. v2 项目根 tests/.tmp/e2e-block-editor-cost：
 *    - home 页：空 blocks 布局（同既有夹具）；
 *    - custom 页「拍摄手记」：两块 s6-hero / s6-gallery（复制流程的源页）；
 *    - 旧形态页「旧版页面」：**无 layout 键**（v1 frontmatter + 空 modules + 正文），
 *      服务端宽容读取后 draft.layout === undefined → PageEditorPage 渲染只读摘要。
 *      （前提实测见 docs/dev/w16-s6-cost-browser-evidence.json 的 premiseCheck：
 *      若连 modules 也省略，严格 loadPageLayers/loadLayers 会整盘拒绝，连坐复制与
 *      预览构建，所以保留空 modules 以维持「无 layout 键」语义且不污染其它场景。）
 * 2. 族根 tests/.tmp/e2e-block-families-cost 下两个族：
 *    - 族 A（demo-family，approved）：s6-hero（works 输入 + size 数值参数，单变体
 *      「默认」——多变体块会被生产目录装载按 variant-ambiguous 整体拒载，见正文前提）
 *      与 s6-gallery（普通块），一条 home 配方「测试双板块」；
 *    - 族 B（cost-family-b，**保持默认 quarantined**）：一个块「隔离板块B」与一条
 *      home 配方「隔离组合B」——生产目录里有资源，但界面不得暴露（S6C-E2E-01）。
 */
import { createRequire } from 'node:module';
import { cp, mkdir, readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const requireStudio = createRequire(join(process.cwd(), 'apps/studio/package.json'));
const { createServer } = await import(pathToFileURL(requireStudio.resolve('vite')).href);

export const COST_PROJECT_ROOT = join(process.cwd(), 'tests/.tmp/e2e-block-editor-cost');
export const COST_FAMILY_ROOT = join(process.cwd(), 'tests/.tmp/e2e-block-families-cost');

/** 固定 ULID（Crockford base32，26 位；不与既有夹具任何 id 重叠）。 */
export const COST_HOME_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9D0E3H'; // 与 S5_PAGE 同一页（最小样本首页）
export const COST_CUSTOM_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9D0E5J';
export const COST_LEGACY_PAGE = '01JD8Q2W3X4Y5Z6A7B8C9D0E6K';
export const COST_INSTANCE_A = '01JD8Q2W3X4Y5Z6A7B8C9D0C01';
export const COST_INSTANCE_B = '01JD8Q2W3X4Y5Z6A7B8C9D0C02';
export const COST_COMPOSITION_A = '01JD8Q2W3X4Y5Z6A7B8C9DF002';
export const COST_COMPOSITION_B = '01JD8Q2W3X4Y5Z6A7B8C9DB001';
const B_FAMILY_ID = 'cost-family-b';

const vite = await createServer({
  configFile: false,
  logLevel: 'error',
  server: { middlewareMode: true, ws: false, hmr: false, watch: null },
  resolve: { conditions: ['@psb/source', 'node', 'import'] },
  ssr: { resolve: { conditions: ['@psb/source', 'node'] } },
});

try {
  const helpers = await vite.ssrLoadModule('/tests/unit/templates/block-helpers.ts');
  const fixtures = await vite.ssrLoadModule('/tests/support/block-build-fixture.ts');
  const projectIo = await vite.ssrLoadModule('/packages/project-io/src/index.ts');
  const coreSchema = await vite.ssrLoadModule('/packages/core-schema/src/index.ts');
  const templates = await vite.ssrLoadModule('/packages/templates/src/index.ts');

  const worksInput = [
    {
      name: 'content',
      type: 'works',
      required: true,
      role: 'content',
      localizable: false,
      expand: 'cover',
    },
  ];

  const root = await fixtures.syntheticFixture('s6-cost-source');

  // ---- 族 A：approved，hero（works + size + 两变体）与 gallery（普通块） ----
  const hero = helpers.buildBlock({ id: 's6-hero', html: fixtures.S5_HTML, css: fixtures.S5_CSS });
  hero.manifest.name = { 'zh-CN': '开场板块' };
  hero.manifest.inputs = structuredClone(worksInput);
  const sizeParams = {
    type: 'object',
    properties: { size: { type: 'integer', minimum: 1, maximum: 5, default: 2 } },
    additionalProperties: false,
  };
  hero.manifest.variants[0].paramsSchema = sizeParams;
  // 前提实测（见证据 premiseCheck）：生产目录装载走 loadBlock（无 variantId），
  // 多变体块会以 variant-ambiguous 被整体拒载、从 /api/blocks 消失——所以 approved
  // 族的 hero 保留单变体「默认」+ size 参数；双变体覆盖放在隔离族 B 的块上
  // （quarantined 族在生产目录装载入口直接跳过，不会触发该约束）。

  const gallery = helpers.buildBlock({
    id: 's6-gallery',
    html: fixtures.S5_HTML,
    css: fixtures.S5_CSS,
  });
  gallery.manifest.name = { 'zh-CN': '作品板块' };
  gallery.manifest.inputs = structuredClone(worksInput);

  const recipeA = {
    schemaVersion: 1,
    id: COST_COMPOSITION_A,
    version: '1.0.0',
    styleFamilyId: helpers.FAMILY_ID,
    name: { 'zh-CN': '测试双板块' },
    preview: '',
    pageKinds: ['home'],
    entries: ['s6-hero', 's6-gallery'].map((id, index) => ({
      key: 'entry-' + String(index),
      blockId: id,
      blockVersion: '1.0.0',
      variantId: 'default',
      params: id === 's6-hero' ? { size: 2 } : {},
      bindingSlots: { content: { type: 'works', required: true } },
    })),
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };

  const familyA = await helpers.setupFamily({
    blocks: [{ build: hero }, { build: gallery }],
    family: (manifest) => {
      manifest.provenance.status = 'approved';
      recipeA.styleFamilyId = manifest.id;
      manifest.compositions.push({
        id: recipeA.id,
        version: recipeA.version,
        digest: templates.computeManifestDigest(recipeA),
      });
    },
    extraFiles: {
      ['compositions/' + recipeA.id + '.json']: JSON.stringify(recipeA),
    },
  });

  // ---- 族 B：保持默认 quarantined，一个块与一条配方（生产目录有资源、界面不暴露）----
  const bHero = helpers.buildBlock({
    id: 'cost-b-hero',
    html: fixtures.S5_HTML,
    css: fixtures.S5_CSS,
  });
  bHero.manifest.name = { 'zh-CN': '隔离板块B' };
  bHero.manifest.inputs = structuredClone(worksInput);
  bHero.manifest.styleFamilyId = B_FAMILY_ID;
  // 双变体（共享同一份声明文件是显式允许的——见 block-manifest.ts 的 case-collision 注）。
  bHero.manifest.variants.push({
    ...structuredClone(JSON.parse(JSON.stringify(bHero.manifest.variants[0]))),
    id: 'tall',
    name: { 'zh-CN': '高挑', 'en-US': 'Tall' },
  });

  const recipeB = {
    schemaVersion: 1,
    id: COST_COMPOSITION_B,
    version: '1.0.0',
    styleFamilyId: B_FAMILY_ID,
    name: { 'zh-CN': '隔离组合B' },
    preview: '',
    pageKinds: ['home'],
    entries: [
      {
        key: 'entry-0',
        blockId: 'cost-b-hero',
        blockVersion: '1.0.0',
        variantId: 'default',
        params: {},
        bindingSlots: { content: { type: 'works', required: true } },
      },
    ],
    chrome: { navigation: 'neutral', footer: 'neutral' },
  };

  const familyB = await helpers.setupFamily({
    blocks: [{ build: bHero }],
    family: (manifest) => {
      manifest.id = B_FAMILY_ID;
      manifest.name = { 'zh-CN': '隔离风格族B' };
      // provenance 不动：block-helpers 默认即 quarantined。
      manifest.compositions.push({
        id: recipeB.id,
        version: recipeB.version,
        digest: templates.computeManifestDigest(recipeB),
      });
    },
    extraFiles: {
      ['compositions/' + recipeB.id + '.json']: JSON.stringify(recipeB),
    },
  });

  try {
    // ---- 项目根：绑定族 A，并补三页 ----
    const project = coreSchema.ProjectV2Schema.parse(
      JSON.parse(await readFile(join(root, 'project.json'), 'utf8')),
    );
    project.site.styleFamily = {
      id: familyA.family.id,
      version: familyA.family.version,
      digest: familyA.family.digest,
    };
    await projectIo.writeProjectV2(root, project);

    // home 页：空 blocks 布局（同既有夹具的 S6 页写法）。
    const home = (await projectIo.readPageDocuments(root)).find(
      (entry) => entry.value.id === COST_HOME_PAGE,
    );
    if (home?.kind !== 'v2') throw new Error('cost fixture: home page missing');
    await projectIo.writeTextAtomic(
      join(root, 'content/pages', COST_HOME_PAGE + '.md'),
      projectIo.writeFrontMatter(
        {
          ...home.value,
          layout: {
            mode: 'blocks',
            blocks: [],
            chrome: { navigation: 'neutral', footer: 'neutral' },
          },
        },
        '',
      ),
    );

    // custom 页：两块（复制流程源页），固定 instanceId 便于比对副本重映射。
    await projectIo.writeTextAtomic(
      join(root, 'content/pages', COST_CUSTOM_PAGE + '.md'),
      projectIo.writeFrontMatter(
        {
          id: COST_CUSTOM_PAGE,
          kind: 'custom',
          parentId: null,
          title: '拍摄手记',
          intro: { 'zh-CN': '复制流程用的自定义页面。' },
          inNavigation: false,
          order: 1,
          withdrawn: false,
          layout: {
            mode: 'blocks',
            blocks: [
              {
                source: 'design',
                instanceId: COST_INSTANCE_A,
                blockId: 's6-hero',
                blockVersion: '1.0.0',
                variantId: 'default',
                params: { size: 2 },
                bindings: { content: { type: 'works', workIds: [fixtures.S5_WORK] } },
              },
              {
                source: 'design',
                instanceId: COST_INSTANCE_B,
                blockId: 's6-gallery',
                blockVersion: '1.0.0',
                variantId: 'default',
                params: {},
                bindings: { content: { type: 'works', workIds: [fixtures.S5_WORK] } },
              },
            ],
            chrome: { navigation: 'neutral', footer: 'neutral' },
          },
        },
        '',
      ),
    );

    // 旧形态页：无 layout 键（v1 frontmatter + 空 modules + 正文）。
    await projectIo.writeTextAtomic(
      join(root, 'content/pages', COST_LEGACY_PAGE + '.md'),
      projectIo.writeFrontMatter(
        {
          id: COST_LEGACY_PAGE,
          kind: 'custom',
          parentId: null,
          title: '旧版页面',
          intro: { 'zh-CN': '没有 layout 键的旧形态页面。' },
          inNavigation: false,
          order: 2,
          withdrawn: false,
          modules: [],
        },
        '旧版正文。',
      ),
    );

    // ---- 落到 cost 专用目录 ----
    await rm(COST_PROJECT_ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
    await rm(COST_FAMILY_ROOT, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
    await mkdir(COST_FAMILY_ROOT, { recursive: true });
    await cp(root, COST_PROJECT_ROOT, { recursive: true });
    await cp(familyA.root, join(COST_FAMILY_ROOT, familyA.family.id), { recursive: true });
    await cp(familyB.root, join(COST_FAMILY_ROOT, familyB.family.id), { recursive: true });
    await writeFileIgnore(COST_PROJECT_ROOT);
  } finally {
    await familyA.cleanup();
    await familyB.cleanup();
  }
} finally {
  await vite.close();
}

/** 与既有 e2e-block-editor 夹具同一份忽略清单。 */
async function writeFileIgnore(projectRoot) {
  const { writeFile } = await import('node:fs/promises');
  await writeFile(join(projectRoot, '.gitignore'), '.studio/\n.lock\n.preview/\nchecks/\n');
}
