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
} from '../../../../apps/studio/src/ui/features/import/ImportPage.js';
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

  it('界面不再提供“同时建作品”开关（只导照片）', () => {
    const html = renderView({ payload: scanPayload([candidate()]) });
    expect(html).not.toContain('单图作品');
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
});
