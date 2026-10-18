/**
 * G-12 性能测量（`docs/specs/performance.md` §3）。
 *
 * 由 `node scripts/measure-performance.mjs` 通过 `scripts/measure.vitest.config.mjs`
 * 起一个独立 vitest 进程执行；**不进 `pnpm check`**（§3.4）。
 *
 * 阶段 1 能测的只有「构建一次 typical 样本」这一半：
 * - B-03 的内存峰值：构建 typical 时按 50ms 采样 `process.memoryUsage().rss`，取峰值；
 * - check / build 的墙钟时间（没有预算，只作归因）；
 * - B-01 / B-02 依赖 `media` 的派生档，B-04 依赖 Studio 预览，二者尚未实现，
 *   在结果 JSON 里明确标 `not-measurable` 并写原因——不拿别的数字冒充。
 */
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { cpus, platform, release, tmpdir, totalmem } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';

import { describe, expect, it } from 'vitest';

import { gitInit } from '../../packages/git-service/src/index.js';
import { main } from '../../packages/skill-cli/src/main.js';

import { makeDeps } from '../unit/skill-cli/helpers.js';

const FIXTURE = join(process.cwd(), 'tests', 'fixtures', 'typical');
const RUNS = 3;
const SAMPLE_MS = 50;

interface RunRecord {
  readonly checkMs: number;
  readonly buildMs: number;
  readonly buildRssPeakMb: number;
}

function median(values: readonly number[]): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

async function invoke(args: string[], cwd: string): Promise<{ code: number; out: string }> {
  const { deps, out } = makeDeps(cwd);
  const code = await main(args, deps);
  return { code, out: out.join('') };
}

describe('G-12 性能测量', () => {
  it('测 typical 样本的 check / build 与构建期 RSS 峰值', async () => {
    const work = mkdtempSync(join(tmpdir(), 'psb-perf-fixture-'));
    const dir = join(work, 'typical');
    cpSync(FIXTURE, dir, { recursive: true });
    const init = await gitInit(dir);
    expect(init.ok).toBe(true);

    const runs: RunRecord[] = [];
    try {
      for (let index = 0; index < RUNS; index += 1) {
        rmSync(join(dir, 'dist'), { recursive: true, force: true });

        const checkStart = performance.now();
        const checked = await invoke(['check', '--root', dir], dir);
        const checkMs = performance.now() - checkStart;
        expect(checked.code).toBe(0);

        let rssPeak = 0;
        const sampler = setInterval(() => {
          rssPeak = Math.max(rssPeak, process.memoryUsage().rss);
        }, SAMPLE_MS);
        const buildStart = performance.now();
        const built = await invoke(['build', '--root', dir], dir);
        const buildMs = performance.now() - buildStart;
        clearInterval(sampler);

        expect(built.code).toBe(0);
        runs.push({
          checkMs: round(checkMs),
          buildMs: round(buildMs),
          buildRssPeakMb: round(rssPeak / 1024 / 1024),
        });
      }
    } finally {
      rmSync(work, { recursive: true, force: true });
    }

    const result = {
      machine: {
        platform: `${platform()} ${release()}`,
        cpuModel: cpus()[0]?.model ?? 'unknown',
        cpus: cpus().length,
        memBytes: totalmem(),
        node: process.version,
      },
      sample: 'tests/fixtures/typical（双语、5 类页面）',
      runs,
      info: {
        checkMs: median(runs.map((run) => run.checkMs)),
        buildMs: median(runs.map((run) => run.buildMs)),
        buildRssPeakMb: median(runs.map((run) => run.buildRssPeakMb)),
      },
      budgets: {
        'B-01': {
          title: '导入 50 张图',
          limit: '≤90s',
          status: 'not-measurable',
          reason: 'media 的派生档（planVariants）尚未实现，导入链路不存在',
        },
        'B-02': {
          title: '单图派生',
          limit: '≤2s/张',
          status: 'not-measurable',
          reason: 'media 的派生档（planVariants）尚未实现',
        },
        'B-03': {
          title: '内存峰值（构建 typical 场景）',
          limit: '≤1GB',
          status: 'measured',
          measured: `${String(median(runs.map((run) => run.buildRssPeakMb)))}MB`,
        },
        'B-04': {
          title: '预览首屏',
          limit: '≤1.5s',
          status: 'not-measurable',
          reason: 'Studio 预览与 .preview/ 尚未实现（阶段 2）',
        },
      },
    };

    const target = process.env['PERF_RESULT'];
    if (target !== undefined && target !== '') {
      writeFileSync(target, `${JSON.stringify(result, null, 2)}\n`, 'utf8');
    }
    console.log(`PERF_RESULT ${JSON.stringify(result)}`);
    // 预算本身不在这里判红（§3.4）；只要求采样有值，避免脚本「跑了但什么也没测」。
    expect(result.info.buildMs).toBeGreaterThan(0);
    expect(result.info.buildRssPeakMb).toBeGreaterThan(0);
  });
});
