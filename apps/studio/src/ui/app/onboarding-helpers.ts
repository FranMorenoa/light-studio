/**
 * 自托管空目录建站与备份恢复的纯函数共享辅助（避免 .tsx 组件导出非组件常量触发 HMR 警告）。
 */
import { errorKindLabels, interpolate, pickText } from './messages.js';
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
    const wrapped = pickText({
      'zh-CN': `（${failure.usage.arg}）`,
      'zh-TW': `（${failure.usage.arg}）`,
      en: ` (${failure.usage.arg})`,
      ja: `（${failure.usage.arg}）`,
    });
    return `${errorKindLabels[failure.errorKind]}${wrapped}`;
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

const STUDIO_THEME_STORAGE_KEY = 'psb.studio.theme';

export type OnboardingTheme = 'dark' | 'light';

export function readOnboardingTheme(): OnboardingTheme {
  if (typeof window === 'undefined') {
    return 'dark';
  }
  try {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'light' || attr === 'dark') {
      return attr;
    }
    return window.localStorage.getItem(STUDIO_THEME_STORAGE_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyOnboardingTheme(theme: OnboardingTheme): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STUDIO_THEME_STORAGE_KEY, theme);
  } catch {
    // ignore storage failures in private browsing
  }
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme);
    const containers = document.querySelectorAll('.psb-theme');
    for (const node of containers) {
      node.setAttribute('data-theme', theme);
    }
  }
}

export function getRestoreProgressPercent(progress: BackupRestoreProgress | null): number {
  if (progress === null) {
    return 0;
  }
  if (progress.phase === 'hashing') {
    return 12;
  }
  if (progress.phase === 'uploading') {
    const ratio = progress.totalChunks > 0 ? progress.uploadedChunks / progress.totalChunks : 0;
    return Math.min(90, Math.max(15, Math.round(15 + ratio * 75)));
  }
  return 96;
}

export type AuthGateAlert =
  | Readonly<{ kind: 'https' }>
  | Readonly<{ kind: 'session' }>
  | Readonly<{ kind: 'error'; text: string }>
  | null;

export interface AuthNoticeState {
  readonly lockSeconds: number;
  readonly alert: AuthGateAlert;
}

/**
 * 锁定倒计时每秒步进状态机：当 `lockSeconds` 从 `1` 归零（`1 -> 0`）时，
 * 同步清空错误与锁定提示态（`alert: null`），恢复可重新输入提交。
 */
export function stepAuthLockTick(current: AuthNoticeState): AuthNoticeState {
  if (current.lockSeconds <= 0) {
    return current;
  }
  if (current.lockSeconds <= 1) {
    return { lockSeconds: 0, alert: null };
  }
  return { lockSeconds: current.lockSeconds - 1, alert: null };
}
