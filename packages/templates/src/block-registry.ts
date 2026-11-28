/**
 * 板块生产注册表：族准入清单 ∩ 磁盘有效资源的确定性交集。
 *
 * 隔离语义（设计 C2）：族级失败让 registry 整体失败；单个坏块/坏组合只产生诊断并从列表
 * 剔除，其余资源照常列出与加载。目录名与版本名的大小写碰撞整组隔离（Windows 大小写
 * 不敏感文件系统上的同名额风险）。
 */
import { diagnostic } from './diagnostics.js';
import { loadBlock, loadBlockVariants } from './block-load.js';
import type { BlockBundle, BlockRef } from './block-load.js';
import {
  familyInvalidManifest,
  familyResourceInvalid,
  computeFileSha256,
  FAMILY_MANIFEST_FILE,
  loadStyleFamily,
} from './family.js';
import type { FamilyManifest } from './family.js';
import { collectCompositions, type CompositionListing } from './composition.js';
import { validateRelativePath, type ResourceSource } from './source.js';
import type { Diagnostic } from '@psb/core-schema';
import type { Result } from './types.js';

/** 生产列表项：通过准入且磁盘有效的块版本。 */
export interface BlockListing {
  readonly blockId: string;
  readonly version: string;
  readonly digest: string;
}

/** 构建成功的注册表：族清单 + 隔离诊断 + 列表视图 + 加载入口。 */
export interface BlockRegistry {
  readonly family: FamilyManifest;
  /** 构建期收集的单块/单组合隔离诊断（族级失败直接走 Result 失败态，不进这里）。 */
  readonly diagnostics: readonly Diagnostic[];
  listBlocks(): readonly BlockListing[];
  listCompositions(): readonly CompositionListing[];
  /** 每次从 source 重新读取并完整复核；不用构建期缓存，避免持有过期字节。 */
  loadBlock(ref: BlockRef): Promise<Result<BlockBundle>>;
}

function registryDiagnostic(
  targetId: string,
  blockId: string,
  field: string,
  reason: string,
): Diagnostic {
  return diagnostic({
    code: 'block.invalid_manifest',
    severity: 'error',
    params: { blockId, field, reason },
    target: { kind: 'artifact', id: targetId },
  });
}

function registryResource(
  targetId: string,
  blockId: string,
  resource: string,
  reason: string,
): Diagnostic {
  return diagnostic({
    code: 'block.resource_invalid',
    severity: 'error',
    params: { blockId, resource, reason },
    target: { kind: 'artifact', id: targetId },
  });
}

function caseCollisions(names: string[]): string[][] {
  const groups = new Map<string, string[]>();
  for (const name of names) {
    const key = name.toLowerCase();
    const group = groups.get(key) ?? [];
    group.push(name);
    groups.set(key, group);
  }
  return [...groups.values()].filter((group) => new Set(group).size > 1);
}

function sortedNames(names: string[]): string[] {
  return [...names].sort((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

/** 扫描族根并构建注册表；族清单失败时整体失败。 */
export async function createBlockRegistry(source: ResourceSource): Promise<Result<BlockRegistry>> {
  const family = await loadStyleFamily(source);
  if (!family.ok) {
    return family;
  }
  const manifest = family.value;
  const diagnostics: Diagnostic[] = [];

  // ---- 块目录扫描：大小写碰撞整组隔离 ----
  let blockDirNames: string[];
  try {
    blockDirNames = sortedNames(
      ((await source.listDir('blocks')) ?? []).filter((name) => !name.startsWith('.')),
    );
  } catch {
    // 来源实现故障按 `io` 隔离：列不出目录等同于空目录（后续逐块核验会给出具体缺失诊断）。
    blockDirNames = [];
  }
  const collidedBlockNames = new Set<string>();
  for (const group of caseCollisions(blockDirNames)) {
    for (const name of group) {
      collidedBlockNames.add(name);
    }
    diagnostics.push(
      registryDiagnostic('blocks', sortedNames(group).join(' | '), 'blocks', 'case-collision'),
    );
  }

  // 版本目录的大小写碰撞：按登记 id 逐个扫描。
  const collidedVersionKeys = new Set<string>();
  for (const blockId of sortedNames([...new Set(manifest.blocks.map((entry) => entry.id))])) {
    if (collidedBlockNames.has(blockId)) {
      continue;
    }
    let versionNames: string[];
    try {
      versionNames = sortedNames(
        ((await source.listDir(`blocks/${blockId}`)) ?? []).filter((name) => !name.startsWith('.')),
      );
    } catch {
      continue;
    }
    for (const group of caseCollisions(versionNames)) {
      for (const name of group) {
        collidedVersionKeys.add(`${blockId}@${name.toLowerCase()}`);
      }
      diagnostics.push(
        registryDiagnostic(`blocks/${blockId}`, blockId, `blocks/${blockId}`, 'case-collision'),
      );
    }
  }

  // ---- 登记核验：族清单 ∩ 磁盘 ----
  const listings: BlockListing[] = [];
  for (const entry of [...manifest.blocks].sort((left, right) =>
    left.id !== right.id ? (left.id < right.id ? -1 : 1) : left.version < right.version ? -1 : 1,
  )) {
    if (collidedBlockNames.has(entry.id)) {
      continue;
    }
    if (collidedVersionKeys.has(`${entry.id}@${entry.version.toLowerCase()}`)) {
      continue;
    }
    const dirRel = `blocks/${entry.id}/${entry.version}`;
    try {
      const stat = await source.statFile(dirRel);
      if (stat !== 'directory') {
        diagnostics.push(registryResource(dirRel, entry.id, dirRel, 'missing'));
        continue;
      }
      const loaded = await loadBlockVariants(source, { blockId: entry.id, version: entry.version });
      if (loaded.ok) {
        listings.push({ blockId: entry.id, version: entry.version, digest: entry.digest });
      } else {
        diagnostics.push(...loaded.diagnostics);
      }
    } catch {
      // 来源实现的意外故障（diagnostics.md §6.11 的 `io`）：只隔离本块，其余资源照常列出。
      diagnostics.push(registryResource(dirRel, entry.id, dirRel, 'io'));
    }
  }

  // ---- 未登记的磁盘内容 ----
  const registeredIds = new Set(manifest.blocks.map((entry) => entry.id));
  for (const dirName of blockDirNames) {
    if (collidedBlockNames.has(dirName) || registeredIds.has(dirName)) {
      continue;
    }
    diagnostics.push(
      registryDiagnostic(`blocks/${dirName}`, dirName, 'family.blocks', 'unregistered-directory'),
    );
  }
  for (const blockId of sortedNames([...registeredIds])) {
    if (collidedBlockNames.has(blockId)) {
      continue;
    }
    let versionNames: string[];
    try {
      versionNames = sortedNames(
        ((await source.listDir(`blocks/${blockId}`)) ?? []).filter((name) => !name.startsWith('.')),
      );
    } catch {
      continue;
    }
    for (const versionName of versionNames) {
      const isRegistered = manifest.blocks.some(
        (entry) => entry.id === blockId && entry.version === versionName,
      );
      const isCollided = collidedVersionKeys.has(`${blockId}@${versionName.toLowerCase()}`);
      if (!isRegistered && !isCollided) {
        diagnostics.push(
          registryDiagnostic(
            `blocks/${blockId}`,
            blockId,
            `blocks/${blockId}`,
            'unregistered-directory',
          ),
        );
      }
    }
  }

  // ---- 组合 ----
  const compositions = await collectCompositions(source, manifest);

  const registry: BlockRegistry = {
    family: manifest,
    diagnostics: [...diagnostics, ...compositions.diagnostics],
    listBlocks: () => [...listings],
    listCompositions: () => [...compositions.listings],
    loadBlock: (ref: BlockRef) => loadBlock(source, ref),
  };
  return { ok: true, value: registry };
}

/** 独立列出生产块；单块隔离诊断经 `createBlockRegistry` 暴露（成功态不带 warning，D-051）。 */
export async function listBlocks(source: ResourceSource): Promise<Result<readonly BlockListing[]>> {
  const registry = await createBlockRegistry(source);
  if (!registry.ok) {
    return registry;
  }
  return { ok: true, value: registry.value.listBlocks() };
}

// ---- 精确版本快照计划（ADR-0062 / D-208；实现放在 registry 以避免 family↔block-load 环）--

export interface SnapshotInstallPlan {
  /** 目标前缀（由调用方给定，例如 `templates/style-families/<familyId>/<version>`）。 */
  readonly targetPrefix: string;
  /** 确定性文件清单：`family.json` 在前，其余按路径字典序。 */
  readonly files: readonly {
    readonly path: string;
    readonly bytes: number;
    readonly sha256: string;
  }[];
}

export interface SnapshotInstallOptions {
  readonly familyId: string;
  readonly version: string;
  readonly targetPrefix: string;
}

/**
 * 生成一个族版本快照的确定性写入计划；全部资源在出计划前重新读取并复核摘要，
 * 任何缺失/不符整体失败。目标前缀必须是通过相对路径校验的合法前缀
 *（拒绝绝对路径/盘符/`..` 上跳等，冲突会话加固 2026-11-03 并入）。
 * 本函数不写磁盘：写盘接线（同锁、事务、原子替换）属于
 * 有授权的后续调用方；项目落盘边界见 project-layout.md §15（v3 资源不落用户项目）。
 */
export async function planFamilySnapshotInstall(
  source: ResourceSource,
  options: SnapshotInstallOptions,
): Promise<Result<SnapshotInstallPlan>> {
  if (validateRelativePath(options.targetPrefix) !== null) {
    return {
      ok: false,
      diagnostics: [familyInvalidManifest('targetPrefix', 'invalid-path', options.familyId)],
    };
  }
  const family = await loadStyleFamily(source);
  if (!family.ok) {
    return family;
  }
  if (family.value.id !== options.familyId || family.value.version !== options.version) {
    return {
      ok: false,
      diagnostics: [familyInvalidManifest('id', 'family-mismatch', options.familyId)],
    };
  }

  const files: { path: string; bytes: number; sha256: string }[] = [];
  const familyBytes = await source.readFile(FAMILY_MANIFEST_FILE);
  if (familyBytes === null) {
    return {
      ok: false,
      diagnostics: [familyResourceInvalid(FAMILY_MANIFEST_FILE, 'missing')],
    };
  }
  const familyEntry = {
    path: `${options.targetPrefix}/${FAMILY_MANIFEST_FILE}`,
    bytes: familyBytes.byteLength,
    sha256: computeFileSha256(familyBytes),
  };

  for (const entry of [...family.value.blocks].sort((left, right) =>
    left.id !== right.id ? (left.id < right.id ? -1 : 1) : left.version < right.version ? -1 : 1,
  )) {
    const loaded = await loadBlockVariants(source, { blockId: entry.id, version: entry.version });
    if (!loaded.ok) {
      return loaded;
    }
    const versionDir = `blocks/${entry.id}/${entry.version}`;
    const manifestBytes = await source.readFile(`${versionDir}/block.json`);
    if (manifestBytes === null) {
      return {
        ok: false,
        diagnostics: [familyResourceInvalid(`${versionDir}/block.json`, 'missing')],
      };
    }
    files.push({
      path: `${options.targetPrefix}/${versionDir}/block.json`,
      bytes: manifestBytes.byteLength,
      sha256: computeFileSha256(manifestBytes),
    });
    for (const variant of loaded.value) {
      for (const file of variant.files) {
        const targetPath = `${options.targetPrefix}/${versionDir}/${file.path}`;
        const existing = files.find((candidate) => candidate.path === targetPath);
        if (existing !== undefined) {
          if (existing.bytes !== file.bytes || existing.sha256 !== file.sha256) {
            return {
              ok: false,
              diagnostics: [familyResourceInvalid(file.path, 'sha256')],
            };
          }
          continue;
        }
        files.push({ path: targetPath, bytes: file.bytes, sha256: file.sha256 });
      }
    }
  }

  for (const font of family.value.fonts) {
    const fontBytes = await source.readFile(font.path);
    if (fontBytes === null) {
      return { ok: false, diagnostics: [familyResourceInvalid(font.path, 'missing')] };
    }
    files.push({
      path: `${options.targetPrefix}/${font.path}`,
      bytes: fontBytes.byteLength,
      sha256: computeFileSha256(fontBytes),
    });
  }

  // family.json 恒在首位，其余按路径字典序（确定性输出）。
  files.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  return {
    ok: true,
    value: { targetPrefix: options.targetPrefix, files: [familyEntry, ...files] },
  };
}
