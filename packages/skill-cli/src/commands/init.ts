/**
 * `psb init` —— 建一个能立刻被其它命令打开的项目（`docs/specs/skill-commands.md` §5.1）。
 *
 * 几条硬规则在这里落地：
 * 1. 顺序是「版本门 → 取锁 → 写」（§4.2），所以 `versionGate` 在 `withWriteLock` **之前**
 *    单独跑：`withWriteLock` 遇到版本过高只能造出 found/supported 都是 NaN 的失败，
 *    真正带数字的版本错误必须由这里给出；
 * 2. 幂等（§6）：`project.json` 已存在且逐字节等价时直接 `noop`，不重跑 `git init`、
 *    不产生空 commit，也绝不重写任何文件；
 * 3. 目录骨架的创建权归 `@psb/project-io` 的 `ensureProjectLayout`（`project-layout.md` §2
 *    的唯一投影），本文件只在它之上补 `.gitignore` / `.gitattributes` 与素材索引；
 * 4. `git init` **总是**跑（§5.1：`--no-commit` 只跳过首次 commit），提交信息过
 *    `formatCommitMessage` / `gitCommit` 自带的 `assertCommitMessage`（§7：无时间戳、无随机串）。
 */

import { cp, mkdir, readdir, readFile, rm, stat } from 'node:fs/promises';
import { basename, extname, join, relative, sep } from 'node:path';

import { AssetSchema, type Asset } from '@psb/core-schema';
import { formatCommitMessage, gitCommit, gitInit, gitStatus } from '@psb/git-service';
import { readImageMeta, sha256File } from '@psb/media';
import {
  PROJECT_FILE_NAME,
  SUPPORTED_SCHEMA_VERSION,
  canonicalJson,
  ensureProjectLayout,
  writeProject,
  writeTextAtomic,
  type Project,
} from '@psb/project-io';

import type { GlobalArgs, InitArgs } from '../args.js';
import {
  envError,
  internalError,
  preconditionError,
  schemaError,
  type CliFailure,
} from '../errors.js';
import { withWriteLock } from '../lock.js';
import { versionGate } from '../project.js';
import { SHARED_VERSION_JSON, SKILL_FILES } from '../skills.generated.js';
import { failed, succeeded, type CommandContext, type CommandOutcome } from '../types.js';

/** 骨架顶层文件名（`project-layout.md` §2）。 */
const GITIGNORE_FILE_NAME = '.gitignore';
const GITATTRIBUTES_FILE_NAME = '.gitattributes';
/** 素材索引（`content/assets.json`，裸 JSON 数组；`data-model.md` §4）。 */
const ASSETS_FILE_NAME = 'assets.json';

/**
 * 会被纳入素材索引的扩展名（§5.1：`--assets` 只收图片）。
 *
 * 只用于「值不值得打开看一眼」：真正的格式判定交给 `readImageMeta`，它会读出真实格式，
 * 所以把 PNG 改名成 `.jpg` 也不会写进错误的 mime。
 */
const IMAGE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.tif',
  '.tiff',
  '.heic',
  '.heif',
]);

/**
 * `.gitignore` 内容（`project-layout.md` §10 由工具生成，L-Q02：原件默认不进 Git）。
 *
 * 只忽略「本机状态」与「可重建产物」：草稿、事务目录、锁、派生图与产物清单都在里面，
 * 而 `assets/originals/` 按 D-031 默认不提交——原件大、有备份、可由用户自己决定。
 * `.trash/` 是删除回收区，不进 Git（ADR-0038 §2.2）：既有项目由写入 `.trash/` 的
 * 命令幂等补该行（`@psb/project-io` 的 `ensureTrashGitignoreLine`）。
 */
const GITIGNORE_TEXT = [
  '# 由 psb init 生成（project-layout.md §10）',
  '.lock',
  '.txn/',
  '.drafts/',
  '.studio/',
  '.trash/',
  'dist/',
  'assets/originals/',
  '',
].join('\n');

/** `.gitattributes`：换行统一 LF，二进制不给自动文本处理（`project-layout.md` §10）。 */
const GITATTRIBUTES_TEXT = [
  '# 由 psb init 生成（project-layout.md §10）',
  '* text=auto eol=lf',
  '*.jpg binary',
  '*.jpeg binary',
  '*.png binary',
  '*.webp binary',
  '*.tif binary',
  '*.tiff binary',
  '*.heic binary',
  '',
].join('\n');

/** 骨架里由 `init` 负责、值得回报给人看的条目（内部 `.drafts/`、`.txn/` 不列）。 */
const SKELETON_ENTRIES: readonly string[] = [
  'content/',
  'content/works/',
  'content/pages/',
  'assets/originals/',
  'assets/public/',
];

/** stdout 的值形状（§5.1 成功返回）。路径一律相对项目根的 POSIX 形式。 */
export interface InitCommandValue {
  readonly created: readonly string[];
  readonly noop: boolean;
  readonly projectPath: string;
  readonly sessionId?: string;
}

/**
 * 建项目（§5.1）。
 *
 * 目标根允许不存在：`mkdir -p` 之后照样能建。已存在且非空、又没有 `project.json` 的目录
 * 一律拒绝（`target-not-empty`）——往里写骨架会把用户的东西搅成一锅。
 */
export async function runInit(
  ctx: CommandContext,
  input: { readonly global: GlobalArgs; readonly init: InitArgs },
): Promise<CommandOutcome> {
  const { global, init } = input;
  const root = global.root;
  const projectPath = toPosixPath(relative(ctx.cwd, root));

  /** 人读进度只走 stderr，且 `--quiet` 关闭（§3.2）。 */
  const progress = (text: string): void => {
    if (!global.quiet) {
      ctx.deps.stderr(`psb: init ${text}\n`);
    }
  };

  // 失败时要把自己造的东西收回去，所以这些状态在回调外持有（§5.1 的「不留半个项目」）。
  const trace: { rootMissing: boolean; rootEmpty: boolean; written: string[] } = {
    rootMissing: false,
    rootEmpty: false,
    written: [],
  };

  try {
    // §4.2 第 1 步：版本门先于一切。读不到 `project.json`（全新目录）不算问题。
    const gate = await versionGate(root);
    if (gate !== null) {
      return failed(gate);
    }

    const desired = buildProject(root, init);
    const existing = await readStoredProject(root);

    if (existing.kind === 'invalid') {
      // 有 `project.json` 但不是这份文档：形状错按 schema 报（退出码 2），不覆盖。
      return failed(
        schemaError([
          {
            path: PROJECT_FILE_NAME,
            expected: 'project.json 符合 docs/specs/data-model.md §6.4',
            received: '无法解析或形状不符',
            sourceFile: PROJECT_FILE_NAME,
          },
        ]),
      );
    }

    if (existing.kind === 'parsed') {
      // §6 幂等：逐字段等价就是同一个项目，一个字节都不动（连 `git init` 都不重跑）。
      if (canonicalJson(existing.value) === canonicalJson(desired)) {
        progress('目标已是本项目，未做任何改动');
        return succeeded({
          created: [],
          noop: true,
          projectPath,
          ...(global.session === undefined ? {} : { sessionId: global.session }),
        });
      }
      // `project.json` 在、但本次参数与它不同：**仍然是幂等空跑**。
      //
      // §6 把 init 的第二次执行定义成 `ok:true` + `noop:true` + `created:[]`，没有「参数不同
      // 就报错」这一分支；§5.1 的退出码 2 只覆盖「目录非空且**没有** project.json」。所以这
      // 里不覆盖、不失败，只把差异说到 stderr（人读），让人自己决定要改哪个参数。
      progress('目标已是本项目（本次参数与既有 project.json 不同），未做任何改动');
      return succeeded({
        created: [],
        noop: true,
        projectPath,
        ...(global.session === undefined ? {} : { sessionId: global.session }),
      });
    }

    // 目录必须不存在，或存在但为空（§5.1）。
    const state = await inspectDirectory(root);
    if (state === 'file') {
      return failed(preconditionError('invalid-state', root));
    }
    trace.rootMissing = state === 'missing';
    trace.rootEmpty = state === 'empty';
    if (state === 'non-empty') {
      return failed(preconditionError('target-not-empty', root));
    }

    // §5.1 退出码 3 的来源：写路径必须取锁，拿不到就是 `locked`，不是 `env`。
    const locked = await withWriteLock(
      root,
      {
        appVersion: ctx.deps.appVersion,
        ...(global.session === undefined ? {} : { sessionId: global.session }),
      },
      { waitSeconds: global.waitSeconds },
      async (): Promise<{ created: string[] }> => {
        const created = await writeSkeleton(
          ctx,
          global,
          init,
          root,
          desired,
          trace.written,
          progress,
        );
        return { created };
      },
    );

    if (!locked.ok) {
      await rollback(root, trace);
      return failed(locked.failure);
    }

    progress('完成');
    return succeeded({
      created: locked.value.created,
      noop: false,
      projectPath,
      ...(global.session === undefined ? {} : { sessionId: global.session }),
    });
  } catch (error) {
    await rollback(root, trace);
    if (!global.quiet) {
      const detail = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      ctx.deps.stderr(`psb: init 未完成：${detail}\n`);
    }
    return failed(failureForInitError(error));
  }
}

/**
 * 真正写盘的部分（已在锁内）。
 *
 * 顺序固定：目录骨架 → `project.json` → 两个 git 配置文件 → 素材 → `git init` → 首次 commit。
 * 前四步任意一步抛错都会让 `runInit` 的 catch 回滚；`git init` 失败按 §5.1 是 `env`。
 */
async function writeSkeleton(
  ctx: CommandContext,
  global: GlobalArgs,
  init: InitArgs,
  root: string,
  project: Project,
  written: string[],
  progress: (text: string) => void,
): Promise<string[]> {
  const created: string[] = [];

  await mkdir(root, { recursive: true });
  // 目录骨架的唯一创建者：`project-layout.md` §2 的可执行投影（含 `assets/public`、`.txn` 等）。
  await ensureProjectLayout(root);

  await writeProject(root, project);
  written.push(join(root, PROJECT_FILE_NAME));
  created.push(PROJECT_FILE_NAME);

  const gitignorePath = join(root, GITIGNORE_FILE_NAME);
  await writeTextAtomic(gitignorePath, GITIGNORE_TEXT);
  written.push(gitignorePath);
  created.push(GITIGNORE_FILE_NAME);

  const gitattributesPath = join(root, GITATTRIBUTES_FILE_NAME);
  await writeTextAtomic(gitattributesPath, GITATTRIBUTES_TEXT);
  written.push(gitattributesPath);
  created.push(GITATTRIBUTES_FILE_NAME);

  created.push(...SKELETON_ENTRIES);

  // 说明书出厂包（ADR-0033 §2.1 / ADR-0036）：内容一律来自生成物常量（D-171，
  // init 不读任何外部资源目录）；目标已存在则跳过，不覆盖用户改过的文件。
  const skillFiles = await writeSkillBundle(root, written);
  created.push(...skillFiles);
  if (skillFiles.length > 0) {
    progress(`说明书 ${skillFiles.length} 个文件 → .agents/skills/`);
  }

  if (init.assetsDir !== undefined) {
    progress(`导入素材：${init.assetsDir}`);
    const result = await importAssets(ctx, init, root, written);
    if (result.assets.length > 0) {
      // 裸 JSON 数组：`project.ts` 的 `AssetSchema.array()` 读的就是这个形态（data-model.md §4）。
      const indexPath = join(root, 'content', ASSETS_FILE_NAME);
      await writeTextAtomic(indexPath, canonicalJson(result.assets));
      written.push(indexPath);
      created.push(`content/${ASSETS_FILE_NAME}`);
      created.push(...result.created);
    }
  }

  // §5.1：`git init` 总是跑；`--no-commit` 只跳过首次 commit。
  const initialized = await gitInit(root);
  if (!initialized.ok) {
    throw new InitError('git-init', initialized.diagnostics.map((item) => item.code).join(','));
  }

  // §5.1 / §7：`--no-commit` 只管首次 commit，`git init` 照跑。
  if (!global.noCommit) {
    await commitInitial(ctx, root, project, created, written, progress);
  }

  return created;
}

/**
 * 写说明书出厂包（ADR-0033 §2.1、ADR-0036 §2.5）。
 *
 * 16 份 `SKILL.md` 与 `_shared/version.json` 的内容一律来自生成物
 * `skills.generated.ts`（D-171：init 不读任何外部资源目录，开发态 / npm 包 /
 * 安装包走同一条代码路径）。「目标已存在则跳过，不覆盖」：被用户或 AI 改过的
 * 说明书是用户资产（ADR-0033 §2.4），init 只补缺失的文件。
 *
 * 返回 POSIX 相对路径（进 `created`，即首笔提交的 stage 清单——`.agents/` 进 Git）。
 */
async function writeSkillBundle(root: string, written: string[]): Promise<string[]> {
  const created: string[] = [];

  for (const [key, file] of Object.entries(SKILL_FILES)) {
    const relativePath = `.agents/skills/${key}`;
    const absolute = join(root, ...relativePath.split('/'));
    if (await existsFile(absolute)) {
      continue;
    }
    await writeTextAtomic(absolute, file.content);
    written.push(absolute);
    created.push(relativePath);
  }

  // 清单在 `.agents/_shared/`，不在 `.agents/skills/` 里：仓库与用户项目同一口径，
  // 唯一真源（ADR-0040；ADR-0033 §2.1 原文即此路径）。
  const manifestRelative = '.agents/_shared/version.json';
  const manifestAbsolute = join(root, ...manifestRelative.split('/'));
  if (!(await existsFile(manifestAbsolute))) {
    await writeTextAtomic(manifestAbsolute, SHARED_VERSION_JSON);
    written.push(manifestAbsolute);
    created.push(manifestRelative);
  }

  return created;
}

/**
 * 首次 commit（§7）。
 *
 * 先看 `git status`：工作区已经干净就不提交——空 commit 是幂等性最容易被破坏的地方，
 * 而 §6 明确要求二次执行不能多出提交。
 */
async function commitInitial(
  ctx: CommandContext,
  root: string,
  project: Project,
  created: readonly string[],
  written: readonly string[],
  progress: (text: string) => void,
): Promise<void> {
  const status = await gitStatus(root);
  if (!status.ok) {
    return;
  }
  if (status.value.clean) {
    return;
  }

  // 只 stage 真的写下的**文件**（`written` 是绝对路径），不 stage 目录：
  // 空目录在 git 里不存在，`git add <空目录>` 会因 pathspec 不匹配而失败。
  // `assets/originals/**` 被 `.gitignore` 忽略（D-031），`git add` 命中 ignore 规则
  // 同样以非零退出，所以这里按相对路径前缀排除——删掉它就是把「原件不进 Git」写死。
  const paths = written
    .map((absolute) => toPosixPath(relative(root, absolute)))
    .filter((item) => !item.startsWith('assets/originals/'));

  const message = formatCommitMessage({
    command: 'init',
    summary: `${project.site.name}（${project.site.locales.join('/')}）`,
    details: {
      preset: project.site.preset,
      locales: project.site.locales.join(','),
      sourceLocale: project.site.sourceLocale,
      assets: countImported(created),
    },
  });

  const committed = await gitCommit(root, {
    message,
    // 有路径就点名 stage；没有就交给 git 的默认全部（exactOptionalPropertyTypes 用条件展开）。
    ...(paths.length > 0 ? { paths } : {}),
  });
  if (!committed.ok) {
    throw new InitError('git-commit', committed.diagnostics.map((item) => item.code).join(','));
  }
  progress(`提交 ${committed.value.id.slice(0, 7)}`);
}

/** `created` 里素材索引的条数只能靠条目本身数——它们是 `assets/originals/…` 前缀。 */
function countImported(created: readonly string[]): number {
  return created.filter((item) => item.startsWith('assets/originals/')).length;
}

/** 内部错误：把「git 这一步失败」与 Node IO 错误区分开，便于统一映射到 §3.4。 */
class InitError extends Error {
  constructor(
    readonly stage: string,
    detail: string,
  ) {
    super(`${stage} 失败${detail === '' ? '' : `：${detail}`}`);
    this.name = 'InitError';
  }
}

/**
 * 复制并登记素材（§5.1：只入 `Asset` 与原件，**绝不建 `Work`**）。
 *
 * 过滤链：扩展名 → `readImageMeta`（读不出来就跳过，不改名不猜测）→ `sha256File`。
 * 同名原件按内容寻址：`assets/originals/<sha256>.<ext>`，同一张图重复导入只写一次
 * （`project-layout.md` §5、`data-model.md` §4 的 `originalPath` 口径）。
 */
async function importAssets(
  ctx: CommandContext,
  init: InitArgs,
  root: string,
  written: string[],
): Promise<{ assets: Asset[]; created: string[] }> {
  const sourceDir = init.assetsDir;
  if (sourceDir === undefined) {
    return { assets: [], created: [] };
  }

  const assets: Asset[] = [];
  const created: string[] = [];
  const files = await listImageFiles(sourceDir);
  const importedAt = ctx.deps.now().toISOString();

  for (const file of files) {
    const meta = await readImageMeta(file).catch(() => null);
    if (meta === null) {
      // 扩展名像图片、内容读不出来：跳过而不是猜测（§5.1 只收能确定元数据的图）。
      if (!ctx.deps.env['PSB_QUIET']) {
        ctx.deps.stderr(`psb: init 跳过无法识别的图片：${file}\n`);
      }
      continue;
    }

    const mime = mimeForFormat(meta.format);
    const extension = extensionForFormat(meta.format);
    if (mime === null || extension === null) {
      continue;
    }

    const sha256 = await sha256File(file);
    const originalRelative = `assets/originals/${sha256}${extension}`;
    const originalAbsolute = join(root, originalRelative.replaceAll('/', sep));

    if (!(await existsFile(originalAbsolute))) {
      await cp(file, originalAbsolute);
      written.push(originalAbsolute);
      created.push(originalRelative);
    }

    const candidate = {
      id: ctx.deps.newId(),
      sha256,
      bytes: meta.bytes,
      mime,
      width: meta.width,
      height: meta.height,
      originalPath: originalRelative,
      importedAt,
      title: '',
      text: {},
      exif: null,
      params: [],
    };

    // 形状再过一遍 `AssetSchema`：宁可少一条，也不要写进一份读不回来的索引。
    const parsed = AssetSchema.safeParse(candidate);
    if (!parsed.success) {
      continue;
    }
    assets.push(parsed.data);
  }

  return { assets, created };
}

/** `ImageMeta.format` → `Asset.mime`（`data-model.md` §4 的封闭集合）。 */
function mimeForFormat(format: string): Asset['mime'] | null {
  switch (format) {
    case 'jpeg':
      return 'image/jpeg';
    case 'png':
      return 'image/png';
    case 'webp':
      return 'image/webp';
    case 'tiff':
      return 'image/tiff';
    case 'heic':
      return 'image/heic';
    default:
      return null;
  }
}

/** `ImageMeta.format` → 原件扩展名。用规范扩展名，保证同一张图永远同一个路径。 */
function extensionForFormat(format: string): string | null {
  switch (format) {
    case 'jpeg':
      return '.jpg';
    case 'png':
      return '.png';
    case 'webp':
      return '.webp';
    case 'tiff':
      return '.tif';
    case 'heic':
      return '.heic';
    default:
      return null;
  }
}

/** 逐层列图片文件（跳过隐藏目录；排序保证同一批素材的 `created` 顺序稳定）。 */
async function listImageFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const absolute = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!entry.name.startsWith('.')) {
        files.push(...(await listImageFiles(absolute)));
      }
      continue;
    }
    if (entry.isFile() && IMAGE_EXTENSIONS.has(extname(entry.name).toLowerCase())) {
      files.push(absolute);
    }
  }
  return files.sort();
}

/**
 * 目标目录形态（§5.1 的前置判定）。
 *
 * `file` 是「根被一个文件占着」，与 `non-empty` 分开报：用户能改的处置方式不一样。
 */
async function inspectDirectory(root: string): Promise<'missing' | 'empty' | 'non-empty' | 'file'> {
  try {
    const info = await stat(root);
    if (!info.isDirectory()) {
      return 'file';
    }
  } catch {
    return 'missing';
  }
  const entries = await readdir(root);
  return entries.length === 0 ? 'empty' : 'non-empty';
}

/**
 * 已被别的命令写下的 `project.json`（`missing` / 解析成功 / 解析失败）。
 *
 * 只 `JSON.parse` 不校验形状：等价比较交给 `canonicalJson`，形状问题交给
 * 「解析失败」这一档统一报 schema（`loadLayers` 之后也会给出同样的判定）。
 */
async function readStoredProject(
  root: string,
): Promise<{ kind: 'missing' } | { kind: 'invalid' } | { kind: 'parsed'; value: unknown }> {
  let text: string;
  try {
    text = await readFile(join(root, PROJECT_FILE_NAME), 'utf8');
  } catch {
    return { kind: 'missing' };
  }
  try {
    const parsed: unknown = JSON.parse(text.replace(/^\uFEFF/u, ''));
    return { kind: 'parsed', value: parsed };
  } catch {
    return { kind: 'invalid' };
  }
}

/** 组装要写入的 `project.json`（§5.1 的默认值：名字取目录名、`footer` 为空、`basePath` 为空）。 */
function buildProject(root: string, init: InitArgs): Project {
  const name = init.name ?? directoryName(root);
  const locales = init.locales.length > 0 ? [...init.locales] : [init.sourceLocale];
  return {
    schemaVersion: SUPPORTED_SCHEMA_VERSION,
    site: {
      name,
      author: init.author,
      sourceLocale: init.sourceLocale,
      locales,
      preset: init.preset,
      favicon: null,
      footer: {},
      basePath: '',
    },
    settings: { params: { enabled: true } },
    navigation: [],
    addresses: {},
  };
}

/** 目录名做默认项目名；根是盘符（`E:\`）时退到固定名，避免出现空名字。 */
function directoryName(root: string): string {
  const name = basename(root);
  return name === '' ? 'psb-site' : name;
}

/** 失败回滚：删掉自己写下的文件；根是新建的就整个删掉。 */
async function rollback(
  root: string,
  trace: { rootMissing: boolean; rootEmpty: boolean; written: string[] },
): Promise<void> {
  for (const file of trace.written) {
    await rm(file, { force: true }).catch(() => undefined);
  }
  trace.written.length = 0;

  if (trace.rootMissing) {
    await rm(root, { recursive: true, force: true }).catch(() => undefined);
    return;
  }
  if (trace.rootEmpty) {
    // 目录本来就在、只是空的：把它清回空，但不删用户建的目录本身。
    const entries = await readdir(root).catch(() => [] as string[]);
    for (const entry of entries) {
      await rm(join(root, entry), { recursive: true, force: true }).catch(() => undefined);
    }
  }
}

/** 把异常映射到 §3.4 的 errorKind（§5.1：`git init` 失败是 `env`）。 */
function failureForInitError(error: unknown): CliFailure {
  if (error instanceof InitError) {
    return error.stage.startsWith('git')
      ? envError({ reason: gitReason(error), stderrTail: error.message })
      : internalError('init');
  }

  // `GitServiceError`（`errors.ts` 的鸭子判定：带 `reason` + `exitCode` + `command`）。
  const git = gitFailureOf(error);
  if (git !== null) {
    return envError({ reason: gitReasonFromStderr(git.stderr), stderrTail: tailOf(git.stderr) });
  }

  const code = fsErrorCode(error);
  if (code === 'ENOSPC') {
    return envError({ reason: 'disk-full' });
  }
  if (code === 'EACCES' || code === 'EPERM') {
    return envError({ reason: 'permission-denied' });
  }
  if (code !== null) {
    return envError({ reason: 'io-error', stderrTail: errorMessage(error) });
  }

  return internalError('init');
}

/** `InitError` 的阶段名 → §3.4 封闭集合里的 `reason`。 */
function gitReason(error: InitError): string {
  return error.message.includes('index.lock') ? 'git-index-locked' : 'git-nonzero';
}

/** stderr 里出现 `index.lock` 就是锁冲突，其余非零退出统一记 `git-nonzero`。 */
function gitReasonFromStderr(stderr: string): string {
  return stderr.includes('index.lock') ? 'git-index-locked' : 'git-nonzero';
}

/** 取 `GitServiceError` 的 reason/stderr，不 `instanceof`（避免跨 ESM 副本的类身份问题）。 */
function gitFailureOf(error: unknown): { reason: string; stderr: string } | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  if (!('reason' in error) || typeof error.reason !== 'string') {
    return null;
  }
  // `ProjectFileError` 也有 `reason`：靠 `exitCode` + `command` 两件套把它排除掉。
  if (!('command' in error) || !('exitCode' in error)) {
    return null;
  }
  const stderr = 'stderr' in error && typeof error.stderr === 'string' ? error.stderr : '';
  return { reason: error.reason, stderr };
}

/** stderr 尾巴（§3.4 的 `stderrTail`：够定位，又不至于把整屏日志塞进 JSON）。 */
function tailOf(text: string): string {
  const normalized = text.trim();
  return normalized.length <= 2000 ? normalized : normalized.slice(-2000);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** 取 Node IO 错误的 `code`（不 `as`，让编译器证明收窄）。 */
function fsErrorCode(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return null;
  }
  return typeof error.code === 'string' ? error.code : null;
}

/** 文件是否已存在（原件按内容寻址，重复导入不该再复制一次）。 */
async function existsFile(path: string): Promise<boolean> {
  try {
    return (await stat(path)).isFile();
  } catch {
    return false;
  }
}

/** Windows 的 `\` → POSIX 的 `/`（§5.1 值里的路径一律 POSIX）。 */
function toPosixPath(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}
