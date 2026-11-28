/**
 * init 的 `.gitignore` 忽略回收区（ADR-0038 §2.2）。
 *
 * 用 `git check-ignore` 对**真实 git** 验证忽略生效——读文件内容只能证明「写了这行」，
 * 证明不了「git 真的会忽略」。init 即便 `--no-commit` 也照跑 `git init`（§5.1），
 * 所以临时目录里有真仓可用。不新增诊断 code（红线 4）。
 */

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { runGit } from '../../../packages/git-service/src/index.js';
import { main } from '../../../packages/skill-cli/src/main.js';
import {
  freshDir,
  makeDeps,
  removeDir,
  setupApprovedFamily,
  type TestStyleFamily,
} from './helpers.js';

const dirs: string[] = [];
afterEach(async () => {
  for (const dir of dirs.splice(0)) {
    await removeDir(dir);
  }
});

describe('init 写下的 .gitignore 忽略回收区（ADR-0038 §2.2）', () => {
  // F1-01 起 init 只写 v2，必须能从 deps 里解析到恰好一个风格族。
  let family: TestStyleFamily;
  beforeAll(async () => {
    family = await setupApprovedFamily();
  });
  afterAll(async () => {
    await family.cleanup();
  });

  it('.gitignore 含 .trash/ 一行，git check-ignore 判 .trash/ 下路径被忽略', async () => {
    const dir = await freshDir('init-gitignore');
    dirs.push(dir);

    const { deps } = makeDeps(dir, { productionStyleFamilyRoots: [family.root] });
    expect(await main(['init', '--root', dir, '--no-commit'], deps)).toBe(0);

    const gitignore = await readFile(join(dir, '.gitignore'), 'utf8');
    expect(gitignore.split(/\r?\n/u)).toContain('.trash/');

    // `git check-ignore -q <path>`：退出码 0 = 被忽略、1 = 不忽略（git 的约定，不是报错）。
    // 路径用 POSIX 分隔符——git 在 Windows 上也按 `/` 解释 pathspec。
    const ignored = await runGit(dir, ['check-ignore', '-q', '.trash/content/works/X.md']);
    expect(ignored.exitCode, '.trash/ 下的路径应被忽略').toBe(0);

    // 对照：正式项目文件不在忽略清单里。
    const tracked = await runGit(dir, ['check-ignore', '-q', join('project.json')]);
    expect(tracked.exitCode, 'project.json 不应被忽略').toBe(1);
  });
});
