/**
 * 模板束的加载与快照（`templates` 包的调用方；本文件不含任何模板校验规则）。
 *
 * 两件事在这里发生，别混：
 * 1. **取模板束**：`resolveTemplate` 决定用用户 `templates/<preset>/` 还是内置预设；
 * 2. **造快照**：`checks` 要的是「只读事实」（`TemplateBundleSnapshot`），不是模板包
 *    自己的类型，所以字段逐个搬过去，不做判决。
 *
 * `renderContractVersion` 来自 `site-runtime` 的 `RENDER_CONTRACT_VERSION`（ADR-0016/D-072）：
 * 它是「渲染契约」的版本，不是 `psb` 自己的版本，二者不能混用一个常量。
 */

import { basename } from 'node:path';

import type { Diagnostic, ScopedSourceFile } from '@psb/core-schema';
import type { TemplateSnapshot } from '@psb/checks';
import { sha256Hex } from '@psb/media';
import {
  collectPresetFiles,
  loadTemplate,
  resolveTemplate,
  type TemplateBundle,
} from '@psb/templates';

/** 渲染契约版本的转口：Studio 的模板清单/换版路由与 loadPreset 用同一个数（Wave 5 S4）。 */
export { RENDER_CONTRACT_VERSION } from '@psb/site-runtime';

export interface PresetLoad {
  /** 解析成功的模板束；失败为 `null`（诊断在 `diagnostics` 里）。 */
  readonly bundle: TemplateBundle | null;
  /** 加载失败时 `templates` 包给的诊断原样带回。 */
  readonly diagnostics: readonly Diagnostic[];
  /** `scope: 'templates'` 的源文件摘要（`build-output.md` §4.3）。 */
  readonly sourceFiles: readonly ScopedSourceFile[];
  /** 交给 `checks` 的快照：成功是 bundle 快照，失败是 missing 快照。 */
  readonly snapshot: TemplateSnapshot;
}

export interface PresetLoadInput {
  readonly root: string;
  readonly userTemplatesDir: string;
  readonly preset: string;
  readonly renderContractVersion: number;
  readonly builtinTemplatesDir?: string;
}

/**
 * 加载一个预设。
 *
 * 路径口径与 P3 集成测试一致：模板源文件的 `path` **相对模板根**（不是相对项目根），
 * 这样 `presetDigest` 与 `scope: 'templates'` 用的是同一套键（`build-output.md` §4.3）。
 */
export async function loadPreset(input: PresetLoadInput): Promise<PresetLoad> {
  const resolved = await resolveTemplate({
    preset: input.preset,
    userTemplatesDir: input.userTemplatesDir,
    renderContractVersion: input.renderContractVersion,
    ...(input.builtinTemplatesDir === undefined
      ? {}
      : { builtinTemplatesDir: input.builtinTemplatesDir }),
  });

  if (!resolved.ok) {
    return {
      bundle: null,
      diagnostics: resolved.diagnostics,
      sourceFiles: [],
      snapshot: { missing: resolved.diagnostics },
    };
  }

  // 用户目录覆盖内置时 `resolveTemplate` 已读好；这里再 `loadTemplate` 一次会把同一个
  // 目录读两遍，所以只在 bundle 缺席（理论上不会）时兜底。
  const bundle = resolved.value.bundle;
  const presetFiles = collectPresetFiles(bundle);
  const sourceFiles: ScopedSourceFile[] = presetFiles.map((file) => ({
    path: file.path,
    sha256: sha256Hex(file.bytes),
    scope: 'templates',
  }));

  const manifest = bundle.manifest;
  const accepts = [...new Set(manifest.slots.flatMap((slot) => slot.accepts))].sort();

  return {
    bundle,
    diagnostics: [],
    sourceFiles,
    snapshot: {
      directoryName: basename(bundle.dir),
      templateId: manifest.templateId,
      contractVersion: manifest.contractVersion,
      slots: manifest.slots.map((slot) => ({ name: slot.name, accepts: slot.accepts })),
      accepts,
      layouts: Object.entries(manifest.layouts).map(([kind, slots]) => ({
        kind,
        slots: slots ?? [],
      })),
      tokens: manifest.tokens.allowed,
      styles: manifest.styles.map((path) => ({
        path,
        exists: bundle.styles.some((style) => style.path === path),
      })),
    },
  };
}

/** 供 `init` 之外的命令复用：把一个模板目录直接读成 bundle（`--assets` 等不需要）。 */
export async function readBundle(
  dir: string,
  renderContractVersion: number,
): Promise<TemplateBundle | null> {
  const loaded = await loadTemplate(dir, { renderContractVersion });
  return loaded.ok ? loaded.value : null;
}
