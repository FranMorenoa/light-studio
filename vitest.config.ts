/**
 * vitest 只跑单测。e2e 用例放在 `tests/e2e/`，由 playwright 跑（`pnpm test:e2e`），
 * 否则 `pnpm test` 会把浏览器用例一起捞进来——两者的失败含义完全不同。
 */
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['node_modules/**', 'tests/.tmp/**', 'tests/e2e/**', '**/dist/**'],
  },
});
