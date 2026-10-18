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
 * 本文件是仓库里唯一写 `dist/**` 的地方（`publish` 阶段 2 才接手正式目录）。
 */

import { existsSync } from 'node:fs';
import { copyFile, mkdir, readFile, readdir, rename, rm } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';

import { composeSite, finalizeManifest, serializeManifest } from '@psb/compose';
import type {
  AssetArtifact,
  ComposedPage,
  ComposedSite,
  Diagnostic,
  ScopedSourceFile,
  SiteManifest,
} from '@psb/core-schema';
import { GitServiceError, createGitService, formatCommitMessage } from '@psb/git-service';
import { sha256Hex } from '@psb/media';
import {
  CONTENT_DIR_NAME,
  PROJECT_FILE_NAME,
  canonicalJson,
  writeTextAtomic,
} from '@psb/project-io';
import {
  RENDER_CONTRACT_VERSION,
  renderMovedAlias,
  renderPage,
  renderWithdrawn,
  type RenderContext,
  type RenderedPage,
  type Result,
} from '@psb/site-runtime';
import type { TemplateBundle } from '@psb/templates';
import { TOKEN_NAMES } from '@psb/ui-tokens';
import { createDiagnostic } from '@psb/validation';

import type { BuildArgs, GlobalArgs } from '../args.js';
import { buildCheckInput } from '../check-input.js';
import { blockingDiagnostics, hasRuleCrashed, runChecks, type CheckLevel } from '../check-run.js';
import type { CliFailure } from '../errors.js';
import { diagnosticsError, envError, internalError } from '../errors.js';
import { withWriteLock } from '../lock.js';
import type { ProjectLayers } from '../project.js';
import { loadLayers, versionGate } from '../project.js';
import { loadPreset } from '../templates.js';
import type { CommandContext, CommandOutcome } from '../types.js';
import { failed, succeeded } from '../types.js';

const DIST_DIR = 'dist';
const STAGING_DIR = '.staging';
const PREVIEW_DIR = '.preview';
const TRASH_DIR = '.trash';
const INDEX_FILE = 'build-index.json';
const MANIFEST_FILE = 'site-manifest.json';
const TEMPLATES_DIR = 'templates';
const ENCODER = new TextEncoder();

/** 构建前的输入侧检查等级：不含 publish（CHK-12 要读产物，属于发布前那一轮）。 */
const INPUT_LEVELS: readonly CheckLevel[] = ['save', 'relation', 'source'];

/** 成功值里的单语言摘要（skill-commands.md §5.3）。 */
interface ArtifactSummary {
  readonly locale: string;
  readonly dir: string;
  readonly pages: number;
  readonly warnings: number;
}

/** 内部多带两个字段：`build-index.json` 要记 buildId 与清单摘要。 */
interface ArtifactRecord extends ArtifactSummary {
  readonly buildId: string;
  readonly manifestDigest: string;
}

interface BuildReport {
  readonly buildId: string;
  readonly artifacts: readonly ArtifactRecord[];
}

type Attempt<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly failure: CliFailure };

interface LocalePlan {
  readonly locale: string;
  readonly site: ComposedSite;
  readonly rendered: readonly RenderedPage[];
  readonly manifest: SiteManifest;
}

/** 一次渲染产出的「待落盘计划」：全部算完才允许碰 dist。 */
type PlanResult = Attempt<LocalePlan>;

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
    // 1. 版本闸：项目文件比本工具新就直接 6，连读都不该继续（§3.3）。
    const tooNew = await versionGate(root);
    if (tooNew !== null) {
      return failed(tooNew);
    }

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
    const recorded = await recordInputs(ctx, { global, build, artifacts: report.artifacts });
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

/**
 * 输入侧检查（save/relation/source）。
 *
 * 与 `psb check` 共用同一套规则与装配，只跑三级；`check.rule_crashed` 是规则自己炸了，
 * 属于程序 bug，不能当成「内容有问题」（check-run.ts 的注释也是这么定的）。
 */
async function inputDiagnostics(
  ctx: CommandContext,
  layers: ProjectLayers,
): Promise<Attempt<readonly Diagnostic[]>> {
  try {
    const preset = await loadPreset(presetInput(ctx, layers.root, layers.project.site.preset));
    const checkInput = await buildCheckInput(layers, {
      root: layers.root,
      templates: preset.snapshot,
    });
    const run = runChecks(checkInput, {
      levels: INPUT_LEVELS,
      inputs: layers.sourceFiles.map((file) => ({ path: file.path, sha256: file.sha256 })),
      checkedAt: ctx.deps.now().toISOString(),
      sha256Hex,
    });
    if (hasRuleCrashed(run)) {
      return { ok: false, failure: internalError('build.check') };
    }
    // 结论决定退出码（§3.3）：只有 exitCode===1 才存在 fail 结论，warning/info 不改码。
    return { ok: true, value: run.exitCode === 1 ? blockingDiagnostics(run) : [] };
  } catch (error) {
    note(ctx, false, `psb: 构建前检查未完成：${describe(error)}\n`);
    return { ok: false, failure: internalError('build.precheck') };
  }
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
    readonly layers: ProjectLayers;
    readonly locales: readonly string[];
  },
): Promise<Attempt<BuildReport>> {
  const { global, build, layers, locales } = options;
  const root = layers.root;

  const preset = await loadPreset(presetInput(ctx, root, layers.project.site.preset));
  if (preset.bundle === null) {
    // 模板缺失/损坏由 `project.preset_*` 诊断表达，不是用例外的内部错误（§5.3）。
    return { ok: false, failure: diagnosticsError(preset.diagnostics) };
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
      // `assets/public/<sha>/<w>.webp`；搬文件时按 assetId + w + format 回查源，不按清单路径猜。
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

/** 单语言：compose → 阻塞判定 → render → finalizeManifest。全程不碰盘。 */
async function planLocale(
  ctx: CommandContext,
  options: {
    readonly layers: ProjectLayers;
    readonly bundle: TemplateBundle;
    readonly buildId: string;
    readonly locale: string;
    readonly sourceFiles: readonly ScopedSourceFile[];
    readonly allowPartial: boolean;
  },
): Promise<PlanResult> {
  const { layers, bundle, buildId, locale, sourceFiles } = options;

  const composed = await composeSite({
    project: layers.project,
    pages: [...layers.pages],
    works: [...layers.works],
    collections: [...layers.collections],
    assets: [...layers.assets],
    locale,
    buildId,
    toolVersion: ctx.deps.version,
    renderContractVersion: RENDER_CONTRACT_VERSION,
    sourceFiles: [...sourceFiles],
    assetFiles: layers.assetFiles,
    sha256Hex,
  });
  if (!composed.ok) {
    return { ok: false, failure: diagnosticsError(composed.diagnostics) };
  }
  const site = composed.value;

  // 内容侧阻塞（引用缺失等）：没 `--allow-partial` 就一个字节都不写（§5.3）。
  if (site.blocking.length > 0 && !options.allowPartial) {
    return { ok: false, failure: diagnosticsError(site.blocking) };
  }

  // manifestDigest 让渲染出的页面能自证「我出自哪份清单」，只进渲染数据不进正文（§4.3）。
  const manifestDigest = sha256Hex(ENCODER.encode(canonicalJson(site.manifest)));
  const renderCtx: RenderContext = {
    locale: site.locale,
    sourceLocale: site.sourceLocale,
    basePath: site.basePath,
    manifestDigest,
    tokenNames: TOKEN_NAMES,
  };

  const rendered: RenderedPage[] = [];
  for (const page of site.pages) {
    const attempt = await renderOne(bundle, site, page, renderCtx);
    if (!attempt.ok) {
      // 渲染失败是渲染器的判定（i18n 缺键、插槽对不上等），带诊断回去，不是 internal。
      return { ok: false, failure: diagnosticsError(attempt.diagnostics) };
    }
    rendered.push(attempt.value);
  }

  // builtAt 只做展示、禁止进指纹（build-output.md §3），所以这里用依赖注入的时钟。
  const manifest = finalizeManifest({
    composed: site,
    rendered,
    sha256Hex,
    builtAt: ctx.deps.now().toISOString(),
  });
  return { ok: true, value: { locale, site, rendered, manifest } };
}

/** 按页面种类选渲染入口：旧地址页与撤下页不走模板（ADR-0017 / build-output.md §9）。 */
async function renderOne(
  bundle: TemplateBundle,
  site: LocalePlan['site'],
  page: ComposedPage,
  ctx: RenderContext,
): Promise<Result<RenderedPage>> {
  if (page.kind === 'moved-alias') {
    return renderMovedAlias({ page, ctx });
  }
  if (page.kind === 'withdrawn') {
    return renderWithdrawn({ page, ctx });
  }
  return renderPage({ site, bundle, page, ctx });
}

/**
 * 单语言落盘：staging 里建完整目录树 → 两次 rename 到最终位置（build-output.md §6）。
 *
 * 任何异常都必须先删 staging 再抛（§5.3「staging 必须清理」），否则下次构建会在
 * `.staging/` 里攒下半成品，而它看起来像「正在构建」。
 */
async function writeLocale(
  ctx: CommandContext,
  options: {
    readonly root: string;
    readonly distRoot: string;
    readonly stamp: string;
    readonly plan: LocalePlan;
    /** 项目里派生图的实际位置（`assets/public/<sha>/<w>.webp`），按 `assetId + w` 回查。 */
    readonly assetFiles: ProjectLayers['assetFiles'];
    readonly preview: boolean;
    readonly quiet: boolean;
  },
): Promise<Attempt<ArtifactRecord>> {
  const { root, distRoot, stamp, plan, preview, assetFiles } = options;
  const staging = join(distRoot, STAGING_DIR, `${plan.locale}-${plan.manifest.buildId}`);
  try {
    await mkdir(staging, { recursive: true });
    for (const page of plan.rendered) {
      await writeTextAtomic(join(staging, safeRelative(page.path)), page.html);
    }
    // 清单写 staging 根，和 build-output.md §2 的产物树一致；不做 sitemap（阶段 1 未冻结那部分）。
    const serialized = serializeManifest(plan.manifest);
    await writeTextAtomic(join(staging, MANIFEST_FILE), serialized);
    await copyAssets(root, staging, plan.manifest.assets, assetFiles);

    const target = preview ? join(distRoot, PREVIEW_DIR, plan.locale) : join(distRoot, plan.locale);
    await promote(distRoot, staging, target, plan.locale, stamp);

    return {
      ok: true,
      value: {
        locale: plan.locale,
        dir: toPosix(relative(root, target)),
        pages: plan.manifest.pages.length,
        warnings: totalWarnings(plan.manifest),
        buildId: plan.manifest.buildId,
        manifestDigest: sha256Hex(ENCODER.encode(serialized)),
      },
    };
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    note(ctx, false, `psb: 写 ${plan.locale} 的产物失败：${describe(error)}\n`);
    return { ok: false, failure: envFailure(error) };
  }
}

/**
 * 把渲染期需要的派生图从项目里搬进 staging。
 *
 * 图不在盘上就跳过：`assets/public/` 是可重建的派生目录（project-layout.md §5），
 * 这里不编造字节；缺图会在读产物的检查（CHK-12）里暴露。
 */
async function copyAssets(
  root: string,
  staging: string,
  assets: readonly AssetArtifact[],
  projectFiles: ProjectLayers['assetFiles'],
): Promise<void> {
  for (const asset of assets) {
    // 清单里是产物路径，源文件在项目里另一个目录；按「宽度+格式」回查，不拿清单路径当源
    // （D-099）。同宽固定有 webp/avif 两档，只按宽度做键会互相覆盖（后写赢），把一种
    // 格式的字节拷进另一种格式的产物名。
    const sources = new Map(
      (projectFiles[asset.assetId] ?? []).map((file) => [
        `${String(file.w)}/${file.format}`,
        file.path,
      ]),
    );
    for (const file of asset.files) {
      const sourcePath = sources.get(`${String(file.w)}/${file.format}`);
      if (sourcePath === undefined) {
        continue;
      }
      const source = join(root, safeRelative(sourcePath));
      if (!existsSync(source)) {
        continue;
      }
      const target = join(staging, safeRelative(file.path));
      await mkdir(dirname(target), { recursive: true });
      await copyFile(source, target);
    }
  }
}

/**
 * 两次 rename（build-output.md §6）：Windows 不能 rename 到非空目录，
 * 所以必须先把旧的挪进 `.trash/`，再把 staging 挪到正式位置。
 */
async function promote(
  distRoot: string,
  staging: string,
  target: string,
  locale: string,
  stamp: string,
): Promise<void> {
  if (existsSync(target)) {
    const trash = join(distRoot, TRASH_DIR, `${locale}-${stamp}`);
    await mkdir(join(distRoot, TRASH_DIR), { recursive: true });
    await rename(target, trash);
    await pruneTrash(distRoot, locale);
  }
  await mkdir(dirname(target), { recursive: true });
  await rename(staging, target);
}

/** `.trash/` 只留最近 1 份（build-output.md §2）：够回滚一次，又不至于越攒越大。 */
async function pruneTrash(distRoot: string, locale: string): Promise<void> {
  const trashDir = join(distRoot, TRASH_DIR);
  const entries = await readdir(trashDir, { withFileTypes: true });
  const mine = entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith(`${locale}-`))
    .map((entry) => entry.name)
    .sort();
  for (const name of mine.slice(0, Math.max(0, mine.length - 1))) {
    await rm(join(trashDir, name), { recursive: true, force: true });
  }
}

/**
 * 本机索引 `dist/build-index.json`（build-output.md §2）。
 *
 * 契约只钉了用途（「本机现存哪些语言的产物 + 各自清单摘要」），没钉字段；
 * 这里取最小集合，且**不写进任何 locale 目录、不参与部署**（点号前缀同理）。
 * 是缓存不是真相：坏了就当没有，真相永远是各语言目录里的 `site-manifest.json`。
 */
async function writeIndex(
  ctx: CommandContext,
  distRoot: string,
  buildId: string,
  artifacts: readonly ArtifactRecord[],
): Promise<Attempt<null>> {
  try {
    const indexPath = join(distRoot, INDEX_FILE);
    const previous = await readIndex(indexPath);
    const builtAt = ctx.deps.now().toISOString();
    const formal: Record<string, unknown> = { ...previous.formal };
    const preview: Record<string, unknown> = { ...previous.preview };
    for (const artifact of artifacts) {
      const bucket = artifact.dir.includes(`/${PREVIEW_DIR}/`) ? preview : formal;
      bucket[artifact.locale] = {
        buildId: artifact.buildId,
        dir: artifact.dir,
        pages: artifact.pages,
        warnings: artifact.warnings,
        manifestDigest: artifact.manifestDigest,
        builtAt,
      };
    }
    const body = { schemaVersion: 1, buildId, builtAt, formal, preview };
    await writeTextAtomic(indexPath, canonicalJson(body));
    return { ok: true, value: null };
  } catch (error) {
    note(ctx, false, `psb: 更新 build-index.json 失败：${describe(error)}\n`);
    return { ok: false, failure: envFailure(error) };
  }
}

async function readIndex(
  indexPath: string,
): Promise<{ formal: Record<string, unknown>; preview: Record<string, unknown> }> {
  if (!existsSync(indexPath)) {
    return { formal: {}, preview: {} };
  }
  try {
    const parsed = asRecord(JSON.parse(await readFile(indexPath, 'utf8')));
    return {
      formal: asRecord(parsed?.['formal']) ?? {},
      preview: asRecord(parsed?.['preview']) ?? {},
    };
  } catch {
    // 索引是本地缓存，坏了不该让构建失败——重建一次比报错有用。
    return { formal: {}, preview: {} };
  }
}

/**
 * 提交输入侧（skill-commands.md §7）。
 *
 * 只 stage `project.json` / `content/` / `templates/`：`dist/` 不入库，
 * 所以「输入没变」时重复构建**不产生新提交**（§6 的幂等要求就在这一句）。
 * 提交失败不回滚产物——产物已经正确落盘，git 只是记录失败（env / 4）。
 */
async function recordInputs(
  ctx: CommandContext,
  options: {
    readonly global: GlobalArgs;
    readonly build: BuildArgs;
    readonly artifacts: readonly ArtifactRecord[];
  },
): Promise<Attempt<string | null>> {
  const { global, build, artifacts } = options;
  if (global.noCommit) {
    return { ok: true, value: null };
  }
  const root = global.root;
  try {
    const service = createGitService(root);
    const status = await service.status();
    if (!status.ok) {
      return { ok: false, failure: envError({ reason: 'git-nonzero' }) };
    }
    const dirty = [
      ...status.value.staged,
      ...status.value.unstaged,
      ...status.value.untracked,
    ].filter(isInputPath);
    if (dirty.length === 0) {
      return { ok: true, value: null };
    }

    const message = formatCommitMessage({
      command: 'build',
      // 摘要与 details 里不放时间戳/随机串：§9 断言 6 会逐字比对提交信息（§7）。
      summary: `构建 ${build.locales.length > 0 ? build.locales.join('、') : '全部语言'} 的静态产物`,
      details: {
        locales: distinctLocales(artifacts),
        pages: artifacts.reduce((sum, artifact) => sum + artifact.pages, 0),
        warnings: artifacts.reduce((sum, artifact) => sum + artifact.warnings, 0),
        preview: build.preview ? 'yes' : 'no',
      },
    });

    // `paths` 让 git 只 stage 输入侧，等价于 §7 的「git add project.json/content/templates」。
    const committed = await service.commit({ message, paths: inputPaths(root) });
    if (!committed.ok) {
      // 只有 `.git/index.lock` 会走 Result：§7 明确不重试，直接报 env/git-index-locked。
      return { ok: false, failure: envError({ reason: 'git-index-locked' }) };
    }
    note(ctx, global.quiet, `psb: 已提交输入侧 ${committed.value.id}\n`);
    return { ok: true, value: committed.value.id };
  } catch (error) {
    return { ok: false, failure: gitFailure(error) };
  }
}

/** 输入侧路径；只挑真实存在的，避免 `git add` 对不存在的路径报错。 */
function inputPaths(root: string): readonly string[] {
  return [PROJECT_FILE_NAME, CONTENT_DIR_NAME, TEMPLATES_DIR].filter((path) =>
    existsSync(join(root, path)),
  );
}

function isInputPath(path: string): boolean {
  const normalized = path.replace(/\\/gu, '/');
  return (
    normalized === PROJECT_FILE_NAME ||
    normalized.startsWith(`${CONTENT_DIR_NAME}/`) ||
    normalized.startsWith(`${TEMPLATES_DIR}/`)
  );
}

/** git 异常 → env（§3.4 的 reasons 是闭集合，只认这四个与 git 相关的）。 */
function gitFailure(error: unknown): CliFailure {
  if (error instanceof GitServiceError) {
    const tail = tailOf(error.stderr);
    return envError({
      reason: 'git-nonzero',
      ...(error.exitCode === null ? {} : { exitCode: error.exitCode }),
      ...(tail === '' ? {} : { stderrTail: tail }),
    });
  }
  return internalError('build.git');
}

/** 文件系统异常 → env（4）。磁盘满单独给 reason，其余一律 io-error（§3.4）。 */
function envFailure(error: unknown): CliFailure {
  return envError({ reason: errorCode(error) === 'ENOSPC' ? 'disk-full' : 'io-error' });
}

function errorCode(error: unknown): string | null {
  if (typeof error === 'object' && error !== null && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') {
      return code;
    }
  }
  return null;
}

/** `project.locale_not_declared` 必须是诊断，不是用法错误（§5.3 与 validation 的码表）。 */
function undeclaredLocale(locale: string, declared: readonly string[]): Diagnostic {
  return createDiagnostic({
    code: 'project.locale_not_declared',
    params: { locale, declared: [...declared], path: PROJECT_FILE_NAME },
    target: { kind: 'project', id: 'project' },
  });
}

function presetInput(
  ctx: CommandContext,
  root: string,
  preset: string,
): Parameters<typeof loadPreset>[0] {
  return {
    root,
    userTemplatesDir: join(root, TEMPLATES_DIR),
    preset,
    renderContractVersion: RENDER_CONTRACT_VERSION,
    ...(ctx.deps.builtinTemplatesDir === undefined
      ? {}
      : { builtinTemplatesDir: ctx.deps.builtinTemplatesDir }),
  };
}

/** 产物相对路径必须落在 dist 内；compose 已由 schema 保证，这里是最后一道闸。 */
function safeRelative(path: string): string {
  const normalized = path.replace(/\\/gu, '/');
  if (normalized.startsWith('/') || normalized.split('/').includes('..')) {
    throw new Error(`产物路径越界：${path}`);
  }
  return normalized;
}

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

function stampOf(date: Date): string {
  // 只留数字：既满足 `<locale>-<timestamp>` 的命名，又不带 Windows 路径禁用字符（§2）。
  return date.toISOString().replace(/[^0-9]/gu, '');
}

function totalWarnings(manifest: SiteManifest): number {
  return Object.values(manifest.warnings).reduce((sum, count) => sum + count, 0);
}

function distinctLocales(artifacts: readonly ArtifactRecord[]): string {
  return dedupe(artifacts.map((artifact) => artifact.locale)).join(', ');
}

function dedupe(values: readonly string[]): string[] {
  return [...new Set(values)];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function tailOf(text: string): string {
  return text.trim().split('\n').slice(-3).join('\n');
}

function describe(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

/** 人看的进度只走 stderr（§3.2）；`--quiet` 时静默，stdout 只留一个 JSON。 */
function note(ctx: CommandContext, quiet: boolean, text: string): void {
  if (!quiet) {
    ctx.deps.stderr(text);
  }
}
