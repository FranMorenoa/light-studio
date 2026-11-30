import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { SurfaceCard } from '@psb/ui-kit';
import type { MigrationInspection, MigrationInspectionEntry } from '@psb/project-io';
import type { StudioClient } from '../../data/client.js';
import type { SiteView } from '../../data/types.js';
import { blockText } from '../page-editor/block-editor-messages.js';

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
}): ReactElement {
  const text = blockText();
  const isLegacyV1 =
    props.schemaVersion !== undefined
      ? props.schemaVersion === 1
      : props.site.styleFamily == null && props.site.preset !== undefined;
  const [plan, setPlan] = useState<{ id: string; pages: number; modules: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [scene, setScene] = useState<MigrationInspection | null>(null);
  const [recoverError, setRecoverError] = useState(false);

  // 打开板块与风格入口时只读检测一次（服务端 inspect 不写盘、不解锁）。
  useEffect(() => {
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
  }, []);

  const targets = scene === null ? [] : recoveryTargets(scene);

  const refreshScene = () => {
    void props.client
      .migrationInspect()
      .then((result) => {
        if (result.ok) setScene(result.value);
      })
      .catch(() => {});
  };

  const recover = (migrationId: string) => {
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

  return (
    <SurfaceCard title={text.style}>
      <p>
        {props.site.styleFamily?.id === 'black-gold'
          ? '黑金'
          : (props.site.styleFamily?.id ??
            (isLegacyV1 ? (props.site.preset ?? text.unknown) : text.noDefaultStyleFamily))}
      </p>
      <a href="#/pages">{text.openPages}</a>
      {isLegacyV1 ? (
        <div>
          <p>{text.upgradeHint}</p>
          <button
            className="psb-button"
            type="button"
            disabled={busy}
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
      {plan === null ? null : (
        <div role="group" aria-label={text.confirmUpgrade}>
          <p>
            {text.page} {plan.pages} · {text.blocks} {plan.modules}
          </p>
          <p>{text.upgradeHint}</p>
          <button
            className="psb-button"
            type="button"
            disabled={busy}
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
            className="psb-button"
            type="button"
            disabled={busy}
            onClick={() => setPlan(null)}
          >
            {text.cancel}
          </button>
        </div>
      )}
      {failed ? <p role="alert">{text.failed}</p> : null}
      {targets.length > 0 ? (
        <div role="group" aria-label={text.recoveryFound}>
          <p>{text.recoveryFound}</p>
          <button className="psb-button" type="button" disabled={busy} onClick={refreshScene}>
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
                  className="psb-button"
                  type="button"
                  disabled={busy}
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
    </SurfaceCard>
  );
}
