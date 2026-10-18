/**
 * 模板加载与 §11 的 14 条校验（docs/specs/template-contract.md §11）。
 *
 * 三条实现约束：
 * 1. **顺序短路**：14 条按表里顺序执行，第一条 error 就返回，不再往下查。倒过来（攒齐再报）
 *    会让「目录名写错」这种低级错误被后面十条派生错误淹没。
 * 2. **不 import @psb/site-runtime**：`renderContractVersion` 由调用方传数字（L3 不能依赖
 *    L7，packages.md §3）。这里也不读进程参数、不读自己的 package.json（G5）。
 * 3. **诊断只给证据，不给句子**：文案按 code 查表（AGENTS.md §3.3）。
 */
import { isAbsolute, basename, resolve, sep } from 'node:path';

import { PageKindSchema } from '@psb/core-schema';
import type { Diagnostic } from '@psb/core-schema';
import { TOKEN_NAMES } from '@psb/ui-tokens';

import { diagnostic, toPosixPath } from './diagnostics.js';
import { TEMPLATE_ID_MAX_LENGTH, TEMPLATE_ID_PATTERN, TemplateManifestSchema } from './manifest.js';
import { scanStyleSource } from './scan.js';
import { MODULE_TYPES, SLOT_NAMES } from './slots.js';
import { listFiles, readTextIfExists } from './source.js';
import type { Result, TemplateBundle, TemplateStyle } from './types.js';

/** `template.json` 的固定文件名（§3.1）。 */
const MANIFEST_FILE = 'template.json';

/** `renderer.mjs` 的固定文件名；存在即为模板自定义渲染器（§12）。 */
const RENDERER_FILE = 'renderer.mjs';

/** 素材目录名；其中的文件**不**参与 `presetDigest`（§14 T-Q10）。 */
const ASSETS_DIRECTORY = 'assets';

/** 样式体积预算：200KB（§11 第 12 条），不含 `assets/`。 */
export const STYLE_BUDGET_BYTES = 200 * 1024;

/** 插槽名闭集查表；从 SLOT_NAMES 派生，不另写一份字面量。 */
const SLOT_NAME_LOOKUP: ReadonlySet<string> = new Set<string>(SLOT_NAMES);

/** 模块类型闭集查表。 */
const MODULE_TYPE_LOOKUP: ReadonlySet<string> = new Set<string>(MODULE_TYPES);

/** 令牌名闭集查表（ui-tokens 是令牌的唯一真源，§7.1）。 */
const TOKEN_NAME_LOOKUP: ReadonlySet<string> = new Set<string>(TOKEN_NAMES);

/** `loadTemplate` 的调用参数。 */
export interface LoadTemplateOptions {
  /** 运行时支持的模板契约版本；由调用方（compose / site-runtime）传入，不由本包推断。 */
  readonly renderContractVersion: number;
}

/**
 * 按 §11 加载并校验一个模板目录。
 *
 * `dir` 可以是相对路径，返回值里的 `bundle.dir` 一定是绝对路径：后续所有读取都以它为根，
 * 相对路径在进程工作目录变化后会指向别处。
 */
export async function loadTemplate(
  dir: string,
  options: LoadTemplateOptions,
): Promise<Result<TemplateBundle>> {
  const root = resolve(dir);
  const directoryName = basename(root);
  const warnings: Diagnostic[] = [];

  const manifestPath = toPosixPath(MANIFEST_FILE);
  const manifestTarget = { kind: 'artifact', id: manifestPath } as const;

  // 第 1 条：template.json 存在，且是合法 JSON。
  const manifestText = await readTextIfExists(resolve(root, MANIFEST_FILE));
  if (manifestText === null) {
    return fail(warnings, [
      diagnostic({
        code: 'template.missing_manifest',
        severity: 'error',
        params: { templateId: directoryName, path: manifestPath },
        target: manifestTarget,
      }),
    ]);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(manifestText);
  } catch (error) {
    const position = jsonErrorPosition(error);
    const line = position < 0 ? 0 : lineAt(manifestText, position);
    return fail(warnings, [
      diagnostic({
        code: 'template.invalid_json',
        severity: 'error',
        params: { path: manifestPath, line, reason: 'syntax' },
        target: manifestTarget,
        ...(line > 0 ? { evidence: { path: manifestPath, range: [line, line] } } : {}),
      }),
    ]);
  }

  const parsed = TemplateManifestSchema.safeParse(raw);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const location = issue === undefined ? '' : issue.path.join('.');
    return fail(warnings, [
      diagnostic({
        code: 'template.invalid_json',
        severity: 'error',
        params: { path: manifestPath, line: 0, reason: `schema:${location}` },
        target: manifestTarget,
      }),
    ]);
  }
  const manifest = parsed.data;
  const templateId = manifest.templateId;

  // 第 2 条：templateId 与目录名一致且格式合法。
  if (
    !TEMPLATE_ID_PATTERN.test(templateId) ||
    templateId.length > TEMPLATE_ID_MAX_LENGTH ||
    templateId !== directoryName
  ) {
    return fail(warnings, [invalidId(templateId, directoryName, manifestTarget)]);
  }

  // 第 3 条：contractVersion 等于运行时支持的版本。
  if (manifest.contractVersion !== options.renderContractVersion) {
    return fail(warnings, [
      diagnostic({
        code: 'template.contract_mismatch',
        severity: 'error',
        params: {
          templateId,
          found: manifest.contractVersion,
          supported: options.renderContractVersion,
        },
        target: manifestTarget,
      }),
    ]);
  }

  // 第 4 条：slots 名在封闭集内、无重复。
  const declaredSlots = new Set<string>();
  for (const [index, slot] of manifest.slots.entries()) {
    if (!SLOT_NAME_LOOKUP.has(slot.name) || declaredSlots.has(slot.name)) {
      return fail(warnings, [
        diagnostic({
          code: 'template.slot_unknown',
          severity: 'error',
          params: { templateId, slot: slot.name, location: `slots[${index}].name` },
          target: manifestTarget,
        }),
      ]);
    }
    declaredSlots.add(slot.name);
  }

  // 第 5 条：accepts 只含三类模块。
  for (const [index, slot] of manifest.slots.entries()) {
    for (const [acceptIndex, accept] of slot.accepts.entries()) {
      if (!MODULE_TYPE_LOOKUP.has(accept)) {
        return fail(warnings, [
          diagnostic({
            code: 'template.module_not_accepted',
            severity: 'error',
            // pageId 在加载期没有意义（不知道是哪一页），空串表示「声明期校验」。
            params: { templateId, slot: slot.name, moduleType: accept, pageId: '' },
            target: manifestTarget,
            evidence: {
              path: manifestPath,
              range: [index + acceptIndex + 1, index + acceptIndex + 1],
            },
          }),
        ]);
      }
    }
  }

  // 第 6 条：layouts 覆盖五类页面 kind。
  for (const kind of PageKindSchema.options) {
    if (!Object.hasOwn(manifest.layouts, kind)) {
      return fail(warnings, [
        diagnostic({
          code: 'template.missing_layout',
          severity: 'error',
          params: { templateId, pageKind: kind },
          target: manifestTarget,
        }),
      ]);
    }
  }

  // 第 7 条：layouts 引用的插槽都已声明。
  for (const [kind, slotNames] of Object.entries(manifest.layouts)) {
    for (const slotName of slotNames) {
      if (!declaredSlots.has(slotName)) {
        return fail(warnings, [
          diagnostic({
            code: 'template.slot_unknown',
            severity: 'error',
            params: { templateId, slot: slotName, location: `layouts.${kind}` },
            target: manifestTarget,
          }),
        ]);
      }
    }
  }

  // 第 8 条：required 插槽至少被一种 layout 用到（warning，不短路）。
  const usedSlots = new Set<string>();
  for (const slotNames of Object.values(manifest.layouts)) {
    for (const slotName of slotNames) {
      usedSlots.add(slotName);
    }
  }
  for (const [index, slot] of manifest.slots.entries()) {
    if (slot.required && !usedSlots.has(slot.name)) {
      warnings.push(
        diagnostic({
          code: 'template.slot_unknown',
          severity: 'warning',
          params: { templateId, slot: slot.name, location: `slots[${index}].required` },
          target: manifestTarget,
        }),
      );
    }
  }

  // 第 9 条：tokens.allowed 全存在于 ui-tokens。
  for (const [index, token] of manifest.tokens.allowed.entries()) {
    if (!TOKEN_NAME_LOOKUP.has(token)) {
      return fail(warnings, [
        diagnostic({
          code: 'template.token_unknown',
          severity: 'error',
          params: { templateId, token },
          target: manifestTarget,
          evidence: {
            path: manifestPath,
            range: [index + 1, index + 1],
          },
        }),
      ]);
    }
  }

  // 第 10 条：styles 文件都存在且可读。
  const styles: TemplateStyle[] = [];
  for (const entry of manifest.styles) {
    const stylePath = toPosixPath(entry);
    const text = isAbsolute(entry) ? null : await readInside(root, entry);
    if (text === null) {
      return fail(warnings, [
        diagnostic({
          code: 'template.style_missing',
          severity: 'error',
          params: { templateId, path: stylePath },
          target: { kind: 'artifact', id: stylePath },
        }),
      ]);
    }
    styles.push({ path: stylePath, text });
  }

  const assets = await listFiles(resolve(root, ASSETS_DIRECTORY));
  const rendererScript = await readTextIfExists(resolve(root, RENDERER_FILE));
  const bundle: TemplateBundle = {
    dir: root,
    manifest,
    styles,
    assets,
    ...(rendererScript === null ? {} : { rendererScript }),
  };

  // 第 11～14 条：CSS 静态规则。11～13 是 warning（累积），14 是 error（短路）。
  const { findings, unknownBreakpoints } = scanStyleSource(bundle);

  for (const finding of findings.importantOverrides) {
    warnings.push(
      diagnostic({
        code: 'template.important_override',
        severity: 'warning',
        params: { templateId, selector: finding.selector, property: finding.property },
        target: { kind: 'artifact', id: finding.path },
        evidence: { path: finding.path, range: [finding.line, finding.line] },
      }),
    );
  }

  const styleBytes = styles.reduce(
    (total, style) => total + Buffer.byteLength(style.text, 'utf8'),
    0,
  );
  if (styleBytes > STYLE_BUDGET_BYTES) {
    warnings.push(
      diagnostic({
        code: 'template.style_budget',
        severity: 'warning',
        params: { templateId, bytes: styleBytes, budget: STYLE_BUDGET_BYTES },
        target: manifestTarget,
      }),
    );
  }

  for (const finding of findings.colorLiterals) {
    warnings.push(
      diagnostic({
        code: 'template.color_literal',
        severity: 'warning',
        params: {
          templateId,
          path: finding.path,
          line: finding.line,
          literal: finding.literal ?? finding.value,
        },
        target: { kind: 'artifact', id: finding.path },
        evidence: { path: finding.path, range: [finding.line, finding.line] },
      }),
    );
  }

  if (unknownBreakpoints.length > 0) {
    return fail(warnings, [
      ...unknownBreakpoints.map((finding) =>
        diagnostic({
          code: 'template.breakpoint_unknown',
          severity: 'error',
          params: { templateId, path: finding.path, breakpoint: finding.breakpoint },
          target: { kind: 'artifact', id: finding.path },
          evidence: {
            path: finding.path,
            range: [finding.line, finding.line],
          },
        }),
      ),
    ]);
  }

  return { ok: true, value: bundle };
}

/** 第 2 条的诊断构造；格式非法与「目录名不一致」共用一个 code。 */
function invalidId(
  templateId: string,
  directoryName: string,
  target: Diagnostic['target'],
): Diagnostic {
  return diagnostic({
    code: 'template.duplicate_id',
    severity: 'error',
    params: { templateId, directoryName },
    target,
  });
}

/** 读模板根内的文件；解析结果跑出根目录时当作不存在（防 `../../etc/passwd`）。 */
async function readInside(root: string, entry: string): Promise<string | null> {
  const absolute = resolve(root, entry);
  if (absolute !== root && !absolute.startsWith(root + sep)) {
    return null;
  }
  return readTextIfExists(absolute);
}

/** 失败结果的统一出口：已累积的 warning 一并带回，不丢证据。 */
function fail(warnings: readonly Diagnostic[], diagnostics: readonly Diagnostic[]): Result<never> {
  return { ok: false, diagnostics: [...warnings, ...diagnostics] };
}

/** 从 `JSON.parse` 的报错里取字符位置；取不到返回 -1。 */
function jsonErrorPosition(error: unknown): number {
  const message = error instanceof Error ? error.message : '';
  const match = /position (\d+)/.exec(message);
  return match === null ? -1 : Number(match[1]);
}

/** 字符位置 → 1 起算的行号。 */
function lineAt(text: string, position: number): number {
  const end = Math.min(position, text.length);
  let line = 1;
  for (let index = 0; index < end; index += 1) {
    if (text[index] === '\n') {
      line += 1;
    }
  }
  return line;
}
