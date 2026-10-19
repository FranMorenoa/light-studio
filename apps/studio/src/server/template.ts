/**
 * GET /api/templates 与 POST /api/template 的服务端实现（studio-http.md §3，Wave 5 S4）。
 *
 * 两条边界写死：
 * 1. **兼容性判定只有一份实现**——`templates` 包的 `checkSwapCompatibility`（本包经
 *    `skill-cli` 转口引用），这里只负责「加载两个 bundle、从项目数据汇总 `used`、
 *    把结果变成信封」，任何一条兼容性规则都不在这里写；
 * 2. **换版只写 `site.preset` 一个字段**——经 `.lock` + `ProjectSchema` 校验 + 原子写
 *    （与 /api/save 的 project 补丁同一条路径），**不自动构建**：换版后什么时候重建
 *    是用户的决定，产物侧的 `presetDigest` 会让旧产物在下一次检查里自然过期。
 */

import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import { ProjectSchema, type Diagnostic } from '@psb/core-schema';
import { PROJECT_FILE_NAME, readProject, writeProject } from '@psb/project-io';
import {
  RENDER_CONTRACT_VERSION,
  checkSwapCompatibility,
  loadLayersTolerant,
  loadPreset,
  withWriteLock,
  type PresetLoad,
} from '@psb/skill-cli';

import {
  failureOf,
  ioFailure,
  schemaFailure,
  usageFailureOf,
  type ServiceResult,
} from './state.js';

/** 模板目录名（project-layout.md §2：项目根的 `templates/` 覆盖内置预设）。 */
const USER_TEMPLATES_DIR = 'templates';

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

/** `PresetLoad` 的 bundle 侧摘要（加载失败为 null，诊断在 `diagnostics`）。 */
function summarize(load: PresetLoad, source: TemplateSummary['source']): TemplateSummary | null {
  const bundle = load.bundle;
  if (bundle === null) {
    return null;
  }
  const manifest = bundle.manifest;
  const name: Record<string, string> = {};
  for (const [locale, text] of Object.entries(manifest.name)) {
    if (text !== undefined) {
      name[locale] = text;
    }
  }
  return {
    templateId: manifest.templateId,
    name,
    contractVersion: manifest.contractVersion,
    slots: manifest.slots.map((slot) => ({
      name: slot.name,
      accepts: [...slot.accepts],
    })),
    source,
  };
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

/** —— GET /api/templates：内置预设清单 + 当前预设（用户模板时） —— */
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

  const presets: TemplateSummary[] = [];
  const seen = new Set<string>();
  let builtinNames: string[] = [];
  if (options.builtinTemplatesDir !== undefined) {
    try {
      const entries = await readdir(options.builtinTemplatesDir, { withFileTypes: true });
      builtinNames = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
    } catch (error) {
      return ioFailure(error);
    }
  }
  for (const name of builtinNames) {
    const summary = summarize(await loadOne(root, name, options.builtinTemplatesDir), 'builtin');
    if (summary !== null) {
      presets.push(summary);
      seen.add(summary.templateId);
    }
  }

  // 当前预设若是用户模板（不在内置清单里）也列出来，界面才有「当前是哪个」可显示；
  // 加载失败就跳过——模板缺失由 CHK-10 在检查里报（project.preset_*），这里不拦清单。
  const currentLoad = await loadOne(root, current, options.builtinTemplatesDir);
  const currentSummary = summarize(currentLoad, 'project');
  if (currentSummary !== null && !seen.has(currentSummary.templateId)) {
    presets.push(currentSummary);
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

/** `precondition` + 顶层 `diagnostics`（studio-http.md §3 /api/template 行的失败形状）。 */
function preconditionWithDiagnostics(
  reason: 'not-found' | 'incompatible' | 'invalid-state',
  diagnostics: readonly Diagnostic[],
) {
  return failureOf({ errorKind: 'precondition', precondition: { reason }, diagnostics });
}
