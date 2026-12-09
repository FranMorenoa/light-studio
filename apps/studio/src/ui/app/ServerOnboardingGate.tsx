/**
 * 自托管空目录建站与备份恢复门卫：
 * 供「已完成身份登录，但服务器挂点目录尚未创建或恢复站点（projectInitialized === false）」使用。
 */
import { useId, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactElement } from 'react';
import { FieldGroup, InlineAlert, SurfaceCard } from '@psb/ui-kit';

import { errorKindLabels, messages } from './messages.js';
import {
  formatRestoreProgressLabel,
  resolveBackupRestoreFailureText,
  type StarterTemplateId,
} from './onboarding-helpers.js';
import { StarterTemplatePicker } from './StarterTemplatePicker.js';
import { uploadAndRestoreBackup } from '../data/client.js';
import type { StudioClient } from '../data/client.js';
import type { BackupRestoreProgress } from '../data/types.js';
import { formatBytes } from '../features/import/ImportPage.js';

export interface ServerOnboardingGateProps {
  readonly client: StudioClient;
  readonly onProjectReady: () => void;
  readonly onLogout: () => Promise<void>;
}

type OnboardingTab = 'create' | 'restore';

export function ServerOnboardingGate(props: ServerOnboardingGateProps): ReactElement {
  const text = messages.onboarding;
  const authText = messages.auth;
  const restoreCopy = messages.settings;
  const fileInputId = useId();

  const [tab, setTab] = useState<OnboardingTab>('create');
  const [siteName, setSiteName] = useState(authText.siteNameDefault);
  const [siteAuthor, setSiteAuthor] = useState('');
  const [siteTemplate, setSiteTemplate] = useState<StarterTemplateId>('photography-portfolio');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [progress, setProgress] = useState<BackupRestoreProgress | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const switchTab = (next: OnboardingTab): void => {
    if (submitting) {
      return;
    }
    setTab(next);
    setErrorText(null);
  };

  const handleCreateSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitting) {
      return;
    }
    const trimmedName = siteName.trim();
    if (trimmedName.length === 0) {
      setErrorText(authText.siteNameRequired);
      return;
    }
    setSubmitting(true);
    setErrorText(null);
    const trimmedAuthor = siteAuthor.trim();
    void props.client
      .initServerSite({
        name: trimmedName,
        ...(trimmedAuthor.length > 0 ? { author: trimmedAuthor } : {}),
        siteTemplate,
      })
      .then((result) => {
        setSubmitting(false);
        if (result.ok) {
          props.onProjectReady();
          return;
        }
        const reason = result.precondition?.reason ?? result.reason;
        if (reason === 'project-already-initialized') {
          setErrorText(text.alreadyInitialized);
          return;
        }
        if (reason === 'target-not-empty') {
          setErrorText(text.targetNotEmpty);
          return;
        }
        if (result.errorKind === 'usage' && result.usage?.arg === 'name') {
          setErrorText(authText.siteNameRequired);
          return;
        }
        setErrorText(errorKindLabels[result.errorKind] ?? text.failedFallback);
      })
      .catch(() => {
        setSubmitting(false);
        setErrorText(text.failedFallback);
      });
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const picked = event.target.files?.item(0) ?? null;
    setSelectedFile(picked);
    setErrorText(null);
    setProgress(null);
  };

  const handleRestoreSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (submitting || selectedFile === null) {
      return;
    }
    setSubmitting(true);
    setErrorText(null);
    setProgress(null);
    void uploadAndRestoreBackup(props.client, selectedFile, {
      confirmReplace: false,
      onProgress: (next) => {
        setProgress(next);
      },
    })
      .then((result) => {
        setSubmitting(false);
        if (result.ok) {
          props.onProjectReady();
          return;
        }
        setErrorText(
          resolveBackupRestoreFailureText(result, restoreCopy.restoreErrors, text.failedFallback),
        );
      })
      .catch(() => {
        setSubmitting(false);
        setErrorText(text.failedFallback);
      });
  };

  return (
    <div className="psb-auth-gate" data-psb="server-onboarding-gate">
      <div className="psb-auth-card psb-auth-card--wide">
        <div className="psb-onboarding-top">
          <span className="psb-topbar-server-badge">{messages.topbar.serverBadge}</span>
          <button
            className="psb-button psb-button--subtle psb-button--sm"
            data-psb="onboarding-logout"
            disabled={submitting}
            onClick={() => {
              void props.onLogout();
            }}
            type="button"
          >
            {text.logout}
          </button>
        </div>
        <SurfaceCard title={text.title} description={text.description}>
          <div className="psb-onboarding-body">
            <div className="psb-auth-mode-tabs" role="tablist">
              <button
                aria-selected={tab === 'create'}
                className="psb-button psb-button--secondary psb-mode-tab"
                data-active={tab === 'create' ? 'true' : 'false'}
                data-psb="onboarding-tab-create"
                disabled={submitting}
                onClick={() => {
                  switchTab('create');
                }}
                role="tab"
                type="button"
              >
                {text.tabCreate}
              </button>
              <button
                aria-selected={tab === 'restore'}
                className="psb-button psb-button--secondary psb-mode-tab"
                data-active={tab === 'restore' ? 'true' : 'false'}
                data-psb="onboarding-tab-restore"
                disabled={submitting}
                onClick={() => {
                  switchTab('restore');
                }}
                role="tab"
                type="button"
              >
                {text.tabRestore}
              </button>
            </div>

            {errorText === null ? null : (
              <div data-psb="onboarding-error">
                <InlineAlert tone="danger">{errorText}</InlineAlert>
              </div>
            )}

            {tab === 'create' ? (
              <form className="psb-auth-form" onSubmit={handleCreateSubmit}>
                <div className="psb-auth-two-cols">
                  <FieldGroup
                    htmlFor="psb-onboarding-site-name"
                    label={authText.siteNameLabel}
                    required
                  >
                    <input
                      className="psb-input"
                      data-psb="onboarding-site-name"
                      disabled={submitting}
                      id="psb-onboarding-site-name"
                      onChange={(event) => {
                        setSiteName(event.target.value);
                      }}
                      placeholder={authText.siteNamePlaceholder}
                      type="text"
                      value={siteName}
                    />
                  </FieldGroup>
                  <FieldGroup htmlFor="psb-onboarding-site-author" label={authText.siteAuthorLabel}>
                    <input
                      className="psb-input"
                      data-psb="onboarding-site-author"
                      disabled={submitting}
                      id="psb-onboarding-site-author"
                      onChange={(event) => {
                        setSiteAuthor(event.target.value);
                      }}
                      placeholder={authText.siteAuthorPlaceholder}
                      type="text"
                      value={siteAuthor}
                    />
                  </FieldGroup>
                </div>

                <FieldGroup label={authText.starterTemplateLabel}>
                  <StarterTemplatePicker
                    disabled={submitting}
                    groupId="onboarding-template-picker"
                    onChange={setSiteTemplate}
                    value={siteTemplate}
                  />
                </FieldGroup>

                <button
                  className="psb-button psb-button--primary"
                  data-psb="onboarding-create-submit"
                  disabled={submitting}
                  type="submit"
                >
                  {submitting ? text.creating : text.createSubmit}
                </button>
              </form>
            ) : (
              <form className="psb-auth-form" onSubmit={handleRestoreSubmit}>
                <FieldGroup htmlFor={fileInputId} label={text.restoreFileLabel} required>
                  <div className="psb-restore-picker-row">
                    <label
                      className="psb-button psb-button--secondary psb-file-trigger"
                      htmlFor={fileInputId}
                    >
                      <input
                        accept=".tar.gz,.tgz,application/gzip,application/x-gzip"
                        className="psb-sr-file-input"
                        data-psb="onboarding-restore-file"
                        disabled={submitting}
                        id={fileInputId}
                        onChange={handleFileChange}
                        type="file"
                      />
                      <span>{text.restorePickFile}</span>
                    </label>
                    <span className="psb-restore-filename" data-psb="onboarding-restore-filename">
                      {selectedFile === null
                        ? text.restoreNoFile
                        : `${selectedFile.name} (${formatBytes(selectedFile.size)})`}
                    </span>
                  </div>
                </FieldGroup>

                {progress === null ? null : (
                  <p className="psb-hint" data-psb="onboarding-restore-progress" role="status">
                    {formatRestoreProgressLabel(progress, text)}
                  </p>
                )}

                <button
                  className="psb-button psb-button--primary"
                  data-psb="onboarding-restore-submit"
                  disabled={submitting || selectedFile === null}
                  type="submit"
                >
                  {submitting ? text.restoring : text.restoreSubmit}
                </button>
              </form>
            )}
          </div>
        </SurfaceCard>
      </div>
    </div>
  );
}
