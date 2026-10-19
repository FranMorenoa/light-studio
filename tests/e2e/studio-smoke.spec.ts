/**
 * Studio 冒烟（Wave 3 S1；Wave 4 评审修复轮加素材库一条，任务书 S6-a）。
 *
 * 只验「产品能当产品用」的最小链路：
 * 1. 壳起来了，左侧导航可见；
 * 2. 作品列表读到真实项目（夹具 5 件）；
 * 3. 预览页点「构建预览」后 iframe 命中 `/api/preview/zh-CN/`，且页面 <title> 非空；
 * 4. 素材库读到夹具的 11 份素材，点开一份看到引用信息（Wave 4 S2/S6-a）。
 *
 * 令牌：服务把 `{ port, token }` 写在 `<项目>/.studio/session.json`；界面从
 * `sessionStorage['psb.studio.token']` 读（client.ts），所以在导航前注入。
 * 界面反代也会补同一枚令牌，注入是为了让「浏览器直连 API」这条路径也被覆盖。
 */
import { expect, test } from '@playwright/test';

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const PROJECT_DIR = join(process.cwd(), 'tests', '.tmp', 'e2e-studio');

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

test('打开项目 → 作品列表 5 件 → 构建预览后 iframe 有内容', async ({ page }) => {
  await page.addInitScript((token: string) => {
    window.sessionStorage.setItem('psb.studio.token', token);
  }, readToken());

  await page.goto('/');

  // 壳：导航是带 aria-label 的列表（StudioApp.NavList）；Wave 4 起八个入口
  // （router.ts ROUTE_ORDER：S2 加素材库、S4 加合集）。
  const nav = page.getByRole('list', { name: '工作台导航' });
  await expect(nav).toBeVisible();
  await expect(nav.getByRole('link')).toHaveCount(8);

  // 作品：夹具 typical 有 5 件；数量文案由 state 聚合，能出现说明读盘链路通了。
  await nav.getByRole('link', { name: '作品', exact: true }).click();
  await expect(page.getByRole('heading', { name: '作品' })).toBeVisible();
  await expect(page.getByText('共 5 件')).toBeVisible();

  // 预览：构建是异步任务，未接事件流（PreviewPage 注释），靠「刷新」重新探测。
  await nav.getByRole('link', { name: '预览', exact: true }).click();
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
  await nav.getByRole('link', { name: '素材库', exact: true }).click();
  await expect(page.getByRole('heading', { name: '素材库' })).toBeVisible();
  await expect(page.getByText('共 11 份素材')).toBeVisible();

  // 点开被组照引用的素材：详情侧栏给出尺寸、指纹与引用信息（S2）。
  await page.getByRole('button', { name: /山径 01/ }).click();
  const detail = page.getByRole('region', { name: '素材详情' });
  await expect(detail).toBeVisible();
  await expect(detail.getByText('山径 01')).toBeVisible();
  await expect(detail.getByText('被引用', { exact: true })).toBeVisible();
  // usage 反查把 workId 翻成作品标题：夹具 DA001 在组照「山径八帧」的 members 里。
  await expect(detail.getByText('山径八帧')).toBeVisible();
});
