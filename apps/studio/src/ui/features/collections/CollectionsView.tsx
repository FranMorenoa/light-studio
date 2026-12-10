/**
 * 合集管理纯视图（1:1 原型重做版 `#view-collections`）：
 * - 左栏 `.col-sidebar`：顶部「合集」+ `+ 新建` 主按钮、可折叠缩进树 `.col-tree-list`（`aria-current="true"`）、底部分割线后「未归类作品」入口；
 * - 右栏 `.col-main`：选中合集展示 `.col-header`（折叠开关 / 上级面包屑 / 标题与总件数 / 「添加作品」主按钮 + 「管理 ▾」弹层）、子合集筛选条与 `.col-works-grid` 作品卡片网格（悬停右上角 `.col-card-actions` 调序/编辑/移出，点击跳转作品精编页）；选中「未归类作品」展示 `.col-unassigned-grid` 与直选归入下拉；
 * - 全部编辑/新建/重命名/调上级/选作品/删除均通过原型 `.modal-dialog` 完成，彻底移除 `PageHeader`、`SurfaceCard` 与页面内联表单；
 * - 严格保持 SSR 安全（Portal 仅在浏览器挂接 `document.body`）与 `.lock` 只读保护。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent, ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Menu } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages, uiLanguage } from '../../app/messages.js';
import { workEditorHash } from '../../app/router.js';
import type { ErrorKind, WorkSummaryView } from '../../data/types.js';
import { u3Copy } from '../library/u3-copy.js';
import {
  IconCamera,
  IconCheck,
  IconChevronDown,
  IconChevronRight,
  IconPlus,
  IconTrash,
} from '../library/u3-icons.js';
import { useSafeAssetImageUrl } from '../library/use-safe-image.js';
import { descendantIds, filterVisibleTreeRows, workLabel } from './collections-model.js';
import type { CollectionTreeRow } from './collections-model.js';

const UNASSIGNED_COLLECTION_ID = '__unassigned__';

export type CollectionsOutcome =
  | null
  | Readonly<{ kind: 'saved' }>
  | Readonly<{ kind: 'failed'; errorKind: ErrorKind; detail?: string }>;

export type CollectionsDeleteState =
  | Readonly<{ phase: 'idle' }>
  | Readonly<{ phase: 'armed' }>
  | Readonly<{ phase: 'running' }>
  | Readonly<{
      phase: 'failed';
      errorKind: ErrorKind;
      children?: readonly string[];
      paths?: readonly string[];
    }>;

export type CollectionDeleteStrategy =
  | Readonly<{ kind: 'direct' }>
  | Readonly<{ kind: 'promote' }>
  | Readonly<{ kind: 'reparent'; targetParentId: string }>
  | Readonly<{ kind: 'recursive' }>;

export interface CollectionsViewProps {
  readonly rows: readonly CollectionTreeRow[];
  readonly works: readonly { readonly id: string; readonly title: string }[];
  readonly workSummaries?: readonly WorkSummaryView[];
  readonly assignment?: ReactElement | undefined;
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;

  readonly createName: string;
  readonly onCreateNameChange: (value: string) => void;
  readonly createParentId: string;
  readonly onCreateParentChange: (value: string) => void;
  readonly createParentOptions: readonly { readonly id: string; readonly name: string }[];
  readonly onCreate: () => void;
  readonly creating: boolean;
  readonly createError: ErrorKind | null;

  readonly selected: {
    readonly id: string;
    readonly name: string;
    readonly parentId: string | null;
    readonly parentName: string | null;
    readonly workIds: readonly string[];
  } | null;
  readonly renameDraft: string;
  readonly onRenameDraftChange: (value: string) => void;
  readonly onRename: () => void;

  readonly reparentDraft: string;
  readonly onReparentDraftChange: (value: string) => void;
  readonly reparentOptions: readonly { readonly id: string; readonly name: string }[];
  readonly onReparent: () => void;
  readonly onMove: (id: string, direction: 'up' | 'down') => void;

  readonly opSaving: boolean;
  readonly outcome: CollectionsOutcome;
  readonly onClearOutcome?: (() => void) | undefined;

  readonly deleteState: CollectionsDeleteState;
  readonly onArmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly onDelete: () => void;
  readonly onDeleteWithStrategy?: ((strategy: CollectionDeleteStrategy) => void) | undefined;

  readonly onRemoveWork?: ((workId: string) => void) | undefined;
  readonly onMoveWork?: ((workId: string, direction: 'left' | 'right') => void) | undefined;
  readonly onUpdateCollectionWorks?:
    ((collectionId: string, nextWorkIds: readonly string[]) => Promise<boolean>) | undefined;
  readonly onQuickAssignWork?:
    ((workId: string, collectionId: string) => Promise<boolean>) | undefined;
  readonly readOnly?: boolean;
  readonly collapsedIds?: ReadonlySet<string>;
  readonly onToggleCollapse?: (id: string) => void;

  readonly focusRequest?: string | null;
  readonly onFocused?: () => void;
}

type PickerFilter = 'all' | 'unassigned' | 'single' | 'series';

const graphemeSegmenter =
  typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null;

function countGraphemes(text: string): number {
  if (graphemeSegmenter === null) {
    return [...text].length;
  }
  let count = 0;
  for (const _seg of graphemeSegmenter.segment(text)) {
    count += 1;
  }
  return count;
}

export function CollectionsView(props: CollectionsViewProps): ReactElement {
  const text = messages.collections;
  const copy = u3Copy();
  const isEn = uiLanguage() === 'en';
  const rootRef = useRef<HTMLDivElement>(null);
  const treeListRef = useRef<HTMLDivElement>(null);
  const readOnly = props.readOnly === true;

  const [localCollapsed, setLocalCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const collapsedIds = props.collapsedIds ?? localCollapsed;
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [subFilter, setSubFilter] = useState<string>('all');

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [renameModalOpen, setRenameModalOpen] = useState(false);
  const [reparentModalOpen, setReparentModalOpen] = useState(false);
  const [pickerTargetColId, setPickerTargetColId] = useState<string | null>(null);
  const [dragWorkId, setDragWorkId] = useState<string | null>(null);
  const [dropHint, setDropHint] = useState<{
    readonly workId: string;
    readonly side: 'before' | 'after';
  } | null>(null);

  const expandParentIfCollapsed = (parentId: string): void => {
    if (parentId === '' || !collapsedIds.has(parentId)) {
      return;
    }
    if (props.onToggleCollapse !== undefined) {
      props.onToggleCollapse(parentId);
      return;
    }
    setLocalCollapsed((prev) => {
      if (!prev.has(parentId)) {
        return prev;
      }
      const next = new Set(prev);
      next.delete(parentId);
      return next;
    });
  };

  // 检测异步提交结束并自动收起弹窗（禁止在 effect 内同步 setState）
  const [prevCreating, setPrevCreating] = useState(props.creating);
  if (prevCreating !== props.creating) {
    setPrevCreating(props.creating);
    if (prevCreating && !props.creating && props.createError === null) {
      setCreateModalOpen(false);
      expandParentIfCollapsed(props.createParentId);
    }
  }

  const [prevOpSaving, setPrevOpSaving] = useState(props.opSaving);
  if (prevOpSaving !== props.opSaving) {
    setPrevOpSaving(props.opSaving);
    if (prevOpSaving && !props.opSaving && props.outcome?.kind === 'saved') {
      setRenameModalOpen(false);
      setReparentModalOpen(false);
      if (reparentModalOpen && props.reparentDraft !== '') {
        expandParentIfCollapsed(props.reparentDraft);
      }
    }
  }

  const currentSelectedId = props.selected?.id ?? null;
  const [prevSelectedId, setPrevSelectedId] = useState<string | null>(currentSelectedId);
  if (prevSelectedId !== currentSelectedId) {
    setPrevSelectedId(currentSelectedId);
    setRenameModalOpen(false);
    setReparentModalOpen(false);
    setPickerTargetColId(null);
    setSubFilter('all');
  }

  const handleToggleCollapse = (id: string): void => {
    if (props.onToggleCollapse !== undefined) {
      props.onToggleCollapse(id);
      return;
    }
    setLocalCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const { focusRequest, onFocused } = props;
  useEffect(() => {
    if (focusRequest === undefined || focusRequest === null) {
      return;
    }
    const selector =
      focusRequest === 'create-anchor' || focusRequest === '__create__'
        ? '[data-psb="collection-new-open"]'
        : `[data-psb-id="${focusRequest}"] button[data-psb="collection-select"]`;
    const target = rootRef.current?.querySelector<HTMLElement>(selector);
    target?.focus();
    onFocused?.();
  }, [focusRequest, onFocused]);

  const allCollections = useMemo(() => props.rows.map((row) => row.collection), [props.rows]);
  const collectionNameById = useMemo(
    () => new Map(allCollections.map((c) => [c.id, c.name])),
    [allCollections],
  );
  const rowById = useMemo(
    () => new Map(props.rows.map((row) => [row.collection.id, row])),
    [props.rows],
  );
  const childrenByParent = useMemo(() => {
    const map = new Map<string | null, (typeof allCollections)[number][]>();
    for (const col of allCollections) {
      const key =
        col.parentId !== null && collectionNameById.has(col.parentId) ? col.parentId : null;
      const list = map.get(key);
      if (list === undefined) {
        map.set(key, [col]);
      } else {
        list.push(col);
      }
    }
    return map;
  }, [allCollections, collectionNameById]);

  const workSummaryMap = useMemo(
    () => new Map((props.workSummaries ?? []).map((work) => [work.id, work])),
    [props.workSummaries],
  );

  const normalizedWorks: readonly WorkSummaryView[] = useMemo(() => {
    if (props.workSummaries !== undefined) {
      return props.workSummaries;
    }
    return props.works.map((work) => ({
      id: work.id,
      kind: 'single',
      title: work.title,
      badge: 'idle',
      coverAssetId: null,
    }));
  }, [props.workSummaries, props.works]);

  const collectionsOfWorkMap = useMemo(() => {
    const map = new Map<string, { readonly id: string; readonly name: string }[]>();
    for (const row of props.rows) {
      const col = row.collection;
      for (const workId of col.workIds) {
        const list = map.get(workId);
        const item = { id: col.id, name: col.name };
        if (list === undefined) {
          map.set(workId, [item]);
        } else {
          list.push(item);
        }
      }
    }
    return map;
  }, [props.rows]);

  const unassignedWorks = useMemo(
    () => normalizedWorks.filter((work) => (collectionsOfWorkMap.get(work.id)?.length ?? 0) === 0),
    [collectionsOfWorkMap, normalizedWorks],
  );

  const uniqueCountFor = (colId: string, includeDescendants: boolean): number => {
    const col = rowById.get(colId)?.collection;
    if (col === undefined) {
      return 0;
    }
    const seen = new Set<string>(col.workIds);
    if (includeDescendants) {
      for (const descId of descendantIds(allCollections, colId)) {
        const desc = rowById.get(descId)?.collection;
        if (desc !== undefined) {
          for (const wid of desc.workIds) {
            seen.add(wid);
          }
        }
      }
    }
    return seen.size;
  };

  const visibleRows = useMemo(
    () => filterVisibleTreeRows(props.rows, collapsedIds),
    [props.rows, collapsedIds],
  );

  const isUnassignedView = props.selectedId === UNASSIGNED_COLLECTION_ID;
  const selected = isUnassignedView ? null : props.selected;
  const selectedRow = selected === null ? undefined : rowById.get(selected.id);
  const directChildren = useMemo(
    () => (selected === null ? [] : (childrenByParent.get(selected.id) ?? [])),
    [childrenByParent, selected],
  );
  const effectiveSubFilter =
    selected !== null && directChildren.some((c) => c.id === subFilter) ? subFilter : 'all';
  const activeSubCol =
    effectiveSubFilter === 'all'
      ? null
      : (directChildren.find((c) => c.id === effectiveSubFilter) ?? null);
  const editableCol =
    selected === null
      ? null
      : activeSubCol !== null
        ? {
            id: activeSubCol.id,
            name: activeSubCol.name,
            workIds: activeSubCol.workIds,
            isSelectedCollection: false,
          }
        : directChildren.length === 0
          ? {
              id: selected.id,
              name: selected.name,
              workIds: selected.workIds,
              isSelectedCollection: true,
            }
          : null;

  const canRename =
    !readOnly &&
    selected !== null &&
    props.renameDraft.trim().length > 0 &&
    props.renameDraft.trim() !== selected.name;
  const canReparent =
    !readOnly &&
    selected !== null &&
    (props.reparentDraft === '' ? null : props.reparentDraft) !== selected.parentId;
  const nameOf = (id: string): string => workLabel(props.works, id);

  const openCreateModal = (presetParentId = ''): void => {
    if (readOnly) {
      return;
    }
    props.onCreateNameChange('');
    props.onCreateParentChange(presetParentId);
    setCreateModalOpen(true);
  };

  const openRenameModal = (): void => {
    if (readOnly || selected === null) {
      return;
    }
    props.onClearOutcome?.();
    props.onRenameDraftChange(selected.name);
    setRenameModalOpen(true);
  };

  const openReparentModal = (): void => {
    if (readOnly || selected === null) {
      return;
    }
    props.onClearOutcome?.();
    props.onReparentDraftChange(selected.parentId ?? '');
    setReparentModalOpen(true);
  };

  const targetAddColId = activeSubCol?.id ?? selected?.id ?? null;
  const openAddWorksPicker = (): void => {
    if (readOnly || targetAddColId === null) {
      return;
    }
    setPickerTargetColId(targetAddColId);
  };

  const handleTreeKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') {
      return;
    }
    const list = treeListRef.current;
    if (list === null) {
      return;
    }
    const items = Array.from(list.querySelectorAll<HTMLButtonElement>('.col-tree-item'));
    const active = document.activeElement?.closest<HTMLButtonElement>('.col-tree-item');
    const idx = active === null || active === undefined ? -1 : items.indexOf(active);
    if (idx < 0) {
      return;
    }
    event.preventDefault();
    const nextIdx =
      event.key === 'ArrowDown' ? Math.min(items.length - 1, idx + 1) : Math.max(0, idx - 1);
    items[nextIdx]?.focus();
  };

  const handleRemoveForTarget = (
    colId: string,
    currentWorkIds: readonly string[],
    workId: string,
  ): void => {
    if (readOnly || props.opSaving) {
      return;
    }
    if (selected !== null && colId === selected.id && props.onRemoveWork !== undefined) {
      props.onRemoveWork(workId);
      return;
    }
    if (props.onUpdateCollectionWorks !== undefined) {
      void props.onUpdateCollectionWorks(
        colId,
        currentWorkIds.filter((id) => id !== workId),
      );
    }
  };

  const handleMoveForTarget = (
    colId: string,
    currentWorkIds: readonly string[],
    workId: string,
    direction: 'left' | 'right',
  ): void => {
    if (readOnly || props.opSaving) {
      return;
    }
    if (selected !== null && colId === selected.id && props.onMoveWork !== undefined) {
      props.onMoveWork(workId, direction);
      return;
    }
    if (props.onUpdateCollectionWorks !== undefined) {
      const idx = currentWorkIds.indexOf(workId);
      const swapIdx = direction === 'left' ? idx - 1 : idx + 1;
      if (idx < 0 || swapIdx < 0 || swapIdx >= currentWorkIds.length) {
        return;
      }
      const next = [...currentWorkIds];
      const a = next[idx];
      const b = next[swapIdx];
      if (a === undefined || b === undefined) {
        return;
      }
      next[idx] = b;
      next[swapIdx] = a;
      void props.onUpdateCollectionWorks(colId, next);
    }
  };

  const handleReorderDrop = (
    colId: string,
    currentWorkIds: readonly string[],
    fromId: string,
    toId: string,
    side: 'before' | 'after',
  ): void => {
    if (
      readOnly ||
      props.opSaving ||
      fromId === toId ||
      props.onUpdateCollectionWorks === undefined
    ) {
      return;
    }
    const fromIdx = currentWorkIds.indexOf(fromId);
    const toIdx = currentWorkIds.indexOf(toId);
    if (fromIdx < 0 || toIdx < 0) {
      return;
    }
    const next = currentWorkIds.filter((id) => id !== fromId);
    let insertIdx = next.indexOf(toId);
    if (side === 'after') {
      insertIdx += 1;
    }
    next.splice(insertIdx, 0, fromId);
    void props.onUpdateCollectionWorks(colId, next);
  };

  const renderEditableGrid = (
    targetColId: string,
    targetColName: string,
    workIds: readonly string[],
  ): ReactElement => {
    if (workIds.length === 0) {
      return (
        <div className="col-empty-box empty-state" data-psb="collection-works-empty">
          <span>
            {isEn
              ? `No works in "${targetColName}" yet.`
              : `「${targetColName}」还没有放入作品（${text.worksEmpty}）`}
          </span>
          {readOnly ? null : (
            <button
              className="btn btn-primary btn-with-icon"
              data-psb="collection-empty-add"
              disabled={props.opSaving}
              id="col-empty-add"
              onClick={openAddWorksPicker}
              type="button"
            >
              <IconPlus size={14} />
              <span>{isEn ? 'Add works' : '添加作品'}</span>
            </button>
          )}
        </div>
      );
    }

    const canMutateTarget =
      !readOnly &&
      !props.opSaving &&
      ((selected !== null && targetColId === selected.id && props.onRemoveWork !== undefined) ||
        props.onUpdateCollectionWorks !== undefined);
    const canReorderTarget =
      !readOnly &&
      !props.opSaving &&
      ((selected !== null && targetColId === selected.id && props.onMoveWork !== undefined) ||
        props.onUpdateCollectionWorks !== undefined);

    return (
      <div className="col-works-grid" data-psb="collection-works-grid">
        {workIds.map((workId, idx) => {
          const summary = workSummaryMap.get(workId);
          const title = (summary?.title ?? nameOf(workId)).trim() || copy.common.untitledWork;
          const otherCols = (collectionsOfWorkMap.get(workId) ?? []).filter(
            (c) => c.id !== targetColId,
          );
          const kindLabel =
            summary?.kind === 'series' ? copy.media.kindSeries : copy.media.kindSingle;
          const subMeta = [
            kindLabel,
            otherCols.length > 0
              ? `${isEn ? 'Also in ' : '亦在 '}${otherCols.map((c) => c.name).join('、')}`
              : '',
          ]
            .filter((part) => part.length > 0)
            .join(' · ');

          const isDropTarget = dropHint?.workId === workId;

          return (
            <div
              className="col-work-card"
              data-dragging={dragWorkId === workId ? 'true' : undefined}
              data-drop-side={isDropTarget ? dropHint.side : undefined}
              data-psb="collection-work-item"
              data-work-id={workId}
              draggable={!readOnly && props.onUpdateCollectionWorks !== undefined}
              key={workId}
              onDragEnd={() => {
                setDragWorkId(null);
                setDropHint(null);
              }}
              onDragLeave={() => {
                if (dropHint?.workId === workId) {
                  setDropHint(null);
                }
              }}
              onDragOver={(event) => {
                if (
                  dragWorkId === null ||
                  dragWorkId === workId ||
                  props.onUpdateCollectionWorks === undefined
                ) {
                  return;
                }
                event.preventDefault();
                const rect = event.currentTarget.getBoundingClientRect();
                const side = event.clientX < rect.left + rect.width / 2 ? 'before' : 'after';
                setDropHint({ workId, side });
              }}
              onDragStart={(event) => {
                if (readOnly || props.onUpdateCollectionWorks === undefined) {
                  return;
                }
                setDragWorkId(workId);
                if (event.dataTransfer !== null) {
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('text/plain', workId);
                }
              }}
              onDrop={(event) => {
                event.preventDefault();
                const fromId = dragWorkId ?? event.dataTransfer?.getData('text/plain') ?? '';
                const side = dropHint?.workId === workId ? dropHint.side : 'before';
                setDragWorkId(null);
                setDropHint(null);
                if (fromId !== '' && fromId !== workId) {
                  handleReorderDrop(targetColId, workIds, fromId, workId, side);
                }
              }}
            >
              <div className="col-work-stage">
                <a
                  aria-label={`${isEn ? 'Edit' : '打开作品'} ${title}`}
                  className="col-work-stage-link"
                  href={workEditorHash(workId)}
                >
                  <WorkThumb assetId={summary?.coverAssetId ?? null} title={title} />
                </a>
                <span className="col-order-idx num">{String(idx + 1).padStart(2, '0')}</span>
                <div
                  aria-label={isEn ? `${title} actions` : `${title} 排序与操作`}
                  className="col-card-actions"
                  role="toolbar"
                >
                  {canReorderTarget ? (
                    <>
                      <button
                        aria-label={`${copy.collections.moveWorkLeft} ${title}`}
                        className="icon-btn icon-btn-sm"
                        disabled={idx === 0 || props.opSaving}
                        onClick={() => handleMoveForTarget(targetColId, workIds, workId, 'left')}
                        title={copy.collections.moveWorkLeft}
                        type="button"
                      >
                        <IconMiniChevronLeft />
                      </button>
                      <button
                        aria-label={`${copy.collections.moveWorkRight} ${title}`}
                        className="icon-btn icon-btn-sm"
                        disabled={idx === workIds.length - 1 || props.opSaving}
                        onClick={() => handleMoveForTarget(targetColId, workIds, workId, 'right')}
                        title={copy.collections.moveWorkRight}
                        type="button"
                      >
                        <IconMiniChevronRight />
                      </button>
                    </>
                  ) : null}
                  <a
                    aria-label={`${isEn ? 'Edit' : '编辑'} ${title}`}
                    className="icon-btn icon-btn-sm"
                    href={workEditorHash(workId)}
                    title={isEn ? 'Edit work' : '编辑作品'}
                  >
                    <IconMiniEdit />
                  </a>
                  {canMutateTarget ? (
                    <button
                      aria-label={
                        isEn
                          ? `Remove ${title} from ${targetColName}`
                          : `从 ${targetColName} 移出 ${title}`
                      }
                      className="icon-btn icon-btn-sm icon-btn-danger"
                      data-psb="collection-work-remove"
                      disabled={props.opSaving}
                      onClick={() => handleRemoveForTarget(targetColId, workIds, workId)}
                      title={
                        isEn
                          ? 'Remove from collection (work stays safe)'
                          : '从本合集移出（不删作品）'
                      }
                      type="button"
                    >
                      <IconMiniX />
                    </button>
                  ) : null}
                </div>
              </div>
              <a className="col-work-foot col-work-foot-link" href={workEditorHash(workId)}>
                <div style={{ minWidth: 0 }}>
                  <div className="col-work-name">{title}</div>
                  <div className="col-work-sub">{subMeta}</div>
                </div>
              </a>
            </div>
          );
        })}
      </div>
    );
  };

  const renderParentSummaryView = (): ReactElement | null => {
    if (selected === null) {
      return null;
    }
    const directIds = selected.workIds;
    const seen = new Set<string>(directIds);
    const summaryItems: {
      readonly workId: string;
      readonly belongSubs: readonly (typeof directChildren)[number][];
    }[] = [];

    for (const sub of directChildren) {
      for (const wid of sub.workIds) {
        if (seen.has(wid)) {
          continue;
        }
        seen.add(wid);
        const belongSubs = directChildren.filter((child) => child.workIds.includes(wid));
        summaryItems.push({ workId: wid, belongSubs });
      }
    }

    return (
      <>
        {directIds.length > 0 ? (
          <section className="col-section">
            <div className="col-sec-head">
              <IconMiniLayers />
              <span>
                {isEn ? `Direct works (${directIds.length})` : `本层直接收录 (${directIds.length})`}
              </span>
            </div>
            {renderEditableGrid(selected.id, selected.name, directIds)}
          </section>
        ) : null}

        <section className="col-section">
          {directIds.length > 0 ? (
            <div className="col-sec-head">
              <IconMiniFolder />
              <span>
                {isEn
                  ? `From sub-collections (${summaryItems.length})`
                  : `来自下级子合集的作品 (${summaryItems.length})`}
              </span>
            </div>
          ) : null}

          {summaryItems.length === 0 && directIds.length === 0 ? (
            <div className="col-empty-box empty-state" data-psb="collection-works-empty">
              <span>
                {isEn
                  ? 'No works in sub-collections yet. Pick a sub-collection chip above to add works.'
                  : '各子合集内暂无作品，可先点上方子分类或右侧「添加作品」'}
              </span>
              {readOnly ? null : (
                <button
                  className="btn btn-primary btn-with-icon"
                  data-psb="collection-empty-add"
                  disabled={props.opSaving}
                  id="col-empty-add"
                  onClick={openAddWorksPicker}
                  type="button"
                >
                  <IconPlus size={14} />
                  <span>{isEn ? 'Add works' : '添加作品'}</span>
                </button>
              )}
            </div>
          ) : summaryItems.length > 0 ? (
            <div className="col-works-grid" data-psb="collection-works-grid">
              {summaryItems.map(({ workId, belongSubs }) => {
                const summary = workSummaryMap.get(workId);
                const title = (summary?.title ?? nameOf(workId)).trim() || copy.common.untitledWork;
                const kindLabel =
                  summary?.kind === 'series' ? copy.media.kindSeries : copy.media.kindSingle;
                return (
                  <div className="col-work-card" data-psb="collection-work-item" key={workId}>
                    <div className="col-work-stage">
                      <a
                        aria-label={`${isEn ? 'Edit' : '打开作品'} ${title}`}
                        className="col-work-stage-link"
                        href={workEditorHash(workId)}
                      >
                        <WorkThumb assetId={summary?.coverAssetId ?? null} title={title} />
                      </a>
                      <div className="col-card-actions">
                        <a
                          aria-label={`${isEn ? 'Edit' : '编辑'} ${title}`}
                          className="icon-btn icon-btn-sm"
                          href={workEditorHash(workId)}
                          title={isEn ? 'Edit work' : '编辑作品'}
                        >
                          <IconMiniEdit />
                        </a>
                      </div>
                    </div>
                    <div className="col-work-foot">
                      <a
                        className="col-work-foot-link"
                        href={workEditorHash(workId)}
                        style={{ minWidth: 0, flex: 1 }}
                      >
                        <div className="col-work-name">{title}</div>
                        <div className="col-work-sub">{kindLabel}</div>
                      </a>
                      <div className="col-work-badges">
                        {belongSubs.map((sc) => (
                          <button
                            className="col-mini-tag"
                            key={sc.id}
                            onClick={() => setSubFilter(sc.id)}
                            type="button"
                          >
                            {sc.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      </>
    );
  };

  const renderDeleteBlockedText = (): string | null => {
    const ds = props.deleteState;
    if (ds.phase !== 'failed') {
      return null;
    }
    if (ds.children !== undefined) {
      const names = ds.children
        .map((childId) => collectionNameById.get(childId) ?? childId)
        .join('、');
      return `${text.deleteBlocked}${interpolate(text.deleteChildren, { names })}`;
    }
    if (ds.paths !== undefined) {
      return `${text.deleteBlockedReferenced}${interpolate(text.deleteReferencedPaths, {
        paths: ds.paths.join('、'),
      })}`;
    }
    return `${text.saveFailed}：${errorKindLabels[ds.errorKind]}`;
  };

  const deleteBlockedText = renderDeleteBlockedText();
  const pickerTargetCollection =
    pickerTargetColId === null ? null : (rowById.get(pickerTargetColId)?.collection ?? null);
  const showUnassignedSidebarEntry = unassignedWorks.length > 0 || isUnassignedView;

  return (
    <div
      className="collections-wrap"
      data-left-collapsed={leftCollapsed ? 'true' : undefined}
      data-psb="collections-page"
      id="view-collections"
      ref={rootRef}
    >
      <aside aria-label={text.heading} className="col-sidebar" id="col-sidebar">
        <div className="col-side-head">
          <h2 className="col-side-title">{text.heading}</h2>
          <button
            className="btn btn-primary btn-sm btn-with-icon"
            data-psb="collection-new-open"
            disabled={readOnly}
            id="col-new-btn"
            onClick={() => openCreateModal('')}
            type="button"
          >
            <IconPlus size={13} />
            <span>{isEn ? 'New' : '新建'}</span>
          </button>
        </div>

        <div
          aria-label={text.treeLabel}
          className="col-tree-list col-list"
          data-psb="collection-tree"
          id="col-tree-list"
          onKeyDown={handleTreeKeyDown}
          ref={treeListRef}
          role="tree"
        >
          {visibleRows.length === 0 ? (
            <div className="col-tree-empty" data-psb="collection-tree-empty">
              {text.emptyTitle}
            </div>
          ) : (
            <CollectionTreeItems
              collapsedIds={collapsedIds}
              isUnassignedView={isUnassignedView}
              onSelect={props.onSelect}
              onToggleCollapse={handleToggleCollapse}
              rows={visibleRows}
              selectedId={props.selectedId}
              uniqueCountFor={uniqueCountFor}
            />
          )}
        </div>

        {showUnassignedSidebarEntry ? (
          <div className="col-side-foot">
            <button
              aria-current={isUnassignedView ? 'true' : undefined}
              className={`col-tree-item col-unassigned-btn${isUnassignedView ? ' active' : ''}`}
              data-psb="collection-unassigned-entry"
              id="col-unassigned-btn"
              onClick={() => props.onSelect(UNASSIGNED_COLLECTION_ID)}
              type="button"
            >
              <span className="col-tree-label">
                <IconMiniImage />
                <span>{isEn ? 'Unassigned' : '未归类作品'}</span>
              </span>
              <span className="col-count-pill col-count-badge num">{unassignedWorks.length}</span>
            </button>
          </div>
        ) : null}
      </aside>

      <section
        aria-label={text.detailHeading}
        className="col-main"
        data-psb="collection-detail"
        id="col-main"
      >
        {readOnly ? (
          <div className="col-readonly-bar" data-psb="collections-readonly" role="status">
            {copy.common.readonlyBanner}
          </div>
        ) : null}

        {deleteBlockedText !== null ? (
          <div className="col-error-bar" role="alert">
            <span>{deleteBlockedText}</span>
            <button
              className="btn btn-sm"
              data-psb="collection-delete-cancel"
              onClick={props.onCancelDelete}
              type="button"
            >
              {text.deleteCancel}
            </button>
          </div>
        ) : props.outcome?.kind === 'failed' && !renameModalOpen && !reparentModalOpen ? (
          <div className="col-error-bar" role="alert">
            <span>
              {text.saveFailed}：{props.outcome.detail ?? errorKindLabels[props.outcome.errorKind]}
            </span>
            {props.onClearOutcome === undefined ? null : (
              <button
                aria-label={copy.common.close}
                className="icon-btn icon-btn-sm"
                onClick={props.onClearOutcome}
                title={copy.common.close}
                type="button"
              >
                ✕
              </button>
            )}
          </div>
        ) : null}

        {isUnassignedView ? (
          <>
            <header className="col-header col-main-head">
              <div className="col-header-main">
                <div className="col-title-line">
                  <SidebarFoldButton
                    collapsed={leftCollapsed}
                    isEn={isEn}
                    onToggle={() => setLeftCollapsed((prev) => !prev)}
                  />
                  <h1 className="col-title">{isEn ? 'Unassigned works' : '未归类作品'}</h1>
                  <span className="col-count-badge num">
                    {isEn ? `${unassignedWorks.length}` : `${unassignedWorks.length} 件`}
                  </span>
                </div>
              </div>
            </header>
            <div className="col-scroll">
              {unassignedWorks.length === 0 ? (
                <div className="col-empty-box empty-state">
                  <strong>
                    {isEn ? 'All works are assigned to collections' : '所有作品均已归入合集'}
                  </strong>
                </div>
              ) : (
                <div
                  className="col-works-grid col-unassigned-grid"
                  data-psb="collection-unassigned-grid"
                >
                  {unassignedWorks.map((work) => {
                    const title = work.title.trim() || copy.common.untitledWork;
                    const kindLabel =
                      work.kind === 'series' ? copy.media.kindSeries : copy.media.kindSingle;
                    return (
                      <div
                        className="col-work-card"
                        data-psb="collection-unassigned-card"
                        key={work.id}
                      >
                        <div className="col-work-stage">
                          <a
                            aria-label={`${isEn ? 'Edit' : '打开作品'} ${title}`}
                            className="col-work-stage-link"
                            href={workEditorHash(work.id)}
                          >
                            <WorkThumb assetId={work.coverAssetId} title={title} />
                          </a>
                          <div className="col-card-actions">
                            <a
                              aria-label={`${isEn ? 'Edit' : '编辑'} ${title}`}
                              className="icon-btn icon-btn-sm"
                              href={workEditorHash(work.id)}
                              title={isEn ? 'Edit work' : '编辑作品'}
                            >
                              <IconMiniEdit />
                            </a>
                          </div>
                        </div>
                        <div className="col-work-foot col-work-foot-stack">
                          <div className="col-work-title-row">
                            <a
                              className="col-work-name col-work-foot-link"
                              href={workEditorHash(work.id)}
                            >
                              {title}
                            </a>
                            <span className="col-work-kind">{kindLabel}</span>
                          </div>
                          {props.rows.length > 0 ? (
                            <select
                              aria-label={
                                isEn ? `Assign ${title} to collection` : `将 ${title} 归入合集`
                              }
                              className="field-select col-quick-assign"
                              data-psb="collection-quick-assign"
                              disabled={readOnly || props.opSaving}
                              onChange={(event: ChangeEvent<HTMLSelectElement>) => {
                                const cid = event.target.value;
                                if (cid === '' || readOnly) {
                                  return;
                                }
                                if (props.onQuickAssignWork !== undefined) {
                                  void props.onQuickAssignWork(work.id, cid);
                                  return;
                                }
                                const targetCol = rowById.get(cid)?.collection;
                                if (
                                  targetCol !== undefined &&
                                  props.onUpdateCollectionWorks !== undefined
                                ) {
                                  void props.onUpdateCollectionWorks(cid, [
                                    ...targetCol.workIds,
                                    work.id,
                                  ]);
                                }
                              }}
                              value=""
                            >
                              <option value="">{isEn ? 'Move to collection…' : '归入合集…'}</option>
                              {props.rows.map((row) => (
                                <option key={row.collection.id} value={row.collection.id}>
                                  {`${row.depth > 0 ? `${'  '.repeat(row.depth - 1)}└ ` : ''}${row.collection.name}`}
                                </option>
                              ))}
                            </select>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </>
        ) : selected === null ? (
          <>
            <header className="col-header col-main-head">
              <div className="col-header-main">
                <div className="col-title-line">
                  <SidebarFoldButton
                    collapsed={leftCollapsed}
                    isEn={isEn}
                    onToggle={() => setLeftCollapsed((prev) => !prev)}
                  />
                  <h1 className="col-title">{text.heading}</h1>
                </div>
              </div>
            </header>
            <div className="col-scroll">
              <div className="col-empty-box empty-state">
                <strong>{props.rows.length === 0 ? text.emptyTitle : text.detailEmpty}</strong>
                <span>{text.emptyDescription}</span>
                {readOnly ? null : (
                  <button
                    className="btn btn-primary btn-with-icon"
                    onClick={() => openCreateModal('')}
                    type="button"
                  >
                    <IconPlus size={14} />
                    <span>{copy.collections.newRootBtn}</span>
                  </button>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <header className="col-header col-main-head">
              <div className="col-header-main">
                <div className="col-title-line">
                  <SidebarFoldButton
                    collapsed={leftCollapsed}
                    isEn={isEn}
                    onToggle={() => setLeftCollapsed((prev) => !prev)}
                  />
                  {selected.parentId !== null && selected.parentName !== null ? (
                    <button
                      className="btn btn-sm col-crumb-btn"
                      data-psb="collection-crumb-parent"
                      id="col-crumb-parent"
                      onClick={() => {
                        if (selected.parentId !== null) {
                          props.onSelect(selected.parentId);
                        }
                      }}
                      type="button"
                    >
                      {selected.parentName} /
                    </button>
                  ) : null}
                  <h1 className="col-title">{selected.name}</h1>
                  <span className="col-count-badge num">
                    {isEn
                      ? `${uniqueCountFor(selected.id, true)}`
                      : `${uniqueCountFor(selected.id, true)} 件`}
                  </span>
                </div>
                {directChildren.length > 0 ? (
                  <div className="col-subhint">
                    {isEn
                      ? `${directChildren.length} sub-collection(s)`
                      : `包含 ${directChildren.length} 个子合集`}
                  </div>
                ) : selected.parentName !== null ? (
                  <div className="col-subhint">
                    {isEn ? `Under "${selected.parentName}"` : `隶属「${selected.parentName}」`}
                  </div>
                ) : null}
              </div>

              <div className="col-header-actions">
                <button
                  className="btn btn-primary btn-with-icon"
                  data-psb="collection-add-works"
                  disabled={readOnly || props.opSaving}
                  id="col-pick-add"
                  onClick={openAddWorksPicker}
                  type="button"
                >
                  <IconPlus size={14} />
                  <span>{isEn ? 'Add works' : '添加作品'}</span>
                </button>

                <Menu.Root>
                  <Menu.Trigger
                    className="btn btn-with-icon"
                    data-psb="collection-manage-btn"
                    disabled={readOnly || props.opSaving}
                    id="col-manage-btn"
                  >
                    <span>{isEn ? 'Manage' : '管理'}</span>
                    <IconChevronDown size={13} />
                  </Menu.Trigger>
                  <Menu.Portal className="psb-dialog-portal">
                    <Menu.Positioner
                      align="end"
                      className="col-manage-positioner"
                      side="bottom"
                      sideOffset={6}
                    >
                      <Menu.Popup
                        className="dropdown-popover col-manage-popover"
                        data-psb="collection-manage-popover"
                      >
                        <Menu.Item
                          className="popover-item"
                          data-psb="collection-menu-rename"
                          disabled={readOnly || props.opSaving}
                          onClick={openRenameModal}
                        >
                          <span className="popover-item-main">
                            <IconMiniEdit />
                            <span>{isEn ? 'Rename collection…' : '重命名合集…'}</span>
                          </span>
                        </Menu.Item>
                        <Menu.Item
                          className="popover-item"
                          data-psb="collection-menu-reparent"
                          disabled={readOnly || props.opSaving}
                          onClick={openReparentModal}
                        >
                          <span className="popover-item-main">
                            <IconMiniFolder />
                            <span>{isEn ? 'Change parent…' : '调整上级合集…'}</span>
                          </span>
                        </Menu.Item>
                        <Menu.Item
                          className="popover-item"
                          data-psb="collection-menu-new-child"
                          disabled={readOnly || props.opSaving}
                          onClick={() => openCreateModal(selected.id)}
                        >
                          <span className="popover-item-main">
                            <IconPlus size={14} />
                            <span>{isEn ? 'New sub-collection…' : '新建子合集…'}</span>
                          </span>
                        </Menu.Item>
                        <div className="popover-sep" role="separator" />
                        <Menu.Item
                          className="popover-item"
                          data-psb="collection-up"
                          disabled={readOnly || props.opSaving || selectedRow?.canMoveUp !== true}
                          onClick={() => props.onMove(selected.id, 'up')}
                        >
                          <span className="popover-item-main">
                            <IconMiniArrowUp />
                            <span>{isEn ? 'Move up among siblings' : '在同级中上移'}</span>
                          </span>
                        </Menu.Item>
                        <Menu.Item
                          className="popover-item"
                          data-psb="collection-down"
                          disabled={readOnly || props.opSaving || selectedRow?.canMoveDown !== true}
                          onClick={() => props.onMove(selected.id, 'down')}
                        >
                          <span className="popover-item-main">
                            <IconMiniArrowDown />
                            <span>{isEn ? 'Move down among siblings' : '在同级中下移'}</span>
                          </span>
                        </Menu.Item>
                        <div className="popover-sep" role="separator" />
                        <Menu.Item
                          className="popover-item popover-item-danger"
                          data-psb="collection-delete"
                          disabled={readOnly || props.opSaving}
                          onClick={props.onArmDelete}
                        >
                          <span className="popover-item-main">
                            <IconTrash size={14} />
                            <span>{isEn ? 'Delete collection…' : '删除合集…'}</span>
                          </span>
                        </Menu.Item>
                      </Menu.Popup>
                    </Menu.Positioner>
                  </Menu.Portal>
                </Menu.Root>
              </div>
            </header>

            {directChildren.length > 0 ? (
              <div
                aria-label={isEn ? 'Filter by sub-collection' : '按子合集筛选'}
                className="col-subchips-bar"
                role="group"
              >
                <button
                  aria-pressed={effectiveSubFilter === 'all'}
                  className="col-chip"
                  onClick={() => setSubFilter('all')}
                  type="button"
                >
                  <span>{isEn ? 'All works' : '全部汇总'}</span>
                  <span className="col-chip-cnt num">{uniqueCountFor(selected.id, true)}</span>
                </button>
                {directChildren.map((sub) => (
                  <button
                    aria-pressed={effectiveSubFilter === sub.id}
                    className="col-chip"
                    key={sub.id}
                    onClick={() => setSubFilter(sub.id)}
                    type="button"
                  >
                    <span>{sub.name}</span>
                    <span className="col-chip-cnt num">{uniqueCountFor(sub.id, true)}</span>
                  </button>
                ))}
                {activeSubCol !== null ? (
                  <button
                    className="btn btn-sm col-chip-action"
                    onClick={() => {
                      setSubFilter('all');
                      props.onSelect(activeSubCol.id);
                    }}
                    type="button"
                  >
                    {isEn
                      ? `Manage "${activeSubCol.name}" →`
                      : `进入「${activeSubCol.name}」管理 →`}
                  </button>
                ) : null}
                <button
                  className="btn btn-sm btn-with-icon col-chip-action"
                  disabled={readOnly}
                  onClick={() => openCreateModal(selected.id)}
                  type="button"
                >
                  <IconPlus size={13} />
                  <span>{isEn ? 'New sub-collection' : '新建子合集'}</span>
                </button>
              </div>
            ) : null}

            <div className="col-scroll">
              {editableCol !== null
                ? renderEditableGrid(editableCol.id, editableCol.name, editableCol.workIds)
                : renderParentSummaryView()}
            </div>
          </>
        )}
      </section>

      {/* 新建合集弹窗 */}
      <NativeModalDialog
        className="col-modal-narrow"
        dataPsb="collection-create-dialog"
        dismissible={!props.creating}
        id="new-col-modal"
        labelledBy="nc-modal-title"
        onClose={() => {
          if (!props.creating) {
            setCreateModalOpen(false);
          }
        }}
        open={createModalOpen}
      >
        <div className="col-modal-head">
          <h1 className="col-modal-title" id="nc-modal-title">
            {copy.collections.newDialogTitle}
          </h1>
          <button
            aria-label={copy.common.close}
            className="icon-btn icon-btn-sm"
            disabled={props.creating}
            id="new-col-close"
            onClick={() => setCreateModalOpen(false)}
            title={copy.common.close}
            type="button"
          >
            ✕
          </button>
        </div>
        <div className="col-modal-body">
          <div className="insp-row">
            <div className="insp-label-bar">
              <label className="insp-label" htmlFor="nc-name">
                {copy.collections.nameLabel}
              </label>
              <span className="insp-count num" id="nc-name-cnt">
                {countGraphemes(props.createName)}/20
              </span>
            </div>
            <input
              className="field-input"
              data-psb="collection-create-name"
              disabled={readOnly || props.creating}
              id="nc-name"
              maxLength={20}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                props.onCreateNameChange(event.target.value)
              }
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !readOnly &&
                  !props.creating &&
                  props.createName.trim().length > 0
                ) {
                  event.preventDefault();
                  props.onCreate();
                }
              }}
              placeholder={copy.collections.namePlaceholder}
              type="text"
              value={props.createName}
            />
          </div>
          <div className="insp-row">
            <label className="insp-label" htmlFor="nc-parent">
              {copy.collections.parentLabel}
            </label>
            <select
              className="field-select"
              data-psb="collection-create-parent"
              disabled={readOnly || props.creating}
              id="nc-parent"
              onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                props.onCreateParentChange(event.target.value)
              }
              value={props.createParentId}
            >
              <option value="">{text.parentRoot}</option>
              {props.createParentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
          </div>
          {props.createError !== null ? (
            <p className="col-modal-error" role="alert">
              {text.createFailed}：{errorKindLabels[props.createError]}
            </p>
          ) : null}
        </div>
        <div className="picker-foot">
          <button
            className="btn"
            disabled={props.creating}
            id="new-col-cancel"
            onClick={() => setCreateModalOpen(false)}
            type="button"
          >
            {copy.common.cancel}
          </button>
          <button
            className="btn btn-primary"
            data-psb="collection-create"
            disabled={readOnly || props.creating || props.createName.trim().length === 0}
            id="new-col-confirm"
            onClick={props.onCreate}
            type="button"
          >
            {props.creating ? text.creating : isEn ? 'Create' : '创建'}
          </button>
        </div>
      </NativeModalDialog>

      {/* 重命名合集弹窗 */}
      <NativeModalDialog
        className="col-modal-narrow"
        dataPsb="collection-rename-dialog"
        dismissible={!props.opSaving}
        id="rename-col-modal"
        labelledBy="rc-modal-title"
        onClose={() => {
          if (!props.opSaving) {
            setRenameModalOpen(false);
          }
        }}
        open={renameModalOpen && selected !== null}
      >
        <div className="col-modal-head">
          <h1 className="col-modal-title" id="rc-modal-title">
            {isEn ? 'Rename collection' : '重命名合集'}
          </h1>
          <button
            aria-label={copy.common.close}
            className="icon-btn icon-btn-sm"
            disabled={props.opSaving}
            onClick={() => setRenameModalOpen(false)}
            title={copy.common.close}
            type="button"
          >
            ✕
          </button>
        </div>
        <div className="col-modal-body">
          <div className="insp-row">
            <div className="insp-label-bar">
              <label className="insp-label" htmlFor="rc-name">
                {copy.collections.nameLabel}
              </label>
              <span className="insp-count num">{countGraphemes(props.renameDraft)}/20</span>
            </div>
            <input
              className="field-input"
              data-psb="collection-rename-input"
              disabled={readOnly || props.opSaving}
              id="rc-name"
              maxLength={20}
              onChange={(event: ChangeEvent<HTMLInputElement>) =>
                props.onRenameDraftChange(event.target.value)
              }
              onKeyDown={(event) => {
                if (event.key === 'Enter' && canRename && !props.opSaving) {
                  event.preventDefault();
                  props.onRename();
                }
              }}
              type="text"
              value={props.renameDraft}
            />
          </div>
          {props.outcome?.kind === 'failed' ? (
            <p className="col-modal-error" role="alert">
              {text.saveFailed}：{props.outcome.detail ?? errorKindLabels[props.outcome.errorKind]}
            </p>
          ) : null}
        </div>
        <div className="picker-foot">
          <button
            className="btn"
            disabled={props.opSaving}
            onClick={() => setRenameModalOpen(false)}
            type="button"
          >
            {copy.common.cancel}
          </button>
          <button
            className="btn btn-primary"
            data-psb="collection-rename"
            disabled={!canRename || props.opSaving}
            onClick={props.onRename}
            type="button"
          >
            {props.opSaving ? text.saving : text.rename}
          </button>
        </div>
      </NativeModalDialog>

      {/* 调整上级合集弹窗 */}
      <NativeModalDialog
        className="col-modal-narrow"
        dataPsb="collection-reparent-dialog"
        dismissible={!props.opSaving}
        id="reparent-col-modal"
        labelledBy="rp-modal-title"
        onClose={() => {
          if (!props.opSaving) {
            setReparentModalOpen(false);
          }
        }}
        open={reparentModalOpen && selected !== null}
      >
        <div className="col-modal-head">
          <h1 className="col-modal-title" id="rp-modal-title">
            {isEn ? 'Change parent collection' : '调整上级合集'}
          </h1>
          <button
            aria-label={copy.common.close}
            className="icon-btn icon-btn-sm"
            disabled={props.opSaving}
            onClick={() => setReparentModalOpen(false)}
            title={copy.common.close}
            type="button"
          >
            ✕
          </button>
        </div>
        <div className="col-modal-body">
          <div className="insp-row">
            <label className="insp-label" htmlFor="rp-parent">
              {text.reparentLabel}
            </label>
            <select
              className="field-select"
              data-psb="collection-reparent-select"
              disabled={readOnly || props.opSaving}
              id="rp-parent"
              onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                props.onReparentDraftChange(event.target.value)
              }
              value={props.reparentDraft}
            >
              <option value="">{text.parentRoot}</option>
              {props.reparentOptions.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                </option>
              ))}
            </select>
            <div className="col-modal-hint">{text.reparentHint}</div>
          </div>
          {props.outcome?.kind === 'failed' ? (
            <p className="col-modal-error" role="alert">
              {text.saveFailed}：{props.outcome.detail ?? errorKindLabels[props.outcome.errorKind]}
            </p>
          ) : null}
        </div>
        <div className="picker-foot">
          <button
            className="btn"
            disabled={props.opSaving}
            onClick={() => setReparentModalOpen(false)}
            type="button"
          >
            {copy.common.cancel}
          </button>
          <button
            className="btn btn-primary"
            data-psb="collection-reparent"
            disabled={!canReparent || props.opSaving}
            onClick={props.onReparent}
            type="button"
          >
            {props.opSaving ? text.saving : text.reparent}
          </button>
        </div>
      </NativeModalDialog>

      {/* 添加作品多选弹窗 */}
      {pickerTargetCollection !== null ? (
        <WorkMultiPickerDialog
          collectionsOfWorkMap={collectionsOfWorkMap}
          isEn={isEn}
          onClose={() => setPickerTargetColId(null)}
          onConfirm={async (nextWorkIds) => {
            if (readOnly || props.onUpdateCollectionWorks === undefined) {
              return false;
            }
            return props.onUpdateCollectionWorks(pickerTargetCollection.id, nextWorkIds);
          }}
          readOnly={readOnly}
          targetCollection={pickerTargetCollection}
          works={normalizedWorks}
        />
      ) : null}

      {/* 删除合集安全确认弹窗 */}
      {selected !== null && props.deleteState.phase !== 'idle' ? (
        <DeleteCollectionDialog
          allCollections={allCollections}
          blockedText={deleteBlockedText}
          childCollections={directChildren}
          collectionsOfWorkMap={collectionsOfWorkMap}
          deleteState={props.deleteState}
          isEn={isEn}
          onCancel={props.onCancelDelete}
          onConfirmDirect={props.onDelete}
          onConfirmWithStrategy={props.onDeleteWithStrategy}
          readOnly={readOnly}
          reparentTargets={props.reparentOptions}
          selected={selected}
        />
      ) : null}
    </div>
  );
}

function CollectionTreeItems(props: {
  readonly rows: readonly CollectionTreeRow[];
  readonly selectedId: string | null;
  readonly isUnassignedView: boolean;
  readonly collapsedIds: ReadonlySet<string>;
  readonly uniqueCountFor: (colId: string, includeDescendants: boolean) => number;
  readonly onSelect: (id: string) => void;
  readonly onToggleCollapse: (id: string) => void;
}): ReactElement {
  const { rows } = props;
  const elements: ReactElement[] = [];
  let index = 0;

  while (index < rows.length) {
    const row = rows[index];
    if (row === undefined) {
      break;
    }
    const col = row.collection;
    const selected = !props.isUnassignedView && col.id === props.selectedId;
    const isCollapsed = props.collapsedIds.has(col.id);
    const hasChildren = row.hasChildren === true;
    const count = props.uniqueCountFor(col.id, true);

    elements.push(
      <div
        aria-expanded={hasChildren ? !isCollapsed : undefined}
        className="col-tree-row"
        data-depth={row.depth}
        data-psb="collection-row"
        data-psb-id={col.id}
        data-selected={selected ? 'true' : 'false'}
        key={col.id}
        role="treeitem"
      >
        {hasChildren ? (
          <button
            aria-expanded={!isCollapsed}
            aria-label={isCollapsed ? `展开 ${col.name}` : `收起 ${col.name}`}
            className="col-tree-fold"
            data-psb="collection-fold"
            onClick={(event) => {
              event.stopPropagation();
              props.onToggleCollapse(col.id);
            }}
            type="button"
          >
            {isCollapsed ? <IconChevronRight size={12} /> : <IconChevronDown size={12} />}
          </button>
        ) : (
          <span aria-hidden="true" className="col-tree-fold-spacer" />
        )}
        <button
          aria-current={selected ? 'true' : undefined}
          aria-pressed={selected ? 'true' : 'false'}
          className={`col-tree-item${selected ? ' active' : ''}`}
          data-psb="collection-select"
          onClick={() => props.onSelect(col.id)}
          type="button"
        >
          <span className="col-tree-label">
            <span>{col.name}</span>
          </span>
          <span className="col-count-pill col-count-badge num">{count}</span>
        </button>
      </div>,
    );

    const childRows: CollectionTreeRow[] = [];
    let cursor = index + 1;
    while (cursor < rows.length) {
      const next = rows[cursor];
      if (next === undefined || next.depth <= row.depth) {
        break;
      }
      childRows.push(next);
      cursor += 1;
    }
    if (childRows.length > 0) {
      const anyChildHasChildren = childRows.some((cr) => cr.hasChildren === true || cr.depth > 1);
      elements.push(
        <div className="col-tree-children" key={`${col.id}:children`} role="group">
          {childRows.map((childRow) => {
            const sub = childRow.collection;
            const subSelected = !props.isUnassignedView && sub.id === props.selectedId;
            const subCollapsed = props.collapsedIds.has(sub.id);
            const subHasChildren = childRow.hasChildren === true;
            const subIndent = childRow.depth > 1 ? (childRow.depth - 1) * 14 : 0;
            const subCount = props.uniqueCountFor(sub.id, true);
            return (
              <div
                aria-expanded={subHasChildren ? !subCollapsed : undefined}
                className="col-tree-row"
                data-depth={childRow.depth}
                data-psb="collection-row"
                data-psb-id={sub.id}
                data-selected={subSelected ? 'true' : 'false'}
                key={sub.id}
                role="treeitem"
                style={subIndent > 0 ? { paddingLeft: `${subIndent}px` } : undefined}
              >
                {subHasChildren ? (
                  <button
                    aria-expanded={!subCollapsed}
                    aria-label={subCollapsed ? `展开 ${sub.name}` : `收起 ${sub.name}`}
                    className="col-tree-fold"
                    data-psb="collection-fold"
                    onClick={(event) => {
                      event.stopPropagation();
                      props.onToggleCollapse(sub.id);
                    }}
                    type="button"
                  >
                    {subCollapsed ? <IconChevronRight size={12} /> : <IconChevronDown size={12} />}
                  </button>
                ) : anyChildHasChildren ? (
                  <span aria-hidden="true" className="col-tree-fold-spacer" />
                ) : null}
                <button
                  aria-current={subSelected ? 'true' : undefined}
                  aria-pressed={subSelected ? 'true' : 'false'}
                  className={`col-tree-item is-child${subSelected ? ' active' : ''}`}
                  data-psb="collection-select"
                  onClick={() => props.onSelect(sub.id)}
                  type="button"
                >
                  <span className="col-tree-label">
                    <span>{sub.name}</span>
                  </span>
                  <span className="col-count-pill col-count-badge num">{subCount}</span>
                </button>
              </div>
            );
          })}
        </div>,
      );
    }
    index = cursor;
  }

  return <>{elements}</>;
}

function WorkMultiPickerDialog(props: {
  readonly targetCollection: {
    readonly id: string;
    readonly name: string;
    readonly workIds: readonly string[];
  };
  readonly works: readonly WorkSummaryView[];
  readonly collectionsOfWorkMap: ReadonlyMap<
    string,
    readonly { readonly id: string; readonly name: string }[]
  >;
  readonly readOnly: boolean;
  readonly isEn: boolean;
  readonly onClose: () => void;
  readonly onConfirm: (nextWorkIds: readonly string[]) => Promise<boolean>;
}): ReactElement {
  const copy = u3Copy();
  const [query, setQuery] = useState('');
  const [filterKind, setFilterKind] = useState<PickerFilter>('all');
  const [selectedSet, setSelectedSet] = useState<ReadonlySet<string>>(
    () => new Set(props.targetCollection.workIds),
  );
  const [saving, setSaving] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const visibleWorks = useMemo(() => {
    const q = query.trim().toLowerCase();
    return props.works.filter((work) => {
      const cols = props.collectionsOfWorkMap.get(work.id) ?? [];
      const colNames = cols.map((c) => c.name).join(' ');
      const matchQuery =
        q.length === 0 ||
        work.title.toLowerCase().includes(q) ||
        colNames.toLowerCase().includes(q);
      const matchKind =
        filterKind === 'all' ||
        (filterKind === 'unassigned' && cols.length === 0) ||
        (filterKind === 'single' && work.kind === 'single') ||
        (filterKind === 'series' && work.kind === 'series');
      return matchQuery && matchKind;
    });
  }, [filterKind, props.collectionsOfWorkMap, props.works, query]);

  const allVisibleSelected =
    visibleWorks.length > 0 && visibleWorks.every((work) => selectedSet.has(work.id));

  const toggleWork = (workId: string): void => {
    if (props.readOnly || saving) {
      return;
    }
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(workId)) {
        next.delete(workId);
      } else {
        next.add(workId);
      }
      return next;
    });
    setErrorText(null);
  };

  const toggleAllVisible = (): void => {
    if (props.readOnly || saving || visibleWorks.length === 0) {
      return;
    }
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        for (const w of visibleWorks) {
          next.delete(w.id);
        }
      } else {
        for (const w of visibleWorks) {
          next.add(w.id);
        }
      }
      return next;
    });
    setErrorText(null);
  };

  const handleConfirm = async (): Promise<void> => {
    if (props.readOnly || saving) {
      return;
    }
    const validIds = new Set(props.works.map((w) => w.id));
    const currentIds = props.targetCollection.workIds.filter((id) => validIds.has(id));
    const currentSet = new Set(currentIds);
    const kept = currentIds.filter((id) => selectedSet.has(id));
    const added = props.works
      .map((w) => w.id)
      .filter((id) => selectedSet.has(id) && !currentSet.has(id));
    const nextWorkIds = [...kept, ...added];

    if (
      nextWorkIds.length === currentIds.length &&
      nextWorkIds.every((id, index) => id === currentIds[index])
    ) {
      props.onClose();
      return;
    }

    setSaving(true);
    setErrorText(null);
    const ok = await props.onConfirm(nextWorkIds);
    setSaving(false);
    if (ok) {
      props.onClose();
      return;
    }
    setErrorText(
      props.isEn ? 'Failed to update collection works.' : '更新合集作品失败，请稍后重试。',
    );
  };

  return (
    <NativeModalDialog
      dataPsb="collection-picker-dialog"
      dismissible={!saving}
      id="picker-modal"
      labelledBy="picker-title"
      onClose={() => {
        if (!saving) {
          props.onClose();
        }
      }}
      open
    >
      <div className="col-modal-head">
        <strong id="picker-title" style={{ fontSize: '12px' }}>
          {props.isEn
            ? `Pick works for "${props.targetCollection.name}"`
            : `挑选作品加入「${props.targetCollection.name}」`}
        </strong>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm"
          disabled={saving}
          id="picker-close"
          onClick={props.onClose}
          title={copy.common.close}
          type="button"
        >
          ✕
        </button>
      </div>

      <div className="picker-toolbar" id="picker-toolbar">
        <input
          aria-label={props.isEn ? 'Search works' : '搜索作品'}
          className="field-input"
          id="picker-work-search"
          onChange={(event: ChangeEvent<HTMLInputElement>) => setQuery(event.target.value)}
          placeholder={props.isEn ? 'Search works or collections…' : '搜索作品标题或合集…'}
          type="search"
          value={query}
        />
        <div
          aria-label={props.isEn ? 'Filter works' : '作品筛选'}
          className="picker-filter-pills"
          role="group"
        >
          {(
            [
              { key: 'all', label: copy.media.tabAll },
              { key: 'unassigned', label: props.isEn ? 'Unassigned' : '未归类' },
              { key: 'single', label: copy.media.tabSingle },
              { key: 'series', label: copy.media.tabSeries },
            ] as const
          ).map((pill) => (
            <button
              aria-pressed={filterKind === pill.key}
              className="btn btn-sm"
              data-pkfilt={pill.key}
              key={pill.key}
              onClick={() => setFilterKind(pill.key)}
              type="button"
            >
              {pill.label}
            </button>
          ))}
        </div>
        <button
          className="btn btn-sm btn-with-icon"
          disabled={visibleWorks.length === 0 || props.readOnly || saving}
          id="picker-toggle-vis"
          onClick={toggleAllVisible}
          type="button"
        >
          <IconCheck size={13} />
          <span>
            {allVisibleSelected
              ? props.isEn
                ? 'Unselect visible'
                : '取消全选'
              : props.isEn
                ? 'Select visible'
                : '全选当前'}
          </span>
        </button>
      </div>

      <div
        className="picker-grid picker-grid-works"
        data-psb="collection-assignment-grid"
        id="picker-grid"
      >
        {visibleWorks.length === 0 ? (
          <div className="col-picker-empty">
            {props.isEn ? 'No matching works' : '没有符合条件的作品'}
          </div>
        ) : (
          visibleWorks.map((work) => {
            const title = work.title.trim() || copy.common.untitledWork;
            const checked = selectedSet.has(work.id);
            const cols = props.collectionsOfWorkMap.get(work.id) ?? [];
            const inTarget = cols.some((c) => c.id === props.targetCollection.id);
            return (
              <button
                aria-label={title}
                aria-pressed={checked}
                className="picker-work-card"
                data-psb="collection-assignment-card"
                disabled={props.readOnly || saving}
                key={work.id}
                onClick={() => toggleWork(work.id)}
                type="button"
              >
                <div className="picker-work-stage">
                  <WorkThumb assetId={work.coverAssetId} title={title} />
                  <span aria-hidden="true" className="picker-work-check">
                    {checked ? '✓' : ''}
                  </span>
                  <span className="picker-work-kind">
                    {work.kind === 'series' ? copy.media.kindSeries : copy.media.kindSingle}
                  </span>
                </div>
                <div className="picker-work-foot">
                  <span className="picker-work-name">{title}</span>
                  {cols.length > 0 ? (
                    <span
                      className="picker-work-cols"
                      data-psb={inTarget ? 'collection-assigned-badge' : undefined}
                    >
                      {cols.map((c) => c.name).join(' · ')}
                    </span>
                  ) : (
                    <span className="picker-work-cols is-empty">
                      {props.isEn ? 'Unassigned' : '尚未归类'}
                    </span>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      {errorText !== null ? (
        <div className="col-picker-error" role="alert">
          {errorText}
        </div>
      ) : null}

      <div className="picker-foot" id="picker-foot">
        <span className="picker-sel-count num" id="picker-sel-count">
          {props.isEn ? `${selectedSet.size} selected` : `已勾选 ${selectedSet.size} 件作品`}
        </span>
        <div style={{ display: 'flex', gap: '8px', marginLeft: 'auto' }}>
          <button
            className="btn"
            disabled={saving}
            id="picker-cancel-btn"
            onClick={props.onClose}
            type="button"
          >
            {copy.common.cancel}
          </button>
          <button
            className="btn btn-primary"
            data-psb="collection-assign-submit"
            disabled={props.readOnly || saving}
            id="picker-confirm-btn"
            onClick={() => void handleConfirm()}
            type="button"
          >
            {saving ? copy.common.saving : copy.common.confirm}
          </button>
        </div>
      </div>
    </NativeModalDialog>
  );
}

function DeleteCollectionDialog(props: {
  readonly selected: {
    readonly id: string;
    readonly name: string;
    readonly workIds: readonly string[];
  };
  readonly allCollections: readonly { readonly id: string; readonly name: string }[];
  readonly childCollections: readonly { readonly id: string; readonly name: string }[];
  readonly reparentTargets: readonly { readonly id: string; readonly name: string }[];
  readonly collectionsOfWorkMap: ReadonlyMap<
    string,
    readonly { readonly id: string; readonly name: string }[]
  >;
  readonly deleteState: CollectionsDeleteState;
  readonly blockedText: string | null;
  readonly readOnly: boolean;
  readonly isEn: boolean;
  readonly onCancel: () => void;
  readonly onConfirmDirect: () => void;
  readonly onConfirmWithStrategy?: ((strategy: CollectionDeleteStrategy) => void) | undefined;
}): ReactElement {
  const text = messages.collections;
  const copy = u3Copy();
  const hasChildren = props.childCollections.length > 0;
  const canChooseStrategy = hasChildren && props.onConfirmWithStrategy !== undefined;
  const otherTargets = props.reparentTargets;
  const [strategyKind, setStrategyKind] = useState<'promote' | 'reparent' | 'recursive'>('promote');
  const [targetParentId, setTargetParentId] = useState<string>(otherTargets[0]?.id ?? '');

  const resolvedTargetId = otherTargets.some((t) => t.id === targetParentId)
    ? targetParentId
    : (otherTargets[0]?.id ?? '');

  const orphanCount = props.selected.workIds.filter(
    (wid) => (props.collectionsOfWorkMap.get(wid)?.length ?? 0) <= 1,
  ).length;
  const running = props.deleteState.phase === 'running';

  const handleConfirm = (): void => {
    if (props.readOnly || running) {
      return;
    }
    if (!canChooseStrategy) {
      props.onConfirmDirect();
      return;
    }
    if (strategyKind === 'reparent' && resolvedTargetId !== '') {
      props.onConfirmWithStrategy?.({ kind: 'reparent', targetParentId: resolvedTargetId });
      return;
    }
    if (strategyKind === 'recursive') {
      props.onConfirmWithStrategy?.({ kind: 'recursive' });
      return;
    }
    props.onConfirmWithStrategy?.({ kind: 'promote' });
  };

  return (
    <NativeModalDialog
      className="col-modal-delete"
      dataPsb="collection-delete-dialog"
      dismissible={!running}
      id="del-col-modal"
      labelledBy="del-col-title"
      onClose={() => {
        if (!running) {
          props.onCancel();
        }
      }}
      open
    >
      <div className="col-modal-head">
        <h1 className="col-modal-title" id="del-col-title">
          {text.delete}
        </h1>
        <button
          aria-label={copy.common.close}
          className="icon-btn icon-btn-sm"
          disabled={running}
          id="del-col-close"
          onClick={props.onCancel}
          title={copy.common.close}
          type="button"
        >
          ✕
        </button>
      </div>

      <div className="col-del-body" id="del-col-body">
        <div style={{ color: 'var(--text)', lineHeight: 1.55 }}>
          {props.isEn ? (
            <>
              Delete collection <strong>"{props.selected.name}"</strong>? Works and original photos
              stay completely safe.
            </>
          ) : (
            <>
              确定要删除合集<strong>「{props.selected.name}」</strong>
              吗？作品本身与原始照片都会完整保留，不会删除。
            </>
          )}
          {orphanCount > 0 ? (
            <span style={{ color: 'var(--text-muted)' }}>
              {props.isEn
                ? ` ${orphanCount} work(s) belonging only to this collection will become unassigned.`
                : `其中 ${orphanCount} 件仅归属此合集的作品将回到「未归类作品」。`}
            </span>
          ) : null}
        </div>

        {canChooseStrategy ? (
          <div className="del-col-box">
            <div style={{ fontWeight: 600, color: 'var(--text)', marginBottom: '4px' }}>
              {props.isEn
                ? `Contains ${props.childCollections.length} sub-collection(s) (${props.childCollections.map((c) => c.name).join(', ')}):`
                : `此合集下有 ${props.childCollections.length} 个子合集（${props.childCollections.map((c) => c.name).join('、')}），请选择处理方式：`}
            </div>
            <label className="del-col-radio">
              <input
                checked={strategyKind === 'promote'}
                disabled={props.readOnly || running}
                name="del-col-child-strategy"
                onChange={() => setStrategyKind('promote')}
                type="radio"
                value="promote"
              />
              <span>
                {props.isEn
                  ? 'Promote sub-collections to top-level (keep all works inside)'
                  : '提升为顶层独立合集（保留各自里面的所有作品）'}
              </span>
            </label>
            {otherTargets.length > 0 ? (
              <label className="del-col-radio">
                <input
                  checked={strategyKind === 'reparent'}
                  disabled={props.readOnly || running}
                  name="del-col-child-strategy"
                  onChange={() => setStrategyKind('reparent')}
                  type="radio"
                  value="reparent"
                />
                <span>{props.isEn ? 'Move under another collection:' : '整体移入其他合集：'}</span>
                <select
                  aria-label={props.isEn ? 'Target parent collection' : '移入目标合集'}
                  className="field-select"
                  disabled={props.readOnly || running || strategyKind !== 'reparent'}
                  onChange={(event: ChangeEvent<HTMLSelectElement>) =>
                    setTargetParentId(event.target.value)
                  }
                  style={{
                    maxWidth: '170px',
                    height: '26px',
                    padding: '2px 6px',
                    fontSize: '12px',
                  }}
                  value={resolvedTargetId}
                >
                  {otherTargets.map((target) => (
                    <option key={target.id} value={target.id}>
                      {target.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}
            <label className="del-col-radio">
              <input
                checked={strategyKind === 'recursive'}
                disabled={props.readOnly || running}
                name="del-col-child-strategy"
                onChange={() => setStrategyKind('recursive')}
                type="radio"
                value="recursive"
              />
              <span>
                {props.isEn
                  ? 'Also remove all sub-collections recursively (works remain untouched)'
                  : '一并删除全部下级子合集（仅解除归属，作品与照片保留）'}
              </span>
            </label>
          </div>
        ) : null}

        {props.blockedText !== null ? (
          <div className="del-col-warn" role="alert">
            {props.blockedText}
          </div>
        ) : null}
      </div>

      <div className="picker-foot">
        <button
          autoFocus
          className="btn"
          data-psb="collection-delete-cancel"
          disabled={running}
          id="del-col-cancel"
          onClick={props.onCancel}
          type="button"
        >
          {text.deleteCancel}
        </button>
        <button
          className="btn btn-danger btn-with-icon"
          data-psb="collection-delete-confirm"
          disabled={props.readOnly || running}
          id="del-col-confirm"
          onClick={handleConfirm}
          type="button"
        >
          {running ? text.deleting : text.deleteConfirmYes}
        </button>
      </div>
    </NativeModalDialog>
  );
}

function NativeModalDialog(props: {
  readonly open: boolean;
  readonly id?: string;
  readonly className?: string;
  readonly labelledBy: string;
  readonly dataPsb: string;
  readonly dismissible: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}): ReactElement | null {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (!props.open || typeof document === 'undefined') {
      return;
    }
    const element = dialogRef.current;
    if (element === null) {
      return;
    }
    if (!element.open && typeof element.showModal === 'function') {
      try {
        element.showModal();
      } catch {
        // 测试环境若未完全实现 showModal，保持挂载降级
      }
    }
  }, [props.open]);

  if (!props.open || typeof document === 'undefined') {
    return null;
  }

  return createPortal(
    <div className="psb-dialog-portal">
      <dialog
        aria-labelledby={props.labelledBy}
        className={
          props.className === undefined
            ? 'modal-dialog col-modal-dialog'
            : `modal-dialog col-modal-dialog ${props.className}`
        }
        data-psb={props.dataPsb}
        id={props.id}
        onCancel={(event) => {
          event.preventDefault();
          if (props.dismissible) {
            props.onClose();
          }
        }}
        onClick={(event) => {
          if (!props.dismissible || event.target !== event.currentTarget) {
            return;
          }
          if (event.clientX === 0 && event.clientY === 0) {
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          const outside =
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom;
          if (outside) {
            props.onClose();
          }
        }}
        ref={dialogRef}
      >
        {props.children}
      </dialog>
    </div>,
    document.body,
  );
}

function SidebarFoldButton(props: {
  readonly collapsed: boolean;
  readonly isEn: boolean;
  readonly onToggle: () => void;
}): ReactElement {
  const label = props.collapsed
    ? props.isEn
      ? 'Expand collections list'
      : '展开合集目录'
    : props.isEn
      ? 'Collapse collections list'
      : '折叠合集目录';
  return (
    <button
      aria-label={label}
      aria-pressed={props.collapsed}
      className="pane-fold-btn"
      data-psb="collection-toggle-sidebar"
      id="fold-col-left"
      onClick={props.onToggle}
      title={label}
      type="button"
    >
      <svg
        aria-hidden="true"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        viewBox="0 0 16 16"
      >
        <rect height="11" rx="1.6" width="12" x="2" y="2.5" />
        <path d="M6 2.5v11" />
      </svg>
    </button>
  );
}

function WorkThumb(props: {
  readonly assetId: string | null;
  readonly title: string;
}): ReactElement {
  const thumbUrl = useSafeAssetImageUrl(props.assetId, 480);
  if (thumbUrl === null) {
    return (
      <span aria-hidden="true" className="col-card-placeholder">
        <IconCamera size={22} />
      </span>
    );
  }
  return <img alt={props.title} loading="lazy" src={thumbUrl} />;
}

function IconMiniChevronLeft(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 16 16">
      <path d="M10 3.5 5.5 8 10 12.5" />
    </svg>
  );
}

function IconMiniChevronRight(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 16 16">
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}

function IconMiniEdit(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 16 16">
      <path d="M11.3 2.7a1.5 1.5 0 0 1 2.1 2.1L5.5 12.7l-3 .8.8-3 8-7.8Z" />
    </svg>
  );
}

function IconMiniX(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" viewBox="0 0 16 16">
      <path d="m4 4 8 8m0-8-8 8" />
    </svg>
  );
}

function IconMiniImage(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" viewBox="0 0 16 16">
      <rect height="11" rx="1.5" width="12" x="2" y="2.5" />
      <circle cx="5.7" cy="6" r="1.1" />
      <path d="m2.5 11.5 3.3-3 2.5 2.2 2.2-1.8 3 2.6" />
    </svg>
  );
}

function IconMiniFolder(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" viewBox="0 0 16 16">
      <path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.8l1.4 1.4h4.8A1.5 1.5 0 0 1 14 5.9v5.6a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 2 11.5v-7Z" />
    </svg>
  );
}

function IconMiniLayers(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.4" viewBox="0 0 16 16">
      <path d="m8 2.2 5.5 3.1L8 8.4 2.5 5.3 8 2.2Z" />
      <path d="m2.5 8 5.5 3.1L13.5 8M2.5 10.7 8 13.8l5.5-3.1" />
    </svg>
  );
}

function IconMiniArrowUp(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 16 16">
      <path d="M8 12.5V4m0 0-3 3m3-3 3 3" />
    </svg>
  );
}

function IconMiniArrowDown(): ReactElement {
  return (
    <svg aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 16 16">
      <path d="M8 3.5V12m0 0-3-3m3 3 3-3" />
    </svg>
  );
}
