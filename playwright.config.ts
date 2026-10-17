/**
 * Playwright 的 e2e 配置（阶段 0 只搭骨架，没有用例）。
 *
 * 分工：`pnpm test` 跑 vitest 单测（不含浏览器）；`pnpm test:e2e` 跑这里。
 * docs/dev/toolchain.md §11 写明 e2e「改动站点渲染时」才跑，所以不进 `pnpm check`。
 * 首次使用要先装浏览器：`pnpm exec playwright install chromium`。
 */
import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/e2e',
  // 阶段 0 还没有站点可测；「没有用例也算通过」由脚本里的 --pass-with-no-tests 负责，
  // 它不是配置项（写进 config 会报 TS2769）。
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI === undefined ? 0 : 2,
  reporter: process.env.CI === undefined ? 'list' : 'github',
  use: {
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
