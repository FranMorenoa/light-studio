/**
 * 合集树的纯展示层：全部状态由 props 给出，无数据请求、无副作用。
 *
 * 与组照编辑（SeriesEditorView）同款分工：单测用 renderToStaticMarkup 逐态断言，
 * 容器（CollectionsPage）负责取数与请求，输入点击的交互细节归 e2e（D-112）。
 * 「移到自己的子孙下」的拦截落在换父下拉的候选集合上（容器用 reparentOptions
 * 算好传入），视图不做业务判断；删除有下级时的 `children` 是机器 id，这里翻译
 * 成名称回显。
 */
import type { ReactElement } from 'react';

import { errorKindLabels, interpolate, messages } from '../../app/messages.js';
import { buttonStyle, headingStyle, inputStyle, mutedStyle, pageStyle } from '../../app/styles.js';
import { EmptyState } from '@psb/ui-kit';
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
}

export function CollectionsView(props: CollectionsViewProps): ReactElement {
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
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.collections.heading}</h2>
      {props.rows.length === 0 ? (
        <EmptyState
          title={messages.collections.emptyTitle}
          description={messages.collections.emptyDescription}
        />
      ) : (
        <p style={mutedStyle}>
          {interpolate(messages.collections.total, { count: props.rows.length })}
        </p>
      )}
      <CollectionTree
        rows={props.rows}
        selectedId={props.selectedId}
        onSelect={props.onSelect}
        onMove={props.onMove}
      />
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
      {props.selected === null ? (
        <p style={mutedStyle}>{messages.collections.detailEmpty}</p>
      ) : (
        <CollectionDetail
          selected={props.selected}
          works={props.works}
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
  return (
    <ul
      aria-label={messages.collections.treeLabel}
      style={{ listStyle: 'none', margin: 0, padding: 0 }}
    >
      {props.rows.map((row) => {
        const selected = row.collection.id === props.selectedId;
        return (
          <li
            key={row.collection.id}
            style={{
              paddingLeft: `calc(var(--space-4) * ${row.depth})`,
              borderTop: '1px solid var(--line)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-2)' }}>
              <button
                type="button"
                aria-pressed={selected}
                style={{
                  ...buttonStyle,
                  fontWeight: selected ? 700 : 400,
                }}
                onClick={() => {
                  props.onSelect(row.collection.id);
                }}
              >
                {row.collection.name}
              </button>
              <span style={mutedStyle}>
                {interpolate(messages.collections.memberCount, {
                  count: row.collection.memberCount,
                })}
              </span>
              <span style={{ marginLeft: 'auto', display: 'flex', gap: 'var(--space-1)' }}>
                <button
                  type="button"
                  style={buttonStyle}
                  disabled={!row.canMoveUp}
                  onClick={() => {
                    props.onMove(row.collection.id, 'up');
                  }}
                >
                  {messages.collections.moveUp}
                </button>
                <button
                  type="button"
                  style={buttonStyle}
                  disabled={!row.canMoveDown}
                  onClick={() => {
                    props.onMove(row.collection.id, 'down');
                  }}
                >
                  {messages.collections.moveDown}
                </button>
              </span>
            </div>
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
  const canCreate = props.createName.trim().length > 0 && !props.creating;
  return (
    <section
      aria-label={messages.collections.createHeading}
      style={{
        margin: 'var(--space-4) 0',
        padding: 'var(--space-3)',
        border: '1px solid var(--line)',
      }}
    >
      <h3 style={{ ...headingStyle, margin: '0 0 var(--space-2)' }}>
        {messages.collections.createHeading}
      </h3>
      <label style={{ display: 'block', marginBottom: 'var(--space-2)' }}>
        <span style={mutedStyle}>{messages.collections.nameLabel}</span>
        <input
          style={inputStyle}
          value={props.createName}
          placeholder={messages.collections.namePlaceholder}
          aria-label={messages.collections.nameLabel}
          onChange={(event) => {
            props.onCreateNameChange(event.target.value);
          }}
        />
      </label>
      <label style={{ display: 'block', marginBottom: 'var(--space-2)' }}>
        <span style={mutedStyle}>{messages.collections.parentLabel}</span>
        <select
          style={inputStyle}
          value={props.createParentId}
          aria-label={messages.collections.parentLabel}
          onChange={(event) => {
            props.onCreateParentChange(event.target.value);
          }}
        >
          <option value="">{messages.collections.parentRoot}</option>
          {props.createParentOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </label>
      <button type="button" style={buttonStyle} disabled={!canCreate} onClick={props.onCreate}>
        {props.creating ? messages.collections.creating : messages.collections.create}
      </button>
      {props.createError === null ? null : (
        <p role="alert" style={{ margin: 'var(--space-2) 0 0' }}>
          {messages.collections.createFailed}：{errorKindLabels[props.createError]}
        </p>
      )}
    </section>
  );
}

/**
 * 选中合集的详情：改名、换父（候选不含自己与后代）、合集内作品、两段式删除。
 * 删除被拦时把信封顶层的 `children` id 翻成名称回显。
 */
function CollectionDetail(props: {
  readonly selected: {
    readonly id: string;
    readonly name: string;
    readonly parentName: string | null;
    readonly workIds: readonly string[];
  };
  readonly works: readonly { readonly id: string; readonly title: string }[];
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
  return (
    <section
      aria-label={messages.collections.detailHeading}
      style={{
        padding: 'var(--space-3)',
        border: '1px solid var(--line)',
        background: 'var(--raised)',
      }}
    >
      <h3 style={{ ...headingStyle, margin: '0 0 var(--space-2)' }}>
        {messages.collections.detailHeading}
      </h3>
      <p style={mutedStyle}>
        {props.selected.parentName === null
          ? messages.collections.parentRoot
          : `${messages.collections.parentLabel}：${props.selected.parentName}`}
      </p>
      {props.opSaving ? <p role="status">{messages.collections.saving}</p> : null}
      {props.outcome === null ? null : props.outcome.kind === 'saved' ? (
        <p role="status">{messages.collections.saved}</p>
      ) : (
        <p role="alert">
          {messages.collections.saveFailed}：{errorKindLabels[props.outcome.errorKind]}
        </p>
      )}
      <label style={{ display: 'block', marginBottom: 'var(--space-2)' }}>
        <span style={mutedStyle}>{messages.collections.renameLabel}</span>
        <input
          style={inputStyle}
          value={props.renameDraft}
          aria-label={messages.collections.renameLabel}
          onChange={(event) => {
            props.onRenameDraftChange(event.target.value);
          }}
        />
      </label>
      <button
        type="button"
        style={buttonStyle}
        disabled={!props.canRename}
        onClick={props.onRename}
      >
        {messages.collections.rename}
      </button>
      <label style={{ display: 'block', margin: 'var(--space-2) 0' }}>
        <span style={mutedStyle}>{messages.collections.reparentLabel}</span>
        <select
          style={inputStyle}
          value={props.reparentDraft}
          aria-label={messages.collections.reparentLabel}
          onChange={(event) => {
            props.onReparentDraftChange(event.target.value);
          }}
        >
          <option value="">{messages.collections.parentRoot}</option>
          {props.reparentOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        style={buttonStyle}
        disabled={!props.canReparent}
        onClick={props.onReparent}
      >
        {messages.collections.reparent}
      </button>
      <p style={mutedStyle}>{messages.collections.reparentHint}</p>

      <h4 style={{ margin: 'var(--space-3) 0 var(--space-1)' }}>
        {messages.collections.worksHeading}
      </h4>
      {props.selected.workIds.length === 0 ? (
        <p style={mutedStyle}>{messages.collections.worksEmpty}</p>
      ) : (
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {props.selected.workIds.map((workId) => (
            <li key={workId}>{workLabel(props.works, workId)}</li>
          ))}
        </ul>
      )}

      <h4 style={{ margin: 'var(--space-3) 0 var(--space-1)' }}>
        {messages.collections.deleteHeading}
      </h4>
      {props.deleteState.phase === 'idle' ? (
        <button type="button" style={buttonStyle} onClick={props.onArmDelete}>
          {messages.collections.delete}
        </button>
      ) : null}
      {props.deleteState.phase === 'armed' ? (
        <>
          <p>{messages.collections.deleteConfirm}</p>
          <button type="button" style={buttonStyle} onClick={props.onDelete}>
            {messages.collections.deleteConfirmYes}
          </button>
          <button type="button" style={buttonStyle} onClick={props.onCancelDelete}>
            {messages.collections.deleteCancel}
          </button>
        </>
      ) : null}
      {props.deleteState.phase === 'running' ? (
        <p role="status">{messages.collections.deleting}</p>
      ) : null}
      {props.deleteState.phase === 'failed' ? (
        <>
          <p role="alert">
            {props.deleteState.paths === undefined
              ? messages.collections.deleteBlocked
              : messages.collections.deleteBlockedReferenced}
          </p>
          {props.deleteState.paths === undefined ? null : (
            <p>
              {interpolate(messages.collections.deleteReferencedPaths, {
                paths: props.deleteState.paths.join('、'),
              })}
            </p>
          )}
          {props.deleteState.children === undefined ? null : (
            <p>
              {interpolate(messages.collections.deleteChildren, {
                names: props.deleteState.children.map(props.nameOf).join('、'),
              })}
            </p>
          )}
          <button type="button" style={buttonStyle} onClick={props.onCancelDelete}>
            {messages.collections.deleteCancel}
          </button>
        </>
      ) : null}
    </section>
  );
}
