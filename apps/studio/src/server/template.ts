/**
 * GET /api/templates、POST /api/template 与 POST /api/templates/duplicate 的服务端实现
 * （studio-http.md §3；Wave 5 S4 / Wave 9 S2）。
 *
 * 三条边界写死：
 * 1. **兼容性判定只有一份实现**——`templates` 包的 `checkSwapCompatibility`（本包经
 *    `skill-cli` 转口引用），这里只负责「加载两个 bundle、从项目数据汇总 `used`、
 *    把结果变成信封」，任何一条兼容性规则都不在这里写；
 * 2. **换版只写 `site.preset` 一个字段**——经 `.lock` + `ProjectSchema` 校验 + 原子写
 *    （与 /api/save 的 project 补丁同一条路径），**不自动构建**：换版后什么时候重建
 *    是用户的决定，产物侧的 `presetDigest` 会让旧产物在下一次检查里自然过期；
 * 3. **复制只走「内置 → 项目」**——清单合并与逐目录校验是 `templates` 的 `listTemplates`，
 *    这里只做源目录防穿越、锁内临时目录 + 校验 + 原子 rename，校验规则一条不复制。
 */

import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { join, relative, sep } from 'node:path';

import { ProjectSchema, type Diagnostic } from '@psb/core-schema';
import { PROJECT_FILE_NAME, readProject, readProjectDocument, writeProject } from '@psb/project-io';
import {
  RENDER_CONTRACT_VERSION,
  checkSwapCompatibility,
  listTemplates as listTemplateListings,
  loadLayersTolerant,
  loadPreset,
  loadTemplate,
  withWriteLock,
  type PresetLoad,
} from '@psb/skill-cli';

import {
  failureOf,
  ioFailure,
  preconditionFailure,
  schemaFailure,
  usageFailureOf,
  type ServiceResult,
} from './state.js';
import type { StudioFailure } from './types.js';

/** 模板目录名（project-layout.md §2：项目根的 `templates/` 覆盖内置预设）。 */
const USER_TEMPLATES_DIR = 'templates';

/** 复制路由与换版路由共用的模板 id 形状（ADR-0031 / D-163）。 */
const TEMPLATE_ID_PATTERN = /^[a-z0-9-]+$/u;

/**
 * 换版与复制两条写路共用的版本门（W16 S7 P3 只读防护；ADR-0078 / D-227，
 * data-model.md §11.3-5：v1 项目维持只读）。
 *
 * 在**既有写锁回调的首个业务步骤**调用：用 `readProjectDocument` 读当前盘面
 * （不是锁外那次预读——检查在锁外做的，真正的写入以锁内的最新盘面为准），
 * 非 v2 或读不出有效文档一律 `precondition / invalid-state` 拒写，读盘抛错走
 * 既有 `ioFailure` 信封。语义与 content.ts / import.ts 的局部版本门一致但不
 * 共享实现（不跨模块引私有门）；未开放真实 v2 模板写权限——锁外旧读取与锁层
 * 对 v2 的既有拒绝面不变，本门只把 v1 的实际写分支关上（同名换版 no-op 在
 * 锁外，不受影响）。
 */
async function templateWriteVersionGate(
  root: string,
  rejectPath: string,
): Promise<StudioFailure | null> {
  let document: Awaited<ReturnType<typeof readProjectDocument>>;
  try {
    document = await readProjectDocument(root);
  } catch (error) {
    return ioFailure(error);
  }
  if (!document.ok || document.value.kind !== 'v2') {
    return preconditionFailure('invalid-state', rejectPath);
  }
  return null;
}

/** 清单里的一条预设（studio-http.md §3 /api/templates 行的字段照抄）。 */
export interface TemplateSummary {
  readonly templateId: string;
  /** `template.json` 的 `name`（Localized）原样带出，界面按语言挑一条显示。 */
  readonly name: Readonly<Record<string, string>>;
  readonly contractVersion: number;
  readonly slots: readonly { readonly name: string; readonly accepts: readonly string[] }[];
  readonly source: 'builtin' | 'project';
}

export interface TemplatesPayload {
  readonly presets: readonly TemplateSummary[];
  readonly current: string;
}

async function loadOne(
  root: string,
  preset: string,
  builtinTemplatesDir: string | undefined,
): Promise<PresetLoad> {
  return loadPreset({
    root,
    userTemplatesDir: join(root, USER_TEMPLATES_DIR),
    preset,
    renderContractVersion: RENDER_CONTRACT_VERSION,
    ...(builtinTemplatesDir === undefined ? {} : { builtinTemplatesDir }),
  });
}

/** —— GET /api/templates：全部有效内置/项目模板 + 当前预设 —— */
export async function listTemplates(
  root: string,
  options: { readonly builtinTemplatesDir?: string } = {},
): Promise<ServiceResult<TemplatesPayload>> {
  const project = await readProject(root);
  if (!project.ok) {
    return schemaFailure(PROJECT_FILE_NAME, {
      issues: [{ code: 'schema.invalid', path: [PROJECT_FILE_NAME] }],
    });
  }
  const current = project.value.site.preset;

  let presets: TemplateSummary[];
  try {
    const listed = await listTemplateListings({
      userTemplatesDir: join(root, USER_TEMPLATES_DIR),
      renderContractVersion: RENDER_CONTRACT_VERSION,
      ...(options.builtinTemplatesDir === undefined
        ? {}
        : { builtinTemplatesDir: options.builtinTemplatesDir }),
    });
    presets = listed.map((entry) => ({
      templateId: entry.templateId,
      name: { ...entry.name },
      contractVersion: entry.contractVersion,
      slots: entry.slots.map((slot) => ({ name: slot.name, accepts: [...slot.accepts] })),
      source: entry.source,
    }));
  } catch (error) {
    return ioFailure(error);
  }

  return { ok: true, value: { presets, current } };
}

/** —— POST /api/template：校验兼容 → 锁内写 `site.preset` —— */
export async function swapTemplate(
  root: string,
  input: { readonly preset: string },
  options: {
    readonly builtinTemplatesDir?: string;
    readonly appVersion: string;
  },
): Promise<ServiceResult<{ readonly preset: string }>> {
  // 预设名形状（与 `psb init --preset` 同一条规则）；resolveTemplate 对非法名也会拒，
  // 这里先拦是为了让 usage 归 usage，而不是躲在模板诊断后面。
  if (!/^[a-z0-9-]+$/u.test(input.preset)) {
    return usageFailureOf('preset', '匹配 [a-z0-9-]+ 的模板 id', input.preset);
  }

  const project = await readProject(root);
  if (!project.ok) {
    return schemaFailure(PROJECT_FILE_NAME, {
      issues: [{ code: 'schema.invalid', path: [PROJECT_FILE_NAME] }],
    });
  }
  const currentName = project.value.site.preset;

  const current = await loadOne(root, currentName, options.builtinTemplatesDir);
  if (current.bundle === null) {
    // 当前模板本身读不出来：没有「当前」可比对，换版无从谈起（不是 next 的问题）。
    return preconditionWithDiagnostics('invalid-state', current.diagnostics);
  }
  if (current.bundle.manifest.templateId === input.preset) {
    // 幂等 no-op：换成自己不动盘（与 §6 的幂等口径一致）。
    return { ok: true, value: { preset: input.preset } };
  }

  const next = await loadOne(root, input.preset, options.builtinTemplatesDir);
  if (next.bundle === null) {
    return preconditionWithDiagnostics('not-found', next.diagnostics);
  }

  // `used` 从项目数据汇总：页面 kind（含撤下页——它们同样要版式可接）与内容模块类型。
  const layers = await loadLayersTolerant(root);
  if (!layers.ok) {
    return failureOf(layers.failure);
  }
  const kinds = [...new Set(layers.layers.pages.map((page) => page.kind))];
  const moduleTypes = [
    ...new Set(layers.layers.pages.flatMap((page) => page.modules.map((module) => module.type))),
  ];
  const verdict = checkSwapCompatibility(current.bundle, next.bundle, { kinds, moduleTypes });
  if (!verdict.ok) {
    return preconditionWithDiagnostics('incompatible', verdict.diagnostics);
  }

  const outcome = await withWriteLock(
    root,
    { appVersion: options.appVersion },
    { waitSeconds: 0 },
    async (): Promise<ServiceResult<{ readonly preset: string }>> => {
      // 版本门是锁内首个业务步骤（W16 S7 P3 只读防护）：v1 项目（或读不出有效
      // 文档）一律拒写实际换版分支，先于锁内重读与合并（拒绝 path 是
      // project.json——写的就是这个文件）。
      const gate = await templateWriteVersionGate(root, PROJECT_FILE_NAME);
      if (gate !== null) {
        return gate;
      }
      // 锁内重读：检查在锁外做的（只读），真正的写入以锁内的最新盘面为准。
      const latest = await readProject(root);
      if (!latest.ok) {
        return schemaFailure(PROJECT_FILE_NAME, {
          issues: [{ code: 'schema.invalid', path: [PROJECT_FILE_NAME] }],
        });
      }
      // preset 名与 templateId 相等（模板第 2 条校验：目录名 == templateId），
      // 写用户请求的那个名字，不绕道 manifest。
      const merged = {
        ...latest.value,
        site: { ...latest.value.site, preset: input.preset },
      };
      const parsed = ProjectSchema.safeParse(merged);
      if (!parsed.success) {
        return schemaFailure(PROJECT_FILE_NAME, parsed.error);
      }
      try {
        await writeProject(root, parsed.data);
      } catch (error) {
        return ioFailure(error);
      }
      return { ok: true as const, value: { preset: input.preset } };
    },
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

/** POST /api/templates/duplicate 的成功值（studio-http.md §3）。 */
export interface DuplicateTemplateValue {
  readonly templateId: string;
  readonly source: 'project';
  /** 复制出的 id 与某个内置模板同名：运行时用户目录会整目录覆盖内置。 */
  readonly shadowsBuiltin: boolean;
}

/**
 * —— POST /api/templates/duplicate：内置模板整目录复制成项目模板 ——
 *
 * 只接受内置源（D-163）：项目模板之间互拷会变成第二套版本管理，任意目录导入则把
 * 文件系统边界带进 API。源目录必须是非符号链接的真实目录，并用 `realpath` 再确认
 * 仍在内置根内；复制先落 `.duplicate-*` 临时目录，`loadTemplate` 通过后才 `rename`。
 */
export async function duplicateTemplate(
  root: string,
  input: { readonly from: string; readonly to: string },
  options: {
    readonly builtinTemplatesDir?: string;
    readonly appVersion: string;
    /** 复制出的文件（相对项目根、POSIX）：监听器用来抑制自己的 `file.changed`。 */
    readonly onFilesWritten?: (paths: readonly string[]) => void;
  },
): Promise<ServiceResult<DuplicateTemplateValue>> {
  // 路由已拦一次；服务层是最终权限，直接调用者也走同一条形状门。
  if (!TEMPLATE_ID_PATTERN.test(input.from)) {
    return usageFailureOf('from', '匹配 [a-z0-9-]+ 的模板 id', input.from);
  }
  if (!TEMPLATE_ID_PATTERN.test(input.to)) {
    return usageFailureOf('to', '匹配 [a-z0-9-]+ 的模板 id', input.to);
  }

  const project = await readProject(root);
  if (!project.ok) {
    return schemaFailure(PROJECT_FILE_NAME, {
      issues: [{ code: 'schema.invalid', path: [PROJECT_FILE_NAME] }],
    });
  }

  const builtinRoot = options.builtinTemplatesDir;
  if (builtinRoot === undefined) {
    return preconditionWithDiagnostics('not-found', []);
  }
  const sourceDir = join(builtinRoot, input.from);
  if (!(await isPlainDirectory(sourceDir)) || !(await isInside(builtinRoot, sourceDir))) {
    return preconditionWithDiagnostics('not-found', []);
  }
  const source = await loadTemplate(sourceDir, { renderContractVersion: RENDER_CONTRACT_VERSION });
  if (!source.ok) {
    // 内置目录存在但自身不合法：不在项目里复制一份坏模板。
    return preconditionWithDiagnostics('invalid-state', source.diagnostics);
  }

  const shadowsBuiltin = await isPlainDirectory(join(builtinRoot, input.to));
  const userTemplatesDir = join(root, USER_TEMPLATES_DIR);
  const targetDir = join(userTemplatesDir, input.to);
  const targetPath = toPosix(relative(root, targetDir));

  const outcome = await withWriteLock(
    root,
    { appVersion: options.appVersion },
    { waitSeconds: 0 },
    async (): Promise<ServiceResult<DuplicateTemplateValue>> => {
      // 版本门是锁内首个业务步骤（W16 S7 P3 只读防护）：先于目标复核与任何
      // mkdir/mkdtemp/cp/rename——v1 项目连临时目录都不该建（拒绝 path 是目标
      // 模板树的既有 POSIX 相对路径 templates/<to>）。
      const gate = await templateWriteVersionGate(root, targetPath);
      if (gate !== null) {
        return gate;
      }
      // 锁内复核：目标可能在锁外的校验期间被创建（同一服务的另一请求或外部工具）。
      if (await pathExists(targetDir)) {
        return failureOf({
          errorKind: 'precondition',
          precondition: { reason: 'target-not-empty', path: targetPath },
        });
      }

      let tempParent: string;
      try {
        await mkdir(userTemplatesDir, { recursive: true });
        tempParent = await mkdtemp(join(userTemplatesDir, '.duplicate-'));
      } catch (error) {
        return ioFailure(error);
      }
      try {
        const staged = join(tempParent, input.to);
        await cp(sourceDir, staged, {
          recursive: true,
          errorOnExist: true,
          force: false,
          dereference: false,
        });
        await rewriteTemplateId(staged, input.to);
        // 目录名 == templateId（第 2 条校验），所以临时目录里也必须用 to 命名。
        const copied = await loadTemplate(staged, {
          renderContractVersion: RENDER_CONTRACT_VERSION,
        });
        if (!copied.ok) {
          return preconditionWithDiagnostics('invalid-state', copied.diagnostics);
        }
        const written = await listRelativeFiles(staged);
        try {
          await rename(staged, targetDir);
        } catch (error) {
          // Windows 的 rename 覆盖已有目录报 EPERM/EACCES 而不是 EEXIST：先看目标是否真的在了。
          if (await pathExists(targetDir)) {
            return failureOf({
              errorKind: 'precondition',
              precondition: { reason: 'target-not-empty', path: targetPath },
            });
          }
          return ioFailure(error);
        }
        options.onFilesWritten?.(
          written.map((path) => `${USER_TEMPLATES_DIR}/${input.to}/${path}`),
        );
        return {
          ok: true as const,
          value: { templateId: input.to, source: 'project', shadowsBuiltin },
        };
      } catch (error) {
        return ioFailure(error);
      } finally {
        // rename 成功后 staged 已不在；这里只清掉空的临时父目录。失败时整个暂存区被删。
        await rm(tempParent, { recursive: true, force: true, maxRetries: 10, retryDelay: 20 });
      }
    },
  );
  if (!outcome.ok) {
    return failureOf(outcome.failure);
  }
  return outcome.value;
}

/** 源目录必须是非符号链接的真实目录（`lstat` 不跟随）。 */
async function isPlainDirectory(dir: string): Promise<boolean> {
  try {
    return (await lstat(dir)).isDirectory();
  } catch {
    return false;
  }
}

/** `dir` 的真实路径必须落在 `root` 之内（D-163 的 realpath 复核）。 */
async function isInside(root: string, dir: string): Promise<boolean> {
  try {
    const [rootReal, dirReal] = await Promise.all([realpath(root), realpath(dir)]);
    return dirReal === rootReal || dirReal.startsWith(rootReal + sep);
  } catch {
    return false;
  }
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await lstat(path);
    return true;
  } catch (error) {
    // 读不到（EACCES 等）按「已存在」处理：宁可拒绝复制，也不覆盖未知状态。
    return (error as NodeJS.ErrnoException).code !== 'ENOENT';
  }
}

/** 复制后把声明里的 `templateId` 改成目标 id；源已通过 `loadTemplate`，JSON 形状可信。 */
async function rewriteTemplateId(dir: string, templateId: string): Promise<void> {
  const file = join(dir, 'template.json');
  const parsed: unknown = JSON.parse(await readFile(file, 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('template.json is not an object');
  }
  const manifest = { ...(parsed as Record<string, unknown>), templateId };
  await writeFile(file, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
}

/** 暂存目录内的文件（相对暂存根、POSIX）；目录不单独登记（父目录抑制已覆盖）。 */
async function listRelativeFiles(dir: string, prefix = ''): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const relativePath = prefix.length === 0 ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) {
      found.push(...(await listRelativeFiles(join(dir, entry.name), relativePath)));
    } else {
      found.push(relativePath);
    }
  }
  return found;
}

function toPosix(path: string): string {
  return sep === '/' ? path : path.split(sep).join('/');
}

/** `precondition` + 顶层 `diagnostics`（studio-http.md §3 /api/template 行的失败形状）。 */
function preconditionWithDiagnostics(
  reason: 'not-found' | 'incompatible' | 'invalid-state',
  diagnostics: readonly Diagnostic[],
) {
  return failureOf({ errorKind: 'precondition', precondition: { reason }, diagnostics });
}
