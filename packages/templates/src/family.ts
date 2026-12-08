/**
 * 风格族（StyleFamily）清单：资源契约 v3 的准入边界（template-contract.md §16、ADR-0062）。
 *
 * 族清单是生产注册表的唯一准入清单：`blocks[]` / `compositions[]` / `fonts[]` 之外的一切
 * 磁盘内容都不进入 loader 与 registry。摘要算法定义在 §16.4（D-208）：排除 `digest` 字段的
 * 规范化 JSON 的 SHA-256；本文件的 `computeManifestDigest` 是唯一实现。
 *
 * 冲突会话加固（2026-11-03 并入）：family.json 与字体文件同样做 realpath 根校验；来源实现
 * 抛出的 IO 故障被转换为 `block.resource_invalid` / `io`（原因枚举见 diagnostics.md §6.11），
 * 不再向外传播异常。准入仍归族清单与 provenance 证据，不在加载器里按证据字段设门槛。
 */
import { createHash } from 'node:crypto';

import {
  BlockSlugSchema,
  ExactVersionSchema,
  JsonValueSchema,
  zId,
  zSha256,
} from '@psb/core-schema';
import { z } from 'zod';

import type { Diagnostic } from '@psb/core-schema';
import { diagnostic } from './diagnostics.js';
import { zNonEmptyLocalized } from './localized.js';
import { isWithinRoot, validateRelativePath, type ResourceSource } from './source.js';
import type { Result } from './types.js';

/** 资源清单的 manifestVersion（与项目 schemaVersion、渲染契约版本是三条独立的轴）。 */
export const BLOCK_RESOURCE_MANIFEST_VERSION = 1;
/** 资源契约 v4：板块渲染协议版本（同时兼容 v3 清单；旧整站模板 v1/v2 不共用此值）。 */
export const BLOCK_RESOURCE_RENDER_CONTRACT_VERSION = 4;
/** 当前加载器可接受的板块渲染契约版本集合（v3 + v4）。 */
export const SUPPORTED_BLOCK_RENDER_CONTRACT_VERSIONS = [3, 4] as const;
export const SupportedBlockRenderContractVersionSchema = z.union([z.literal(3), z.literal(4)]);
/** 族清单文件名；source 的根即族根。 */
export const FAMILY_MANIFEST_FILE = 'family.json';
/** 板块清单文件名（族根相对路径下的 `blocks/<id>/<version>/block.json`）。 */
export const BLOCK_MANIFEST_FILE = 'block.json';

/** 来源证据；缺证据就保留 unknown/quarantined，不编造 approved（ADR-0061 D-206）。 */
export const ProvenanceSchema = z
  .object({
    status: z.enum(['quarantined', 'approved']),
    archiveBatch: z.string().min(1),
    archiveKey: z.string().optional(),
    sourceSha256: z.record(z.string(), zSha256).optional(),
    license: z
      .object({
        status: z.enum(['unknown', 'identified', 'confirmed']),
        note: z.string().optional(),
      })
      .strict()
      .optional(),
    adapted: z.object({ adapterVersion: ExactVersionSchema, digest: zSha256 }).strict().optional(),
    reviewedBy: z.string().optional(),
    reviewedAt: z.string().optional(),
  })
  .strict();
export type Provenance = z.infer<typeof ProvenanceSchema>;

const FamilyFontSchema = z
  .object({
    id: BlockSlugSchema,
    path: z.string().min(1),
    sha256: zSha256,
    bytes: z.number().int().positive(),
    license: z.string().min(1),
    axes: z.array(z.string()).optional(),
    unicodeRange: z.string().optional(),
  })
  .strict();
export type FamilyFont = z.infer<typeof FamilyFontSchema>;

/** 块登记条目：id 是稳定小写 slug（与目录一致）。 */
const FamilyBlockEntrySchema = z
  .object({ id: BlockSlugSchema, version: ExactVersionSchema, digest: zSha256 })
  .strict();

/** 组合登记条目：id 沿用组合资源本身的 ULID（core-schema PageCompositionSchema.id）。 */
const FamilyCompositionEntrySchema = z
  .object({ id: zId, version: ExactVersionSchema, digest: zSha256 })
  .strict();

export const FamilyManifestSchema = z
  .object({
    manifestVersion: z.literal(BLOCK_RESOURCE_MANIFEST_VERSION),
    renderContractVersion: SupportedBlockRenderContractVersionSchema,
    id: BlockSlugSchema,
    version: ExactVersionSchema,
    name: zNonEmptyLocalized,
    digest: zSha256,
    blocks: z.array(FamilyBlockEntrySchema),
    compositions: z.array(FamilyCompositionEntrySchema),
    tokens: z
      .object({
        definitions: z.record(z.string(), JsonValueSchema),
        defaults: z.record(z.string(), JsonValueSchema),
      })
      .strict(),
    fonts: z.array(FamilyFontSchema),
    provenance: ProvenanceSchema,
  })
  .strict();
export type FamilyManifest = z.infer<typeof FamilyManifestSchema>;

// ---- 规范化 JSON 与摘要（template-contract.md §16.4，规则同 build-output.md §4.1）------

function canonicalJson(value: unknown): string {
  return serialize(value);
}

function serialize(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return JSON.stringify(value);
    case 'number':
      if (!Number.isFinite(value)) {
        throw new TypeError('canonical json does not support non-finite numbers');
      }
      return JSON.stringify(value);
    case 'object':
      break;
    default:
      throw new TypeError(`canonical json does not support ${typeof value}`);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => serialize(item)).join(',')}]`;
  }
  const source = value as Record<string, unknown>;
  const keys = Object.keys(source)
    .filter((key) => source[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${serialize(source[key])}`).join(',')}}`;
}

/** 清单摘要：排除 `digest` 字段后的规范化 JSON 的 SHA-256 十六进制（§16.4）。 */
export function computeManifestDigest(manifest: object): string {
  const copy: Record<string, unknown> = { ...manifest };
  delete copy.digest;
  return createHash('sha256').update(canonicalJson(copy)).digest('hex');
}

/** 单个文件字节的 SHA-256 十六进制（逐文件核验用；与清单摘要算法无关）。 */
export function computeFileSha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

// ---- 族清单加载 ----------------------------------------------------------------------

const familyTarget = { kind: 'artifact', id: FAMILY_MANIFEST_FILE } as const;

/** 族级失败的统一构造（D-207：族级清单结构错误复用 block.invalid_manifest）。 */
export function familyInvalidManifest(
  field: string,
  reason: string,
  blockId = 'family',
): Diagnostic {
  return diagnostic({
    code: 'block.invalid_manifest',
    severity: 'error',
    params: { blockId, field, reason },
    target: familyTarget,
  });
}

/** 族级资源失败（字体闭包、清单文件缺失、IO/逃逸等）。 */
export function familyResourceInvalid(
  resource: string,
  reason: string,
  blockId = 'family',
): Diagnostic {
  return diagnostic({
    code: 'block.resource_invalid',
    severity: 'error',
    params: { blockId, resource, reason },
    target: familyTarget,
  });
}

function versionUnsupported(blockId: string, found: number, supported: number): Diagnostic {
  return diagnostic({
    code: 'block.version_unsupported',
    severity: 'error',
    params: { blockId, found, supported },
    target: familyTarget,
  });
}

/**
 * 读取一个族根文件并核验 realpath 落在根内；返回 `null` 表示文件缺失。
 * 非普通文件抛 `Error('not-file')`，realpath 越界抛 `Error('escape')`，
 * 其余错误原样上抛、由调用方按 `io` 收敛。
 */
async function readFamilyFile(source: ResourceSource, path: string): Promise<Uint8Array | null> {
  const stat = await source.statFile(path);
  if (stat === null) {
    return null;
  }
  if (stat !== 'file') {
    throw new Error('not-file');
  }
  const resolved = await source.realpath(path);
  const root = await source.rootPath();
  if (resolved === null || !isWithinRoot(root, resolved)) {
    throw new Error('escape');
  }
  return source.readFile(path);
}

/** 读取并校验族清单；顺序短路：缺失 → 解析 → 版本 → schema → 摘要 → 字体闭包。 */
export async function loadStyleFamily(source: ResourceSource): Promise<Result<FamilyManifest>> {
  try {
    return await readStyleFamily(source);
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    const reason = message === 'escape' || message === 'not-file' ? message : 'io';
    return { ok: false, diagnostics: [familyResourceInvalid(FAMILY_MANIFEST_FILE, reason)] };
  }
}

async function readStyleFamily(source: ResourceSource): Promise<Result<FamilyManifest>> {
  const bytes = await readFamilyFile(source, FAMILY_MANIFEST_FILE);
  if (bytes === null) {
    return {
      ok: false,
      diagnostics: [familyInvalidManifest(FAMILY_MANIFEST_FILE, 'family-json-missing')],
    };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return {
      ok: false,
      diagnostics: [familyInvalidManifest(FAMILY_MANIFEST_FILE, 'family-json-parse')],
    };
  }
  // JSON 允许 null/数组/标量，但清单必须是对象；显式拦下，避免对 null 取属性时落进 io。
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, diagnostics: [familyInvalidManifest(FAMILY_MANIFEST_FILE, 'schema')] };
  }

  const loose = raw as { manifestVersion?: unknown; renderContractVersion?: unknown; id?: unknown };
  if (
    typeof loose.manifestVersion === 'number' &&
    loose.manifestVersion !== BLOCK_RESOURCE_MANIFEST_VERSION
  ) {
    const id = typeof loose.id === 'string' ? loose.id : 'family';
    return {
      ok: false,
      diagnostics: [versionUnsupported(id, loose.manifestVersion, BLOCK_RESOURCE_MANIFEST_VERSION)],
    };
  }
  if (
    typeof loose.renderContractVersion === 'number' &&
    !SUPPORTED_BLOCK_RENDER_CONTRACT_VERSIONS.includes(loose.renderContractVersion as 3 | 4)
  ) {
    const id = typeof loose.id === 'string' ? loose.id : 'family';
    return {
      ok: false,
      diagnostics: [
        versionUnsupported(id, loose.renderContractVersion, BLOCK_RESOURCE_RENDER_CONTRACT_VERSION),
      ],
    };
  }

  const parsed = FamilyManifestSchema.safeParse(raw);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path.join('.') ?? '';
    return {
      ok: false,
      diagnostics: [familyInvalidManifest(field || FAMILY_MANIFEST_FILE, 'schema')],
    };
  }
  const manifest = parsed.data;

  if (manifest.digest !== computeManifestDigest(manifest)) {
    return {
      ok: false,
      diagnostics: [familyInvalidManifest('digest', 'digest-mismatch', manifest.id)],
    };
  }

  for (const font of manifest.fonts) {
    if (validateRelativePath(font.path) !== null) {
      return {
        ok: false,
        diagnostics: [familyResourceInvalid(font.path, 'invalid-path', manifest.id)],
      };
    }
    const stat = await source.statFile(font.path);
    if (stat === null) {
      return { ok: false, diagnostics: [familyResourceInvalid(font.path, 'missing', manifest.id)] };
    }
    if (stat !== 'file') {
      return {
        ok: false,
        diagnostics: [familyResourceInvalid(font.path, 'not-file', manifest.id)],
      };
    }
    const resolved = await source.realpath(font.path);
    if (resolved === null || !isWithinRoot(await source.rootPath(), resolved)) {
      return { ok: false, diagnostics: [familyResourceInvalid(font.path, 'escape', manifest.id)] };
    }
    const fontBytes = await source.readFile(font.path);
    if (fontBytes === null) {
      return { ok: false, diagnostics: [familyResourceInvalid(font.path, 'missing', manifest.id)] };
    }
    if (fontBytes.byteLength !== font.bytes) {
      return { ok: false, diagnostics: [familyResourceInvalid(font.path, 'bytes', manifest.id)] };
    }
    if (computeFileSha256(fontBytes) !== font.sha256) {
      return { ok: false, diagnostics: [familyResourceInvalid(font.path, 'sha256', manifest.id)] };
    }
  }

  return { ok: true, value: manifest };
}
