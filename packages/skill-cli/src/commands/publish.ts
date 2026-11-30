/**
 * `psb publish`——把站点发布到正式目录（skill-commands.md §5.4、build-output.md §6/§9/§10）。
 *
 * 与 `build` 的四点不同，顺序不能换：
 * 1. **强制重建**：发布自己跑一次完整构建，绝不把 `.preview/` 改名转正（§6「预览可能被
 *    工具之外的进程改过」）。实现上就是走 `build-shared` 的同一条流水线，只是目标恒为
 *    正式目录、没有 `--preview` / `--allow-partial`。
 * 2. **发布级检查**：预检用发布级口径——CHK-06 对原图**全量哈希**（checks.md §3：
 *    「size+mtime 一致」的快路径只在日常保存用），有阻塞结论退出 1 且不写正式产物。
 * 3. **清单核对**：写盘前用**重新读盘**的源摘要核对刚构建出的 manifest 五类指纹
 *    （build-output.md §10「不允许拿旧构建发新内容」）。`renderer` 例外：它没有文件列表
 *    （D-067-6），同一进程同一工具版本内不可能漂移，没有可核对的对象。
 * 4. **发布留档**：`publish-record.json` 随产物一起进 staging、一次 rename 落地（§10 的
 *    七个字段一字不差）；`previousPublishId` 从被替换目录里的旧记录读出，`.trash/` 只留
 *    最近 1 份（§6）。
 *
 * `--exclude` 的真实语义（ADR-0031 / D-162）：实体**从产物中摘除**并逐件留档。排除集合
 * 经 compose 的 `exclude` 通道生效——被排除页面不进 HTML / manifest / 导航，被排除作品
 * 不进 `follow` / `fixed` 与详情页，只有它引用的素材不进 dist。首页不可排除；未排除页面的
 * catalog 条目指向被排除页面时整批拒绝（precondition / invalid-state / 退出 2）。
 * `publish-record.json` 的形状不变：用户 `--exclude` 的 `code` 留空串（契约没有「用户主动
 * 排除」的 code）；「曾公开一图组照」的升级逐件排除（ADR-0052 §2.2-3）并入同一通道、
 * 留档真 code，其余内容照常发布。
 */

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

import { serializeManifest } from '@psb/compose';
import type { Diagnostic, SourceFingerprintScope } from '@psb/core-schema';
import { sha256Hex } from '@psb/media';
import { canonicalJson, scopeDigest } from '@psb/project-io';
import { createDiagnostic } from '@psb/validation';

import { isBlockProject } from '../block-source.js';
import { diagnosticsError, preconditionError, usageError, type CliFailure } from '../errors.js';
import { withWriteLock } from '../lock.js';
import { loadLayers, type ProjectLayers } from '../project.js';
import type { CommandContext, CommandOutcome } from '../types.js';
import { failed, succeeded } from '../types.js';
import type { GlobalArgs, PublishArgs } from '../args.js';
import { runBlockBuild } from './block-build.js';
import {
  DIST_DIR,
  ENCODER,
  PUBLISH_RECORD_FILE,
  dedupe,
  describe,
  distinctLocales,
  loadPresetOf,
  note,
  planLocale,
  publishInputCheck,
  recordInputs,
  stampOf,
  undeclaredLocale,
  writeIndex,
  writeLocale,
  type ArtifactRecord,
  type LocalePlan,
} from './build-shared.js';

/** 四个有文件列表的指纹作用域；`renderer` 没有文件列表，不参与核对（见文件头第 3 点）。 */
const FILE_SCOPES: readonly Exclude<SourceFingerprintScope, 'renderer'>[] = [
  'content',
  'project',
  'templates',
  'assets',
];

/**
 * `blocking[]` 条目的来源（ADR-0054 §2.2-1 / D-193）：用户 `--exclude` 主动排除（`'user'`，
 * `code` 仍为空串）与规则升级导致的逐件排除（`'rule'`，`code` 仍为真 code）。
 */
export type BlockingOrigin = 'user' | 'rule';

/**
 * 旧记录的 `origin` 推断（ADR-0054 §2.2-4）——**全仓唯一实现**。
 *
 * 对三种记录都成立：本 ADR 之前的用户排除记录（`code` 空 ⇒ `'user'`）、ADR-0052 之后
 * 至本 ADR 之前写出的升级记录（`code` 非空 ⇒ `'rule'`）、本 ADR 之后的记录（字段自带，
 * 不走推断）。所有读取方（Studio 投影、将来读留档的消费方）一律经这一个函数，不在
 * 各处散落 `code === ''` 这条隐含规则（同一事实两处存放必分叉，skill-commands.md §3.2
 * 第 5 条）。`readPrevPublishedWorkIds` 的补集口径不参与 `origin`（手记 §4.2 定案），
 * 因此不在其列。
 */
export function inferBlockingOrigin(code: string): BlockingOrigin {
  return code === '' ? 'user' : 'rule';
}

/**
 * `publish-record.json` 的形状（build-output.md §10 的字段，一字不差）。
 *
 * `blocking[].target` 是 `page` / `work`（§10 表格里 `pageId` 字段名固定，即使排的是
 * 作品——契约原文如此，不为作品另起字段名）。`decision` 目前只有 `'exclude'`（用户
 * `--exclude` 与 ADR-0052 的升级逐件排除，ADR-0054 定案：**词表不扩**，'谁决定的' 由
 * `origin` 回答）；`'revalidate'`（修复后重发）要等逐件修复流程，不是本轮范围。
 * `code` 的两种取值见 `excludeArchive`：用户排除留空串，升级逐件排除写真 code。
 */
export interface PublishRecord {
  readonly publishId: string;
  readonly buildId: string;
  readonly publishedAt: string;
  readonly previousPublishId: string | null;
  readonly manifestDigest: string;
  readonly blocking: readonly {
    readonly code: string;
    readonly pageId: string;
    readonly target: 'page' | 'work';
    readonly decision: 'exclude';
    readonly origin: BlockingOrigin;
  }[];
  readonly excluded: readonly {
    readonly kind: 'page' | 'work';
    readonly id: string;
    readonly code: string;
  }[];
}

/** 从正式产物目录读最近一次发布记录；没有 / 坏了都按「没有」处理（首次发布是常态）。 */
export async function readPublishRecord(localeDir: string): Promise<PublishRecord | null> {
  const file = join(localeDir, PUBLISH_RECORD_FILE);
  if (!existsSync(file)) {
    return null;
  }
  try {
    const raw: unknown = JSON.parse(await readFile(file, 'utf8'));
    if (typeof raw !== 'object' || raw === null) {
      return null;
    }
    const record = raw as Record<string, unknown>;
    const publishId = record['publishId'];
    if (typeof publishId !== 'string' || publishId === '') {
      return null;
    }
    // 只信 `publishId`（previousPublishId 链的锚点）；其余字段以各语言 manifest 为准，
    // 不在这里复检——记录是留档，不是真相源（§2：真相在 site-manifest.json）。
    return raw as PublishRecord;
  } catch {
    return null;
  }
}

/**
 * 清单核对（build-output.md §10「发布前置」）。
 *
 * 导出为独立函数只有一个理由：契约把「清单与工作区不一致」定为**拒绝**（precondition /
 * manifest-mismatch / 退出 2）而不是诊断，这条拒绝必须可被直接测试——走完整 publish 流程
 * 无法在同进程内制造「构建之后、写盘之前文件被改」的窗口，测试就得靠注入造假。
 */
export function manifestMismatchFailure(
  plans: readonly LocalePlan[],
  fresh: Readonly<Record<Exclude<SourceFingerprintScope, 'renderer'>, string>>,
  root: string,
): CliFailure | null {
  for (const plan of plans) {
    const fingerprints = plan.manifest.sourceFingerprints;
    const drifted = FILE_SCOPES.some((scope) => fingerprints[scope] !== fresh[scope]);
    if (drifted) {
      return preconditionError('manifest-mismatch', root);
    }
  }
  return null;
}

/**
 * `psb publish` 的命令入口（skill-commands.md §5.4）。
 *
 * 退出码：0 成功；1 有阻塞结论（发布级检查或内容侧）；2 清单不一致、`--exclude` 指向
 * 不存在的实体、非项目；3 拿不到写锁；4 渲染/落盘/环境；5 未预期异常；6 版本过新。
 */
export async function runPublish(
  ctx: CommandContext,
  input: { readonly global: GlobalArgs; readonly publish: PublishArgs },
): Promise<CommandOutcome> {
  const { global, publish } = input;
  const root = global.root;

  try {
    if (await isBlockProject(root)) {
      if (publish.excludes.length > 0)
        return failed(
          usageError({
            arg: '--exclude',
            expected: '板块站请在作品或页面中撤下内容',
            received: '--exclude',
          }),
        );
      const publishId = ctx.deps.newId();
      return await runBlockBuild(ctx, {
        global,
        build: { locales: publish.locales, preview: false, allowPartial: false },
        publish: {
          id: publishId,
          record: async (plan, directory) => {
            const previousPublishId = (await readPublishRecord(directory))?.publishId ?? null;
            const record: PublishRecord = {
              publishId,
              buildId: plan.manifest.buildId,
              publishedAt: plan.manifest.builtAt,
              previousPublishId,
              manifestDigest: sha256Hex(ENCODER.encode(serializeManifest(plan.manifest))),
              blocking: [],
              excluded: [],
            };
            return { previousPublishId, content: canonicalJson(record) };
          },
        },
      });
    }
    // 1. 版本闸 + 读盘（同 build；`loadLayers` 内部先跑版本门，过新直接 6）。
    const layers = await loadLayers(root);
    if (!layers.ok) {
      return failed(layers.failure);
    }

    // 2. 语言校验：与 build 同口径（§5.4 表里 `--locale` 的规则是「同上」）。
    const declared = layers.value.project.site.locales;
    const locales = dedupe(publish.locales.length > 0 ? publish.locales : declared);
    const undeclared = locales.filter((locale) => !declared.includes(locale));
    if (undeclared.length > 0) {
      return failed(
        diagnosticsError(undeclared.map((locale) => undeclaredLocale(locale, declared))),
      );
    }

    // 3. `--exclude` 的 id 必须存在（§5.4 校验规则列）。形状（kind / ULID）在参数层已经
    //    拦成 usage；「实体不在项目里」同样是参数与当前项目对不上，按 usage 回（退出码 2）。
    const rejected = rejectUnknownExcludes(publish.excludes, layers.value);
    if (rejected !== null) {
      return failed(rejected);
    }
    const excludes = dedupeExcludes(publish.excludes);
    const homeRejected = rejectHomeExclude(excludes, layers.value);
    if (homeRejected !== null) {
      return failed(homeRejected);
    }
    const dangling = danglingCatalogFailure(excludes, layers.value, root);
    if (dangling !== null) {
      return failed(dangling);
    }

    // 4. 发布级检查（锁外、只读）：CHK-06 全量哈希 + CHK-07/08/09 关系（§5.4「发布级检查
    //    ……有阻塞结论 → 退出码 1，不写正式产物」）。save/source 级一起跑：它们是 publish
    //    内部那次构建的前置（§5.3），一次过完，不给「save 级过了、relation 级没跑」的中间态。
    //    ADR-0052 §2.2：这里走发布级装配——完整诊断（含 warning）进 validation，「曾公开的
    //    一图组照」升级成逐件阻塞（upgradedWorkIds）；它不触发整批退出，只在锁内把该作品
    //    逐件排除出本次产物并留档真 code，其余内容照常发布。
    const checked = await publishInputCheck(ctx, layers.value);
    if (!checked.ok) {
      return failed(checked.failure);
    }
    if (checked.value.blocking.length > 0) {
      return failed(diagnosticsError(checked.value.blocking));
    }
    const upgradedWorkIds = checked.value.upgradedWorkIds;

    // 5. 写锁：渲染 → 清单核对 → 留档 → 落地，全程在锁内（与 build 同一事务边界）。
    const locked = await withWriteLock(
      root,
      {
        appVersion: ctx.deps.appVersion,
        ...(global.session === undefined ? {} : { sessionId: global.session }),
      },
      { waitSeconds: global.waitSeconds },
      async () =>
        publishToDist(ctx, { global, excludes, upgradedWorkIds, layers: layers.value, locales }),
    );
    if (!locked.ok) {
      return failed(locked.failure);
    }
    if (!locked.value.ok) {
      return failed(locked.value.failure);
    }
    const report = locked.value.value;

    // 6. git：与 build 同一笔输入侧提交（§7：publish 也产生记录，`--no-commit` 可关）。
    const recorded = await recordInputs(ctx, {
      command: 'publish',
      global,
      summary: `发布 ${distinctLocales(report.artifacts)} 的站点产物`,
      details: {
        locales: distinctLocales(report.artifacts),
        pages: report.artifacts.reduce((sum, artifact) => sum + artifact.pages, 0),
        warnings: report.artifacts.reduce((sum, artifact) => sum + artifact.warnings, 0),
      },
    });
    if (!recorded.ok) {
      return failed(recorded.failure);
    }

    return succeeded({
      locales: [...locales],
      publishId: report.publishId,
      buildId: report.buildId,
      artifacts: report.artifacts.map(({ locale, dir, pages, warnings, previousPublishId }) => ({
        locale,
        dir,
        pages,
        warnings,
        previousPublishId,
      })),
      blocking: report.blocking,
      excluded: report.excluded,
      committed: recorded.value !== null,
      ...(recorded.value === null ? {} : { commit: recorded.value }),
    });
  } catch (error) {
    note(ctx, false, `psb: 发布内部错误：${describe(error)}\n`);
    return failed({ errorKind: 'internal', params: { stage: 'publish' } });
  }
}

type ExcludeInput = { readonly kind: 'page' | 'work'; readonly id: string };

/** 同一条 `--exclude` 重复出现只算一次，留档与排除集合都不重复。 */
function dedupeExcludes(excludes: readonly ExcludeInput[]): readonly ExcludeInput[] {
  const seen = new Set<string>();
  return excludes.filter((exclude) => {
    const key = `${exclude.kind}:${exclude.id}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

/** `--exclude` 指向不存在的实体 → usage（退出码 2，§5.4）。 */
function rejectUnknownExcludes(
  excludes: readonly ExcludeInput[],
  layers: ProjectLayers,
): CliFailure | null {
  const pageIds = new Set(layers.pages.map((page) => page.id));
  const workIds = new Set(layers.works.map((work) => work.id));
  for (const exclude of excludes) {
    const known = exclude.kind === 'page' ? pageIds.has(exclude.id) : workIds.has(exclude.id);
    if (!known) {
      return usageError({
        arg: '--exclude',
        expected: '项目里存在的 page / work 实体（26 位大写 ULID）',
        received: `${exclude.kind}:${exclude.id}`,
      });
    }
  }
  return null;
}

/** 首页不可排除：产物必须有首页（ADR-0031 / D-162）。 */
function rejectHomeExclude(
  excludes: readonly ExcludeInput[],
  layers: ProjectLayers,
): CliFailure | null {
  const home = layers.pages.find((page) => page.kind === 'home');
  if (home === undefined) {
    return null;
  }
  if (!excludes.some((exclude) => exclude.kind === 'page' && exclude.id === home.id)) {
    return null;
  }
  return usageError({
    arg: '--exclude',
    expected: '首页不可排除（产物必须有首页）',
    received: `page:${home.id}`,
  });
}

/**
 * 未排除页面的 catalog 条目指向被排除页面 → precondition / invalid-state / 退出 2。
 *
 * 复用 `page.catalog_target_missing`：从产物看，目标页就是缺了；额外补出引用页与条目，
 * 让人知道该改哪一条（ADR-0031 / D-162）。导航项不走这里——直接移除不算悬空。
 */
function danglingCatalogFailure(
  excludes: readonly ExcludeInput[],
  layers: ProjectLayers,
  root: string,
): CliFailure | null {
  const excludedPages = new Set(
    excludes.filter((exclude) => exclude.kind === 'page').map((exclude) => exclude.id),
  );
  if (excludedPages.size === 0) {
    return null;
  }
  const diagnostics: Diagnostic[] = [];
  for (const page of layers.pages) {
    if (excludedPages.has(page.id)) {
      continue;
    }
    page.modules.forEach((module, moduleIndex) => {
      if (module.type !== 'catalog') {
        return;
      }
      module.entries.forEach((entry, entryIndex) => {
        if (entry.target.kind !== 'page' || !excludedPages.has(entry.target.pageId)) {
          return;
        }
        diagnostics.push(
          createDiagnostic({
            code: 'page.catalog_target_missing',
            params: {
              pageId: page.id,
              moduleIndex,
              entryIndex,
              entryTitle: entry.title,
            },
            target: { kind: 'module', id: `${page.id}#${String(moduleIndex)}` },
          }),
        );
      });
    });
  }
  if (diagnostics.length === 0) {
    return null;
  }
  return {
    errorKind: 'precondition',
    precondition: { reason: 'invalid-state', path: root },
    diagnostics,
  };
}

interface PublishReport {
  readonly publishId: string;
  readonly buildId: string;
  readonly artifacts: readonly (ArtifactRecord & { readonly previousPublishId: string | null })[];
  readonly blocking: PublishRecord['blocking'];
  readonly excluded: PublishRecord['excluded'];
}

/**
 * 锁内主流程：完整重建 → 重新读盘核对清单 → 留档 → staging 落正式目录。
 *
 * 「强制重建」在这里成立：本函数对 `--preview` / `--allow-partial` 没有任何入口，
 * staging 永远 rename 到 `dist/<locale>/`（§6 的正式分支）。
 */
async function publishToDist(
  ctx: CommandContext,
  options: {
    readonly global: GlobalArgs;
    readonly excludes: readonly ExcludeInput[];
    /** 升级逐件排除的作品 id（ADR-0052 §2.2-3）：不进本次产物、留档真 code。 */
    readonly upgradedWorkIds: readonly string[];
    readonly layers: ProjectLayers;
    readonly locales: readonly string[];
  },
): Promise<
  | { readonly ok: true; readonly value: PublishReport }
  | { readonly ok: false; readonly failure: CliFailure }
> {
  const { global, excludes, upgradedWorkIds, layers, locales } = options;
  const root = layers.root;
  // 排除通道 = 用户 `--exclude` + 升级逐件排除（ADR-0052 §2.2-3）。用户已显式排除的
  // 作品不再重复升级留档：那件的 decision 已是用户选择，同一实体写两条来源反而含糊。
  // 过滤结果同时供排除通道与留档使用，两处看到的升级集合一致。
  const userExcludedWorkIds = excludes
    .filter((item) => item.kind === 'work')
    .map((item) => item.id);
  const upgradedOnly = upgradedWorkIds.filter((id) => !userExcludedWorkIds.includes(id));
  const exclude = {
    pageIds: excludes.filter((item) => item.kind === 'page').map((item) => item.id),
    workIds: [...userExcludedWorkIds, ...upgradedOnly],
  };

  const preset = await loadPresetOf(ctx, root, layers.project.site.preset);
  if (!preset.ok) {
    return preset;
  }

  // 一次发布一个 buildId / publishId：跨语言共用（build-output.md §3 / §10）。
  const buildId = ctx.deps.newId();
  const publishId = ctx.deps.newId();
  const sourceFiles = [...layers.sourceFiles, ...preset.sourceFiles];

  const plans: LocalePlan[] = [];
  for (const locale of locales) {
    const plan = await planLocale(ctx, {
      layers,
      bundle: preset.bundle,
      buildId,
      locale,
      sourceFiles,
      allowPartial: false,
      // 发布只写正式目录：旧地址页的旧 slug 对照上一版正式清单（build-output.md §9 / ADR-0048）。
      prevLocaleDir: join(root, DIST_DIR, locale),
      exclude,
    });
    if (!plan.ok) {
      return { ok: false, failure: plan.failure };
    }
    plans.push(plan.value);
  }

  // 2'. 清单核对：**重新读盘**（内容 + 模板再各读一遍），四个文件型作用域逐一比对。
  //  在锁内做——写盘前的最后一刻发现「脚下变了」还来得及整批不写（§10 这是拒绝）。
  const fresh = await reReadWorkspaceFingerprints(ctx, root);
  if (!fresh.ok) {
    return fresh;
  }
  const mismatch = manifestMismatchFailure(plans, fresh.value, root);
  if (mismatch !== null) {
    return { ok: false, failure: mismatch };
  }

  // 3'. 留档：--exclude 逐件落 blocking[].decision + excluded[]（M07-R08），
  //     升级逐件排除以真 code 并入同一留档（ADR-0052 §2.2-3）。
  const archive = excludeArchive(excludes, upgradedOnly);
  const publishedAt = ctx.deps.now().toISOString();

  const distRoot = join(root, DIST_DIR);
  const stamp = stampOf(ctx.deps.now());
  const artifacts: (ArtifactRecord & { readonly previousPublishId: string | null })[] = [];

  for (const plan of plans) {
    // previousPublishId 在**替换前**从旧正式目录读出（§10：回滚指针）。
    const previous = await readPublishRecord(join(distRoot, plan.locale));
    const record: PublishRecord = {
      publishId,
      buildId: plan.manifest.buildId,
      publishedAt,
      previousPublishId: previous?.publishId ?? null,
      manifestDigest: digestOf(plan),
      blocking: archive.blocking,
      excluded: archive.excluded,
    };
    const written = await writeLocale(ctx, {
      root,
      distRoot,
      stamp,
      plan,
      assetFiles: layers.assetFiles,
      preview: false,
      quiet: global.quiet,
      // 记录进 staging：与产物同一次 rename 落地，不留「产物已换、记录还是旧版」的中间态。
      extraFiles: [
        {
          path: PUBLISH_RECORD_FILE,
          content: canonicalJson(record),
        },
      ],
    });
    if (!written.ok) {
      return { ok: false, failure: written.failure };
    }
    artifacts.push({ ...written.value, previousPublishId: record.previousPublishId });
    note(
      ctx,
      global.quiet,
      `psb: ${plan.locale} 已发布到 ${written.value.dir}（${written.value.pages} 页）\n`,
    );
  }

  const indexed = await writeIndex(ctx, distRoot, buildId, artifacts);
  if (!indexed.ok) {
    return { ok: false, failure: indexed.failure };
  }
  return {
    ok: true,
    value: {
      publishId,
      buildId,
      artifacts,
      blocking: archive.blocking,
      excluded: archive.excluded,
    },
  };
}

function digestOf(plan: LocalePlan): string {
  // 与 build 的 manifestDigest 同源：规范序列化后的 sha256（§10 `manifestDigest` 的口径）。
  return sha256Hex(ENCODER.encode(serializeManifest(plan.manifest)));
}

/**
 * 留档条目（build-output.md §10 的 `blocking[]` / `excluded[]`）。两类来源、两种 code，
 * `origin` 按 ADR-0054 §2.2-1 显式区分（`excluded[]` 不加 `origin`——它是事实清单，
 * 不是决策留档）：
 *
 * - 用户 `--exclude`：`code` 留空串、`origin: 'user'`——用户能排除的对象走到锁内时
 *   **不可能**带着 error 级阻塞诊断（第 4 步有阻塞就整批退出 1，锁内必然是干净工作区）；
 *   契约没给「用户主动排除干净实体」的 code，编一个等于私改码表（AGENTS.md §3.3）。
 * - 升级逐件排除（ADR-0052 §2.2-3）：写**真 code** `work.series_single_member`、
 *   `origin: 'rule'`——它有阻塞依据（曾公开的一图组照，D-038），留档要能回答
 *   「为什么没进产物」；`excluded[]` 同步带上（§10 对该字段点名了「只剩一张图的组照」
 *   这一情形）。decision 沿用 `'exclude'`（ADR-0054 §2.2-2：词表不扩，'谁决定的' 由
 *   origin 回答）。
 */
function excludeArchive(
  excludes: readonly ExcludeInput[],
  upgradedWorkIds: readonly string[],
): Pick<PublishRecord, 'blocking' | 'excluded'> {
  const blocking: PublishRecord['blocking'] = [
    ...excludes.map((exclude) => ({
      code: '',
      pageId: exclude.id,
      target: exclude.kind,
      decision: 'exclude' as const,
      origin: inferBlockingOrigin(''),
    })),
    ...upgradedWorkIds.map((id) => ({
      code: 'work.series_single_member',
      pageId: id,
      target: 'work' as const,
      decision: 'exclude' as const,
      origin: inferBlockingOrigin('work.series_single_member'),
    })),
  ];
  const excluded: PublishRecord['excluded'] = [
    ...excludes.map((exclude) => ({
      kind: exclude.kind,
      id: exclude.id,
      code: '',
    })),
    ...upgradedWorkIds.map((id) => ({
      kind: 'work' as const,
      id,
      code: 'work.series_single_member',
    })),
  ];
  return { blocking, excluded };
}

/**
 * 重新读盘的四个文件型作用域摘要（build-output.md §10「与当前工作区一致」的工作区一侧）。
 *
 * 与首次 loadLayers 相同的读法（内容 + 模板各再读一遍），失败原样带回——发布途中项目
 * 坏掉是真实状态，不降级成「当没变」。
 */
async function reReadWorkspaceFingerprints(
  ctx: CommandContext,
  root: string,
): Promise<
  | {
      readonly ok: true;
      readonly value: Readonly<Record<Exclude<SourceFingerprintScope, 'renderer'>, string>>;
    }
  | { readonly ok: false; readonly failure: CliFailure }
> {
  const fresh = await loadLayers(root);
  if (!fresh.ok) {
    return fresh;
  }
  const preset = await loadPresetOf(ctx, root, fresh.value.project.site.preset);
  if (!preset.ok) {
    return preset;
  }
  const sourceFiles = [...fresh.value.sourceFiles, ...preset.sourceFiles];
  const digestOfScope = (scope: SourceFingerprintScope): string =>
    scopeDigest(
      sourceFiles
        .filter((file) => file.scope === scope)
        .map((file) => ({ path: file.path, sha256: file.sha256 })),
      sha256Hex,
    );
  return {
    ok: true,
    value: {
      content: digestOfScope('content'),
      project: digestOfScope('project'),
      templates: digestOfScope('templates'),
      assets: digestOfScope('assets'),
    },
  };
}
