/**
 * 设为首页（`POST /api/content/page/:id/set-home`，ADR-0086 / D-242）的服务端
 * 全守卫与补偿测试（PLAN §5.1 T7–T16）。
 *
 * 两层：
 * - **算法层**（直调 `setHomePage`，真实锁 + 真实原子写 + 注入 `onFilesWritten`
 *   收集器）：T7–T15 的候选守卫、地址换绑与失败补偿断言都在这一层——「恰三文件」
 *   与补偿的原字节恢复需要注入依赖才能观测（import-algorithm.test.ts /
 *   import-v2-apply.test.ts 的「真实锁直调」先例）。
 * - **路由层**（真实 HTTP）：T16 的 confirm 门、id 形状校验与路由接线。
 *
 * 四条补充锚（验收清单的覆盖缺口，2026-11-22 测试执笔批）：合集/单图作品不是页面
 * 实体 → not-found（T9 补）；他人持锁 → locked 且零写入（T14 补）；接任后删除保护
 * 随 kind 移动（T7 补）；中途失败后真实 Git 仓库工作区干净、无新提交（T15 补，
 * testing.md §7.3 F-GIT-03 口径）。
 *
 * T15 的注入通道：`vi.mock` 对 `packages/project-io/src/index.js` 做包装式替身
 * （template-write-algorithm.test.ts 的 project-io 替身先例；armed 默认关、全
 * 透传），armed 时让第 N 次 `content/pages/*.md` 的 `writeTextAtomic` 抛错、其余
 * 调用透传真实实现。抛一次即自动解除武装——补偿步骤的恢复写照常透传。T7–T14、
 * T16 全程零替身生效（armed 为 null 时逐调用透传，零行为差异）。
 */

import { execFileSync } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  deletePage,
  setHomePage,
  updatePageAddress,
} from '../../../../apps/studio/src/server/content.js';
import { readProductionCatalog } from '../../../../apps/studio/src/server/catalog.js';
import type { ImportDeps } from '../../../../apps/studio/src/server/import.js';
import {
  readFrontMatter,
  readFrontMatterBody,
  writeFrontMatter,
  writeProjectV2,
} from '../../../../packages/project-io/src/index.js';
import {
  api,
  freshDir,
  FIXED_NOW,
  readBytes,
  startServerOnTypical,
  stopServer,
  TYPICAL_FIXTURE,
  type StudioServer,
} from './helpers.js';
import { buildBlock, setupFamily } from '../../templates/block-helpers.js';

// —— 返修判据来源（ADR-0087 / D-243）：测试家族注入 ——
// 接任预校验按站点样式族 block manifest 的 pageKinds 判据执行（与构建链同一份
// 声明）。测试根的 site.styleFamily 与依赖注入的 productionStyleFamilyRoots 都
// 指向这个家族（setupFamily 按 manifest 内容重算 digest，id/version/digest 都是
// 可核对的真值）。三档板块覆盖兼容与两类不兼容组合：
// - rework-multi-note：home/about/custom 三类型通吃（兼容双页用）；
// - rework-about-only：仅 about（挂目标页 → 变 home 后必不兼容）；
// - rework-home-only：仅 home（挂原首页 → 变 custom 后必不兼容）。
const BLOCK_MULTI = 'rework-multi-note';
const BLOCK_ABOUT_ONLY = 'rework-about-only';
const BLOCK_HOME_ONLY = 'rework-home-only';
const BLOCK_INST_A = '01JD8Q2W3X4Y5Z6A7B8C9DH010';
const BLOCK_INST_B = '01JD8Q2W3X4Y5Z6A7B8C9DH011';

let familySetup: Awaited<ReturnType<typeof setupFamily>> | null = null;

function testFamily(): NonNullable<typeof familySetup> {
  if (familySetup === null) {
    throw new Error('测试家族未就绪（beforeAll 顺序错误）');
  }
  return familySetup;
}

/** 设计板块实例（BlockInstance 的 design 形，schemas 字段全给齐）。 */
function designBlock(
  blockId: string,
  instanceId: string,
): {
  readonly source: 'design';
  readonly instanceId: string;
  readonly blockId: string;
  readonly blockVersion: string;
  readonly variantId: string;
  readonly params: Record<string, never>;
  readonly bindings: Record<string, never>;
} {
  return {
    source: 'design',
    instanceId,
    blockId,
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings: {},
  };
}

// —— T15 注入开关（文件级替身的武装状态；默认 null = 全透传） ——

const homeSetWrite = vi.hoisted(() => ({
  armed: null as null | { readonly throwOnNth: number; seen: number },
}));

/** project-io 替身用到的真实导出最小类型面（先例同款）。 */
interface ProjectIoActual {
  readonly writeTextAtomic: (target: string, content: string) => Promise<void>;
}

vi.mock('../../../../packages/project-io/src/index.js', async (importOriginal) => {
  const original = await importOriginal<ProjectIoActual>();
  const isPagesFile = (target: string): boolean => {
    const normalized = target.replaceAll('\\', '/');
    return normalized.includes('/content/pages/') && normalized.endsWith('.md');
  };
  return {
    ...(original as unknown as Record<string, unknown>),
    writeTextAtomic: async (target: string, content: string): Promise<void> => {
      const armed = homeSetWrite.armed;
      if (armed === null || !isPagesFile(target)) {
        return original.writeTextAtomic(target, content);
      }
      armed.seen += 1;
      if (armed.seen === armed.throwOnNth) {
        // 抛一次即解除武装：补偿步骤的恢复写照常透传。
        homeSetWrite.armed = null;
        const failure = new Error('注入：接任写盘中途失败') as NodeJS.ErrnoException;
        failure.code = 'EIO';
        throw failure;
      }
      return original.writeTextAtomic(target, content);
    },
  };
});

// —— 夹具 ——

const HOME = '01JD8Q2W3X4Y5Z6A7B8C9DH001';
const ABOUT = '01JD8Q2W3X4Y5Z6A7B8C9DH002';
const HOME2 = '01JD8Q2W3X4Y5Z6A7B8C9DH003';
const CHILD = '01JD8Q2W3X4Y5Z6A7B8C9DH004';
const OTHER = '01JD8Q2W3X4Y5Z6A7B8C9DH005';
const WORK = '01JD8Q2W3X4Y5Z6A7B8C9DH006';
const COLLECTION = '01JD8Q2W3X4Y5Z6A7B8C9DH007';

const LAYOUT = {
  mode: 'blocks' as const,
  blocks: [],
  chrome: { navigation: 'neutral' as const, footer: 'neutral' as const },
};

interface PageSpec {
  readonly id: string;
  readonly kind: 'home' | 'about' | 'gallery' | 'custom' | 'detail-preset';
  readonly title: string;
  readonly parentId?: string | null;
  readonly order: number;
  readonly inNavigation?: boolean;
  readonly withdrawn?: boolean;
  readonly intro?: Record<string, string>;
  readonly body?: string;
  /** 已挂板块（返修 D-243 用例用；缺省空板块）。 */
  readonly blocks?: readonly ReturnType<typeof designBlock>[];
}

interface NavSpec {
  readonly pageId: string;
  readonly label: Record<string, string>;
  readonly order: number;
}

interface RootSpec {
  readonly locales?: readonly string[];
  readonly sourceLocale?: string;
  readonly addresses: Record<string, Record<string, string>>;
  readonly pages: readonly PageSpec[];
  readonly navigation?: readonly NavSpec[];
}

/** 最小合法 v2 根：project.json + 手写页面文件（v2-page.test.ts 同源形状）。 */
async function makeV2Root(name: string, spec: RootSpec): Promise<string> {
  const root = await freshDir(name);
  const sourceLocale = spec.sourceLocale ?? 'zh-CN';
  const locales = spec.locales ?? ['zh-CN'];
  const family = testFamily().family;
  await writeProjectV2(root, {
    schemaVersion: 2,
    site: {
      name: '首页接任测试站',
      author: 'test',
      sourceLocale,
      locales: [...locales],
      styleFamily: { id: family.id, version: family.version, digest: family.digest },
      favicon: null,
      footer: Object.fromEntries(locales.map((locale) => [locale, ''])),
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: (spec.navigation ?? []).map((entry) => ({ ...entry, label: { ...entry.label } })),
    addresses: spec.addresses,
  });
  const pagesDir = join(root, 'content', 'pages');
  await mkdir(pagesDir, { recursive: true });
  for (const page of spec.pages) {
    await writeFile(
      join(pagesDir, `${page.id}.md`),
      writeFrontMatter(
        {
          id: page.id,
          kind: page.kind,
          parentId: page.parentId ?? null,
          title: page.title,
          intro: page.intro ?? { [sourceLocale]: '' },
          inNavigation: page.inNavigation ?? false,
          order: page.order,
          withdrawn: page.withdrawn ?? false,
          layout: { ...LAYOUT, blocks: page.blocks ?? [] },
        },
        page.body ?? '',
      ),
      'utf8',
    );
  }
  return root;
}

async function withRoot<T>(
  name: string,
  spec: RootSpec,
  run: (root: string) => Promise<T>,
): Promise<T> {
  const root = await makeV2Root(name, spec);
  try {
    return await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** 注入依赖：固定时钟 + onFilesWritten 收集器（import-algorithm.test.ts 先例）。 */
function makeDeps(): { readonly deps: ImportDeps; readonly written: string[] } {
  const written: string[] = [];
  return {
    written,
    deps: {
      appVersion: '0.0.0-test',
      now: () => FIXED_NOW,
      newId: () => HOME, // 接任不生成新 id；替位值不会被子流程消费。
      onFilesWritten: (paths) => {
        written.push(...paths);
      },
      productionStyleFamilyRoots: [testFamily().root],
    },
  };
}

async function readPageFront(root: string, id: string): Promise<Record<string, unknown>> {
  const text = await readFile(join(root, 'content', 'pages', `${id}.md`), 'utf8');
  const front = readFrontMatter(text);
  if (typeof front !== 'object' || front === null || Array.isArray(front)) {
    throw new Error(`frontmatter 不是映射：${id}`);
  }
  return front as Record<string, unknown>;
}

async function readPageBody(root: string, id: string): Promise<string> {
  const text = await readFile(join(root, 'content', 'pages', `${id}.md`), 'utf8');
  return readFrontMatterBody(text);
}

interface ProjectShape {
  readonly navigation: readonly {
    readonly pageId: string;
    readonly label: Record<string, string>;
    readonly order: number;
  }[];
  readonly addresses: Record<string, Record<string, string>>;
}

async function readProjectFile(root: string): Promise<ProjectShape> {
  return JSON.parse(await readFile(join(root, 'project.json'), 'utf8')) as ProjectShape;
}

/** 拒绝类断言共用的盘面字节快照（两页文件 + project.json）。 */
async function snapshotDisk(root: string): Promise<{
  readonly home: Buffer;
  readonly about: Buffer;
  readonly project: Buffer;
}> {
  return {
    home: await readBytes(join(root, 'content', 'pages', `${HOME}.md`)),
    about: await readBytes(join(root, 'content', 'pages', `${ABOUT}.md`)),
    project: await readBytes(join(root, 'project.json')),
  };
}

function expectSnapshotUnchanged(
  root: string,
  before: { readonly home: Buffer; readonly about: Buffer; readonly project: Buffer },
): Promise<[void, void, void]> {
  return Promise.all([
    readBytes(join(root, 'content', 'pages', `${HOME}.md`)).then((after) =>
      expect(after).toEqual(before.home),
    ),
    readBytes(join(root, 'content', 'pages', `${ABOUT}.md`)).then((after) =>
      expect(after).toEqual(before.about),
    ),
    readBytes(join(root, 'project.json')).then((after) => expect(after).toEqual(before.project)),
  ]);
}

/** 常规两页盘面：首页（index）+ 候选普通页（studio）。 */
const TWO_PAGES: RootSpec = {
  addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' } },
  pages: [
    { id: HOME, kind: 'home', title: '首页', order: 0, inNavigation: true, body: '入口正文' },
    {
      id: ABOUT,
      kind: 'about',
      title: '关于',
      order: 1,
      intro: { 'zh-CN': '关于说明' },
      body: '原正文',
    },
  ],
  navigation: [{ pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 }],
};

beforeAll(async () => {
  familySetup = await setupFamily({
    // 生产目录只装 approved 族（family 默认 quarantined 会被装载器跳过）——
    // 与 setupApprovedFamily 同一款准入状态，digest 由 setupFamily 按内容重算。
    family: (manifest) => {
      manifest.provenance.status = 'approved';
    },
    blocks: [
      {
        build: buildBlock({ id: BLOCK_MULTI }),
        mutate: (manifest) => {
          manifest.pageKinds = ['home', 'about', 'custom'];
        },
      },
      {
        build: buildBlock({ id: BLOCK_ABOUT_ONLY }),
        mutate: (manifest) => {
          manifest.pageKinds = ['about'];
        },
      },
      {
        build: buildBlock({ id: BLOCK_HOME_ONLY }),
        mutate: (manifest) => {
          manifest.pageKinds = ['home'];
        },
      },
    ],
  });
});

afterAll(async () => {
  await familySetup?.cleanup();
  familySetup = null;
});

afterEach(() => {
  // T15 的武装状态不许泄漏到其他用例。
  homeSetWrite.armed = null;
});

// ———————————————————————————— 算法层 ————————————————————————————

describe('setHomePage 算法层（真实锁 + 真实原子写，T7–T15 与补充锚）', () => {
  it('T7 接任成功（有原首页）：kind 互换、地址换绑 index/index-2、原首页内容全保留、导航不变、onFilesWritten 恰三文件', async () => {
    await withRoot('home-set-basic', TWO_PAGES, async (root) => {
      const { deps, written } = makeDeps();
      const result = await setHomePage(root, ABOUT, deps);
      expect(result).toMatchObject({
        ok: true,
        value: { id: ABOUT, previousHomeId: HOME },
      });

      // 目标页：kind → home，其余字段与正文原样。
      const aboutFront = await readPageFront(root, ABOUT);
      expect(aboutFront['kind']).toBe('home');
      expect(aboutFront['title']).toBe('关于');
      expect(aboutFront['intro']).toEqual({ 'zh-CN': '关于说明' });
      expect(aboutFront['inNavigation']).toBe(false);
      expect(aboutFront['order']).toBe(1);
      expect(aboutFront['parentId']).toBeNull();
      expect(await readPageBody(root, ABOUT)).toBe('原正文');
      // 原首页：kind → custom，标题 / 简介 / 顺序 / 导航镜像 / 正文全保留。
      const homeFront = await readPageFront(root, HOME);
      expect(homeFront['kind']).toBe('custom');
      expect(homeFront['title']).toBe('首页');
      expect(homeFront['inNavigation']).toBe(true);
      expect(homeFront['order']).toBe(0);
      expect(await readPageBody(root, HOME)).toBe('入口正文');

      // 地址换绑：新首页持 index，原首页让位 index-2。
      const project = await readProjectFile(root);
      expect(project.addresses['zh-CN']).toEqual({ [ABOUT]: 'index', [HOME]: 'index-2' });
      // 导航不变（指向原首页的条目原样保留，标签仍由用户管理）。
      expect(project.navigation).toEqual([{ pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 }]);

      // onFilesWritten 恰三文件：目标页、原首页、project.json。
      expect(written).toEqual([
        `content/pages/${ABOUT}.md`,
        `content/pages/${HOME}.md`,
        'project.json',
      ]);
    });
  });

  it('T7 双语言变体：目标页仅源语言有地址，接任后两语言均持 index（en 新增地址＝在该语言发布），原首页两语言让位 index-2', async () => {
    await withRoot(
      'home-set-bilingual',
      {
        locales: ['zh-CN', 'en'],
        addresses: {
          'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' },
          en: { [HOME]: 'index' },
        },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
        ],
      },
      async (root) => {
        const { deps, written } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({ ok: true, value: { previousHomeId: HOME } });
        const project = await readProjectFile(root);
        // en 原本没有该页地址：接任补 index（否则原本 200 的 en 语言根退回 404）。
        expect(project.addresses['zh-CN']).toEqual({ [ABOUT]: 'index', [HOME]: 'index-2' });
        expect(project.addresses.en).toEqual({ [ABOUT]: 'index', [HOME]: 'index-2' });
        expect(written).toHaveLength(3);
      },
    );
  });

  it('T7 脏盘面变体：首页地址被改走（index→foo）时接任即修复——新首页持 index、原首页 kind=custom 地址 foo 原样不动', async () => {
    await withRoot(
      'home-set-dirty-address',
      {
        addresses: { 'zh-CN': { [HOME]: 'foo', [ABOUT]: 'studio' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
        ],
      },
      async (root) => {
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({ ok: true, value: { previousHomeId: HOME } });
        const project = await readProjectFile(root);
        // 入口语言集合 = 目标页已持有地址的语言（zh-CN）：目标页换 index；
        // 原首页未持 index 的语言不让位，foo 原样保留。
        expect(project.addresses['zh-CN']).toEqual({ [ABOUT]: 'index', [HOME]: 'foo' });
        expect((await readPageFront(root, HOME))['kind']).toBe('custom');
        expect((await readPageFront(root, ABOUT))['kind']).toBe('home');
      },
    );
  });

  it('T8 接任成功（无原首页的老候选站）：仅升格为目标 kind→home、其已有地址语言全部改 index，previousHomeId 为 null', async () => {
    await withRoot(
      'home-set-no-home',
      {
        addresses: { 'zh-CN': { [ABOUT]: 'studio' } },
        pages: [{ id: ABOUT, kind: 'about', title: '关于', order: 0 }],
      },
      async (root) => {
        const { deps, written } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({ ok: true, value: { id: ABOUT, previousHomeId: null } });
        expect((await readPageFront(root, ABOUT))['kind']).toBe('home');
        expect((await readProjectFile(root)).addresses['zh-CN']).toEqual({ [ABOUT]: 'index' });
        // 无原首页：只有目标页 + project.json 两笔。
        expect(written).toEqual([`content/pages/${ABOUT}.md`, 'project.json']);
      },
    );
  });

  it('T7 补：接任后删除保护随 kind 移动——新首页删除被拒（home-protected、零写入），原首页降级 custom 后按普通页规则可删', async () => {
    await withRoot('home-set-delete-after-set', TWO_PAGES, async (root) => {
      const { deps } = makeDeps();
      const setup = await setHomePage(root, ABOUT, deps);
      expect(setup).toMatchObject({ ok: true, value: { previousHomeId: HOME } });

      // 新首页（原 about）删除被拒：保护判定直接读 frontmatter 的 kind，
      // 随接任移动到新首页——「当前首页不可误删」在接任后的盘面上同样成立。
      const newHomeBytes = await readBytes(join(root, 'content', 'pages', `${ABOUT}.md`));
      const blocked = await deletePage(root, ABOUT, deps);
      expect(blocked).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'home-protected', path: `content/pages/${ABOUT}.md` },
      });
      expect(await readBytes(join(root, 'content', 'pages', `${ABOUT}.md`))).toEqual(newHomeBytes);
      expect(existsSync(join(root, '.trash'))).toBe(false);

      // 原首页（现 custom、无子页）按普通页规则删除：成功，导航条目同步移除（I-10）、
      // 文件进回收区、地址条目保留（ADR-0038 §2.4）——删除禁令跟着 kind 走，语义自洽。
      const removed = await deletePage(root, HOME, deps);
      expect(removed).toMatchObject({ ok: true, value: { id: HOME, detached: [0] } });
      expect(existsSync(join(root, 'content', 'pages', `${HOME}.md`))).toBe(false);
      expect(existsSync(join(root, '.trash', 'content', 'pages', `${HOME}.md`))).toBe(true);
      expect((await readProjectFile(root)).navigation).toEqual([]);
      expect((await readProjectFile(root)).addresses['zh-CN']?.[HOME]).toBe('index-2');
    });
  });

  it('T9 详情预设拒绝：precondition / invalid-state，盘面逐字节原样', async () => {
    await withRoot(
      'home-set-preset',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio', [OTHER]: 'preset' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
          { id: OTHER, kind: 'detail-preset', title: '详情预设', order: 2 },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const { deps } = makeDeps();
        const result = await setHomePage(root, OTHER, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state', path: `content/pages/${OTHER}.md` },
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
  });

  it('T9 补：合集与单图作品不是页面实体——传其 id 拒绝 not-found，盘面逐字节原样（规则 3 的服务端兜底）', async () => {
    await withRoot('home-set-non-page-entity', TWO_PAGES, async (root) => {
      // 盘面上摆一个真实的单图作品与一个真实的合集（各自的真实落位：
      // 作品文件 `content/works/<id>.md`、合集条目 `content/collections.json`——
      // data-model.md §5 / §6.1：作品详情不是 Page 实体、合集无 path/slug 字段）。
      const worksDir = join(root, 'content', 'works');
      await mkdir(worksDir, { recursive: true });
      await writeFile(
        join(worksDir, `${WORK}.md`),
        [
          '---',
          `id: ${WORK}`,
          'kind: single',
          'title: 单图作品',
          'text:',
          '  zh-CN: ""',
          'assetId: 01JD8Q2W3X4Y5Z6A7B8C9DH999',
          'customFields: []',
          'createdAt: "2026-10-18T00:00:00.000Z"',
          'withdrawn: false',
          '---',
          '',
        ].join('\n'),
        'utf8',
      );
      await writeFile(
        join(root, 'content', 'collections.json'),
        `${JSON.stringify([
          {
            id: COLLECTION,
            parentId: null,
            name: '精选合集',
            order: 0,
            workIds: [WORK],
            withdrawn: false,
          },
        ])}\n`,
        'utf8',
      );
      const before = await snapshotDisk(root);
      const { deps } = makeDeps();
      // 合集 id：候选资格白名单只对「存在的页面」说话；非页面实体在 pages 层找不到 → not-found。
      const collection = await setHomePage(root, COLLECTION, deps);
      expect(collection).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-found', path: `content/pages/${COLLECTION}.md` },
      });
      // 单图作品 id：详情版式由 detail-preset 借出（审查 02 §1.2），作品本身同样不是页面实体。
      const work = await setHomePage(root, WORK, deps);
      expect(work).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-found', path: `content/pages/${WORK}.md` },
      });
      await expectSnapshotUnchanged(root, before);
    });
  });

  it('T10 已是首页 / 撤下页 / 带父页拒绝：invalid-state 且盘面逐字节原样', async () => {
    // 已是首页。
    await withRoot('home-set-already-home', TWO_PAGES, async (root) => {
      const before = await snapshotDisk(root);
      const { deps } = makeDeps();
      const result = await setHomePage(root, HOME, deps);
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      await expectSnapshotUnchanged(root, before);
    });
    // 撤下页。
    await withRoot(
      'home-set-withdrawn',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1, withdrawn: true },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state' },
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
    // 带父页（I-07 向上：新地址 index 不以父页地址开头）。
    await withRoot(
      'home-set-with-parent',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'index/branch' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '子页', order: 1, parentId: HOME },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state' },
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
  });

  it('T10+T11 带子页的候选拒绝（I-07 向下）与原首页带子页拒绝：invalid-state + 顶层 children（子页 id），三文件零变化', async () => {
    // 候选带子页：换址后子页地址前缀破缺（I-07 向下）。
    await withRoot(
      'home-set-target-children',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio', [CHILD]: 'studio/leaf' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '父页', order: 1 },
          { id: CHILD, kind: 'custom', title: '子页', order: 0, parentId: ABOUT },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state', path: `content/pages/${ABOUT}.md` },
          children: [CHILD],
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
    // 原首页带子页（子页地址 index/…，向导可造的合法盘面）：换址会让子页前缀
    // 破缺且无修复机制——拒绝并回原首页子页 id。
    await withRoot(
      'home-set-home-children',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio', [CHILD]: 'index/leaf' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
          { id: CHILD, kind: 'custom', title: '子页', order: 0, parentId: HOME },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state', path: `content/pages/${ABOUT}.md` },
          children: [CHILD],
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
  });

  it('T10 站点入口语言集合为空（首页地址被改走且目标页无任何地址）：invalid-state 且盘面逐字节原样', async () => {
    await withRoot(
      'home-set-empty-entry-locales',
      {
        addresses: { 'zh-CN': { [HOME]: 'foo' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state' },
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
  });

  it('返修 A（D-243）：兼容双页接任成功——两页各挂三类型通用板块，kind 互换后板块与内容字节不动', async () => {
    await withRoot(
      'home-set-rework-compat',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' } },
        pages: [
          {
            id: HOME,
            kind: 'home',
            title: '首页',
            order: 0,
            blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_A)],
          },
          {
            id: ABOUT,
            kind: 'about',
            title: '关于',
            order: 1,
            blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_B)],
          },
        ],
      },
      async (root) => {
        const { deps, written } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({ ok: true, value: { id: ABOUT, previousHomeId: HOME } });
        // 两页板块原样保留（接任只换 kind，板块列表一字节不动——兼容时内容可继续使用）。
        const aboutFront = await readPageFront(root, ABOUT);
        expect(aboutFront['kind']).toBe('home');
        expect(aboutFront['layout']).toMatchObject({
          blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_B)],
        });
        const homeFront = await readPageFront(root, HOME);
        expect(homeFront['kind']).toBe('custom');
        expect(homeFront['layout']).toMatchObject({
          blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_A)],
        });
        expect(written).toEqual([
          `content/pages/${ABOUT}.md`,
          `content/pages/${HOME}.md`,
          'project.json',
        ]);
      },
    );
  });

  it('返修 B（D-243）：目标页挂 about 专属板块——写入前拒绝并逐页指名，三文件零变化', async () => {
    await withRoot(
      'home-set-rework-target-incompat',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          {
            id: ABOUT,
            kind: 'about',
            title: '关于',
            order: 1,
            blocks: [designBlock(BLOCK_ABOUT_ONLY, BLOCK_INST_B)],
          },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const result = await setHomePage(root, ABOUT, makeDeps().deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state', path: `content/pages/${ABOUT}.md` },
          incompatible: [{ pageId: ABOUT, blocks: [BLOCK_ABOUT_ONLY] }],
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
  });

  it('返修 C（D-243）：原首页挂 home 专属板块（降级 custom 后必不兼容）——写入前拒绝并指名原首页，盘面原样', async () => {
    await withRoot(
      'home-set-rework-home-incompat',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' } },
        pages: [
          {
            id: HOME,
            kind: 'home',
            title: '首页',
            order: 0,
            blocks: [designBlock(BLOCK_HOME_ONLY, BLOCK_INST_A)],
          },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const result = await setHomePage(root, ABOUT, makeDeps().deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state', path: `content/pages/${ABOUT}.md` },
          incompatible: [{ pageId: HOME, blocks: [BLOCK_HOME_ONLY] }],
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
  });

  it('返修 E（本轮）：无关坏风格包不参与接任守卫（根序无关）；本站族坏仍写入前拒绝', async () => {
    const brokenFirst = await freshDir('home-set-broken-family-first');
    const brokenLast = await freshDir('home-set-broken-family-last');
    await writeFile(join(brokenFirst, 'family.json'), '{ this is not json', 'utf8');
    await writeFile(join(brokenLast, 'family.json'), '{ this is not json', 'utf8');
    const compatible: RootSpec = {
      addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' } },
      pages: [
        {
          id: HOME,
          kind: 'home',
          title: '首页',
          order: 0,
          body: '首页正文',
          blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_A)],
        },
        {
          id: ABOUT,
          kind: 'about',
          title: '关于',
          order: 1,
          body: '关于正文',
          blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_B)],
        },
      ],
      navigation: [{ pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 }],
    };
    try {
      // 坏包在合法包前 / 后两种根顺序：都不该挡住本站实际选中的族。
      for (const [label, roots] of [
        ['broken-first', [brokenFirst, testFamily().root]],
        ['broken-last', [testFamily().root, brokenLast]],
      ] as const) {
        await withRoot(`home-set-rework-unrelated-${label}`, compatible, async (root) => {
          const written: string[] = [];
          const result = await setHomePage(root, ABOUT, {
            ...makeDeps().deps,
            productionStyleFamilyRoots: roots,
            onFilesWritten: (paths) => written.push(...paths),
          });
          expect(result).toMatchObject({ ok: true, value: { id: ABOUT, previousHomeId: HOME } });
          expect(written).toEqual([
            `content/pages/${ABOUT}.md`,
            `content/pages/${HOME}.md`,
            'project.json',
          ]);
          // 两页板块、正文与标题原样；地址换绑与导航不被自动改写。
          const aboutFront = await readPageFront(root, ABOUT);
          expect(aboutFront['kind']).toBe('home');
          expect(aboutFront['title']).toBe('关于');
          expect(aboutFront['layout']).toMatchObject({
            blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_B)],
          });
          expect(await readPageBody(root, ABOUT)).toContain('关于正文');
          const homeFront = await readPageFront(root, HOME);
          expect(homeFront['kind']).toBe('custom');
          expect(homeFront['layout']).toMatchObject({
            blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_A)],
          });
          expect(await readPageBody(root, HOME)).toContain('首页正文');
          const project = await readProjectFile(root);
          expect(project.addresses['zh-CN']).toEqual({ [HOME]: 'index-2', [ABOUT]: 'index' });
          expect(project.navigation).toEqual([
            { pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 },
          ]);
        });
      }

      // 本站实际选中的族不可用：仍写入前拒绝，盘面与 onFilesWritten 全空。
      await withRoot('home-set-rework-own-family-broken', compatible, async (root) => {
        const before = await snapshotDisk(root);
        const written: string[] = [];
        const result = await setHomePage(root, ABOUT, {
          ...makeDeps().deps,
          productionStyleFamilyRoots: [brokenFirst],
          onFilesWritten: (paths) => written.push(...paths),
        });
        expect(result).toMatchObject({ ok: false });
        expect(JSON.stringify(result)).toContain('family-json-parse');
        expect(written).toEqual([]);
        await expectSnapshotUnchanged(root, before);
      });
    } finally {
      await rm(brokenFirst, { recursive: true, force: true });
      await rm(brokenLast, { recursive: true, force: true });
    }
  });

  it('返修 F（本轮）：同族未引用坏板块不参与接任；实际使用板块坏/缺失仍写前拒绝', async () => {
    const familyRoot = testFamily().root;
    const unusedPath = join(familyRoot, 'blocks', BLOCK_HOME_ONLY, '1.0.0', 'block.json');
    const usedPath = join(familyRoot, 'blocks', BLOCK_MULTI, '1.0.0', 'block.json');
    const unusedOriginal = await readFile(unusedPath, 'utf8');
    const usedOriginal = await readFile(usedPath, 'utf8');
    const compatible: RootSpec = {
      addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' } },
      pages: [
        {
          id: HOME,
          kind: 'home',
          title: '首页',
          order: 0,
          body: '首页正文 F',
          blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_A)],
        },
        {
          id: ABOUT,
          kind: 'about',
          title: '关于',
          order: 1,
          body: '关于正文 F',
          blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_B)],
        },
      ],
      navigation: [{ pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 }],
    };
    try {
      // 同族内未被任何页面引用的板块坏掉：全局目录仍报告，但接任只加载两页引用的板块。
      await writeFile(unusedPath, '{ this block is broken', 'utf8');
      const global = await readProductionCatalog([familyRoot]);
      expect(global.ok).toBe(false);
      if (!global.ok) {
        expect(JSON.stringify(global.diagnostics)).toContain('block-json-parse');
      }

      await withRoot('home-set-rework-unused-block-broken', compatible, async (root) => {
        const written: string[] = [];
        const result = await setHomePage(root, ABOUT, {
          ...makeDeps().deps,
          productionStyleFamilyRoots: [familyRoot],
          onFilesWritten: (paths) => written.push(...paths),
        });
        expect(result).toMatchObject({ ok: true, value: { id: ABOUT, previousHomeId: HOME } });
        expect(written).toEqual([
          `content/pages/${ABOUT}.md`,
          `content/pages/${HOME}.md`,
          'project.json',
        ]);
        expect((await readPageFront(root, ABOUT))['layout']).toMatchObject({
          blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_B)],
        });
        expect(await readPageBody(root, ABOUT)).toContain('关于正文 F');
        expect((await readPageFront(root, HOME))['layout']).toMatchObject({
          blocks: [designBlock(BLOCK_MULTI, BLOCK_INST_A)],
        });
        expect(await readPageBody(root, HOME)).toContain('首页正文 F');
        const project = await readProjectFile(root);
        expect(project.addresses['zh-CN']).toEqual({ [HOME]: 'index-2', [ABOUT]: 'index' });
        expect(project.navigation).toEqual([
          { pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 },
        ]);
      });

      // 实际使用的板块坏掉：仍在写入前拒绝，零写盘。
      await writeFile(usedPath, '{ this block is broken', 'utf8');
      await withRoot('home-set-rework-used-block-broken', compatible, async (root) => {
        const before = await snapshotDisk(root);
        const written: string[] = [];
        const result = await setHomePage(root, ABOUT, {
          ...makeDeps().deps,
          productionStyleFamilyRoots: [familyRoot],
          onFilesWritten: (paths) => written.push(...paths),
        });
        expect(result).toMatchObject({ ok: false });
        expect(JSON.stringify(result)).toContain('block-json-parse');
        expect(written).toEqual([]);
        await expectSnapshotUnchanged(root, before);
      });

      // 实际使用的板块文件缺失：同样写入前拒绝。
      await rm(usedPath);
      await withRoot('home-set-rework-used-block-missing', compatible, async (root) => {
        const before = await snapshotDisk(root);
        const written: string[] = [];
        const result = await setHomePage(root, ABOUT, {
          ...makeDeps().deps,
          productionStyleFamilyRoots: [familyRoot],
          onFilesWritten: (paths) => written.push(...paths),
        });
        expect(result).toMatchObject({ ok: false });
        expect(JSON.stringify(result)).toContain('block-json-missing');
        expect(written).toEqual([]);
        await expectSnapshotUnchanged(root, before);
      });
    } finally {
      await writeFile(usedPath, usedOriginal, 'utf8');
      await writeFile(unusedPath, unusedOriginal, 'utf8');
    }
  });

  it('返修 D（D-244）：接任后改址路由改走当前首页语言根被守卫拒绝（entry-address-protected）、项目文件字节不变；已让位地址照常可改', async () => {
    await withRoot(
      'home-set-rework-address-guard',
      {
        locales: ['zh-CN', 'en'],
        addresses: {
          'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' },
          en: { [HOME]: 'index', [ABOUT]: 'studio-en' },
        },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
        ],
      },
      async (root) => {
        const takeover = await setHomePage(root, ABOUT, makeDeps().deps);
        expect(takeover).toMatchObject({ ok: true, value: { id: ABOUT, previousHomeId: HOME } });
        const projectAfterTakeover = await readBytes(join(root, 'project.json'));
        // 当前首页（ABOUT，接任后）在两个语言都持 index：改走任何语言都被守卫拒绝。
        const zhMove = await updatePageAddress(
          root,
          ABOUT,
          { locale: 'zh-CN', address: 'home-zh' },
          makeDeps().deps,
        );
        expect(zhMove).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'entry-address-protected' },
        });
        expect(await readBytes(join(root, 'project.json'))).toEqual(projectAfterTakeover);
        const enMove = await updatePageAddress(
          root,
          ABOUT,
          { locale: 'en', address: 'home-en' },
          makeDeps().deps,
        );
        expect(enMove).toMatchObject({
          ok: false,
          precondition: { reason: 'entry-address-protected' },
        });
        expect(await readBytes(join(root, 'project.json'))).toEqual(projectAfterTakeover);
        // 已让位地址（原首页现在的 index-2）不属于入口地址，照常可改。
        const renameOld = await updatePageAddress(
          root,
          HOME,
          { locale: 'zh-CN', address: 'first-home' },
          makeDeps().deps,
        );
        expect(renameOld).toMatchObject({ ok: true, value: { id: HOME } });
        const project = await readProjectFile(root);
        expect(project.addresses['zh-CN']?.[HOME]).toBe('first-home');
      },
    );
  });

  it('T12 新首页候选 index 与其他实体冲突 → 拒绝（根地址不可顺延，原状态保留）', async () => {
    await withRoot(
      'home-set-root-conflict',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio', [OTHER]: 'index' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
          { id: OTHER, kind: 'custom', title: '占根页', order: 2 },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state' },
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
  });

  it('T12 原首页让位候选被占用 → 按全量地址表顺延不拒绝（index-2 被占落 index-3，taken 含同池其他实体）', async () => {
    await withRoot(
      'home-set-fallback-shift',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio', [OTHER]: 'index-2' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
          { id: OTHER, kind: 'custom', title: '占用页', order: 2 },
        ],
      },
      async (root) => {
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({ ok: true, value: { previousHomeId: HOME } });
        expect((await readProjectFile(root)).addresses['zh-CN']).toEqual({
          [ABOUT]: 'index',
          [HOME]: 'index-3',
          [OTHER]: 'index-2',
        });
      },
    );
  });

  it('T14 双 home 盘面拒绝：直接改文件造两张 kind=home → invalid-state，不猜该换谁，盘面原样', async () => {
    await withRoot(
      'home-set-double-home',
      {
        addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio', [HOME2]: 'another' } },
        pages: [
          { id: HOME, kind: 'home', title: '首页', order: 0 },
          { id: HOME2, kind: 'home', title: '第二首页', order: 3 },
          { id: ABOUT, kind: 'about', title: '关于', order: 1 },
        ],
      },
      async (root) => {
        const before = await snapshotDisk(root);
        const { deps } = makeDeps();
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'precondition',
          precondition: { reason: 'invalid-state' },
        });
        await expectSnapshotUnchanged(root, before);
      },
    );
  });

  it('T14 补：他人持锁 → locked 优先于一切业务动作，锁字节原样、三文件零写入（与既有写路同一锁口径）', async () => {
    await withRoot('home-set-foreign-lock', TWO_PAGES, async (root) => {
      const before = await snapshotDisk(root);
      const lockBytes = Buffer.from(
        JSON.stringify({
          pid: 999_999,
          host: 'OTHER-HOST',
          startedAt: '2026-10-18T00:00:00.000Z',
          appVersion: '0.0.0-other',
          mode: 'process',
        }),
        'utf8',
      );
      await writeFile(join(root, '.lock'), lockBytes);
      const { deps } = makeDeps();
      const result = await setHomePage(root, ABOUT, deps);
      // 锁冲突回显持锁者快照（page-lifecycle-write-guard.test.ts 同形），不猜测也不绕行。
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'locked',
        lock: { pid: 999_999, host: 'OTHER-HOST', mode: 'process' },
      });
      // 锁与三份项目文件一个字节都不动。
      expect(await readBytes(join(root, '.lock'))).toEqual(lockBytes);
      await expectSnapshotUnchanged(root, before);
    });
  });

  it('T15 中途失败补偿：第二笔页面写抛错 → 已写的目标页按原字节恢复，无双首页 / 无首页 / 半切换，信封 env', async () => {
    await withRoot('home-set-compensate', TWO_PAGES, async (root) => {
      const before = await snapshotDisk(root);
      const { deps } = makeDeps();
      homeSetWrite.armed = { throwOnNth: 2, seen: 0 };
      try {
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({
          ok: false,
          errorKind: 'env',
          params: { reason: 'io-error' },
        });
      } finally {
        homeSetWrite.armed = null;
      }
      // 第一笔（目标页）已写又被原字节覆盖：三文件全部回到原状。
      await expectSnapshotUnchanged(root, before);
      // 不留半切换：首页仍是唯一的 kind=home，目标页仍是 about。
      expect((await readPageFront(root, HOME))['kind']).toBe('home');
      expect((await readPageFront(root, ABOUT))['kind']).toBe('about');
      expect((await readProjectFile(root)).addresses['zh-CN']).toEqual({
        [HOME]: 'index',
        [ABOUT]: 'studio',
      });
    });
  });

  it('T15 第一笔写即失败：零文件被动过（writeTextAtomic 原子性 + 空补偿清单），信封 env', async () => {
    await withRoot('home-set-compensate-first', TWO_PAGES, async (root) => {
      const before = await snapshotDisk(root);
      const { deps } = makeDeps();
      homeSetWrite.armed = { throwOnNth: 1, seen: 0 };
      try {
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({ ok: false, errorKind: 'env' });
      } finally {
        homeSetWrite.armed = null;
      }
      await expectSnapshotUnchanged(root, before);
    });
  });

  it('T15 补：中途失败后 Git 状态按契约保持——工作区回到原状、无新提交、无暂存（F-GIT-03 口径），首页仍唯一', async () => {
    await withRoot('home-set-compensate-git', TWO_PAGES, async (root) => {
      // 真实临时仓库（testing.md §7.3：只对本地 git init 操作、不依赖全局身份）。
      const run = (args: readonly string[]): void => {
        execFileSync('git', ['-C', root, ...args], { stdio: 'pipe' });
      };
      run(['init', '-q']);
      run(['config', 'user.name', 'psb-test']);
      run(['config', 'user.email', 'psb-test@example.invalid']);
      run(['add', '-A']);
      run(['commit', '-q', '-m', '接任前原状']);
      const before = await snapshotDisk(root);

      const { deps, written } = makeDeps();
      homeSetWrite.armed = { throwOnNth: 2, seen: 0 };
      try {
        const result = await setHomePage(root, ABOUT, deps);
        expect(result).toMatchObject({ ok: false, errorKind: 'env' });
      } finally {
        homeSetWrite.armed = null;
      }
      // 文件按原字节恢复 + onFilesWritten 空转：不给下游（监视抑制 / 提交链）任何触发。
      await expectSnapshotUnchanged(root, before);
      expect(written).toEqual([]);
      // Git 状态按契约保持：工作区干净（无改动、无暂存）、提交数不变——回滚先于任何 Git 动作。
      const status = execFileSync('git', ['-C', root, 'status', '--porcelain'], {
        encoding: 'utf8',
      });
      expect(status.trim()).toBe('');
      const commitCount = Number(
        execFileSync('git', ['-C', root, 'rev-list', '--count', 'HEAD'], {
          encoding: 'utf8',
        }).trim(),
      );
      expect(commitCount).toBe(1);
      // 契约三态都不发生：无半切换（首页仍是唯一 home、目标页仍是 about）、无双首页、无无首页。
      expect((await readPageFront(root, HOME))['kind']).toBe('home');
      expect((await readPageFront(root, ABOUT))['kind']).toBe('about');
    });
  });

  it('T13 v1 项目拒写：版本门先于一切，precondition / invalid-state，零副作用（.trash / .txn 不创建）', async () => {
    const root = await freshDir('home-set-v1-gate');
    try {
      // typical 是完整 v1 夹具：版本门在读盘之前拒绝，盘面不应有任何写痕迹。
      for (const entry of await readdir(TYPICAL_FIXTURE)) {
        await cp(join(TYPICAL_FIXTURE, entry), join(root, entry), { recursive: true });
      }
      const pagesDir = join(root, 'content', 'pages');
      expect(existsSync(pagesDir)).toBe(true);
      const firstPage = (await readdir(pagesDir)).find((name) => name.endsWith('.md'));
      expect(firstPage).toBeDefined();
      const pageId = (firstPage ?? '.md').replace(/\.md$/u, '');
      const beforePage = await readBytes(join(pagesDir, firstPage ?? ''));
      const beforeProject = await readBytes(join(root, 'project.json'));
      const { deps } = makeDeps();
      const result = await setHomePage(root, pageId, deps);
      expect(result).toMatchObject({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'invalid-state' },
      });
      expect(existsSync(join(root, '.trash'))).toBe(false);
      expect(existsSync(join(root, '.txn'))).toBe(false);
      expect(await readBytes(join(pagesDir, firstPage ?? ''))).toEqual(beforePage);
      expect(await readBytes(join(root, 'project.json'))).toEqual(beforeProject);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

// ———————————————————————————— 路由层 ————————————————————————————

describe('POST /api/content/page/:id/set-home（路由层，T16 + 接线）', () => {
  let server: StudioServer;
  let root: string;

  /** 在 startServerOnTypical 的 v1 夹具根上覆盖成 T7 同款 v2 盘面。 */
  async function overwriteAsV2(scopeRoot: string): Promise<void> {
    const family = testFamily().family;
    await writeProjectV2(scopeRoot, {
      schemaVersion: 2,
      site: {
        name: '首页接任路由站',
        author: 'test',
        sourceLocale: 'zh-CN',
        locales: ['zh-CN'],
        styleFamily: { id: family.id, version: family.version, digest: family.digest },
        favicon: null,
        footer: { 'zh-CN': '' },
        basePath: '',
      },
      settings: { params: { enabled: true } },
      navigation: [{ pageId: HOME, label: { 'zh-CN': '首页' }, order: 0 }],
      addresses: { 'zh-CN': { [HOME]: 'index', [ABOUT]: 'studio' } },
    });
    const pagesDir = join(scopeRoot, 'content', 'pages');
    await rm(pagesDir, { recursive: true, force: true });
    await mkdir(pagesDir, { recursive: true });
    await writeFile(
      join(pagesDir, `${HOME}.md`),
      writeFrontMatter(
        {
          id: HOME,
          kind: 'home',
          parentId: null,
          title: '首页',
          intro: { 'zh-CN': '' },
          inNavigation: true,
          order: 0,
          withdrawn: false,
          layout: LAYOUT,
        },
        '',
      ),
      'utf8',
    );
    await writeFile(
      join(pagesDir, `${ABOUT}.md`),
      writeFrontMatter(
        {
          id: ABOUT,
          kind: 'about',
          parentId: null,
          title: '关于',
          intro: { 'zh-CN': '' },
          inNavigation: false,
          order: 1,
          withdrawn: false,
          layout: LAYOUT,
        },
        '',
      ),
      'utf8',
    );
  }

  beforeEach(async () => {
    const started = await startServerOnTypical('home-set-route', {
      productionStyleFamilyRoots: [testFamily().root],
    });
    server = started.server;
    root = started.root;
    await overwriteAsV2(root);
    const opened = await api(server, 'POST', '/api/open', { body: { root } });
    expect((opened.json() as { ok: boolean }).ok).toBe(true);
  });

  afterEach(async () => {
    await stopServer(server, root);
  });

  it('T16 confirm 缺失 / 非真 → usage，零写盘', async () => {
    const before = await readBytes(join(root, 'content', 'pages', `${ABOUT}.md`));
    const missing = await api(server, 'POST', `/api/content/page/${ABOUT}/set-home`, {
      body: {},
    });
    expect(missing.json()).toMatchObject({
      ok: false,
      errorKind: 'usage',
      usage: { arg: 'confirm', expected: 'true' },
    });
    const falsy = await api(server, 'POST', `/api/content/page/${ABOUT}/set-home`, {
      body: { confirm: false },
    });
    expect(falsy.json()).toMatchObject({
      ok: false,
      errorKind: 'usage',
      usage: { arg: 'confirm', expected: 'true' },
    });
    expect(await readBytes(join(root, 'content', 'pages', `${ABOUT}.md`))).toEqual(before);
  });

  it('id 不是 ULID → usage（形状校验在服务层入口）', async () => {
    const result = await api(server, 'POST', '/api/content/page/not-an-ulid/set-home', {
      body: { confirm: true },
    });
    expect(result.json()).toMatchObject({ ok: false, errorKind: 'usage' });
  });

  it('确认后接任成功（路由接线）：两行 kind 互换、地址换绑、state 投影跟着盘面走', async () => {
    const result = await api(server, 'POST', `/api/content/page/${ABOUT}/set-home`, {
      body: { confirm: true },
    });
    expect(result.json()).toMatchObject({
      ok: true,
      value: { id: ABOUT, previousHomeId: HOME },
    });
    expect((await readPageFront(root, ABOUT))['kind']).toBe('home');
    expect((await readPageFront(root, HOME))['kind']).toBe('custom');
    expect((await readProjectFile(root)).addresses['zh-CN']).toEqual({
      [ABOUT]: 'index',
      [HOME]: 'index-2',
    });
    // 重拉 state：两行的 kind 投影跟着盘面走（界面徽标的数据源）。
    const state = await api(server, 'GET', '/api/state');
    const payload = state.json() as {
      value?: { pages?: readonly { id: string; kind: string }[] };
    };
    const byId = new Map((payload.value?.pages ?? []).map((page) => [page.id, page.kind]));
    expect(byId.get(ABOUT)).toBe('home');
    expect(byId.get(HOME)).toBe('custom');
  });
});
