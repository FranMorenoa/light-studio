/**
 * 换模板 e2e 夹具（B2 S5；B2 T2 起新增预设各构建一次）——把
 * `tests/fixtures/typical` 副本按 full-frame / editorial-black / editorial-ivory /
 * editorial-mono / editorial-archival 各构建一次，产物分别留在
 * `dist-fullframe/<locale>/`、`dist-editorial/<locale>/`、
 * `dist-editorial-ivory/<locale>/`、`dist-editorial-mono/<locale>/` 与
 * `dist-editorial-archival/<locale>/`，供 `template-swap.spec.ts` 做产物断言。
 *
 * 与 `tests/visual/prepare-site.mjs` 的三点差异：
 * 1. 构建两次、中间换模板：换版动作按产品语义只写 `project.json` 的
 *    `site.preset` 一个字段、不自动构建（`apps/studio/src/server/template.ts`
 *    头注三条边界之 2）——改完重建就是「换模板 → 构建」的完整链路；
 * 2. 副本增强只保留五版式与空态断言需要的部分（T2 起后两档构建只断言五版式
 *    页齐全与令牌锚点，同用这一份增强）：custom 页（夹具只有 home /
 *    gallery / about / detail 四种 kind，五版式缺 custom）、`modules: []` 的
 *    空态页、跟空合集的 gallery 空态页。不追加目录计数条目、不撤下任何页
 *    （那是 `tests/.tmp/s5-swap.mjs` 实测驱动的职责，见竞品手记 §五）；
 * 3. 各次构建共用一次 Vite SSR 会话（`prepare-site.entry.ts` 的 `runBuild`，
 *    Studio 构建同款），每次构建后把 `dist/` 改名存放。
 *
 * 由 spec 的 beforeAll 调用（不挂 webServer 命令链）：本夹具不与 Studio 服务
 * 共享目录、不抢 `.studio/session.json`，放 beforeAll 不踩配置求值的坑。
 */
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const PROJECT_DIR = join(REPO_ROOT, 'tests', '.tmp', 'e2e-swap');
const FIXTURE_DIR = join(REPO_ROOT, 'tests', 'fixtures', 'typical');

const CUSTOM_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DP005';
const CUSTOM_PAGE_MD = `---
id: ${CUSTOM_PAGE_ID}
kind: custom
parentId: null
title: 手记
intro:
  zh-CN: 自定义版式的叙事页。
  en: A narrative page.
modules:
  - type: section
    title: 夜航
    intro:
      zh-CN: 单图作品的一次夜间记录。
      en: A night study.
    source:
      mode: fixed
      workIds:
        - 01JD8Q2W3X4Y5Z6A7B8C9DW004
inNavigation: false
order: 4
withdrawn: false
---

自定义版式正文。
`;

const EMPTY_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DP006';
const EMPTY_PAGE_MD = `---
id: ${EMPTY_PAGE_ID}
kind: custom
parentId: null
title: 空态
intro:
  zh-CN: 空态页：正文没有配置任何模块。
  en: No module.
modules: []
inNavigation: false
order: 5
withdrawn: false
---

空态正文。
`;

const GALLERY_EMPTY_PAGE_ID = '01JD8Q2W3X4Y5Z6A7B8C9DP007';
const GALLERY_EMPTY_COLLECTION_ID = '01JD8Q2W3X4Y5Z6A7B8C9DC003';
const GALLERY_EMPTY_PAGE_MD = `---
id: ${GALLERY_EMPTY_PAGE_ID}
kind: gallery
parentId: null
title: 空展列
intro:
  zh-CN: gallery 版式空态。
  en: Gallery empty state.
modules:
  - type: gallery
    title: 空合集
    source:
      mode: follow
      collectionId: ${GALLERY_EMPTY_COLLECTION_ID}
      includeDescendants: false
inNavigation: false
order: 6
withdrawn: false
---

空展列正文。
`;

function augmentCopy() {
  const projectPath = join(PROJECT_DIR, 'project.json');
  const project = JSON.parse(readFileSync(projectPath, 'utf8'));
  for (const [locale, id, addr] of [
    ['zh-CN', CUSTOM_PAGE_ID, 'notes'],
    ['en', CUSTOM_PAGE_ID, 'notes'],
    ['zh-CN', EMPTY_PAGE_ID, 'empty'],
    ['en', EMPTY_PAGE_ID, 'empty'],
    ['zh-CN', GALLERY_EMPTY_PAGE_ID, 'gallery-empty'],
    ['en', GALLERY_EMPTY_PAGE_ID, 'gallery-empty'],
  ]) {
    project.addresses[locale][id] = addr;
  }
  writeFileSync(projectPath, `${JSON.stringify(project, null, 2)}\n`, 'utf8');
  writeFileSync(
    join(PROJECT_DIR, 'content', 'pages', `${CUSTOM_PAGE_ID}.md`),
    CUSTOM_PAGE_MD,
    'utf8',
  );
  writeFileSync(
    join(PROJECT_DIR, 'content', 'pages', `${EMPTY_PAGE_ID}.md`),
    EMPTY_PAGE_MD,
    'utf8',
  );
  const collectionsPath = join(PROJECT_DIR, 'content', 'collections.json');
  const collections = JSON.parse(readFileSync(collectionsPath, 'utf8'));
  collections.push({
    id: GALLERY_EMPTY_COLLECTION_ID,
    parentId: null,
    name: '空合集',
    order: 0,
    workIds: [],
  });
  writeFileSync(collectionsPath, `${JSON.stringify(collections, null, 2)}\n`, 'utf8');
  writeFileSync(
    join(PROJECT_DIR, 'content', 'pages', `${GALLERY_EMPTY_PAGE_ID}.md`),
    GALLERY_EMPTY_PAGE_MD,
    'utf8',
  );
}

const setPreset = (name) => {
  const projectPath = join(PROJECT_DIR, 'project.json');
  const project = JSON.parse(readFileSync(projectPath, 'utf8'));
  project.site.preset = name;
  writeFileSync(projectPath, `${JSON.stringify(project, null, 2)}\n`, 'utf8');
};

async function main() {
  rmSync(PROJECT_DIR, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  mkdirSync(dirname(PROJECT_DIR), { recursive: true });
  cpSync(FIXTURE_DIR, PROJECT_DIR, { recursive: true });
  augmentCopy();
  setPreset('full-frame');

  const resolveFromStudio = createRequire(join(REPO_ROOT, 'apps', 'studio', 'package.json'));
  const vite = await import(pathToFileURL(resolveFromStudio.resolve('vite')).href);
  const server = await vite.createServer({
    root: REPO_ROOT,
    appType: 'custom',
    logLevel: 'error',
    // watcher 持句柄会把构建收尾 rename 挡成 EPERM（prepare-site.mjs 同坑，全量忽略）。
    server: { middlewareMode: true, watch: { ignored: ['**'] } },
    resolve: { conditions: ['@psb/source', 'node', 'import'] },
    ssr: { resolve: { conditions: ['@psb/source', 'node'] } },
  });
  try {
    const entry = await server.ssrLoadModule('/tests/visual/prepare-site.entry.ts');
    await entry.deriveOriginals(PROJECT_DIR);
    await entry.buildSite(REPO_ROOT, PROJECT_DIR);
    renameSync(join(PROJECT_DIR, 'dist'), join(PROJECT_DIR, 'dist-fullframe'));
    setPreset('editorial-black'); // 换模板 = 产品语义的 site.preset 单字段改写
    await entry.buildSite(REPO_ROOT, PROJECT_DIR);
    renameSync(join(PROJECT_DIR, 'dist'), join(PROJECT_DIR, 'dist-editorial'));
    // B2 T2：两个新预设各构建一份（同一份增强副本，只换 preset 单字段）。
    setPreset('editorial-ivory');
    await entry.buildSite(REPO_ROOT, PROJECT_DIR);
    renameSync(join(PROJECT_DIR, 'dist'), join(PROJECT_DIR, 'dist-editorial-ivory'));
    setPreset('editorial-mono');
    await entry.buildSite(REPO_ROOT, PROJECT_DIR);
    renameSync(join(PROJECT_DIR, 'dist'), join(PROJECT_DIR, 'dist-editorial-mono'));
    // B2 U2：editorial-archival 再构建一份（同一份增强副本，只换 preset 单字段）。
    setPreset('editorial-archival');
    await entry.buildSite(REPO_ROOT, PROJECT_DIR);
    renameSync(join(PROJECT_DIR, 'dist'), join(PROJECT_DIR, 'dist-editorial-archival'));
    process.stdout.write(
      'e2e 换模板夹具已就绪（full-frame / editorial-black / editorial-ivory / editorial-mono / editorial-archival 各一份产物）\n',
    );
  } finally {
    await server.close();
  }
}

main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
  );
  process.exit(1);
});
