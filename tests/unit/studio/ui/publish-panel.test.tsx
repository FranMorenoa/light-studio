/**
 * 发布面板的三态展示（renderToStaticMarkup，纯 props 驱动，Wave 5 S3）。
 *
 * 覆盖任务书 S3 验收的三种展示：
 * 1. 成功：publishId / buildId / previousPublishId 可读，precheck 绿；
 * 2. 阻塞：发布级检查的阻塞项列表（code + 目标，不拼句子）+ 任务失败 diagnostics；
 * 3. 清单不一致：任务失败 precondition + reason → 专门的可操作提示。
 *
 * 另锁两个纯状态机：事件按 taskId 认领（预览构建的事件不串台）与
 * not-found 归「还没发布过」。容器里的网络副作用归 e2e（S6）。
 */
import { describe, expect, it } from 'vitest';

import { createElement, renderToStaticMarkup } from '../../../../apps/studio/src/ui/testing.js';
import { PublishPanelView } from '../../../../apps/studio/src/ui/features/publish/PublishPanel.js';
import type { PublishPanelViewProps } from '../../../../apps/studio/src/ui/features/publish/PublishPanel.js';
import {
  failureText,
  initialPrecheck,
  initialPublishAction,
  initialRecord,
  precheckFromPayload,
  recordFromResult,
  reducePublishEvent,
} from '../../../../apps/studio/src/ui/features/publish/publish-state.js';
import { zhCNMessages } from '../../../../apps/studio/src/ui/app/messages.js';

const TEXT = zhCNMessages.publish;

const OK_RECORD = {
  publishId: '01JD8Q2W3X4Y5Z6A7B8C9DP001',
  buildId: '01JD8Q2W3X4Y5Z6A7B8C9DB001',
  publishedAt: '2026-10-18T00:00:00.000Z',
  previousPublishId: '01JD8Q2W3X4Y5Z6A7B8C9DP000',
  manifestDigest: 'ab'.repeat(32),
  blocking: [] as readonly { code: string; pageId: string; target: string; decision: string }[],
  excluded: [] as readonly { kind: string; id: string; code: string }[],
};

function viewProps(overrides: Partial<PublishPanelViewProps> = {}): PublishPanelViewProps {
  return {
    buildId: '01JD8Q2W3X4Y5Z6A7B8C9DB001',
    precheck: initialPrecheck,
    action: initialPublishAction,
    record: initialRecord,
    onPublish: () => undefined,
    ...overrides,
  };
}

function html(props: PublishPanelViewProps): string {
  return renderToStaticMarkup(createElement(PublishPanelView, props));
}

describe('S3 成功展示', () => {
  it('记录就绪：publishId / buildId / previousPublishId / 发布时间全部可读', () => {
    const out = html(
      viewProps({
        record: { status: 'ready', record: OK_RECORD },
        action: { status: 'done' },
        precheck: { status: 'ready', errors: 0, warnings: 2, blocking: [] },
      }),
    );
    expect(out).toContain('data-testid="publish-record"');
    expect(out).toContain(OK_RECORD.publishId);
    expect(out).toContain(OK_RECORD.buildId);
    expect(out).toContain(OK_RECORD.previousPublishId);
    expect(out).toContain(TEXT.doneMessage);
    expect(out).toContain(TEXT.precheckOk.replace('{warnings}', '2'));
  });

  it('首次发布：previousPublishId 为空时显示「（首次发布）」', () => {
    const out = html(
      viewProps({
        record: {
          status: 'ready',
          record: { ...OK_RECORD, previousPublishId: null },
        },
      }),
    );
    expect(out).toContain(TEXT.previousNone);
  });

  it('排除与阻塞留档逐件列出（code + 目标，不拼句子）', () => {
    const out = html(
      viewProps({
        record: {
          status: 'ready',
          record: {
            ...OK_RECORD,
            excluded: [{ kind: 'page', id: '01JD8Q2W3X4Y5Z6A7B8C9DP001', code: '' }],
            blocking: [
              {
                code: 'work.series_single_member',
                pageId: '01JD8Q2W3X4Y5Z6A7B8C9DW001',
                target: 'work',
                decision: 'exclude',
              },
            ],
          },
        },
      }),
    );
    expect(out).toContain('data-testid="publish-excluded-list"');
    expect(out).toContain('page:01JD8Q2W3X4Y5Z6A7B8C9DP001');
    expect(out).toContain('data-testid="publish-blocking-archive"');
    expect(out).toContain('work.series_single_member');
  });
});

describe('S3 阻塞展示', () => {
  it('发布级检查有阻塞：阻塞项列表（code + target），按钮可点（重试是合法动作）', () => {
    const out = html(
      viewProps({
        precheck: {
          status: 'ready',
          errors: 1,
          warnings: 0,
          blocking: [{ code: 'media.sha256_mismatch', target: 'asset:01JD8Q2W3X4Y5Z6A7B8C9DA001' }],
        },
        action: { status: 'failed', errorKind: 'diagnostics' },
      }),
    );
    expect(out).toContain('data-testid="publish-blocking-list"');
    expect(out).toContain('media.sha256_mismatch');
    expect(out).toContain('asset:01JD8Q2W3X4Y5Z6A7B8C9DA001');
    expect(out).toContain(TEXT.precheckBlocked.replace('{errors}', '1').replace('{warnings}', '0'));
    expect(out).toContain(TEXT.failures.diagnostics ?? '');
  });

  it('发布被拒后的失败文案：diagnostics 给可操作提示', () => {
    expect(failureText('diagnostics')).toBe(TEXT.failures['diagnostics']);
    expect(failureText('locked')).toBe(TEXT.failures['locked']);
  });
});

describe('S3 清单不一致展示', () => {
  it('precondition + manifest-mismatch → 专门的「重新发布即可」提示', () => {
    const out = html(
      viewProps({
        action: { status: 'failed', errorKind: 'precondition', reason: 'manifest-mismatch' },
      }),
    );
    expect(out).toContain(TEXT.failures['precondition:manifest-mismatch']);
  });

  it('precondition 无 reason（task.done 只带 errorKind）→ 回退通用前置失败文案', () => {
    expect(failureText('precondition')).toBe(TEXT.failures.precondition);
    const out = html(viewProps({ action: { status: 'failed', errorKind: 'precondition' } }));
    expect(out).toContain(TEXT.failures.precondition);
  });
});

describe('publish-state 纯状态机', () => {
  it('事件按 taskId 认领：预览构建的任务不串台', () => {
    const started = initialPublishAction;
    const progressed = reducePublishEvent(started, 'task-A', {
      type: 'task.progress',
      taskId: 'task-B',
      phase: 'write',
      done: 1,
      total: 1,
    });
    expect(progressed).toBe(started);

    const mine = reducePublishEvent(started, 'task-A', {
      type: 'task.progress',
      taskId: 'task-A',
      phase: 'write',
      done: 1,
      total: 1,
    });
    expect(mine).toEqual({ status: 'running', phase: 'write', done: 1, total: 1 });

    const failed = reducePublishEvent(mine, 'task-A', {
      type: 'task.done',
      taskId: 'task-A',
      ok: false,
      errorKind: 'diagnostics',
    });
    expect(failed).toEqual({ status: 'failed', errorKind: 'diagnostics' });
  });

  it('precheckFromPayload：error 计数进 blocking，warning 只计数', () => {
    const state = precheckFromPayload({
      report: {
        diagnostics: [
          {
            code: 'media.sha256_mismatch',
            severity: 'error',
            params: {},
            target: { kind: 'asset', id: 'A1' },
          },
          {
            code: 'work.series_single_member',
            severity: 'warning',
            params: {},
            target: { kind: 'work', id: 'W1' },
          },
        ],
      },
      conclusions: [],
    });
    expect(state.status === 'ready' && state.errors).toBe(1);
    expect(state.status === 'ready' && state.warnings).toBe(1);
    expect(state.status === 'ready' && state.blocking).toEqual([
      { code: 'media.sha256_mismatch', target: 'asset:A1' },
    ]);
  });

  it('recordFromResult：not-found 归 missing（常态），其余 errorKind 归 failed', () => {
    expect(
      recordFromResult({
        ok: false,
        errorKind: 'precondition',
        precondition: { reason: 'not-found' },
      }),
    ).toEqual({
      status: 'missing',
    });
    expect(recordFromResult({ ok: false, errorKind: 'env' })).toEqual({
      status: 'failed',
      errorKind: 'env',
    });
    expect(recordFromResult({ ok: true, value: OK_RECORD })).toEqual({
      status: 'ready',
      record: OK_RECORD,
    });
  });
});
