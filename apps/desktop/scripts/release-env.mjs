/**
 * 版本化发布目录（Wave 10 / S1）：`release/<version>-<shortSha>`。
 *
 * `version` 取 `apps/desktop/package.json`，`shortSha` 取当前 HEAD 前 7 位；
 * `PSB_RELEASE_ID` 可覆盖，用于同一提交重跑（例如宿主锁住上一次目录时）。
 * 只接受单层目录名，防止覆盖参数把产物写到 `release/` 之外。
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function readJson(file) {
  return JSON.parse(readFileSync(file, 'utf8'));
}

export function gitOutput(repoRoot, args) {
  const result = spawnSync('git', args, {
    cwd: repoRoot,
    encoding: 'utf8',
    windowsHide: true,
  });
  if (result.status !== 0) {
    const detail = (result.stderr ?? '').trim();
    throw new Error(`git ${args.join(' ')} 失败${detail.length > 0 ? `：${detail}` : ''}`);
  }
  return result.stdout.trim();
}

export function resolveReleaseId({ version, shortSha, env = process.env }) {
  const override = env.PSB_RELEASE_ID?.trim();
  if (override !== undefined && override.length > 0) {
    if (
      override === '.' ||
      override === '..' ||
      /[\\/]/.test(override) ||
      [...override].some((char) => char.charCodeAt(0) < 0x20) ||
      /[. ]$/.test(override)
    ) {
      throw new Error(`PSB_RELEASE_ID 必须是 release/ 下的单层目录名，收到：${override}`);
    }
    return override;
  }
  return `${version}-${shortSha}`;
}

/** 返回 `{ releaseId, version, shortSha, dir }`；目录不创建，交给 electron-builder。 */
export function resolveReleaseDir({ appDir, repoRoot, env = process.env }) {
  const version = readJson(join(appDir, 'package.json')).version;
  const shortSha = gitOutput(repoRoot, ['rev-parse', '--short=7', 'HEAD']);
  const releaseId = resolveReleaseId({ version, shortSha, env });
  return {
    releaseId,
    version,
    shortSha,
    dir: resolve(appDir, 'release', releaseId),
  };
}
