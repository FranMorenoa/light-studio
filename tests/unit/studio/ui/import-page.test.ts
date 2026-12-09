/**
 * 导入页（features/import/ImportPage）的展示断言（renderToStaticMarkup，纯 props）。
 *
 * 与 pages.test.ts 同一条约定：不引 testing-library，事件交互留给 e2e；这里断言
 * 结构（步骤 / 队列 / 汇总 / 禁用态）与文案常量。缩略图叶子走图片 store，
 * SSR 不跑 effect，注入空 store 即可。默认勾选与字节格式化是纯函数，直接测。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { errorKindLabels, messages } from '../../../../apps/studio/src/ui/app/messages.js';
import {
  defaultSelection,
  formatBytes,
  ImportPage,
  ImportView,
  MAX_UPLOAD_FILE_BYTES,
  runPostImportWorks,
  ServerUploadView,
  UPLOAD_CHUNK_SIZE,
  uploadSingleFile,
  validateUploadFile,
} from '../../../../apps/studio/src/ui/features/import/ImportPage.js';
import { RuntimeProvider } from '../../../../apps/studio/src/ui/data/runtime-context.js';
import { createClientFixture } from './client-fixture.js';
import { ImageStoreContext } from '../../../../apps/studio/src/ui/data/image-context.js';
import { createImageStore } from '../../../../apps/studio/src/ui/data/images.js';
import type {
  ErrorKind,
  ImportApplyPayload,
  ImportCandidateView,
  ImportScanPayload,
} from '../../../../apps/studio/src/ui/data/types.js';

const PHOTO_DIR = 'E:/照片/2026 春季扫街';

function candidate(overrides: Partial<ImportCandidateView> = {}): ImportCandidateView {
  return {
    path: `${PHOTO_DIR}/IMG_0001.png`,
    fileName: 'IMG_0001.png',
    bytes: 74,
    mime: 'image/png',
    width: 8,
    height: 8,
    sha256: 'a'.repeat(64),
    duplicateOf: null,
    ...overrides,
  };
}

function scanPayload(candidates: ImportCandidateView[]): ImportScanPayload {
  return { directory: PHOTO_DIR, candidates, total: candidates.length };
}

const NOOP = (): void => {};

const STORE = createImageStore({
  assetImage: () => Promise.resolve(null),
  importThumb: () => Promise.resolve(null),
});

function renderView(overrides: {
  payload?: ImportScanPayload | null;
  selected?: string[];
  applying?: boolean;
  applyResult?: ImportApplyPayload | null;
  applyRequested?: number | null;
  appliedPaths?: string[];
  scanError?: ErrorKind | null;
  applyError?: ErrorKind | null;
  onPickDirectory?: () => void;
  picking?: boolean;
}): string {
  return renderToStaticMarkup(
    createElement(
      ImageStoreContext.Provider,
      { value: STORE },
      createElement(ImportView, {
        directory: PHOTO_DIR,
        onDirectoryChange: NOOP,
        scanning: false,
        onScan: NOOP,
        payload: overrides.payload ?? null,
        scanError: overrides.scanError ?? null,
        selected: overrides.selected ?? [],
        onToggle: NOOP,
        applying: overrides.applying ?? false,
        onApply: NOOP,
        applyResult: overrides.applyResult ?? null,
        applyRequested: overrides.applyRequested ?? null,
        appliedPaths: overrides.appliedPaths ?? [],
        applyError: overrides.applyError ?? null,
        ...(overrides.onPickDirectory === undefined
          ? {}
          : { onPickDirectory: overrides.onPickDirectory }),
        ...(overrides.picking === undefined ? {} : { picking: overrides.picking }),
      }),
    ),
  );
}

describe('ImportView（空态与步骤）', () => {
  it('标题、目录输入与扫描按钮齐全；未扫描时当前步骤是「选择目录」', () => {
    const html = renderView({});
    expect(html).toContain(messages.import.heading);
    expect(html).toContain(messages.import.directoryLabel);
    expect(html).toContain(messages.import.scan);
    expect(html).not.toContain('disabled=""');
    expect(html).toContain(messages.import.steps.choose);
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('data-state="current"');
    // 未扫描时没有队列与结果数字
    expect(html).toContain(messages.import.queueEmpty);
  });

  it('扫描过但目录里没有可导入的照片 → 空态，步骤推进到「导入项目」', () => {
    const html = renderView({ payload: scanPayload([]) });
    expect(html).toContain(messages.import.emptyTitle);
    expect(html).toContain(messages.import.emptyDescription);
    expect(html).toContain('data-state="done"');
  });

  it('桌面壳传入 onPickDirectory 才有「选择文件夹…」按钮；选取中禁用并换文案', () => {
    const browser = renderView({});
    expect(browser).not.toContain('data-psb="import-pick-directory"');

    const shell = renderView({ onPickDirectory: NOOP });
    expect(shell).toContain('data-psb="import-pick-directory"');
    expect(shell).toContain(`>${messages.import.pickDirectory}</button>`);
    expect(shell).not.toContain('disabled=""');

    const picking = renderView({ onPickDirectory: NOOP, picking: true });
    expect(picking).toContain(`>${messages.import.picking}</button>`);
    expect(picking).toContain('disabled=""');
  });
});

describe('ImportView（队列与扫描结果）', () => {
  it('候选行显示文件名、尺寸与大小；重复行带「与已有素材相同」', () => {
    const html = renderView({
      payload: scanPayload([
        candidate({ bytes: 2411724 }),
        candidate({
          path: `${PHOTO_DIR}/IMG_0002.png`,
          fileName: 'IMG_0002.png',
          width: 12,
          height: 6,
          bytes: 120,
          duplicateOf: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
        }),
      ]),
    });
    expect(html).toContain('IMG_0001.png');
    expect(html).toContain('8×8');
    expect(html).toContain('12×6');
    expect(html).toContain('2.3 MB');
    expect(html).toContain(messages.import.duplicateMark);
    expect(html).toContain('data-psb="import-queue-row"');
    expect(html).toContain(messages.import.statusLabels.unselected);
  });

  it('队列界面绝不传 createWorks 参数给后端', () => {
    const html = renderView({ payload: scanPayload([candidate()]) });
    expect(html).not.toContain('createWorks');
  });

  it('每个候选行带按文件名命名的复选框，勾选状态回显', () => {
    const payload = scanPayload([
      candidate(),
      candidate({ path: `${PHOTO_DIR}/IMG_0002.png`, fileName: 'IMG_0002.png' }),
    ]);
    const html = renderView({ payload, selected: [`${PHOTO_DIR}/IMG_0001.png`] });
    expect(html).toContain('aria-label="IMG_0001.png"');
    expect(html).toContain('aria-label="IMG_0002.png"');
    expect(html).toMatch(/aria-label="IMG_0001\.png" checked=""/);
    expect(html).not.toMatch(/aria-label="IMG_0002\.png" checked=""/);
  });

  it('扫描摘要与已选计数按 {count}/{total} 插值', () => {
    const html = renderView({
      payload: { directory: PHOTO_DIR, candidates: [candidate()], total: 5 },
      selected: [`${PHOTO_DIR}/IMG_0001.png`],
    });
    expect(html).toContain('共 5 个图片文件，可导入 1 张');
    expect(html).toContain('已选 1 张');
  });

  it('未勾选时导入按钮禁用；勾选后可用，applying 时显示进行中文案且行标「导入中」', () => {
    const payload = scanPayload([candidate()]);
    expect(renderView({ payload })).toContain('disabled=""');
    const selected = renderView({ payload, selected: [`${PHOTO_DIR}/IMG_0001.png`] });
    expect(selected).toContain(messages.import.apply);
    expect(selected).not.toContain('disabled=""');
    const applying = renderView({
      payload,
      selected: [`${PHOTO_DIR}/IMG_0001.png`],
      applying: true,
    });
    expect(applying).toContain(messages.import.applying);
    expect(applying).toContain(messages.import.statusLabels.running);
  });
});

describe('ImportView（摘要与错误）', () => {
  const RESULT: ImportApplyPayload = {
    imported: [
      {
        assetId: '01JD8Q2W3X4Y5Z6A7B8C9DBA01',
        sha256: 'b'.repeat(64),
        originalPath: 'assets/originals/' + 'b'.repeat(64) + '.png',
        workId: null,
      },
    ],
    skipped: [{ path: `${PHOTO_DIR}/IMG_0002.png`, reason: 'duplicate' }],
  };

  it('应用结果：完成文案 + 摘要四行 + 跳过原因逐行列出 + 「去预览」', () => {
    const html = renderView({
      payload: scanPayload([
        candidate(),
        candidate({
          path: `${PHOTO_DIR}/IMG_0002.png`,
          fileName: 'IMG_0002.png',
          duplicateOf: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
        }),
      ]),
      applyResult: RESULT,
      applyRequested: 2,
      appliedPaths: [`${PHOTO_DIR}/IMG_0001.png`, `${PHOTO_DIR}/IMG_0002.png`],
    });
    expect(html).toContain('导入完成：新增 1 张，跳过 1 张。');
    expect(html).toContain(messages.import.summaryHeading);
    expect(html).toContain(messages.import.summaryTotal);
    expect(html).toContain(messages.import.summaryAdded);
    expect(html).toContain(messages.import.summarySkipped);
    expect(html).toContain(messages.import.summaryFailed);
    expect(html).toContain(messages.import.skippedHeading);
    expect(html).toContain('IMG_0002.png');
    expect(html).toContain(messages.import.skipReasons.duplicate);
    expect(html).toContain(`href="#/preview"`);
    expect(html).toContain(messages.import.statusLabels.done);
    expect(html).toContain(messages.import.statusLabels.skipped);
  });

  it('扫描失败按 errorKind 显示（locked → 锁文案）', () => {
    const html = renderView({ scanError: 'locked' });
    expect(html).toContain(messages.import.scanFailed);
    expect(html).toContain(errorKindLabels.locked);
  });

  it('应用失败按 errorKind 显示（env → 环境文案）', () => {
    const html = renderView({ applyError: 'env' });
    expect(html).toContain(messages.import.applyFailed);
    expect(html).toContain(errorKindLabels.env);
  });
});

describe('默认勾选与字节格式化（纯函数）', () => {
  it('新图默认全选、重复项默认不选', () => {
    const fresh = candidate();
    const duplicate = candidate({
      path: `${PHOTO_DIR}/IMG_0002.png`,
      duplicateOf: '01JD8Q2W3X4Y5Z6A7B8C9DA001',
    });
    expect(defaultSelection([fresh, duplicate, candidate({ path: `${PHOTO_DIR}/3.png` })])).toEqual(
      [fresh.path, `${PHOTO_DIR}/3.png`],
    );
    expect(defaultSelection([])).toEqual([]);
  });

  it('字节按 B / KB / MB 一档一位小数', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(formatBytes(2411724)).toBe('2.3 MB');
  });
});

describe('ImportPage（容器冒烟）', () => {
  it('mock client 下渲染出目录输入、扫描按钮与目录占位文案', () => {
    const html = renderToStaticMarkup(
      createElement(ImportPage, { client: createClientFixture(), onImported: NOOP }),
    );
    expect(html).toContain(messages.import.directoryLabel);
    expect(html).toContain(messages.import.scan);
    expect(html).toContain(messages.import.directoryPlaceholder);
  });

  it('server 模式隐藏本机目录路径、选择文件夹按钮与扫描文案，渲染分片上传队列与素材库入口', () => {
    const html = renderToStaticMarkup(
      createElement(
        RuntimeProvider,
        {
          value: {
            runtimeMode: 'server',
            authMode: 'server-session',
            authenticated: true,
            initialized: true,
            onLogout: () => Promise.resolve(),
          },
        },
        createElement(ImportPage, { client: createClientFixture(), onImported: NOOP }),
      ),
    );
    expect(html).not.toContain(messages.import.directoryLabel);
    expect(html).not.toContain('data-psb="import-pick-directory"');
    expect(html).not.toContain(messages.import.scan);
    expect(html).toContain('data-psb="server-upload-page"');
    expect(html).toContain('data-psb="upload-dropzone"');
    expect(html).toContain('data-psb="upload-select-files"');
    expect(html).toContain('data-psb="upload-start"');
    expect(html).toContain('href="#/library"');
    expect(html).toContain('href="#/works"');
  });
});

describe('自托管浏览器分片上传校验与 3 步队列', () => {
  it('validateUploadFile：接受 jpg/jpeg/png/webp/tiff/tif/heic/heif 与 8 种相机 RAW（≤100 MiB），拒绝 gif/svg/avif/超限/空文件', () => {
    expect(validateUploadFile({ name: 'a.jpg', size: 1024, type: 'image/jpeg' })).toEqual({
      ok: true,
      mime: 'image/jpeg',
    });
    expect(validateUploadFile({ name: 'a.TIF', size: 2048, type: '' })).toEqual({
      ok: true,
      mime: 'image/tiff',
    });
    expect(
      validateUploadFile({ name: 'exact.webp', size: MAX_UPLOAD_FILE_BYTES, type: 'image/webp' }),
    ).toEqual({
      ok: true,
      mime: 'image/webp',
    });
    expect(validateUploadFile({ name: 'iphone.heic', size: 4096, type: '' })).toEqual({
      ok: true,
      mime: 'image/heic',
    });
    expect(validateUploadFile({ name: 'apple.HEIF', size: 4096, type: 'image/heif' })).toEqual({
      ok: true,
      mime: 'image/heic',
    });
    expect(validateUploadFile({ name: 'leica.dng', size: 1024, type: '' })).toEqual({
      ok: true,
      mime: 'image/x-adobe-dng',
    });
    expect(validateUploadFile({ name: 'raw.cr2', size: 100, type: '' })).toEqual({
      ok: true,
      mime: 'image/x-canon-cr2',
    });
    expect(validateUploadFile({ name: 'canon.CR3', size: 1024, type: '' })).toEqual({
      ok: true,
      mime: 'image/x-canon-cr3',
    });
    expect(validateUploadFile({ name: 'nikon.nef', size: 1024, type: '' })).toEqual({
      ok: true,
      mime: 'image/x-nikon-nef',
    });
    expect(validateUploadFile({ name: 'sony.arw', size: 1024, type: '' })).toEqual({
      ok: true,
      mime: 'image/x-sony-arw',
    });
    expect(validateUploadFile({ name: 'fuji.raf', size: 1024, type: '' })).toEqual({
      ok: true,
      mime: 'image/x-fuji-raf',
    });
    expect(validateUploadFile({ name: 'om.orf', size: 1024, type: '' })).toEqual({
      ok: true,
      mime: 'image/x-olympus-orf',
    });
    expect(validateUploadFile({ name: 'lumix.rw2', size: 1024, type: '' })).toEqual({
      ok: true,
      mime: 'image/x-panasonic-rw2',
    });

    expect(validateUploadFile({ name: 'anim.gif', size: 100, type: 'image/gif' })).toEqual({
      ok: false,
      reason: 'format',
    });
    expect(validateUploadFile({ name: 'vector.svg', size: 100, type: 'image/svg+xml' })).toEqual({
      ok: false,
      reason: 'format',
    });
    expect(validateUploadFile({ name: 'modern.avif', size: 100, type: 'image/avif' })).toEqual({
      ok: false,
      reason: 'format',
    });
    expect(
      validateUploadFile({ name: 'huge.png', size: MAX_UPLOAD_FILE_BYTES + 1, type: 'image/png' }),
    ).toEqual({
      ok: false,
      reason: 'size-limit',
    });
    expect(validateUploadFile({ name: 'empty.jpg', size: 0, type: 'image/jpeg' })).toEqual({
      ok: false,
      reason: 'empty',
    });
  });

  it('ServerUploadView：<input accept> 放行 HEIC 与 8 种 RAW，JPEG 渲染 <img> 而 HEIC/RAW 渲染格式徽标无破图', () => {
    const file = new Blob(['x'], { type: 'application/octet-stream' }) as File;
    const html = renderToStaticMarkup(
      createElement(ServerUploadView, {
        queue: [
          {
            id: 'q-jpg',
            file,
            fileName: 'sunset.jpg',
            bytes: 4096,
            mime: 'image/jpeg',
            previewUrl: 'blob:https://example.com/jpeg-1',
            status: 'queued',
            uploadedChunks: 0,
            totalChunks: 1,
            retryable: true,
          },
          {
            id: 'q-heic',
            file,
            fileName: 'iphone.heic',
            bytes: 8192,
            mime: 'image/heic',
            previewUrl: null,
            status: 'queued',
            uploadedChunks: 0,
            totalChunks: 1,
            retryable: true,
          },
          {
            id: 'q-cr3',
            file,
            fileName: 'canon.cr3',
            bytes: 16384,
            mime: 'image/x-canon-cr3',
            previewUrl: null,
            status: 'queued',
            uploadedChunks: 0,
            totalChunks: 1,
            retryable: true,
          },
          {
            id: 'q-nef',
            file,
            fileName: 'nikon.nef',
            bytes: 16384,
            mime: 'image/x-nikon-nef',
            previewUrl: 'blob:https://example.com/should-ignore-raw',
            status: 'queued',
            uploadedChunks: 0,
            totalChunks: 1,
            retryable: true,
          },
        ],
        dragging: false,
        uploading: false,
        onDragOverChange: NOOP,
        onAddFiles: NOOP,
        onStartUpload: NOOP,
        onRetryFailed: NOOP,
        onClearDone: NOOP,
        onRemoveItem: NOOP,
      }),
    );

    const acceptMatch = /accept="([^"]+)"/.exec(html);
    expect(acceptMatch).not.toBeNull();
    const acceptList = (acceptMatch?.[1] ?? '').split(',');
    for (const token of [
      '.heic',
      '.heif',
      '.dng',
      '.cr2',
      '.cr3',
      '.nef',
      '.arw',
      '.raf',
      '.orf',
      '.rw2',
      'image/heic',
      'image/heif',
    ]) {
      expect(acceptList).toContain(token);
    }

    expect(html).toContain('<img alt="" src="blob:https://example.com/jpeg-1"/>');
    expect(html.match(/<img\b/g)).toHaveLength(1);
    expect(html).toContain('data-psb="upload-thumb-format-badge"');
    expect(html).toContain('>HEIC</span>');
    expect(html).toContain('>CR3</span>');
    expect(html).toContain('>NEF</span>');
  });

  it('ServerUploadView 渲染队列状态、秒传提示与重试/清空按钮', () => {
    const file = new Blob(['x'], { type: 'image/jpeg' }) as File;
    const html = renderToStaticMarkup(
      createElement(ServerUploadView, {
        queue: [
          {
            id: 'q1',
            file,
            fileName: 'sunset.jpg',
            bytes: 4096,
            mime: 'image/jpeg',
            previewUrl: null,
            status: 'duplicate',
            uploadedChunks: 1,
            totalChunks: 1,
            retryable: false,
          },
          {
            id: 'q2',
            file,
            fileName: 'broken.png',
            bytes: 2048,
            mime: 'image/png',
            previewUrl: null,
            status: 'failed',
            uploadedChunks: 0,
            totalChunks: 1,
            retryable: true,
            error: '网络中断',
          },
        ],
        dragging: false,
        uploading: false,
        onDragOverChange: NOOP,
        onAddFiles: NOOP,
        onStartUpload: NOOP,
        onRetryFailed: NOOP,
        onClearDone: NOOP,
        onRemoveItem: NOOP,
      }),
    );
    expect(html).toContain('sunset.jpg');
    expect(html).toContain(messages.import.uploadDuplicate);
    expect(html).toContain('broken.png');
    expect(html).toContain('网络中断');
    expect(html).toContain('data-psb="upload-retry"');
    expect(html).toContain('data-psb="upload-clear-done"');
  });

  it('uploadSingleFile：SHA-256 秒传去重时直接返回 duplicate，不上传分片也不 commit', async () => {
    const base = createClientFixture();
    let chunkCalls = 0;
    let commitCalls = 0;
    const client = {
      ...base,
      uploadChunk: async (
        uploadId: string,
        index: number,
        chunk: Blob | ArrayBuffer | Uint8Array,
      ) => {
        chunkCalls += 1;
        return base.uploadChunk(uploadId, index, chunk);
      },
      uploadCommit: async (uploadId: string) => {
        commitCalls += 1;
        return base.uploadCommit(uploadId);
      },
    };
    const file = Object.assign(new Blob(['hello']), { name: 'alley.png' });
    const outcome = await uploadSingleFile({
      client,
      file,
      mime: 'image/png',
      // 匹配 client-fixture 里 ASSET_ALLEY 的 sha256
      hashFn: () =>
        Promise.resolve('aa71f0f1e6e4a2d8c3b0a9f8e7d6c5b4a39281706f5e4d3c2b1a0987654321fe'),
    });
    expect(outcome.status).toBe('duplicate');
    expect(chunkCalls).toBe(0);
    expect(commitCalls).toBe(0);
  });

  it('uploadSingleFile：分片并发 ≤3、单分片失败自动重试，commit 绝不传 createWorks: true', async () => {
    const base = createClientFixture();
    const totalBytes = UPLOAD_CHUNK_SIZE * 4 + 512; // 5 个分片
    let inFlight = 0;
    let maxInFlight = 0;
    let chunk2Attempts = 0;
    let commitBody: unknown;

    const client = {
      ...base,
      uploadInit: async (req: Parameters<typeof base.uploadInit>[0]) => {
        const res = await base.uploadInit(req);
        if (res.ok && res.value.status === 'ready') {
          // 即使服务端声明更大并发，客户端也严格限制 ≤3
          return { ok: true as const, value: { ...res.value, maxConcurrency: 6 } };
        }
        return res;
      },
      uploadChunk: async (
        uploadId: string,
        index: number,
        chunk: Blob | ArrayBuffer | Uint8Array,
      ) => {
        inFlight += 1;
        maxInFlight = Math.max(maxInFlight, inFlight);
        await new Promise((resolve) => setTimeout(resolve, 5));
        try {
          if (index === 2 && chunk2Attempts === 0) {
            chunk2Attempts += 1;
            return { ok: false as const, errorKind: 'env' as const };
          }
          if (index === 2) {
            chunk2Attempts += 1;
          }
          return await base.uploadChunk(uploadId, index, chunk);
        } finally {
          inFlight -= 1;
        }
      },
      uploadCommit: async (uploadId: string, req?: Parameters<typeof base.uploadCommit>[1]) => {
        commitBody = req;
        return base.uploadCommit(uploadId, req);
      },
    };

    const file = Object.assign(new Blob([new Uint8Array(totalBytes)]), { name: 'big.jpg' });
    const progressEvents: number[] = [];
    const outcome = await uploadSingleFile({
      client,
      file,
      mime: 'image/jpeg',
      hashFn: () => Promise.resolve(undefined),
      onChunkProgress: (done) => {
        progressEvents.push(done);
      },
    });
    expect(outcome.status).toBe('done');
    expect(maxInFlight).toBeLessThanOrEqual(3);
    expect(chunk2Attempts).toBe(2);
    expect(commitBody).toEqual({});
    expect(progressEvents[progressEvents.length - 1]).toBe(5);
  });

  it('runPostImportWorks 在导入后前端顺序调用 createWork（不碰后端 createWorks）', async () => {
    const baseClient = createClientFixture();
    const createCalls: unknown[] = [];
    const saveCalls: unknown[] = [];
    const trackingClient = {
      ...baseClient,
      createWork: (input: Parameters<typeof baseClient.createWork>[0]) => {
        createCalls.push(input);
        return baseClient.createWork(input);
      },
      saveWork: (id: string, patch: Readonly<Record<string, unknown>>) => {
        saveCalls.push({ id, patch });
        return baseClient.saveWork(id, patch);
      },
    };
    const state = await baseClient.state();
    if (!state.ok) {
      throw new Error('state 失败');
    }
    const assetIds = (state.value.assets ?? []).slice(0, 2).map((a) => a.id);

    const singles = await runPostImportWorks(trackingClient, assetIds, 'create-singles', '');
    expect(singles.createdSingles).toBe(assetIds.length);
    expect(createCalls).toHaveLength(assetIds.length);

    createCalls.length = 0;
    const series = await runPostImportWorks(trackingClient, assetIds, 'create-series', '春季扫街');
    expect(series.createdSeriesId).not.toBeNull();
    expect(series.memberCount).toBe(assetIds.length);
    expect(createCalls).toEqual([{ kind: 'series', members: assetIds, coverAssetId: null }]);
    expect(saveCalls).toEqual([{ id: series.createdSeriesId, patch: { title: '春季扫街' } }]);
  });

  it('ImportView 与 ServerUploadView 在 readOnly 时显示保护横幅', () => {
    const importHtml = renderToStaticMarkup(
      createElement(ImportView, {
        directory: '',
        onDirectoryChange: () => undefined,
        scanning: false,
        onScan: () => undefined,
        payload: null,
        scanError: null,
        selected: [],
        onToggle: () => undefined,
        applying: false,
        onApply: () => undefined,
        applyResult: null,
        applyRequested: null,
        appliedPaths: [],
        applyError: null,
        readOnly: true,
        onPostImportModeChange: () => undefined,
      }),
    );
    expect(importHtml).toContain('data-psb="import-readonly"');
    expect(importHtml).toContain('data-psb="import-post-options"');

    const uploadHtml = renderToStaticMarkup(
      createElement(ServerUploadView, {
        queue: [],
        dragging: false,
        uploading: false,
        readOnly: true,
        onPostImportModeChange: () => undefined,
        onDragOverChange: () => undefined,
        onAddFiles: () => undefined,
        onStartUpload: () => undefined,
        onRetryFailed: () => undefined,
        onClearDone: () => undefined,
        onRemoveItem: () => undefined,
      }),
    );
    expect(uploadHtml).toContain('data-psb="import-readonly"');
    expect(uploadHtml).toContain('data-psb="import-post-options"');
  });
});
