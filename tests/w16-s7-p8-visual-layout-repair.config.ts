/**
 * W16 S7 P8「三类视觉问题返修」根因断言专用配置（不进 `pnpm test:e2e` 默认跑法，单独跑）。
 *
 * 位置说明：放在 tests/ 目录下（tests 下所有 .ts 是根 tsconfig 与 tsconfig.lint.json 的
 * glob 成员），使类型感知 lint 能把它接进既有 tsconfig 工程——根目录逐文件点名的
 * playwright 点 config 清单在 tsconfig.json / tsconfig.lint.json，均在本轮写域之外，
 * 不为其扩清单。
 *
 * 先败/修复后通过靠同一个 spec 的目标切换：`PSB_P8_TARGET=source`（跑既有复现页，预期红）
 * / `=derived`（跑 P8 修复后 repaired 页，预期绿并落 after 截图到 screenshots/after/）。
 *
 * 端口取本检出派生段的预设台账第 6 槽（index 5 → PSB_TEST_PORT_BASE=4620 时为 4629；
 * P5 用 0/1、P6 用 2、P7 用 4，零交集），可用 `PSB_P8_PORT` 显式覆盖。加载配置时用
 * Node net 试绑定探活：4629 被占则依次换 4630/4631 并打印记录，绝不终止他人进程。
 *
 * 运行：
 *   PSB_P8_TARGET=source  pnpm exec playwright test --config tests/w16-s7-p8-visual-layout-repair.config.ts
 *   PSB_P8_TARGET=derived pnpm exec playwright test --config tests/w16-s7-p8-visual-layout-repair.config.ts
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig, devices } from '@playwright/test';

import { TEST_PORTS } from './ports.js';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const READINESS_PAGE =
  '/apps/site-runtime/review-assets/w16-s7-p7-human-review/previews/hl-new-51-derived.html';

/** Node net 试绑定探活（同步）：输出 FREE/BUSY，绝不终止任何既有进程。 */
const probe = (port: number): boolean => {
  const out = execFileSync(
    process.execPath,
    [
      '-e',
      `const net=require('net');const p=net.createServer();` +
        `p.once('error',()=>{console.log('BUSY');});` +
        `p.listen(${String(port)},'127.0.0.1',()=>{console.log('FREE');p.close();});` +
        `setTimeout(()=>{try{p.close();}catch{};process.exit(0);},1500).unref();`,
    ],
    { encoding: 'utf8', timeout: 10_000 },
  );
  return out.trim().endsWith('FREE');
};

const preferred = Number.parseInt(process.env.PSB_P8_PORT ?? '', 10);
const fallbacks = [TEST_PORTS.presetPort(5), TEST_PORTS.presetPort(6), TEST_PORTS.presetPort(7)];
const candidates = Number.isInteger(preferred) ? [preferred] : fallbacks;

// worker 进程会重新加载本配置模块：继承到 runner 已探定的端口时直接沿用，
// 绝不重新探活（否则 runner 自己的 webServer 显示 BUSY，worker 误换到无服务的端口）。
const inherited = Number.parseInt(process.env.PSB_P8_EFFECTIVE_PORT ?? '', 10);

let reviewPort = 0;
const probeLog: string[] = [];
if (Number.isInteger(inherited) && inherited > 0) {
  reviewPort = inherited;
} else {
  for (const port of candidates) {
    const free = probe(port);
    probeLog.push(`${String(port)}=${free ? 'FREE' : 'BUSY'}`);
    if (free) {
      reviewPort = port;
      break;
    }
  }
  if (reviewPort === 0) {
    throw new Error(
      `P8 端口探活全部被占（${probeLog.join(' ')}）；按硬边界不终止他人进程，` +
        `请用 PSB_P8_PORT=<空闲口> 显式指定后重跑。`,
    );
  }
  if (probeLog.length > 1) {
    console.log(`[w16-s7-p8] 端口探活：${probeLog.join(' → ')}，采用 ${String(reviewPort)}`);
  }
  // 写回生效端口，供 spec 文件（worker 进程继承本进程环境）读取，保证双端一致。
  process.env.PSB_P8_EFFECTIVE_PORT = String(reviewPort);
}

const ORIGIN = `http://127.0.0.1:${String(reviewPort)}`;

export default defineConfig({
  testDir: resolve(REPO_ROOT, 'tests/e2e'),
  testMatch: 'w16-s7-p8-visual-layout-repair.spec.ts',
  fullyParallel: true,
  retries: 0,
  workers: 2,
  reporter: [['list']],
  use: {
    viewport: { width: 1366, height: 900 },
    locale: 'zh-CN',
    trace: 'retain-on-failure',
    baseURL: ORIGIN,
  },
  projects: [{ name: 'desktop', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: `node tests/visual/serve-site.mjs --root "${resolve(REPO_ROOT)}" --port ${String(reviewPort)}`,
      // 配置在 tests/ 下，webServer 相对命令必须显式锚回仓根，否则以 tests/ 为 cwd 解析失败。
      cwd: REPO_ROOT,
      url: `${ORIGIN}${READINESS_PAGE}`,
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
