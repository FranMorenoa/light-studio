/**
 * 合集树页的容器：`/api/state` 的 collections 投影 → 自动默认选中首个合集 →
 * 纯展示层（CollectionsView）→ 建 / 改名 / 换父 / 删 / 上移下移 / 缩略图网格加入合集。
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Badge } from '@psb/ui-kit';

import { neighborIdAfterDelete } from '../../app/focus-after-delete.js';
import { uiLanguage } from '../../app/messages.js';
import type { StudioLang } from '../../app/messages.js';
import { useStudioClient } from '../../data/context.js';
import { useAssetImageUrl } from '../../data/image-context.js';
import type {
  AssetSummaryView,
  AssetUsageView,
  CollectionSummaryView,
  ErrorKind,
  WorkSummaryView,
} from '../../data/types.js';
import {
  canReparentTo,
  defaultSelectedCollectionId,
  reparentOptions,
  swapSiblings,
  treeRows,
} from './collections-model.js';
import { CollectionsView } from './CollectionsView.js';
import type { CollectionsDeleteState, CollectionsOutcome } from './CollectionsView.js';

export interface CollectionsPageProps {
  /** `/api/state` 的 collections 投影（容器随快照刷新重传）。 */
  readonly collections: readonly CollectionSummaryView[];
  /** 作品列表：合集 workIds 翻标题与「加入合集」网格用。 */
  readonly works: readonly WorkSummaryView[];
  readonly assets?: readonly AssetSummaryView[];
  /** 任一写操作成功后通知外层（StudioApp 重拉 /api/state，树跟着变）。 */
  readonly onSaved?: () => void;
}

interface DraftSnapshot {
  readonly id: string;
  readonly rename: string;
  readonly reparent: string;
}

export function CollectionsPage(props: CollectionsPageProps): ReactElement {
  const client = useStudioClient();
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    defaultSelectedCollectionId(props.collections),
  );
  const [draft, setDraft] = useState<DraftSnapshot | null>(() => {
    const firstId = defaultSelectedCollectionId(props.collections);
    const first =
      firstId === null ? undefined : props.collections.find((entry) => entry.id === firstId);
    return first === undefined
      ? null
      : { id: first.id, rename: first.name, reparent: first.parentId ?? '' };
  });
  const [createName, setCreateName] = useState('');
  const [createParentId, setCreateParentId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<ErrorKind | null>(null);
  const [opSaving, setOpSaving] = useState(false);
  const [outcome, setOutcome] = useState<CollectionsOutcome>(null);
  const [deleteState, setDeleteState] = useState<CollectionsDeleteState>({ phase: 'idle' });
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);

  // 自动默认选中首个合集（有数据时告别右半屏空洞；删掉当前项后自动顺延到首个剩余合集）
  const activeSelectedId =
    selectedId !== null && props.collections.some((entry) => entry.id === selectedId)
      ? selectedId
      : defaultSelectedCollectionId(props.collections);
  const selected =
    activeSelectedId === null
      ? null
      : (props.collections.find((entry) => entry.id === activeSelectedId) ?? null);

  const renameDraft =
    selected === null ? '' : draft?.id === selected.id ? draft.rename : selected.name;
  const reparentDraft =
    selected === null ? '' : draft?.id === selected.id ? draft.reparent : (selected.parentId ?? '');

  const setRenameDraft = useCallback(
    (value: string): void => {
      if (selected === null) {
        return;
      }
      setDraft({
        id: selected.id,
        rename: value,
        reparent: draft?.id === selected.id ? draft.reparent : (selected.parentId ?? ''),
      });
    },
    [draft, selected],
  );

  const setReparentDraft = useCallback(
    (value: string): void => {
      if (selected === null) {
        return;
      }
      setDraft({
        id: selected.id,
        rename: draft?.id === selected.id ? draft.rename : selected.name,
        reparent: value,
      });
    },
    [draft, selected],
  );

  const select = useCallback(
    (id: string): void => {
      setSelectedId(id);
      const target = props.collections.find((entry) => entry.id === id) ?? null;
      setDraft(
        target === null
          ? null
          : { id: target.id, rename: target.name, reparent: target.parentId ?? '' },
      );
      setDeleteState({ phase: 'idle' });
      setOutcome(null);
    },
    [props.collections],
  );

  const onCreate = useCallback((): void => {
    const name = createName.trim();
    if (creating || name.length === 0) {
      return;
    }
    setCreating(true);
    setCreateError(null);
    void client
      .createCollection({ name, parentId: createParentId === '' ? null : createParentId })
      .then((result) => {
        setCreating(false);
        if (result.ok) {
          setCreateName('');
          setCreateParentId('');
          setSelectedId(result.value.id);
          props.onSaved?.();
        } else {
          setCreateError(result.errorKind);
        }
      });
  }, [client, createName, createParentId, creating, props]);

  const runPatch = useCallback(
    (id: string, patch: Readonly<Record<string, unknown>>): void => {
      setOpSaving(true);
      setOutcome(null);
      void client.saveCollection(id, patch).then((result) => {
        setOpSaving(false);
        if (result.ok) {
          setOutcome({ kind: 'saved' });
          props.onSaved?.();
        } else {
          setOutcome({ kind: 'failed', errorKind: result.errorKind });
        }
      });
    },
    [client, props],
  );

  const onRename = useCallback((): void => {
    const name = renameDraft.trim();
    if (activeSelectedId === null || opSaving || name.length === 0) {
      return;
    }
    runPatch(activeSelectedId, { name });
  }, [activeSelectedId, opSaving, renameDraft, runPatch]);

  const onReparent = useCallback((): void => {
    if (activeSelectedId === null || opSaving) {
      return;
    }
    const newParentId = reparentDraft === '' ? null : reparentDraft;
    if (!canReparentTo(props.collections, activeSelectedId, newParentId)) {
      return;
    }
    runPatch(activeSelectedId, { parentId: newParentId });
  }, [activeSelectedId, opSaving, props.collections, reparentDraft, runPatch]);

  const onMove = useCallback(
    (id: string, direction: 'up' | 'down'): void => {
      if (opSaving) {
        return;
      }
      const patches = swapSiblings(props.collections, id, direction);
      if (patches.length === 0) {
        return;
      }
      setOpSaving(true);
      setOutcome(null);
      void Promise.all(
        patches.map((patch) => client.saveCollection(patch.id, { order: patch.order })),
      ).then((results) => {
        setOpSaving(false);
        const failed = results.find((result) => !result.ok);
        if (failed === undefined) {
          setOutcome({ kind: 'saved' });
          props.onSaved?.();
        } else {
          setOutcome({ kind: 'failed', errorKind: failed.errorKind });
        }
      });
    },
    [client, opSaving, props],
  );

  const onArmDelete = useCallback((): void => {
    setDeleteState({ phase: 'armed' });
  }, []);
  const onCancelDelete = useCallback((): void => {
    setDeleteState({ phase: 'idle' });
  }, []);
  const onDelete = useCallback((): void => {
    if (activeSelectedId === null || deleteState.phase !== 'armed') {
      return;
    }
    const focusRequest =
      neighborIdAfterDelete(
        treeRows(props.collections).map((row) => row.collection.id),
        activeSelectedId,
      ) ?? 'create-anchor';
    setDeleteState({ phase: 'running' });
    void client.deleteCollection(activeSelectedId).then((result) => {
      if (result.ok) {
        setSelectedId(null);
        setDraft(null);
        setDeleteState({ phase: 'idle' });
        setPendingFocus(focusRequest);
        props.onSaved?.();
        return;
      }
      setDeleteState({
        phase: 'failed',
        errorKind: result.errorKind,
        ...(result.children === undefined ? {} : { children: result.children }),
        ...(result.paths === undefined ? {} : { paths: result.paths }),
      });
    });
  }, [activeSelectedId, client, deleteState.phase, props]);

  return (
    <CollectionsView
      rows={treeRows(props.collections)}
      focusRequest={pendingFocus}
      onFocused={() => {
        setPendingFocus(null);
      }}
      works={props.works}
      {...(selected === null || props.assets === undefined
        ? {}
        : {
            assignment: (
              <TopicAssignmentPanel
                key={selected.id}
                collectionId={selected.id}
                assignedWorkIds={selected.workIds}
                assets={props.assets}
                works={props.works}
                onSaved={props.onSaved}
              />
            ),
          })}
      selectedId={activeSelectedId}
      onSelect={select}
      createName={createName}
      onCreateNameChange={setCreateName}
      createParentId={createParentId}
      onCreateParentChange={setCreateParentId}
      createParentOptions={props.collections.map((entry) => ({ id: entry.id, name: entry.name }))}
      onCreate={onCreate}
      creating={creating}
      createError={createError}
      selected={
        selected === null
          ? null
          : {
              id: selected.id,
              name: selected.name,
              parentId: selected.parentId,
              parentName:
                selected.parentId === null
                  ? null
                  : (props.collections.find((entry) => entry.id === selected.parentId)?.name ??
                    selected.parentId),
              workIds: selected.workIds,
            }
      }
      renameDraft={renameDraft}
      onRenameDraftChange={setRenameDraft}
      onRename={onRename}
      reparentDraft={reparentDraft}
      onReparentDraftChange={setReparentDraft}
      reparentOptions={
        activeSelectedId === null ? [] : reparentOptions(props.collections, activeSelectedId)
      }
      onReparent={onReparent}
      onMove={onMove}
      opSaving={opSaving}
      outcome={outcome}
      deleteState={deleteState}
      onArmDelete={onArmDelete}
      onCancelDelete={onCancelDelete}
      onDelete={onDelete}
    />
  );
}

interface AssignmentExtraText {
  readonly legend: string;
  readonly modeLabel: string;
  readonly modeSingle: string;
  readonly modeSeries: string;
  readonly modeWorks: string;
  readonly emptyWorks: string;
  readonly emptyAssets: string;
  readonly submitLabel: string;
  readonly assignedBadge: string;
  readonly noThumb: string;
  readonly kindSingle: string;
  readonly kindSeries: string;
  readonly doneStatus: string;
  readonly failedStatus: string;
  readonly retryStatus: string;
}

const ASSIGNMENT_TEXT: Readonly<Record<StudioLang, AssignmentExtraText>> = {
  'zh-CN': {
    legend: '加入合集',
    modeLabel: '加入方式',
    modeSingle: '每张照片一件作品',
    modeSeries: '合成一件组照',
    modeWorks: '引用已有作品',
    emptyWorks: '暂无可选作品。',
    emptyAssets: '请先导入照片。',
    submitLabel: '加入所选内容',
    assignedBadge: '已归类',
    noThumb: '无预览',
    kindSingle: '单图',
    kindSeries: '组照',
    doneStatus: '已加入合集。',
    failedStatus: '未能加入合集。请检查所选内容是否仍在站点中，再试一次。',
    retryStatus: '未能加入合集，请重试。',
  },
  en: {
    legend: 'Add to collection',
    modeLabel: 'Method',
    modeSingle: 'One work per photo',
    modeSeries: 'Combine into series',
    modeWorks: 'Existing works',
    emptyWorks: 'No works available.',
    emptyAssets: 'Import photos first.',
    submitLabel: 'Add selected',
    assignedBadge: 'In collection',
    noThumb: 'No preview',
    kindSingle: 'Single',
    kindSeries: 'Series',
    doneStatus: 'Added to collection.',
    failedStatus: 'Could not add to collection. Verify items and try again.',
    retryStatus: 'Could not add to collection. Please retry.',
  },
};

export interface TopicAssignmentPanelProps {
  readonly collectionId: string;
  readonly assignedWorkIds: readonly string[];
  readonly assets: readonly AssetSummaryView[];
  readonly works: readonly WorkSummaryView[];
  readonly onSaved?: (() => void) | undefined;
}

export function TopicAssignmentPanel(props: TopicAssignmentPanelProps): ReactElement {
  const client = useStudioClient();
  const [mode, setMode] = useState<'single' | 'series' | 'works'>('single');
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [usageByAssetId, setUsageByAssetId] = useState<Readonly<Record<string, AssetUsageView>>>(
    {},
  );
  const text = ASSIGNMENT_TEXT[uiLanguage()];

  useEffect(() => {
    let cancelled = false;
    void client.library().then((result) => {
      if (cancelled || !result.ok) {
        return;
      }
      const next: Record<string, AssetUsageView> = {};
      result.value.assets.forEach((entry) => {
        next[entry.id] = entry.usage;
      });
      setUsageByAssetId(next);
    });
    return () => {
      cancelled = true;
    };
  }, [client, props.works]);

  const assignedWorkSet = new Set(props.assignedWorkIds);
  const isAssetAssigned = (assetId: string): boolean => {
    const usage = usageByAssetId[assetId];
    if (usage !== undefined) {
      if (usage.singleWorkId !== null && assignedWorkSet.has(usage.singleWorkId)) {
        return true;
      }
      if (usage.seriesWorkIds.some((workId) => assignedWorkSet.has(workId))) {
        return true;
      }
    }
    return props.works.some(
      (work) => assignedWorkSet.has(work.id) && work.coverAssetId === assetId,
    );
  };

  const imageAssets = props.assets.filter((asset) => asset.mime.startsWith('image/'));
  const choices =
    mode === 'works'
      ? props.works.map((work) => ({
          id: work.id,
          title: work.title,
          coverAssetId: work.coverAssetId,
          kindLabel: work.kind === 'series' ? text.kindSeries : text.kindSingle,
          assigned: assignedWorkSet.has(work.id),
        }))
      : imageAssets.map((asset) => ({
          id: asset.id,
          title: asset.title,
          coverAssetId: asset.id,
          kindLabel: null as string | null,
          assigned: isAssetAssigned(asset.id),
        }));

  const assign = async (): Promise<void> => {
    setBusy(true);
    setStatus('');
    try {
      const result = await client.assignTopic({ collectionId: props.collectionId, mode, ids });
      if (result.ok) {
        setIds([]);
        setStatus(text.doneStatus);
        props.onSaved?.();
      } else {
        setStatus(text.failedStatus);
      }
    } catch {
      setStatus(text.retryStatus);
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="psb-topic-assignment" disabled={busy}>
      <legend>{text.legend}</legend>
      <label className="psb-topic-assignment__mode">
        <span>{text.modeLabel}</span>
        <select
          className="psb-input"
          value={mode}
          onChange={(event) => {
            const value = event.target.value;
            if (value === 'single' || value === 'series' || value === 'works') {
              setMode(value);
            }
            setIds([]);
            setStatus('');
          }}
        >
          <option value="single">{text.modeSingle}</option>
          <option value="series">{text.modeSeries}</option>
          <option value="works">{text.modeWorks}</option>
        </select>
      </label>
      <div className="psb-topic-assignment__grid" data-psb="collection-assignment-grid">
        {choices.length === 0 ? (
          <p className="psb-editor-muted">
            {mode === 'works' ? text.emptyWorks : text.emptyAssets}
          </p>
        ) : (
          choices.map((entry) => {
            const checked = ids.includes(entry.id);
            return (
              <label
                key={entry.id}
                className="psb-topic-assignment__card"
                data-assigned={entry.assigned ? 'true' : undefined}
                data-psb="collection-assignment-card"
                data-selected={checked ? 'true' : undefined}
              >
                <span className="psb-topic-assignment__check">
                  <input
                    aria-label={entry.title}
                    type="checkbox"
                    checked={checked}
                    onChange={(event) => {
                      const nextChecked = event.target.checked;
                      setIds((previous) =>
                        nextChecked
                          ? [...previous, entry.id]
                          : previous.filter((id) => id !== entry.id),
                      );
                    }}
                  />
                </span>
                <AssignmentThumb assetId={entry.coverAssetId} placeholder={text.noThumb} />
                <span className="psb-topic-assignment__card-body">
                  <span className="psb-topic-assignment__card-title">{entry.title}</span>
                  <span className="psb-topic-assignment__card-badges">
                    {entry.kindLabel === null ? null : <Badge>{entry.kindLabel}</Badge>}
                    {entry.assigned ? (
                      <span data-psb="collection-assigned-badge">
                        <Badge tone="gold">{text.assignedBadge}</Badge>
                      </span>
                    ) : null}
                  </span>
                </span>
              </label>
            );
          })
        )}
      </div>
      <button
        type="button"
        className="psb-button psb-button--primary psb-button--sm"
        disabled={ids.length === 0}
        onClick={() => {
          void assign();
        }}
      >
        {text.submitLabel}
      </button>
      {status === '' ? null : <p role="status">{status}</p>}
    </fieldset>
  );
}

function AssignmentThumb(props: {
  readonly assetId: string | null;
  readonly placeholder: string;
}): ReactElement {
  const url = useAssetImageUrl(props.assetId, 480);
  return (
    <span
      className="psb-topic-assignment__thumb"
      data-image={url === null ? 'placeholder' : 'ready'}
    >
      {url === null ? (
        <span className="psb-topic-assignment__thumb-empty">{props.placeholder}</span>
      ) : (
        <img alt="" src={url} />
      )}
    </span>
  );
}
