/**
 * 自托管 3 步断点分片上传管理器（ADR-0097 / D-292）。
 *
 * 1. `POST /api/upload/init`：校验扩展名/MIME 白名单、单文件上限（默认 100 MiB）、活跃会话数、
 *    项目配额、磁盘至少 2 GiB 安全余量、按 sha256 秒传去重；建 `.studio/uploads/<uploadId>/meta.json`。
 * 2. `PUT /api/upload/:uploadId/chunk/:index`：流式写盘 `.part.tmp` 并校验字节后原子 `rename`
 *    为 `<index>.part`（严禁把分片或整图缓存在 Node 内存数组）。
 * 3. `POST /api/upload/:uploadId/commit`：校验分片齐全与 `sha256`、`@psb/media` 真解码拦截伪造图片、
 *    走 `withWriteLock` 标准 `applyImport` 入库并触发后台派生补全，无论成败立即清理临时目录。
 * 4. 启动时与每小时自动清理超过 24 小时的孤儿上传会话目录。
 */

import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, readdir, readFile, rename, rm, stat, statfs, writeFile } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { basename, extname, join } from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { readImageMeta, type ImageMeta } from '@psb/media';

import {
  applyImport,
  findVerifiedIndexedAssetBySha,
  scheduleVariantCompletion,
  titleFromFileName,
  type ImportDeps,
  type ImportResult,
} from './import.js';
import { failureOf, ioFailure, preconditionFailure, usageFailureOf } from './state.js';
import type { TransportFailure, UploadCommitPayload, UploadInitPayload } from './types.js';

export const DEFAULT_MAX_UPLOAD_FILE_BYTES = 104_857_600; // 100 MiB
export const UPLOAD_CHUNK_SIZE = 4_194_304; // 4 MiB
export const UPLOAD_MAX_CONCURRENCY = 3;
export const MIN_FREE_DISK_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB
export const MAX_ACTIVE_UPLOAD_SESSIONS = 100;
export const MAX_TOTAL_CHUNKS = 10_000;
export const DEFAULT_ORPHAN_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

const ALLOWED_EXT_MIME = new Map<string, string>([
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.png', 'image/png'],
  ['.webp', 'image/webp'],
  ['.tiff', 'image/tiff'],
  ['.tif', 'image/tiff'],
]);

const ALLOWED_DECODED_FORMATS = new Set<ImageMeta['format']>(['jpeg', 'png', 'webp', 'tiff']);

const UPLOAD_ID_PATTERN = /^[0-9a-f]{32}$/u;
const SHA256_PATTERN = /^[0-9a-f]{64}$/iu;

interface UploadSessionMeta {
  readonly version: 1;
  readonly status: 'uploading';
  readonly uploadId: string;
  readonly fileName: string;
  readonly ext: string;
  readonly mime: string;
  readonly bytes: number;
  readonly chunkSize: number;
  readonly totalChunks: number;
  readonly sha256?: string;
  readonly createdAtMs: number;
  readonly updatedAtMs: number;
}

export interface UploadManagerOptions {
  readonly now: () => Date;
  readonly maxUploadFileBytes?: number;
  readonly maxStorageBytes?: number;
  readonly getAvailableDiskBytes?: (dir: string) => Promise<number>;
  readonly orphanMaxAgeMs?: number;
}

export type ChunkWriteOutcome =
  | { readonly kind: 'ok'; readonly value: { readonly index: number; readonly bytes: number } }
  | { readonly kind: 'envelope'; readonly envelope: ImportResult<never> }
  | { readonly kind: 'transport'; readonly failure: TransportFailure };

function uploadsDirPath(root: string): string {
  return join(root, '.studio', 'uploads');
}

function isSafeFileName(raw: string): boolean {
  if (raw.length === 0 || raw.length > 255) {
    return false;
  }
  if (raw.includes('\0') || raw.includes('/') || raw.includes('\\') || raw.includes(':')) {
    return false;
  }
  if (raw === '.' || raw === '..') {
    return false;
  }
  return basename(raw) === raw;
}

function describeValue(value: unknown): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  return typeof value;
}

async function defaultAvailableDiskBytes(dir: string): Promise<number> {
  const stats = await statfs(dir);
  return Number(stats.bavail) * Number(stats.bsize);
}

async function writeJsonAtomic(filePath: string, data: unknown): Promise<void> {
  const tmpPath = `${filePath}.${process.pid}.${randomBytes(4).toString('hex')}.tmp`;
  await writeFile(tmpPath, JSON.stringify(data), 'utf8');
  try {
    await rename(tmpPath, filePath);
  } catch (error) {
    await rm(tmpPath, { force: true }).catch(() => undefined);
    throw error;
  }
}

async function computeProjectUsedBytes(root: string): Promise<number> {
  let total = 0;
  async function walk(dir: string, relPrefix: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const rel = relPrefix === '' ? entry.name : `${relPrefix}/${entry.name}`;
      if (rel === '.studio/uploads') {
        continue; // 临时上传会话由 reservedBytes 单独计算，不重复计入。
      }
      const full = join(dir, entry.name);
      if (entry.isSymbolicLink()) {
        continue;
      }
      if (entry.isDirectory()) {
        await walk(full, rel);
      } else if (entry.isFile()) {
        const info = await stat(full).catch(() => null);
        if (info !== null) {
          total += info.size;
        }
      }
    }
  }
  await walk(root, '');
  return total;
}

function isUploadSessionMeta(value: unknown): value is UploadSessionMeta {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const rec = value as Record<string, unknown>;
  return (
    rec['version'] === 1 &&
    rec['status'] === 'uploading' &&
    typeof rec['uploadId'] === 'string' &&
    typeof rec['fileName'] === 'string' &&
    typeof rec['ext'] === 'string' &&
    typeof rec['mime'] === 'string' &&
    typeof rec['bytes'] === 'number' &&
    typeof rec['chunkSize'] === 'number' &&
    typeof rec['totalChunks'] === 'number' &&
    typeof rec['createdAtMs'] === 'number' &&
    typeof rec['updatedAtMs'] === 'number'
  );
}

export class UploadManager {
  private readonly maxUploadFileBytes: number;
  private readonly maxStorageBytes: number | undefined;
  private readonly getAvailableDiskBytes: (dir: string) => Promise<number>;
  private readonly orphanMaxAgeMs: number;
  private readonly committing = new Set<string>();

  constructor(private readonly options: UploadManagerOptions) {
    this.maxUploadFileBytes = options.maxUploadFileBytes ?? DEFAULT_MAX_UPLOAD_FILE_BYTES;
    this.maxStorageBytes = options.maxStorageBytes;
    this.getAvailableDiskBytes = options.getAvailableDiskBytes ?? defaultAvailableDiskBytes;
    this.orphanMaxAgeMs = options.orphanMaxAgeMs ?? DEFAULT_ORPHAN_MAX_AGE_MS;
  }

  async initUpload(root: string, body: unknown): Promise<ImportResult<UploadInitPayload>> {
    if (typeof body !== 'object' || body === null || Array.isArray(body)) {
      return usageFailureOf('body', 'object', typeof body);
    }
    const rec = body as Record<string, unknown>;
    const fileName = rec['fileName'];
    const bytes = rec['bytes'];
    const mime = rec['mime'];
    const totalChunks = rec['totalChunks'];
    const chunkSize = rec['chunkSize'];
    const sha256 = rec['sha256'];

    if (typeof fileName !== 'string' || !isSafeFileName(fileName)) {
      return usageFailureOf('fileName', '安全的文件名（不含路径分隔符）', describeValue(fileName));
    }
    const ext = extname(fileName).toLowerCase();
    const expectedMime = ALLOWED_EXT_MIME.get(ext);
    if (expectedMime === undefined) {
      return usageFailureOf(
        'fileName',
        '支持扩展名 .jpg / .jpeg / .png / .webp / .tiff / .tif',
        fileName,
      );
    }
    if (typeof mime !== 'string' || mime.trim().toLowerCase() !== expectedMime) {
      return usageFailureOf('mime', expectedMime, describeValue(mime));
    }
    if (typeof bytes !== 'number' || !Number.isInteger(bytes) || bytes < 1) {
      return usageFailureOf('bytes', '正整数字节数', describeValue(bytes));
    }
    if (bytes > this.maxUploadFileBytes) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'file-too-large' },
      });
    }
    if (
      typeof chunkSize !== 'number' ||
      !Number.isInteger(chunkSize) ||
      chunkSize < 1 ||
      chunkSize > UPLOAD_CHUNK_SIZE
    ) {
      return usageFailureOf(
        'chunkSize',
        `1..${String(UPLOAD_CHUNK_SIZE)} 之间的整数`,
        describeValue(chunkSize),
      );
    }
    const expectedTotalChunks = Math.ceil(bytes / chunkSize);
    if (
      typeof totalChunks !== 'number' ||
      !Number.isInteger(totalChunks) ||
      totalChunks !== expectedTotalChunks ||
      totalChunks > MAX_TOTAL_CHUNKS
    ) {
      return usageFailureOf(
        'totalChunks',
        `${String(expectedTotalChunks)}（且不超过 ${String(MAX_TOTAL_CHUNKS)}）`,
        describeValue(totalChunks),
      );
    }

    let normalizedSha: string | undefined;
    if (sha256 !== undefined) {
      if (typeof sha256 !== 'string' || !SHA256_PATTERN.test(sha256)) {
        return usageFailureOf('sha256', '64 位十六进制 SHA-256', describeValue(sha256));
      }
      normalizedSha = sha256.toLowerCase();
      const dedup = await findVerifiedIndexedAssetBySha(root, normalizedSha);
      if (!dedup.ok) {
        return dedup;
      }
      if (dedup.value !== null) {
        return {
          ok: true,
          value: { status: 'duplicate', existingAssetId: dedup.value.id },
        };
      }
    }

    const active = await this.inspectActiveSessions(root);
    if (active.count >= MAX_ACTIVE_UPLOAD_SESSIONS) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'upload-session-limit' },
      });
    }

    if (this.maxStorageBytes !== undefined) {
      const usedBytes = await computeProjectUsedBytes(root);
      if (usedBytes + active.reservedBytes + bytes > this.maxStorageBytes) {
        return failureOf({
          errorKind: 'precondition',
          precondition: { reason: 'storage-quota-exceeded' },
        });
      }
    }

    let availableBytes: number;
    try {
      availableBytes = await this.getAvailableDiskBytes(root);
    } catch (error) {
      return ioFailure(error);
    }
    if (availableBytes - active.reservedBytes - bytes < MIN_FREE_DISK_BYTES) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'insufficient-disk-space' },
      });
    }

    const uploadId = randomBytes(16).toString('hex');
    const nowMs = this.options.now().getTime();
    const sessionDir = join(uploadsDirPath(root), uploadId);
    await mkdir(sessionDir, { recursive: true });
    const meta: UploadSessionMeta = {
      version: 1,
      status: 'uploading',
      uploadId,
      fileName,
      ext,
      mime: expectedMime,
      bytes,
      chunkSize,
      totalChunks,
      ...(normalizedSha === undefined ? {} : { sha256: normalizedSha }),
      createdAtMs: nowMs,
      updatedAtMs: nowMs,
    };
    await writeJsonAtomic(join(sessionDir, 'meta.json'), meta);

    return {
      ok: true,
      value: {
        status: 'ready',
        uploadId,
        chunkSize,
        maxConcurrency: UPLOAD_MAX_CONCURRENCY,
      },
    };
  }

  async writeChunk(
    root: string,
    uploadId: string,
    rawIndex: string,
    req: IncomingMessage,
  ): Promise<ChunkWriteOutcome> {
    if (!UPLOAD_ID_PATTERN.test(uploadId) || this.committing.has(uploadId)) {
      return { kind: 'transport', failure: uploadNotFoundFailure() };
    }
    if (!/^(0|[1-9][0-9]*)$/u.test(rawIndex)) {
      return {
        kind: 'envelope',
        envelope: usageFailureOf('index', '非负整数分片索引', rawIndex),
      };
    }
    const index = Number(rawIndex);
    const sessionDir = join(uploadsDirPath(root), uploadId);
    const meta = await this.readSessionMeta(sessionDir);
    const nowMs = this.options.now().getTime();
    if (
      meta === null ||
      meta.status !== 'uploading' ||
      nowMs - meta.updatedAtMs > this.orphanMaxAgeMs
    ) {
      return { kind: 'transport', failure: uploadNotFoundFailure() };
    }
    if (!Number.isInteger(index) || index < 0 || index >= meta.totalChunks) {
      return {
        kind: 'envelope',
        envelope: usageFailureOf('index', `0..${String(meta.totalChunks - 1)}`, rawIndex),
      };
    }

    const expectedBytes =
      index === meta.totalChunks - 1 ? meta.bytes - index * meta.chunkSize : meta.chunkSize;
    const rawContentLength = req.headers['content-length'];
    if (typeof rawContentLength === 'string') {
      const declared = Number(rawContentLength);
      if (!Number.isInteger(declared) || declared < 0 || declared > expectedBytes) {
        req.resume();
        return {
          kind: 'envelope',
          envelope: usageFailureOf('content-length', String(expectedBytes), rawContentLength),
        };
      }
    }

    const partTmpPath = join(
      sessionDir,
      `${String(index)}.part.tmp.${process.pid}.${randomBytes(4).toString('hex')}`,
    );
    const partPath = join(sessionDir, `${String(index)}.part`);

    let writtenBytes = 0;
    const limiter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        writtenBytes += chunk.length;
        if (writtenBytes > expectedBytes) {
          callback(new Error('CHUNK_SIZE_EXCEEDED'));
          return;
        }
        callback(null, chunk);
      },
    });

    try {
      await pipeline(req, limiter, createWriteStream(partTmpPath));
    } catch (error) {
      await rm(partTmpPath, { force: true }).catch(() => undefined);
      if (error instanceof Error && error.message === 'CHUNK_SIZE_EXCEEDED') {
        return {
          kind: 'envelope',
          envelope: usageFailureOf(
            'chunk',
            `${String(expectedBytes)} bytes`,
            `>${String(expectedBytes)}`,
          ),
        };
      }
      return { kind: 'envelope', envelope: ioFailure(error) };
    }

    if (writtenBytes !== expectedBytes) {
      await rm(partTmpPath, { force: true }).catch(() => undefined);
      return {
        kind: 'envelope',
        envelope: usageFailureOf(
          'chunk',
          `${String(expectedBytes)} bytes`,
          `${String(writtenBytes)} bytes`,
        ),
      };
    }

    try {
      await rename(partTmpPath, partPath);
    } catch (error) {
      await rm(partTmpPath, { force: true }).catch(() => undefined);
      return { kind: 'envelope', envelope: ioFailure(error) };
    }

    // 分片已落盘，meta.json 时间戳更新做尽力而为保护，避免并发 3 路分片写时在 Windows 上偶发 rename 竞争失败。
    try {
      const latest = await this.readSessionMeta(sessionDir);
      if (latest !== null) {
        await writeJsonAtomic(join(sessionDir, 'meta.json'), {
          ...latest,
          updatedAtMs: this.options.now().getTime(),
        } satisfies UploadSessionMeta);
      }
    } catch {
      // 并发更新时由同批其他分片刷新时间即可。
    }

    return { kind: 'ok', value: { index, bytes: writtenBytes } };
  }

  async commitUpload(
    root: string,
    uploadId: string,
    body: unknown,
    importDeps: ImportDeps,
    backgroundDerivation: boolean,
  ): Promise<ImportResult<UploadCommitPayload>> {
    if (body !== undefined) {
      if (typeof body !== 'object' || body === null || Array.isArray(body)) {
        return usageFailureOf('body', '{ createWorks?: false } 或省略', typeof body);
      }
      const createWorks = (body as Record<string, unknown>)['createWorks'];
      if (createWorks !== undefined && createWorks !== false) {
        return usageFailureOf('createWorks', 'false | undefined', describeValue(createWorks));
      }
    }

    if (!UPLOAD_ID_PATTERN.test(uploadId)) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'upload-not-found' },
      });
    }
    if (this.committing.has(uploadId)) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'upload-commit-in-progress' },
      });
    }

    const sessionDir = join(uploadsDirPath(root), uploadId);
    const meta = await this.readSessionMeta(sessionDir);
    if (meta === null) {
      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'upload-not-found' },
      });
    }

    this.committing.add(uploadId);
    try {
      // 1. 核验分片齐全且总字节数一致
      let totalSize = 0;
      for (let index = 0; index < meta.totalChunks; index += 1) {
        const partPath = join(sessionDir, `${String(index)}.part`);
        const expectedPartBytes =
          index === meta.totalChunks - 1 ? meta.bytes - index * meta.chunkSize : meta.chunkSize;
        let info;
        try {
          info = await stat(partPath);
        } catch {
          return preconditionFailure('invalid-state', `upload:${uploadId}`);
        }
        if (!info.isFile() || info.size !== expectedPartBytes) {
          return preconditionFailure('invalid-state', `upload:${uploadId}`);
        }
        totalSize += info.size;
      }
      if (totalSize !== meta.bytes) {
        return preconditionFailure('invalid-state', `upload:${uploadId}`);
      }

      // 2. 流式拼接并计算最终 SHA-256（禁止整图入内存）
      const assembledFileName = `assembled${meta.ext}`;
      const assembledPath = join(sessionDir, assembledFileName);
      const actualSha256 = await assembleChunksAndHash(sessionDir, meta.totalChunks, assembledPath);

      if (meta.sha256 !== undefined && actualSha256 !== meta.sha256) {
        return failureOf({
          errorKind: 'precondition',
          precondition: { reason: 'sha256-mismatch' },
        });
      }

      // 3. 真解码校验：拦截改后缀伪造图片或损坏文件
      let decodedMeta: ImageMeta;
      try {
        decodedMeta = await readImageMeta(assembledPath);
      } catch {
        return failureOf({
          errorKind: 'precondition',
          precondition: { reason: 'invalid-image' },
        });
      }
      if (!ALLOWED_DECODED_FORMATS.has(decodedMeta.format)) {
        return failureOf({
          errorKind: 'precondition',
          precondition: { reason: 'invalid-image' },
        });
      }

      // 4. 在 `.lock` 内走标准 `applyImport` 同款入库逻辑（含 EXIF 提取与隔离 Git 记录）
      const applied = await applyImport(
        root,
        {
          directory: sessionDir,
          files: [assembledFileName],
          titleOverrides: new Map([[assembledPath, titleFromFileName(meta.fileName)]]),
        },
        importDeps,
      );
      if (!applied.ok) {
        return applied;
      }
      const imported = applied.value.imported[0];
      if (imported !== undefined) {
        if (backgroundDerivation) {
          scheduleVariantCompletion(root, applied.value.imported);
        }
        return {
          ok: true,
          value: {
            assetId: imported.assetId,
            sha256: imported.sha256,
            originalPath: imported.originalPath,
            workId: imported.workId,
          },
        };
      }

      const skipped = applied.value.skipped[0];
      if (skipped?.reason === 'duplicate') {
        const existing = await findVerifiedIndexedAssetBySha(root, actualSha256);
        if (!existing.ok) {
          return existing;
        }
        if (existing.value !== null) {
          return {
            ok: true,
            value: {
              assetId: existing.value.id,
              sha256: existing.value.sha256,
              originalPath: existing.value.originalPath,
              workId: null,
            },
          };
        }
      }

      return failureOf({
        errorKind: 'precondition',
        precondition: { reason: 'invalid-image' },
      });
    } finally {
      // 无论成功、解码失败还是写锁失败，立即清理临时分片目录。
      await rm(sessionDir, { recursive: true, force: true }).catch(() => undefined);
      this.committing.delete(uploadId);
    }
  }

  /** 清理超过 24 小时未更新的孤儿上传目录。 */
  async cleanupOrphans(root: string): Promise<number> {
    const uploadsDir = uploadsDirPath(root);
    let entries;
    try {
      entries = await readdir(uploadsDir, { withFileTypes: true });
    } catch {
      return 0;
    }
    const nowMs = this.options.now().getTime();
    let cleaned = 0;
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      if (this.committing.has(entry.name)) {
        continue;
      }
      const sessionDir = join(uploadsDir, entry.name);
      const meta = await this.readSessionMeta(sessionDir);
      let updatedAtMs: number | null = meta?.updatedAtMs ?? null;
      if (updatedAtMs === null) {
        const dirInfo = await stat(sessionDir).catch(() => null);
        updatedAtMs = dirInfo?.mtimeMs ?? null;
      }
      if (updatedAtMs !== null && nowMs - updatedAtMs > this.orphanMaxAgeMs) {
        await rm(sessionDir, { recursive: true, force: true }).catch(() => undefined);
        cleaned += 1;
      }
    }
    return cleaned;
  }

  private async inspectActiveSessions(
    root: string,
  ): Promise<{ readonly count: number; readonly reservedBytes: number }> {
    const uploadsDir = uploadsDirPath(root);
    let entries;
    try {
      entries = await readdir(uploadsDir, { withFileTypes: true });
    } catch {
      return { count: 0, reservedBytes: 0 };
    }
    const nowMs = this.options.now().getTime();
    let count = 0;
    let reservedBytes = 0;
    for (const entry of entries) {
      if (!entry.isDirectory()) {
        continue;
      }
      const meta = await this.readSessionMeta(join(uploadsDir, entry.name));
      if (meta !== null && nowMs - meta.updatedAtMs <= this.orphanMaxAgeMs) {
        count += 1;
        reservedBytes += meta.bytes;
      }
    }
    return { count, reservedBytes };
  }

  private async readSessionMeta(sessionDir: string): Promise<UploadSessionMeta | null> {
    try {
      const raw: unknown = JSON.parse(await readFile(join(sessionDir, 'meta.json'), 'utf8'));
      return isUploadSessionMeta(raw) ? raw : null;
    } catch {
      return null;
    }
  }
}

async function assembleChunksAndHash(
  sessionDir: string,
  totalChunks: number,
  assembledPath: string,
): Promise<string> {
  const hash = createHash('sha256');
  const out = createWriteStream(assembledPath);
  const outError = new Promise<never>((_resolve, reject) => {
    out.once('error', reject);
  });

  const writeAll = async (): Promise<string> => {
    for (let index = 0; index < totalChunks; index += 1) {
      const partPath = join(sessionDir, `${String(index)}.part`);
      for await (const chunk of createReadStream(partPath)) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        hash.update(buf);
        if (!out.write(buf)) {
          await Promise.race([once(out, 'drain'), outError]);
        }
      }
    }
    await new Promise<void>((resolveEnd, rejectEnd) => {
      out.once('error', rejectEnd);
      out.end(() => resolveEnd());
    });
    return hash.digest('hex');
  };

  try {
    return await Promise.race([writeAll(), outError]);
  } catch (error) {
    out.destroy();
    throw error;
  }
}

function uploadNotFoundFailure(): TransportFailure {
  return {
    status: 404,
    body: {
      ok: false,
      errorKind: 'precondition',
      reason: 'upload-not-found',
      precondition: { reason: 'upload-not-found' },
    },
  };
}
