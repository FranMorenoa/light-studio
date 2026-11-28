/**
 * `psb build`——把内容渲染成静态产物（skill-commands.md §5.3）。
 *
 * 编排顺序是有理由的，别调换：
 * 1. 版本闸 + 读五类输入（只读，失败早退，不碰锁也不碰盘）；
 * 2. 语言校验：没在 `project.site.locales` 里声明过就不许建（§5.3）；
 * 3. 输入侧检查（save/relation/source）：有阻断且没 `--allow-partial` 就一个字节都不写；
 * 4. 取写锁，锁内**先在内存算完所有语言**，任何一步失败都不让 dist 见到半个产物；
 * 5. staging → 两次 rename 落地（build-output.md §6），失败清 staging；
 * 6. 出锁后再提交输入侧（§7）：构建本身已经成功，git 失败只报 env，不回滚产物。
 *
 * 渲染与落盘的实现共享在 `build-shared.ts`（Wave 5 起 `publish` 也走同一条流水线）；
 * 本文件只剩命令自己的编排逻辑。
 */

import { join } from 'node:path';
import { isBlockProject } from '../block-source.js';
import { runBlockBuild } from './block-build.js';

import type { ProjectLayers } from '../project.js';
import { loadLayers } from '../project.js';

import type { BuildArgs, GlobalArgs } from '../args.js';
import type { CliFailure } from '../errors.js';
import { diagnosticsError, internalError } from '../errors.js';
import { withWriteLock } from '../lock.js';
import type { CommandContext, CommandOutcome } from '../types.js';
import { failed, succeeded } from '../types.js';
import {
  DIST_DIR,
  PREVIEW_DIR,
  describe,
  distinctLocales,
  inputDiagnostics,
  loadPresetOf,
  note,
  planLocale,
  recordInputs,
  stampOf,
  undeclaredLocale,
  writeIndex,
  writeLocale,
  type ArtifactRecord,
  type BuildReport,
  type LocalePlan,
} from './build-shared.js';

/** `ProjectLayers`（`loadLayers` 成功值的类型）。 */
type Layers = ProjectLayers;

/**
 * `psb build` 的命令入口（skill-commands.md §5.3）。
 *
 * 退出码：0 成功（可能带 warning/info）；1 有阻断诊断且没 `--allow-partial`；
 * 2 前置条件（未声明语言等）；3 拿不到写锁；4 渲染/落盘/环境；5 未预期异常；6 版本过新。
 */
export async function runBuild(
  ctx: CommandContext,
  input: { readonly global: GlobalArgs; readonly build: BuildArgs },
): Promise<CommandOutcome> {
  const { global, build } = input;
  const root = global.root;

  try {
    if (await isBlockProject(root)) return await runBlockBuild(ctx, input);
    // 1. 版本闸 + 读盘：`loadLayers` 内部先跑版本门，项目文件比本工具新就直接 6（§3.3）。
    const layers = await loadLayers(root);
    if (!layers.ok) {
      return failed(layers.failure);
    }

    // 2. 语言校验：`--locale` 只能挑已声明的；未声明的不是用法错误而是项目诊断（§5.3）。
    const declared = layers.value.project.site.locales;
    const locales = dedupe(build.locales.length > 0 ? build.locales : declared);
    const undeclared = locales.filter((locale) => !declared.includes(locale));
    if (undeclared.length > 0) {
      return failed(
        diagnosticsError(undeclared.map((locale) => undeclaredLocale(locale, declared))),
      );
    }

    // 3. 输入侧检查：在锁外做（只读），有阻断就别取锁、别写盘。
    const checked = await inputDiagnostics(ctx, layers.value);
    if (!checked.ok) {
      return failed(checked.failure);
    }
    if (checked.value.length > 0 && !build.allowPartial) {
      return failed(diagnosticsError(checked.value));
    }

    // 4. 写锁：写命令进入 §4.2 的权限判定，等不到就是 3（§4.6 只读轮询，不做写）。
    const locked = await withWriteLock(
      root,
      {
        appVersion: ctx.deps.appVersion,
        ...(global.session === undefined ? {} : { sessionId: global.session }),
      },
      { waitSeconds: global.waitSeconds },
      async () => renderToDist(ctx, { global, build, layers: layers.value, locales }),
    );
    if (!locked.ok) {
      return failed(locked.failure);
    }
    if (!locked.value.ok) {
      return failed(locked.value.failure);
    }
    const report = locked.value.value;

    // 5. git：提交的是**输入侧**（§7）。产物已经落盘，这里失败不回滚。
    const recorded = await recordInputs(ctx, {
      command: 'build',
      global,
      summary: `构建 ${
        build.locales.length > 0 ? build.locales.join('、') : '全部语言'
      } 的静态产物`,
      details: {
        locales: distinctLocales(report.artifacts),
        pages: report.artifacts.reduce((sum, artifact) => sum + artifact.pages, 0),
        warnings: report.artifacts.reduce((sum, artifact) => sum + artifact.warnings, 0),
        preview: build.preview ? 'yes' : 'no',
      },
    });
    if (!recorded.ok) {
      return failed(recorded.failure);
    }

    return succeeded({
      locales: [...locales],
      preview: build.preview,
      buildId: report.buildId,
      artifacts: report.artifacts.map(({ locale, dir, pages, warnings }) => ({
        locale,
        dir,
        pages,
        warnings,
      })),
      committed: recorded.value !== null,
      ...(recorded.value === null ? {} : { commit: recorded.value }),
    });
  } catch (error) {
    // 走到这里说明上面没分类住的异常——按 §3.3 那是 bug（5），不能变成崩溃栈。
    note(ctx, false, `psb: 构建内部错误：${describe(error)}\n`);
    return failed(internalError('build'));
  }
}

function dedupe(values: readonly string[]): string[] {
  return [...new Set(values)];
}

/**
 * 锁内主流程：加载预设 → 逐语言在内存里 compose + render → 逐个 staging 落地。
 *
 * 为什么全部语言先算完再写：多语言是「一次构建」，写到一半失败会让 dist 出现
 * 新旧的混合体，比整批不写更难收拾（build-output.md §6 的 staging 规则就是为这个）。
 */
async function renderToDist(
  ctx: CommandContext,
  options: {
    readonly global: GlobalArgs;
    readonly build: BuildArgs;
    readonly layers: Layers;
    readonly locales: readonly string[];
  },
): Promise<
  | { readonly ok: true; readonly value: BuildReport }
  | { readonly ok: false; readonly failure: CliFailure }
> {
  const { global, build, layers, locales } = options;
  const root = layers.root;

  const preset = await loadPresetOf(ctx, root, layers.project.site.preset);
  if (!preset.ok) {
    return preset;
  }

  // 一次构建一个 buildId：它是「这一批产物」的身份，跨语言共用（build-output.md §3）。
  const buildId = ctx.deps.newId();
  // 模板源码也是输入：templates scope 的指纹与 renderer 版本感知都靠它（§7 的 input 侧）。
  const sourceFiles = [...layers.sourceFiles, ...preset.sourceFiles];

  const plans: LocalePlan[] = [];
  for (const locale of locales) {
    const plan = await planLocale(ctx, {
      layers,
      bundle: preset.bundle,
      buildId,
      locale,
      sourceFiles,
      allowPartial: build.allowPartial,
      // 旧地址页的旧 slug 来源（build-output.md §9 / ADR-0048）：preview 构建与正式
      // 产物物理分离（C4），各自对照各自的上一版——preview 读 `.preview` 系，不串。
      prevLocaleDir: join(root, DIST_DIR, ...(build.preview ? [PREVIEW_DIR] : []), locale),
    });
    if (!plan.ok) {
      return { ok: false, failure: plan.failure };
    }
    plans.push(plan.value);
  }

  const distRoot = join(root, DIST_DIR);
  // 名字里的时间戳用定长数字串：Windows 不许冒号，字典序还得等于时间序（trash 保留策略要用）。
  const stamp = stampOf(ctx.deps.now());
  const artifacts: ArtifactRecord[] = [];

  for (const plan of plans) {
    const written = await writeLocale(ctx, {
      root,
      distRoot,
      stamp,
      plan,
      // 清单里的路径是产物路径（`assets/<sha12>-<w>.<ext>`，D-099），源文件在
      // `assets/public/<sha>/<w>.webp`；搬文件时按 assetId + w + format 回查，不按清单路径猜。
      assetFiles: layers.assetFiles,
      preview: build.preview,
      quiet: global.quiet,
    });
    if (!written.ok) {
      return { ok: false, failure: written.failure };
    }
    artifacts.push(written.value);
    note(
      ctx,
      global.quiet,
      `psb: ${plan.locale} 已写入 ${written.value.dir}（${written.value.pages} 页）\n`,
    );
  }

  const indexed = await writeIndex(ctx, distRoot, buildId, artifacts);
  if (!indexed.ok) {
    return { ok: false, failure: indexed.failure };
  }
  if (build.preview) {
    note(
      ctx,
      global.quiet,
      `psb: 预览产物在 ${join(DIST_DIR, PREVIEW_DIR)}，不会被发布（build-output.md §6）\n`,
    );
  }
  return { ok: true, value: { buildId, artifacts } };
}
