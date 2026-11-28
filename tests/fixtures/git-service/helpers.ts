/**
 * git-service 单测夹具：仓外专用目录下的**真**临时仓。
 *
 * 规格：testing.md §7.3——所有 `F-GIT-*` 只对本地临时仓操作，**禁止碰本仓库的 `.git`**，
 * 也禁止依赖全局 `user.name`（身份一律写进临时仓自己的配置）。
 *
 * r107：临时仓从 `tests/.tmp` 移到系统临时目录的 `psb-tests/` 专用根，并逐级断言没有
 * `.git` 祖先。这样即使超时清理抢先删除子仓，Git 也不可能向上发现开发仓。
 */

import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

import { gitInit, runGit } from '../../../packages/git-service/src/index.js';
import { makeOutsideRepoDir } from '../../support/scene.js';

/** 在仓外专用根下建一个唯一临时目录，路径登记进 `created` 供 afterEach 清理。 */
export async function makeTempDir(bucket: string, created: string[]): Promise<string> {
  const dir = await makeOutsideRepoDir(`git-service-${bucket}`);
  created.push(dir);
  return dir;
}

/** Windows 上句柄释放有延迟，删目录要带重试。 */
export async function removeTempDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
}

/**
 * 建一个真的 git 仓。
 *
 * 身份用**仓内** `git config` 写死：既满足 §7.3「不依赖全局 user.name」，也不会污染
 * 用户机器上的全局配置。
 */
export async function initTestRepo(created: string[]): Promise<string> {
  const root = await makeTempDir('git-service', created);
  await gitInit(root, { initialBranch: 'main' });

  const settings: readonly (readonly [string, string])[] = [
    ['user.name', '测试用户'],
    ['user.email', 'test@example.invalid'],
    ['commit.gpgsign', 'false'],
    ['core.autocrlf', 'false'],
  ];
  for (const [key, value] of settings) {
    const result = await runGit(root, ['config', key, value]);
    if (result.exitCode !== 0) {
      throw new Error(`临时仓 git config ${key} 失败: ${result.stderr}`);
    }
  }

  return root;
}

/** 写一个仓内文件（自动建父目录，内容是正好一份、无 BOM、LF 结尾）。 */
export async function writeRepoFile(
  root: string,
  relativePath: string,
  content: string,
): Promise<void> {
  const target = join(root, relativePath);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, `${content}\n`, 'utf8');
}

/** 读 stdout 时统一去掉末尾换行，断言里少一堆 `\n`。 */
export function trimStdout(stdout: string): string {
  return stdout.replace(/\r\n/g, '\n').replace(/\n+$/, '');
}
