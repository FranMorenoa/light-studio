/**
 * Playwright 的视觉回归配置（ADR-0047 / D-186；docs/dev/testing.md §4.7）。
 *
 * 与 e2e 分开：只跑 `tests/visual`，固定视口像素比对，不进 `pnpm check`。
 * - 夹具 `tests/fixtures/typical` → `tests/.tmp/visual-studio`，写在第一个
 *   webServer 的命令链里：配置模块会被 worker 再次求值，放顶层会删掉正在
 *   运行的服务刚写下的 `.studio/session.json`（e2e 踩过的坑）。
 * - 端口 4321 / 4322：避开开发 4317 与 e2e 4319 / 4320；`reuseExistingServer: false`
 *   让端口被占时直接失败，不误连别的项目。
 * - B2 S0 起公开站基线：`tests/fixtures/typical` → `tests/.tmp/visual-site-<preset>`，
 *   经 `runBuild` 产出 `dist/<locale>/` 后由 `tests/visual/serve-site.mjs` 静态伺服。
 *   B2 T1 起按预设参数化（tests/visual/site-presets.ts 的 SITE_PRESETS 单一真相）：
 *   每预设一组「prepare（--preset <id>）+ serve + Playwright 项目」，端口取空闲顺延
 *   （4323/4324/4325 被另一会话在 photography-site-builder 主检出里的服务占着，
 *   本会话不杀别人进程——editorial-black 用 S0 落定的 4326，editorial-ivory 4327、
 *   editorial-mono 4328、editorial-cascade 4329 顺延；后续 archival 4330、
 *   cimaise-portfolio 4331、editorial-colonnade 4332、editorial-lattice 4333
 *   台账继续顺延，见 site-presets.ts 头注的端口台账）。
 *   公开站无登录态，不需要令牌注入；对应 spec 只在 `site*` 项目里跑。
 * - 只认 Windows 基线；跨机器字体 / 滚动条差异先查字体栈与视口，不抬阈值掩盖。
 */
import { defineConfig, devices } from '@playwright/test';

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { SITE_PRESETS, type SitePresetFixtures } from './tests/visual/site-presets.js';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const PROJECT_DIR = join(REPO_ROOT, 'tests', '.tmp', 'visual-studio');
const API_PORT = 4321;
const UI_PORT = 4322;
const UI_ORIGIN = `http://127.0.0.1:${String(UI_PORT)}`;

/** 公开站项目命名：editorial-black 沿用 S0 起的项目名 `site`，其余 `site-<id>`。 */
const SITE_PROJECT_NAMES: Readonly<Record<string, string>> = {
  'editorial-black': 'site',
};

const siteProjectName = (id: string): string => SITE_PROJECT_NAMES[id] ?? `site-${id}`;

const siteDistDir = (id: string): string =>
  join(REPO_ROOT, 'tests', '.tmp', `visual-site-${id}`, 'dist');

/** 公开站预设 × 1 的静态伺服与构建：同一条命令链，同样不在配置顶层动文件。 */
const siteWebServers = SITE_PRESETS.map((preset) => ({
  command: `node tests/visual/prepare-site.mjs --preset ${preset.id} && node tests/visual/serve-site.mjs --root "${siteDistDir(preset.id)}" --port ${String(preset.port)}`,
  url: `http://127.0.0.1:${String(preset.port)}/zh-CN/`,
  reuseExistingServer: false,
  timeout: 240_000,
  stdout: 'ignore' as const,
  stderr: 'pipe' as const,
}));

export default defineConfig<SitePresetFixtures>({
  testDir: './tests/visual',
  // 基线按调用方给的文件名落到 tests/visual/baselines/<route>-<width>x<height>-<state>.png。
  snapshotPathTemplate: '{testDir}/baselines/{arg}{ext}',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  expect: {
    timeout: 15_000,
    toHaveScreenshot: {
      maxDiffPixelRatio: 0.002,
      animations: 'disabled',
      caret: 'hide',
    },
  },
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI === undefined ? 'list' : 'github',
  use: {
    baseURL: UI_ORIGIN,
    viewport: { width: 1366, height: 900 },
    deviceScaleFactor: 1,
    locale: 'zh-CN',
    timezoneId: 'Asia/Shanghai',
    reducedMotion: 'reduce',
    colorScheme: 'dark',
    trace: 'off',
  },
  projects: [
    {
      name: 'chromium',
      // 公开站基线归 `site*` 项目；这里排除，避免同一 spec 被两个项目各跑一遍。
      testIgnore: /public-site\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1366, height: 900 },
        deviceScaleFactor: 1,
      },
    },
    ...SITE_PRESETS.map((preset) => ({
      name: siteProjectName(preset.id),
      testMatch: /public-site\.spec\.ts/,
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1366, height: 900 },
        deviceScaleFactor: 1,
        sitePreset: { id: preset.id, port: preset.port },
      },
    })),
  ],
  webServer: [
    {
      command: `node tests/visual/prepare-project.mjs && node apps/studio/scripts/serve.mjs --project "${PROJECT_DIR}" --port ${String(API_PORT)}`,
      // health 需要令牌，裸请求是 401；Playwright 把 400–403 也当「服务已就绪」。
      url: `http://127.0.0.1:${String(API_PORT)}/api/health`,
      reuseExistingServer: false,
      timeout: 240_000,
      stdout: 'ignore',
      stderr: 'pipe',
    },
    {
      command: `pnpm --filter @psb/studio dev --port ${String(UI_PORT)}`,
      url: UI_ORIGIN,
      env: {
        PSB_STUDIO_PROJECT: PROJECT_DIR,
        PSB_STUDIO_PORT: String(API_PORT),
      },
      reuseExistingServer: false,
      timeout: 240_000,
    },
    ...siteWebServers,
  ],
});
