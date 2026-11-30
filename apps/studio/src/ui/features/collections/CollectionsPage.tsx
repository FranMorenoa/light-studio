/**
 * 合集树页的容器：`/api/state` 的 collections 投影（容器由 StudioApp 传入）→
 * 纯展示层（CollectionsView）→ 建 / 改名 / 换父 / 删 / 上移下移。
 *
 * 请求口径（studio-http.md §3）：建走 `POST /api/content/collection`（order 同级
 * +1 在服务端）；改名 / 换父 / 调序走 `POST /api/save` 的 collection 补丁（顶层
 * 字段替换）；删走 `POST /api/content/collection/:id/delete`（confirm 门）。上移
 * 下移是**两条补丁**（交换相邻同级的 order，见 collections-model 的 swapSiblings），
 * 全成功才算一次操作。「移到自己的子孙下」在容器里用 `canReparentTo` 再拦一道；
 * 服务端 save 补丁不查跨条目约束（登记在日志待拍板）。
 *
 * 保存成功后经 `onSaved` 通知外层重拉 state（StudioApp 的 fetchSnapshot）；选中态
 * 与草稿在选择时从当前合集值重置（换合集/删合集后草稿不会串）。
 */
import { useCallback, useState } from 'react';
import type { ReactElement } from 'react';

import { neighborIdAfterDelete } from '../../app/focus-after-delete.js';
import { useStudioClient } from '../../data/context.js';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  ErrorKind,
  WorkSummaryView,
} from '../../data/types.js';
import { canReparentTo, reparentOptions, swapSiblings, treeRows } from './collections-model.js';
import { CollectionsView } from './CollectionsView.js';
import type { CollectionsDeleteState, CollectionsOutcome } from './CollectionsView.js';

export interface CollectionsPageProps {
  /** `/api/state` 的 collections 投影（容器随快照刷新重传）。 */
  readonly collections: readonly CollectionSummaryView[];
  /** 作品列表：合集 workIds 翻标题用。 */
  readonly works: readonly WorkSummaryView[];
  readonly assets?: readonly AssetSummaryView[];
  /** 任一写操作成功后通知外层（StudioApp 重拉 /api/state，树跟着变）。 */
  readonly onSaved?: () => void;
}

export function CollectionsPage(props: CollectionsPageProps): ReactElement {
  const client = useStudioClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [reparentDraft, setReparentDraft] = useState('');
  const [createName, setCreateName] = useState('');
  const [createParentId, setCreateParentId] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<ErrorKind | null>(null);
  const [opSaving, setOpSaving] = useState(false);
  const [outcome, setOutcome] = useState<CollectionsOutcome>(null);
  const [deleteState, setDeleteState] = useState<CollectionsDeleteState>({ phase: 'idle' });
  // 删除后的焦点迁移（visual-restoration-plan.md:354）：容器在删除成功时记下目标，
  // 传给 View 落焦（View 持树 DOM）；落焦完成清账。'create-anchor' 是哨兵串
  // （合集 id 都是 ULID 形状，不会撞）＝落到建合集名称输入框。
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);

  const selected = props.collections.find((entry) => entry.id === selectedId) ?? null;

  const select = useCallback(
    (id: string): void => {
      setSelectedId(id);
      const target = props.collections.find((entry) => entry.id === id) ?? null;
      setRenameDraft(target?.name ?? '');
      setReparentDraft(target?.parentId ?? '');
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
    if (selectedId === null || opSaving || name.length === 0) {
      return;
    }
    runPatch(selectedId, { name });
  }, [opSaving, renameDraft, runPatch, selectedId]);

  const onReparent = useCallback((): void => {
    if (selectedId === null || opSaving) {
      return;
    }
    const newParentId = reparentDraft === '' ? null : reparentDraft;
    // 环拦截（自己 / 自己的后代不可选，服务端 save 不查跨条目约束）。
    if (!canReparentTo(props.collections, selectedId, newParentId)) {
      return;
    }
    runPatch(selectedId, { parentId: newParentId });
  }, [opSaving, props.collections, reparentDraft, runPatch, selectedId]);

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
    if (selectedId === null || deleteState.phase !== 'armed') {
      return;
    }
    // 焦点迁移目标按删除前的树行序算（:354 口径：下一条 → 上一条 → 建合集输入框）。
    const focusRequest =
      neighborIdAfterDelete(
        treeRows(props.collections).map((row) => row.collection.id),
        selectedId,
      ) ?? 'create-anchor';
    setDeleteState({ phase: 'running' });
    void client.deleteCollection(selectedId).then((result) => {
      if (result.ok) {
        setSelectedId(null);
        setRenameDraft('');
        setReparentDraft('');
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
  }, [client, deleteState.phase, props, selectedId]);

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
              <TopicAssignment
                key={selected.id}
                collectionId={selected.id}
                assets={props.assets}
                works={props.works}
                onSaved={props.onSaved}
              />
            ),
          })}
      selectedId={selectedId}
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
      reparentOptions={selectedId === null ? [] : reparentOptions(props.collections, selectedId)}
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

function TopicAssignment(props: {
  readonly collectionId: string;
  readonly assets: readonly AssetSummaryView[];
  readonly works: readonly WorkSummaryView[];
  readonly onSaved?: (() => void) | undefined;
}): ReactElement {
  const client = useStudioClient();
  const [mode, setMode] = useState<'single' | 'series' | 'works'>('single');
  const [ids, setIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const choices =
    mode === 'works'
      ? props.works
      : props.assets.filter((asset) => asset.mime.startsWith('image/'));
  const assign = async (): Promise<void> => {
    setBusy(true);
    setStatus('');
    try {
      const result = await client.assignTopic({ collectionId: props.collectionId, mode, ids });
      if (result.ok) {
        setIds([]);
        setStatus('已加入合集。');
        props.onSaved?.();
      } else {
        setStatus('未能加入合集。请检查所选内容是否仍在站点中，再试一次。');
      }
    } catch {
      setStatus('未能加入合集，请重试。');
    } finally {
      setBusy(false);
    }
  };
  return (
    <fieldset className="psb-topic-assignment" disabled={busy}>
      <legend>加入合集</legend>
      <label>
        加入方式
        <select
          className="psb-input"
          value={mode}
          onChange={(event) => {
            const value = event.target.value;
            if (value === 'single' || value === 'series' || value === 'works') setMode(value);
            setIds([]);
            setStatus('');
          }}
        >
          <option value="single">每张照片一件作品</option>
          <option value="series">合成一件组照</option>
          <option value="works">引用已有作品</option>
        </select>
      </label>
      <div className="psb-topic-assignment__items">
        {choices.length === 0 ? (
          <p>{mode === 'works' ? '暂无可选作品。' : '请先导入照片。'}</p>
        ) : (
          choices.map((entry) => (
            <label key={entry.id}>
              <input
                type="checkbox"
                checked={ids.includes(entry.id)}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setIds((previous) =>
                    checked ? [...previous, entry.id] : previous.filter((id) => id !== entry.id),
                  );
                }}
              />
              {entry.title}
            </label>
          ))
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
        加入所选内容
      </button>
      {status === '' ? null : <p role="status">{status}</p>}
    </fieldset>
  );
}
