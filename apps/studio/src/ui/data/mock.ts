/**
 * 内存 mock：与 HTTP client 同一个 `StudioClient` 形状（studio-http.md 的载荷照抄）。
 *
 * 服务（B 树）没交付也能跑 dev 与单测；数据是一个典型项目的假样，不追求真实。
 * 与契约的差异只有两处，都登记在工作树手记的待拍板项里：
 * - `/api/state` 的 `works` / `pages` 明细是 C 树的扩展假设（契约只给了 counts）；
 * - `buildPreview` 在 mock 里同步把预览翻成就绪（真实服务走异步任务 + 事件流）。
 *
 * Wave 4 S3 起 works 是可变内存存储：`createWork` / `saveWork` / `deleteWork`
 * 真的改这份存储（usage 由 works 反向推导，与真实服务同一口径），组照编辑在
 * mock 下也能往返。
 */
import type { StudioClient } from './client.js';
import type {
  ApiResult,
  AssetDetailPayload,
  CheckPayload,
  CreateWorkRequest,
  ImportApplyPayload,
  ImportScanPayload,
  LibraryPayload,
  PreviewBuildView,
  ProjectView,
  SiteView,
  StatePayload,
  TemplateDuplicatePayload,
  TemplateSummaryView,
  TimelinePayload,
} from './types.js';

/** ULID 形状的假 id（Crockford base32，26 位；不含 I/L/O/U）。 */
function mockId(tail: string): string {
  return `01JCQK5M7N9P2R4T6V8W0X2Z${tail}`.slice(0, 26);
}

/**
 * ULID 形状判定（与 `@psb/project-io` 的 `ID_PATTERN` 同式）：mock 的换父环校验
 * 只认 ULID 形状的 id（形状校验归 schema 的口径与真实服务一致）。不直接 import
 * project-io——它是 Node 侧包，进浏览器 bundle 会拉进 `node:fs` 打挂 dev 页面；
 * 权威式样变了这里会由 mock-client 测试（invalid-parent 用例）咬出偏差。
 */
const ULID_SHAPE = /^[0-9A-HJKMNP-TV-Z]{26}$/;

const WORK_COVER = mockId('4A');
const WORK_ALLEY = mockId('4B');
const PAGE_HOME = mockId('6C');
const PAGE_GALLERY = mockId('6D');
const PAGE_ABOUT = mockId('6E');

/** 素材库假样：单图作品一张、组照封面一张、未引用视频一段（Wave 4 S2）。 */
const ASSET_ALLEY = mockId('8A');
const ASSET_TIDE_1 = mockId('8B');
const ASSET_CLIP = mockId('8C');

const MOCK_ASSETS = [
  {
    id: ASSET_ALLEY,
    path: 'assets/originals/aa71f0f1e6e4a2d8c3b0a9f8e7d6c5b4a39281706f5e4d3c2b1a0987654321fe.png',
    mime: 'image/png',
    width: 1200,
    height: 800,
    sha256: 'aa71f0f1e6e4a2d8c3b0a9f8e7d6c5b4a39281706f5e4d3c2b1a0987654321fe',
    title: '巷口',
  },
  {
    id: ASSET_TIDE_1,
    path: 'assets/originals/bb82e1f2d5c3a4b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3f.png',
    mime: 'image/png',
    width: 1600,
    height: 900,
    sha256: 'bb82e1f2d5c3a4b6c7d8e9f0a1b2c3d4e5f60718293a4b5c6d7e8f9a0b1c2d3f',
    title: '潮汐之间 01',
  },
  {
    id: ASSET_CLIP,
    path: 'assets/originals/cc93d2e3c4b5a6d7e8f9a0b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f.mp4',
    mime: 'video/mp4',
    width: 1920,
    height: 1080,
    sha256: 'cc93d2e3c4b5a6d7e8f9a0b1c2d3e4f5061728394a5b6c7d8e9f0a1b2c3d4e5f',
    title: '街景短片',
  },
] as const;

/** 合集树假样（Wave 4 S4）：根级「山野合集」+ 其下「河岸子集」，成员引用 mock 作品。 */
const COLLECTION_MTN = mockId('1C');
const COLLECTION_RIVER = mockId('2C');

/** mock 里一条合集（`content/collections.json` 的一条，S4 起可变）。 */
interface MockCollection {
  readonly id: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly order: number;
  readonly workIds: readonly string[];
}

function initialCollections(): MockCollection[] {
  return [
    {
      id: COLLECTION_MTN,
      parentId: null,
      name: '山野合集',
      order: 0,
      workIds: [WORK_COVER, WORK_ALLEY],
    },
    {
      id: COLLECTION_RIVER,
      parentId: COLLECTION_MTN,
      name: '河岸子集',
      order: 0,
      workIds: [],
    },
  ];
}

/** mock 里一件作品的内容（`GET /api/content/work/:id` 的 frontmatter + 正文）。 */
interface MockWorkContent {
  readonly frontmatter: Record<string, unknown>;
  readonly body: string;
}

/**
 * mock 里一个页面的内容（`GET /api/content/page/:id` 的 frontmatter + 正文，
 * Wave 4 S5）：形状照 PageSchema（data-model.md §6.2）；`savePage` 真改这份
 * 存储，页面编辑在 mock 下也能往返，列表投影从同一份存储推导（标题/导航/撤下
 * 与编辑结果同源）。
 */
interface MockPageContent {
  readonly frontmatter: Record<string, unknown>;
  readonly body: string;
}

const MOCK_INTRO = {
  home: { 'zh-CN': '临水映像的门面：一份目录、一章近作。', en: 'The front page of Linshui.' },
  gallery: { 'zh-CN': '近作都在这里，按合集组织。', en: 'Recent works, organised by collection.' },
  about: { 'zh-CN': '摄影师林晚，常驻江南。', en: 'Lin Wan, a photographer based in Jiangnan.' },
} as const;

function initialPageContents(): Map<string, MockPageContent> {
  return new Map<string, MockPageContent>([
    [
      PAGE_HOME,
      {
        frontmatter: {
          id: PAGE_HOME,
          kind: 'home',
          parentId: null,
          title: '首页',
          intro: { ...MOCK_INTRO.home },
          modules: [],
          inNavigation: true,
          order: 0,
          withdrawn: false,
        },
        body: '首页正文。',
      },
    ],
    [
      PAGE_GALLERY,
      {
        frontmatter: {
          id: PAGE_GALLERY,
          kind: 'gallery',
          parentId: null,
          title: '作品集',
          intro: { ...MOCK_INTRO.gallery },
          modules: [],
          inNavigation: true,
          order: 1,
          withdrawn: false,
        },
        body: '作品集正文。',
      },
    ],
    [
      PAGE_ABOUT,
      {
        frontmatter: {
          id: PAGE_ABOUT,
          kind: 'about',
          parentId: null,
          title: '关于',
          intro: { ...MOCK_INTRO.about },
          modules: [],
          inNavigation: false,
          order: 2,
          withdrawn: false,
        },
        body: '关于正文。',
      },
    ],
  ]);
}

const MOCK_CREATED_AT = '2026-10-18T12:00:00.000Z';

function initialWorkContents(): Map<string, MockWorkContent> {
  return new Map<string, MockWorkContent>([
    [
      WORK_COVER,
      {
        frontmatter: {
          id: WORK_COVER,
          kind: 'series',
          title: '潮汐之间',
          text: {},
          customFields: [],
          createdAt: MOCK_CREATED_AT,
          members: [ASSET_TIDE_1],
          coverAssetId: null,
          sceneNotes: {},
        },
        body: '（示例正文）这是 mock 里的一份组照正文。',
      },
    ],
    [
      WORK_ALLEY,
      {
        frontmatter: {
          id: WORK_ALLEY,
          kind: 'single',
          title: '巷口',
          text: {},
          customFields: [],
          createdAt: MOCK_CREATED_AT,
          assetId: ASSET_ALLEY,
        },
        body: '（示例正文）这是 mock 里的一份单图正文。',
      },
    ],
  ]);
}

function initialProject(): ProjectView {
  return {
    schemaVersion: 1,
    site: {
      name: '临水映像',
      author: '林晚',
      sourceLocale: 'zh-CN',
      locales: ['zh-CN', 'en'],
      preset: 'editorial-black',
      favicon: null,
      footer: { 'zh-CN': '© 临水映像' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: { 'zh-CN': { [PAGE_HOME]: 'home', [PAGE_GALLERY]: 'works' } },
  };
}

/** works 列表行的投影：只挑列表需要的四个字段（badge 第一波恒 idle，dirty 是假样）。 */
interface MockWorkSummary {
  readonly id: string;
  readonly kind: 'single' | 'series';
  readonly title: string;
  readonly badge: 'idle' | 'dirty';
}

function workSummaryOf(content: MockWorkContent): MockWorkSummary {
  const front = content.frontmatter;
  return {
    id: typeof front['id'] === 'string' ? front['id'] : '',
    kind: front['kind'] === 'series' ? 'series' : 'single',
    title: typeof front['title'] === 'string' ? front['title'] : '',
    badge: front['id'] === WORK_ALLEY ? 'dirty' : 'idle',
  };
}

/** 页面列表行的投影：列表字段都从同一份页面存储推导（保存后跟着变，S5）；intro 原样带出。 */
function pageSummaryOf(content: MockPageContent): NonNullable<StatePayload['pages']>[number] {
  const front = content.frontmatter;
  const kind = front['kind'];
  const intro = front['intro'];
  return {
    id: typeof front['id'] === 'string' ? front['id'] : '',
    kind:
      kind === 'home' || kind === 'about' || kind === 'gallery' || kind === 'detail-preset'
        ? kind
        : 'custom',
    title: typeof front['title'] === 'string' ? front['title'] : '',
    intro:
      typeof intro === 'object' && intro !== null ? { ...(intro as Record<string, string>) } : {},
    order: typeof front['order'] === 'number' ? front['order'] : 0,
    inNavigation: front['inNavigation'] === true,
    withdrawn: front['withdrawn'] === true,
  };
}

export function createMockClient(): StudioClient {
  let project = initialProject();
  let revision = 0;
  let previewBuilt = false;
  let mockPublished = false;
  let collectionCounter = 0;
  const workContents = initialWorkContents();
  const pageContents = initialPageContents();
  const collections = initialCollections();
  // 模板清单在 mock 里可变：duplicateTemplate 真的往列表里加一条项目模板。
  const templatePresets: TemplateSummaryView[] = [
    {
      templateId: 'editorial-black',
      name: { 'zh-CN': '编辑黑金', 'en-US': 'Editorial Black' },
      contractVersion: 1,
      slots: [{ name: 'page.body', accepts: ['catalog', 'section', 'gallery'] }],
      source: 'builtin',
    },
    {
      templateId: 'full-frame',
      name: { 'zh-CN': '满幅画廊', 'en-US': 'Full Frame' },
      contractVersion: 1,
      slots: [{ name: 'page.body', accepts: ['catalog', 'section', 'gallery'] }],
      source: 'builtin',
    },
  ];

  const workSummaries = (): NonNullable<StatePayload['works']> =>
    [...workContents.values()].map(workSummaryOf);

  const collectionSummaries = (): NonNullable<StatePayload['collections']> =>
    collections.map((collection) => ({
      id: collection.id,
      parentId: collection.parentId,
      name: collection.name,
      order: collection.order,
      memberCount: collection.workIds.length,
      workIds: [...collection.workIds],
    }));

  const usageOf = (assetId: string): AssetDetailPayload['usage'] => {
    // 与真实服务同一口径（studio-http.md §3 的 usage 行）：works 反向查。
    let singleWorkId: string | null = null;
    const seriesWorkIds: string[] = [];
    for (const content of workContents.values()) {
      const front = content.frontmatter;
      const workId = typeof front['id'] === 'string' ? front['id'] : '';
      if (front['kind'] === 'single') {
        if (singleWorkId === null && front['assetId'] === assetId) {
          singleWorkId = workId;
        }
      } else if (Array.isArray(front['members']) && front['members'].includes(assetId)) {
        seriesWorkIds.push(workId);
      }
    }
    return { singleWorkId, seriesWorkIds };
  };

  const snapshot = (): ApiResult<StatePayload> => ({
    ok: true,
    value: {
      root: 'C:/Users/demo/Pictures/linshui-site',
      project: structuredClone(project),
      lock: null,
      counts: {
        pages: 3,
        works: workContents.size,
        collections: collections.length,
        assets: MOCK_ASSETS.length,
      },
      works: workSummaries(),
      assets: [...MOCK_ASSETS],
      collections: collectionSummaries(),
      pages: [...pageContents.values()].map(pageSummaryOf),
    },
  });

  const save: StudioClient['save'] = (request) => {
    revision += 1;
    project = applyPatch(project, request.patch);
    return Promise.resolve({
      ok: true,
      value: { savedAt: new Date().toISOString(), revision },
    });
  };

  return {
    mode: 'mock',
    health: () =>
      Promise.resolve({
        ok: true,
        value: {
          version: '0.0.0-mock',
          appVersion: '0.0.0-mock',
          startedAt: new Date(0).toISOString(),
        },
      }),
    open: (root) =>
      Promise.resolve({
        ok: true,
        value: {
          root,
          project: structuredClone(project),
          counts: {
            pages: 3,
            works: workContents.size,
            collections: collections.length,
            assets: 3,
          },
        },
      }),
    state: () => Promise.resolve(snapshot()),
    save,
    getWorkContent: (id) => {
      const content = workContents.get(id);
      if (content === undefined) {
        // 与真实服务一致：作品文件不存在给 precondition / not-found（§3）。
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'not-found', path: `content/works/${id}.md` },
        });
      }
      return Promise.resolve({
        ok: true as const,
        value: {
          id,
          frontmatter: structuredClone(content.frontmatter),
          body: content.body,
        },
      });
    },
    getPageContent: (id) => {
      const content = pageContents.get(id);
      if (content === undefined) {
        // 与真实服务一致：页面文件不存在给 precondition / not-found（§3）。
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'not-found', path: `content/pages/${id}.md` },
        });
      }
      return Promise.resolve({
        ok: true as const,
        value: {
          id,
          frontmatter: structuredClone(content.frontmatter),
          body: content.body,
        },
      });
    },
    assetDetail: (id) => {
      const asset = MOCK_ASSETS.find((entry) => entry.id === id);
      if (asset === undefined) {
        // 与真实服务一致：素材不在 assets.json 给 precondition / not-found（§3）。
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'not-found', path: 'content/assets.json' },
        });
      }
      return Promise.resolve({
        ok: true as const,
        value: { ...asset, usage: usageOf(id) } satisfies AssetDetailPayload,
      });
    },
    // mock 没有真实图片字节：给一张同尺寸占位 SVG，只为让界面在无服务时可显示。
    assetImage: (id) => {
      const asset = MOCK_ASSETS.find((entry) => entry.id === id);
      return Promise.resolve(asset === undefined ? null : mockImageBlob(asset.width, asset.height));
    },
    importThumb: (sha) =>
      Promise.resolve(/^[0-9a-f]{64}$/u.test(sha) ? mockImageBlob(128, 128) : null),
    library: () => {
      // 与真实服务同一口径（studio-http.md §3 的 /api/library 行）：usage 由
      // usageOf 反向推导，series 是组照作品的 memberCount。无服务端过滤参数。
      return Promise.resolve({
        ok: true as const,
        value: {
          assets: MOCK_ASSETS.map((asset) => ({ ...asset, usage: usageOf(asset.id) })),
          series: [...workContents.values()]
            .filter((content) => content.frontmatter['kind'] === 'series')
            .map((content) => ({
              id: typeof content.frontmatter['id'] === 'string' ? content.frontmatter['id'] : '',
              memberCount: Array.isArray(content.frontmatter['members'])
                ? (content.frontmatter['members'] as readonly unknown[]).length
                : 0,
            })),
        } satisfies LibraryPayload,
      });
    },
    createWork: (input: CreateWorkRequest) => {
      const cover = input.kind === 'series' ? input.coverAssetId : undefined;
      const referenced =
        input.kind === 'single'
          ? [input.assetId]
          : [...input.members, ...(cover === undefined || cover === null ? [] : [cover])];
      if (referenced.some((assetId) => !MOCK_ASSETS.some((asset) => asset.id === assetId))) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'not-found', path: 'content/assets.json' },
        });
      }
      if (
        input.kind === 'series' &&
        input.coverAssetId !== undefined &&
        input.coverAssetId !== null &&
        !input.members.includes(input.coverAssetId)
      ) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'cover-not-in-members' },
        });
      }
      const id = mockId(String(workContents.size + 1).padStart(2, '0') + 'W');
      const frontmatter: Record<string, unknown> =
        input.kind === 'single'
          ? {
              id,
              kind: 'single',
              title: MOCK_ASSETS.find((asset) => asset.id === input.assetId)?.title ?? '',
              text: {},
              customFields: [],
              createdAt: new Date().toISOString(),
              assetId: input.assetId,
            }
          : {
              id,
              kind: 'series',
              title: '未命名组照',
              text: {},
              customFields: [],
              createdAt: new Date().toISOString(),
              members: [...input.members],
              coverAssetId: input.coverAssetId ?? null,
              sceneNotes: {},
            };
      workContents.set(id, { frontmatter, body: '' });
      revision += 1;
      return Promise.resolve({ ok: true as const, value: { id } });
    },
    deleteWork: (id) => {
      if (!workContents.has(id)) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'not-found', path: `content/works/${id}.md` },
        });
      }
      workContents.delete(id);
      revision += 1;
      return Promise.resolve({ ok: true as const, value: { id } });
    },
    saveWork: (id, patch) => {
      const content = workContents.get(id);
      if (content === undefined) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'invalid-state', path: `content/works/${id}.md` },
        });
      }
      // 与真实服务同一口径：body 键写正文、其余键顶层替换（studio-http.md §3）。
      const requestedBody: unknown = patch['body'];
      const { body: _dropped, ...fields } = patch;
      workContents.set(id, {
        frontmatter: { ...content.frontmatter, ...fields },
        body: typeof requestedBody === 'string' ? requestedBody : content.body,
      });
      revision += 1;
      return Promise.resolve({
        ok: true as const,
        value: { savedAt: new Date().toISOString(), revision },
      });
    },
    deletePage: (id) => {
      const content = pageContents.get(id);
      if (content === undefined) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'not-found', path: `content/pages/${id}.md` },
        });
      }
      // 首页禁止删除（ADR-0044 / D-183）：与真实服务同一信封——路由层 precondition
      // home-protected（studio-http.md §3 的 page delete 行），mock 不另造语义。
      if (content.frontmatter['kind'] === 'home') {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'home-protected', path: `content/pages/${id}.md` },
        });
      }
      pageContents.delete(id);
      revision += 1;
      return Promise.resolve({ ok: true as const, value: { id } });
    },
    savePage: (id, patch) => {
      const content = pageContents.get(id);
      if (content === undefined) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'invalid-state', path: `content/pages/${id}.md` },
        });
      }
      // 与真实服务同一口径（studio-http.md §3 注）：body 键写正文、其余键顶层
      // 替换（page 与 work 同款 body 特权，ADR-0026 拍板）；frontmatter 校验
      // 权威在服务端（PageSchema），mock 只做合并。
      const requestedBody: unknown = patch['body'];
      const { body: _dropped, ...fields } = patch;
      pageContents.set(id, {
        frontmatter: { ...content.frontmatter, ...fields },
        body: typeof requestedBody === 'string' ? requestedBody : content.body,
      });
      revision += 1;
      return Promise.resolve({
        ok: true as const,
        value: { savedAt: new Date().toISOString(), revision },
      });
    },
    createCollection: (input) => {
      // 与真实服务同一口径（studio-http.md §3）：parentId 给了但不存在 → precondition。
      if (input.parentId !== null && input.parentId !== undefined) {
        const parent = collections.find((collection) => collection.id === input.parentId);
        if (parent === undefined) {
          return Promise.resolve({
            ok: false as const,
            errorKind: 'precondition' as const,
            precondition: { reason: 'not-found', path: 'content/collections.json' },
          });
        }
      }
      // order 取同级最大值 +1（空同级为 0），与 createCollectionInsideLock 相同。
      const siblings = collections.filter(
        (collection) => collection.parentId === (input.parentId ?? null),
      );
      const order = siblings.length === 0 ? 0 : Math.max(...siblings.map((s) => s.order)) + 1;
      collectionCounter += 1;
      const id = mockId(`${String(collectionCounter).padStart(2, '0')}C`);
      collections.push({
        id,
        parentId: input.parentId ?? null,
        name: input.name,
        order,
        workIds: [],
      });
      revision += 1;
      return Promise.resolve({ ok: true as const, value: { id } });
    },
    deleteCollection: (id) => {
      const target = collections.find((collection) => collection.id === id);
      if (target === undefined) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'not-found', path: 'content/collections.json' },
        });
      }
      const children = collections
        .filter((collection) => collection.parentId === id)
        .map((collection) => collection.id);
      if (children.length > 0) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'has-children', path: 'content/collections.json' },
          children,
        });
      }
      const index = collections.indexOf(target);
      if (index >= 0) {
        collections.splice(index, 1);
      }
      revision += 1;
      return Promise.resolve({ ok: true as const, value: { id } });
    },
    saveCollection: (id, patch) => {
      const target = collections.find((collection) => collection.id === id);
      if (target === undefined) {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'invalid-state', path: 'content/collections.json' },
        });
      }
      // 与真实服务同一口径（studio-http.md §3，ADR-0026 拍板）：换父的跨条目
      // 校验——parentId 指向不存在的合集给 invalid-parent，指向自己或自己的
      // 后代给 parent-cycle；形状校验归 schema（非 ULID 字符串不在这里抢）。
      if (typeof patch['parentId'] === 'string' && ULID_SHAPE.test(patch['parentId'])) {
        const requested = patch['parentId'];
        if (!collections.some((collection) => collection.id === requested)) {
          return Promise.resolve({
            ok: false as const,
            errorKind: 'precondition' as const,
            precondition: {
              reason: 'invalid-parent',
              path: 'content/collections.json',
            },
          });
        }
        const parentOf = new Map(collections.map((c) => [c.id, c.parentId]));
        let cursor: string | null | undefined = requested;
        const seen = new Set<string>();
        let cyclic = requested === id;
        while (typeof cursor === 'string' && !seen.has(cursor)) {
          seen.add(cursor);
          if (cursor === id) {
            cyclic = true;
            break;
          }
          cursor = parentOf.get(cursor);
        }
        if (cyclic) {
          return Promise.resolve({
            ok: false as const,
            errorKind: 'precondition' as const,
            precondition: { reason: 'parent-cycle', path: 'content/collections.json' },
          });
        }
      }
      const index = collections.indexOf(target);
      const merged: MockCollection = {
        ...target,
        name: typeof patch['name'] === 'string' ? patch['name'] : target.name,
        parentId:
          'parentId' in patch &&
          (typeof patch['parentId'] === 'string' || patch['parentId'] === null)
            ? patch['parentId']
            : target.parentId,
        order: typeof patch['order'] === 'number' ? patch['order'] : target.order,
        workIds: Array.isArray(patch['workIds'])
          ? (patch['workIds'] as readonly string[])
          : target.workIds,
      };
      collections[index] = merged;
      revision += 1;
      return Promise.resolve({
        ok: true as const,
        value: { savedAt: new Date().toISOString(), revision },
      });
    },
    runCheck: () => Promise.resolve(sampleCheck()),
    buildPreview: () => {
      previewBuilt = true;
      return Promise.resolve({ ok: true, value: { taskId: '01JCQK5M7N9P2R4T6V8W0X2Z4F' } });
    },
    templates: () =>
      Promise.resolve({
        ok: true as const,
        value: {
          presets: templatePresets.map((preset) => ({ ...preset })),
          current: project.site.preset,
        },
      }),
    swapTemplate: (preset: string) => {
      project = { ...project, site: { ...project.site, preset } };
      return Promise.resolve({ ok: true as const, value: { preset } });
    },
    duplicateTemplate: ({ from, to }): Promise<ApiResult<TemplateDuplicatePayload>> => {
      const index = templatePresets.findIndex((preset) => preset.templateId === from);
      const source = index < 0 ? undefined : templatePresets[index];
      if (source === undefined || source.source !== 'builtin') {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'not-found' },
        });
      }
      const existing = templatePresets.find((preset) => preset.templateId === to);
      if (existing?.source === 'project') {
        return Promise.resolve({
          ok: false as const,
          errorKind: 'precondition' as const,
          precondition: { reason: 'target-not-empty', path: `templates/${to}` },
        });
      }
      const shadowsBuiltin = existing !== undefined;
      // 同 id 项目模板整目录覆盖内置：清单里只留一条 project（与真实合并口径一致）。
      const next = templatePresets.filter((preset) => preset.templateId !== to);
      next.push({ ...source, templateId: to, source: 'project' });
      next.sort((left, right) =>
        left.templateId < right.templateId ? -1 : left.templateId > right.templateId ? 1 : 0,
      );
      templatePresets.splice(0, templatePresets.length, ...next);
      return Promise.resolve({
        ok: true as const,
        value: { templateId: to, source: 'project' as const, shadowsBuiltin },
      });
    },
    // mock 的发布：第一次没有记录（not-found），发布成功后回一份 §10 形状的样例记录。
    publish: () => {
      mockPublished = true;
      return Promise.resolve({
        ok: true as const,
        value: { taskId: '01JCQK5M7N9P2R4T6V8W0X2Z4F' },
      });
    },
    publishRecord: () =>
      Promise.resolve(
        mockPublished
          ? {
              ok: true as const,
              value: {
                publishId: '01JCQK5M7N9P2R4T6V8W0X2Z4F',
                buildId: '01JCQK5M7N9P2R4T6V8W0X2Z4F',
                publishedAt: '2026-10-18T00:00:00.000Z',
                previousPublishId: null,
                manifestDigest: 'aa'.repeat(32),
                blocking: [],
                excluded: [],
              },
            }
          : {
              ok: false as const,
              errorKind: 'precondition' as const,
              precondition: { reason: 'not-found' },
            },
      ),
    probePreview: () => Promise.resolve(previewBuilt ? { state: 'ready' } : { state: 'missing' }),
    // 与 buildPreview 的任务 id 同一份假版本号；时间是固定值，测试不做时区断言。
    previewBuild: (): Promise<PreviewBuildView | null> =>
      Promise.resolve(
        previewBuilt
          ? {
              buildId: '01JCQK5M7N9P2R4T6V8W0X2Z4F',
              builtAt: '2026-10-18T00:00:00.000Z',
            }
          : null,
      ),
    // mock 没有事件流：构建状态靠 buildPreview 的返回值自己推进（见 StudioApp）。
    subscribe: () => () => undefined,
    importScan: (input) =>
      Promise.resolve({
        ok: true,
        value: {
          directory: input.directory,
          total: 2,
          candidates: [
            {
              path: `${input.directory.replace(/\\/g, '/')}/IMG_0001.png`,
              fileName: 'IMG_0001.png',
              bytes: 74,
              mime: 'image/png',
              width: 8,
              height: 8,
              sha256: 'a'.repeat(64),
              duplicateOf: null,
            },
            {
              path: `${input.directory.replace(/\\/g, '/')}/IMG_0002.png`,
              fileName: 'IMG_0002.png',
              bytes: 74,
              mime: 'image/png',
              width: 8,
              height: 8,
              sha256: '017f106070fc52d36283942ca5215e72bbf52dc864e8916fd84b39fbdb29fe07',
              duplicateOf: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
            },
          ],
        },
      } satisfies ApiResult<ImportScanPayload>),
    importApply: () =>
      Promise.resolve({
        ok: true,
        value: {
          imported: [
            {
              assetId: '01JD8Q2W3X4Y5Z6A7B8C9DBA01',
              sha256: 'b'.repeat(64),
              originalPath: 'assets/originals/' + 'b'.repeat(64) + '.png',
              workId: '01JD8Q2W3X4Y5Z6A7B8C9DBW01',
            },
          ],
          skipped: [{ path: 'IMG_0002.png', reason: 'duplicate' }],
        },
      } satisfies ApiResult<ImportApplyPayload>),
    timeline: () =>
      Promise.resolve({
        ok: true,
        value: {
          commits: [
            {
              id: 'a'.repeat(40),
              summary: '保存「潮汐之间」的封面',
              author: '林晚',
              date: '2026-10-18T21:30:00+08:00',
            },
            {
              id: 'b'.repeat(40),
              summary: '导入 12 张照片',
              author: '林晚',
              date: '2026-10-18T20:05:00+08:00',
            },
          ],
        },
      } satisfies ApiResult<TimelinePayload>),
  };
}

/** mock 的图片字节：一张中性灰块的 SVG，宽高照素材元数据。 */
function mockImageBlob(width: number, height: number): Blob {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${String(width)}" height="${String(height)}">` +
    '<rect width="100%" height="100%" fill="#8b8b8b"/></svg>';
  return new Blob([svg], { type: 'image/svg+xml' });
}

/** 第一波设置页只改 `site.*`；其余 patch 键忽略（服务端才是校验权威）。 */ function applyPatch(
  current: ProjectView,
  patch: Readonly<Record<string, unknown>>,
): ProjectView {
  const nextSite = (patch as { site?: Partial<SiteView> }).site;
  if (nextSite === undefined) {
    return current;
  }
  return { ...current, site: { ...current.site, ...nextSite } };
}

/**
 * 假检查报告：三条样例覆盖 error / warning 两级与三种 target（真实 code 与
 * params 键名照 diagnostics.md §6 抄，文案映射走 data/mapping.ts）。
 * save / publish 两级在 mock 里返回同一份（真实服务按 checks.md 分级）。
 */
function sampleCheck(): ApiResult<CheckPayload> {
  const diagnostics: CheckPayload['report']['diagnostics'] = [
    {
      code: 'work.cover_not_in_members',
      severity: 'error',
      params: { workId: WORK_COVER, coverAssetId: mockId('7F') },
      target: { kind: 'work', id: WORK_COVER },
      evidence: { path: 'content/works/cover.md', range: [12, 15] },
    },
    {
      code: 'page.nav_missing_translation',
      severity: 'warning',
      params: { navIndex: 1, locale: 'en', pageId: PAGE_GALLERY },
      target: { kind: 'project', id: 'project.json' },
    },
    {
      code: 'address.too_long',
      severity: 'error',
      params: {
        slug: 'spring-collection-2026-portrait-series-selection',
        length: 63,
        max: 60,
      },
      target: { kind: 'address', id: 'zh-CN:spring-collection-2026-portrait-series-selection' },
    },
  ];
  return { ok: true, value: { report: { diagnostics }, conclusions: [] } };
}
