/**
 * 导入页：
 * - `desktop` 模式：选择目录 → 扫描 → 导入项目（保留既有桌面壳拖拽与目录扫描队列）。
 * - `server` 模式：隐藏本机目录选择与扫描文案，改为浏览器多选 / 拖拽 3 步断点分片上传队列
 *   （客户端格式与 100 MiB 上限校验 → 可选 SHA-256 秒传去重 → 4 MiB 分片 ≤3 路并发
 *   含单分片重试 → commit 入库并刷新状态，绝不传 `createWorks: true`）。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, ReactElement } from 'react';
import {
  Badge,
  EmptyState,
  ImportQueueRow,
  InlineAlert,
  PageHeader,
  Steps,
  SurfaceCard,
} from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages, uiLanguage } from '../../app/messages.js';
import { workEditorHash } from '../../app/router.js';
import { computeFileSha256 } from '../../data/client.js';
import type { StudioClient } from '../../data/client.js';
import { useSafeImportThumbUrl } from '../library/use-safe-image.js';
import { useReadOnlyLock } from '../library/use-readonly-lock.js';
import { u3Copy } from '../library/u3-copy.js';
import { useRuntimeContext } from '../../data/runtime-context.js';
import type {
  ApiFailure,
  ErrorKind,
  ImportApplyPayload,
  ImportCandidateView,
  ImportScanPayload,
} from '../../data/types.js';
import { DropZone } from './dropzone.js';

export const UPLOAD_CHUNK_SIZE = 4_194_304; // 4 MiB
export const MAX_UPLOAD_FILE_BYTES = 104_857_600; // 100 MiB
export const MAX_UPLOAD_CONCURRENCY = 3;
export const MAX_CHUNK_RETRIES = 2;

const EXT_TO_MIME: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.tiff': 'image/tiff',
  '.tif': 'image/tiff',
  '.heic': 'image/heic',
  '.heif': 'image/heic',
  '.dng': 'image/x-adobe-dng',
  '.cr2': 'image/x-canon-cr2',
  '.cr3': 'image/x-canon-cr3',
  '.nef': 'image/x-nikon-nef',
  '.arw': 'image/x-sony-arw',
  '.raf': 'image/x-fuji-raf',
  '.orf': 'image/x-olympus-orf',
  '.rw2': 'image/x-panasonic-rw2',
};

const BROWSER_PREVIEWABLE_MIMES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const UPLOAD_THUMB_FORMAT_LABELS: Readonly<Record<string, string>> = {
  'image/jpeg': 'JPG',
  'image/png': 'PNG',
  'image/webp': 'WEBP',
  'image/tiff': 'TIFF',
  'image/heic': 'HEIC',
  'image/x-adobe-dng': 'DNG',
  'image/x-canon-cr2': 'CR2',
  'image/x-canon-cr3': 'CR3',
  'image/x-nikon-nef': 'NEF',
  'image/x-sony-arw': 'ARW',
  'image/x-fuji-raf': 'RAF',
  'image/x-olympus-orf': 'ORF',
  'image/x-panasonic-rw2': 'RW2',
};

function uploadThumbFormatBadge(mime: string, fileName: string): string {
  const mapped = UPLOAD_THUMB_FORMAT_LABELS[mime];
  if (mapped !== undefined) {
    return mapped;
  }
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 && dot < fileName.length - 1 ? fileName.slice(dot + 1).toUpperCase() : 'IMG';
}

export type UploadValidationResult =
  | Readonly<{ ok: true; mime: string }>
  | Readonly<{ ok: false; reason: 'format' | 'size-limit' | 'empty' }>;

export function validateUploadFile(
  file: Pick<File, 'name' | 'size' | 'type'>,
): UploadValidationResult {
  const dot = file.name.lastIndexOf('.');
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : '';
  const mime = EXT_TO_MIME[ext];
  if (mime === undefined) {
    return { ok: false, reason: 'format' };
  }
  if (file.size <= 0) {
    return { ok: false, reason: 'empty' };
  }
  if (file.size > MAX_UPLOAD_FILE_BYTES) {
    return { ok: false, reason: 'size-limit' };
  }
  return { ok: true, mime };
}

export type UploadItemStatus =
  'queued' | 'hashing' | 'uploading' | 'committing' | 'done' | 'duplicate' | 'failed';

export interface UploadQueueItemState {
  readonly id: string;
  readonly file: File;
  readonly fileName: string;
  readonly bytes: number;
  readonly mime: string;
  readonly previewUrl: string | null;
  readonly status: UploadItemStatus;
  readonly uploadedChunks: number;
  readonly totalChunks: number;
  readonly retryable: boolean;
  readonly error?: string;
  readonly assetId?: string;
}

type ScanState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'scanning' }>
  | Readonly<{ phase: 'ready'; payload: ImportScanPayload }>
  | Readonly<{ phase: 'failed'; errorKind: ErrorKind }>;

type ApplyState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'applying'; requested: number; paths: readonly string[] }>
  | Readonly<{
      phase: 'done';
      payload: ImportApplyPayload;
      requested: number;
      paths: readonly string[];
    }>
  | Readonly<{
      phase: 'failed';
      errorKind: ErrorKind;
      requested: number;
      paths: readonly string[];
    }>;

export interface ImportPageProps {
  readonly client: StudioClient;
  /** 应用成功后通知容器拉一遍 `/api/state`（计数与新素材列表）。 */
  readonly onImported: () => void;
}

function uploadExtras() {
  return uiLanguage() === 'en'
    ? {
        summaryHeading: 'Upload summary',
        totalCount: 'Files in queue',
        doneCount: 'Imported',
        duplicateCount: 'Duplicates',
        failedCount: 'Failed',
        goLibrary: 'Open library',
        goWorks: 'View works',
        chunkProgress: '{done}/{total} chunks',
        emptyFileError: 'File is empty and cannot be uploaded',
        removeItem: 'Remove',
        stepSelect: 'Select photos',
        stepSelectHint: 'JPG / PNG / WebP / TIFF / HEIC / RAW, max 100 MB',
        stepUpload: 'Chunked upload',
        stepUploadHint: '4 MB chunks with dedup & retry',
        stepDone: 'Saved to library',
        stepDoneHint: 'Ready to curate works & series',
      }
    : {
        summaryHeading: '上传摘要',
        totalCount: '队列总数',
        doneCount: '已入库',
        duplicateCount: '已存在（秒传）',
        failedCount: '失败',
        goLibrary: '去素材库选片',
        goWorks: '查看作品',
        chunkProgress: '{done}/{total} 分片',
        emptyFileError: '文件大小为 0，无法上传',
        removeItem: '移除',
        stepSelect: '选择照片',
        stepSelectHint: 'JPG / PNG / WebP / TIFF / HEIC / RAW，单张 ≤ 100 MB',
        stepUpload: '分片上传',
        stepUploadHint: '4 MB 分片并发上传与秒传去重',
        stepDone: '入库完成',
        stepDoneHint: '可去素材库组照或建作品',
      };
}

function uploadFailureMessage(failure: ApiFailure): string {
  const isEn = uiLanguage() === 'en';
  const reason = failure.precondition?.reason ?? failure.reason;
  if (reason !== undefined) {
    switch (reason) {
      case 'file-too-large':
        return messages.import.uploadSizeLimit;
      case 'upload-session-limit':
        return isEn
          ? 'Too many active upload sessions on server; retry shortly.'
          : '服务端同时上传任务过多，请稍后重试。';
      case 'storage-quota-exceeded':
        return isEn ? 'Project storage quota exceeded.' : '已超出项目存储空间配额。';
      case 'insufficient-disk-space':
        return isEn
          ? 'Insufficient free disk space on server.'
          : '服务器磁盘剩余空间不足，已暂停接收新文件。';
      case 'sha256-mismatch':
        return isEn
          ? 'Uploaded file checksum mismatch; please retry.'
          : '上传文件校验不一致，请重试。';
      case 'invalid-image':
        return isEn
          ? 'File failed image decoding check; verify it is a valid photo.'
          : '文件未通过图片解码校验，请确认不是损坏文件或改名文件。';
      case 'upload-commit-in-progress':
        return isEn ? 'Upload commit is already in progress.' : '该文件正在入库收尾中，请稍候。';
      case 'upload-not-found':
        return isEn
          ? 'Upload session expired; retry to re-upload.'
          : '上传会话已失效，请点击重试重新上传。';
    }
  }
  return errorKindLabels[failure.errorKind];
}

export async function uploadSingleFile(options: {
  readonly client: StudioClient;
  readonly file: Blob & { readonly name: string };
  readonly mime: string;
  readonly onStage?: (stage: 'hashing' | 'uploading' | 'committing') => void;
  readonly onChunkProgress?: (uploadedChunks: number, totalChunks: number) => void;
  readonly hashFn?: (file: Blob) => Promise<string | undefined>;
}): Promise<
  | Readonly<{ status: 'done'; assetId: string; totalChunks: number }>
  | Readonly<{ status: 'duplicate'; assetId: string; totalChunks: number }>
  | Readonly<{ status: 'failed'; error: string }>
> {
  const { client, file, mime } = options;
  const initialTotalChunks = Math.max(1, Math.ceil(file.size / UPLOAD_CHUNK_SIZE));
  options.onStage?.('hashing');
  const sha256 = await (options.hashFn ?? computeFileSha256)(file);

  const initResult = await client.uploadInit({
    fileName: file.name,
    bytes: file.size,
    mime,
    totalChunks: initialTotalChunks,
    chunkSize: UPLOAD_CHUNK_SIZE,
    ...(sha256 === undefined ? {} : { sha256 }),
  });

  if (!initResult.ok) {
    return { status: 'failed', error: uploadFailureMessage(initResult) };
  }

  if (initResult.value.status === 'duplicate') {
    options.onChunkProgress?.(initialTotalChunks, initialTotalChunks);
    return {
      status: 'duplicate',
      assetId: initResult.value.existingAssetId,
      totalChunks: initialTotalChunks,
    };
  }

  const { uploadId, chunkSize, maxConcurrency } = initResult.value;
  const effectiveChunkSize = Math.max(1, Math.min(UPLOAD_CHUNK_SIZE, chunkSize));
  const totalChunks = Math.max(1, Math.ceil(file.size / effectiveChunkSize));
  const workerCount = Math.min(
    totalChunks,
    Math.max(1, Math.min(MAX_UPLOAD_CONCURRENCY, maxConcurrency || MAX_UPLOAD_CONCURRENCY)),
  );

  options.onStage?.('uploading');
  options.onChunkProgress?.(0, totalChunks);

  let nextChunkIndex = 0;
  let completedChunks = 0;
  let chunkFailureError: string | null = null;

  const uploadChunkWithRetry = async (index: number): Promise<boolean> => {
    const start = index * effectiveChunkSize;
    const end = Math.min(file.size, start + effectiveChunkSize);
    const slice = file.slice(start, end);
    let lastError = errorKindLabels.internal;

    for (let attempt = 0; attempt <= MAX_CHUNK_RETRIES; attempt += 1) {
      const res = await client.uploadChunk(uploadId, index, slice);
      if (res.ok) {
        return true;
      }
      lastError = uploadFailureMessage(res);
      if (res.errorKind === 'precondition' && res.precondition?.reason === 'upload-not-found') {
        break;
      }
    }
    chunkFailureError = lastError;
    return false;
  };

  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (chunkFailureError === null) {
        const index = nextChunkIndex;
        nextChunkIndex += 1;
        if (index >= totalChunks) {
          return;
        }
        const ok = await uploadChunkWithRetry(index);
        if (!ok) {
          return;
        }
        completedChunks += 1;
        options.onChunkProgress?.(completedChunks, totalChunks);
      }
    }),
  );

  if (chunkFailureError !== null) {
    return { status: 'failed', error: chunkFailureError };
  }

  options.onStage?.('committing');
  // 契约要求：commit 绝不传 createWorks: true（服务端会以 usage 拒绝）。
  const commitResult = await client.uploadCommit(uploadId, {});
  if (!commitResult.ok) {
    return { status: 'failed', error: uploadFailureMessage(commitResult) };
  }

  return {
    status: 'done',
    assetId: commitResult.value.assetId,
    totalChunks,
  };
}

export function ImportPage(props: ImportPageProps): ReactElement {
  const { runtimeMode } = useRuntimeContext();
  if (runtimeMode === 'server') {
    return <ServerUploadPage client={props.client} onImported={props.onImported} />;
  }
  return <DesktopImportPage client={props.client} onImported={props.onImported} />;
}

export type PostImportMode = 'library-only' | 'create-singles' | 'create-series';

export interface PostImportSummary {
  readonly mode: PostImportMode;
  readonly createdSingles: number;
  readonly createdSeriesId: string | null;
  readonly seriesTitle: string;
  readonly memberCount: number;
  readonly failedCount: number;
}

/**
 * 导入完成后由前端顺序调用既有 `createWork`（绝不向后端传 `createWorks: true`）。
 */
export async function runPostImportWorks(
  client: StudioClient,
  importedAssetIds: readonly string[],
  mode: PostImportMode,
  seriesTitle: string,
): Promise<PostImportSummary> {
  const cleanIds = importedAssetIds.filter((id) => id.trim().length > 0);
  const resolvedSeriesTitle = seriesTitle.trim();
  if (mode === 'library-only' || cleanIds.length === 0) {
    return {
      mode,
      createdSingles: 0,
      createdSeriesId: null,
      seriesTitle: resolvedSeriesTitle,
      memberCount: 0,
      failedCount: 0,
    };
  }
  if (mode === 'create-singles') {
    let createdSingles = 0;
    let failedCount = 0;
    for (const assetId of cleanIds) {
      const res = await client.createWork({ kind: 'single', assetId });
      if (res.ok) {
        createdSingles += 1;
      } else {
        failedCount += 1;
      }
    }
    return {
      mode,
      createdSingles,
      createdSeriesId: null,
      seriesTitle: '',
      memberCount: cleanIds.length,
      failedCount,
    };
  }
  const created = await client.createWork({
    kind: 'series',
    members: cleanIds,
    coverAssetId: null,
  });
  if (!created.ok) {
    return {
      mode,
      createdSingles: 0,
      createdSeriesId: null,
      seriesTitle: resolvedSeriesTitle,
      memberCount: cleanIds.length,
      failedCount: 1,
    };
  }
  if (resolvedSeriesTitle.length > 0) {
    await client.saveWork(created.value.id, { title: resolvedSeriesTitle });
  }
  return {
    mode,
    createdSingles: 0,
    createdSeriesId: created.value.id,
    seriesTitle: resolvedSeriesTitle,
    memberCount: cleanIds.length,
    failedCount: 0,
  };
}

function ServerUploadPage(props: ImportPageProps): ReactElement {
  const { locked: readOnly } = useReadOnlyLock(props.client);
  const [queue, setQueue] = useState<readonly UploadQueueItemState[]>([]);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [postMode, setPostMode] = useState<PostImportMode>('library-only');
  const [postSeriesTitle, setPostSeriesTitle] = useState('');
  const [creatingWorks, setCreatingWorks] = useState(false);
  const [postSummary, setPostSummary] = useState<PostImportSummary | null>(null);
  const queueRef = useRef<readonly UploadQueueItemState[]>([]);
  const postModeRef = useRef<PostImportMode>('library-only');
  const postSeriesTitleRef = useRef('');
  const objectUrlsRef = useRef<Set<string>>(new Set());
  const fileCounterRef = useRef(0);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    postModeRef.current = postMode;
  }, [postMode]);

  useEffect(() => {
    postSeriesTitleRef.current = postSeriesTitle;
  }, [postSeriesTitle]);

  useEffect(() => {
    const urls = objectUrlsRef.current;
    return () => {
      for (const url of urls) {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(url);
        }
      }
      urls.clear();
    };
  }, []);

  const addFiles = useCallback((files: FileList | readonly File[]): void => {
    const incoming = Array.from(files);
    if (incoming.length === 0) {
      return;
    }
    const items: UploadQueueItemState[] = incoming.map((file) => {
      fileCounterRef.current += 1;
      const id = `upload-item-${String(fileCounterRef.current)}`;
      const validation = validateUploadFile(file);
      let previewUrl: string | null = null;
      if (
        validation.ok &&
        BROWSER_PREVIEWABLE_MIMES.has(validation.mime) &&
        typeof URL !== 'undefined' &&
        typeof URL.createObjectURL === 'function'
      ) {
        previewUrl = URL.createObjectURL(file);
        objectUrlsRef.current.add(previewUrl);
      }
      if (!validation.ok) {
        const extras = uploadExtras();
        const error =
          validation.reason === 'format'
            ? messages.import.uploadSupportedFormats
            : validation.reason === 'size-limit'
              ? messages.import.uploadSizeLimit
              : extras.emptyFileError;
        return {
          id,
          file,
          fileName: file.name,
          bytes: file.size,
          mime: file.type,
          previewUrl: null,
          status: 'failed',
          uploadedChunks: 0,
          totalChunks: 1,
          retryable: false,
          error,
        };
      }
      return {
        id,
        file,
        fileName: file.name,
        bytes: file.size,
        mime: validation.mime,
        previewUrl,
        status: 'queued',
        uploadedChunks: 0,
        totalChunks: Math.max(1, Math.ceil(file.size / UPLOAD_CHUNK_SIZE)),
        retryable: true,
      };
    });
    setQueue((current) => [...current, ...items]);
  }, []);

  const updateItem = useCallback((id: string, patch: Partial<UploadQueueItemState>): void => {
    setQueue((current) =>
      current.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  }, []);

  const runQueue = useCallback(
    async (itemsToRun: readonly UploadQueueItemState[]): Promise<void> => {
      if (readOnly || itemsToRun.length === 0) {
        return;
      }
      setUploading(true);
      setPostSummary(null);
      let importedAny = false;
      const importedAssetIds: string[] = [];
      try {
        for (const item of itemsToRun) {
          const outcome = await uploadSingleFile({
            client: props.client,
            file: item.file,
            mime: item.mime,
            onStage: (stage) => {
              updateItem(item.id, { status: stage });
            },
            onChunkProgress: (uploadedChunks, totalChunks) => {
              updateItem(item.id, { uploadedChunks, totalChunks });
            },
          });
          if (outcome.status === 'done') {
            importedAny = true;
            importedAssetIds.push(outcome.assetId);
            updateItem(item.id, {
              status: 'done',
              uploadedChunks: outcome.totalChunks,
              totalChunks: outcome.totalChunks,
              assetId: outcome.assetId,
            });
          } else if (outcome.status === 'duplicate') {
            updateItem(item.id, {
              status: 'duplicate',
              uploadedChunks: outcome.totalChunks,
              totalChunks: outcome.totalChunks,
              assetId: outcome.assetId,
            });
          } else {
            updateItem(item.id, {
              status: 'failed',
              error: outcome.error,
              retryable: true,
            });
          }
        }
        const chosenMode = postModeRef.current;
        if (importedAssetIds.length > 0 && chosenMode !== 'library-only') {
          setCreatingWorks(true);
          try {
            const summary = await runPostImportWorks(
              props.client,
              importedAssetIds,
              chosenMode,
              postSeriesTitleRef.current,
            );
            setPostSummary(summary);
          } finally {
            setCreatingWorks(false);
          }
        }
      } finally {
        setUploading(false);
        if (importedAny) {
          props.onImported();
        }
      }
    },
    [props, readOnly, updateItem],
  );

  const startUpload = useCallback((): void => {
    if (uploading) {
      return;
    }
    const pending = queueRef.current.filter((item) => item.status === 'queued');
    void runQueue(pending);
  }, [runQueue, uploading]);

  const retryFailed = useCallback((): void => {
    if (uploading) {
      return;
    }
    const retryItems = queueRef.current.filter(
      (item) => item.status === 'failed' && item.retryable,
    );
    if (retryItems.length === 0) {
      return;
    }
    const retryIds = new Set(retryItems.map((item) => item.id));
    setQueue((current) =>
      current.map((entry) => {
        if (!retryIds.has(entry.id)) {
          return entry;
        }
        const { error: _cleared, ...rest } = entry;
        return {
          ...rest,
          status: 'queued',
          uploadedChunks: 0,
        };
      }),
    );
    void runQueue(retryItems);
  }, [runQueue, uploading]);

  const clearDone = useCallback((): void => {
    setQueue((current) => {
      const next: UploadQueueItemState[] = [];
      for (const entry of current) {
        if (entry.status === 'done' || entry.status === 'duplicate') {
          if (
            entry.previewUrl !== null &&
            typeof URL !== 'undefined' &&
            typeof URL.revokeObjectURL === 'function'
          ) {
            URL.revokeObjectURL(entry.previewUrl);
            objectUrlsRef.current.delete(entry.previewUrl);
          }
          continue;
        }
        next.push(entry);
      }
      return next;
    });
  }, []);

  const removeItem = useCallback((id: string): void => {
    setQueue((current) => {
      const target = current.find((entry) => entry.id === id);
      if (
        target?.previewUrl !== null &&
        target?.previewUrl !== undefined &&
        typeof URL !== 'undefined' &&
        typeof URL.revokeObjectURL === 'function'
      ) {
        URL.revokeObjectURL(target.previewUrl);
        objectUrlsRef.current.delete(target.previewUrl);
      }
      return current.filter((entry) => entry.id !== id);
    });
  }, []);

  return (
    <ServerUploadView
      creatingWorks={creatingWorks}
      dragging={dragging}
      onAddFiles={addFiles}
      onClearDone={clearDone}
      onDragOverChange={setDragging}
      onPostImportModeChange={setPostMode}
      onPostSeriesTitleChange={setPostSeriesTitle}
      onRemoveItem={removeItem}
      onRetryFailed={retryFailed}
      onStartUpload={startUpload}
      postImportMode={postMode}
      postSeriesTitle={postSeriesTitle}
      postSummary={postSummary}
      queue={queue}
      readOnly={readOnly}
      uploading={uploading}
    />
  );
}

export interface ServerUploadViewProps {
  readonly queue: readonly UploadQueueItemState[];
  readonly dragging: boolean;
  readonly uploading: boolean;
  readonly readOnly?: boolean;
  readonly postImportMode?: PostImportMode;
  readonly onPostImportModeChange?: (mode: PostImportMode) => void;
  readonly postSeriesTitle?: string;
  readonly onPostSeriesTitleChange?: (title: string) => void;
  readonly creatingWorks?: boolean;
  readonly postSummary?: PostImportSummary | null;
  readonly onDragOverChange: (dragging: boolean) => void;
  readonly onAddFiles: (files: FileList | readonly File[]) => void;
  readonly onStartUpload: () => void;
  readonly onRetryFailed: () => void;
  readonly onClearDone: () => void;
  readonly onRemoveItem: (id: string) => void;
}

export function ServerUploadView(props: ServerUploadViewProps): ReactElement {
  const text = messages.import;
  const copy = u3Copy();
  const extras = uploadExtras();
  const readOnly = props.readOnly === true;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const queuedCount = props.queue.filter((item) => item.status === 'queued').length;
  const doneCount = props.queue.filter((item) => item.status === 'done').length;
  const duplicateCount = props.queue.filter((item) => item.status === 'duplicate').length;
  const retryableFailedCount = props.queue.filter(
    (item) => item.status === 'failed' && item.retryable,
  ).length;
  const failedCount = props.queue.filter((item) => item.status === 'failed').length;
  const completedCount = doneCount + duplicateCount;

  const currentStep =
    completedCount > 0 && queuedCount === 0 && !props.uploading
      ? 2
      : props.uploading || props.queue.length > 0
        ? 1
        : 0;

  const handleDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault();
    props.onDragOverChange(false);
    if (event.dataTransfer.files.length > 0) {
      props.onAddFiles(event.dataTransfer.files);
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    if (event.target.files !== null && event.target.files.length > 0) {
      props.onAddFiles(event.target.files);
      event.target.value = '';
    }
  };

  return (
    <div className="psb-upload-page" data-psb="server-upload-page" id="view-import">
      <PageHeader title={text.uploadHeading} description={copy.importFlow.serverLead} />

      {readOnly ? (
        <div className="psb-import-readonly-banner" data-psb="import-readonly" role="status">
          {copy.common.readonlyBanner}
        </div>
      ) : null}

      <div className="psb-import-steps">
        <Steps
          current={currentStep}
          label={text.stepLabel}
          items={[
            { label: extras.stepSelect, description: extras.stepSelectHint },
            { label: extras.stepUpload, description: extras.stepUploadHint },
            { label: extras.stepDone, description: extras.stepDoneHint },
          ]}
        />
      </div>

      <div className="psb-import-layout">
        <div className="psb-import-main">
          <SurfaceCard title={text.uploadHeading} description={text.uploadDescription}>
            <div
              className="psb-upload-dropzone"
              data-drag={props.dragging ? 'true' : undefined}
              data-psb="upload-dropzone"
              onDragLeave={() => {
                props.onDragOverChange(false);
              }}
              onDragOver={(event) => {
                event.preventDefault();
                props.onDragOverChange(true);
              }}
              onDrop={handleDrop}
            >
              <p className="psb-upload-dropzone-hint">{text.uploadDropHint}</p>
              <p className="psb-hint">{text.uploadSupportedFormats}</p>
              <input
                accept=".jpg,.jpeg,.png,.webp,.tiff,.tif,.heic,.heif,.dng,.cr2,.cr3,.nef,.arw,.raf,.orf,.rw2,image/jpeg,image/png,image/webp,image/tiff,image/heic,image/heif"
                className="psb-visually-hidden"
                data-psb="upload-file-input"
                multiple
                onChange={handleFileChange}
                ref={fileInputRef}
                type="file"
              />
              <div className="psb-upload-actions">
                <button
                  className="psb-button psb-button--secondary"
                  data-psb="upload-select-files"
                  disabled={readOnly || props.uploading}
                  onClick={() => {
                    fileInputRef.current?.click();
                  }}
                  type="button"
                >
                  {text.uploadSelectFiles}
                </button>
                <button
                  className="psb-button psb-button--primary"
                  data-psb="upload-start"
                  disabled={readOnly || props.uploading || queuedCount === 0}
                  onClick={props.onStartUpload}
                  type="button"
                >
                  {props.uploading ? text.uploadUploading : text.uploadStart}
                </button>
                {retryableFailedCount > 0 ? (
                  <button
                    className="psb-button psb-button--secondary"
                    data-psb="upload-retry"
                    disabled={readOnly || props.uploading}
                    onClick={props.onRetryFailed}
                    type="button"
                  >
                    {text.uploadRetry}
                  </button>
                ) : null}
                {completedCount > 0 ? (
                  <button
                    className="psb-button psb-button--subtle"
                    data-psb="upload-clear-done"
                    disabled={props.uploading}
                    onClick={props.onClearDone}
                    type="button"
                  >
                    {text.uploadClearDone}
                  </button>
                ) : null}
              </div>
            </div>
          </SurfaceCard>

          {props.onPostImportModeChange === undefined ? null : (
            <PostImportOptionsCard
              disabled={readOnly || props.uploading || props.creatingWorks === true}
              mode={props.postImportMode ?? 'library-only'}
              onModeChange={props.onPostImportModeChange}
              onSeriesTitleChange={props.onPostSeriesTitleChange}
              seriesTitle={props.postSeriesTitle ?? ''}
            />
          )}

          {props.creatingWorks ? (
            <div className="psb-import-post-status" role="status">
              {copy.importFlow.creatingWorksProgress}
            </div>
          ) : null}

          {props.postSummary !== undefined && props.postSummary !== null ? (
            <PostImportSummaryBanner summary={props.postSummary} />
          ) : null}

          <SurfaceCard title={text.queueHeading}>
            {props.queue.length === 0 ? (
              <p className="psb-overview-empty">{text.uploadQueueEmpty}</p>
            ) : (
              <ul className="psb-upload-queue" data-psb="upload-queue">
                {props.queue.map((item) => {
                  const isActive =
                    item.status === 'hashing' ||
                    item.status === 'uploading' ||
                    item.status === 'committing';
                  const ratio =
                    item.totalChunks > 0 ? Math.min(1, item.uploadedChunks / item.totalChunks) : 0;
                  const tone =
                    item.status === 'done'
                      ? 'success'
                      : item.status === 'duplicate'
                        ? 'info'
                        : item.status === 'failed'
                          ? 'danger'
                          : isActive
                            ? 'gold'
                            : 'neutral';
                  return (
                    <li
                      className="psb-upload-queue-item"
                      data-psb="upload-queue-row"
                      data-status={item.status}
                      key={item.id}
                    >
                      <span aria-hidden="true" className="psb-upload-thumb">
                        {item.previewUrl !== null && BROWSER_PREVIEWABLE_MIMES.has(item.mime) ? (
                          <img alt="" src={item.previewUrl} />
                        ) : (
                          <span
                            className="psb-badge"
                            data-psb="upload-thumb-format-badge"
                            data-tone="neutral"
                          >
                            {uploadThumbFormatBadge(item.mime, item.fileName)}
                          </span>
                        )}
                      </span>
                      <div className="psb-upload-item-main">
                        <div className="psb-upload-item-head">
                          <span className="psb-upload-item-name">{item.fileName}</span>
                          <Badge tone={tone}>{text.uploadStatusLabels[item.status]}</Badge>
                        </div>
                        <div className="psb-upload-item-meta">
                          <span>{formatBytes(item.bytes)}</span>
                          <span>
                            {interpolate(extras.chunkProgress, {
                              done: item.uploadedChunks,
                              total: item.totalChunks,
                            })}
                          </span>
                        </div>
                        {item.status === 'duplicate' ? (
                          <p className="psb-hint">{text.uploadDuplicate}</p>
                        ) : null}
                        {item.error !== undefined ? (
                          <p className="psb-field-error" role="alert">
                            {item.error}
                          </p>
                        ) : null}
                        <progress className="psb-upload-progress" max={1} value={ratio} />
                      </div>
                      {!isActive ? (
                        <button
                          aria-label={`${extras.removeItem} ${item.fileName}`}
                          className="psb-button psb-button--subtle psb-button--sm"
                          onClick={() => {
                            props.onRemoveItem(item.id);
                          }}
                          type="button"
                        >
                          {extras.removeItem}
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </SurfaceCard>
        </div>

        <aside className="psb-import-aside">
          <SurfaceCard title={extras.summaryHeading}>
            <div className="psb-import-stats">
              <ImportStat label={extras.totalCount} value={String(props.queue.length)} />
              <ImportStat label={extras.doneCount} value={String(doneCount)} />
              <ImportStat label={extras.duplicateCount} value={String(duplicateCount)} />
              <ImportStat label={extras.failedCount} value={String(failedCount)} />
            </div>
            <div className="psb-upload-links">
              <a
                className="psb-button psb-button--primary psb-button--sm"
                data-psb="upload-link-media"
                href="#/media"
              >
                {copy.importFlow.goMediaAction}
              </a>
              <a
                className="psb-button psb-button--secondary psb-button--sm"
                data-psb="upload-link-library"
                href="#/library"
              >
                {extras.goLibrary}
              </a>
              <a
                className="psb-button psb-button--secondary psb-button--sm"
                data-psb="upload-link-works"
                href="#/works"
              >
                {extras.goWorks}
              </a>
              <a className="psb-button psb-button--subtle psb-button--sm" href="#/preview">
                {text.goPreview}
              </a>
            </div>
          </SurfaceCard>
        </aside>
      </div>
    </div>
  );
}

function DesktopImportPage(props: ImportPageProps): ReactElement {
  const client = props.client;
  const { locked: readOnly } = useReadOnlyLock(client);
  const [directory, setDirectory] = useState('');
  const [scan, setScan] = useState<ScanState>({ phase: 'idle' });
  const [apply, setApply] = useState<ApplyState>({ phase: 'idle' });
  const [selected, setSelected] = useState<readonly string[]>([]);
  const [postMode, setPostMode] = useState<PostImportMode>('library-only');
  const [postSeriesTitle, setPostSeriesTitle] = useState('');
  const [creatingWorks, setCreatingWorks] = useState(false);
  const [postSummary, setPostSummary] = useState<PostImportSummary | null>(null);

  const runScanDirectory = useCallback(
    (directory: string) => {
      const target = directory.trim();
      if (target.length === 0) {
        return;
      }
      setScan({ phase: 'scanning' });
      setApply({ phase: 'idle' });
      setSelected([]);
      void client.importScan({ directory: target }).then((result) => {
        if (!result.ok) {
          setScan({ phase: 'failed', errorKind: result.errorKind });
          return;
        }
        setScan({ phase: 'ready', payload: result.value });
        setSelected(defaultSelection(result.value.candidates));
      });
    },
    [client],
  );

  const runScan = useCallback(() => {
    runScanDirectory(directory);
  }, [directory, runScanDirectory]);

  const [picking, setPicking] = useState(false);
  const canPickDirectory = typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const pickDirectory = useCallback(() => {
    if (typeof window === 'undefined' || window.psbDesktop === undefined) {
      return;
    }
    setPicking(true);
    void window.psbDesktop
      .pickDirectory()
      .then((picked) => {
        setPicking(false);
        if (picked === null) {
          return;
        }
        setDirectory(picked);
        runScanDirectory(picked);
      })
      .catch(() => {
        setPicking(false);
      });
  }, [runScanDirectory]);

  const handleDropDirectory = useCallback(
    (directory: string) => {
      setDirectory(directory);
      runScanDirectory(directory);
    },
    [runScanDirectory],
  );

  const toggle = useCallback((path: string) => {
    setSelected((current) =>
      current.includes(path) ? current.filter((entry) => entry !== path) : [...current, path],
    );
  }, []);

  const runApply = useCallback(() => {
    if (readOnly || scan.phase !== 'ready' || selected.length === 0) {
      return;
    }
    const requested = selected.length;
    const paths = [...selected];
    setApply({ phase: 'applying', requested, paths });
    setPostSummary(null);
    const scannedDirectory = scan.payload.directory;
    const activePostMode = postMode;
    const activeSeriesTitle = postSeriesTitle;
    void client
      .importApply({ directory: scannedDirectory, files: paths, createWorks: false })
      .then(async (result) => {
        if (!result.ok) {
          setApply({ phase: 'failed', errorKind: result.errorKind, requested, paths });
          return;
        }
        setApply({ phase: 'done', payload: result.value, requested, paths });
        const importedIds = result.value.imported.map((item) => item.assetId);
        if (importedIds.length > 0 && activePostMode !== 'library-only') {
          setCreatingWorks(true);
          try {
            const summary = await runPostImportWorks(
              client,
              importedIds,
              activePostMode,
              activeSeriesTitle,
            );
            setPostSummary(summary);
          } finally {
            setCreatingWorks(false);
          }
        }
        props.onImported();
        void client.importScan({ directory: scannedDirectory }).then((next) => {
          if (next.ok) {
            setScan({ phase: 'ready', payload: next.value });
            setSelected([]);
          }
        });
      });
  }, [client, postMode, postSeriesTitle, props, readOnly, scan, selected]);

  return (
    <ImportView
      directory={directory}
      onDirectoryChange={setDirectory}
      scanning={scan.phase === 'scanning'}
      onScan={runScan}
      payload={scan.phase === 'ready' ? scan.payload : null}
      scanError={scan.phase === 'failed' ? scan.errorKind : null}
      selected={selected}
      onToggle={toggle}
      applying={apply.phase === 'applying'}
      onApply={runApply}
      applyResult={apply.phase === 'done' ? apply.payload : null}
      applyRequested={apply.phase === 'idle' ? null : apply.requested}
      appliedPaths={apply.phase === 'idle' ? [] : apply.paths}
      applyError={apply.phase === 'failed' ? apply.errorKind : null}
      onDropDirectory={handleDropDirectory}
      postImportMode={postMode}
      onPostImportModeChange={setPostMode}
      postSeriesTitle={postSeriesTitle}
      onPostSeriesTitleChange={setPostSeriesTitle}
      creatingWorks={creatingWorks}
      postSummary={postSummary}
      readOnly={readOnly}
      {...(canPickDirectory ? { onPickDirectory: pickDirectory, picking } : {})}
    />
  );
}

export interface ImportViewProps {
  readonly directory: string;
  readonly onDirectoryChange: (value: string) => void;
  readonly scanning: boolean;
  readonly onScan: () => void;
  readonly payload: ImportScanPayload | null;
  readonly scanError: ErrorKind | null;
  readonly selected: readonly string[];
  readonly onToggle: (path: string) => void;
  readonly applying: boolean;
  readonly onApply: () => void;
  readonly applyResult: ImportApplyPayload | null;
  /** 点击导入时的张数（摘要的「本次处理 / 异常」按它算，不读重扫后的队列）。 */
  readonly applyRequested: number | null;
  /** 本次请求实际提交的来源路径（判断哪些行已导入）。 */
  readonly appliedPaths: readonly string[];
  readonly applyError: ErrorKind | null;
  /** 拖拽导入（仅壳路径；可选——renderToStaticMarkup 测试不用传）。 */
  readonly onDropDirectory?: (directory: string) => void;
  /** 原生目录选择器（仅桌面壳；浏览器渲染不出这个按钮）。 */
  readonly onPickDirectory?: () => void;
  /** 选择器打开中（按钮禁用并换文案）。 */
  readonly picking?: boolean;
  readonly readOnly?: boolean;
  readonly postImportMode?: PostImportMode;
  readonly onPostImportModeChange?: (mode: PostImportMode) => void;
  readonly postSeriesTitle?: string;
  readonly onPostSeriesTitleChange?: (title: string) => void;
  readonly creatingWorks?: boolean;
  readonly postSummary?: PostImportSummary | null;
}

export function ImportView(props: ImportViewProps): ReactElement {
  const copy = u3Copy();
  const readOnly = props.readOnly === true;
  const candidates = props.payload?.candidates ?? [];
  const hasCandidates = props.payload !== null && candidates.length > 0;
  const newCount = candidates.filter((candidate) => candidate.duplicateOf === null).length;
  const duplicateCount = candidates.length - newCount;
  const selectedBytes = candidates
    .filter((candidate) => props.selected.includes(candidate.path))
    .reduce((sum, candidate) => sum + candidate.bytes, 0);
  const currentStep =
    props.applyResult !== null || props.payload !== null
      ? 2
      : props.scanning || props.scanError !== null
        ? 1
        : 0;

  return (
    <div className="psb-import-page" data-psb="desktop-import-page" id="view-import">
      <PageHeader title={messages.import.heading} description={copy.importFlow.desktopLead} />

      {readOnly ? (
        <div className="psb-import-readonly-banner" data-psb="import-readonly" role="status">
          {copy.common.readonlyBanner}
        </div>
      ) : null}

      <div className="psb-import-steps">
        <Steps
          current={currentStep}
          label={messages.import.stepLabel}
          items={[
            { label: messages.import.steps.choose, description: messages.import.stepHints.choose },
            { label: messages.import.steps.scan, description: messages.import.stepHints.scan },
            { label: messages.import.steps.apply, description: messages.import.stepHints.apply },
          ]}
        />
      </div>

      <div className="psb-import-layout">
        <div className="psb-import-main">
          <SurfaceCard
            title={messages.import.sourceHeading}
            description={messages.import.sourceDescription}
          >
            <DropZone onDirectory={props.onDropDirectory ?? (() => undefined)} />
            <div className="psb-import-source">
              <label className="psb-field-group">
                <span className="psb-field-group-label">{messages.import.directoryLabel}</span>
                <input
                  className="psb-input"
                  value={props.directory}
                  placeholder={messages.import.directoryPlaceholder}
                  aria-label={messages.import.directoryLabel}
                  onChange={(event) => {
                    props.onDirectoryChange(event.target.value);
                  }}
                />
              </label>
              {props.onPickDirectory === undefined ? null : (
                <button
                  className="psb-button psb-button--secondary"
                  data-psb="import-pick-directory"
                  disabled={readOnly || props.scanning || props.picking === true}
                  onClick={props.onPickDirectory}
                  type="button"
                >
                  {props.picking === true ? messages.import.picking : messages.import.pickDirectory}
                </button>
              )}
              <button
                className="psb-button psb-button--primary"
                type="button"
                disabled={readOnly || props.scanning || props.directory.trim().length === 0}
                onClick={props.onScan}
              >
                {props.scanning ? messages.import.scanning : messages.import.scan}
              </button>
            </div>
            {props.scanError === null ? null : (
              <InlineAlert tone="danger" title={messages.import.scanFailed}>
                {errorKindLabels[props.scanError]}
              </InlineAlert>
            )}
          </SurfaceCard>

          {props.onPostImportModeChange === undefined ? null : (
            <PostImportOptionsCard
              disabled={readOnly || props.applying || props.creatingWorks === true}
              mode={props.postImportMode ?? 'library-only'}
              onModeChange={props.onPostImportModeChange}
              onSeriesTitleChange={props.onPostSeriesTitleChange}
              seriesTitle={props.postSeriesTitle ?? ''}
            />
          )}

          {props.creatingWorks ? (
            <div className="psb-import-post-status" role="status">
              {copy.importFlow.creatingWorksProgress}
            </div>
          ) : null}

          {props.postSummary !== undefined && props.postSummary !== null ? (
            <PostImportSummaryBanner summary={props.postSummary} />
          ) : null}

          <SurfaceCard
            title={messages.import.queueHeading}
            description={messages.import.queueDescription}
          >
            {props.payload === null ? (
              <p className="psb-overview-empty">{messages.import.queueEmpty}</p>
            ) : candidates.length === 0 ? (
              <EmptyState
                compact
                title={messages.import.emptyTitle}
                description={messages.import.emptyDescription}
              />
            ) : (
              <ul className="psb-import-queue">
                {candidates.map((candidate) => (
                  <li key={candidate.path}>
                    <label className="psb-import-queue-item">
                      <input
                        type="checkbox"
                        className="psb-import-queue-select"
                        aria-label={candidate.fileName}
                        checked={props.selected.includes(candidate.path)}
                        disabled={props.applying}
                        onChange={() => {
                          props.onToggle(candidate.path);
                        }}
                      />
                      <ImportQueueItem
                        candidate={candidate}
                        selected={props.selected.includes(candidate.path)}
                        applying={props.applying}
                        applyResult={props.applyResult}
                        appliedPaths={props.appliedPaths}
                      />
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </SurfaceCard>
        </div>

        <aside className="psb-import-aside">
          <SurfaceCard
            title={messages.import.resultHeading}
            description={messages.import.resultDescription}
          >
            {props.payload === null ? (
              <p className="psb-overview-empty">{copy.importFlow.asideIdleHint}</p>
            ) : (
              <>
                <p className="psb-import-summary-row">
                  {interpolate(messages.import.scanSummary, {
                    total: props.payload.total,
                    count: candidates.length,
                  })}
                </p>
                <div className="psb-import-stats">
                  <ImportStat
                    label={messages.import.statsTotal}
                    value={String(props.payload.total)}
                  />
                  <ImportStat label={messages.import.statsNew} value={String(newCount)} />
                  <ImportStat
                    label={messages.import.statsDuplicate}
                    value={String(duplicateCount)}
                  />
                  <ImportStat
                    label={messages.import.statsSelected}
                    value={String(props.selected.length)}
                  />
                  <ImportStat
                    label={messages.import.statsBytes}
                    value={formatBytes(selectedBytes)}
                  />
                </div>
              </>
            )}
          </SurfaceCard>

          {props.applyResult === null ? null : (
            <SurfaceCard title={messages.import.summaryHeading}>
              <ApplySummary result={props.applyResult} requested={props.applyRequested ?? 0} />
            </SurfaceCard>
          )}

          {props.applyError === null ? null : (
            <InlineAlert tone="danger" title={messages.import.applyFailed}>
              {errorKindLabels[props.applyError]}
            </InlineAlert>
          )}
        </aside>
      </div>

      {hasCandidates ? (
        <div className="psb-import-dock">
          <span className="psb-import-dock-count">
            {interpolate(messages.import.selectedCount, { count: props.selected.length })}
          </span>
          <button
            className="psb-button psb-button--primary"
            type="button"
            disabled={readOnly || props.applying || props.selected.length === 0}
            onClick={props.onApply}
          >
            {props.applying ? messages.import.applying : messages.import.apply}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function PostImportOptionsCard(props: {
  readonly mode: PostImportMode;
  readonly onModeChange: (mode: PostImportMode) => void;
  readonly seriesTitle: string;
  readonly onSeriesTitleChange?: ((title: string) => void) | undefined;
  readonly disabled: boolean;
}): ReactElement {
  const copy = u3Copy();
  const options: ReadonlyArray<{
    readonly value: PostImportMode;
    readonly label: string;
    readonly hint: string;
  }> = [
    {
      value: 'library-only',
      label: copy.importFlow.postActionLibraryOnly,
      hint: copy.importFlow.postActionLibraryOnlyHint,
    },
    {
      value: 'create-singles',
      label: copy.importFlow.postActionCreateSingles,
      hint: copy.importFlow.postActionCreateSinglesHint,
    },
    {
      value: 'create-series',
      label: copy.importFlow.postActionCreateSeries,
      hint: copy.importFlow.postActionCreateSeriesHint,
    },
  ];
  return (
    <SurfaceCard title={copy.importFlow.postActionHeading}>
      <div className="psb-import-post-options" data-psb="import-post-options" role="radiogroup">
        {options.map((opt) => (
          <label
            className="psb-import-post-option"
            data-selected={props.mode === opt.value ? 'true' : 'false'}
            key={opt.value}
          >
            <input
              checked={props.mode === opt.value}
              disabled={props.disabled}
              name="psb-post-import-mode"
              onChange={() => props.onModeChange(opt.value)}
              type="radio"
              value={opt.value}
            />
            <span className="psb-import-post-option-copy">
              <span className="psb-import-post-option-title">{opt.label}</span>
              <span className="psb-import-post-option-hint">{opt.hint}</span>
            </span>
          </label>
        ))}
        {props.mode === 'create-series' ? (
          <div className="psb-import-post-series-title">
            <label className="psb-field-group">
              <span className="psb-field-group-label">
                {copy.importFlow.postActionSeriesTitleLabel}
              </span>
              <input
                className="psb-input"
                data-psb="import-post-series-title"
                disabled={props.disabled}
                onChange={(event) => props.onSeriesTitleChange?.(event.target.value)}
                placeholder={copy.importFlow.postActionSeriesTitlePlaceholder}
                value={props.seriesTitle}
              />
            </label>
          </div>
        ) : null}
      </div>
    </SurfaceCard>
  );
}

function PostImportSummaryBanner(props: {
  readonly summary: PostImportSummary;
}): ReactElement | null {
  const copy = u3Copy();
  const { summary } = props;
  if (summary.mode === 'library-only') {
    return null;
  }
  const summaryText =
    summary.mode === 'create-singles'
      ? copy.importFlow.createdSinglesSummary.replace('{count}', String(summary.createdSingles))
      : summary.createdSeriesId !== null
        ? copy.importFlow.createdSeriesSummary
            .replace('{title}', summary.seriesTitle || copy.media.kindSeries)
            .replace('{count}', String(summary.memberCount))
        : copy.importFlow.createdPartialWarning.replace('{failed}', String(summary.failedCount));
  return (
    <div className="psb-import-post-summary" data-psb="import-post-summary" role="status">
      <div className="psb-import-post-summary-text">
        <span>{summaryText}</span>
        {summary.mode === 'create-singles' && summary.failedCount > 0 ? (
          <span className="psb-import-post-warn">
            {copy.importFlow.createdPartialWarning.replace('{failed}', String(summary.failedCount))}
          </span>
        ) : null}
      </div>
      <div className="psb-import-post-summary-links">
        {summary.createdSeriesId !== null ? (
          <a
            className="psb-button psb-button--secondary psb-button--sm"
            href={workEditorHash(summary.createdSeriesId)}
          >
            {copy.media.openSeriesEditor}
          </a>
        ) : null}
        <a className="psb-button psb-button--primary psb-button--sm" href="#/media">
          {copy.importFlow.goMediaAction}
        </a>
      </div>
    </div>
  );
}

function ImportStat(props: { label: string; value: string }): ReactElement {
  return (
    <span className="psb-import-stat">
      <span className="psb-import-stat-label">{props.label}</span>
      <span className="psb-import-stat-value">{props.value}</span>
    </span>
  );
}

function ImportQueueItem(props: {
  candidate: ImportCandidateView;
  selected: boolean;
  applying: boolean;
  applyResult: ImportApplyPayload | null;
  appliedPaths: readonly string[];
}): ReactElement {
  const thumbnailUrl = useSafeImportThumbUrl(props.candidate.sha256);
  const state = queueStateOf(props);
  return (
    <ImportQueueRow
      name={props.candidate.fileName}
      status={state.status}
      progress={state.progress}
      thumbnailUrl={thumbnailUrl}
      detail={`${props.candidate.width}×${props.candidate.height} · ${formatBytes(props.candidate.bytes)}`}
      statusLabel={state.label}
      {...(state.error === undefined ? {} : { error: state.error })}
    />
  );
}

function queueStateOf(props: {
  candidate: ImportCandidateView;
  selected: boolean;
  applying: boolean;
  applyResult: ImportApplyPayload | null;
  appliedPaths: readonly string[];
}): {
  status: 'pending' | 'running' | 'done' | 'failed' | 'skipped';
  label: string;
  progress?: number;
  error?: string;
} {
  const labels = messages.import.statusLabels;
  const skipped = props.applyResult?.skipped.find((entry) => entry.path === props.candidate.path);
  if (skipped !== undefined) {
    return {
      status: 'skipped',
      label: labels.skipped,
      error: messages.import.skipReasons[skipped.reason],
    };
  }
  if (props.applyResult !== null) {
    return props.appliedPaths.includes(props.candidate.path)
      ? { status: 'done', label: labels.done, progress: 1 }
      : { status: 'pending', label: labels.unselected, progress: 0 };
  }
  if (!props.selected) {
    return props.candidate.duplicateOf === null
      ? { status: 'pending', label: labels.unselected, progress: 0 }
      : { status: 'skipped', label: labels.unselected, error: messages.import.duplicateMark };
  }
  return props.applying
    ? { status: 'running', label: labels.running }
    : { status: 'pending', label: labels.pending, progress: 0 };
}

function ApplySummary(props: { result: ImportApplyPayload; requested: number }): ReactElement {
  const { result, requested } = props;
  const added = result.imported.length;
  const skipped = result.skipped.length;
  const failed = Math.max(0, requested - added - skipped);
  return (
    <>
      <p role="status">{interpolate(messages.import.done, { added, skipped })}</p>
      <div className="psb-import-summary">
        <span className="psb-import-summary-row">
          <span>{messages.import.summaryTotal}</span>
          <strong>{requested}</strong>
        </span>
        <span className="psb-import-summary-row">
          <span>{messages.import.summaryAdded}</span>
          <strong>{added}</strong>
        </span>
        <span className="psb-import-summary-row">
          <span>{messages.import.summarySkipped}</span>
          <strong>{skipped}</strong>
        </span>
        <span className="psb-import-summary-row">
          <span>{messages.import.summaryFailed}</span>
          <strong>{failed}</strong>
        </span>
      </div>
      {result.skipped.length === 0 ? null : (
        <>
          <p className="psb-import-summary-row">{messages.import.skippedHeading}</p>
          <ul className="psb-import-skips">
            {result.skipped.map((entry) => (
              <li key={entry.path}>
                {fileNameOf(entry.path)} — {messages.import.skipReasons[entry.reason]}
              </li>
            ))}
          </ul>
        </>
      )}
      <div className="psb-import-summary-actions">
        <a className="psb-button psb-button--primary psb-button--sm" href="#/media">
          {u3Copy().importFlow.goMediaAction}
        </a>
        <a className="psb-button psb-button--secondary psb-button--sm" href="#/preview">
          {messages.import.goPreview}
        </a>
      </div>
    </>
  );
}

/** 新图默认全选，重复项默认不选（按来源路径返回勾选集合）。 */
export function defaultSelection(candidates: readonly ImportCandidateView[]): readonly string[] {
  return candidates
    .filter((candidate) => candidate.duplicateOf === null)
    .map((candidate) => candidate.path);
}

/** 字节数 → `512 B` / `2.0 KB` / `2.3 MB`（一档一位小数）。 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${String(bytes)} B`;
  }
  const units = ['KB', 'MB', 'GB'] as const;
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(1)} ${units[unit] ?? 'GB'}`;
}

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
