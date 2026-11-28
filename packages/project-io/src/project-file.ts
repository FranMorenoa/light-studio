/**
 * `project.json` 的读入与写出。
 *
 * 规格：
 * - docs/specs/project-layout.md §3：文件在项目根、写入原子替换、不做局部 patch；
 * - docs/specs/data-model.md §6.4：`zProject` 形状（本文件只做形状校验，不判 I-01～I-12）；
 * - docs/ARCHITECTURE.md §11.4：临时文件 + rename；
 * - docs/specs/diagnostics.md §6.6：`project.schema_too_new`（本文件唯一会产出的 code）。
 *
 * 失败模型的分工见 `errors.ts`：`project.schema_too_new` 有 code，走 `Result.ok === false`；
 * 「读不出 / 不是 JSON / 形状不合法」没有对应 code，抛 `ProjectFileError`。
 */

import { readFile } from 'node:fs/promises';

import { errorMessage, writeTextAtomic } from './atomic.js';
import { stableJson } from './canonical.js';
import { ProjectFileError } from './errors.js';
import { withProjectLock } from './lock.js';
import { projectFilePath, PROJECT_FILE_NAME } from './paths.js';
import { parseProjectV2Document } from './project-v2.js';
import { SUPPORTED_SCHEMA_VERSION, parseProjectDocument, type Project } from './project.js';
import type { ProjectV2 } from '@psb/core-schema';
import type { Diagnostic, LockContext, Result } from './types.js';

const BOM = '\uFEFF';

function stripBom(text: string): string {
  return text.startsWith(BOM) ? text.slice(BOM.length) : text;
}

/** 只取 `schemaVersion`，不校验其它字段——用于在形状校验之前先判「版本过高」。 */
function peekSchemaVersion(value: unknown): number | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  const version = (value as Record<string, unknown>)['schemaVersion'];
  return typeof version === 'number' && Number.isInteger(version) ? version : null;
}

/** `project.schema_too_new`（G2-19：只读打开、拒绝写入）。 */
export function schemaTooNewDiagnostic(file: string, found: number): Diagnostic {
  return schemaTooNewDiagnosticFor(file, found, SUPPORTED_SCHEMA_VERSION);
}

/** Version-aware variant used by the additive v1/v2 reader. */
export function schemaTooNewDiagnosticFor(
  file: string,
  found: number,
  supported: number,
): Diagnostic {
  return {
    code: 'project.schema_too_new',
    severity: 'error',
    params: { found, supported },
    target: { kind: 'project', id: PROJECT_FILE_NAME },
    evidence: { path: file },
  };
}

export const LATEST_SCHEMA_VERSION = 2;

export type ProjectDocument =
  | { kind: 'v1'; value: Project; rawText: string; rawDocument: unknown }
  | { kind: 'v2'; value: ProjectV2; rawText: string; rawDocument: unknown };

/**
 * 读 `project.json`。
 *
 * 返回 `Result`，且**只有一种失败**：`schemaVersion` 高于本程序支持的最高版本。
 * 其余失败抛 `ProjectFileError`（见 `errors.ts` 的分工说明）。
 */
export async function readProject(root: string): Promise<Result<Project>> {
  const file = projectFilePath(root);

  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    throw new ProjectFileError(file, 'unreadable', errorMessage(error));
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripBom(text));
  } catch (error) {
    throw new ProjectFileError(file, 'invalid-json', errorMessage(error));
  }

  const found = peekSchemaVersion(parsed);
  if (found !== null && found > SUPPORTED_SCHEMA_VERSION) {
    return { ok: false, diagnostics: [schemaTooNewDiagnostic(file, found)] };
  }

  return { ok: true, value: parseProjectDocument(parsed, file) };
}

/**
 * Additive reader for W16. It returns the original JSON text so a migration can
 * prove that a read-only open did not rewrite the v1 project.
 */
export async function readProjectDocument(root: string): Promise<Result<ProjectDocument>> {
  const file = projectFilePath(root);

  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    throw new ProjectFileError(file, 'unreadable', errorMessage(error));
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripBom(text));
  } catch (error) {
    throw new ProjectFileError(file, 'invalid-json', errorMessage(error));
  }

  const found = peekSchemaVersion(parsed);
  if (found !== null && found > LATEST_SCHEMA_VERSION) {
    return {
      ok: false,
      diagnostics: [schemaTooNewDiagnosticFor(file, found, LATEST_SCHEMA_VERSION)],
    };
  }
  if (found === 2) {
    return {
      ok: true,
      value: {
        kind: 'v2',
        value: parseProjectV2Document(parsed, file),
        rawText: text,
        rawDocument: parsed,
      },
    };
  }
  return {
    ok: true,
    value: {
      kind: 'v1',
      value: parseProjectDocument(parsed, file),
      rawText: text,
      rawDocument: parsed,
    },
  };
}

/**
 * 只读 `schemaVersion`，读不到返回 `null`。
 *
 * 供写权限判定使用：版本过高要拦写（G2-19），但那时项目本身可能已经有别的问题，
 * 所以这里刻意不抛异常、不校验其它字段。
 */
export async function readSchemaVersion(root: string): Promise<number | null> {
  try {
    const text = await readFile(projectFilePath(root), 'utf8');
    return peekSchemaVersion(JSON.parse(stripBom(text)) as unknown);
  } catch {
    return null;
  }
}

/**
 * 写 `project.json`：先校验形状，再原子替换。
 *
 * 落盘格式由 `stableJson` 决定（键序固定、两空格缩进、末尾一个 LF、UTF-8 无 BOM），
 * 保证「内容没变时重写不产生 Git 噪声」。
 *
 * **调用方必须先持有 `.lock`**（AGENTS.md 红线 7）——本函数不检查锁状态，请走
 * `withProjectLock`。
 */
export async function writeProject(root: string, project: Project): Promise<void> {
  const file = projectFilePath(root);
  // 形状不合法就不落盘：宁可这次保存失败，也不要把坏数据写成正式历史。
  const normalized = parseProjectDocument(project, file);
  await writeTextAtomic(file, stableJson(normalized));
}

/** v2 writer; the legacy writeProject intentionally remains v1-only. */
export async function writeProjectV2(root: string, project: ProjectV2): Promise<void> {
  const file = projectFilePath(root);
  const normalized = parseProjectV2Document(project, file);
  await writeTextAtomic(file, stableJson(normalized));
}

export function writeProjectV2Locked(
  root: string,
  project: ProjectV2,
  context: LockContext,
): Promise<Result<ProjectV2>> {
  return withProjectLock(root, context, async () => {
    await writeProjectV2(root, project);
    return project;
  });
}

/**
 * 写出 `project.json`，**自带取锁**——红线 7 要求「任何写操作都先取 `.lock`」，
 * 这里把「取锁 → 校验 → 原子替换 → 释放」合成一步，调用方没有漏掉锁的机会。
 *
 * 失败形状：被别人持有 → `Result.ok === false`（`git.lock_conflict`，与
 * `withProjectLock` 一致）；形状不合法 → 抛 `ProjectFileError`（无对应诊断 code）。
 * `mode: 'session'` 时锁不自动释放，语义照 §4.5。
 */
export async function writeProjectLocked(
  root: string,
  project: Project,
  context: LockContext,
): Promise<Result<Project>> {
  return withProjectLock(root, context, async (): Promise<Project> => {
    await writeProject(root, project);
    return project;
  });
}
