import { useCallback, useEffect, useId, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { ConfirmDialog, InlineAlert } from '@psb/ui-kit';

import { interpolate, useUiLanguage } from '../../app/messages.js';
import type { StudioClient } from '../../data/client.js';
import type {
  DeployLedgerEntryView,
  DeployOverviewPayload,
  DeployPreflightPayload,
  DeploySyncExecutionResultView,
  DeploySyncPlanPayload,
  DeploySyncPlatformView,
} from '../../data/types.js';
import { deploySyncCopy } from './deploy-sync-copy.js';
import {
  applyOverviewTargetsToForm,
  canRollbackLedgerEntry,
  defaultDeploySecretInputs,
  defaultDeploySyncForm,
  formatSyncBytes,
  hasRequiredTargetFields,
  hasSecretInputForPlatform,
  targetFromForm,
  vaultProfileKey,
  type DeploySecretInputs,
  type DeploySyncFormState,
  type DeploySyncViewProps,
} from './deploy-sync-state.js';

function IconCloudSync(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="14"
      stroke="currentColor"
      strokeWidth="1.5"
      viewBox="0 0 16 16"
      width="14"
    >
      <path d="M4.5 12h7.2a2.5 2.5 0 0 0 .3-4.98 3.8 3.8 0 0 0-7.3-1.02A2.8 2.8 0 0 0 4.5 12Z" />
      <path d="M8 10.5V6.8M6.4 8.3 8 6.7l1.6 1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconLockVault(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="13"
      stroke="currentColor"
      strokeWidth="1.5"
      viewBox="0 0 16 16"
      width="13"
    >
      <rect height="6.5" rx="1.2" width="10" x="3" y="7" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

function IconSearchCheck(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="13"
      stroke="currentColor"
      strokeWidth="1.5"
      viewBox="0 0 16 16"
      width="13"
    >
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" strokeLinecap="round" />
    </svg>
  );
}

function IconRollbackArrow(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="13"
      stroke="currentColor"
      strokeWidth="1.5"
      viewBox="0 0 16 16"
      width="13"
    >
      <path d="M3.5 6.5h6.2a3.5 3.5 0 1 1 0 7H6.5" strokeLinecap="round" />
      <path d="M6 4 3.5 6.5 6 9" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function IconTrashBin(): ReactElement {
  return (
    <svg
      aria-hidden="true"
      fill="none"
      height="13"
      stroke="currentColor"
      strokeWidth="1.5"
      viewBox="0 0 16 16"
      width="13"
    >
      <path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 8.5h5.8l.6-8.5" strokeLinecap="round" />
    </svg>
  );
}

export function DeploySyncView(props: DeploySyncViewProps): ReactElement {
  const lang = useUiLanguage();
  const copy = deploySyncCopy(lang);
  const uid = useId();
  const platforms: readonly DeploySyncPlatformView[] = [
    'cloudflare-pages',
    'github-pages',
    'alibaba-oss',
  ];

  const busy = props.readOnly || props.publishRunning || props.syncing || props.planning;
  const targetReady = hasRequiredTargetFields(props.platform, props.form);
  const hasStoredSecret = props.vaultMaskedHint !== null;
  const canRunRemote =
    props.isDesktopAvailable &&
    props.encryptionAvailable &&
    targetReady &&
    hasStoredSecret &&
    !busy;
  const snapshots = props.overview?.snapshots;
  const snapshotIds = new Set((snapshots?.snapshots ?? []).map((s) => s.snapshotId));
  const history = props.overview?.ledger.history ?? [];

  return (
    <section
      aria-label={copy.heading}
      className="pub-step-box pub-sync-box"
      data-psb="deploy-sync-section"
      data-testid="deploy-sync-section"
    >
      <h3 className="pub-step-heading">
        <span aria-hidden="true" className="pub-step-badge">
          4
        </span>
        <span>{copy.heading}</span>
      </h3>

      {!props.isDesktopAvailable ? (
        <InlineAlert tone="info">{copy.desktopOnlyHint}</InlineAlert>
      ) : null}

      {props.isDesktopAvailable && !props.encryptionAvailable ? (
        <InlineAlert tone="warning">{copy.vaultUnavailableWarning}</InlineAlert>
      ) : null}

      {props.readOnly ? <InlineAlert tone="warning">{copy.readOnlyNotice}</InlineAlert> : null}

      <div className="pub-sync-platforms" role="tablist">
        {platforms.map((p) => {
          const active = props.platform === p;
          return (
            <button
              aria-selected={active}
              className={`btn btn-sm pub-sync-tab${active ? ' is-active' : ''}`}
              data-psb={`deploy-platform-${p}`}
              key={p}
              onClick={() => {
                props.onSelectPlatform(p);
              }}
              role="tab"
              type="button"
            >
              <IconCloudSync />
              <span>{copy.platformLabels[p]}</span>
            </button>
          );
        })}
      </div>

      <div className="pub-sync-root-note">
        <p className="pub-muted-note">
          <strong>{copy.rootDirLabel}</strong>：{copy.rootDirHint}
        </p>
      </div>

      <div className="pub-sync-fields">
        {props.platform === 'cloudflare-pages' ? (
          <>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-cf-acc`}>{copy.fields.cfAccountId}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-cf-acc`}
                onChange={(e) => props.onChangeForm({ cfAccountId: e.target.value })}
                placeholder="e.g. 9f2a..."
                type="text"
                value={props.form.cfAccountId}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-cf-proj`}>{copy.fields.cfProjectName}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-cf-proj`}
                onChange={(e) => props.onChangeForm({ cfProjectName: e.target.value })}
                placeholder="light-studio-site"
                type="text"
                value={props.form.cfProjectName}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-cf-branch`}>{copy.fields.cfBranch}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-cf-branch`}
                onChange={(e) => props.onChangeForm({ cfBranch: e.target.value })}
                type="text"
                value={props.form.cfBranch}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-cf-env`}>{copy.fields.cfEnvironment}</label>
              <select
                disabled={props.readOnly || props.syncing}
                id={`${uid}-cf-env`}
                onChange={(e) =>
                  props.onChangeForm({
                    cfEnvironment: e.target.value === 'preview' ? 'preview' : 'production',
                  })
                }
                value={props.form.cfEnvironment}
              >
                <option value="production">{copy.fields.cfEnvProd}</option>
                <option value="preview">{copy.fields.cfEnvPreview}</option>
              </select>
            </div>
            <div className="pub-sync-field pub-sync-field-wide">
              <label htmlFor={`${uid}-cf-dom`}>{copy.fields.customDomainOptional}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-cf-dom`}
                onChange={(e) => props.onChangeForm({ cfCustomDomain: e.target.value })}
                placeholder="photos.example.com"
                type="text"
                value={props.form.cfCustomDomain}
              />
            </div>
          </>
        ) : null}

        {props.platform === 'github-pages' ? (
          <>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-gh-owner`}>{copy.fields.ghOwner}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-gh-owner`}
                onChange={(e) => props.onChangeForm({ ghOwner: e.target.value })}
                type="text"
                value={props.form.ghOwner}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-gh-repo`}>{copy.fields.ghRepo}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-gh-repo`}
                onChange={(e) => props.onChangeForm({ ghRepo: e.target.value })}
                type="text"
                value={props.form.ghRepo}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-gh-branch`}>{copy.fields.ghBranch}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-gh-branch`}
                onChange={(e) => props.onChangeForm({ ghBranch: e.target.value })}
                type="text"
                value={props.form.ghBranch}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-gh-dir`}>{copy.fields.ghPublishDir}</label>
              <select
                disabled={props.readOnly || props.syncing}
                id={`${uid}-gh-dir`}
                onChange={(e) =>
                  props.onChangeForm({
                    ghPublishDir: e.target.value === '/docs' ? '/docs' : '/',
                  })
                }
                value={props.form.ghPublishDir}
              >
                <option value="/">{copy.fields.ghDirRoot}</option>
                <option value="/docs">{copy.fields.ghDirDocs}</option>
              </select>
            </div>
            <div className="pub-sync-field pub-sync-field-wide">
              <label htmlFor={`${uid}-gh-dom`}>{copy.fields.customDomainOptional}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-gh-dom`}
                onChange={(e) => props.onChangeForm({ ghCustomDomain: e.target.value })}
                placeholder="photos.example.com"
                type="text"
                value={props.form.ghCustomDomain}
              />
            </div>
          </>
        ) : null}

        {props.platform === 'alibaba-oss' ? (
          <>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-oss-reg`}>{copy.fields.ossRegion}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-oss-reg`}
                onChange={(e) => props.onChangeForm({ ossRegion: e.target.value })}
                placeholder="cn-hongkong"
                type="text"
                value={props.form.ossRegion}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-oss-bucket`}>{copy.fields.ossBucket}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-oss-bucket`}
                onChange={(e) => props.onChangeForm({ ossBucket: e.target.value })}
                type="text"
                value={props.form.ossBucket}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-oss-prefix`}>{copy.fields.ossPrefix}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-oss-prefix`}
                onChange={(e) => props.onChangeForm({ ossPrefix: e.target.value })}
                type="text"
                value={props.form.ossPrefix}
              />
            </div>
            <div className="pub-sync-field">
              <label htmlFor={`${uid}-oss-dom`}>{copy.fields.ossCustomDomain}</label>
              <input
                disabled={props.readOnly || props.syncing}
                id={`${uid}-oss-dom`}
                onChange={(e) => props.onChangeForm({ ossCustomDomain: e.target.value })}
                placeholder="gallery.example.com"
                type="text"
                value={props.form.ossCustomDomain}
              />
            </div>
          </>
        ) : null}
      </div>

      <div className="pub-step-actions">
        <button
          className="btn btn-sm"
          data-testid="deploy-save-target"
          disabled={props.readOnly || !targetReady || props.syncing}
          onClick={props.onSaveTarget}
          type="button"
        >
          <span>{copy.vault.saveTargetBtn}</span>
        </button>
      </div>

      {props.isDesktopAvailable ? (
        <div className="pub-sync-vault-box" data-testid="deploy-vault-box">
          <div className="pub-sync-vault-head">
            <span className="pub-sync-vault-title">
              <IconLockVault />
              <span>{copy.vault.title}</span>
            </span>
            <span className="pub-muted-note" data-testid="deploy-vault-status">
              {props.vaultMaskedHint !== null
                ? interpolate(copy.vault.savedWithHint, { hint: props.vaultMaskedHint })
                : copy.vault.notSaved}
            </span>
          </div>

          {!hasStoredSecret || props.editingSecret ? (
            <div className="pub-sync-secret-form">
              {props.platform === 'cloudflare-pages' ? (
                <div className="pub-sync-field">
                  <label htmlFor={`${uid}-cf-tok`}>{copy.fields.cfApiToken}</label>
                  <input
                    autoComplete="off"
                    disabled={!props.encryptionAvailable || props.readOnly}
                    id={`${uid}-cf-tok`}
                    onChange={(e) => props.onChangeSecrets({ cfApiToken: e.target.value })}
                    type="password"
                    value={props.secrets.cfApiToken}
                  />
                </div>
              ) : null}
              {props.platform === 'github-pages' ? (
                <div className="pub-sync-field">
                  <label htmlFor={`${uid}-gh-tok`}>{copy.fields.ghToken}</label>
                  <input
                    autoComplete="off"
                    disabled={!props.encryptionAvailable || props.readOnly}
                    id={`${uid}-gh-tok`}
                    onChange={(e) => props.onChangeSecrets({ ghToken: e.target.value })}
                    type="password"
                    value={props.secrets.ghToken}
                  />
                </div>
              ) : null}
              {props.platform === 'alibaba-oss' ? (
                <div className="pub-sync-fields">
                  <div className="pub-sync-field">
                    <label htmlFor={`${uid}-oss-akid`}>{copy.fields.ossAkId}</label>
                    <input
                      autoComplete="off"
                      disabled={!props.encryptionAvailable || props.readOnly}
                      id={`${uid}-oss-akid`}
                      onChange={(e) => props.onChangeSecrets({ ossAccessKeyId: e.target.value })}
                      type="text"
                      value={props.secrets.ossAccessKeyId}
                    />
                  </div>
                  <div className="pub-sync-field">
                    <label htmlFor={`${uid}-oss-aks`}>{copy.fields.ossAkSecret}</label>
                    <input
                      autoComplete="off"
                      disabled={!props.encryptionAvailable || props.readOnly}
                      id={`${uid}-oss-aks`}
                      onChange={(e) =>
                        props.onChangeSecrets({ ossAccessKeySecret: e.target.value })
                      }
                      type="password"
                      value={props.secrets.ossAccessKeySecret}
                    />
                  </div>
                </div>
              ) : null}

              <div className="pub-step-actions">
                <button
                  className="btn btn-sm btn-with-icon"
                  data-testid="deploy-save-secret"
                  disabled={
                    !props.encryptionAvailable ||
                    props.readOnly ||
                    !hasSecretInputForPlatform(props.platform, props.secrets)
                  }
                  onClick={props.onSaveSecret}
                  type="button"
                >
                  <IconLockVault />
                  <span>{copy.vault.saveSecretBtn}</span>
                </button>
                {hasStoredSecret ? (
                  <button
                    className="btn btn-sm"
                    onClick={() => props.onToggleEditSecret(false)}
                    type="button"
                  >
                    <span>{copy.vault.cancelEditBtn}</span>
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="pub-step-actions">
              <button
                className="btn btn-sm"
                disabled={props.readOnly}
                onClick={() => props.onToggleEditSecret(true)}
                type="button"
              >
                <span>{copy.vault.replaceSecretBtn}</span>
              </button>
              <button
                className="btn btn-sm btn-with-icon"
                data-testid="deploy-delete-secret"
                disabled={props.readOnly}
                onClick={props.onDeleteSecret}
                type="button"
              >
                <IconTrashBin />
                <span>{copy.vault.removeSecretBtn}</span>
              </button>
            </div>
          )}

          {props.vaultMessage !== null ? (
            <p className="pub-muted-note" role="status">
              {props.vaultMessage}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="pub-step-actions">
        <button
          className="btn btn-sm btn-with-icon"
          data-testid="deploy-check-plan"
          disabled={!canRunRemote}
          onClick={props.onCheckPlan}
          type="button"
        >
          <IconSearchCheck />
          <span>{props.planning ? copy.actions.checkingPlan : copy.actions.checkPlanBtn}</span>
        </button>

        {props.plan !== null ? (
          <button
            className="btn btn-primary btn-sm btn-with-icon"
            data-testid="deploy-sync-open-confirm"
            disabled={!canRunRemote}
            onClick={props.onOpenDiffConfirm}
            type="button"
          >
            <IconCloudSync />
            <span>{props.syncing ? copy.actions.syncingBtn : copy.actions.syncNowBtn}</span>
          </button>
        ) : null}
      </div>

      {props.syncing && props.syncProgress !== null ? (
        <div className="pub-progress" data-testid="deploy-sync-progress">
          <div className="pub-progress-head">
            <span>{props.syncProgress.phase}</span>
            <span className="num">
              {props.syncProgress.done}/{props.syncProgress.total}
            </span>
          </div>
          <progress
            max={Math.max(1, props.syncProgress.total)}
            value={Math.min(props.syncProgress.done, Math.max(1, props.syncProgress.total))}
          />
        </div>
      ) : null}

      {props.actionError !== null ? (
        <InlineAlert tone="danger">{props.actionError}</InlineAlert>
      ) : null}

      {props.preflight !== null && props.preflight.notices.length > 0 ? (
        <div className="pub-sync-notices" data-testid="deploy-preflight-notices">
          {props.preflight.notices.map((n, idx) => (
            <InlineAlert
              key={`${n.code}-${String(idx)}`}
              tone={
                n.severity === 'error' ? 'danger' : n.severity === 'warning' ? 'warning' : 'info'
              }
            >
              {n.message}
            </InlineAlert>
          ))}
        </div>
      ) : null}

      {props.plan !== null ? (
        <div className="pub-export-check" data-testid="deploy-plan-summary">
          <p>
            {interpolate(copy.diffDialog.summaryCounts, {
              added: props.plan.diff.added.length,
              updated: props.plan.diff.updated.length,
              deleted: props.plan.diff.deleted.length,
              unchanged: props.plan.diff.unchangedCount,
            })}
          </p>
          <p className="pub-muted-note">{copy.diffDialog.safeDeleteNote}</p>
        </div>
      ) : null}

      {props.lastResult !== null ? (
        props.lastResult.ok ? (
          <div className="pub-success-box" data-testid="deploy-sync-success">
            <p className="pub-success-title">{copy.result.syncOk}</p>
            <p className="pub-muted-note">
              {interpolate(copy.result.syncSummary, {
                uploaded: props.lastResult.uploadedCount,
                deleted: props.lastResult.deletedCount,
              })}
            </p>
            {props.lastResult.url !== undefined ? (
              <p>
                <a href={props.lastResult.url} rel="noreferrer" target="_blank">
                  {props.lastResult.url}
                </a>
              </p>
            ) : null}
          </div>
        ) : (
          <InlineAlert tone="danger">{props.lastResult.error ?? '同步失败'}</InlineAlert>
        )
      ) : null}

      <div className="pub-sync-history" data-testid="deploy-sync-history">
        <div className="pub-rollback-head">
          <h4 className="pub-rollback-title">{copy.history.title}</h4>
          {snapshots !== undefined && snapshots.snapshots.length > 0 ? (
            <button
              className="btn btn-sm btn-with-icon"
              data-testid="deploy-clear-snapshots"
              disabled={props.readOnly || props.syncing}
              onClick={props.onClearSnapshots}
              type="button"
            >
              <IconTrashBin />
              <span>{copy.actions.clearSnapshotsBtn}</span>
            </button>
          ) : null}
        </div>

        {snapshots !== undefined && snapshots.snapshots.length > 0 ? (
          <p className="pub-muted-note num">
            {interpolate(copy.history.snapshotsNote, {
              count: snapshots.snapshots.length,
              size: formatSyncBytes(snapshots.totalBytes),
            })}
          </p>
        ) : null}

        {history.length === 0 ? (
          <p className="pub-muted-note">{copy.history.empty}</p>
        ) : (
          <ul className="psb-rollback-releases">
            {history.map((entry) => {
              const rbCheck = canRollbackLedgerEntry(entry, snapshotIds);
              const canRollback =
                rbCheck.allowed && !busy && props.isDesktopAvailable && hasStoredSecret;
              return (
                <li className="pub-release-row" key={entry.id}>
                  <div className="pub-release-meta">
                    <span className="pub-release-time">
                      {entry.publishedAt.slice(0, 19).replace('T', ' ')}
                    </span>
                    <a href={entry.url} rel="noreferrer" target="_blank">
                      {entry.url}
                    </a>
                    <span className="pub-muted-note">
                      {entry.platform} · {copy.history.verifyLabels[entry.verifyStatus]}
                      {rbCheck.reason === 'snapshot-missing'
                        ? ` · ${copy.actions.snapshotMissingTip}`
                        : ''}
                    </span>
                  </div>
                  <button
                    className="btn btn-sm btn-with-icon"
                    data-testid={`deploy-rollback-${entry.id}`}
                    disabled={!canRollback}
                    onClick={() => props.onOpenRollback(entry)}
                    type="button"
                  >
                    <IconRollbackArrow />
                    <span>{copy.actions.rollbackBtn}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <ConfirmDialog
        cancelLabel={copy.diffDialog.cancelBtn}
        confirmLabel={copy.diffDialog.confirmBtn}
        message={
          props.plan === null
            ? ''
            : interpolate(copy.diffDialog.summaryCounts, {
                added: props.plan.diff.added.length,
                updated: props.plan.diff.updated.length,
                deleted: props.plan.diff.deleted.length,
                unchanged: props.plan.diff.unchangedCount,
              })
        }
        onCancel={props.onCancelDiffConfirm}
        onConfirm={props.onConfirmSync}
        open={props.diffConfirmOpen}
        title={copy.diffDialog.title}
      >
        <div className="pub-confirm">
          {props.plan?.resolvedUrl !== undefined ? (
            <p>
              <strong>{copy.diffDialog.targetUrlLabel}</strong>：
              <code>{props.plan.resolvedUrl}</code>
            </p>
          ) : null}
          {props.plan !== null && !props.plan.managedManifestFound ? (
            <InlineAlert tone="info">{copy.diffDialog.firstManifestNote}</InlineAlert>
          ) : null}
          <InlineAlert tone="info">{copy.diffDialog.safeDeleteNote}</InlineAlert>
        </div>
      </ConfirmDialog>

      <ConfirmDialog
        cancelLabel={copy.rollbackDialog.cancelBtn}
        confirmLabel={copy.rollbackDialog.confirmBtn}
        message={copy.rollbackDialog.message}
        onCancel={props.onCancelRollback}
        onConfirm={props.onConfirmRollback}
        open={props.rollbackTarget !== null}
        title={copy.rollbackDialog.title}
      />
    </section>
  );
}

export function DeploySyncSection(props: {
  readonly client: StudioClient;
  readonly isServerMode: boolean;
  readonly projectRoot?: string;
  readonly readOnly: boolean;
  readonly publishRunning: boolean;
}): ReactElement | null {
  const lang = useUiLanguage();
  const copy = deploySyncCopy(lang);
  const desktop = typeof window !== 'undefined' ? window.psbDesktop : undefined;
  const isDesktopAvailable = desktop?.deployVaultStatus !== undefined;

  const [platform, setPlatform] = useState<DeploySyncPlatformView>('cloudflare-pages');
  const [form, setForm] = useState<DeploySyncFormState>(defaultDeploySyncForm);
  const [secrets, setSecrets] = useState<DeploySecretInputs>(defaultDeploySecretInputs);
  const [encryptionAvailable, setEncryptionAvailable] = useState(true);
  const [vaultProfiles, setVaultProfiles] = useState<
    Readonly<Record<string, { readonly maskedHint: string }>>
  >({});
  const [editingSecret, setEditingSecret] = useState(false);
  const [vaultMessage, setVaultMessage] = useState<string | null>(null);
  const [overview, setOverview] = useState<DeployOverviewPayload | null>(null);
  const [planning, setPlanning] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncProgress, setSyncProgress] = useState<{
    readonly phase: string;
    readonly done: number;
    readonly total: number;
  } | null>(null);
  const [preflight, setPreflight] = useState<DeployPreflightPayload | null>(null);
  const [plan, setPlan] = useState<DeploySyncPlanPayload | null>(null);
  const [diffConfirmOpen, setDiffConfirmOpen] = useState(false);
  const [rollbackTarget, setRollbackTarget] = useState<DeployLedgerEntryView | null>(null);
  const [lastResult, setLastResult] = useState<DeploySyncExecutionResultView | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const activeTaskIdRef = useRef<string | null>(null);

  const profileKey = vaultProfileKey(props.projectRoot, platform);
  const vaultMaskedHint = vaultProfiles[profileKey]?.maskedHint ?? null;

  const refreshOverview = useCallback((): void => {
    if (props.isServerMode) return;
    void props.client.deployOverview().then((res) => {
      if (res.ok) {
        setOverview(res.value);
        setForm((prev) => applyOverviewTargetsToForm(res.value.targets.targets, prev));
      }
    });
  }, [props.client, props.isServerMode]);

  const refreshVault = useCallback((): void => {
    if (desktop?.deployVaultStatus === undefined) return;
    void desktop.deployVaultStatus().then((status) => {
      setEncryptionAvailable(status.encryptionAvailable);
      const map: Record<string, { readonly maskedHint: string }> = {};
      for (const [k, v] of Object.entries(status.profiles)) {
        map[k] = { maskedHint: v.maskedHint };
      }
      setVaultProfiles(map);
    });
  }, [desktop]);

  useEffect(() => {
    refreshOverview();
    refreshVault();
  }, [refreshOverview, refreshVault]);

  const pollUntilTaskDone = useCallback(
    (taskId: string): void => {
      void props.client.deployTaskStatus(taskId).then((res) => {
        if (!res.ok) return;
        const val = res.value;
        if (val.status === 'done') {
          activeTaskIdRef.current = null;
          setSyncing(false);
          setSyncProgress(null);
          setLastResult(val.result);
          refreshOverview();
        }
      });
    },
    [props.client, refreshOverview],
  );

  useEffect(
    () =>
      props.client.subscribe((event) => {
        const currentId = activeTaskIdRef.current;
        if (currentId === null) return;
        if (event.type === 'task.progress' && event.taskId === currentId) {
          setSyncProgress({ phase: event.phase, done: event.done, total: event.total });
        } else if (event.type === 'task.done' && event.taskId === currentId) {
          pollUntilTaskDone(currentId);
        }
      }),
    [pollUntilTaskDone, props.client],
  );

  if (props.isServerMode) {
    return null;
  }

  const handleSaveTarget = (): void => {
    setActionError(null);
    void props.client.saveDeployTarget(targetFromForm(platform, form)).then((res) => {
      if (res.ok) {
        setOverview((prev) => (prev === null ? prev : { ...prev, targets: res.value.targets }));
      } else {
        setActionError('保存平台配置失败，请检查输入是否包含敏感文本。');
      }
    });
  };

  const handleSaveSecret = (): void => {
    if (desktop?.deployVaultSave === undefined) return;
    setVaultMessage(null);
    const creds: Record<string, string> =
      platform === 'cloudflare-pages'
        ? { apiToken: secrets.cfApiToken.trim() }
        : platform === 'github-pages'
          ? { token: secrets.ghToken.trim() }
          : {
              accessKeyId: secrets.ossAccessKeyId.trim(),
              accessKeySecret: secrets.ossAccessKeySecret.trim(),
            };
    void desktop.deployVaultSave({ profileKey, platform, credentials: creds }).then((res) => {
      if (res.ok) {
        setSecrets(defaultDeploySecretInputs);
        setEditingSecret(false);
        setVaultMessage(copy.vault.savedOk);
        refreshVault();
      } else {
        setVaultMessage(`保存凭证失败（${res.reason}）`);
      }
    });
  };

  const handleDeleteSecret = (): void => {
    if (desktop?.deployVaultDelete === undefined) return;
    void desktop.deployVaultDelete(profileKey).then(() => {
      setVaultMessage(null);
      setEditingSecret(false);
      refreshVault();
    });
  };

  const runViaDesktopVault = async (
    action: 'preflight' | 'plan' | 'sync' | 'rollback',
    extraPayload: Record<string, unknown> = {},
  ): Promise<{ readonly ok: boolean; readonly value?: unknown; readonly errorKind?: string }> => {
    if (desktop?.deployRunWithSecret === undefined) {
      return { ok: false, errorKind: 'precondition' };
    }
    const target = targetFromForm(platform, form);
    await props.client.saveDeployTarget(target);
    return (await desktop.deployRunWithSecret({
      action,
      profileKey,
      payload: { target, ...extraPayload },
    })) as { readonly ok: boolean; readonly value?: unknown; readonly errorKind?: string };
  };

  const handleCheckPlan = (): void => {
    setPlanning(true);
    setActionError(null);
    setLastResult(null);
    void (async () => {
      try {
        const pre = await runViaDesktopVault('preflight');
        if (pre.ok && pre.value !== undefined) {
          setPreflight(pre.value as DeployPreflightPayload);
        }
        const planRes = await runViaDesktopVault('plan');
        if (planRes.ok && planRes.value !== undefined) {
          setPlan(planRes.value as DeploySyncPlanPayload);
        } else {
          setPlan(null);
          setActionError('核对平台权限或计算变动清单失败，请确认账号权限与参数配置。');
        }
      } catch {
        setActionError('核对平台变动时发生通信错误。');
      } finally {
        setPlanning(false);
      }
    })();
  };

  const handleConfirmSync = (): void => {
    setDiffConfirmOpen(false);
    setSyncing(true);
    setActionError(null);
    setLastResult(null);
    setSyncProgress({ phase: 'queued', done: 0, total: 1 });
    void (async () => {
      const res = await runViaDesktopVault('sync');
      if (res.ok && typeof res.value === 'object' && res.value !== null) {
        const taskId = (res.value as { readonly taskId?: string }).taskId;
        if (typeof taskId === 'string') {
          activeTaskIdRef.current = taskId;
          window.setTimeout(() => {
            if (activeTaskIdRef.current === taskId) {
              pollUntilTaskDone(taskId);
            }
          }, 800);
          return;
        }
      }
      setSyncing(false);
      setSyncProgress(null);
      setActionError('发起同步任务失败，请确认构建与发布队列空闲后重试。');
    })();
  };

  const handleConfirmRollback = (): void => {
    const entry = rollbackTarget;
    setRollbackTarget(null);
    if (entry === null) return;
    setSyncing(true);
    setActionError(null);
    setLastResult(null);
    setSyncProgress({ phase: 'queued', done: 0, total: 1 });
    void (async () => {
      const target = targetFromForm(entry.platform as DeploySyncPlatformView, form);
      const rbKey = vaultProfileKey(props.projectRoot, entry.platform as DeploySyncPlatformView);
      if (desktop?.deployRunWithSecret === undefined) {
        setSyncing(false);
        return;
      }
      const res = (await desktop.deployRunWithSecret({
        action: 'rollback',
        profileKey: rbKey,
        payload: {
          target,
          ...(entry.remoteDeploymentId === undefined
            ? {}
            : { remoteDeploymentId: entry.remoteDeploymentId }),
          ...(entry.commitSha === undefined ? {} : { commitSha: entry.commitSha }),
          ...(entry.snapshotId === undefined ? {} : { snapshotId: entry.snapshotId }),
        },
      })) as { readonly ok: boolean; readonly value?: { readonly taskId?: string } };
      if (res.ok && typeof res.value?.taskId === 'string') {
        activeTaskIdRef.current = res.value.taskId;
        const tid = res.value.taskId;
        window.setTimeout(() => {
          if (activeTaskIdRef.current === tid) {
            pollUntilTaskDone(tid);
          }
        }, 800);
        return;
      }
      setSyncing(false);
      setSyncProgress(null);
      setActionError('发起退回历史版本失败，请确认对应平台凭证已保存。');
    })();
  };

  const handleClearSnapshots = (): void => {
    void props.client.clearDeploySnapshots().then((res) => {
      if (res.ok) {
        refreshOverview();
      }
    });
  };

  return (
    <DeploySyncView
      actionError={actionError}
      diffConfirmOpen={diffConfirmOpen}
      editingSecret={editingSecret}
      encryptionAvailable={encryptionAvailable}
      form={form}
      isDesktopAvailable={isDesktopAvailable}
      lastResult={lastResult}
      onCancelDiffConfirm={() => setDiffConfirmOpen(false)}
      onCancelRollback={() => setRollbackTarget(null)}
      onChangeForm={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
      onChangeSecrets={(patch) => setSecrets((prev) => ({ ...prev, ...patch }))}
      onCheckPlan={handleCheckPlan}
      onClearSnapshots={handleClearSnapshots}
      onConfirmRollback={handleConfirmRollback}
      onConfirmSync={handleConfirmSync}
      onDeleteSecret={handleDeleteSecret}
      onOpenDiffConfirm={() => setDiffConfirmOpen(true)}
      onOpenRollback={(entry) => setRollbackTarget(entry)}
      onSaveSecret={handleSaveSecret}
      onSaveTarget={handleSaveTarget}
      onSelectPlatform={(next) => {
        setPlatform(next);
        setPlan(null);
        setPreflight(null);
        setEditingSecret(false);
        setVaultMessage(null);
        setActionError(null);
      }}
      onToggleEditSecret={setEditingSecret}
      overview={overview}
      plan={plan}
      planning={planning}
      platform={platform}
      preflight={preflight}
      publishRunning={props.publishRunning}
      readOnly={props.readOnly}
      rollbackTarget={rollbackTarget}
      secrets={secrets}
      syncProgress={syncProgress}
      syncing={syncing}
      vaultMaskedHint={vaultMaskedHint}
      vaultMessage={vaultMessage}
    />
  );
}
