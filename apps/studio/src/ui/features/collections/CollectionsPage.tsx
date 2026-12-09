/**
 * 合集管理容器（U3 重构版）：连接 StudioClient 与纯视图；自动探测 `.lock` 只读保护状态，
 * 支持视觉化缩略图多选归类（`assignTopic`）、移出合集与合集内顺序微调（`saveCollection({ workIds })`）。
 */
import { useMemo, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { EmptyState, SurfaceCard } from '@psb/ui-kit';

import { uiLanguage } from '../../app/messages.js';
import { useStudioClient } from '../../data/context.js';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  ErrorKind,
  WorkSummaryView,
} from '../../data/types.js';
import { u3Copy } from '../library/u3-copy.js';
import { IconCamera, IconSearch } from '../library/u3-icons.js';
import { explainStudioFailure, useReadOnlyLock } from '../library/use-readonly-lock.js';
import { useSafeAssetImageUrl } from '../library/use-safe-image.js';
import { CollectionsView } from './CollectionsView.js';
import type { CollectionsDeleteState, CollectionsOutcome } from './CollectionsView.js';
import {
  canReparentTo,
  defaultSelectedCollectionId,
  moveWorkInList,
  removeWorkFromList,
  reparentOptions,
  swapSiblings,
  treeRows,
} from './collections-model.js';

export interface CollectionsPageProps {
  readonly collections: readonly CollectionSummaryView[];
  readonly works: readonly WorkSummaryView[];
  readonly assets?: readonly AssetSummaryView[];
  readonly onSaved?: () => void;
}

interface DraftOverride {
  readonly collectionId: string;
  readonly snapshotName: string;
  readonly snapshotParentId: string | null;
  readonly rename: string;
  readonly reparent: string;
}

export function CollectionsPage(props: CollectionsPageProps): ReactElement {
  const client = useStudioClient();
  const { collections, works, assets = [], onSaved } = props;
  const { locked: readOnly } = useReadOnlyLock(client);

  const [selectedId, setSelectedId] = useState<string | null>(() =>
    defaultSelectedCollectionId(collections),
  );
  const [focusRequest, setFocusRequest] = useState<string | null>(null);
  const [createName, setCreateName] = useState('');
  const [createParentId, setCreateParentId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<ErrorKind | null>(null);

  const [draftOverride, setDraftOverride] = useState<DraftOverride | null>(null);
  const [opSaving, setOpSaving] = useState(false);
  const [outcome, setOutcome] = useState<CollectionsOutcome>(null);
  const [deleteState, setDeleteState] = useState<
    Readonly<{ collectionId: string; value: CollectionsDeleteState }>
  >({ collectionId: '', value: { phase: 'idle' } });

  const rows = useMemo(() => treeRows(collections), [collections]);
  const effectiveSelectedId = useMemo(() => {
    if (selectedId !== null && collections.some((c) => c.id === selectedId)) {
      return selectedId;
    }
    return defaultSelectedCollectionId(collections);
  }, [collections, selectedId]);

  const selected = useMemo(
    () => collections.find((c) => c.id === effectiveSelectedId) ?? null,
    [collections, effectiveSelectedId],
  );

  const draftMatchesSelected =
    selected !== null &&
    draftOverride !== null &&
    draftOverride.collectionId === selected.id &&
    draftOverride.snapshotName === selected.name &&
    draftOverride.snapshotParentId === selected.parentId;

  const renameDraft =
    selected === null ? '' : draftMatchesSelected ? draftOverride.rename : selected.name;
  const reparentDraft =
    selected === null
      ? ''
      : draftMatchesSelected
        ? draftOverride.reparent
        : (selected.parentId ?? '');

  const currentDeleteState: CollectionsDeleteState =
    selected !== null && deleteState.collectionId === selected.id
      ? deleteState.value
      : { phase: 'idle' };

  const setRenameDraftValue = (value: string): void => {
    if (selected === null) {
      return;
    }
    setDraftOverride({
      collectionId: selected.id,
      snapshotName: selected.name,
      snapshotParentId: selected.parentId,
      rename: value,
      reparent: reparentDraft,
    });
  };

  const setReparentDraftValue = (value: string): void => {
    if (selected === null) {
      return;
    }
    setDraftOverride({
      collectionId: selected.id,
      snapshotName: selected.name,
      snapshotParentId: selected.parentId,
      rename: renameDraft,
      reparent: value,
    });
  };

  const createParentOptions = useMemo(
    () => rows.map((row) => ({ id: row.collection.id, name: row.collection.name })),
    [rows],
  );

  const selectedReparentOptions = useMemo(
    () => (selected === null ? [] : reparentOptions(collections, selected.id)),
    [collections, selected],
  );

  const selectedView = useMemo(() => {
    if (selected === null) {
      return null;
    }
    const parent =
      selected.parentId === null
        ? null
        : (collections.find((c) => c.id === selected.parentId) ?? null);
    return {
      id: selected.id,
      name: selected.name,
      parentId: selected.parentId,
      parentName: parent?.name ?? null,
      workIds: selected.workIds,
    };
  }, [collections, selected]);

  const handleSelect = (id: string): void => {
    setSelectedId(id);
    setOutcome(null);
    setDeleteState({ collectionId: id, value: { phase: 'idle' } });
  };

  const handleCreate = (): void => {
    if (readOnly) {
      return;
    }
    const name = createName.trim();
    if (name.length === 0 || creating) {
      return;
    }
    setCreating(true);
    setCreateError(null);
    const parentId = createParentId === '' ? null : createParentId;
    void client.createCollection({ name, parentId }).then((result) => {
      setCreating(false);
      if (!result.ok) {
        setCreateError(result.errorKind);
        return;
      }
      setCreateName('');
      setSelectedId(result.value.id);
      setFocusRequest(result.value.id);
      setOutcome(null);
      onSaved?.();
    });
  };

  const handleRename = (): void => {
    if (readOnly || selected === null) {
      return;
    }
    const name = renameDraft.trim();
    if (name.length === 0 || name === selected.name || opSaving) {
      return;
    }
    setOpSaving(true);
    setOutcome(null);
    void client.saveCollection(selected.id, { name }).then((result) => {
      setOpSaving(false);
      if (!result.ok) {
        setOutcome({
          kind: 'failed',
          errorKind: result.errorKind,
          detail: explainStudioFailure(result),
        });
        return;
      }
      setDraftOverride(null);
      setOutcome({ kind: 'saved' });
      onSaved?.();
    });
  };

  const handleReparent = (): void => {
    if (readOnly || selected === null) {
      return;
    }
    const nextParentId = reparentDraft === '' ? null : reparentDraft;
    if (nextParentId === selected.parentId || opSaving) {
      return;
    }
    if (!canReparentTo(collections, selected.id, nextParentId)) {
      setOutcome({ kind: 'failed', errorKind: 'precondition' });
      return;
    }
    setOpSaving(true);
    setOutcome(null);
    void client.saveCollection(selected.id, { parentId: nextParentId }).then((result) => {
      setOpSaving(false);
      if (!result.ok) {
        setOutcome({
          kind: 'failed',
          errorKind: result.errorKind,
          detail: explainStudioFailure(result),
        });
        return;
      }
      setDraftOverride(null);
      setOutcome({ kind: 'saved' });
      onSaved?.();
    });
  };

  const handleMove = (id: string, direction: 'up' | 'down'): void => {
    if (readOnly || opSaving) {
      return;
    }
    const pair = swapSiblings(collections, id, direction);
    const first = pair[0];
    const second = pair[1];
    if (first === undefined || second === undefined) {
      return;
    }
    setOpSaving(true);
    setOutcome(null);
    void (async () => {
      const firstResult = await client.saveCollection(first.id, { order: first.order });
      if (!firstResult.ok) {
        setOpSaving(false);
        setOutcome({
          kind: 'failed',
          errorKind: firstResult.errorKind,
          detail: explainStudioFailure(firstResult),
        });
        return;
      }
      const secondResult = await client.saveCollection(second.id, { order: second.order });
      setOpSaving(false);
      if (!secondResult.ok) {
        setOutcome({
          kind: 'failed',
          errorKind: secondResult.errorKind,
          detail: explainStudioFailure(secondResult),
        });
        onSaved?.();
        return;
      }
      setOutcome({ kind: 'saved' });
      onSaved?.();
    })();
  };

  const handleRemoveWork = (workId: string): void => {
    if (readOnly || selected === null || opSaving) {
      return;
    }
    const nextWorkIds = removeWorkFromList(selected.workIds, workId);
    setOpSaving(true);
    setOutcome(null);
    void client.saveCollection(selected.id, { workIds: nextWorkIds }).then((result) => {
      setOpSaving(false);
      if (!result.ok) {
        setOutcome({
          kind: 'failed',
          errorKind: result.errorKind,
          detail: explainStudioFailure(result),
        });
        return;
      }
      setOutcome({ kind: 'saved' });
      onSaved?.();
    });
  };

  const handleMoveWork = (workId: string, direction: 'left' | 'right'): void => {
    if (readOnly || selected === null || opSaving) {
      return;
    }
    const nextWorkIds = moveWorkInList(selected.workIds, workId, direction);
    if (nextWorkIds === null) {
      return;
    }
    setOpSaving(true);
    setOutcome(null);
    void client.saveCollection(selected.id, { workIds: nextWorkIds }).then((result) => {
      setOpSaving(false);
      if (!result.ok) {
        setOutcome({
          kind: 'failed',
          errorKind: result.errorKind,
          detail: explainStudioFailure(result),
        });
        return;
      }
      setOutcome({ kind: 'saved' });
      onSaved?.();
    });
  };

  const handleDelete = (): void => {
    if (readOnly || selected === null || currentDeleteState.phase === 'running') {
      return;
    }
    const targetId = selected.id;
    const siblingOrder = rows.map((row) => row.collection.id);
    const currentIndex = siblingOrder.indexOf(targetId);
    const nextId =
      siblingOrder[currentIndex + 1] ?? (currentIndex > 0 ? siblingOrder[currentIndex - 1] : null);
    setDeleteState({ collectionId: targetId, value: { phase: 'running' } });
    void client.deleteCollection(targetId).then((result) => {
      if (result.ok) {
        setDeleteState({ collectionId: nextId ?? '', value: { phase: 'idle' } });
        setSelectedId(nextId ?? null);
        setFocusRequest(nextId ?? 'create-anchor');
        setOutcome(null);
        onSaved?.();
        return;
      }
      setDeleteState({
        collectionId: targetId,
        value: {
          phase: 'failed',
          errorKind: result.errorKind,
          ...(result.children === undefined ? {} : { children: result.children }),
          ...(result.paths === undefined ? {} : { paths: result.paths }),
        },
      });
    });
  };

  const assignmentNode =
    selected === null ? undefined : (
      <TopicAssignmentPanel
        assets={assets}
        assignedWorkIds={selected.workIds}
        collectionId={selected.id}
        onSaved={onSaved}
        readOnly={readOnly}
        works={works}
      />
    );

  return (
    <CollectionsView
      assignment={assignmentNode}
      createError={createError}
      createName={createName}
      createParentId={createParentId}
      createParentOptions={createParentOptions}
      creating={creating}
      deleteState={currentDeleteState}
      focusRequest={focusRequest}
      onArmDelete={() => {
        if (!readOnly && selected !== null) {
          setDeleteState({ collectionId: selected.id, value: { phase: 'armed' } });
        }
      }}
      onCancelDelete={() => {
        if (selected !== null) {
          setDeleteState({ collectionId: selected.id, value: { phase: 'idle' } });
        }
      }}
      onCreate={handleCreate}
      onCreateNameChange={setCreateName}
      onCreateParentChange={setCreateParentId}
      onDelete={handleDelete}
      onFocused={() => setFocusRequest(null)}
      onMove={handleMove}
      onMoveWork={handleMoveWork}
      onRemoveWork={handleRemoveWork}
      onRename={handleRename}
      onRenameDraftChange={setRenameDraftValue}
      onReparent={handleReparent}
      onReparentDraftChange={setReparentDraftValue}
      onSelect={handleSelect}
      opSaving={opSaving}
      outcome={outcome}
      readOnly={readOnly}
      renameDraft={renameDraft}
      reparentDraft={reparentDraft}
      reparentOptions={selectedReparentOptions}
      rows={rows}
      selected={selectedView}
      selectedId={effectiveSelectedId}
      workSummaries={works}
      works={works.map((work) => ({ id: work.id, title: work.title }))}
    />
  );
}

type TopicMode = 'works' | 'single' | 'series';

export interface TopicAssignmentPanelProps {
  readonly collectionId: string;
  readonly assignedWorkIds: readonly string[];
  readonly works: readonly WorkSummaryView[];
  readonly assets: readonly AssetSummaryView[];
  readonly onSaved?: (() => void) | undefined;
  readonly readOnly?: boolean;
}

export function TopicAssignmentPanel(props: TopicAssignmentPanelProps): ReactElement {
  const client = useStudioClient();
  const copy = u3Copy();
  const isEn = uiLanguage() === 'en';
  const readOnly = props.readOnly === true;

  const [mode, setMode] = useState<TopicMode>('works');
  const [query, setQuery] = useState('');
  const stateKey = `${props.collectionId}:${mode}`;
  const [panelState, setPanelState] = useState<
    Readonly<{
      key: string;
      selectedIds: readonly string[];
      statusMsg: string | null;
      errorMsg: string | null;
    }>
  >({ key: stateKey, selectedIds: [], statusMsg: null, errorMsg: null });
  const [saving, setSaving] = useState(false);

  const selectedIds = panelState.key === stateKey ? panelState.selectedIds : [];
  const statusMsg = panelState.key === stateKey ? panelState.statusMsg : null;
  const errorMsg = panelState.key === stateKey ? panelState.errorMsg : null;

  const assignedSet = useMemo(() => new Set(props.assignedWorkIds), [props.assignedWorkIds]);
  const usedAssetIds = useMemo(
    () =>
      new Set(
        props.works
          .map((work) => work.coverAssetId)
          .filter((id): id is string => typeof id === 'string'),
      ),
    [props.works],
  );

  const normalizedQuery = query.trim().toLowerCase();

  const candidateCards = useMemo(() => {
    if (mode === 'works') {
      return props.works
        .filter(
          (work) =>
            normalizedQuery.length === 0 || work.title.toLowerCase().includes(normalizedQuery),
        )
        .map((work) => ({
          id: work.id,
          assetId: work.coverAssetId,
          title: work.title.trim().length > 0 ? work.title : copy.common.untitledWork,
          kindLabel: work.kind === 'series' ? copy.media.kindSeries : copy.media.kindSingle,
          assigned: assignedSet.has(work.id),
        }));
    }
    const baseAssets =
      mode === 'single'
        ? props.assets.filter((asset) => !usedAssetIds.has(asset.id))
        : props.assets;
    return baseAssets
      .filter(
        (asset) =>
          normalizedQuery.length === 0 || asset.title.toLowerCase().includes(normalizedQuery),
      )
      .map((asset) => ({
        id: asset.id,
        assetId: asset.id,
        title: asset.title.trim().length > 0 ? asset.title : copy.common.untitledPhoto,
        kindLabel: `${asset.width}×${asset.height}`,
        assigned: false,
      }));
  }, [
    mode,
    props.works,
    props.assets,
    normalizedQuery,
    assignedSet,
    usedAssetIds,
    copy.common.untitledPhoto,
    copy.common.untitledWork,
    copy.media.kindSeries,
    copy.media.kindSingle,
  ]);

  const toggleSelect = (id: string): void => {
    if (readOnly) {
      return;
    }
    const nextIds = selectedIds.includes(id)
      ? selectedIds.filter((item) => item !== id)
      : [...selectedIds, id];
    setPanelState({ key: stateKey, selectedIds: nextIds, statusMsg: null, errorMsg: null });
  };

  const handleAssign = (): void => {
    if (readOnly || selectedIds.length === 0 || saving) {
      return;
    }
    setSaving(true);
    setPanelState({ key: stateKey, selectedIds, statusMsg: null, errorMsg: null });
    void client
      .assignTopic({
        collectionId: props.collectionId,
        mode,
        ids: selectedIds,
      })
      .then((result) => {
        setSaving(false);
        if (!result.ok) {
          setPanelState({
            key: stateKey,
            selectedIds,
            statusMsg: null,
            errorMsg: explainStudioFailure(result),
          });
          return;
        }
        setPanelState({
          key: stateKey,
          selectedIds: [],
          statusMsg: isEn ? 'Added to collection.' : '已加入当前合集。',
          errorMsg: null,
        });
        props.onSaved?.();
      });
  };

  return (
    <SurfaceCard
      description={copy.collections.pickerTitle}
      title={copy.collections.addWorksBtn}
      actions={
        <button
          className="psb-button psb-button--primary psb-button--sm"
          data-psb="collection-assign-submit"
          disabled={readOnly || selectedIds.length === 0 || saving}
          onClick={handleAssign}
          type="button"
        >
          {saving
            ? copy.common.saving
            : `${copy.collections.pickerConfirm} (${selectedIds.length})`}
        </button>
      }
    >
      <div className="psb-topic-assignment">
        <div className="psb-topic-assignment__bar">
          <div className="psb-topic-assignment__tabs" role="tablist">
            {(
              [
                { key: 'works', label: copy.collections.pickerTabWorks },
                { key: 'single', label: copy.collections.pickerTabSingles },
                { key: 'series', label: copy.collections.pickerTabSeries },
              ] as const
            ).map((tab) => (
              <button
                aria-selected={mode === tab.key}
                className="psb-topic-tab"
                data-active={mode === tab.key ? 'true' : 'false'}
                key={tab.key}
                onClick={() => setMode(tab.key)}
                role="tab"
                type="button"
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="psb-topic-assignment__search">
            <IconSearch size={14} />
            <input
              aria-label={copy.collections.pickerSearchPlaceholder}
              className="psb-input"
              onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
              placeholder={copy.collections.pickerSearchPlaceholder}
              value={query}
            />
          </div>
        </div>

        {candidateCards.length === 0 ? (
          <EmptyState
            compact
            description={copy.collections.pickerEmpty}
            title={isEn ? 'Nothing to pick yet' : '暂无可挑选的内容'}
          />
        ) : (
          <div className="psb-topic-assignment__grid" data-psb="collection-assignment-grid">
            {candidateCards.map((card) => {
              const checked = selectedIds.includes(card.id);
              return (
                <button
                  aria-pressed={checked}
                  className="psb-topic-card"
                  data-assigned={card.assigned ? 'true' : 'false'}
                  data-psb="collection-assignment-card"
                  data-selected={checked ? 'true' : 'false'}
                  disabled={readOnly || card.assigned}
                  key={card.id}
                  onClick={() => toggleSelect(card.id)}
                  type="button"
                >
                  <TopicCardThumb assetId={card.assetId} title={card.title} />
                  <div className="psb-topic-card__meta">
                    <span className="psb-topic-card__title">{card.title}</span>
                    <span className="psb-topic-card__sub">
                      {card.assigned ? (
                        <span
                          className="psb-topic-card__assigned"
                          data-psb="collection-assigned-badge"
                        >
                          已归类
                        </span>
                      ) : (
                        card.kindLabel
                      )}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}

        {statusMsg !== null ? (
          <p className="psb-collections-status" role="status">
            {statusMsg}
          </p>
        ) : null}
        {errorMsg !== null ? (
          <p className="psb-collections-error" role="alert">
            {errorMsg}
          </p>
        ) : null}
      </div>
    </SurfaceCard>
  );
}

function TopicCardThumb(props: {
  readonly assetId: string | null;
  readonly title: string;
}): ReactElement {
  const url = useSafeAssetImageUrl(props.assetId, 480);
  return (
    <span className="psb-topic-card__thumb">
      {url === null ? (
        <span aria-hidden="true" className="psb-topic-card__placeholder">
          <IconCamera size={18} />
        </span>
      ) : (
        <img alt={props.title} loading="lazy" src={url} />
      )}
    </span>
  );
}
