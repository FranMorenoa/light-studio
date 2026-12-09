/**
 * Studio 冒烟（Wave 3 S1；Wave 4 评审修复轮加素材库一条；Wave 5 S6 扩到 10 条）。
 *
 * 只验「产品能当产品用」的最小链路：
 * 1. 壳起来了，左侧导航可见；
 * 2. 作品列表读到真实项目（夹具 5 件）；
 * 3. 预览页点「构建预览」后 iframe 命中 `/api/preview/zh-CN/`，且页面 <title> 非空；
 * 4. 素材库读到夹具的 11 份素材，点开一份看到引用信息（Wave 4 S2/S6-a）；
 * 5–10（Wave 5 S6 新增）：发布链路（面板出现 publishId → `publish-record.json`
 *    落盘）、模板换版（切预设 → 提示重建）、页面模块编排（下移 → 保存 → 刷新
 *    回显）、素材库过滤、建组照、建合集、导入扫描 + 应用。
 * 11（收口批 S2 新增）：导出 zip（ADR-0050）——预览构建 → 点「导出 zip」→
 *    exports/ 落 zip 且解压含 index.html（零依赖解 zip，见 unzipEntries）；
 *    放在发布用例之后，保证 dist/ 两个前缀（zh-CN 与 .preview/zh-CN）都有产物。
 *    必须留在本文件内：导出走共享的 Studio 服务，独立 spec 文件会与本文件在
 *    多 worker 下并行抢同一台 API / 同一份夹具项目。
 * 12（收口批 S3 新增，ADR-0052）：发布级升级——组照「山径八帧」members 删到剩
 *    1 张后再发布：上一版已公开的该作品被升级成逐件阻塞（真 code 留档进
 *    publish-record.json 的 blocking[]/excluded[]、不进本次产物），其余内容照常；
 *    升级是 warning，发布面板预检不拦。必须留在本文件内：它依赖前面用例完成过
 *    一次发布（上一版记录是「曾公开」事实的唯一来源），顺序耦合是显式接受的。
 *
 * 用例在**单 worker 内按声明顺序跑**（共享同一份夹具项目，状态会累积）：
 * 发布在前、换版在中（改 `site.preset` 不影响后续构建/发布的正确性）、
 * 模块编排改了首页内容，随后的导入再建两件作品——后面的用例不断言会被
 * 前面用例改变的计数（除素材总数在导入前断言）。
 *
 * 令牌：服务把 `{ port, token }` 写在 `<项目>/.studio/session.json`；界面从
 * `sessionStorage['psb.studio.token']` 读（client.ts），所以在导航前注入。
 * 界面反代也会补同一枚令牌，注入是为了让「浏览器直连 API」这条路径也被覆盖。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { inflateRawSync } from 'node:zlib';

import { expect, test, type Locator, type Page, type Response } from '@playwright/test';

const PROJECT_DIR = join(process.cwd(), 'tests', '.tmp', 'e2e-studio');
const IMPORT_SOURCE_DIR = join(process.cwd(), 'tests', '.tmp', 'e2e-import-src');
const IMPORT_SUMMARY_SOURCE_DIR = join(process.cwd(), 'tests', '.tmp', 'e2e-import-summary-src');

function readToken(): string {
  const raw = readFileSync(join(PROJECT_DIR, '.studio', 'session.json'), 'utf8');
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as { token?: unknown }).token !== 'string'
  ) {
    throw new Error(`session.json 形状不对：${raw}`);
  }
  return (parsed as { token: string }).token;
}

/**
 * 零依赖解 zip（ADR-0050 e2e 断言用；zip.ts 只产出「仅存储 / deflate」子集，
 * 不引第三方解压包）。EOCD → 中央目录（名字 / method / 压缩大小 / 局部头偏移）→
 * 局部头跳过名字与 extra 取数据：method 0 原样、method 8 用 Node 内置
 * zlib.inflateRawSync。名字保持 zip 内的 posix 形式。
 */
function unzipEntries(zip: Buffer): Map<string, Buffer> {
  const scanFloor = Math.max(0, zip.length - 22 - 0xffff);
  let eocd = -1;
  for (let i = zip.length - 22; i >= scanFloor; i -= 1) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error('zip: EOCD not found');
  }
  const count = zip.readUInt16LE(eocd + 10);
  const entries = new Map<string, Buffer>();
  let cursor = zip.readUInt32LE(eocd + 16);
  for (let n = 0; n < count; n += 1) {
    if (zip.readUInt32LE(cursor) !== 0x02014b50) {
      throw new Error('zip: bad central directory');
    }
    const method = zip.readUInt16LE(cursor + 10);
    const compressedSize = zip.readUInt32LE(cursor + 20);
    const nameLen = zip.readUInt16LE(cursor + 28);
    const extraLen = zip.readUInt16LE(cursor + 30);
    const commentLen = zip.readUInt16LE(cursor + 32);
    const localOffset = zip.readUInt32LE(cursor + 42);
    const name = zip.toString('utf8', cursor + 46, cursor + 46 + nameLen);
    const localNameLen = zip.readUInt16LE(localOffset + 26);
    const localExtraLen = zip.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    const raw = zip.subarray(dataStart, dataStart + compressedSize);
    entries.set(name, method === 0 ? Buffer.from(raw) : inflateRawSync(raw));
    cursor += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

/**
 * 等版式卡的初始加载彻底结束，再与版式 radio / 「预览变更」交互（2026-10-24 全量
 * e2e 修复：B1 S4 预检用例在多 worker 并发下 180s 超时）。
 *
 * 根因：`TemplateSwapCard` 挂载时的 `reload()` 在 React StrictMode（开发模式
 * effects 双跑，`main.tsx`）下拉**两次** `GET /api/templates`，每条响应落地都会
 * 把选中重置回当前预设（`setSelected(result.value.current)`）。全量并发（多
 * worker + 换模板夹具的双构建抢同一台 API 单进程）时第二条响应会晚到数秒：
 * 用例夹在两条响应之间点选 radio，晚到的重置把选中清掉，「预览变更」回到
 * disabled，用例卡在按钮 click 上直到 180s 测试超时（error-context 快照即
 * 「radio 聚焦但未选中、按钮 disabled」）。
 *
 * 口径：`trackTemplateListResponses` 必须在 `goto` 之前调用（收集器要先于请求
 * 挂上）；返回的 settle 函数等 ≥2 条 `/api/templates` 响应落地——此后没有第三次
 * reload 来源，选中不再被清。`selectTemplateAndPreview` 把 check + 预览 click 包
 * 进 `toPass` 重试，吸收「响应已落地、状态尚未应用」的最后几毫秒。
 */
function trackTemplateListResponses(page: Page): () => Promise<void> {
  const responses: Response[] = [];
  page.on('response', (response) => {
    try {
      if (new URL(response.url()).pathname === '/api/templates') {
        responses.push(response);
      }
    } catch {
      // URL 解析失败不可能是模板清单，忽略。
    }
  });
  return () => expect.poll(() => responses.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(2);
}

/** 选一个版式 radio 并打开「预览变更」弹层；容忍初始加载的最后一次选中重置。 */
async function selectTemplateAndPreview(page: Page, radio: Locator): Promise<void> {
  const previewButton = page.getByTestId('template-preview-button');
  await expect(async () => {
    await radio.check({ force: true });
    await previewButton.click({ timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

test('打开项目 → 作品列表 5 件 → 构建预览后 iframe 有内容', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');

  // 壳：导航是带 aria-label 的列表（StudioApp.NavList）；阶段 4 U1 收拢为 7 个主入口（router.ts ROUTE_ORDER）。
  const nav = page.getByRole('list', { name: '工作台导航' });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link')).toHaveCount(7);

  // 作品：夹具 typical 有 5 件；数量文案由 state 聚合，能出现说明读盘链路通了。
  await nav.getByRole('link', { name: '照片与作品', exact: true }).click();
  await expect(page.getByRole('heading', { name: '作品' })).toBeVisible();
  await expect(page.getByText('共 5 件')).toBeVisible();

  // 预览：构建是异步任务，未接事件流（PreviewPage 注释），靠「刷新」重新探测。
  await nav.getByRole('link', { name: '发布', exact: true }).click();
  await page.getByRole('button', { name: '构建预览' }).click();

  const frame = page.locator('iframe');
  await expect(async () => {
    if ((await frame.count()) === 0) {
      await page.getByRole('button', { name: '刷新', exact: true }).click();
    }
    await expect(frame.first()).toBeVisible({ timeout: 1_000 });
  }).toPass({ timeout: 120_000, intervals: [1_000] });

  await expect(frame.first()).toHaveAttribute('src', /\/api\/preview\/zh-CN\//);

  // iframe 里是站点的真页面：<title> 来自模板渲染，不是空壳。
  await expect
    .poll(
      async () => {
        const handle = await frame.first().elementHandle();
        const child = await handle?.contentFrame();
        if (child === null || child === undefined) {
          return '';
        }
        try {
          return await child.title();
        } catch {
          return '';
        }
      },
      { timeout: 60_000, intervals: [500] },
    )
    .not.toBe('');
});

test('素材库：夹具 11 份素材 → 点开「山径 01」看到组照引用（Wave 4 S6-a）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });

  // 素材库：列表来自 /api/state 的 assets 投影，夹具 assets.json 有 11 份。
  await nav.getByRole('link', { name: '照片与作品', exact: true }).click();
  await page.locator('[data-psb="media-tab-library"]').click();
  await expect(page.getByRole('heading', { name: '素材库' })).toBeVisible();
  await expect(page.getByText('共 11 份素材')).toBeVisible();

  // 点开被组照引用的素材：先出灯箱；Esc 关掉后焦点回卡片，详情侧栏给出尺寸、
  // 指纹与引用信息（B1 S2 起卡片点击同时打开灯箱与详情）。
  const opener = page.getByRole('button', { name: '查看「山径 01」大图' });
  await opener.click();
  // Base UI 的 Dialog.Title 会成为可访问名（图片标题），按稳定钩子定位灯箱本身。
  const lightbox = page.locator('[data-psb="lightbox"]');
  await expect(lightbox).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
  await expect(opener).toBeFocused();

  const detail = page.getByRole('complementary', { name: '素材详情' });
  await expect(detail).toBeVisible();
  await expect(detail.getByText('山径 01')).toBeVisible();
  await expect(detail.getByText('被引用', { exact: true })).toBeVisible();
  // usage 反查把 workId 翻成作品标题：夹具 DA001 在组照「山径八帧」的 members 里。
  await expect(detail.getByText('山径八帧')).toBeVisible();
});

test('素材库：勾选两张 → 灯箱 ←/→/Esc 计数与焦点归还（B1 S2）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '照片与作品', exact: true }).click();
  await page.locator('[data-psb="media-tab-library"]').click();
  await expect(page.getByText('共 11 份素材')).toBeVisible();

  // 灯箱：11 张图按网格顺序排列，首尾循环由 ArrowLeft / ArrowRight 驱动。
  const opener = page.getByRole('button', { name: '查看「山径 01」大图' });
  await opener.click();
  // Base UI 的 Dialog.Title 会成为可访问名（图片标题），按稳定钩子定位灯箱本身。
  const lightbox = page.locator('[data-psb="lightbox"]');
  const counter = page.locator('[data-psb="lightbox-counter"]');
  await expect(lightbox).toBeVisible();
  await expect(counter).toHaveText('1 / 11');
  await expect(lightbox.getByRole('heading', { name: '山径 01' })).toBeVisible();

  await page.keyboard.press('ArrowRight');
  await expect(counter).toHaveText('2 / 11');
  await expect(lightbox.getByRole('heading', { name: '山径 02' })).toBeVisible();

  await page.keyboard.press('ArrowLeft');
  await expect(counter).toHaveText('1 / 11');

  // Esc 关闭后焦点回到打开它的卡片按钮。
  await page.keyboard.press('Escape');
  await expect(lightbox).toBeHidden();
  await expect(opener).toBeFocused();

  // 勾选与打开分离：勾选框进多选，选中态出金框与角标。
  await page.getByRole('checkbox', { name: '选择「山径 01」' }).check();
  await page.getByRole('checkbox', { name: '选择「山径 02」' }).check();
  const selection = page.getByRole('region', { name: '建组照' });
  await expect(selection.getByText('已选 2 张')).toBeVisible();
  await expect(page.locator('[data-psb="asset-card"][data-selected="true"]')).toHaveCount(2);
  await expect(page.getByRole('button', { name: '建组照', exact: true })).toBeEnabled();

  // 收尾清空选择，避免影响后续「建组照」用例的勾选顺序。
  await page.getByRole('button', { name: '取消选择' }).click();
  await expect(selection.getByText('已选 0 张')).toBeVisible();
  await expect(page.getByRole('button', { name: '建组照', exact: true })).toBeDisabled();
});

test('发布：阻断 → 去处理 → 修复 → 重检 → 确认 → 成功；失败保留上次记录（B1 S5）', async ({
  page,
}) => {
  const workFile = join(PROJECT_DIR, 'content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9DW002.md');
  const original = readFileSync(workFile, 'utf8');
  const blockedTitle = '这是一个明显超过二十个字符上限的作品标题用于发布阻断验证';
  writeFileSync(workFile, original.replace('title: 旷野独帧', `title: ${blockedTitle}`), 'utf8');
  try {
    await page.addInitScript((token: string) => {
      window.sessionStorage.setItem('psb.studio.token', token);
    }, readToken());

    await page.goto('/');
    const nav = page.getByRole('list', { name: '工作台导航' });
    await nav.getByRole('link', { name: '发布', exact: true }).click();
    await expect(page.getByRole('heading', { name: '站点预览', exact: true })).toBeVisible();

    // 发布级检查发现超长标题：按钮禁用，阻塞项可直达编辑器。
    const blockers = page.getByTestId('publish-blocking-list');
    await expect(blockers).toBeVisible({ timeout: 120_000 });
    await expect(blockers).toContainText('work.title_too_long');
    await expect(blockers).toContainText(blockedTitle.length.toString());
    await expect(page.getByTestId('publish-button')).toBeDisabled();
    await blockers.getByRole('button', { name: '去处理' }).first().click();

    // 改回合法标题并保存；保存成功后回预览，自检应放行。
    await expect(page.getByRole('heading', { name: '编辑作品' })).toBeVisible();
    await expect(page.locator('#work-editor-title')).toHaveValue(blockedTitle);
    await page.locator('#work-editor-title').fill('旷野独帧');
    await page.locator('[data-psb="save-dock-save"]').click();
    await expect(page.locator('[data-psb="save-dock"]')).toHaveAttribute('data-state', 'saved', {
      timeout: 30_000,
    });

    await nav.getByRole('link', { name: '发布', exact: true }).click();
    await expect(page.getByTestId('publish-precheck')).toContainText('无阻塞结论', {
      timeout: 120_000,
    });
    await expect(page.getByTestId('publish-button')).toBeEnabled();
    await page.getByTestId('publish-recheck').click();
    await expect(page.getByTestId('publish-precheck')).toContainText('无阻塞结论');

    // 发布前确认：站点名 / 输出目录 / 覆盖哪次发布 / 不可撤回。
    await page.getByTestId('publish-button').click();
    const dialog = page.locator('[data-psb="confirm-dialog"]');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('典型样本');
    await expect(dialog).toContainText('dist/zh-CN/');
    await expect(dialog).toContainText('首次发布');
    await expect(dialog).toContainText('不能从界面撤回');
    await dialog.locator('[data-psb="confirm-dialog-confirm"]').click();

    // 成功卡就地显示；记录刷新后卡里补出 publishId（成功态不重复记录块）。
    const success = page.getByTestId('publish-success');
    await expect(success).toBeVisible({ timeout: 120_000 });
    const publishIdCell = success.locator('dd code').first();
    await expect(publishIdCell).toBeVisible({ timeout: 30_000 });
    const publishId = (await publishIdCell.textContent()) ?? '';
    expect(publishId.length).toBeGreaterThan(0);

    // 失败分支：POST 失败不抹掉上一次成功记录。
    await page.route('**/api/publish', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ ok: false, errorKind: 'internal' }),
      }),
    );
    await page.getByTestId('publish-button').click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('覆盖的发布');
    await dialog.locator('[data-psb="confirm-dialog-confirm"]').click();
    const failure = page.getByTestId('publish-failure');
    await expect(failure).toBeVisible({ timeout: 30_000 });
    await expect(failure).toContainText('程序内部错误');
    await expect(page.getByTestId('publish-record')).toContainText(publishId);
  } finally {
    writeFileSync(workFile, original, 'utf8');
  }
});

test('发布后 dist/<locale>/publish-record.json 存在且字段齐全（Wave 5 S6-4）', () => {
  // 上一条用例已完成发布；这里只做文件断言（§10 七字段，抽样锚点字段）。
  const file = join(PROJECT_DIR, 'dist', 'zh-CN', 'publish-record.json');
  expect(existsSync(file)).toBe(true);
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
  expect(typeof (raw as { publishId?: unknown }).publishId).toBe('string');
  expect(typeof (raw as { buildId?: unknown }).buildId).toBe('string');
  expect((raw as { previousPublishId?: unknown }).previousPublishId).toBeNull();
  expect(Array.isArray((raw as { blocking?: unknown }).blocking)).toBe(true);
  expect(Array.isArray((raw as { excluded?: unknown }).excluded)).toBe(true);
  expect(typeof (raw as { manifestDigest?: unknown }).manifestDigest).toBe('string');
});

test('发布级升级：组照删到剩 1 张 → 再发布 → 阻塞留档、其余照常（ADR-0052 / 收口批 S3）', async ({
  page,
}) => {
  const workFile = join(PROJECT_DIR, 'content', 'works', '01JD8Q2W3X4Y5Z6A7B8C9DW001.md');
  const original = readFileSync(workFile, 'utf8');
  // 山径八帧 8 张 → 剩 1 张：只动 members（封面与现场备注都指 DA001，不用改）。
  const shrunk = original.replace(
    /members:\r?\n(?: {2}- 01JD8Q2W3X4Y5Z6A7B8C9DA00\d\r?\n)+/,
    'members:\n  - 01JD8Q2W3X4Y5Z6A7B8C9DA001\n',
  );
  expect(shrunk).not.toBe(original);
  writeFileSync(workFile, shrunk, 'utf8');
  try {
    await page.addInitScript((token: string) => {
      window.sessionStorage.setItem('psb.studio.token', token);
    }, readToken());

    await page.goto('/');
    const nav = page.getByRole('list', { name: '工作台导航' });
    await nav.getByRole('link', { name: '发布', exact: true }).click();

    // 升级是 warning：预检不拦（逐件阻塞、其余照常），发布按钮可点。
    await expect(page.getByTestId('publish-precheck')).toContainText('无阻塞结论', {
      timeout: 120_000,
    });
    await expect(page.getByTestId('publish-button')).toBeEnabled();
    await page.getByTestId('publish-button').click();
    const dialog = page.locator('[data-psb="confirm-dialog"]');
    await expect(dialog).toBeVisible();
    await dialog.locator('[data-psb="confirm-dialog-confirm"]').click();
    await expect(page.getByTestId('publish-success')).toBeVisible({ timeout: 120_000 });

    // 留档：W001（上一版已公开、现在只剩 1 张）被升级，真 code 落 blocking[] 与 excluded[]；
    // W005 在上一版就以单成员公开、现在仍是单成员，同样升级——留档里恰好这两件。
    const record = JSON.parse(
      readFileSync(join(PROJECT_DIR, 'dist', 'zh-CN', 'publish-record.json'), 'utf8'),
    ) as {
      previousPublishId: string | null;
      blocking: {
        code: string;
        pageId: string;
        target: string;
        decision: string;
        origin: string;
      }[];
      excluded: { kind: string; id: string; code: string }[];
    };
    expect(record.previousPublishId).not.toBeNull();
    const upgradeCode = 'work.series_single_member';
    // origin 随 ADR-0054（R2-2）进入留档：升级条目一律 'rule'（excluded[] 不带 origin）。
    expect(record.blocking).toEqual([
      {
        code: upgradeCode,
        pageId: '01JD8Q2W3X4Y5Z6A7B8C9DW001',
        target: 'work',
        decision: 'exclude',
        origin: 'rule',
      },
      {
        code: upgradeCode,
        pageId: '01JD8Q2W3X4Y5Z6A7B8C9DW005',
        target: 'work',
        decision: 'exclude',
        origin: 'rule',
      },
    ]);
    expect(record.excluded).toEqual([
      { kind: 'work', id: '01JD8Q2W3X4Y5Z6A7B8C9DW001', code: upgradeCode },
      { kind: 'work', id: '01JD8Q2W3X4Y5Z6A7B8C9DW005', code: upgradeCode },
    ]);

    // 其余内容照常进产物：首页与三件单图作品详情页在，两件升级作品详情页不在。
    const manifest = JSON.parse(
      readFileSync(join(PROJECT_DIR, 'dist', 'zh-CN', 'site-manifest.json'), 'utf8'),
    ) as { pages: { id: string }[]; inputCounts: { works: number } };
    const pageIds = manifest.pages.map((entry) => entry.id);
    expect(pageIds).not.toContain('01JD8Q2W3X4Y5Z6A7B8C9DW001');
    expect(pageIds).not.toContain('01JD8Q2W3X4Y5Z6A7B8C9DW005');
    for (const kept of [
      '01JD8Q2W3X4Y5Z6A7B8C9DP001',
      '01JD8Q2W3X4Y5Z6A7B8C9DW002',
      '01JD8Q2W3X4Y5Z6A7B8C9DW003',
      '01JD8Q2W3X4Y5Z6A7B8C9DW004',
    ]) {
      expect(pageIds).toContain(kept);
    }
    expect(manifest.inputCounts.works).toBe(3);
  } finally {
    writeFileSync(workFile, original, 'utf8');
  }
});

test('导出 zip：预览构建 → 点「导出 zip」→ exports/ 落 zip，解压含 index.html（ADR-0050）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '发布', exact: true }).click();

  // dist/ 存在是导出的前置（precondition / dist-missing）：先构建一次预览，
  // 状态行给出「构建完成」（build done + probe ready 的合并口径）。
  await page.getByRole('button', { name: '构建预览' }).click();
  await expect(page.locator('.psb-preview-status')).toContainText('构建完成', {
    timeout: 120_000,
  });

  // 点导出：抓 /api/export 的信封拿绝对路径（同步直回，没有 taskId / SSE）。
  const exportResponse = page.waitForResponse('**/api/export');
  await page.locator('[data-psb="export-zip"]').click();
  const envelope = (await (await exportResponse).json()) as {
    ok: boolean;
    value?: { out: string; files: number; bytes: number };
  };
  expect(envelope.ok).toBe(true);
  const out = envelope.value?.out ?? '';
  expect(out.endsWith('.zip')).toBe(true);
  expect(existsSync(out)).toBe(true);

  // toast「已导出到 <文件名>」；浏览器模式（Playwright 无壳桥）「在文件夹中显示」不渲染。
  const toast = page.locator('[data-psb="toast"]');
  await expect(toast).toContainText(`已导出到 ${basename(out)}`);
  await expect(toast).toBeHidden({ timeout: 6_000 });
  await expect(page.locator('[data-psb="export-reveal"]')).toHaveCount(0);

  // zip 内容与 dist/ 布局一致、posix 名（export.ts 的 walk 逐字拼 `/`）：
  // 正式产物与预览构建两个前缀都该有 index.html（本用例构建过预览、前面用例发布过）。
  const entries = unzipEntries(readFileSync(out));
  expect(entries.has('zh-CN/index.html')).toBe(true);
  expect(entries.has('.preview/zh-CN/index.html')).toBe(true);
  expect(entries.get('zh-CN/index.html')?.toString('utf8')).toContain('<html');
});

test('模板换版：选预设 → 四块变更预览 → 确认 → 提示需要重新构建（Wave 5 S6-5 / B1 S4）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  const templateListSettled = trackTemplateListResponses(page);
  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '设置', exact: true }).click();

  // 版式卡片：内置三个预设（B2 T2 起）+ 当前用户模板；选「编辑黑金」，先看变更预览。
  // 单选输入是视觉隐藏的（卡片整体可点），直接 check() 会卡在 actionability。
  const radio = page.getByRole('radio', { name: /编辑黑金/ });
  await expect(radio).toBeAttached();
  await templateListSettled(); // StrictMode 双拉取落地后再交互，防晚到的选中重置
  await selectTemplateAndPreview(page, radio);

  const dialog = page.locator('[data-psb="confirm-dialog"]');
  await expect(dialog).toBeVisible();
  for (const block of ['compatibility', 'retention', 'schematic', 'impact']) {
    await expect(page.getByTestId(`swap-block-${block}`)).toBeVisible();
  }
  // 预检读接口是异步的：等兼容性结论落地再点确认。
  await expect(page.getByTestId('swap-block-compatibility')).not.toContainText('正在读取');
  const confirm = page.getByRole('button', { name: '确认更换' });
  await expect(confirm).toBeEnabled();
  await confirm.click();

  const done = page.getByTestId('template-swap-done');
  await expect(done).toBeVisible({ timeout: 30_000 });
  // 不自动构建的口径在界面上可读：提示「需要重新构建」。
  await expect(done).toContainText('需要重新构建');
});

test('页面模块：下移首个模块 → 保存 → 刷新回显新顺序（Wave 5 S6-6；W12 S3 换三栏外壳后同步）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  // 首页（DP001）有三个模块：目录 → 章节 → 展列。
  await page.getByRole('link', { name: '首页' }).click();

  // 结构栏的模块列表（W12 S3：中栏变成卡片画布，点选与上移/下移按钮留在结构栏）。
  const list = page.getByTestId('page-modules-list');
  const rows = list.locator(':scope > li');
  await expect(list).toBeVisible();
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText('目录');

  // 下移第一个模块；章节此时排到第 0 位。选中它（检查器才显示字段编辑），
  // 顺手改标题（Wave 9 S3 字段编辑），顺序与字段一起走同一笔保存。
  // exact：模块编辑器里 catalog 条目的移动按钮也带「下移 N」。
  await rows.first().getByRole('button', { name: '下移', exact: true }).click();
  await page.getByTestId('module-0-select').click();
  const sectionTitle = page.getByTestId('module-0-title');
  await expect(sectionTitle).toHaveValue('近作');
  await sectionTitle.fill('近作（改）');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存。')).toBeVisible({ timeout: 30_000 });

  // 刷新后从服务重新读：顺序真的变了（章节排到最前），改过的字段也还在。
  await page.reload();
  const reloaded = page.getByTestId('page-modules-list');
  const reloadedRows = reloaded.locator(':scope > li');
  await expect(reloadedRows.first()).toContainText('章节');
  await expect(reloadedRows).toHaveCount(3);
  await page.getByTestId('module-0-select').click();
  await expect(page.getByTestId('module-0-title')).toHaveValue('近作（改）');
});

test('搭建器：添加两个模块 → 键盘下移目录 → catalog 目标仍指向正确章节（Wave 12 S3）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  await page.getByRole('link', { name: '首页' }).click();

  // 前序用例把目录下移过一位：此时首页是 [章节（近作改）, 目录, 展列]，
  // 目录的条目目标仍指「近作」章节（保存后的真实下标）。
  const list = page.getByTestId('page-modules-list');
  const rows = list.locator(':scope > li');
  await expect(rows).toHaveCount(3);

  // 添加两个模块（面板三选一 → 确认 → 新模块自动选中）：无选中时插到末尾。
  for (const kind of ['section', 'gallery']) {
    await page.getByTestId('builder-add-module').click();
    const dialog = page.locator('[data-psb="side-dialog"]');
    await expect(dialog).toBeVisible();
    await page.getByTestId(`builder-add-kind-${kind}`).click();
    await page.getByTestId('builder-add-confirm').click();
  }
  await expect(rows).toHaveCount(5);

  // 键盘路径：聚焦「目录」行的下移按钮回车，把它一路移到末尾（跨多位移动，
  // 每次断言目录行真的落到了下一位，消化行序刷新）。
  for (let guard = 0; guard < 5; guard += 1) {
    const catalogIndex = await rows.evaluateAll((nodes) =>
      nodes.findIndex((node) => node.textContent?.includes('目录')),
    );
    const lastIndex = (await rows.count()) - 1;
    if (catalogIndex === -1 || catalogIndex === lastIndex) {
      break;
    }
    const moveDown = rows.nth(catalogIndex).getByRole('button', { name: '下移', exact: true });
    await moveDown.focus();
    await page.keyboard.press('Enter');
    await expect(rows.nth(catalogIndex + 1)).toContainText('目录');
  }
  await expect(rows.last()).toContainText('目录');

  // 保存后重读：目录条目的章节目标仍指向「近作」那一章（不是错位的下标）。
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存。')).toBeVisible({ timeout: 30_000 });
  await page.reload();
  const reloadedRows = page.getByTestId('page-modules-list').locator(':scope > li');
  await expect(reloadedRows).toHaveCount(5);
  await expect(reloadedRows.last()).toContainText('目录');
  await page.getByTestId('module-4-select').click();
  const targetSelect = page.getByTestId('module-4-entry-0-target-section');
  await expect(targetSelect).toBeVisible();
  await expect(targetSelect).not.toBeDisabled();
  await expect(targetSelect).toHaveValue('0');
  await expect(page.getByTestId('module-4-entry-0-section-option-0')).toContainText('近作');
  // 目标有效：保存不被拦。
  await expect(page.getByTestId('page-save-blocked')).toHaveCount(0);
});

test('搭建器：点卡片选中 → Esc 取消选中 → 检查器回页面设置（Wave 12 S3-R1）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  await page.getByRole('link', { name: '首页' }).click();
  const rows = page.getByTestId('page-modules-list').locator(':scope > li');
  await expect(rows.first()).toBeVisible();

  // 点第 2 个卡片选中（夹具第 2 个模块恒为 section / gallery，有标题字段；
  // 第 1 个在新夹具里是目录，检查器没有标题输入框）：Esc 是 document 级
  //（焦点在哪都收得到）。
  await page.getByTestId('module-1-select').click();
  await expect(page.getByTestId('module-1-title')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('module-1-title')).toHaveCount(0);
  await expect(page.locator('[data-psb="builder-page-settings"]')).toBeVisible();
});

test('搭建器窄屏：1120×900 结构栏/检查器降抽屉 → 开抽屉选模块 → 关闭（Wave 13 S1）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.setViewportSize({ width: 1120, height: 900 });
  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  await page.getByRole('link', { name: '首页' }).click();
  // 窄屏（<1200px）：三栏里的结构栏与检查器退场，画布常驻占满。
  await expect(page.locator('[data-psb="builder-grid"]')).toHaveAttribute('data-narrow', 'true');
  await expect(page.locator('[data-psb="builder-canvas"]')).toBeVisible();
  await expect(page.locator('[data-psb="builder-structure"]')).toHaveCount(0);
  await expect(page.locator('[data-psb="builder-settings"]')).toHaveCount(0);

  // 结构抽屉：入口按钮打开，模块行可选（点击 = 选中模块，不改数据）。
  await page.getByTestId('builder-open-structure').click();
  const structureDrawer = page.locator('[data-psb="builder-structure-drawer"]');
  await expect(structureDrawer).toBeVisible();
  const railRows = structureDrawer.getByTestId('page-modules-list').locator(':scope > li');
  await expect(railRows.first()).toBeVisible();
  await railRows.first().locator('[data-testid="module-0-select"]').click();
  await page.keyboard.press('Escape');
  await expect(structureDrawer).toHaveCount(0);
  // 焦点还给入口按钮；选中的模块在画布上保持高亮（Esc 先被抽屉消费，不取消选中）。
  await expect(page.getByTestId('builder-card-0')).toHaveAttribute('aria-current', 'true');
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? ''))
    .toBe('builder-open-structure');

  // 检查器抽屉：选中模块后标题是「模块字段」（取抽屉自己的标题元素，别撞
  // 检查器面板内部的小节标题）。
  await page.getByTestId('builder-open-inspector').click();
  const inspectorDrawer = page.locator('[data-psb="builder-inspector-drawer"]');
  await expect(inspectorDrawer).toBeVisible();
  await expect(inspectorDrawer.locator('.psb-side-dialog-title')).toHaveText('模块字段');
  await page.keyboard.press('Escape');
  await expect(inspectorDrawer).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? ''))
    .toBe('builder-open-inspector');
});

test('搭建器窄屏键盘走查：Tab 到入口 → Enter 开抽屉 → 焦点入抽屉 → Esc 还原（Wave 13 S1）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.setViewportSize({ width: 1120, height: 900 });
  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  await page.getByRole('link', { name: '首页' }).click();
  await expect(page.locator('[data-psb="builder-grid"]')).toHaveAttribute('data-narrow', 'true');

  // 顶栏「编辑」分段按钮 → Tab 两次到结构入口（分段控件内部「编辑→预览」
  // 各占一站，第二站才是入口按钮）。
  await page.getByRole('button', { name: '编辑' }).click();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '预览' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByTestId('builder-open-structure')).toBeFocused();
  await page.keyboard.press('Enter');
  const structureDrawer = page.locator('[data-psb="builder-structure-drawer"]');
  await expect(structureDrawer).toBeVisible();
  // 焦点落入抽屉（Base UI 开抽屉把焦点交给第一个可聚焦元素——头部关闭按钮）。
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.activeElement !== null &&
          document.activeElement.closest('[data-psb="builder-structure-drawer"]') !== null,
      ),
    )
    .toBe(true);
  await page.keyboard.press('Escape');
  await expect(structureDrawer).toHaveCount(0);
  // 焦点还原到触发器（SideDialog 的 Base UI 归还链路）。
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid') ?? ''))
    .toBe('builder-open-structure');
});

test('搭建器：确认添加与菜单复制后焦点落检查器字段（Wave 12 S3-R1）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  await page.getByRole('link', { name: '首页' }).click();
  const rows = page.getByTestId('page-modules-list').locator(':scope > li');
  await expect(rows.first()).toBeVisible();
  const before = await rows.count();

  // 确认添加：等 SideDialog 关闭完成（Base UI 先把焦点还原到触发器），焦点最终
  // 落在检查器新模块的标题输入框。
  await page.getByTestId('builder-add-module').click();
  const dialog = page.locator('[data-psb="side-dialog"]');
  await expect(dialog).toBeVisible();
  await page.getByTestId('builder-add-kind-section').click();
  await page.getByTestId('builder-add-confirm').click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.id ?? ''), { timeout: 10_000 })
    .toBe(`module-${String(before)}-title`);

  // 复制路径：键盘开卡片菜单 → 高亮「复制」→ Enter，焦点落到副本的标题输入框。
  await page.getByTestId(`builder-card-${String(before)}-menu`).focus();
  await page.keyboard.press('Enter');
  const popup = page.locator('.psb-row-menu-list');
  await expect(popup).toBeVisible();
  await expect(async () => {
    await page.keyboard.press('ArrowDown');
    await expect(
      popup.locator(`[data-psb="module-${String(before)}-duplicate"][data-highlighted]`),
    ).toHaveCount(1, { timeout: 200 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press('Enter');
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.id ?? ''), { timeout: 10_000 })
    .toBe(`module-${String(before + 1)}-title`);
});

test('搭建器取材器：Drawer 选 3 张作品 → 保存 → 预览出现 3 张（Wave 12 S4）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  // 等列表落地：项目已被界面自动打开，写路由才有前提。
  await expect(page.getByRole('heading', { name: '页面', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '首页' })).toBeVisible();

  // 建一个独立页面承载本用例（不与首页模块编排用例互相踩）：走创建路由，
  // 令牌从 sessionStorage 取（与 client.ts 同一来源）。
  const created = await page.evaluate(async () => {
    const token = window.sessionStorage.getItem('psb.studio.token') ?? '';
    const response = await fetch('/api/content/page', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-psb-token': token },
      body: JSON.stringify({ kind: 'gallery', title: '取材验收', address: 'qucai-verify' }),
    });
    return {
      status: response.status,
      body: (await response.json()) as { ok: boolean; value?: { id: string } },
    };
  });
  expect(created.body.ok).toBe(true);
  const pageId = created.body.value?.id ?? '';
  expect(pageId.startsWith('fail:'), `建页结果：${pageId}`).toBe(false);
  expect(pageId).not.toBe('');

  await page.goto(`#/pages/${pageId}`);
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();

  // 加一个展列模块（默认 fixed 空取材），从取材器选 3 张作品。
  await page.getByTestId('builder-add-module').click();
  const dialog = page.locator('[data-psb="side-dialog"]');
  await expect(dialog).toBeVisible();
  await page.getByTestId('builder-add-kind-gallery').click();
  await page.getByTestId('builder-add-confirm').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('module-0-fixed-list')).toBeAttached();

  await page.getByTestId('module-0-fixed-add').click();
  const picker = page.locator('[data-psb="work-picker"]');
  await expect(picker).toBeVisible();
  const items = picker.locator('.psb-picker-item:not([data-in-list="true"])');
  await expect(items.nth(2)).toBeVisible();
  await items.nth(0).click();
  await items.nth(1).click();
  await items.nth(2).click();
  await expect(page.getByTestId('picker-work-count')).toContainText('已选 3 件');
  await page.getByTestId('picker-confirm').click();
  await expect(page.locator('[data-psb="work-picker"]')).toHaveCount(0);
  await expect(page.getByTestId('module-0-fixed-list').locator(':scope > li')).toHaveCount(3);

  // 保存 → 预览页构建 → iframe 指到本页地址，页面里出现 3 张图。
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存。')).toBeVisible({ timeout: 30_000 });

  await page
    .getByRole('list', { name: '工作台导航' })
    .getByRole('link', { name: '发布', exact: true })
    .click();
  await page.getByRole('button', { name: '构建预览' }).click();
  await expect(page.locator('.psb-preview-status')).toContainText('构建完成', {
    timeout: 120_000,
  });

  // 预览 iframe 与站点同源：在框架内部导航到本页地址（React 掌管 iframe 的 src
  // 属性，从外面改会被重渲染改回首页；框架内 location 导航不受影响）。导航后
  // 旧文档句柄分离，轮询里每次重新解析 frame。
  const firstHandle = await page.locator('[data-psb="preview-frame"]').elementHandle();
  const firstFrame = firstHandle === null ? null : await firstHandle.contentFrame();
  expect(firstFrame).not.toBeNull();
  await firstFrame?.evaluate(() => {
    window.location.href = '/api/preview/zh-CN/qucai-verify/';
  });
  await expect
    .poll(
      async () => {
        const iframeHandle = await page.locator('[data-psb="preview-frame"]').elementHandle();
        const previewFrame = iframeHandle === null ? null : await iframeHandle.contentFrame();
        if (previewFrame === null) {
          return '';
        }
        try {
          // <title> 是 site-runtime 恒定渲染的（不随模板的 hero 版式变化）；
          // 模板渲作品图是 role="img" 的背景图元素（data-asset-id），不是 <img>。
          const [title, images] = await previewFrame.evaluate(() => [
            document.title,
            document.querySelectorAll('[data-asset-id]').length,
          ]);
          const ready = title.includes('取材验收') && images >= 3;
          return ready ? 'ready' : `pending:${title}:${images}`;
        } catch {
          return '';
        }
      },
      { timeout: 30_000 },
    )
    .toBe('ready');
});

test('搭建器保存与预览循环：脏横幅 → 保存后自动构建 → 预览里标题变化（Wave 12 S5）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  await expect(page.getByRole('link', { name: '首页' })).toBeVisible();

  // 独立页面承载本用例：custom 页（有 hero 标题的版式）。
  const created = await page.evaluate(async () => {
    const token = window.sessionStorage.getItem('psb.studio.token') ?? '';
    const response = await fetch('/api/content/page', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-psb-token': token },
      body: JSON.stringify({ kind: 'custom', title: '预览循环', address: 'preview-loop' }),
    });
    return (await response.json()) as { ok: boolean; value?: { id: string } };
  });
  expect(created.ok).toBe(true);
  const pageId = created.value?.id ?? '';
  expect(pageId.startsWith('fail:'), `建页结果：${pageId}`).toBe(false);
  expect(pageId).not.toBe('');

  await page.goto(`#/pages/${pageId}`);
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();

  // 加展列模块、填模块标题（模块改动即脏），先保存一次（此时还没有预览产物，
  // 不触发自动构建）。
  await page.getByTestId('builder-add-module').click();
  const dialog = page.locator('[data-psb="side-dialog"]');
  await expect(dialog).toBeVisible();
  await page.getByTestId('builder-add-kind-gallery').click();
  await page.getByTestId('builder-add-confirm').click();
  await expect(dialog).toHaveCount(0);
  await page.getByTestId('module-0-title').fill('看板');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存。')).toBeVisible({ timeout: 30_000 });

  // 手动构建一次预览：之后保存时预览才是「过期」状态，自动构建才触发。
  await nav.getByRole('link', { name: '发布', exact: true }).click();
  await page.getByRole('button', { name: '构建预览' }).click();
  await expect(page.locator('.psb-preview-status')).toContainText('构建完成', {
    timeout: 120_000,
  });

  await page.goto(`#/pages/${pageId}`);
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();

  // 改页面标题 → 不保存直接切预览：脏横幅出现；回编辑保存 → 自动构建跑起来
  //（「正在生成预览…」出现再消失），完成后预览里标题是新值。
  await page.locator('#page-editor-title').fill('预览循环（改）');
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect(page.getByTestId('builder-preview-dirty')).toBeVisible();
  await page.getByRole('button', { name: '编辑', exact: true }).click();

  const buildRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/build') {
      buildRequests.push(request.method());
    }
  });
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存。')).toBeVisible({ timeout: 30_000 });
  // 保存后恰好自动补一次构建（小项目构建秒级完成，「正在生成预览…」一闪而过，
  // 稳定断言是「发出一次 /api/build」+ 完成后徽章转「已是保存后的内容」；
  // 生成中提示行的渲染归单测）。
  await expect.poll(() => buildRequests.length, { timeout: 30_000 }).toBe(1);

  // 预览模式：自动构建完成后徽章转「已是保存后的内容」，iframe 指向本页地址，
  // 标题已是保存后的新值。
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await expect(page.locator('[data-testid="builder-preview-meta"] .psb-badge')).toHaveText(
    '预览已是保存后的内容',
    { timeout: 120_000 },
  );
  await expect
    .poll(
      async () => {
        const iframeHandle = await page.locator('[data-psb="preview-frame"]').elementHandle();
        const previewFrame = iframeHandle === null ? null : await iframeHandle.contentFrame();
        if (previewFrame === null) {
          return '';
        }
        try {
          return await previewFrame.evaluate(() => document.title);
        } catch {
          return '';
        }
      },
      { timeout: 30_000 },
    )
    .toContain('预览循环（改）');

  // Esc 退出预览回编辑（任务书 §2.11）。
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();
});

test('素材库过滤：类型选 video → 共 0 份；选回 image → 共 11 份（Wave 5 S6-7）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '照片与作品', exact: true }).click();
  await page.locator('[data-psb="media-tab-library"]').click();
  await expect(page.getByText('共 11 份素材')).toBeVisible();

  // 夹具 11 份全是 PNG：video 桶为空、image 桶为全量——过滤在服务端按 mime 生效。
  const filter = page.getByRole('combobox', { name: '类型' });
  await filter.selectOption('video');
  await expect(page.getByText('共 0 份素材')).toBeVisible();
  await filter.selectOption('image');
  await expect(page.getByText('共 11 份素材')).toBeVisible();
});

test('建组照：素材库勾选两张 → 建组照 → 跳转组照编辑（Wave 5 S6-8）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '照片与作品', exact: true }).click();
  await page.locator('[data-psb="media-tab-library"]').click();

  // 勾选顺序 = members 顺序（先选的排前面）；勾选后出现「建组照」操作条。
  await page.getByRole('checkbox', { name: '选择「山径 01」' }).check();
  await page.getByRole('checkbox', { name: '选择「山径 02」' }).check();
  await page.getByRole('button', { name: '建组照', exact: true }).click();

  // 成功后跳到组照编辑页：成员数「共 2 张」可读。
  await expect(page.getByRole('heading', { name: '编辑组照' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText('共 2 张')).toBeVisible();
});

test('建合集：填名称 → 建合集 → 树上出现新节点（Wave 5 S6-9）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '合集管理', exact: true }).click();

  await page.getByRole('textbox', { name: '名称' }).fill('山野四季');
  await page.getByRole('button', { name: '建合集', exact: true }).click();

  // 合集树刷新后出现新节点。
  const tree = page.getByRole('list', { name: '合集树' });
  await expect(tree).toBeVisible();
  await expect(tree.getByText('山野四季')).toBeVisible({ timeout: 30_000 });
});

test('导入：扫描目录 → 勾选候选 → 应用（建单图作品）（Wave 5 S6-10）', async ({ page }) => {
  // 造两张新图（夹具没有的字节，避免判成重复跳过）：最小合法 PNG 即可被 sharp 解码。
  mkdirSync(IMPORT_SOURCE_DIR, { recursive: true });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  );
  writeFileSync(join(IMPORT_SOURCE_DIR, 'e2e-alpha.png'), png);
  // beta 在 IEND 后补几个字节：解码器忽略尾料，但 sha256 不同——不会被当重复跳过。
  writeFileSync(join(IMPORT_SOURCE_DIR, 'e2e-beta.png'), Buffer.concat([png, Buffer.from('beta')]));

  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '导入照片', exact: true }).click();

  await page.getByRole('textbox', { name: '照片目录' }).fill(IMPORT_SOURCE_DIR);
  await page.getByRole('button', { name: '扫描目录' }).click();
  await expect(page.getByText('目录里共 2 个图片文件，可导入 2 张。')).toBeVisible({
    timeout: 30_000,
  });

  // 勾选两张候选 + 建单图作品，应用后状态行给出计数。
  await page.getByRole('checkbox', { name: 'e2e-alpha.png' }).check();
  await page.getByRole('checkbox', { name: 'e2e-beta.png' }).check();
  await page.getByRole('checkbox', { name: '每张照片建一个单图作品' }).check();
  await page.getByRole('button', { name: '导入所选' }).click();
  await expect(page.getByText('导入完成：新增 2 张，跳过 0 张。')).toBeVisible({
    timeout: 60_000,
  });
});

test('导入：默认全选与建作品 → 应用后停留摘要四计数 + 去预览（B1 S2）', async ({ page }) => {
  // 独立来源目录：与上一条用例字节不同，避免被判成重复而默认不选。
  mkdirSync(IMPORT_SUMMARY_SOURCE_DIR, { recursive: true });
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64',
  );
  writeFileSync(
    join(IMPORT_SUMMARY_SOURCE_DIR, 'e2e-summary-a.png'),
    Buffer.concat([png, Buffer.from('summary-a')]),
  );
  writeFileSync(
    join(IMPORT_SUMMARY_SOURCE_DIR, 'e2e-summary-b.png'),
    Buffer.concat([png, Buffer.from('summary-b')]),
  );

  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '导入照片', exact: true }).click();

  await page.getByRole('textbox', { name: '照片目录' }).fill(IMPORT_SUMMARY_SOURCE_DIR);
  await page.getByRole('button', { name: '扫描目录' }).click();
  await expect(page.getByText('目录里共 2 个图片文件，可导入 2 张。')).toBeVisible({
    timeout: 30_000,
  });

  // 新图默认全选、创建作品默认开；吸底条给出已选计数。
  await expect(page.getByRole('checkbox', { name: 'e2e-summary-a.png' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: 'e2e-summary-b.png' })).toBeChecked();
  await expect(page.getByRole('checkbox', { name: '每张照片建一个单图作品' })).toBeChecked();
  await expect(page.getByText('已选 2 张')).toBeVisible();

  await page.getByRole('button', { name: '导入所选' }).click();
  await expect(page.getByRole('status')).toHaveText('导入完成：新增 2 张，跳过 0 张。', {
    timeout: 60_000,
  });

  // 不自动跳页：摘要留在导入页，四行计数齐全，「去预览」是次按钮。
  await expect(page.getByRole('heading', { name: '导入摘要' })).toBeVisible();
  const rows = page.locator('.psb-import-summary .psb-import-summary-row');
  await expect(rows).toHaveCount(4);
  await expect(rows.nth(0)).toHaveText(/本次处理\s*2/);
  await expect(rows.nth(1)).toHaveText(/新增\s*2/);
  await expect(rows.nth(2)).toHaveText(/跳过\s*0/);
  await expect(rows.nth(3)).toHaveText(/异常\s*0/);
  await expect(page.getByRole('link', { name: '去预览' })).toHaveAttribute('href', '#/preview');

  // 应用后重扫：已导入的两行标「已导入」，勾选清空但摘要不被覆盖。
  await expect(page.locator('.psb-import-dock-count')).toHaveText('已选 0 张', {
    timeout: 30_000,
  });
  await expect(page.locator('[data-psb="import-queue-row"][data-status="done"]')).toHaveCount(2);
  await expect(page.getByRole('status')).toHaveText('导入完成：新增 2 张，跳过 0 张。');
});

test('单图编辑器：改标题 → 保存 → 刷新仍在（B1 S3）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/#/works/01JD8Q2W3X4Y5Z6A7B8C9DW002');
  await expect(page.getByRole('heading', { name: '编辑作品' })).toBeVisible();
  const title = page.getByRole('textbox', { name: '标题' });
  await expect(title).toHaveValue('旷野独帧');

  // 用页面内的保存主按钮（不走 Ctrl+S，避免和浏览器快捷键抢焦点）。
  await title.fill('旷野独帧（B1）');
  await page.locator('[data-psb="save-dock-save"]').click();
  await expect(page.locator('[data-psb="save-dock"]')).toHaveAttribute('data-state', 'saved', {
    timeout: 30_000,
  });

  // 刷新是重新读盘：标题来自 frontmatter，不是会话态。
  await page.reload();
  await expect(page.getByRole('textbox', { name: '标题' })).toHaveValue('旷野独帧（B1）');
});

test('未保存离开：三选一齐全，留在本页 / 放弃改动 / 保存并离开（B1 S3）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/#/works/01JD8Q2W3X4Y5Z6A7B8C9DW002');
  await expect(page.getByRole('heading', { name: '编辑作品' })).toBeVisible();
  const title = page.getByRole('textbox', { name: '标题' });
  const savedTitle = await title.inputValue();
  const nav = page.getByRole('list', { name: '工作台导航' });
  const dialog = page.getByRole('dialog', { name: '有未保存的修改' });

  // 一：留在本页——对话框关掉，输入保持原样，路由不变。
  await title.fill('未保存的标题');
  await nav.getByRole('link', { name: '照片与作品', exact: true }).click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('button', { name: '留在本页' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '放弃改动' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: '保存并离开' })).toBeVisible();
  await dialog.getByRole('button', { name: '留在本页' }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL(/#\/works\/01JD8Q2W3X4Y5Z6A7B8C9DW002/);
  await expect(title).toHaveValue('未保存的标题');

  // 二：放弃改动——离开到照片与作品并切到素材库，再回来读到的仍是上次落盘的标题。
  await nav.getByRole('link', { name: '照片与作品', exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '放弃改动' }).click();
  await page.locator('[data-psb="media-tab-library"]').click();
  await expect(page.getByRole('heading', { name: '素材库' })).toBeVisible();
  await page.goto('/#/works/01JD8Q2W3X4Y5Z6A7B8C9DW002');
  await expect(page.getByRole('textbox', { name: '标题' })).toHaveValue(savedTitle);

  // 三：保存并离开——先落盘再走，回到编辑器能读出新标题。
  const nextTitle = page.getByRole('textbox', { name: '标题' });
  await nextTitle.fill('保存并离开（B1）');
  await nav.getByRole('link', { name: '照片与作品', exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '保存并离开' }).click();
  await expect(page.getByRole('heading', { name: '作品', exact: true })).toBeVisible();
  await page.goto('/#/works/01JD8Q2W3X4Y5Z6A7B8C9DW002');
  await expect(page.getByRole('textbox', { name: '标题' })).toHaveValue('保存并离开（B1）');
});

test('合集：删除含下级合集被阻止并回显牵连名称（B1 S3；替代素材删除用例）', async ({ page }) => {
  // 交付说明：B1 任务书要求「删除被引用素材被阻止」，但客户端没有素材删除接口
  //（client.ts 只有 work / page / collection 三条 delete）；这里用同族的
  //「删除有子合集的合集」覆盖引用阻止与提示链路，差额登记在工作树手记。
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/#/collections');
  await expect(page.getByRole('heading', { name: '合集', exact: true })).toBeVisible();
  const row = page.locator('[data-psb="collection-row"]').filter({ hasText: '山野合集' });
  await row.locator('[data-psb="collection-select"]').click();
  await expect(page.locator('[data-psb="collection-row"][data-selected="true"]')).toHaveCount(1);

  await page.locator('[data-psb="collection-delete"]').click();
  const dialog = page.getByRole('dialog', { name: '删除合集' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: '确认删除' }).click();

  const danger = page.locator('[data-psb="collection-danger"]');
  await expect(
    danger.getByText('删除失败：这个合集还有下级合集，先把它们移走或删除。'),
  ).toBeVisible({ timeout: 30_000 });
  await expect(danger.getByText(/河岸子集/)).toBeVisible();
  await expect(page.locator('[data-psb="collection-delete-cancel"]')).toBeVisible();
  await expect(
    page.locator('[data-psb="collection-row"]').filter({ hasText: '山野合集' }),
  ).toBeVisible();
});

test('页面删除：键盘走查——焦点迁到下一条（wave3 S3，visual-restoration-plan:354）', async ({
  page,
}) => {
  // 键盘链路覆盖删除后焦点恢复：Enter 起确认、Tab+Enter 确认删除；删「关于」
  // （四页之三）后焦点应落在「详情预设」的标题链接（下一条），不是留在 body。
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/#/pages');
  await expect(page.getByRole('heading', { name: '页面', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '关于' })).toBeVisible();

  // 只用键盘：聚焦「关于」行的菜单触发器 → Enter 开菜单（Base UI Menu，
  // S2-R2 起替换 <details>）→ 弹层可见后用 ↓ 把高亮挪到「删除页面」→ Enter
  // 起确认对话框。
  // 注意 nth 下标：四行每行都有一个触发器，「关于」是 nth(2)。
  await page.locator('[data-psb="page-menu"]').nth(2).focus();
  await page.keyboard.press('Enter');
  const popup = page.locator('.psb-row-menu-list');
  await expect(popup).toBeVisible();
  // 逐次 ↓ 直到「删除页面」获得高亮（内层断言给短超时，让 toPass 有机会继续按键）。
  await expect(async () => {
    await page.keyboard.press('ArrowDown');
    await expect(
      page.locator('.psb-row-menu-list [data-psb="page-delete"][data-highlighted]'),
    ).toHaveCount(1, { timeout: 200 });
  }).toPass({ timeout: 10_000 });
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  // 等 Base UI 把初始焦点放到「取消」，再 Tab 一次到「确认」、Enter 确认删除
  //（不等焦点就按键会与对话框初始聚焦竞态，打到错误按钮上）。
  await expect(page.locator('[data-psb="confirm-dialog-cancel"]')).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-psb="confirm-dialog-confirm"]')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeHidden({ timeout: 30_000 });
  await expect(page.getByRole('link', { name: '关于' })).toBeHidden();
  // 焦点迁移断言：activeElement = 下一条「详情预设」的标题链接。
  await expect
    .poll(() => page.evaluate(() => document.activeElement?.textContent ?? ''))
    .toBe('详情预设');
  const focusedId = await page.evaluate(() => document.activeElement?.getAttribute('data-psb-id'));
  expect(focusedId).toBe('01JD8Q2W3X4Y5Z6A7B8C9DP004');
});

test('模板换版：新模板不接受现有模块 → 预检拦住确认（B1 S4）', async ({ page }) => {
  // 造一份「只接受 catalog」的项目模板：首页还有 section / gallery 模块，
  // 预检应给出不兼容清单并禁止确认；服务端不收到换版请求。
  const source = join(PROJECT_DIR, 'templates', 'user-xx');
  const target = join(PROJECT_DIR, 'templates', 'incompat-xx');
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  const manifestPath = join(target, 'template.json');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    templateId: string;
    name: Record<string, string>;
    slots: { name: string; accepts: string[] }[];
  };
  manifest.templateId = 'incompat-xx';
  manifest.name = { 'zh-CN': '受限模板', en: 'Incompat XX' };
  const bodySlot = manifest.slots.find((slot) => slot.name === 'page.body');
  if (bodySlot === undefined) {
    throw new Error('夹具模板缺少 page.body 槽位');
  }
  bodySlot.accepts = ['catalog'];
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

  const projectPath = join(PROJECT_DIR, 'project.json');
  const presetBefore = (
    JSON.parse(readFileSync(projectPath, 'utf8')) as {
      site: { preset: string };
    }
  ).site.preset;

  try {
    await page.addInitScript((token: string) => {
      window.sessionStorage.setItem('psb.studio.token', token);
    }, readToken());

    const templateListSettled = trackTemplateListResponses(page);
    await page.goto('/');
    const nav = page.getByRole('list', { name: '工作台导航' });
    await nav.getByRole('link', { name: '设置', exact: true }).click();

    const radio = page.getByRole('radio', { name: /受限模板/ });
    await expect(radio).toBeAttached();
    await templateListSettled(); // StrictMode 双拉取落地后再交互，防晚到的选中重置
    await selectTemplateAndPreview(page, radio);

    const compatibility = page.getByTestId('swap-block-compatibility');
    await expect(compatibility).toContainText('这些模块类型不被新模板接受', {
      timeout: 30_000,
    });
    await expect(compatibility).toContainText('section');
    await expect(compatibility).toContainText('gallery');
    await expect(page.getByRole('button', { name: '确认更换' })).toBeDisabled();

    // 关掉弹层后设置未变：预检只是预览，确认不可达就不会写盘。
    await page.locator('[data-psb="confirm-dialog-cancel"]').click();
    await expect(page.getByTestId('swap-block-compatibility')).toHaveCount(0);
    const presetAfter = (
      JSON.parse(readFileSync(projectPath, 'utf8')) as {
        site: { preset: string };
      }
    ).site.preset;
    expect(presetAfter).toBe(presetBefore);
  } finally {
    rmSync(target, { recursive: true, force: true });
  }
});

test('模板复制：新 id 与项目已有模板重名 → 行内报错并禁用复制（B1 S4）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '设置', exact: true }).click();

  const copyTo = page.getByRole('textbox', { name: '新模板 id' });
  await expect(copyTo).toBeVisible();
  await copyTo.fill('user-xx');

  await expect(page.getByTestId('template-copy-id-error')).toContainText('项目里已有同名模板');
  await expect(page.getByRole('button', { name: '复制到项目' })).toBeDisabled();
});

test('新建页面 → 列表出现 → 加入导航 → 预览可见（Wave 12 S2 主链路）', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });

  // 1) 页面列表 → 新建向导：自定义 → 标题 Press（地址自动推导 press）→ 根级、
  //    不勾导航 → 提交（ADR-0056 的建页路由）。
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  await page.getByRole('button', { name: '新建页面' }).click();
  const wizard = page.locator('[data-psb="page-create"]');
  await expect(wizard).toBeVisible();
  await wizard.getByRole('button', { name: '自定义' }).click();
  await wizard.getByRole('button', { name: '下一步' }).click();
  await page.locator('#page-create-title').fill('Press');
  await expect(page.locator('[data-psb="address-input"]')).toHaveValue('press');
  await wizard.getByRole('button', { name: '下一步' }).click();
  // 步 3：父页默认根级、导航默认不勾（M05-R02），直接创建。
  await wizard.getByRole('button', { name: '创建页面' }).click();

  // 创建成功跳到新页面的搭建器（?focus=title 落焦标题输入框）。
  await expect(page.locator('#page-editor-title')).toBeFocused();
  await expect(page).toHaveURL(/#\/pages\/[0-9A-HJKMNP-TV-Z]{26}/u);

  // 2) 回页面列表：Press 行出现。
  await nav.getByRole('link', { name: '页面', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Press', exact: true })).toBeVisible();

  // 3) 顶栏切到「动线白板」（NavigationPage）：添加 Press → 保存 → 条目在列表（服务端同锁校验并回写镜像）。
  await page.locator('[data-psb="pages-view-board"]').click();
  await expect(page.getByRole('heading', { name: '导航' })).toBeVisible();
  await page.locator('#navigation-add-select').selectOption({ label: 'Press' });
  await page.getByRole('button', { name: '添加页面到导航' }).click();
  await page.getByTestId('navigation-save').click();
  await expect(page.locator('[data-psb="navigation-entry"]', { hasText: 'Press' })).toBeVisible();

  // 4) 预览：构建完成后站点头部菜单里有 Press 的链接（导航 label = 页面标题）。
  await nav.getByRole('link', { name: '发布', exact: true }).click();
  await page.getByRole('button', { name: '构建预览' }).click();
  await expect(page.locator('.psb-preview-status')).toContainText('构建完成', {
    timeout: 120_000,
  });
  const frameHandle = await page.locator('iframe').first().elementHandle();
  const child = await frameHandle?.contentFrame();
  expect(child).not.toBeNull();
  await expect(child!.getByRole('link', { name: 'Press', exact: true })).toBeVisible();
});

test('浮层与行菜单的关闭行为：Esc / 背景关闭向导并归还焦点，点外部收起行菜单（W12 S2-R1）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '页面', exact: true }).click();

  // 向导：Esc 关闭，焦点归还「新建页面」按钮（Base UI 焦点归还）。
  const createButton = page.getByRole('button', { name: '新建页面' });
  await createButton.click();
  const wizard = page.locator('[data-psb="page-create"]');
  await expect(wizard).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(wizard).toBeHidden();
  await expect(createButton).toBeFocused();

  // 向导：点背景关闭。
  await createButton.click();
  await expect(wizard).toBeVisible();
  await page.locator('[data-psb="side-dialog-backdrop"]').click({ position: { x: 16, y: 16 } });
  await expect(wizard).toBeHidden();

  // 行菜单（Base UI Menu，S2-R2）：Esc 关闭后焦点归还触发器；点页面其它位置
  // 收起——菜单开着时 Base UI 的透明 dismiss 层盖住全页，元素点击会被吞掉，
  // 用坐标点击模拟「点页面空白处」。
  const menu = page.locator('[data-psb="page-menu"]').first();
  const popup = page.locator('.psb-row-menu-list');
  await menu.click();
  await expect(popup).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();
  await expect(menu).toBeFocused();

  await menu.click();
  await expect(popup).toBeVisible();
  await page.mouse.click(600, 500);
  await expect(popup).toBeHidden();
});

test('行菜单内容差异：首页只有打开/撤下，展列有复制，详情预设有删除无复制（W12 S2-R2）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/#/pages');
  await expect(page.getByRole('heading', { name: '页面', exact: true })).toBeVisible();
  // 行用触发器的可访问名（menuAria「更多操作：{标题}」）定位，不依赖行序——
  // 共享夹具上此前用例删过页面、建过 Press，行下标会漂移。
  const triggerOf = (title: string): Locator =>
    page.getByRole('button', { name: `更多操作：${title}` });
  const popup = page.locator('.psb-row-menu-list');

  // 首页行：只有「打开」链接与「撤下」，无复制、无删除（ADR-0044 / D-183）。
  await triggerOf('首页').click();
  await expect(popup).toBeVisible();
  await expect(popup.getByRole('menuitem', { name: '打开', exact: true })).toBeVisible();
  await expect(popup.locator('[data-psb="page-withdraw"]')).toBeVisible();
  expect(await popup.locator('[data-psb="page-duplicate"]').count()).toBe(0);
  expect(await popup.locator('[data-psb="page-delete"]').count()).toBe(0);
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();

  // 展列行：有「复制页面」。
  await triggerOf('展列').click();
  await expect(popup).toBeVisible();
  await expect(popup.locator('[data-psb="page-duplicate"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();

  // 详情预设行：有「删除」、无「复制」（I-09 服务端同向）。
  await triggerOf('详情预设').click();
  await expect(popup).toBeVisible();
  await expect(popup.locator('[data-psb="page-delete"]')).toBeVisible();
  expect(await popup.locator('[data-psb="page-duplicate"]').count()).toBe(0);
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();

  // 字体继承钉住（W12 S2-R2b）：button 默认不继承 font-family，触发器显式
  // inherit——与同页参照（侧栏「页面」链接）的计算值完全相等，防止以后换元素
  // 类型时静默漂移。
  const fontFamilyOf = (locator: ReturnType<Page['locator']>): Promise<string> =>
    locator.evaluate((element) => getComputedStyle(element).fontFamily);
  expect(await fontFamilyOf(page.locator('[data-psb="page-menu"]').first())).toBe(
    await fontFamilyOf(page.getByRole('link', { name: '页面', exact: true })),
  );
});

test('行菜单不被表格容器裁切：末行弹层完整可见、不超视口，900×600 碰撞翻转（W12 S2-R2）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/#/pages');
  await expect(page.getByRole('heading', { name: '页面', exact: true })).toBeVisible();
  const triggers = page.locator('[data-psb="page-menu"]');
  const popup = page.locator('.psb-row-menu-list');

  // 1366×900：末行菜单打开后，「删除页面」完整可见，弹层四边都在视口内
  //（旧 details 版在 89px 滚动容器里只露 5px 的打回项）。
  await page.setViewportSize({ width: 1366, height: 900 });
  const lastTrigger = triggers.nth((await triggers.count()) - 1);
  await lastTrigger.click();
  await expect(popup).toBeVisible();
  const deleteItem = popup.locator('[data-psb="page-delete"]');
  await expect(deleteItem).toBeVisible();
  const itemBox = await deleteItem.boundingBox();
  expect(itemBox).not.toBeNull();
  expect(itemBox!.y).toBeGreaterThanOrEqual(0);
  expect(itemBox!.y + itemBox!.height).toBeLessThanOrEqual(900);
  const openBox = await popup.boundingBox();
  expect(openBox).not.toBeNull();
  expect(openBox!.x).toBeGreaterThanOrEqual(0);
  expect(openBox!.x + openBox!.width).toBeLessThanOrEqual(1366);
  expect(openBox!.y).toBeGreaterThanOrEqual(0);
  expect(openBox!.y + openBox!.height).toBeLessThanOrEqual(900);
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();

  // 900×600：末行弹层被 Positioner 翻转到触发器上方，仍完整在视口内。
  await page.setViewportSize({ width: 900, height: 600 });
  await lastTrigger.click();
  await expect(popup).toBeVisible();
  const flippedBox = await popup.boundingBox();
  expect(flippedBox).not.toBeNull();
  expect(flippedBox!.y).toBeGreaterThanOrEqual(0);
  expect(flippedBox!.y + flippedBox!.height).toBeLessThanOrEqual(600);
  await page.keyboard.press('Escape');
  await expect(popup).toBeHidden();

  // 首行菜单（打开/撤下）同样完整在视口内。
  await triggers.first().click();
  await expect(popup).toBeVisible();
  const firstBox = await popup.boundingBox();
  expect(firstBox).not.toBeNull();
  expect(firstBox!.y).toBeGreaterThanOrEqual(0);
  expect(firstBox!.y + firstBox!.height).toBeLessThanOrEqual(600);
  await page.keyboard.press('Escape');
});

test('搭建器页面设置：改地址 → 重建 → 旧地址保留为跳转页（Wave 12 S7 / ADR-0048）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');

  // 独立页面承载本用例：custom 页，源语言地址 alias-check（先轮询 /api/state——
  // 界面的 /api/open 异步，壳可见不代表服务端已开项目）。
  const created = await page.evaluate(async () => {
    const token = window.sessionStorage.getItem('psb.studio.token') ?? '';
    const headers = { 'content-type': 'application/json', 'x-psb-token': token };
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const probe = (await (await fetch('/api/state', { headers })).json()) as { ok: boolean };
      if (probe.ok) {
        break;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 500);
      });
    }
    const response = await fetch('/api/content/page', {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind: 'custom', title: '地址搬迁', address: 'alias-check' }),
    });
    return (await response.json()) as { ok: boolean; value?: { id: string } };
  });
  expect(created.ok).toBe(true);
  const pageId = created.value?.id ?? '';
  expect(pageId.startsWith('fail:'), `建页结果：${pageId}`).toBe(false);
  expect(pageId).not.toBe('');

  // 先构建一次预览：moved-alias 跳转页只认「上一版产物」清单（ADR-0048），
  // 旧地址必须先出现在上一版里。
  const nav = page.getByRole('list', { name: '工作台导航' });
  await nav.getByRole('link', { name: '发布', exact: true }).click();
  await page.getByRole('button', { name: '构建预览' }).click();
  await expect(page.locator('.psb-preview-status')).toContainText('构建完成', {
    timeout: 120_000,
  });

  // 页面设置：地址（zh-CN）行改成 alias-check-new，保存（直发地址路由，不走保存钮）。
  await page.goto(`#/pages/${pageId}`);
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();
  const addressRow = page.getByTestId('page-settings-address-row-zh-CN');
  await addressRow.locator('input').fill('alias-check-new');
  await page.getByTestId('page-settings-address-save-zh-CN').click();
  await expect(page.getByText('地址已保存', { exact: false })).toBeVisible();

  // 重建：这次构建读上一版清单，给旧地址生成 moved-alias 跳转页。
  await nav.getByRole('link', { name: '发布', exact: true }).click();
  await page.getByRole('button', { name: '构建预览' }).click();
  await expect(page.locator('.psb-preview-status')).toContainText('构建完成', {
    timeout: 120_000,
  });

  // 旧地址 200（跳转页，正文指去新地址），新地址 200（真页面）。
  const statuses = await page.evaluate(
    async (paths: string[]) => {
      const token = window.sessionStorage.getItem('psb.studio.token') ?? '';
      return Promise.all(
        paths.map(async (path) => {
          const response = await fetch(path, { headers: { 'x-psb-token': token } });
          return { path, status: response.status, text: await response.text() };
        }),
      );
    },
    ['/api/preview/zh-CN/alias-check/', '/api/preview/zh-CN/alias-check-new/'],
  );
  expect(statuses[0]?.status).toBe(200);
  expect(statuses[0]?.text).toContain('alias-check-new');
  expect(statuses[1]?.status).toBe(200);
});

test('搭建器组合块：加一组（标题+图集）→ 一次插入章节 + 展列并保存（Wave 12 S8）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');

  // 独立空页承载本用例（幂等：同地址页面已存在就复用；先轮询 /api/state 就绪——
  // 界面的 /api/open 是异步的，壳可见不代表服务端已开项目）。
  const pageId = await page.evaluate(async () => {
    const token = window.sessionStorage.getItem('psb.studio.token') ?? '';
    const headers = { 'content-type': 'application/json', 'x-psb-token': token };
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const probe = (await (await fetch('/api/state', { headers })).json()) as { ok: boolean };
      if (probe.ok) {
        break;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 500);
      });
    }
    const state = (await (await fetch('/api/state', { headers })).json()) as {
      ok: boolean;
      value?: { project?: { addresses?: Record<string, Record<string, string>> } };
    };
    for (const table of Object.values(state.value?.project?.addresses ?? {})) {
      for (const [id, address] of Object.entries(table)) {
        if (address === 'group-combo') {
          return id;
        }
      }
    }
    const created = await fetch('/api/content/page', {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind: 'custom', title: '组合块', address: 'group-combo' }),
    });
    const body = (await created.json()) as {
      ok: boolean;
      value?: { id: string };
      errorKind?: string;
      precondition?: { reason?: string };
    };
    return body.ok
      ? (body.value?.id ?? '')
      : `fail:${String(body.errorKind)}:${String(body.precondition?.reason)}`;
  });
  expect(pageId.startsWith('fail:'), `建页结果：${pageId}`).toBe(false);
  expect(pageId).not.toBe('');

  await page.goto(`#/pages/${pageId}`);
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();
  await expect(page.getByTestId('page-modules-empty')).toBeVisible();

  // 加一组 → 选「标题 + 图集」→ 确认：一次出现两个空模块（章节 + 展列，待填写）。
  await page.getByTestId('builder-add-group').click();
  const dialog = page.locator('[data-psb="side-dialog"]');
  await expect(dialog).toBeVisible();
  await page.getByTestId('builder-group-kind-heading-gallery').click();
  await page.getByTestId('builder-group-confirm').click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId('builder-card-0')).toContainText('章节');
  await expect(page.getByTestId('builder-card-1')).toContainText('展列');
  // 焦点链与单模块添加一致：第一个新模块的标题字段就绪可写；标题输入在检查器，
  // 换模块要点结构栏的选中行再填第二个标题。
  await page.getByTestId('module-0-title').fill('开篇');
  await page.getByTestId('module-1-select').click();
  await page.getByTestId('module-1-title').fill('成片');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.getByText('已保存。')).toBeVisible({ timeout: 30_000 });
});

test('搭建器多语言预览：该页在 en 无地址 → 切预览语言出「未发布此页」说明（Wave 12 S9）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });

  // 自建页承载本用例：新建页只写源语言地址（en 天然无地址）；幂等复用。
  const pageId = await page.evaluate(async () => {
    const token = window.sessionStorage.getItem('psb.studio.token') ?? '';
    const headers = { 'content-type': 'application/json', 'x-psb-token': token };
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const probe = (await (await fetch('/api/state', { headers })).json()) as { ok: boolean };
      if (probe.ok) {
        break;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 500);
      });
    }
    const state = (await (await fetch('/api/state', { headers })).json()) as {
      ok: boolean;
      value?: { project?: { addresses?: Record<string, Record<string, string>> } };
    };
    for (const table of Object.values(state.value?.project?.addresses ?? {})) {
      for (const [id, address] of Object.entries(table)) {
        if (address === 'i18n-preview') {
          return id;
        }
      }
    }
    const created = await fetch('/api/content/page', {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind: 'custom', title: '多语言预览', address: 'i18n-preview' }),
    });
    const body = (await created.json()) as { ok: boolean; value?: { id: string } };
    return body.ok ? (body.value?.id ?? '') : '';
  });
  expect(pageId).not.toBe('');

  // 先构建一次预览（该页只有 zh-CN 地址）。
  await nav.getByRole('link', { name: '发布', exact: true }).click();
  await page.getByRole('button', { name: '构建预览' }).click();
  await expect(page.locator('.psb-preview-status')).toContainText('构建完成', {
    timeout: 120_000,
  });

  // 打开该页搭建器，预览模式切到 en：en 无地址 → 说明页而非 404。
  await page.goto(`#/pages/${pageId}`);
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();
  await page.getByRole('button', { name: '预览', exact: true }).click();
  await page.locator('[data-psb="builder-preview-bar"]').getByText('en', { exact: true }).click();
  await expect(page.getByTestId('builder-preview-unpublished')).toBeVisible();
  await expect(page.getByTestId('builder-preview-unpublished')).toContainText('该语言未发布此页');

  // 切回源语言：说明让位给 iframe（页面地址 studio 存在）。
  await page
    .locator('[data-psb="builder-preview-bar"]')
    .getByText('zh-CN', { exact: true })
    .click();
  await expect(page.getByTestId('builder-preview-unpublished')).toHaveCount(0);
  await expect(page.locator('[data-psb="preview-frame"]')).toBeVisible();
});

test('校验安全网：missing 目标 → 页内汇总条 → 发布面板出现本页提示（Wave 12 S11）', async ({
  page,
}) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');
  const nav = page.getByRole('list', { name: '工作台导航' });

  // 自建页 + 一个 missing 目标的目录条目（可保存，发布前需处理；幂等复用）。
  const pageId = await page.evaluate(async () => {
    const token = window.sessionStorage.getItem('psb.studio.token') ?? '';
    const headers = { 'content-type': 'application/json', 'x-psb-token': token };
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const probe = (await (await fetch('/api/state', { headers })).json()) as { ok: boolean };
      if (probe.ok) {
        break;
      }
      await new Promise((resolve) => {
        setTimeout(resolve, 500);
      });
    }
    const state = (await (await fetch('/api/state', { headers })).json()) as {
      ok: boolean;
      value?: { project?: { addresses?: Record<string, Record<string, string>> } };
    };
    let id = '';
    for (const table of Object.values(state.value?.project?.addresses ?? {})) {
      for (const [entityId, address] of Object.entries(table)) {
        if (address === 'pending-e2e') {
          id = entityId;
        }
      }
    }
    if (id === '') {
      const created = await fetch('/api/content/page', {
        method: 'POST',
        headers,
        body: JSON.stringify({ kind: 'custom', title: '安全网', address: 'pending-e2e' }),
      });
      const body = (await created.json()) as { ok: boolean; value?: { id: string } };
      id = body.ok ? (body.value?.id ?? '') : '';
    }
    if (id === '') {
      return '';
    }
    await fetch('/api/save', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        kind: 'page',
        id,
        patch: {
          modules: [
            {
              type: 'catalog',
              entries: [
                {
                  title: '占位条目',
                  intro: '',
                  imageAssetId: null,
                  target: { kind: 'missing' },
                  showCount: false,
                },
              ],
            },
          ],
        },
      }),
    });
    return id;
  });
  expect(pageId).not.toBe('');

  // 打开该页搭建器：页内汇总条出现（1 处待处理 = missing 目标），点跳转选中模块。
  await page.goto(`#/pages/${pageId}`);
  await expect(page.locator('[data-psb="builder-grid"]')).toBeVisible();
  await expect(page.getByTestId('builder-pending-bar')).toBeVisible();
  await expect(page.getByTestId('builder-pending-bar')).toContainText('本页 1 处待处理');
  await page.getByTestId('builder-pending-jump-0').click();
  // 跳转选中第 1 个模块（目录）：检查器出现目录条目编辑。
  await expect(page.getByTestId('module-0-catalog')).toBeVisible();

  // 去预览与发布：面板的「本页待处理」区出现该诊断与「先去检查这一页」链接。
  await nav.getByRole('link', { name: '发布', exact: true }).click();
  await expect(page.getByTestId('publish-page-pending')).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId('publish-page-pending')).toContainText(
    'page.catalog_target_missing',
  );
  await expect(page.getByTestId('publish-page-pending')).toContainText('先去检查这一页');
  const backHref = await page
    .getByTestId('publish-page-pending')
    .getByRole('link')
    .first()
    .getAttribute('href');
  expect(backHref).toBe(`#/pages/${pageId}`);
});
