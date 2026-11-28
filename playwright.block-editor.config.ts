import { defineConfig } from '@playwright/test';
import { join } from 'node:path';
import base from './playwright.config.js';
import { TEST_PORTS } from './tests/ports.js';

const root = join(process.cwd(), 'tests/.tmp/e2e-block-editor');
export default defineConfig({
  ...base,
  testMatch: /block-editor\.spec\.ts/,
  testIgnore: /desktop-shell\.spec\.ts/,
  workers: 1,
  use: { ...base.use, actionTimeout: 15_000 },
  webServer: [
    {
      command:
        'node tests/e2e/prepare-block-editor.mjs && node apps/studio/scripts/serve.mjs --project "' +
        root +
        '" --port ' +
        TEST_PORTS.e2eApi,
      env: { PSB_PRODUCTION_STYLE_FAMILIES: join(process.cwd(), 'tests/.tmp/e2e-block-families') },
      url: 'http://127.0.0.1:' + TEST_PORTS.e2eApi + '/api/health',
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: 'pnpm --filter @psb/studio dev --port ' + TEST_PORTS.e2eUi,
      env: { PSB_STUDIO_PROJECT: root, PSB_STUDIO_PORT: String(TEST_PORTS.e2eApi) },
      url: 'http://127.0.0.1:' + TEST_PORTS.e2eUi,
      reuseExistingServer: false,
      timeout: 120_000,
    },
  ],
});
