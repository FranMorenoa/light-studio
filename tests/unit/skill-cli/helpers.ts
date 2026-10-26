/**
 * skill-cli 测试的公共脚手架。
 *
 * 三条约定：
 * 1. 一切都落在 `tests/.tmp/skill-cli/**`（仓库根 `.gitignore` 已忽略 `tests/.tmp`），
 *    绝不在真实用户目录里写东西；
 * 2. 时钟与 id 都注入，测试里不出现「今天」或随机 ULID；
 * 3. 断言的是**契约**（退出码、信封字段、盘上有没有这个文件），不是实现细节。
 */

import { cp, mkdir, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

import type { KernelDeps } from '../../../packages/skill-cli/src/index.js';

export const REPO_ROOT = process.cwd();
export const MINIMAL_FIXTURE = join(REPO_ROOT, 'tests', 'fixtures', 'minimal');
export const TYPICAL_FIXTURE = join(REPO_ROOT, 'tests', 'fixtures', 'typical');
export const BUILTIN_TEMPLATES = join(REPO_ROOT, 'apps', 'site-runtime', 'templates');
export const TMP_ROOT = join(REPO_ROOT, 'tests', '.tmp', 'skill-cli');

/** 固定的时钟：契约里 `builtAt`/`checkedAt` 只作展示，测试不依赖真实时间。 */
export const FIXED_NOW = new Date('2026-10-18T00:00:00.000Z');

/** 造一套可观测的 `KernelDeps`；`overrides` 只覆盖测试关心的项。 */
export function makeDeps(
  cwd: string,
  overrides: Partial<KernelDeps> = {},
): { deps: KernelDeps; out: string[]; err: string[] } {
  const out: string[] = [];
  const err: string[] = [];
  let counter = 0;

  const deps: KernelDeps = {
    version: '0.0.0-test',
    appVersion: '0.0.0-test',
    builtinTemplatesDir: BUILTIN_TEMPLATES,
    now: () => FIXED_NOW,
    newId: () => {
      counter += 1;
      return `01JD8Q2W3X4Y5Z6A7B8C9D0${String(counter).padStart(2, '0')}F`.slice(0, 26);
    },
    env: {},
    cwd,
    stdout: (text) => out.push(text),
    stderr: (text) => err.push(text),
    ...overrides,
  };
  return { deps, out, err };
}

/** Windows 上句柄释放有延迟，删目录要带重试（同 `tests/fixtures/git-service/helpers.ts`）。 */
export async function freshDir(name: string): Promise<string> {
  const dir = join(TMP_ROOT, name);
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  await mkdir(dir, { recursive: true });
  return dir;
}

/**
 * 把 `tests/fixtures/minimal` 复制到一个临时项目根。
 *
 * 逐项复制而不是 `cp(MINIMAL_FIXTURE, dir)`：`fs.cp` 在目标目录已存在时会把**源目录
 * 本身**放进去（变成 `dir/minimal/project.json`），项目根就凭空多了一层，所有命令都会
 * 判成 `not-a-project`。
 */
export async function copyMinimalFixture(name: string): Promise<string> {
  const dir = await freshDir(name);
  for (const entry of await readdir(MINIMAL_FIXTURE)) {
    await cp(join(MINIMAL_FIXTURE, entry), join(dir, entry), { recursive: true });
  }
  return dir;
}

/** 把 `tests/fixtures/typical`（零诊断、多页多作品带图）复制到临时项目根。 */
export async function copyTypicalFixture(name: string): Promise<string> {
  const dir = await freshDir(name);
  for (const entry of await readdir(TYPICAL_FIXTURE)) {
    await cp(join(TYPICAL_FIXTURE, entry), join(dir, entry), { recursive: true });
  }
  return dir;
}

/** 测试结束时清干净；失败也清（`afterEach` 里调用）。 */
export async function removeDir(dir: string): Promise<void> {
  if (existsSync(dir)) {
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
  }
}
