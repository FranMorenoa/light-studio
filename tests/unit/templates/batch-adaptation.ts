/**
 * W16 S3 性价比批量适配 runner（仅测试侧使用，不进入任何包公开面）。
 *
 * 职责：按 S2 分片名单逐块复核草稿与原始档案 → 调用已验收的 `adaptBlock` →
 * 记录成功/拒收 → 物化到 `apps/site-runtime/block-adapted/<block-id>/`。
 *
 * 三条硬边界：
 * - 原始档案只读：摘要由本文件独立重算，不回写 `design-exports/`；
 * - 脚本只算摘要、不读入 `BlockBundle.script`、不执行；
 * - 产物与生产 registry 物理隔离：`block-adapted/` 不在 `style-families/` 扫描根内。
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import type { Diagnostic } from '../../../packages/core-schema/src/index.js';
import { adaptBlock } from '../../../packages/templates/src/adapt-block.js';
import { validateBlockManifestStructure } from '../../../packages/templates/src/block-manifest.js';
import type { BlockBundle } from '../../../packages/templates/src/block-load.js';
import {
  BlockManifestSchema,
  computeManifestDigest,
  type BlockManifest,
} from '../../../packages/templates/src/index.js';

// ---- 路径与常量 ----------------------------------------------------------------

export const REPO_ROOT = process.cwd();
export const PARTITION_SOURCE_PATH = 'docs/dev/w16-s2-cost-partitions.json';
export const DRAFT_ROOT = 'apps/site-runtime/block-drafts';
export const EXPORT_ROOT = 'apps/site-runtime/design-exports';
export const ARCHIVE_KEY_ROOT = 'design-exports';
export const ADAPTED_ROOT = 'apps/site-runtime/block-adapted';
export const PRODUCTION_FAMILY_PATH = 'apps/site-runtime/style-families/black-gold/family.json';
export const GENERATED_DATE = '2026-11-04';

export const PARTITION_IDS = ['a1', 'a2', 'a3'] as const;
export type PartitionId = (typeof PARTITION_IDS)[number];

export const ADAPTER_INFO = {
  api: 'adaptBlock',
  manifestVersion: 1,
  renderContractVersion: 3,
  instanceIdTemplate: 'w16s3-<blockId>',
} as const;

// ---- 形状 ----------------------------------------------------------------------

export interface PartitionSource {
  readonly total: number;
  readonly partitions: Record<PartitionId, readonly string[]>;
}

export type AdaptationStatus = 'adapted' | 'adaptation-rejected';
export type BatchStage = 'input' | 'adapt' | 'complete';
export type NextStage = 'S4' | 'S3-adapter-followup' | 'S3-input-followup' | 'S2-archive-followup';

export interface BatchRecord {
  readonly blockId: string;
  readonly partition: PartitionId;
  readonly sourceFamily: string | null;
  readonly sourceOrigin: string | null;
  readonly sourceBatch: string | null;
  readonly sourcePath: string;
  readonly draftPath: string;
  readonly adaptedPath: string | null;
  readonly version: string | null;
  readonly styleFamilyId: string | null;
  readonly familyVersion: string | null;
  readonly renderContractVersion: number | null;
  readonly category: string | null;
  readonly pageKinds: readonly string[];
  readonly sourceHtmlSha256: string | null;
  readonly sourceCssSha256: string | null;
  readonly sourceScriptSha256: string | null;
  readonly sourceArchiveManifestSha256: string | null;
  readonly sourceScriptPath: string | null;
  readonly scriptLoaded: false;
  readonly scriptStatus: 'excluded-static-audit-only';
  readonly inputVerified: boolean;
  readonly adaptationStatus: AdaptationStatus;
  readonly stage: BatchStage;
  readonly adaptedHtmlSha256: string | null;
  readonly adaptedCssSha256: string | null;
  readonly fontStatus: 'unknown' | 'localized' | 'not-reached';
  readonly fontFamilies: readonly string[];
  readonly missingFontEvidence: readonly string[];
  readonly provenanceStatus: string | null;
  readonly licenseStatus: string | null;
  readonly productionStatus: 'production-quarantined';
  readonly nextStage: NextStage;
  readonly rerunnable: true;
  readonly retryable: boolean | null;
  readonly runId: string;
  readonly diagnostics: readonly Diagnostic[];
}

export interface BatchPartitionFile {
  readonly generated: string;
  readonly partition: PartitionId;
  readonly adapter: typeof ADAPTER_INFO;
  readonly source: string;
  readonly total: number;
  readonly adapted: number;
  readonly rejected: number;
  readonly inputVerified: number;
  readonly missingResources: number;
  readonly digestMismatches: number;
  readonly runId: string;
  readonly blocks: readonly BatchRecord[];
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

interface AdaptArtifact {
  readonly html: string;
  readonly css: string;
}

interface ProcessedBlock {
  readonly record: BatchRecord;
  readonly artifact: AdaptArtifact | null;
}

export interface RunPartitionOptions {
  readonly write: boolean;
  readonly order?: 'forward' | 'reverse';
}

// ---- 基础工具 ------------------------------------------------------------------

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function digestText(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

async function readBytes(path: string): Promise<Uint8Array | null> {
  try {
    return await readFile(path);
  } catch {
    return null;
  }
}

async function readText(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf8');
  } catch {
    return null;
  }
}

function decodeUtf8(bytes: Uint8Array): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asString(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

function parseJson(text: string): unknown {
  return JSON.parse(text) as unknown;
}

// ---- 诊断构造（沿用既有 code/params/target 形状）-------------------------------

function manifestDiagnostic(
  blockId: string,
  field: string,
  reason: string,
  targetId: string,
): Diagnostic {
  return {
    code: 'block.invalid_manifest',
    severity: 'error',
    params: { blockId, field, reason },
    target: { kind: 'artifact', id: targetId },
  };
}

function resourceDiagnostic(blockId: string, resource: string, reason: string): Diagnostic {
  return {
    code: 'block.resource_invalid',
    severity: 'error',
    params: { blockId, resource, reason },
    target: {
      kind: 'artifact',
      id: `${EXPORT_ROOT}/${blockId}/block.json`,
    },
  };
}

// ---- 分片来源 ------------------------------------------------------------------

export async function readPartitionSource(): Promise<PartitionSource> {
  const text = await readText(join(REPO_ROOT, PARTITION_SOURCE_PATH));
  if (text === null) throw new Error(`missing partition source: ${PARTITION_SOURCE_PATH}`);
  const root = asRecord(parseJson(text));
  if (root === null) throw new Error('partition source is not an object');
  const partitions = asRecord(root.partitions);
  if (partitions === null) throw new Error('partition source has no partitions object');
  const totalRaw = root.total;
  if (typeof totalRaw !== 'number') throw new Error('partition source has no numeric total');
  const lists = {} as Record<PartitionId, readonly string[]>;
  for (const partition of PARTITION_IDS) {
    const list = partitions[partition];
    if (!Array.isArray(list) || list.some((item: unknown) => typeof item !== 'string')) {
      throw new Error(`partition ${partition} is not a string array`);
    }
    lists[partition] = list as string[];
  }
  return { total: totalRaw, partitions: lists };
}

export function partitionFilePath(partition: PartitionId): string {
  return join(REPO_ROOT, 'docs', 'dev', `w16-s3-adaptation-${partition}.json`);
}

// ---- 单块处理 ------------------------------------------------------------------

function emptyRecord(blockId: string, partition: PartitionId): Mutable<BatchRecord> {
  return {
    blockId,
    partition,
    sourceFamily: null,
    sourceOrigin: null,
    sourceBatch: null,
    sourcePath: `${EXPORT_ROOT}/${blockId}`,
    draftPath: `${DRAFT_ROOT}/${blockId}/block.json`,
    adaptedPath: null,
    version: null,
    styleFamilyId: null,
    familyVersion: null,
    renderContractVersion: null,
    category: null,
    pageKinds: [],
    sourceHtmlSha256: null,
    sourceCssSha256: null,
    sourceScriptSha256: null,
    sourceArchiveManifestSha256: null,
    sourceScriptPath: null,
    scriptLoaded: false,
    scriptStatus: 'excluded-static-audit-only',
    inputVerified: false,
    adaptationStatus: 'adaptation-rejected',
    stage: 'input',
    adaptedHtmlSha256: null,
    adaptedCssSha256: null,
    fontStatus: 'not-reached',
    fontFamilies: [],
    missingFontEvidence: [],
    provenanceStatus: null,
    licenseStatus: null,
    productionStatus: 'production-quarantined',
    nextStage: 'S3-input-followup',
    rerunnable: true,
    retryable: null,
    runId: '',
    diagnostics: [],
  };
}

function finishRecord(record: Mutable<BatchRecord>): BatchRecord {
  record.runId = digestText(JSON.stringify({ ...record, runId: '' }));
  return record;
}

function reject(
  record: Mutable<BatchRecord>,
  diagnostics: readonly Diagnostic[],
  options: {
    stage: 'input' | 'adapt';
    nextStage: NextStage;
    retryable: boolean;
  },
): ProcessedBlock {
  record.adaptationStatus = 'adaptation-rejected';
  record.stage = options.stage;
  record.nextStage = options.nextStage;
  record.retryable = options.retryable;
  record.diagnostics = [...record.diagnostics, ...diagnostics];
  return { record: finishRecord(record), artifact: null };
}

interface ArchiveSource {
  readonly origin: string | null;
  readonly batch: string | null;
  readonly sha256: Readonly<Record<string, string>>;
}

interface ArchiveManifest {
  readonly id: string | null;
  readonly source: ArchiveSource | null;
}

function readArchiveManifest(parsed: unknown): ArchiveManifest {
  const root = asRecord(parsed);
  const source = root === null ? null : asRecord(root.source);
  const rawSha = source === null ? null : asRecord(source.sha256);
  const sha: Record<string, string> = {};
  if (rawSha !== null) {
    for (const [key, value] of Object.entries(rawSha)) {
      const text = asString(value);
      if (text !== null) sha[key] = text;
    }
  }
  return {
    id: root === null ? null : asString(root.id),
    source:
      source === null
        ? null
        : {
            origin: asString(source.origin),
            batch: asString(source.batch),
            sha256: sha,
          },
  };
}

interface VerifiedFile {
  readonly declaredPath: string;
  readonly bytes: Uint8Array;
  readonly text: string;
  readonly sha256: string;
  readonly declaredBytes: number;
  readonly declaredSha256: string;
}

async function verifyDeclaredFile(
  blockId: string,
  declared: { readonly path: string; readonly sha256: string; readonly bytes: number },
  decode: boolean,
): Promise<{ file: VerifiedFile } | { diagnostic: Diagnostic }> {
  const bytes = await readBytes(join(REPO_ROOT, EXPORT_ROOT, blockId, declared.path));
  if (bytes === null) {
    return { diagnostic: resourceDiagnostic(blockId, declared.path, 'missing') };
  }
  const actualSha = sha256(bytes);
  if (bytes.byteLength !== declared.bytes) {
    return { diagnostic: resourceDiagnostic(blockId, declared.path, 'bytes') };
  }
  if (actualSha !== declared.sha256) {
    return { diagnostic: resourceDiagnostic(blockId, declared.path, 'sha256') };
  }
  const text = decode ? decodeUtf8(bytes) : '';
  if (text === null) {
    return { diagnostic: resourceDiagnostic(blockId, declared.path, 'encoding') };
  }
  return {
    file: {
      declaredPath: declared.path,
      bytes,
      text,
      sha256: actualSha,
      declaredBytes: declared.bytes,
      declaredSha256: declared.sha256,
    },
  };
}

async function processBlock(blockId: string, partition: PartitionId): Promise<ProcessedBlock> {
  const record = emptyRecord(blockId, partition);
  const draftPath = join(REPO_ROOT, DRAFT_ROOT, blockId, 'block.json');
  const exportManifestPath = join(REPO_ROOT, EXPORT_ROOT, blockId, 'block.json');

  // 原始档案的 block.json 只用于核对来源分类与 source.sha256；缺失/坏 JSON 一律拒收。
  const archiveBytes = await readBytes(exportManifestPath);
  if (archiveBytes === null) {
    return reject(record, [resourceDiagnostic(blockId, 'block.json', 'missing')], {
      stage: 'input',
      nextStage: 'S2-archive-followup',
      retryable: true,
    });
  }
  record.sourceArchiveManifestSha256 = sha256(archiveBytes);
  const archiveText = decodeUtf8(archiveBytes);
  let archive: ArchiveManifest;
  if (archiveText === null) {
    return reject(record, [resourceDiagnostic(blockId, 'block.json', 'encoding')], {
      stage: 'input',
      nextStage: 'S2-archive-followup',
      retryable: true,
    });
  }
  try {
    archive = readArchiveManifest(parseJson(archiveText));
  } catch {
    return reject(record, [resourceDiagnostic(blockId, 'block.json', 'encoding')], {
      stage: 'input',
      nextStage: 'S2-archive-followup',
      retryable: true,
    });
  }
  if (archive.id !== blockId) {
    return reject(
      record,
      [
        manifestDiagnostic(
          blockId,
          'archiveKey',
          'mismatch',
          `${EXPORT_ROOT}/${blockId}/block.json`,
        ),
      ],
      { stage: 'input', nextStage: 'S2-archive-followup', retryable: true },
    );
  }
  record.sourceOrigin = archive.source?.origin ?? null;
  record.sourceBatch = archive.source?.batch ?? null;

  const draftText = await readText(draftPath);
  if (draftText === null) {
    return reject(record, [resourceDiagnostic(blockId, 'block.json', 'missing')], {
      stage: 'input',
      nextStage: 'S3-input-followup',
      retryable: true,
    });
  }

  let draftRaw: unknown;
  try {
    draftRaw = parseJson(draftText);
  } catch {
    return reject(record, [manifestDiagnostic(blockId, 'json', 'parse', record.draftPath)], {
      stage: 'input',
      nextStage: 'S3-input-followup',
      retryable: true,
    });
  }

  const parsed = BlockManifestSchema.safeParse(draftRaw);
  if (!parsed.success) {
    return reject(record, [manifestDiagnostic(blockId, 'schema', 'schema', record.draftPath)], {
      stage: 'input',
      nextStage: 'S3-input-followup',
      retryable: true,
    });
  }
  const manifest: BlockManifest = parsed.data;
  record.sourceFamily = manifest.styleFamilyId;
  record.version = manifest.version;
  record.styleFamilyId = manifest.styleFamilyId;
  record.familyVersion = manifest.familyVersion;
  record.renderContractVersion = manifest.renderContractVersion;
  record.category = manifest.category;
  record.pageKinds = manifest.pageKinds;
  record.provenanceStatus = manifest.provenance.status;
  record.licenseStatus = manifest.provenance.license?.status ?? null;

  const structure = validateBlockManifestStructure(manifest);
  if (structure.length > 0) {
    return reject(record, structure, {
      stage: 'input',
      nextStage: 'S3-input-followup',
      retryable: true,
    });
  }

  const digest = computeManifestDigest(manifest);
  if (digest !== manifest.digest) {
    return reject(
      record,
      [manifestDiagnostic(blockId, 'digest', 'digest-mismatch', record.draftPath)],
      {
        stage: 'input',
        nextStage: 'S3-input-followup',
        retryable: true,
      },
    );
  }
  if (manifest.provenance.status !== 'quarantined') {
    return reject(
      record,
      [manifestDiagnostic(blockId, 'provenance.status', 'not-quarantined', record.draftPath)],
      { stage: 'input', nextStage: 'S3-input-followup', retryable: false },
    );
  }
  if (manifest.provenance.archiveKey !== `${ARCHIVE_KEY_ROOT}/${blockId}`) {
    return reject(
      record,
      [manifestDiagnostic(blockId, 'provenance.archiveKey', 'mismatch', record.draftPath)],
      { stage: 'input', nextStage: 'S3-input-followup', retryable: false },
    );
  }

  const variant = manifest.variants[0];
  if (manifest.variants.length !== 1 || variant === undefined) {
    return reject(record, [manifestDiagnostic(blockId, 'variants', 'count', record.draftPath)], {
      stage: 'input',
      nextStage: 'S3-input-followup',
      retryable: true,
    });
  }

  const htmlResult = await verifyDeclaredFile(blockId, variant.files.html, true);
  if ('diagnostic' in htmlResult) {
    return reject(record, [htmlResult.diagnostic], {
      stage: 'input',
      nextStage: 'S2-archive-followup',
      retryable: true,
    });
  }
  const cssResult = await verifyDeclaredFile(blockId, variant.files.css, true);
  if ('diagnostic' in cssResult) {
    return reject(record, [cssResult.diagnostic], {
      stage: 'input',
      nextStage: 'S2-archive-followup',
      retryable: true,
    });
  }
  const htmlFile = htmlResult.file;
  const cssFile = cssResult.file;
  record.sourceHtmlSha256 = htmlFile.sha256;
  record.sourceCssSha256 = cssFile.sha256;

  const files: { path: string; bytes: number; sha256: string }[] = [
    { path: htmlFile.declaredPath, bytes: htmlFile.declaredBytes, sha256: htmlFile.sha256 },
    { path: cssFile.declaredPath, bytes: cssFile.declaredBytes, sha256: cssFile.sha256 },
  ];

  if (variant.files.script !== undefined) {
    const scriptResult = await verifyDeclaredFile(blockId, variant.files.script, false);
    if ('diagnostic' in scriptResult) {
      return reject(record, [scriptResult.diagnostic], {
        stage: 'input',
        nextStage: 'S2-archive-followup',
        retryable: true,
      });
    }
    record.sourceScriptSha256 = scriptResult.file.sha256;
    record.sourceScriptPath = scriptResult.file.declaredPath;
    // 只登记已核验的字节摘要；脚本文本不进入 BlockBundle，也不执行。
    files.push({
      path: scriptResult.file.declaredPath,
      bytes: scriptResult.file.declaredBytes,
      sha256: scriptResult.file.sha256,
    });
  }

  const provenanceSha = manifest.provenance.sourceSha256 ?? {};
  const crossChecks: Array<[string, string | undefined, string]> = [
    ['index.html', provenanceSha.html, htmlFile.sha256],
    ['style.css', provenanceSha.css, cssFile.sha256],
  ];
  if (record.sourceScriptSha256 !== null) {
    crossChecks.push(['script.mjs', provenanceSha.script, record.sourceScriptSha256]);
  }
  if (archive.source !== null) {
    for (const key of ['html', 'css', 'script'] as const) {
      const expected = archive.source.sha256[key];
      if (expected === undefined) continue;
      const actual =
        key === 'html'
          ? htmlFile.sha256
          : key === 'css'
            ? cssFile.sha256
            : record.sourceScriptSha256;
      if (actual !== null && actual !== expected) {
        return reject(
          record,
          [
            resourceDiagnostic(
              blockId,
              key === 'html' ? 'index.html' : key === 'css' ? 'style.css' : 'script.mjs',
              'sha256',
            ),
          ],
          {
            stage: 'input',
            nextStage: 'S2-archive-followup',
            retryable: true,
          },
        );
      }
    }
  }
  for (const [resource, expected, actual] of crossChecks) {
    if (expected !== undefined && expected !== actual) {
      return reject(record, [resourceDiagnostic(blockId, resource, 'sha256')], {
        stage: 'input',
        nextStage: 'S2-archive-followup',
        retryable: true,
      });
    }
  }

  const bundle: BlockBundle = {
    manifest,
    variant,
    html: htmlFile.text,
    css: cssFile.text,
    files,
  };

  record.inputVerified = true;
  let result;
  try {
    result = adaptBlock(bundle, { instanceId: `w16s3-${blockId}` });
  } catch {
    return reject(record, [resourceDiagnostic(blockId, 'index.html', 'io')], {
      stage: 'adapt',
      nextStage: 'S3-adapter-followup',
      retryable: false,
    });
  }

  if (!result.ok) {
    return reject(record, result.diagnostics, {
      stage: 'adapt',
      nextStage: 'S3-adapter-followup',
      retryable: false,
    });
  }

  const value = result.value;
  const adaptedHtmlSha = digestText(value.html);
  const adaptedCssSha = digestText(value.css);
  if (
    adaptedHtmlSha !== value.adaptedSha256.html ||
    adaptedCssSha !== value.adaptedSha256.css ||
    value.sourceSha256.html !== htmlFile.sha256 ||
    value.sourceSha256.css !== cssFile.sha256
  ) {
    throw new Error(`adaptBlock digest contract violated for ${blockId}`);
  }

  record.adaptationStatus = 'adapted';
  record.stage = 'complete';
  record.adaptedPath = `${ADAPTED_ROOT}/${blockId}`;
  record.adaptedHtmlSha256 = adaptedHtmlSha;
  record.adaptedCssSha256 = adaptedCssSha;
  record.fontStatus = value.fontStatus;
  record.fontFamilies = [...new Set(value.fonts.map((usage) => usage.family))];
  record.missingFontEvidence = [...value.missingFontEvidence];
  record.nextStage = 'S4';
  record.retryable = null;

  return {
    record: finishRecord(record),
    artifact: { html: value.html, css: value.css },
  };
}

// ---- 分片运行与物化 ------------------------------------------------------------

function buildPartitionFile(
  partition: PartitionId,
  processed: readonly ProcessedBlock[],
): BatchPartitionFile {
  const blocks = [...processed]
    .map((entry) => entry.record)
    .sort((left, right) =>
      left.blockId < right.blockId ? -1 : left.blockId > right.blockId ? 1 : 0,
    );
  const countReason = (reason: string) =>
    blocks.filter((record) =>
      record.diagnostics.some((diagnostic) => diagnostic.params.reason === reason),
    ).length;
  return {
    generated: GENERATED_DATE,
    partition,
    adapter: ADAPTER_INFO,
    source: PARTITION_SOURCE_PATH,
    total: blocks.length,
    adapted: blocks.filter((record) => record.adaptationStatus === 'adapted').length,
    rejected: blocks.filter((record) => record.adaptationStatus === 'adaptation-rejected').length,
    inputVerified: blocks.filter((record) => record.inputVerified).length,
    missingResources: countReason('missing'),
    digestMismatches: countReason('sha256') + countReason('bytes'),
    runId: digestText(JSON.stringify(blocks)),
    blocks,
  };
}

function artifactMap(processed: readonly ProcessedBlock[]): Map<string, AdaptArtifact> {
  const map = new Map<string, AdaptArtifact>();
  for (const entry of processed) {
    if (entry.artifact !== null) map.set(entry.record.blockId, entry.artifact);
  }
  return map;
}

async function materialize(
  file: BatchPartitionFile,
  artifacts: ReadonlyMap<string, AdaptArtifact>,
): Promise<void> {
  await mkdir(join(REPO_ROOT, ADAPTED_ROOT), { recursive: true });
  for (const record of file.blocks) {
    const dir = join(REPO_ROOT, ADAPTED_ROOT, record.blockId);
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    if (record.adaptationStatus === 'adapted') {
      const artifact = artifacts.get(record.blockId);
      if (artifact === undefined) throw new Error(`missing artifact for ${record.blockId}`);
      await writeFile(join(dir, 'index.html'), artifact.html);
      await writeFile(join(dir, 'style.css'), artifact.css);
      await writeFile(join(dir, 'adaptation.json'), `${JSON.stringify(record, null, 2)}\n`);
    } else {
      await writeFile(join(dir, 'rejection.json'), `${JSON.stringify(record, null, 2)}\n`);
    }
  }
  await writeFile(partitionFilePath(file.partition), `${JSON.stringify(file, null, 2)}\n`);
}

async function verifyArtifacts(
  file: BatchPartitionFile,
  artifacts: ReadonlyMap<string, AdaptArtifact>,
): Promise<void> {
  const partitionText = await readText(partitionFilePath(file.partition));
  if (partitionText === null) {
    throw new Error(
      `missing ${partitionFilePath(file.partition)}; run with W16_S3_WRITE=1 to generate batch evidence`,
    );
  }
  const partitionRecord = asRecord(parseJson(partitionText));
  if (partitionRecord === null) throw new Error('partition evidence is not an object');
  const expected = JSON.parse(JSON.stringify(file)) as unknown;
  if (JSON.stringify(partitionRecord) !== JSON.stringify(expected)) {
    throw new Error(`partition evidence out of date: ${partitionFilePath(file.partition)}`);
  }

  for (const record of file.blocks) {
    const dir = join(REPO_ROOT, ADAPTED_ROOT, record.blockId);
    const names = await readdir(dir).catch(() => null);
    if (names === null) {
      throw new Error(`missing adapted directory for ${record.blockId}; run with W16_S3_WRITE=1`);
    }
    if (record.adaptationStatus === 'adapted') {
      const expectedNames = ['adaptation.json', 'index.html', 'style.css'];
      if (JSON.stringify([...names].sort()) !== JSON.stringify(expectedNames)) {
        throw new Error(`unexpected artifact set in ${dir}: ${names.join(', ')}`);
      }
      const artifact = artifacts.get(record.blockId);
      if (artifact === undefined)
        throw new Error(`missing in-memory artifact for ${record.blockId}`);
      const html = await readFile(join(dir, 'index.html'));
      const css = await readFile(join(dir, 'style.css'));
      if (sha256(html) !== record.adaptedHtmlSha256) {
        throw new Error(`adapted HTML digest mismatch for ${record.blockId}`);
      }
      if (sha256(css) !== record.adaptedCssSha256) {
        throw new Error(`adapted CSS digest mismatch for ${record.blockId}`);
      }
      if (html.toString('utf8') !== artifact.html || css.toString('utf8') !== artifact.css) {
        throw new Error(`adapted bytes out of date for ${record.blockId}`);
      }
      const evidence = asRecord(parseJson(await readFile(join(dir, 'adaptation.json'), 'utf8')));
      if (
        JSON.stringify(evidence) !== JSON.stringify(JSON.parse(JSON.stringify(record)) as unknown)
      ) {
        throw new Error(`adaptation.json out of date for ${record.blockId}`);
      }
    } else {
      if (JSON.stringify([...names].sort()) !== JSON.stringify(['rejection.json'])) {
        throw new Error(`unexpected rejection artifact set in ${dir}: ${names.join(', ')}`);
      }
      const evidence = asRecord(parseJson(await readFile(join(dir, 'rejection.json'), 'utf8')));
      if (
        JSON.stringify(evidence) !== JSON.stringify(JSON.parse(JSON.stringify(record)) as unknown)
      ) {
        throw new Error(`rejection.json out of date for ${record.blockId}`);
      }
    }
  }
}

export async function runPartition(
  partition: PartitionId,
  options: RunPartitionOptions,
): Promise<BatchPartitionFile> {
  const source = await readPartitionSource();
  const declared = source.partitions[partition];
  const order = options.order === 'reverse' ? [...declared].reverse() : [...declared];
  const processed: ProcessedBlock[] = [];
  for (const blockId of order) {
    processed.push(await processBlock(blockId, partition));
  }
  const file = buildPartitionFile(partition, processed);
  const artifacts = artifactMap(processed);
  if (options.write) await materialize(file, artifacts);
  await verifyArtifacts(file, artifacts);
  return file;
}
