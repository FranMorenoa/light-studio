/**
 * `scripts/measure-performance.mjs` 专用的 vitest 配置。
 *
 * 为什么单独一份：性能测量**不进 `pnpm check`**（`docs/specs/performance.md` §3.4）。
 * 根配置的 include 是 `tests/**`，把这份测量文件放在 `tests/perf/` 会让 `pnpm test`
 * 每次都跑一遍构建；所以根配置把它 exclude 掉，只有本配置会捞它。
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    conditions: ['@psb/source', 'node', 'import'],
  },
  ssr: {
    resolve: {
      conditions: ['@psb/source', 'node'],
    },
  },
  test: {
    include: ['tests/perf/**/*.test.ts'],
    exclude: ['node_modules/**', 'tests/.tmp/**'],
    testTimeout: 300_000,
    // beforeAll 现场合成 50 张 24MP JPEG（B-01/B-02 样本，约 1–2 分钟）。
    hookTimeout: 600_000,
    pool: 'forks',
    // tests/perf 现有两个样本文件；并发执行会互相抢 CPU，污染 B-01/B-02/B-03 的原始数值。
    fileParallelism: false,
    reporters: ['default'],
  },
});
