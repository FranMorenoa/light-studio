/**
 * `psb export` —— 打包既有 `dist/` 为 zip（ADR-0037 §2.3 ⑬）。
 *
 * 产品边界（规划清单 §4-2）：**不是代部署**——不联网、不要账号、不产生「已上线」状态，
 * 出口只能是用户手里的 zip 文件。所以本命令：
 * - **不构建**：`dist/` 缺失就是 `precondition: 'dist-missing'`（退出码 2），绝不顺手构建；
 * - **不取锁、不写项目内容文件、不产生 Git 记录**（skill-commands.md §7：zip 是产物不是
 *   项目文件，不入 Git）；
 * - `--out` 已存在即 `usage`（退出码 2），不静默覆盖。
 *
 * zip 内布局与 `dist/` 一致，解压即得可部署目录。是否含 `publish-record.json` /
 * `dist/.trash` 等边角，ADR-0037 §8.4 未决——本实现取字面口径：`dist/` 下有什么打包什么
 * （手记已记待拍板）。
 */

import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, sep } from 'node:path';

import { isProjectRoot } from '@psb/project-io';

import type { ExportArgs, GlobalArgs } from '../args.js';
import { preconditionError, usageError, type CliFailure } from '../errors.js';
import { versionGate } from '../project.js';
import { dosDateTimeOf, createZip, type ZipEntryInput } from '../zip.js';
import { failed, succeeded, type CommandContext, type CommandOutcome } from '../types.js';

const DIST_DIR = 'dist';

export async function runExport(
  ctx: CommandContext,
  input: { readonly global: GlobalArgs; readonly exportArgs: ExportArgs },
): Promise<CommandOutcome> {
  const root = input.global.root;

  // 只读前置：版本门与项目根照走（§3.1 通用前提：除 init 外要求 project.json 存在），
  // 但不取锁——export 不写项目里的任何东西。
  const gate = await versionGate(root);
  if (gate !== null) {
    return failed(gate);
  }
  if (!(await isProjectRoot(root))) {
    return failed(preconditionError('not-a-project', root));
  }

  const distRoot = join(root, DIST_DIR);
  let distStat;
  try {
    distStat = await stat(distRoot);
  } catch {
    return failed(preconditionError('dist-missing', DIST_DIR));
  }
  if (!distStat.isDirectory()) {
    return failed(preconditionError('invalid-state', DIST_DIR));
  }

  // `--out` 相对路径按 cwd 解析：§3.1 只对 `--root` 定义「相对项目根」，
  // 输出文件是用户手边的产物，跟随执行目录更符合直觉。
  const outPath = isAbsoluteOut(ctx.cwd, input.exportArgs.out);
  try {
    if ((await stat(outPath)).isFile()) {
      return failed(
        usageError({
          arg: '--out',
          expected: '不存在的输出路径（不静默覆盖）',
          received: input.exportArgs.out,
        }),
      );
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      return failed(envFailure(error));
    }
  }

  // —— 收集 dist/ 下的全部文件（含子目录；.staging 残留等按字面口径一并打包，§8.4 未决）——
  const files: { name: string; path: string }[] = [];
  await walk(distRoot, '', files);

  const { dosDate, dosTime } = dosDateTimeOf(ctx.deps.now());
  const entries: ZipEntryInput[] = [];
  for (const file of files) {
    const data = new Uint8Array(await readFile(file.path));
    entries.push({ name: file.name, data, dosDate, dosTime });
  }

  let archive;
  try {
    archive = createZip(entries);
  } catch (error) {
    return failed(envFailure(error));
  }

  try {
    await writeFile(outPath, archive.bytes);
  } catch (error) {
    return failed(envFailure(error));
  }

  if (!input.global.quiet) {
    ctx.deps.stderr(`psb: export：${archive.entries} 个文件 → ${input.exportArgs.out}\n`);
  }
  return succeeded({
    out: input.exportArgs.out,
    files: archive.entries,
    bytes: archive.bytes.byteLength,
  });
}

async function walk(
  dir: string,
  prefix: string,
  out: { name: string; path: string }[],
): Promise<void> {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const entry of entries) {
    const absolute = join(dir, entry.name);
    const name = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      await walk(absolute, name, out);
    } else if (entry.isFile()) {
      out.push({ name, path: absolute });
    }
  }
}

/** `--out` 相对路径按 cwd 解析（`--root` 才按项目根；§3.1 只对 `--root` 做绝对化）。 */
function isAbsoluteOut(cwd: string, raw: string): string {
  const normalized = raw.replaceAll(sep, '/');
  return /^[a-zA-Z]:\//u.test(normalized) || normalized.startsWith('/') ? raw : join(cwd, raw);
}

function envFailure(error: unknown): CliFailure {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === 'ENOSPC') {
    return { errorKind: 'env', params: { reason: 'disk-full' } };
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return { errorKind: 'env', params: { reason: 'permission-denied' } };
  }
  return {
    errorKind: 'env',
    params: {
      reason: 'io-error',
      ...(error instanceof Error ? { stderrTail: error.message } : {}),
    },
  };
}
