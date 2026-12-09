/**
 * 合集管理纯视图（U3 重构版）：
 * - 左栏可折叠树（蓝条选中态 + 缩进层级 + 上下顺移 + 内嵌新建合集表单）
 * - 右栏视觉化作品缩略图卡片墙（支持移出合集、调序、跳精编详情）+ 合集设置 + 安全删改 + 选片归类槽
 * - 全流程只读锁拦截，保持对既有 CollectionsViewProps / CollectionsOutcome / CollectionsDeleteState 完全兼容
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, ReactElement } from 'react';
import { ConfirmDialog, EmptyState, FieldGroup, PageHeader, SurfaceCard } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../../app/messages.js';
import { workEditorHash } from '../../app/router.js';
import type { ErrorKind, WorkSummaryView } from '../../data/types.js';
import { u3Copy } from '../library/u3-copy.js';
import {
  IconCamera,
  IconChevronDown,
  IconChevronRight,
  IconPlus,
  IconTrash,
} from '../library/u3-icons.js';
import { useSafeAssetImageUrl } from '../library/use-safe-image.js';
import { filterVisibleTreeRows, workLabel } from './collections-model.js';
import type { CollectionTreeRow } from './collections-model.js';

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

  readonly deleteState: CollectionsDeleteState;
  readonly onArmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly onDelete: () => void;

  readonly onRemoveWork?: ((workId: string) => void) | undefined;
  readonly onMoveWork?: ((workId: string, direction: 'left' | 'right') => void) | undefined;
  readonly readOnly?: boolean;
  readonly collapsedIds?: ReadonlySet<string>;
  readonly onToggleCollapse?: (id: string) => void;

  readonly focusRequest?: string | null;
  readonly onFocused?: () => void;
}

export function CollectionsView(props: CollectionsViewProps): ReactElement {
  const text = messages.collections;
  const copy = u3Copy();
  const rootRef = useRef<HTMLDivElement>(null);
  const assignmentAnchorRef = useRef<HTMLDivElement>(null);
  const readOnly = props.readOnly === true;

  const [localCollapsed, setLocalCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const collapsedIds = props.collapsedIds ?? localCollapsed;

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
    const request = focusRequest;
    if (request === undefined || request === null) {
      return;
    }
    const selector =
      request === 'create-anchor' || request === '__create__'
        ? '[data-psb="collection-create-name"]'
        : `li[data-psb-id="${request}"] button[data-psb="collection-select"]`;
    const target = rootRef.current?.querySelector<HTMLElement>(selector);
    target?.focus();
    onFocused?.();
  }, [focusRequest, onFocused]);

  const selected = props.selected;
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

  const workSummaryMap = useMemo(
    () => new Map((props.workSummaries ?? []).map((work) => [work.id, work])),
    [props.workSummaries],
  );

  const collectionNameById = useMemo(
    () => new Map(props.rows.map((row) => [row.collection.id, row.collection.name])),
    [props.rows],
  );

  const visibleRows = useMemo(
    () => filterVisibleTreeRows(props.rows, collapsedIds),
    [props.rows, collapsedIds],
  );

  const jumpToAssignment = (): void => {
    assignmentAnchorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  return (
    <div
      className="psb-editor-page"
      data-psb="collections-page"
      id="view-collections"
      ref={rootRef}
    >
      <PageHeader
        description={interpolate(text.total, { count: props.rows.length })}
        title={text.heading}
        actions={
          selected !== null ? (
            <button
              className="psb-button psb-button--primary psb-button--sm"
              disabled={readOnly}
              onClick={jumpToAssignment}
              type="button"
            >
              <IconPlus size={14} />
              <span>{copy.collections.addWorksBtn}</span>
            </button>
          ) : undefined
        }
      />

      {readOnly ? (
        <div
          className="psb-collections-readonly-banner"
          data-psb="collections-readonly"
          role="status"
        >
          {copy.common.readonlyBanner}
        </div>
      ) : null}

      <div className="psb-collections-grid" data-psb="collections-grid">
        <aside className="psb-collections-sidebar">
          <SurfaceCard
            title={text.treeLabel}
            actions={
              selected !== null ? (
                <button
                  className="psb-button psb-button--ghost psb-button--sm"
                  disabled={readOnly}
                  onClick={() => {
                    props.onCreateParentChange(selected.id);
                    rootRef.current
                      ?.querySelector<HTMLElement>('[data-psb="collection-create-name"]')
                      ?.focus();
                  }}
                  type="button"
                >
                  <IconPlus size={13} />
                  <span>{copy.collections.newSubBtn}</span>
                </button>
              ) : undefined
            }
          >
            {props.rows.length === 0 ? (
              <EmptyState compact description={text.emptyDescription} title={text.emptyTitle} />
            ) : (
              <CollectionTree
                collapsedIds={collapsedIds}
                onMove={props.onMove}
                onSelect={props.onSelect}
                onToggleCollapse={handleToggleCollapse}
                readOnly={readOnly}
                rows={visibleRows}
                selectedId={props.selectedId}
              />
            )}

            <CreateCollectionForm
              createError={props.createError}
              createName={props.createName}
              createParentId={props.createParentId}
              createParentOptions={props.createParentOptions}
              creating={props.creating}
              onCreate={props.onCreate}
              onCreateNameChange={props.onCreateNameChange}
              onCreateParentChange={props.onCreateParentChange}
              readOnly={readOnly}
            />
          </SurfaceCard>
        </aside>

        <section className="psb-collections-detail" data-psb="collection-detail">
          {selected === null ? (
            <SurfaceCard>
              <EmptyState compact description={text.emptyDescription} title={text.detailEmpty} />
            </SurfaceCard>
          ) : (
            <div className="psb-collections-detail-stack">
              <CollectionDetail
                canRename={canRename}
                canReparent={canReparent}
                collectionNameById={collectionNameById}
                deleteState={props.deleteState}
                nameOf={nameOf}
                onArmDelete={props.onArmDelete}
                onCancelDelete={props.onCancelDelete}
                onDelete={props.onDelete}
                onMoveWork={props.onMoveWork}
                onRemoveWork={props.onRemoveWork}
                onRename={props.onRename}
                onRenameDraftChange={props.onRenameDraftChange}
                onReparent={props.onReparent}
                onReparentDraftChange={props.onReparentDraftChange}
                opSaving={props.opSaving}
                outcome={props.outcome}
                readOnly={readOnly}
                renameDraft={props.renameDraft}
                reparentDraft={props.reparentDraft}
                reparentOptions={props.reparentOptions}
                selected={selected}
                workSummaryMap={workSummaryMap}
              />
              {props.assignment !== undefined ? (
                <div id="psb-collection-assignment-anchor" ref={assignmentAnchorRef}>
                  {props.assignment}
                </div>
              ) : null}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function CollectionTree(props: {
  readonly rows: readonly CollectionTreeRow[];
  readonly selectedId: string | null;
  readonly collapsedIds: ReadonlySet<string>;
  readonly readOnly: boolean;
  readonly onSelect: (id: string) => void;
  readonly onMove: (id: string, direction: 'up' | 'down') => void;
  readonly onToggleCollapse: (id: string) => void;
}): ReactElement {
  const text = messages.collections;
  return (
    <ul aria-label={text.treeLabel} className="psb-collection-tree" data-psb="collection-tree">
      {props.rows.map((row) => {
        const { collection, depth, canMoveUp, canMoveDown, hasChildren } = row;
        const selected = collection.id === props.selectedId;
        const isCollapsed = props.collapsedIds.has(collection.id);
        return (
          <li
            className="psb-collection-row"
            data-depth={depth}
            data-psb="collection-row"
            data-psb-id={collection.id}
            data-selected={selected ? 'true' : 'false'}
            key={collection.id}
            style={{ paddingLeft: `${depth * 18}px` }}
          >
            {hasChildren ? (
              <button
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? '展开子合集' : '收起子合集'}
                className="psb-collection-fold-btn"
                data-psb="collection-fold"
                onClick={() => props.onToggleCollapse(collection.id)}
                type="button"
              >
                {isCollapsed ? <IconChevronRight size={13} /> : <IconChevronDown size={13} />}
              </button>
            ) : (
              <span aria-hidden="true" className="psb-collection-fold-spacer" />
            )}
            <button
              aria-current={selected ? 'true' : undefined}
              aria-pressed={selected ? 'true' : 'false'}
              className="psb-collection-select"
              data-psb="collection-select"
              onClick={() => props.onSelect(collection.id)}
              type="button"
            >
              <span className="psb-collection-name">{collection.name}</span>
              <span className="psb-collection-count">{collection.memberCount}</span>
            </button>
            <div className="psb-collection-move">
              <button
                aria-label={`${text.moveUp} ${collection.name}`}
                className="psb-button psb-button--ghost psb-button--sm"
                data-psb="collection-up"
                disabled={props.readOnly || !canMoveUp}
                onClick={() => props.onMove(collection.id, 'up')}
                type="button"
              >
                ↑
              </button>
              <button
                aria-label={`${text.moveDown} ${collection.name}`}
                className="psb-button psb-button--ghost psb-button--sm"
                data-psb="collection-down"
                disabled={props.readOnly || !canMoveDown}
                onClick={() => props.onMove(collection.id, 'down')}
                type="button"
              >
                ↓
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function CreateCollectionForm(props: {
  readonly createName: string;
  readonly onCreateNameChange: (value: string) => void;
  readonly createParentId: string;
  readonly onCreateParentChange: (value: string) => void;
  readonly createParentOptions: readonly { readonly id: string; readonly name: string }[];
  readonly onCreate: () => void;
  readonly creating: boolean;
  readonly createError: ErrorKind | null;
  readonly readOnly: boolean;
}): ReactElement {
  const text = messages.collections;
  const trimmed = props.createName.trim();
  const canCreate = !props.readOnly && trimmed.length > 0 && !props.creating;

  return (
    <div className="psb-collections-create" data-psb="collections-create">
      <h3 className="psb-collections-subheading">{text.createHeading}</h3>
      <FieldGroup htmlFor="psb-col-create-name" label={text.nameLabel}>
        <input
          className="psb-input"
          data-psb="collection-create-name"
          disabled={props.readOnly || props.creating}
          id="psb-col-create-name"
          onChange={(event: ChangeEvent<HTMLInputElement>) =>
            props.onCreateNameChange(event.target.value)
          }
          placeholder={text.namePlaceholder}
          value={props.createName}
        />
      </FieldGroup>
      <FieldGroup htmlFor="psb-col-create-parent" label={text.parentLabel}>
        <select
          className="psb-input"
          data-psb="collection-create-parent"
          disabled={props.readOnly || props.creating}
          id="psb-col-create-parent"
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
      </FieldGroup>
      <div className="psb-collections-create-actions">
        <button
          className="psb-button psb-button--primary psb-button--sm"
          data-psb="collection-create"
          disabled={!canCreate}
          onClick={props.onCreate}
          type="button"
        >
          {props.creating ? text.creating : text.create}
        </button>
        {props.createError !== null ? (
          <span className="psb-collections-error" role="alert">
            {text.createFailed}：{errorKindLabels[props.createError]}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function CollectionDetail(props: {
  readonly selected: {
    readonly id: string;
    readonly name: string;
    readonly parentName: string | null;
    readonly workIds: readonly string[];
  };
  readonly workSummaryMap: ReadonlyMap<string, WorkSummaryView>;
  readonly collectionNameById: ReadonlyMap<string, string>;
  readonly nameOf: (id: string) => string;
  readonly renameDraft: string;
  readonly onRenameDraftChange: (value: string) => void;
  readonly onRename: () => void;
  readonly canRename: boolean;
  readonly reparentDraft: string;
  readonly onReparentDraftChange: (value: string) => void;
  readonly reparentOptions: readonly { readonly id: string; readonly name: string }[];
  readonly onReparent: () => void;
  readonly canReparent: boolean;
  readonly opSaving: boolean;
  readonly outcome: CollectionsOutcome;
  readonly deleteState: CollectionsDeleteState;
  readonly onArmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly onDelete: () => void;
  readonly onRemoveWork?: ((workId: string) => void) | undefined;
  readonly onMoveWork?: ((workId: string, direction: 'left' | 'right') => void) | undefined;
  readonly readOnly: boolean;
}): ReactElement {
  const text = messages.collections;
  const copy = u3Copy();
  const { selected, deleteState, outcome, opSaving, readOnly } = props;
  const parentText = selected.parentName === null ? text.parentRoot : selected.parentName;
  const confirmOpen = deleteState.phase === 'armed' || deleteState.phase === 'running';
  const workIds = selected.workIds;

  return (
    <>
      <SurfaceCard
        description={`${text.parentLabel}：${parentText}`}
        title={selected.name}
        actions={
          <span className="psb-collections-count-pill">
            {interpolate(copy.collections.workCount, { count: workIds.length })}
          </span>
        }
      >
        <div className="psb-collections-section">
          <h3 className="psb-collections-subheading">{text.worksHeading}</h3>
          {workIds.length === 0 ? (
            <p className="psb-collections-empty">{text.worksEmpty}</p>
          ) : (
            <ul className="psb-collection-works-grid" data-psb="collection-works-grid">
              {workIds.map((workId, index) => {
                const summary = props.workSummaryMap.get(workId);
                const title = summary?.title ?? props.nameOf(workId);
                const href = workEditorHash(workId);
                return (
                  <CollectionWorkCard
                    canMoveLeft={index > 0}
                    canMoveRight={index < workIds.length - 1}
                    coverAssetId={summary?.coverAssetId ?? null}
                    href={href}
                    key={workId}
                    kind={summary?.kind ?? 'single'}
                    onMoveLeft={
                      props.onMoveWork !== undefined && !readOnly && !opSaving
                        ? () => props.onMoveWork?.(workId, 'left')
                        : undefined
                    }
                    onMoveRight={
                      props.onMoveWork !== undefined && !readOnly && !opSaving
                        ? () => props.onMoveWork?.(workId, 'right')
                        : undefined
                    }
                    onRemove={
                      props.onRemoveWork !== undefined && !readOnly && !opSaving
                        ? () => props.onRemoveWork?.(workId)
                        : undefined
                    }
                    title={title}
                    workId={workId}
                  />
                );
              })}
            </ul>
          )}
        </div>

        <div className="psb-collections-section">
          <div className="psb-collections-settings-row">
            <FieldGroup htmlFor="psb-col-rename-input" label={text.renameLabel}>
              <div className="psb-collections-inline">
                <input
                  className="psb-input"
                  data-psb="collection-rename-input"
                  disabled={readOnly || opSaving}
                  id="psb-col-rename-input"
                  onChange={(event: ChangeEvent<HTMLInputElement>) =>
                    props.onRenameDraftChange(event.target.value)
                  }
                  value={props.renameDraft}
                />
                <button
                  className="psb-button psb-button--secondary psb-button--sm"
                  data-psb="collection-rename"
                  disabled={!props.canRename || opSaving}
                  onClick={props.onRename}
                  type="button"
                >
                  {text.rename}
                </button>
              </div>
            </FieldGroup>

            <FieldGroup
              hint={text.reparentHint}
              htmlFor="psb-col-reparent-select"
              label={text.reparentLabel}
            >
              <div className="psb-collections-inline">
                <select
                  className="psb-input"
                  data-psb="collection-reparent-select"
                  disabled={readOnly || opSaving}
                  id="psb-col-reparent-select"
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
                <button
                  className="psb-button psb-button--secondary psb-button--sm"
                  data-psb="collection-reparent"
                  disabled={!props.canReparent || opSaving}
                  onClick={props.onReparent}
                  type="button"
                >
                  {text.reparent}
                </button>
              </div>
            </FieldGroup>
          </div>

          <CollectionOutcomeBanner opSaving={opSaving} outcome={outcome} />
        </div>

        <div className="psb-collections-section psb-collections-danger">
          <div className="psb-collections-delete-row">
            <div>
              <h3 className="psb-collections-subheading">{text.deleteHeading}</h3>
              <p className="psb-collections-hint">
                {copy.collections.deleteBlockedChildren.includes('sub-collection')
                  ? 'Moving a collection to trash leaves all work files intact.'
                  : '移除合集会把它放到项目回收区，里面的作品文件不会受影响。'}
              </p>
            </div>
            <button
              className="psb-button psb-button--danger psb-button--sm"
              data-psb="collection-delete"
              disabled={readOnly || opSaving || confirmOpen}
              onClick={props.onArmDelete}
              type="button"
            >
              <IconTrash size={14} />
              <span>{text.delete}</span>
            </button>
          </div>
          {deleteState.phase === 'failed' && deleteState.children !== undefined ? (
            <div className="psb-collections-blocked" role="alert">
              <p>
                {text.deleteBlocked}
                {interpolate(text.deleteChildren, {
                  names: deleteState.children
                    .map((childId) => props.collectionNameById.get(childId) ?? childId)
                    .join('、'),
                })}
              </p>
              <button
                className="psb-button psb-button--secondary psb-button--sm"
                data-psb="collection-delete-cancel"
                onClick={props.onCancelDelete}
                type="button"
              >
                {text.deleteCancel}
              </button>
            </div>
          ) : deleteState.phase === 'failed' && deleteState.paths !== undefined ? (
            <div className="psb-collections-blocked" role="alert">
              <p>
                {text.deleteBlockedReferenced}
                {interpolate(text.deleteReferencedPaths, {
                  paths: deleteState.paths.join('、'),
                })}
              </p>
              <button
                className="psb-button psb-button--secondary psb-button--sm"
                data-psb="collection-delete-cancel"
                onClick={props.onCancelDelete}
                type="button"
              >
                {text.deleteCancel}
              </button>
            </div>
          ) : deleteState.phase === 'failed' ? (
            <p className="psb-collections-error" role="alert">
              {text.saveFailed}：{errorKindLabels[deleteState.errorKind]}
            </p>
          ) : null}
        </div>
      </SurfaceCard>

      <ConfirmDialog
        cancelLabel={text.deleteCancel}
        confirmLabel={text.deleteConfirmYes}
        message={text.deleteConfirm}
        onCancel={props.onCancelDelete}
        onConfirm={props.onDelete}
        open={confirmOpen}
        pending={deleteState.phase === 'running'}
        pendingLabel={text.deleting}
        title={text.delete}
        tone="danger"
      />
    </>
  );
}

function CollectionWorkCard(props: {
  readonly workId: string;
  readonly title: string;
  readonly kind: 'single' | 'series';
  readonly coverAssetId: string | null;
  readonly href: string;
  readonly canMoveLeft: boolean;
  readonly canMoveRight: boolean;
  readonly onMoveLeft?: (() => void) | undefined;
  readonly onMoveRight?: (() => void) | undefined;
  readonly onRemove?: (() => void) | undefined;
}): ReactElement {
  const thumbUrl = useSafeAssetImageUrl(props.coverAssetId, 480);
  const copy = u3Copy();
  return (
    <li className="psb-collection-work-card" data-psb="collection-work-item">
      <a className="psb-collection-work-thumb" href={props.href}>
        {thumbUrl === null ? (
          <span aria-hidden="true" className="psb-collection-work-placeholder">
            <IconCamera size={18} />
          </span>
        ) : (
          <img alt={props.title} loading="lazy" src={thumbUrl} />
        )}
        <span className="psb-collection-work-kind-pill">
          {props.kind === 'series' ? copy.media.kindSeries : copy.media.kindSingle}
        </span>
      </a>
      <div className="psb-collection-work-body">
        <a className="psb-collection-work-link" href={props.href}>
          {props.title}
        </a>
        <div className="psb-collection-work-actions">
          {props.onMoveLeft !== undefined || props.onMoveRight !== undefined ? (
            <div className="psb-collection-work-reorder">
              <button
                aria-label={copy.collections.moveWorkLeft}
                className="psb-collection-work-icon-btn"
                disabled={!props.canMoveLeft || props.onMoveLeft === undefined}
                onClick={props.onMoveLeft}
                title={copy.collections.moveWorkLeft}
                type="button"
              >
                ←
              </button>
              <button
                aria-label={copy.collections.moveWorkRight}
                className="psb-collection-work-icon-btn"
                disabled={!props.canMoveRight || props.onMoveRight === undefined}
                onClick={props.onMoveRight}
                title={copy.collections.moveWorkRight}
                type="button"
              >
                →
              </button>
            </div>
          ) : null}
          {props.onRemove !== undefined ? (
            <button
              className="psb-collection-work-remove-btn"
              data-psb="collection-work-remove"
              onClick={props.onRemove}
              type="button"
            >
              {copy.collections.removeWorkBtn}
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function CollectionOutcomeBanner(props: {
  readonly opSaving: boolean;
  readonly outcome: CollectionsOutcome;
}): ReactElement | null {
  const text = messages.collections;
  if (props.opSaving) {
    return (
      <p className="psb-collections-status" role="status">
        {text.saving}
      </p>
    );
  }
  const { outcome } = props;
  if (outcome === null) {
    return null;
  }
  if (outcome.kind === 'saved') {
    return (
      <p className="psb-collections-status" role="status">
        {text.saved}
      </p>
    );
  }
  return (
    <p className="psb-collections-error" role="alert">
      {text.saveFailed}：{outcome.detail ?? errorKindLabels[outcome.errorKind]}
    </p>
  );
}
