/**
 * 单测夹具：临时目录 + 一个合法的 `project.json`。
 *
 * 规格：docs/dev/testing.md §3.3（`tests/.tmp/**` 是运行时工作副本，不进 Git）、
 * §11 反例 7（测试不许自己重算期望值——所以文件名、形状都从包里取常量与构造函数，
 * 不在测试里手写一份「另一套真相」）。
 */

import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import { PROJECT_FILE_NAME, type Project } from '../../../packages/project-io/src/index.js';
import { makeOutsideRepoDir } from '../../support/scene.js';

/** 一个合法 ULID（26 字符、Crockford base32，不含 I / L / O / U）。 */
export const ULID = '01J9Z6Q8V3XK2M4N5P7R9T1W2Y';

/** 另一个合法 ULID，用于需要两个实体 id 的用例。 */
export const ULID_ALT = '01J9Z6Q8V3XK2M4N5P7R9T1W2Z';

/**
 * 在系统临时目录的 `psb-tests/project-io-<bucket>-*` 下建一个唯一目录，并把路径
 * 登记进 `created`，由调用方的 `afterEach` 统一删除。
 *
 * r111：不再落在开发仓工作树内的 `tests/.tmp`。两套测试/两次运行共用固定 bucket
 * 会互相删除（migration-history 的 conflict 用例因此超时 + EBUSY）；仓外唯一根
 * 同时保证即使清理抢跑，Git 也不会向上发现父仓。
 */
export async function makeTempDir(bucket: string, created: string[]): Promise<string> {
  const dir = await makeOutsideRepoDir(`project-io-${bucket}`);
  created.push(dir);
  return dir;
}

/** Windows 上句柄释放有延迟，删目录要带重试。 */
export async function removeTempDir(dir: string): Promise<void> {
  await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
}

/** 一个形状合法的项目文档（`data-model.md` §6.4）。 */
export function sampleProject(overrides: Partial<Project> = {}): Project {
  return {
    schemaVersion: 1,
    site: {
      name: '林小满摄影',
      author: '林小满',
      sourceLocale: 'zh',
      locales: ['zh', 'en'],
      preset: 'editorial',
      favicon: null,
      footer: { zh: '© 2026 林小满' },
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [{ pageId: ULID, label: { zh: '首页', en: 'Home' }, order: 0 }],
    addresses: { zh: { [ULID]: 'home' }, en: { [ULID]: 'home' } },
    ...overrides,
  };
}

/** 把样例项目直接写成磁盘上的 `project.json`（绕开被测的写入函数，用于构造前置状态）。 */
export async function writeSampleProject(
  root: string,
  overrides: Partial<Project> = {},
): Promise<void> {
  await writeFile(
    join(root, PROJECT_FILE_NAME),
    `${JSON.stringify(sampleProject(overrides), null, 2)}\n`,
    'utf8',
  );
}
