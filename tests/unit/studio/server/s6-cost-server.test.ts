/**
 * S6 性价比批（W16）A 域：服务 / API / CLI 缺口场景的批量单测。
 *
 * 场景编号 S6C-SRV-01～07 与 `docs/dev/w16-s6-cost-server-evidence.json` 一一对应。
 * 全部断言先读实现再落笔（catalog / compositions / migration / page-draft / block-load /
 * resolve-blocks），其中 S6C-SRV-02 经核对 `ProvenanceSchema` 只有 approved / quarantined
 * 两个准入状态（family.ts §z.enum），不存在第三态，本文件不造假值（记 evidence）。
 */
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import type { PageComposition } from '../../../../packages/core-schema/src/index.js';
import { writeFrontMatter, writeProjectV2 } from '../../../../packages/project-io/src/index.js';
import { main } from '../../../../packages/skill-cli/src/main.js';
import { computeManifestDigest } from '../../../../packages/templates/src/index.js';
import { makeDeps } from '../../skill-cli/helpers.js';
import { FAMILY_ID, buildBlock, setupFamily } from '../../templates/block-helpers.js';
import { TYPICAL_FIXTURE, api, freshDir, startServerOnTypical, stopServer } from './helpers.js';

const PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DV301';
const INSTANCE = '01JD8Q2W3X4Y5Z6A7B8C9DV302';
const USER_RECIPE_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const QUARANTINE_RECIPE_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAW';

const EMPTY_LAYOUT = {
  mode: 'blocks' as const,
  blocks: [],
  chrome: { navigation: 'neutral' as const, footer: 'neutral' as const },
};

/** 一个 design 来源的板块实例（与 block-save.test 的夹具同形状）。 */
function designInstance(changes: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    source: 'design',
    instanceId: INSTANCE,
    blockId: 'fixture-block-1',
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings: {},
    ...changes,
  };
}

/** 清空 v1 页面目录后写一个 v2 项目与一个 v2 页面（后续保存 / 校验都要求全 v2）。 */
async function writeV2ProjectAndPage(
  root: string,
  styleFamily: { id: string; version: string; digest: string },
  layout: Record<string, unknown>,
): Promise<string> {
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name: 's6-cost',
      author: 'test',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN'],
      styleFamily,
      favicon: null,
      footer: { 'zh-CN': '' },
      basePath: '',
    },
    navigation: [],
    settings: { params: { enabled: true } },
    addresses: { 'zh-CN': { [PAGE_ID]: 'index' } },
  });
  const directory = join(root, 'content/pages');
  await rm(directory, { recursive: true, force: true });
  await mkdir(directory, { recursive: true });
  const file = join(directory, `${PAGE_ID}.md`);
  await writeFile(
    file,
    writeFrontMatter(
      {
        id: PAGE_ID,
        kind: 'home',
        title: 'home',
        intro: { 'zh-CN': '' },
        parentId: null,
        inNavigation: false,
        withdrawn: false,
        order: 0,
        layout,
      },
      'body',
    ),
  );
  return file;
}

/** 项目 compositions 目录里的配方文件名（目录不存在按空处理）。 */
async function compositionFiles(root: string): Promise<string[]> {
  try {
    return await readdir(join(root, 'compositions'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
    throw error;
  }
}

/** 信封里的 diagnostics 数组必须包含一条与期望逐键一致的诊断（拒绝面常有并列多条）。 */
function expectDiagnostic(
  envelope: { ok: boolean; errorKind?: string; diagnostics?: readonly unknown[] },
  expected: Record<string, unknown>,
): void {
  expect(envelope).toMatchObject({ ok: false, errorKind: 'diagnostics' });
  expect(envelope.diagnostics ?? []).toEqual(
    expect.arrayContaining([expect.objectContaining(expected)]),
  );
}

describe('多生产族根隔离（S6C-SRV-01）', () => {
  it('S6C-SRV-01 两个族根同时注入时，目录只含 approved 族，quarantined 族的块与组合完全缺席', async () => {
    // approved 根：一个正常准入的族，登记一个块、无组合。
    const approved = await setupFamily({
      blocks: [{ build: buildBlock() }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    // quarantined 根：夹具本身是自洽的（族清单登记了块与组合、组合文件在盘上），
    // 但族准入是 quarantined——即使内容齐全也不得进目录。
    const quarantinedRecipe: PageComposition = {
      schemaVersion: 1,
      id: QUARANTINE_RECIPE_ID,
      version: '1.0.0',
      styleFamilyId: 'demo-quarantined',
      name: { 'zh-CN': '隔离族组合', 'en-US': 'Quarantined Composition' },
      preview: 'previews/composition.svg',
      pageKinds: ['home'],
      entries: [
        {
          key: 'hero',
          blockId: 'quarantine-block',
          blockVersion: '1.0.0',
          variantId: 'default',
          params: {},
          bindingSlots: {},
        },
      ],
      chrome: { navigation: 'neutral', footer: 'neutral' },
    };
    const quarantined = await setupFamily({
      blocks: [{ build: buildBlock({ id: 'quarantine-block' }) }],
      family: (manifest) => {
        manifest.id = 'demo-quarantined';
        manifest.compositions.push({
          id: QUARANTINE_RECIPE_ID,
          version: '1.0.0',
          digest: computeManifestDigest(quarantinedRecipe),
        });
      },
      extraFiles: {
        [`compositions/${QUARANTINE_RECIPE_ID}.json`]: JSON.stringify(quarantinedRecipe),
      },
    });
    const { server, root } = await startServerOnTypical('s6-cost-two-roots', {
      productionStyleFamilyRoots: [approved.root, quarantined.root],
    });
    try {
      const blocks = await api(server, 'GET', '/api/blocks');
      expect(blocks.status).toBe(200);
      const blocksEnvelope = blocks.json() as {
        ok: boolean;
        value: { families: readonly { id: string }[] };
      };
      expect(blocksEnvelope).toMatchObject({
        ok: true,
        value: { families: [{ id: FAMILY_ID, blocks: [{ blockId: 'fixture-block-1' }] }] },
      });
      expect(blocksEnvelope.value.families).toHaveLength(1);
      expect(blocks.text).not.toContain('demo-quarantined');
      expect(blocks.text).not.toContain('quarantine-block');

      const compositions = await api(server, 'GET', '/api/compositions');
      expect(compositions.status).toBe(200);
      const compositionsEnvelope = compositions.json() as {
        ok: boolean;
        value: { families: readonly { id: string }[] };
      };
      expect(compositionsEnvelope).toMatchObject({
        ok: true,
        value: { families: [{ id: FAMILY_ID, compositions: [] }] },
      });
      expect(compositionsEnvelope.value.families).toHaveLength(1);
      expect(compositions.text).not.toContain('demo-quarantined');
      expect(compositions.text).not.toContain(QUARANTINE_RECIPE_ID);
    } finally {
      await stopServer(server, root);
      await approved.cleanup();
      await quarantined.cleanup();
    }
  });
});

describe('严格保存反例补齐（S6C-SRV-03 / S6C-SRV-04）', () => {
  it('S6C-SRV-03 blockId 未登记与 variantId 未声明的保存都被拒且页面字节不变', async () => {
    const family = await setupFamily({
      blocks: [{ build: buildBlock() }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnTypical('s6-cost-strict-save', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const file = await writeV2ProjectAndPage(
        root,
        { id: FAMILY_ID, version: family.family.version, digest: family.family.digest },
        EMPTY_LAYOUT,
      );
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const before = await readFile(file, 'utf8');
      const save = (instance: Record<string, unknown>) =>
        api(server, 'POST', '/api/save', {
          body: {
            kind: 'page',
            id: PAGE_ID,
            patch: { layout: { ...EMPTY_LAYOUT, blocks: [instance] } },
          },
        });

      // (a) blockId 不在 approved 族的登记清单里：加载器在族登记一步短路（block-load.ts
      // 的 not-registered 分支），与后续「资源缺失」的 incompatible 并列出现。
      const ghost = await save(designInstance({ blockId: 'ghost-block' }));
      expectDiagnostic(ghost.json() as never, {
        code: 'block.invalid_manifest',
        severity: 'error',
        params: { blockId: 'ghost-block', field: 'family.blocks', reason: 'not-registered' },
        target: { kind: 'artifact', id: 'block.json' },
      });
      expect(await readFile(file, 'utf8')).toBe(before);

      // (b) variantId 未声明：单变体块的引用变体不等于唯一声明，variant-missing。
      const wrongVariant = await save(designInstance({ variantId: 'no-such-variant' }));
      expectDiagnostic(wrongVariant.json() as never, {
        code: 'block.invalid_manifest',
        severity: 'error',
        params: {
          blockId: 'fixture-block-1',
          field: 'variants',
          reason: 'variant-missing',
        },
        target: { kind: 'artifact', id: 'blocks/fixture-block-1/1.0.0/block.json' },
      });
      expect(await readFile(file, 'utf8')).toBe(before);
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });

  it('S6C-SRV-04 缺必需绑定的保存能落盘，CLI relation 级检查报 binding_missing 并退出非零', async () => {
    const declared = buildBlock();
    declared.manifest.inputs = [
      {
        name: 'content',
        type: 'works',
        required: true,
        role: 'content',
        localizable: false,
        expand: 'cover',
      },
    ];
    const family = await setupFamily({
      blocks: [{ build: declared }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnTypical('s6-cost-lenient-binding', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const file = await writeV2ProjectAndPage(
        root,
        { id: FAMILY_ID, version: family.family.version, digest: family.family.digest },
        EMPTY_LAYOUT,
      );
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });

      // 关系类问题（binding_missing 是 relation 类）不拦保存：缺必需绑定的实例照常写入。
      const saved = await api(server, 'POST', '/api/save', {
        body: {
          kind: 'page',
          id: PAGE_ID,
          patch: { layout: { ...EMPTY_LAYOUT, blocks: [designInstance()] } },
        },
      });
      expect(saved.json()).toMatchObject({ ok: true });
      expect(await readFile(file, 'utf8')).toContain(INSTANCE);

      // CLI 侧（记录现状，非认可）：`--level save` 只跑 save 一类诊断
      //（args.ts 的 --level 是可重复的分类值，不是「三级打包」），relation 类的
      // binding_missing 不在其中——退出码 0、输出里没有该 code；
      // 显式 `--level relation` 才把它算作错误并退出非零。
      const cli = makeDeps(root, { productionStyleFamilyRoots: [family.root] });
      expect(await main(['check', '--root', root, '--level', 'save'], cli.deps)).toBe(0);
      expect(cli.out.join('')).not.toContain('block.binding_missing');
      const relation = makeDeps(root, { productionStyleFamilyRoots: [family.root] });
      expect(await main(['check', '--root', root, '--level', 'relation'], relation.deps)).toBe(1);
      expect(relation.out.join('')).toContain('block.binding_missing');
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });
});

describe('组合导出前置（S6C-SRV-05）', () => {
  it('S6C-SRV-05 v1 项目与风格族不匹配的 v2 项目 POST 组合都被拒，失败不留部分写入', async () => {
    // (a) v1 项目：saveUserComposition 读项目版本即拒（invalid-state）。
    const v1 = await startServerOnTypical('s6-cost-export-v1');
    try {
      expect(
        (await api(v1.server, 'POST', '/api/open', { body: { root: v1.root } })).json(),
      ).toMatchObject({ ok: true });
      const rejected = await api(v1.server, 'POST', '/api/compositions', {
        body: { pageId: PAGE_ID, name: '我的组合', layout: EMPTY_LAYOUT },
      });
      expect(rejected.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      expect(await compositionFiles(v1.root)).toEqual([]);
    } finally {
      await stopServer(v1.server, v1.root);
    }

    // (b) v2 项目但 site.styleFamily 的 digest 与任何生产族对不上：
    // 页面无 design 块时走 saveUserComposition 的族匹配（invalid-state）；
    // 补一个带 design 块的页面后再试，会先在 loadBlockSource 的族解析处
    // 撞上 family-unavailable（diagnostics）——两条真实拒绝路径都记下来。
    const family = await setupFamily({
      blocks: [{ build: buildBlock() }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    const v2 = await startServerOnTypical('s6-cost-export-family', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      const file = await writeV2ProjectAndPage(
        v2.root,
        { id: FAMILY_ID, version: family.family.version, digest: 'f'.repeat(64) },
        EMPTY_LAYOUT,
      );
      expect(
        (await api(v2.server, 'POST', '/api/open', { body: { root: v2.root } })).json(),
      ).toMatchObject({ ok: true });
      const noBlocks = await api(v2.server, 'POST', '/api/compositions', {
        body: { pageId: PAGE_ID, name: '我的组合', layout: EMPTY_LAYOUT },
      });
      expect(noBlocks.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      expect(await compositionFiles(v2.root)).toEqual([]);

      // 页面出现 design 块之后：族解析先失败（family-unavailable），同样不留盘。
      await rm(file, { force: true });
      await writeFile(
        file,
        writeFrontMatter(
          {
            id: PAGE_ID,
            kind: 'home',
            title: 'home',
            intro: { 'zh-CN': '' },
            parentId: null,
            inNavigation: false,
            withdrawn: false,
            order: 0,
            layout: { ...EMPTY_LAYOUT, blocks: [designInstance()] },
          },
          'body',
        ),
      );
      const withBlocks = await api(v2.server, 'POST', '/api/compositions', {
        body: {
          pageId: PAGE_ID,
          name: '我的组合',
          layout: { ...EMPTY_LAYOUT, blocks: [designInstance()] },
        },
      });
      expectDiagnostic(withBlocks.json() as never, {
        code: 'block.incompatible',
        params: { blockId: FAMILY_ID, reason: 'family-unavailable' },
      });
      expect(await compositionFiles(v2.root)).toEqual([]);
    } finally {
      await stopServer(v2.server, v2.root);
      await family.cleanup();
    }
  });
});

describe('失效用户配方（S6C-SRV-06）', () => {
  it('S6C-SRV-06 引用不存在 blockId 的用户配方让整个 GET /api/compositions 按 precondition 失败', async () => {
    // 记录现状，非认可：withUserCompositions 对「配方引用了已不存在的块」不剔除单条，
    // 而是让整份组合清单按 invalid-state 失败（compositions.ts 的 valid 分支）。
    const family = await setupFamily({
      blocks: [{ build: buildBlock() }],
      family: (manifest) => {
        manifest.provenance.status = 'approved';
      },
    });
    const { server, root } = await startServerOnTypical('s6-cost-stale-recipe', {
      productionStyleFamilyRoots: [family.root],
    });
    try {
      expect((await api(server, 'POST', '/api/open', { body: { root } })).json()).toMatchObject({
        ok: true,
      });
      const stale: PageComposition = {
        schemaVersion: 1,
        id: USER_RECIPE_ID,
        version: '1.0.0',
        styleFamilyId: FAMILY_ID,
        name: { 'zh-CN': '失效配方', 'en-US': 'Stale Recipe' },
        preview: 'previews/composition.svg',
        pageKinds: ['home'],
        entries: [
          {
            key: 'hero',
            blockId: 'missing-block',
            blockVersion: '1.0.0',
            variantId: 'default',
            params: {},
            bindingSlots: {},
          },
        ],
        chrome: { navigation: 'neutral', footer: 'neutral' },
      };
      await mkdir(join(root, 'compositions'), { recursive: true });
      await writeFile(join(root, 'compositions', `${USER_RECIPE_ID}.json`), JSON.stringify(stale));
      const response = await api(server, 'GET', '/api/compositions');
      expect(response.json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state', path: `compositions/${USER_RECIPE_ID}.json` },
      });
    } finally {
      await stopServer(server, root);
      await family.cleanup();
    }
  });
});

describe('迁移待定态绑定（S6C-SRV-07）', () => {
  it('S6C-SRV-07 重复 plan 替换待定态、旧 planId 被拒、换项目后旧 plan 也不能应用', async () => {
    const { server, root: rootA } = await startServerOnTypical('s6-cost-migration-a');
    const rootB = await freshDir('s6-cost-migration-b');
    try {
      for (const entry of await readdir(TYPICAL_FIXTURE)) {
        await cp(join(TYPICAL_FIXTURE, entry), join(rootB, entry), { recursive: true });
      }
      const apply = (planId: string) =>
        api(server, 'POST', '/api/migration/apply', {
          body: { planId, confirm: true, allowLegacyStyleFamily: true },
        });

      // 同一个项目连排两次计划：migrationId 每次重新生成，旧计划被新计划顶掉。
      expect(
        (await api(server, 'POST', '/api/open', { body: { root: rootA } })).json(),
      ).toMatchObject({
        ok: true,
      });
      const first = (await api(server, 'POST', '/api/migration/plan', { body: {} })).json() as {
        value: { planId: string };
      };
      const second = (await api(server, 'POST', '/api/migration/plan', { body: {} })).json() as {
        value: { planId: string };
      };
      expect(first.value.planId).not.toBe(second.value.planId);
      expect((await apply(first.value.planId)).json()).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      expect((await apply(second.value.planId)).json()).toMatchObject({
        ok: true,
        value: { status: 'applied' },
      });

      // 打开第二个项目会清掉待定态：旧项目的计划再也不能应用。
      expect(
        (await api(server, 'POST', '/api/open', { body: { root: rootB } })).json(),
      ).toMatchObject({
        ok: true,
      });
      expect((await apply(second.value.planId)).json()).toMatchObject({
        ok: false,
        precondition: { reason: 'invalid-state' },
      });

      // 待定态绑定当前项目根：在 B 上排的新计划只对 B 可应用，旧 planId 依旧被拒。
      const planned = (await api(server, 'POST', '/api/migration/plan', { body: {} })).json() as {
        value: { planId: string };
      };
      expect((await apply(second.value.planId)).json()).toMatchObject({
        ok: false,
        precondition: { reason: 'invalid-state' },
      });
      expect((await apply(planned.value.planId)).json()).toMatchObject({
        ok: true,
        value: { status: 'applied' },
      });
    } finally {
      await stopServer(server, rootA);
      await rm(rootB, { recursive: true, force: true });
    }
  });
});
