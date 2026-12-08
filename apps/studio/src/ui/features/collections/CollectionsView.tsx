/**
 * 合集树的纯展示层：全部状态由 props 给出，无数据请求；唯一的 DOM 副作用是
 * 删除后的焦点落焦（focusRequest prop，:354 口径）。
 *
 * 骨架与 S3 统一：页头 + 1.5fr/1fr 双栏（合集树 / 合集详情），树卡片的页脚
 * 内嵌建合集表单，详情卡片承担改名、换父、作品清单与删除。树行按 `data-depth`
 * 缩进、选中行金色描边；删除入口走 ConfirmDialog（危险色），失败信封的
 * `children` / `paths` 在详情区翻成名称与路径回显。
 *
 * 与组照编辑（SeriesEditorView）同款分工：单测用 renderToStaticMarkup 逐态断言（删除后
 * 焦点迁移的 DOM 落焦除外，见 focusRequest prop），容器（CollectionsPage）负责取数与请求，
 * 输入点击的交互细节归 e2e（D-112）。
 * 「移到自己的子孙下」的拦截落在换父下拉的候选集合上（容器用 reparentOptions
 * 算好传入），视图不做业务判断。
 */
import { useEffect, useRef } from 'react';
import type { ReactElement } from 'react';
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  FieldGroup,
  InlineAlert,
  PageHeader,
  SurfaceCard,
} from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../../app/messages.js';
import { workEditorHash } from '../../app/router.js';
import type { ErrorKind } from '../../data/types.js';
import type { CollectionTreeRow } from './collections-model.js';
import { workLabel } from './collections-model.js';

/** 一次保存的结局；null = 没有正在展示的结局，失败保留信封的 errorKind。 */
export type CollectionsOutcome =
  null | Readonly<{ kind: 'saved' }> | Readonly<{ kind: 'failed'; errorKind: ErrorKind }>;

/**
 * 删除（delete 路由）的进行态与结局；失败信封顶层带牵连清单：仍有下级时是
 * `children`，被页面 follow 引用时是 `paths`（删除接回收区写路径后的新拦截，
 * ADR-0041 §2.3）。
 */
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
  /** 树行（容器用 collections-model 的 treeRows 算好：顺序、深度、上移下移可用性）。 */
  readonly rows: readonly CollectionTreeRow[];
  /** 作品列表：合集 workIds 翻标题用（没有的回落显示 id 原样）。 */
  readonly works: readonly { readonly id: string; readonly title: string }[];
  readonly assignment?: ReactElement;
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  /** —— 建合集（可指定父；'' 表示根级）—— */
  readonly createName: string;
  readonly onCreateNameChange: (value: string) => void;
  readonly createParentId: string;
  readonly onCreateParentChange: (value: string) => void;
  readonly createParentOptions: readonly { readonly id: string; readonly name: string }[];
  readonly onCreate: () => void;
  readonly creating: boolean;
  readonly createError: ErrorKind | null;
  /** —— 选中合集的详情（null = 未选中，给提示）—— */
  readonly selected: {
    readonly id: string;
    readonly name: string;
    /** 当前父合集 id（null = 根级）；换父草稿与它比较判断「有没有改」。 */
    readonly parentId: string | null;
    /** 父合集的展示名（null = 根级；找不到名称时回落 id）。 */
    readonly parentName: string | null;
    readonly workIds: readonly string[];
  } | null;
  readonly renameDraft: string;
  readonly onRenameDraftChange: (value: string) => void;
  readonly onRename: () => void;
  /** 换父草稿（'' = 根级）；候选里不含自己与自己的后代（环拦截）。 */
  readonly reparentDraft: string;
  readonly onReparentDraftChange: (value: string) => void;
  readonly reparentOptions: readonly { readonly id: string; readonly name: string }[];
  readonly onReparent: () => void;
  readonly onMove: (id: string, direction: 'up' | 'down') => void;
  /** 通用保存进行态与结局（改名 / 换父 / 上移下移共用一条）。 */
  readonly opSaving: boolean;
  readonly outcome: CollectionsOutcome;
  /** —— 删除的两段式确认 —— */
  readonly deleteState: CollectionsDeleteState;
  readonly onArmDelete: () => void;
  readonly onCancelDelete: () => void;
  readonly onDelete: () => void;
  /**
   * 删除后的焦点迁移（visual-restoration-plan.md:354）：容器在删除成功时把目标
   * 传入（下一条/上一条树行的 id；'create-anchor' 哨兵串＝落到建合集名称输入框，
   * 合集页的主按钮等价物），本视图在树重拉落地后落焦并经 onFocused 清账。
   * 唯一的「副作用」就是这一处 DOM 聚焦（不取数、不派生状态）。
   */
  readonly focusRequest?: string | null;
  readonly onFocused?: () => void;
}

export function CollectionsView(props: CollectionsViewProps): ReactElement {
  const text = messages.collections;
  const rootRef = useRef<HTMLDivElement | null>(null);
  const { focusRequest, rows, onFocused } = props;
  useEffect(() => {
    const request = focusRequest;
    if (request === undefined || request === null) {
      return;
    }
    const root = rootRef.current;
    if (root === null) {
      return;
    }
    // 目标树行还没出现（重拉未落地）就等下一次 rows 变化，不提前清账。
    const selector =
      request === 'create-anchor'
        ? '#collection-create-name'
        : `li[data-psb-id="${request}"] button[data-psb="collection-select"]`;
    const target = root.querySelector<HTMLElement>(selector);
    if (target === null) {
      return;
    }
    target.focus();
    onFocused?.();
  }, [focusRequest, rows, onFocused]);
  const nameOf = (id: string): string =>
    props.rows.find((row) => row.collection.id === id)?.collection.name ?? id;
  const canRename =
    props.selected !== null &&
    !props.opSaving &&
    props.renameDraft.trim().length > 0 &&
    props.renameDraft !== props.selected.name;
  const canReparent =
    props.selected !== null &&
    !props.opSaving &&
    props.reparentDraft !== (props.selected.parentId ?? '');

  return (
    <div className="psb-editor-page" data-psb="collections-page" ref={rootRef}>
      <PageHeader
        title={text.heading}
        description={interpolate(text.total, { count: props.rows.length })}
      />
      <div className="psb-collections-grid" data-psb="collections-grid">
        <SurfaceCard
          flush
          footer={
            <CreateForm
              createName={props.createName}
              onCreateNameChange={props.onCreateNameChange}
              createParentId={props.createParentId}
              onCreateParentChange={props.onCreateParentChange}
              createParentOptions={props.createParentOptions}
              onCreate={props.onCreate}
              creating={props.creating}
              createError={props.createError}
            />
          }
          title={text.treeLabel}
        >
          {props.rows.length === 0 ? (
            <div className="psb-collections-empty">
              <EmptyState title={text.emptyTitle} description={text.emptyDescription} />
            </div>
          ) : (
            <CollectionTree
              rows={props.rows}
              selectedId={props.selectedId}
              onSelect={props.onSelect}
              onMove={props.onMove}
            />
          )}
        </SurfaceCard>
        <SurfaceCard
          actions={
            props.selected === null ? undefined : (
              <Badge>
                {interpolate(text.memberCount, { count: props.selected.workIds.length })}
              </Badge>
            )
          }
          title={text.detailHeading}
        >
          {props.selected === null ? (
            <p className="psb-editor-muted">{text.detailEmpty}</p>
          ) : (
            <CollectionDetail
              selected={props.selected}
              works={props.works}
              assignment={props.assignment}
              nameOf={nameOf}
              renameDraft={props.renameDraft}
              onRenameDraftChange={props.onRenameDraftChange}
              onRename={props.onRename}
              canRename={canRename}
              reparentDraft={props.reparentDraft}
              onReparentDraftChange={props.onReparentDraftChange}
              reparentOptions={props.reparentOptions}
              onReparent={props.onReparent}
              canReparent={canReparent}
              opSaving={props.opSaving}
              outcome={props.outcome}
              deleteState={props.deleteState}
              onArmDelete={props.onArmDelete}
              onCancelDelete={props.onCancelDelete}
              onDelete={props.onDelete}
            />
          )}
        </SurfaceCard>
      </div>
    </div>
  );
}

/** 合集树：根 → 子合集缩进；行内上移/下移只对相邻同级可用（边界禁用）。 */
function CollectionTree(props: {
  readonly rows: readonly CollectionTreeRow[];
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onMove: (id: string, direction: 'up' | 'down') => void;
}): ReactElement {
  const text = messages.collections;
  return (
    <ul aria-label={text.treeLabel} className="psb-collection-tree" data-psb="collection-tree">
      {props.rows.map((row) => {
        const selected = row.collection.id === props.selectedId;
        return (
          <li
            className="psb-collection-row"
            data-depth={row.depth}
            data-psb="collection-row"
            data-psb-id={row.collection.id}
            data-selected={selected ? 'true' : undefined}
            key={row.collection.id}
          >
            <button
              aria-pressed={selected}
              className="psb-collection-select"
              data-psb="collection-select"
              onClick={() => {
                props.onSelect(row.collection.id);
              }}
              type="button"
            >
              <span className="psb-collection-name">{row.collection.name}</span>
              <span className="psb-collection-count">
                {interpolate(text.memberCount, { count: row.collection.memberCount })}
              </span>
            </button>
            <span className="psb-collection-actions">
              <button
                className="psb-button psb-button--ghost psb-button--sm"
                data-psb="collection-up"
                disabled={!row.canMoveUp}
                onClick={() => {
                  props.onMove(row.collection.id, 'up');
                }}
                type="button"
              >
                {text.moveUp}
              </button>
              <button
                className="psb-button psb-button--ghost psb-button--sm"
                data-psb="collection-down"
                disabled={!row.canMoveDown}
                onClick={() => {
                  props.onMove(row.collection.id, 'down');
                }}
                type="button"
              >
                {text.moveDown}
              </button>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** 建合集：名称 + 父合集（根级或任一已有合集）；空名称禁用提交。 */
function CreateForm(props: {
  readonly createName: string;
  readonly onCreateNameChange: (value: string) => void;
  readonly createParentId: string;
  readonly onCreateParentChange: (value: string) => void;
  readonly createParentOptions: readonly { readonly id: string; readonly name: string }[];
  readonly onCreate: () => void;
  readonly creating: boolean;
  readonly createError: ErrorKind | null;
}): ReactElement {
  const text = messages.collections;
  const canCreate = props.createName.trim().length > 0 && !props.creating;
  return (
    <div className="psb-collections-create" data-psb="collection-create-form">
      <h3 className="psb-collections-create-title">{text.createHeading}</h3>
      <div className="psb-collections-create-fields">
        <FieldGroup htmlFor="collection-create-name" label={text.nameLabel}>
          <input
            className="psb-input"
            id="collection-create-name"
            onChange={(event) => {
              props.onCreateNameChange(event.target.value);
            }}
            placeholder={text.namePlaceholder}
            value={props.createName}
          />
        </FieldGroup>
        <FieldGroup htmlFor="collection-create-parent" label={text.parentLabel}>
          <select
            className="psb-input"
            id="collection-create-parent"
            onChange={(event) => {
              props.onCreateParentChange(event.target.value);
            }}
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
      </div>
      <button
        className="psb-button psb-button--primary psb-button--sm"
        data-psb="collection-create"
        disabled={!canCreate}
        onClick={props.onCreate}
        type="button"
      >
        {props.creating ? text.creating : text.create}
      </button>
      {props.createError === null ? null : (
        <InlineAlert title={text.createFailed} tone="danger">
          <p>{errorKindLabels[props.createError]}</p>
        </InlineAlert>
      )}
    </div>
  );
}

/**
 * 选中合集的详情：改名、换父（候选不含自己与后代）、合集内作品、删除。
 * 删除确认走 ConfirmDialog；被拦时把信封顶层的 `children` / `paths` 回显。
 */
function CollectionDetail(props: {
  readonly selected: {
    readonly id: string;
    readonly name: string;
    readonly parentName: string | null;
    readonly workIds: readonly string[];
  };
  readonly works: readonly { readonly id: string; readonly title: string }[];
  readonly assignment: ReactElement | undefined;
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
}): ReactElement {
  const text = messages.collections;
  const blocked = props.deleteState.phase === 'failed';
  return (
    <div className="psb-collections-detail" data-psb="collection-detail">
      <p className="psb-collections-parent">
        {props.selected.parentName === null
          ? text.parentRoot
          : `${text.parentLabel}：${props.selected.parentName}`}
      </p>
      {props.opSaving ? <InlineAlert title={text.saving} /> : null}
      {props.outcome === null ? null : props.outcome.kind === 'saved' ? (
        <InlineAlert title={text.saved} tone="success" />
      ) : (
        <InlineAlert title={text.saveFailed} tone="danger">
          <p>{errorKindLabels[props.outcome.errorKind]}</p>
        </InlineAlert>
      )}
      <div className="psb-collections-form">
        <FieldGroup htmlFor="collection-rename" label={text.renameLabel}>
          <input
            className="psb-input"
            id="collection-rename"
            onChange={(event) => {
              props.onRenameDraftChange(event.target.value);
            }}
            value={props.renameDraft}
          />
        </FieldGroup>
        <button
          className="psb-button psb-button--primary psb-button--sm"
          data-psb="collection-rename"
          disabled={!props.canRename}
          onClick={props.onRename}
          type="button"
        >
          {text.rename}
        </button>
        <FieldGroup
          hint={text.reparentHint}
          htmlFor="collection-reparent"
          label={text.reparentLabel}
        >
          <select
            className="psb-input"
            id="collection-reparent"
            onChange={(event) => {
              props.onReparentDraftChange(event.target.value);
            }}
            value={props.reparentDraft}
          >
            <option value="">{text.parentRoot}</option>
            {props.reparentOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </FieldGroup>
        <button
          className="psb-button psb-button--primary psb-button--sm"
          data-psb="collection-reparent"
          disabled={!props.canReparent}
          onClick={props.onReparent}
          type="button"
        >
          {text.reparent}
        </button>
      </div>

      <section className="psb-collections-works" data-psb="collection-works">
        <h3 className="psb-collections-section-title">{text.worksHeading}</h3>
        {props.selected.workIds.length === 0 ? (
          <p className="psb-editor-muted">{text.worksEmpty}</p>
        ) : (
          <ul className="psb-collections-work-list">
            {props.selected.workIds.map((workId) => (
              <li className="psb-collection-work" key={workId}>
                <a className="psb-collection-work-link" href={workEditorHash(workId)}>
                  {workLabel(props.works, workId)}
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      {props.assignment}
      <section className="psb-collections-danger" data-psb="collection-danger">
        <h3 className="psb-collections-section-title">{text.deleteHeading}</h3>
        {blocked ? (
          <InlineAlert
            title={
              props.deleteState.paths === undefined
                ? text.deleteBlocked
                : text.deleteBlockedReferenced
            }
            tone="danger"
          >
            {props.deleteState.paths === undefined ? null : (
              <p>
                {interpolate(text.deleteReferencedPaths, {
                  paths: props.deleteState.paths.join('、'),
                })}
              </p>
            )}
            {props.deleteState.children === undefined ? null : (
              <p>
                {interpolate(text.deleteChildren, {
                  names: props.deleteState.children.map(props.nameOf).join('、'),
                })}
              </p>
            )}
          </InlineAlert>
        ) : null}
        <div className="psb-collections-danger-actions">
          <button
            className="psb-button psb-button--danger psb-button--sm"
            data-psb="collection-delete"
            disabled={props.deleteState.phase !== 'idle'}
            onClick={props.onArmDelete}
            type="button"
          >
            {text.delete}
          </button>
          {blocked ? (
            <button
              className="psb-button psb-button--sm"
              data-psb="collection-delete-cancel"
              onClick={props.onCancelDelete}
              type="button"
            >
              {text.deleteCancel}
            </button>
          ) : null}
        </div>
      </section>

      <ConfirmDialog
        cancelLabel={text.deleteCancel}
        confirmLabel={text.deleteConfirmYes}
        message={text.deleteConfirm}
        onCancel={props.onCancelDelete}
        onConfirm={props.onDelete}
        open={props.deleteState.phase === 'armed' || props.deleteState.phase === 'running'}
        pending={props.deleteState.phase === 'running'}
        pendingLabel={text.deleting}
        title={text.deleteHeading}
        tone="danger"
      />
    </div>
  );
}
