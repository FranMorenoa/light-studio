/**
 * 公开站视觉夹具的构建入口（B2 S0）——由 `prepare-site.mjs` 经 Vite SSR 加载器执行。
 *
 * 为什么经过 Vite：`@psb/skill-cli` 等内核包在开发期按 `@psb/source` 条件直接解析到
 * TS 源码（D-060），裸 Node 吃不下 `.js` 说明符指向的 `.ts`；`apps/studio/scripts/serve.mjs`
 * 已用同一套 `createServer + ssrLoadModule` 机制，这里照搬，不另起炉灶。
 *
 * 做两件事：
 * 1. `deriveOriginals`：按导入链的同一口径（`apps/studio/src/server/import.ts` 的
 *    `writePublicVariants`）把 `assets/originals/` 派生进 `assets/public/<sha>/<w>.<ext>`。
 *    夹具只带原图不带派生图，构建的 `copyAssets` 只搬盘上存在的档位——不派生的话
 *    页面引用的 `srcset` 全部 404，截图全是破图。
 * 2. `buildSite`：直接调 `runBuild`（Studio 服务构建走的就是这一个函数，
 *    `apps/studio/src/server/state.ts` 的 `startBuild`），产出正式目录 `dist/<locale>/`。
 *    时钟与 ULID 注入固定值：`builtAt` / `buildId` 只做展示，但固定下来能让两次
 *    准备产出逐字节可比的清单，基线 diff 里不会混进时间噪声。
 */
import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';

import { planVariants, readImageMeta, renderVariants } from '../../packages/media/src/index.js';
import { runBuild, systemDeps } from '../../packages/skill-cli/src/index.js';
import type { KernelDeps } from '../../packages/skill-cli/src/index.js';

/** 固定时钟（同 `tests/unit/skill-cli/helpers.ts` 的 `FIXED_NOW`）。 */
const FIXED_NOW = new Date('2026-10-18T00:00:00.000Z');

/** 固定 ULID 序列：字符都在 Crockford 集内，buildId / taskId 可复现。 */
function fixedDeps(repoRoot: string, projectRoot: string): KernelDeps {
  const counter = { value: 0 };
  return systemDeps({
    builtinTemplatesDir: join(repoRoot, 'tests', 'fixtures', 'legacy-test-templates'),
    now: () => FIXED_NOW,
    newId: () =>
      `01JD8Q2W3X4Y5Z6A7B8C9D0${String((counter.value += 1)).padStart(2, '0')}F`.slice(0, 26),
    cwd: projectRoot,
    stdout: (text: string) => {
      process.stdout.write(text);
    },
    stderr: (text: string) => {
      process.stderr.write(text);
    },
  });
}

/** 派生 `assets/originals/` 全部原图；返回派生的原图张数。 */
export async function deriveOriginals(projectRoot: string): Promise<number> {
  const originalsDir = join(projectRoot, 'assets', 'originals');
  const names = await readdir(originalsDir);
  let count = 0;
  for (const name of names) {
    const dot = name.lastIndexOf('.');
    if (dot <= 0) {
      continue;
    }
    const sha = name.slice(0, dot);
    if (!/^[0-9a-f]{64}$/u.test(sha)) {
      continue;
    }
    const absPath = join(originalsDir, name);
    const meta = await readImageMeta(absPath);
    await renderVariants(
      {
        absPath,
        sha256: sha,
        outDir: join(projectRoot, 'assets', 'public', sha),
        naming: 'public',
      },
      planVariants(meta),
    );
    count += 1;
  }
  return count;
}

/** 跑一次正式构建（`dist/<locale>/`），返回 languages 与页数摘要文本。 */
export async function buildSite(repoRoot: string, projectRoot: string): Promise<string> {
  const outcome = await runBuild(
    { cwd: projectRoot, deps: fixedDeps(repoRoot, projectRoot), json: true },
    {
      global: { root: projectRoot, waitSeconds: 0, noCommit: true, quiet: true },
      build: { locales: [], preview: false, allowPartial: false },
    },
  );
  // `CommandOutcome.kind === 'none'` 才是成功（skill-cli types.ts：kind 即退出码语义）。
  if (outcome.kind !== 'none') {
    throw new Error(
      `runBuild 失败（errorKind=${String(outcome.failure?.errorKind)}）：${JSON.stringify(
        outcome.failure ?? null,
      )}`,
    );
  }
  const value = outcome.value as {
    readonly buildId?: unknown;
    readonly locales?: readonly string[];
  };
  return `buildId=${String(value.buildId)} locales=${(value.locales ?? []).join(',')}`;
}

/** 供 .mjs 侧统计 originals 目录（打印用）。 */
export async function countOriginals(projectRoot: string): Promise<number> {
  const names = await readdir(join(projectRoot, 'assets', 'originals'));
  return names.filter((name) => /^[0-9a-f]{64}\.[A-Za-z]+$/u.test(basename(name))).length;
}
