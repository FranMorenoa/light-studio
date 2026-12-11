import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { SurfaceCard } from '@psb/ui-kit';
import type { MigrationInspection, MigrationInspectionEntry } from '@psb/project-io';
import { pickText, useUiLanguage, type Locale } from '../../app/messages.js';
import type { StudioClient } from '../../data/client.js';
import { useRuntimeContext } from '../../data/runtime-context.js';
import type { SiteView } from '../../data/types.js';
import { blockText } from '../page-editor/block-editor-messages.js';

const BLACK_GOLD_STYLE_LABEL: Readonly<Record<Locale, string>> = {
  'zh-CN': '黑金',
  'zh-TW': '黑金',
  en: 'Black & Gold',
  ja: 'ブラック＆ゴールド',
};

/** 恢复入口关心的非 complete、已收尾现场（ADR-0079 / Q07-A）。 */
function recoveryTargets(inspection: MigrationInspection): readonly MigrationInspectionEntry[] {
  return inspection.migrations.filter(
    (entry) => entry.verdict !== 'complete' && entry.verdict !== 'settled',
  );
}

export function BlocksStyleCard(props: {
  readonly site: SiteView;
  readonly schemaVersion?: number;
  readonly client: StudioClient;
  readonly onMigrated?: () => void;
  readonly flat?: boolean;
  readonly readOnly?: boolean;
}): ReactElement {
  const lang = useUiLanguage();
  const text = blockText(lang);
  const { runtimeMode } = useRuntimeContext();
  const isServer = runtimeMode === 'server';
  const isLegacyV1 =
    props.schemaVersion !== undefined
      ? props.schemaVersion === 1
      : props.site.styleFamily == null && props.site.preset !== undefined;
  const [plan, setPlan] = useState<{ id: string; pages: number; modules: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scene, setScene] = useState<MigrationInspection | null>(null);
  const [recoverError, setRecoverError] = useState(false);

  // 打开板块与风格入口时只读检测一次（仅桌面端；server 模式禁用 /api/migration/*）。
  useEffect(() => {
    if (isServer) {
      return;
    }
    let cancelled = false;
    void props.client
      .migrationInspect()
      .then((result) => {
        if (!cancelled && result.ok) setScene(result.value);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isServer]);

  const targets = isServer || scene === null ? [] : recoveryTargets(scene);

  const refreshScene = () => {
    if (isServer) {
      return;
    }
    void props.client
      .migrationInspect()
      .then((result) => {
        if (result.ok) setScene(result.value);
      })
      .catch(() => {});
  };

  const recover = (migrationId: string) => {
    if (isServer) {
      return;
    }
    setBusy(true);
    setRecoverError(false);
    void props.client
      .recoverMigration(migrationId)
      .then((result) => {
        if (!result.ok) setRecoverError(true);
        refreshScene();
        if (result.ok && result.value.status === 'already-committed') props.onMigrated?.();
      })
      .catch(() => setRecoverError(true))
      .finally(() => setBusy(false));
  };

  const body = (
    <>
      <div className="psb-style-family-card">
        <p className="psb-style-family-value">
          {props.site.styleFamily?.id === 'black-gold'
            ? pickText(BLACK_GOLD_STYLE_LABEL, lang)
            : (props.site.styleFamily?.id ??
              (isLegacyV1 ? (props.site.preset ?? text.unknown) : text.noDefaultStyleFamily))}
        </p>
        <div className="psb-style-family-actions">
          <a className="psb-button psb-button--secondary psb-button--sm" href="#/pages">
            {text.openPages}
          </a>
        </div>
      </div>
      {!isServer && isLegacyV1 ? (
        <div className="psb-style-migration-box">
          <p className="psb-hint">{text.upgradeHint}</p>
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            type="button"
            disabled={busy || props.readOnly === true}
            onClick={() => {
              setBusy(true);
              setFailed(false);
              void props.client
                .migrationPlan()
                .then((result) => {
                  if (result.ok && result.value.status === 'planned')
                    setPlan({
                      id: result.value.planId,
                      pages: result.value.summary.pageCount,
                      modules: result.value.summary.moduleCount,
                    });
                  else setFailed(!result.ok);
                })
                .catch(() => setFailed(true))
                .finally(() => setBusy(false));
            }}
          >
            {text.upgrade}
          </button>
        </div>
      ) : null}
      {!isServer && plan !== null ? (
        <div className="psb-style-migration-box" role="group" aria-label={text.confirmUpgrade}>
          <p>
            {text.page} {plan.pages} · {text.blocks} {plan.modules}
          </p>
          <p className="psb-hint">{text.upgradeHint}</p>
          <div className="psb-style-migration-actions">
            <button
              className="psb-button psb-button--primary psb-button--sm"
              type="button"
              disabled={busy || props.readOnly === true}
              onClick={() => {
                setBusy(true);
                setFailed(false);
                void props.client
                  .applyMigration(plan.id)
                  .then((result) => {
                    if (result.ok) {
                      setPlan(null);
                      props.onMigrated?.();
                    } else setFailed(true);
                  })
                  .catch(() => setFailed(true))
                  .finally(() => setBusy(false));
              }}
            >
              {text.confirmUpgrade}
            </button>
            <button
              className="psb-button psb-button--subtle psb-button--sm"
              type="button"
              disabled={busy}
              onClick={() => setPlan(null)}
            >
              {text.cancel}
            </button>
          </div>
        </div>
      ) : null}
      {failed ? <p role="alert">{text.failed}</p> : null}
      {targets.length > 0 ? (
        <div className="psb-style-migration-box" role="group" aria-label={text.recoveryFound}>
          <p>{text.recoveryFound}</p>
          <button
            className="psb-button psb-button--secondary psb-button--sm"
            type="button"
            disabled={busy}
            onClick={refreshScene}
          >
            {text.recoveryCheck}
          </button>
          {targets.map((entry) => (
            <div key={entry.migrationId} data-migration-id={entry.migrationId}>
              {entry.conflicts.length > 0 ? (
                <>
                  <p>{text.recoveryConflict}</p>
                  <ul>
                    {entry.conflicts.map((conflict) => (
                      <li key={conflict.relativePath}>{conflict.relativePath}</li>
                    ))}
                  </ul>
                </>
              ) : entry.history.status === 'pending' || entry.history.status === 'unavailable' ? (
                <p>{text.recoveryHistoryPending}</p>
              ) : null}
              {entry.verdict === 'conflict' ? null : (
                <button
                  className="psb-button psb-button--secondary psb-button--sm"
                  type="button"
                  disabled={busy || props.readOnly === true}
                  onClick={() => recover(entry.migrationId)}
                >
                  {entry.verdict === 'incomplete'
                    ? text.recoveryRecover
                    : text.recoveryRetryHistory}
                </button>
              )}
            </div>
          ))}
          {recoverError ? <p role="alert">{text.recoveryFailed}</p> : null}
        </div>
      ) : null}
    </>
  );

  if (props.flat === true) {
    return (
      <section className="psb-st-subsection" data-psb="blocks-style-section">
        <div className="psb-st-subhead">
          <h3 className="psb-st-subhead-label">{text.style}</h3>
        </div>
        {body}
      </section>
    );
  }

  return <SurfaceCard title={text.style}>{body}</SurfaceCard>;
}
