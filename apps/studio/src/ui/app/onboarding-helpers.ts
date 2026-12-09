/**
 * 自托管空目录建站与备份恢复的纯函数共享辅助（避免 .tsx 组件导出非组件常量触发 HMR 警告）。
 */
import { errorKindLabels, interpolate } from './messages.js';
import type { ApiFailure, BackupRestoreProgress } from '../data/types.js';

export const STARTER_TEMPLATE_IDS = [
  'photography-portfolio',
  'swiss-editorial-portfolio',
  'soft-minimal-gallery',
  'darkroom-narrative',
  'swiss-exhibition-chronicle',
  'soft-minimal-monograph',
  'blank',
] as const;

export type StarterTemplateId = (typeof STARTER_TEMPLATE_IDS)[number];

export function resolveBackupRestoreFailureText(
  failure: ApiFailure,
  restoreErrors: Readonly<Record<string, string>>,
  fallback: string,
): string {
  const reason = failure.precondition?.reason ?? failure.reason;
  if (reason !== undefined && reason in restoreErrors) {
    return restoreErrors[reason] ?? fallback;
  }
  if (failure.errorKind === 'locked') {
    return restoreErrors['locked'] ?? fallback;
  }
  if (failure.errorKind === 'usage' && failure.usage?.arg !== undefined) {
    return `${errorKindLabels[failure.errorKind]}（${failure.usage.arg}）`;
  }
  return errorKindLabels[failure.errorKind] ?? fallback;
}

export function formatRestoreProgressLabel(
  progress: BackupRestoreProgress,
  copy: {
    readonly restoreHashing: string;
    readonly restoreUploading: string;
    readonly restoreCommitting: string;
  },
): string {
  if (progress.phase === 'hashing') {
    return copy.restoreHashing;
  }
  if (progress.phase === 'uploading') {
    return interpolate(copy.restoreUploading, {
      done: progress.uploadedChunks,
      total: progress.totalChunks,
    });
  }
  return copy.restoreCommitting;
}
