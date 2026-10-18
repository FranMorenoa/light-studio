/**
 * 导入页（features/import/ImportPage）的展示断言（renderToStaticMarkup，纯 props）。
 *
 * 与 pages.test.ts 同一条约定：不引 testing-library，事件交互留给 e2e；这里断言
 * 结构（表格/输入/按钮的禁用态）与文案常量。容器用 mock client 冒烟，视图用
 * 手工 props 覆盖空态、候选、结果与错误四个分支。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { errorKindLabels, messages } from '../../../../apps/studio/src/ui/app/messages.js';
import {
  ImportPage,
  ImportView,
} from '../../../../apps/studio/src/ui/features/import/ImportPage.js';
import { createMockClient } from '../../../../apps/studio/src/ui/data/mock.js';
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

function renderView(overrides: {
  payload?: ImportScanPayload | null;
  selected?: string[];
  applying?: boolean;
  applyResult?: ImportApplyPayload | null;
  scanError?: ErrorKind | null;
  applyError?: ErrorKind | null;
}): string {
  return renderToStaticMarkup(
    createElement(ImportView, {
      directory: PHOTO_DIR,
      onDirectoryChange: NOOP,
      scanning: false,
      onScan: NOOP,
      payload: overrides.payload ?? null,
      scanError: overrides.scanError ?? null,
      selected: overrides.selected ?? [],
      onToggle: NOOP,
      createWorks: true,
      onCreateWorksChange: NOOP,
      applying: overrides.applying ?? false,
      onApply: NOOP,
      applyResult: overrides.applyResult ?? null,
      applyError: overrides.applyError ?? null,
    }),
  );
}

describe('ImportView（空态）', () => {
  it('标题、目录输入与扫描按钮齐全；目录非空时扫描按钮可点', () => {
    const html = renderView({});
    expect(html).toContain(messages.import.heading);
    expect(html).toContain(messages.import.directoryLabel);
    expect(html).toContain(messages.import.scan);
    expect(html).not.toContain('disabled=""');
  });

  it('扫描过但目录里没有可导入的照片 → 空态', () => {
    const html = renderView({ payload: scanPayload([]) });
    expect(html).toContain(messages.import.emptyTitle);
    expect(html).toContain(messages.import.emptyDescription);
  });
});

describe('ImportView（候选表）', () => {
  it('候选行显示文件名、尺寸与大小；重复行带「与已有素材相同」', () => {
    const html = renderView({
      payload: scanPayload([
        candidate(),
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
    expect(html).toContain(messages.import.duplicateMark);
    expect(html).toContain(messages.import.columns.fileName);
    expect(html).toContain(messages.import.columns.duplicate);
  });

  it('扫描摘要与已选计数按 {count}/{total} 插值', () => {
    const html = renderView({
      payload: { directory: PHOTO_DIR, candidates: [candidate()], total: 5 },
      selected: [`${PHOTO_DIR}/IMG_0001.png`],
    });
    expect(html).toContain('共 5 个图片文件，可导入 1 张');
    expect(html).toContain('已选 1 张');
  });

  it('未勾选时导入按钮禁用；勾选后可用， applying 时显示进行中文案', () => {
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
  });
});

describe('ImportView（结果与错误）', () => {
  it('应用结果：完成文案 + 跳过原因逐行列出', () => {
    const html = renderView({
      applyResult: {
        imported: [
          {
            assetId: '01JD8Q2W3X4Y5Z6A7B8C9DBA01',
            sha256: 'b'.repeat(64),
            originalPath: 'assets/originals/' + 'b'.repeat(64) + '.png',
            workId: null,
          },
        ],
        skipped: [{ path: `${PHOTO_DIR}/IMG_0002.png`, reason: 'duplicate' }],
      },
    });
    expect(html).toContain('导入完成：新增 1 张，跳过 1 张。');
    expect(html).toContain(messages.import.skippedHeading);
    expect(html).toContain('IMG_0002.png');
    expect(html).toContain(messages.import.skipReasons.duplicate);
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

describe('ImportPage（容器冒烟）', () => {
  it('mock client 下渲染出目录输入、扫描按钮与目录占位文案', () => {
    const html = renderToStaticMarkup(
      createElement(ImportPage, { client: createMockClient(), onImported: NOOP }),
    );
    expect(html).toContain(messages.import.directoryLabel);
    expect(html).toContain(messages.import.scan);
    expect(html).toContain(messages.import.directoryPlaceholder);
  });
});
