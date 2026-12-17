import type {
  DeployLedgerEntryView,
  DeployOverviewPayload,
  DeployPreflightPayload,
  DeploySyncExecutionResultView,
  DeploySyncPlanPayload,
  DeploySyncPlatformView,
  DeploySyncTargetView,
} from '../../data/types.js';

export interface DeploySyncFormState {
  readonly cfAccountId: string;
  readonly cfProjectName: string;
  readonly cfBranch: string;
  readonly cfEnvironment: 'production' | 'preview';
  readonly cfCustomDomain: string;
  readonly ghOwner: string;
  readonly ghRepo: string;
  readonly ghBranch: string;
  readonly ghPublishDir: '/' | '/docs';
  readonly ghCustomDomain: string;
  readonly ossRegion: string;
  readonly ossBucket: string;
  readonly ossPrefix: string;
  readonly ossCustomDomain: string;
}

export interface DeploySecretInputs {
  readonly cfApiToken: string;
  readonly ghToken: string;
  readonly ossAccessKeyId: string;
  readonly ossAccessKeySecret: string;
}

export function defaultDeploySyncForm(): DeploySyncFormState {
  return {
    cfAccountId: '',
    cfProjectName: '',
    cfBranch: 'main',
    cfEnvironment: 'production',
    cfCustomDomain: '',
    ghOwner: '',
    ghRepo: '',
    ghBranch: 'gh-pages',
    ghPublishDir: '/',
    ghCustomDomain: '',
    ossRegion: 'cn-hongkong',
    ossBucket: '',
    ossPrefix: '',
    ossCustomDomain: '',
  };
}

export function defaultDeploySecretInputs(): DeploySecretInputs {
  return {
    cfApiToken: '',
    ghToken: '',
    ossAccessKeyId: '',
    ossAccessKeySecret: '',
  };
}

export function applyOverviewTargetsToForm(
  targets: DeployOverviewPayload['targets']['targets'],
  base: DeploySyncFormState,
): DeploySyncFormState {
  let next = base;
  const cf = targets['cloudflare-pages'];
  if (cf?.platform === 'cloudflare-pages') {
    next = {
      ...next,
      cfAccountId: cf.accountId,
      cfProjectName: cf.projectName,
      cfBranch: cf.branch,
      cfEnvironment: cf.environment,
      cfCustomDomain: cf.customDomain ?? '',
    };
  }
  const gh = targets['github-pages'];
  if (gh?.platform === 'github-pages') {
    next = {
      ...next,
      ghOwner: gh.owner,
      ghRepo: gh.repo,
      ghBranch: gh.branch,
      ghPublishDir: gh.publishDir,
      ghCustomDomain: gh.customDomain ?? '',
    };
  }
  const oss = targets['alibaba-oss'];
  if (oss?.platform === 'alibaba-oss') {
    next = {
      ...next,
      ossRegion: oss.region,
      ossBucket: oss.bucket,
      ossPrefix: oss.prefix ?? '',
      ossCustomDomain: oss.customDomain ?? '',
    };
  }
  return next;
}

export function targetFromForm(
  platform: DeploySyncPlatformView,
  form: DeploySyncFormState,
): DeploySyncTargetView {
  if (platform === 'cloudflare-pages') {
    const custom = form.cfCustomDomain.trim();
    return {
      platform: 'cloudflare-pages',
      accountId: form.cfAccountId.trim(),
      projectName: form.cfProjectName.trim(),
      branch: form.cfBranch.trim() || 'main',
      environment: form.cfEnvironment,
      ...(custom === '' ? {} : { customDomain: custom }),
    };
  }
  if (platform === 'github-pages') {
    const custom = form.ghCustomDomain.trim();
    return {
      platform: 'github-pages',
      owner: form.ghOwner.trim(),
      repo: form.ghRepo.trim(),
      branch: form.ghBranch.trim() || 'gh-pages',
      publishDir: form.ghPublishDir,
      ...(custom === '' ? {} : { customDomain: custom }),
    };
  }
  const prefix = form.ossPrefix.trim().replace(/^\/+|\/+$/gu, '');
  const custom = form.ossCustomDomain.trim();
  return {
    platform: 'alibaba-oss',
    region: form.ossRegion.trim(),
    bucket: form.ossBucket.trim(),
    ...(prefix === '' ? {} : { prefix }),
    ...(custom === '' ? {} : { customDomain: custom }),
  };
}

export function hasRequiredTargetFields(
  platform: DeploySyncPlatformView,
  form: DeploySyncFormState,
): boolean {
  if (platform === 'cloudflare-pages') {
    return form.cfAccountId.trim() !== '' && form.cfProjectName.trim() !== '';
  }
  if (platform === 'github-pages') {
    return form.ghOwner.trim() !== '' && form.ghRepo.trim() !== '';
  }
  return form.ossRegion.trim() !== '' && form.ossBucket.trim() !== '';
}

export function hasSecretInputForPlatform(
  platform: DeploySyncPlatformView,
  secrets: DeploySecretInputs,
): boolean {
  if (platform === 'cloudflare-pages') return secrets.cfApiToken.trim() !== '';
  if (platform === 'github-pages') return secrets.ghToken.trim() !== '';
  return secrets.ossAccessKeyId.trim() !== '' && secrets.ossAccessKeySecret.trim() !== '';
}

/** 根据项目目录生成纯字母数字的保险箱档案键（浏览器环境零 Node 依赖）。 */
export function vaultProfileKey(
  projectRoot: string | undefined,
  platform: DeploySyncPlatformView,
): string {
  const src = (projectRoot ?? 'default-site').trim().replaceAll('\\', '/').toLowerCase();
  let hash = 0x811c9dc5;
  for (let i = 0; i < src.length; i += 1) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  const hex = (hash >>> 0).toString(16).padStart(8, '0');
  return `site-${hex}:${platform}`;
}

export function formatSyncBytes(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MiB`;
}

export function canRollbackLedgerEntry(
  entry: DeployLedgerEntryView,
  snapshotIds: ReadonlySet<string>,
): { readonly allowed: boolean; readonly reason?: 'snapshot-missing' | 'unsupported' } {
  if (entry.platform === 'cloudflare-pages') {
    return entry.remoteDeploymentId ? { allowed: true } : { allowed: false, reason: 'unsupported' };
  }
  if (entry.platform === 'github-pages') {
    return entry.commitSha ? { allowed: true } : { allowed: false, reason: 'unsupported' };
  }
  if (entry.platform === 'alibaba-oss') {
    if (!entry.snapshotId) return { allowed: false, reason: 'unsupported' };
    return snapshotIds.has(entry.snapshotId)
      ? { allowed: true }
      : { allowed: false, reason: 'snapshot-missing' };
  }
  return { allowed: false, reason: 'unsupported' };
}

export interface DeploySyncViewProps {
  readonly isDesktopAvailable: boolean;
  readonly encryptionAvailable: boolean;
  readonly readOnly: boolean;
  readonly publishRunning: boolean;
  readonly platform: DeploySyncPlatformView;
  readonly form: DeploySyncFormState;
  readonly secrets: DeploySecretInputs;
  readonly vaultMaskedHint: string | null;
  readonly editingSecret: boolean;
  readonly vaultMessage: string | null;
  readonly planning: boolean;
  readonly syncing: boolean;
  readonly syncProgress: Readonly<{
    readonly phase: string;
    readonly done: number;
    readonly total: number;
  }> | null;
  readonly preflight: DeployPreflightPayload | null;
  readonly plan: DeploySyncPlanPayload | null;
  readonly diffConfirmOpen: boolean;
  readonly rollbackTarget: DeployLedgerEntryView | null;
  readonly lastResult: DeploySyncExecutionResultView | null;
  readonly actionError: string | null;
  readonly overview: DeployOverviewPayload | null;
  readonly onSelectPlatform: (platform: DeploySyncPlatformView) => void;
  readonly onChangeForm: (patch: Partial<DeploySyncFormState>) => void;
  readonly onChangeSecrets: (patch: Partial<DeploySecretInputs>) => void;
  readonly onSaveTarget: () => void;
  readonly onSaveSecret: () => void;
  readonly onToggleEditSecret: (editing: boolean) => void;
  readonly onDeleteSecret: () => void;
  readonly onCheckPlan: () => void;
  readonly onOpenDiffConfirm: () => void;
  readonly onCancelDiffConfirm: () => void;
  readonly onConfirmSync: () => void;
  readonly onOpenRollback: (entry: DeployLedgerEntryView) => void;
  readonly onCancelRollback: () => void;
  readonly onConfirmRollback: () => void;
  readonly onClearSnapshots: () => void;
}
