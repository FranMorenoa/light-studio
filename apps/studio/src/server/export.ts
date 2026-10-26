/**
 * POST /api/export —— 同步直回的 zip 导出（studio-http.md §3，ADR-0050 / D-189）。
 *
 * 域文件形态与 template.ts / publish.ts 一致：routes.ts 从 StudioService 的公开成员
 * （appVersion / importDeps.now / importDeps.newId）拼参数进来，本文件不碰服务内部。
 * 与 state.ts 的 startBuild / startPublish 相比只有两点不同——
 * - **同步直回**：zip 只读打包 dist/（典型站秒级、无进度语义），不进 runner、不发 SSE；
 * - **不取 `.lock`**（同 `psb export`，skill-commands.md §7：zip 是产物不是项目文件）。
 *
 * 复用 `@psb/skill-cli` 的 `runExport` 是硬要求（ADR-0050 §2.2：命令行与按钮共用同一
 * 实现）。CommandContext 在此就地组装：`systemDeps` 是 skill-cli 公开的**生产依赖工厂**，
 * now / newId / appVersion 从 service 的注入原样透传（时钟同源，测试的固定时钟才生效）；
 * `runExport` 只消费 ctx.cwd（`--out` 相对路径才用它，本文件恒传绝对路径——已知坑：
 * 相对输出按 cwd 解析）、deps.now（zip 内 DOS 时间戳）与 deps.stderr（quiet 下不用）。
 *
 * 输出路径（ADR-0050 §2.2）：`<project>/exports/site-<yyyyMMdd-HHmmss>.zip`，本地时间
 * （Date 的本地字段，不是 toISOString——那是 UTC）；`exports/` 不存在先递归创建；
 * 同名冲突加 `-2`、`-3`… 序号永不覆盖——`runExport` 的 `--out` 已存在即 usage 的 CLI
 * 语义原样保留，唯一名字由本文件先算好再传入。
 */

import { mkdir, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';

import { runExport, systemDeps, type CommandContext } from '@psb/skill-cli';

import { failureOf, ioFailure, type ServiceResult } from './state.js';

/** 成功载荷（studio-http.md §3 /api/export 行）：`out` 是导出文件的**绝对路径**。 */
export interface ExportZipValue {
  readonly out: string;
  readonly files: number;
  readonly bytes: number;
}

/** routes.ts 从 StudioService 公开成员拼的注入面（时钟 / id / 版本与保存链同源）。 */
export interface ExportZipOptions {
  readonly appVersion: string;
  readonly now: () => Date;
  readonly newId: () => string;
}

/**
 * 导出当前项目的 dist/ 为 zip，落到 `<root>/exports/`。
 *
 * 失败信封是 `runExport` 的 `Failure` 经 failureOf **零加工透传**（dist 缺失 →
 * precondition / dist-missing，reason 与 CLI 一致、文案共用）。写盘失败可能留半个
 * zip——除 usage（`--out` 已存在，删了就是删既存文件）外尽力清理半成品；清理失败
 * 不遮掩业务失败。
 */
export async function exportSiteZip(
  root: string,
  options: ExportZipOptions,
): Promise<ServiceResult<ExportZipValue>> {
  let outPath: string;
  try {
    const exportsDir = join(root, 'exports');
    await mkdir(exportsDir, { recursive: true });
    outPath = await nextExportPath(exportsDir, stampOf(options.now()));
  } catch (error) {
    return ioFailure(error);
  }

  const outcome = await runExport(commandContext(options), {
    global: { root, waitSeconds: 0, noCommit: true, quiet: true },
    exportArgs: { out: outPath },
  });

  const value = outcome.value;
  if (isExportValue(value)) {
    return { ok: true, value };
  }
  if (outcome.failure !== undefined) {
    if (outcome.failure.errorKind !== 'usage') {
      // 写盘失败的半成品清理（ADR-0050 §2.2）；usage 是「目标已被占」——绝不能删。
      try {
        await rm(outPath, { force: true });
      } catch {
        // 尽力而为：删不掉（磁盘满 / 句柄滞留）时保留原失败信封，不加第二层错误。
      }
    }
    return failureOf(outcome.failure);
  }
  return failureOf({ errorKind: 'internal', params: { stage: 'export' } });
}

/** `site-<stamp>.zip` 被占就往后找 `site-<stamp>-2.zip`、`-3`…（stat 探测到空位）。 */
async function nextExportPath(exportsDir: string, stamp: string): Promise<string> {
  for (let n = 1; ; n += 1) {
    const suffix = n === 1 ? '' : `-${String(n)}`;
    const candidate = join(exportsDir, `site-${stamp}${suffix}.zip`);
    try {
      await stat(candidate);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return candidate;
      }
      throw error;
    }
  }
}

/** 本地时间的 yyyyMMdd-HHmmss（不用 toISOString——那是 UTC，文件名会漂移一小时带）。 */
function stampOf(now: Date): string {
  const two = (n: number): string => String(n).padStart(2, '0');
  return (
    `${String(now.getFullYear()).padStart(4, '0')}${two(now.getMonth() + 1)}${two(now.getDate())}` +
    `-${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`
  );
}

function commandContext(options: ExportZipOptions): CommandContext {
  return {
    cwd: process.cwd(),
    deps: systemDeps({
      appVersion: options.appVersion,
      now: options.now,
      newId: options.newId,
      // stdout/stderr 是 CLI 的机器接口；与 state.ts 同一口径——服务层一律吞掉。
      stdout: () => {},
      stderr: () => {},
    }),
    json: true,
  };
}

function isExportValue(value: unknown): value is ExportZipValue {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record['out'] === 'string' &&
    typeof record['files'] === 'number' &&
    typeof record['bytes'] === 'number'
  );
}
