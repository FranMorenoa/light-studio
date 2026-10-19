/**
 * 内存 mock：与 HTTP client 同一个 `StudioClient` 形状（studio-http.md 的载荷照抄）。
 *
 * 服务（B 树）没交付也能跑 dev 与单测；数据是一个典型项目的假样，不追求真实。
 * 与契约的差异只有两处，都登记在工作树手记的待拍板项里：
 * - `/api/state` 的 `works` / `pages` 明细是 C 树的扩展假设（契约只给了 counts）；
 * - `buildPreview` 在 mock 里同步把预览翻成就绪（真实服务走异步任务 + 事件流）。
 */
import type { StudioClient } from './client.js';
import type {
  ApiResult,
  AssetDetailPayload,
  CheckPayload,
  ImportApplyPayload,
  ImportScanPayload,
  ProjectView,
  SiteView,
  StatePayload,
  TimelinePayload,
} from './types.js';

/** ULID 形状的假 id（Crockford base32，26 位；不含 I/L/O/U）。 */
function mockId(tail: string): string {
  return `01JCQK5M7N9P2R4T6V8W0X2Z${tail}`.slice(0, 26);
}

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

/** mock 里素材 → 作品的引用（与上面两件作品对上：单图「巷口」、组照「潮汐之间」）。 */
function mockUsageOf(assetId: string): AssetDetailPayload['usage'] | null {
  switch (assetId) {
    case ASSET_ALLEY:
      return { singleWorkId: WORK_ALLEY, seriesWorkIds: [] };
    case ASSET_TIDE_1:
      return { singleWorkId: null, seriesWorkIds: [WORK_COVER] };
    case ASSET_CLIP:
      return { singleWorkId: null, seriesWorkIds: [] };
    default:
      return null;
  }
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

export function createMockClient(): StudioClient {
  let project = initialProject();
  let revision = 0;
  let previewBuilt = false;

  const snapshot = (): ApiResult<StatePayload> => ({
    ok: true,
    value: {
      root: 'C:/Users/demo/Pictures/linshui-site',
      project: structuredClone(project),
      lock: null,
      counts: { pages: 3, works: 2, collections: 1, assets: 3 },
      works: [
        { id: WORK_COVER, kind: 'series', title: '潮汐之间', badge: 'idle' },
        { id: WORK_ALLEY, kind: 'single', title: '巷口', badge: 'dirty' },
      ],
      assets: [...MOCK_ASSETS],
      pages: [
        {
          id: PAGE_HOME,
          kind: 'home',
          title: '首页',
          order: 0,
          inNavigation: true,
          withdrawn: false,
        },
        {
          id: PAGE_GALLERY,
          kind: 'gallery',
          title: '作品集',
          order: 1,
          inNavigation: true,
          withdrawn: false,
        },
        {
          id: PAGE_ABOUT,
          kind: 'about',
          title: '关于',
          order: 2,
          inNavigation: false,
          withdrawn: false,
        },
      ],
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
          counts: { pages: 3, works: 2, collections: 1, assets: 3 },
        },
      }),
    state: () => Promise.resolve(snapshot()),
    save,
    getWorkContent: (id) =>
      Promise.resolve({
        ok: true,
        value: {
          id,
          frontmatter: { id, kind: 'series', title: '潮汐之间' },
          body: '（示例正文）这是 mock 里的一份作品正文。',
        },
      }),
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
      const usage = mockUsageOf(id);
      if (usage === null) {
        return Promise.resolve({ ok: false as const, errorKind: 'internal' as const });
      }
      return Promise.resolve({
        ok: true as const,
        value: { ...asset, usage } satisfies AssetDetailPayload,
      });
    },
    saveWork: (id, patch) => save({ kind: 'work', id, patch }),
    runCheck: () => Promise.resolve(sampleCheck()),
    buildPreview: () => {
      previewBuilt = true;
      return Promise.resolve({ ok: true, value: { taskId: '01JCQK5M7N9P2R4T6V8W0X2Z4F' } });
    },
    probePreview: () => Promise.resolve(previewBuilt ? { state: 'ready' } : { state: 'missing' }),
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

/** 第一波设置页只改 `site.*`；其余 patch 键忽略（服务端才是校验权威）。 */
function applyPatch(current: ProjectView, patch: Readonly<Record<string, unknown>>): ProjectView {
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
