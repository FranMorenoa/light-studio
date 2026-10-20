/**
 * 模板清单（ADR-0031 / D-163，`studio-http.md` §3 `/api/templates` 的底层）。
 *
 * 合并口径与 `resolveTemplate` 保持一致：**同 id 用户目录优先**。区别只在于这里不短路报错，
 * 而是逐目录 `loadTemplate`：有效的入清单，无效的跳过（由 CHK-10 在检查里报）。
 *
 * 跳过用户目录里无效的同名模板时，**不会**把内置那一份补回清单——运行时解析用户优先且
 * 不静默回退（§11.1），清单若显示内置可换、实际换版却失败，就是在骗人。
 */
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';

import type { Diagnostic } from '@psb/core-schema';

import { loadTemplate } from './load.js';
import type { TemplateManifest } from './manifest.js';

/** 清单项。`valid` 目前恒为 `true`；保留字段供后续「仅发现、未校验」的入口使用。 */
export interface TemplateListing {
  readonly templateId: string;
  readonly name: Readonly<Record<string, string>>;
  readonly source: 'builtin' | 'project';
  readonly contractVersion: number;
  readonly slots: readonly { readonly name: string; readonly accepts: readonly string[] }[];
  readonly valid: true;
  /** 加载失败时的诊断；清单只返回有效项，所以当前不会出现。 */
  readonly error?: readonly Diagnostic[];
}

export interface ListTemplatesInput {
  /** 内置模板根（可选；不传时只列项目模板）。 */
  readonly builtinTemplatesDir?: string;
  /** 项目根的 `templates/`。 */
  readonly userTemplatesDir: string;
  /** 运行时支持的模板契约版本，逐目录校验时使用。 */
  readonly renderContractVersion: number;
}

/**
 * 列出有效的内置与项目模板，按 `templateId` 稳定排序。
 *
 * 目录不存在按空处理（没有用户模板是常态）；其余 IO 错误照常抛出，由调用方决定
 * 变成 `env` 失败还是别的。
 */
export async function listTemplates(
  input: ListTemplatesInput,
): Promise<readonly TemplateListing[]> {
  const candidates = new Map<string, { dir: string; source: TemplateListing['source'] }>();

  if (input.builtinTemplatesDir !== undefined) {
    for (const name of await directoryNames(input.builtinTemplatesDir)) {
      candidates.set(name, { dir: join(input.builtinTemplatesDir, name), source: 'builtin' });
    }
  }
  for (const name of await directoryNames(input.userTemplatesDir)) {
    candidates.set(name, { dir: join(input.userTemplatesDir, name), source: 'project' });
  }

  const listings: TemplateListing[] = [];
  for (const templateId of [...candidates.keys()].sort(compareIds)) {
    const candidate = candidates.get(templateId);
    if (candidate === undefined) {
      continue;
    }
    const loaded = await loadTemplate(candidate.dir, {
      renderContractVersion: input.renderContractVersion,
    });
    if (!loaded.ok) {
      continue;
    }
    const manifest: TemplateManifest = loaded.value.manifest;
    listings.push({
      templateId: manifest.templateId,
      name: localizedName(manifest.name),
      source: candidate.source,
      contractVersion: manifest.contractVersion,
      slots: manifest.slots.map((slot) => ({
        name: slot.name,
        accepts: [...slot.accepts],
      })),
      valid: true,
    });
  }
  return listings;
}

/** 目录下的立即子目录名（不跟随符号链接，跳过点开头与 `node_modules`）。 */
async function directoryNames(root: string): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch (error) {
    if (isNotFound(error)) {
      return [];
    }
    throw error;
  }
  return entries
    .filter(
      (entry) =>
        entry.isDirectory() && !entry.name.startsWith('.') && entry.name !== 'node_modules',
    )
    .map((entry) => entry.name);
}

function compareIds(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

/** 去掉局部化映射里的 `undefined`（zod 的类型是可选值，信封要求纯字符串映射）。 */
function localizedName(name: Readonly<Record<string, string | undefined>>): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [locale, text] of Object.entries(name)) {
    if (text !== undefined) {
      result[locale] = text;
    }
  }
  return result;
}

function isNotFound(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const code = (error as { code?: unknown }).code;
  return code === 'ENOENT' || code === 'ENOTDIR';
}
