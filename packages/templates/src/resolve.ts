/**
 * 模板解析：用户项目 `templates/` 优先，同名内置预设**整目录覆盖**（docs/specs/
 * template-contract.md §3.3、T-Q02）。
 *
 * 「整目录、不合并、不继承」是这里唯一的行为约定：一旦允许逐文件合并，用户改一个
 * `styles.css` 就会静默继承到内置模板未来新增的 `detail.css`，而那份 CSS 是按另一套
 * 插槽写的——问题会推迟到渲染期才炸。整目录覆盖的代价是用户必须拷全，但语义是确定的。
 *
 * **契约缺口（A-01）**：§3.3 只说「内置预设」在哪被覆盖，没说内置预设的**根目录**从哪来。
 * 本实现加一个可选参数 `builtinTemplatesDir` 兜住：不给就只查用户目录（行为退化为
 * 「只有用户模板」），给了才能走覆盖与回退。等契约补上权威来源（环境变量？运行时装配？
 * `@psb/compose` 的常量？）之后，这个字段可以删掉。
 */
import { resolve } from 'node:path';

import { diagnostic, toPosixPath } from './diagnostics.js';
import { loadTemplate } from './load.js';
import { TEMPLATE_ID_PATTERN } from './manifest.js';
import { isDirectory } from './source.js';
import type { Result, TemplateBundle } from './types.js';

/** `resolveTemplate` 的入参（§5.5 + A-01 的可选内置根）。 */
export interface ResolveTemplateInput {
  /** 预设名，等同于模板目录名与 `templateId`。 */
  preset: string;
  /** 用户项目的 `templates/` 目录（其下每个子目录是一个模板）。 */
  userTemplatesDir: string;
  /** 运行时支持的模板契约版本。 */
  renderContractVersion: number;
  /**
   * 内置预设的根目录（`templates/<preset>/` 的上一层）。
   *
   * 可选：契约没写这个根从哪来（A-01）。不传时只解析用户目录。
   */
  builtinTemplatesDir?: string;
}

/**
 * 解析出实际生效的模板。
 *
 * 返回的 `overridesBuiltin` 让调用方能报 T-Q02「内置模板 X 被本地覆盖」——覆盖是用户的
 * 显式行为，但用户常常忘了自己覆盖过，静默生效会让「为什么样式没更新」变成悬案。
 */
export async function resolveTemplate(
  input: ResolveTemplateInput,
): Promise<Result<{ bundle: TemplateBundle; overridesBuiltin: boolean }>> {
  const { preset } = input;

  // 预设名必须是合法 templateId：目录名 == templateId 是第 2 条校验的一部分，非法名不可能
  // 命中任何模板，也没有必要去拼出 `../../` 这样的路径。
  if (!TEMPLATE_ID_PATTERN.test(preset)) {
    return {
      ok: false,
      diagnostics: [
        diagnostic({
          code: 'template.missing_manifest',
          severity: 'error',
          params: { templateId: preset, path: toPosixPath(preset) },
          target: { kind: 'artifact', id: toPosixPath(preset) },
        }),
      ],
    };
  }

  const userDir = resolve(input.userTemplatesDir, preset);
  const builtinDir =
    input.builtinTemplatesDir === undefined ? null : resolve(input.builtinTemplatesDir, preset);

  const userExists = await isDirectory(userDir);
  const builtinExists = builtinDir === null ? false : await isDirectory(builtinDir);

  if (userExists) {
    const loaded = await loadTemplate(userDir, {
      renderContractVersion: input.renderContractVersion,
    });
    if (!loaded.ok) {
      return loaded;
    }
    return { ok: true, value: { bundle: loaded.value, overridesBuiltin: builtinExists } };
  }

  if (builtinDir !== null && builtinExists) {
    const loaded = await loadTemplate(builtinDir, {
      renderContractVersion: input.renderContractVersion,
    });
    if (!loaded.ok) {
      return loaded;
    }
    return { ok: true, value: { bundle: loaded.value, overridesBuiltin: false } };
  }

  // 两处都没有：报用户目录下的候选路径——那才是用户能动手的地方。
  return {
    ok: false,
    diagnostics: [
      diagnostic({
        code: 'template.missing_manifest',
        severity: 'error',
        params: { templateId: preset, path: toPosixPath(preset) },
        target: { kind: 'artifact', id: toPosixPath(preset) },
      }),
    ],
  };
}
