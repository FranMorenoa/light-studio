/**
 * 组照编辑页的容器：取数（`getWorkContent`）→ 纯展示层（SeriesEditorView）→
 * 保存（`saveWork`，成员顺序 / 封面 / 标题一个补丁走 `POST /api/save`）→
 * 解散（`deleteWork`，`POST /api/content/work/:id/delete`）→ 成功后通知外层。
 *
 * 草稿运算全部在 series-editor-model（纯函数）；界面不发非法补丁——成员至少留
 * 一张、移出封面成员时封面回落「跟随首张」（data-model.md I-06 / M04-R02），
 * 服务端 schema 与检查器仍是最终权威。
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { useStudioClient } from '../../data/context.js';
import { SeriesEditorView } from './SeriesEditorView.js';
import type {
  DissolveState,
  SeriesEditorViewState,
  SeriesSaveOutcome,
} from './SeriesEditorView.js';
import {
  buildPatch,
  coverFollowsFirst,
  draftFromWorkContent,
  moveMember,
  removeMember,
  setCover,
} from './series-editor-model.js';
import type { MemberMove } from './series-editor-model.js';

export interface SeriesEditorPageProps {
  /** 作品 id（路由 `#/works/<id>` 的第二段）。 */
  readonly workId: string;
  /** 素材列表（`/api/state` 的 assets 投影），成员 id 翻标题用。 */
  readonly assets: readonly { readonly id: string; readonly title: string }[];
  /** 保存成功后通知外层（StudioApp 重拉 /api/state，列表标题与计数跟着变）。 */
  readonly onSaved?: () => void;
  /** 解散成功后通知外层（StudioApp 回作品列表）。 */
  readonly onDissolved?: () => void;
}

type ReadyState = Extract<SeriesEditorViewState, { status: 'ready' }>;

export function SeriesEditorPage(props: SeriesEditorPageProps): ReactElement {
  const client = useStudioClient();
  const [state, setState] = useState<SeriesEditorViewState>({ status: 'loading' });

  useEffect(() => {
    let alive = true;
    // 复位到读取中不在这里同步做（react-hooks/set-state-in-effect）：
    // StudioApp 用 key=<workId> 渲染本组件，换作品就是重挂载，初始态自然是 loading。
    void client.getWorkContent(props.workId).then((result) => {
      if (!alive) {
        return; // 路由已切走 / 换了作品：过期响应不落地
      }
      if (!result.ok) {
        setState({
          status: 'loadFailed',
          errorKind: result.errorKind,
          ...(result.precondition?.path === undefined ? {} : { path: result.precondition.path }),
        });
        return;
      }
      const draft = draftFromWorkContent(result.value);
      if (draft === null) {
        // 路由层只把 kind=series 的作品送到这里；直改地址栏闯进来给 schema 错。
        setState({ status: 'loadFailed', errorKind: 'schema' });
        return;
      }
      setState({
        status: 'ready',
        draft,
        saved: draft,
        saving: false,
        outcome: null,
        dissolve: { phase: 'idle' },
      });
    });
    return () => {
      alive = false;
    };
  }, [client, props.workId]);

  const patchReady = useCallback((patch: (current: ReadyState) => ReadyState): void => {
    setState((current) => (current.status === 'ready' ? patch(current) : current));
  }, []);

  const onTitleChange = useCallback(
    (title: string): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, title } })),
    [patchReady],
  );

  const onMoveMember = useCallback(
    (id: string, direction: MemberMove): void =>
      patchReady((current) => ({
        ...current,
        draft: { ...current.draft, members: moveMember(current.draft.members, id, direction) },
      })),
    [patchReady],
  );

  const onSetCover = useCallback(
    (id: string): void =>
      patchReady((current) => ({ ...current, draft: setCover(current.draft, id) })),
    [patchReady],
  );

  const onCoverFollowsFirst = useCallback(
    (): void => patchReady((current) => ({ ...current, draft: coverFollowsFirst(current.draft) })),
    [patchReady],
  );

  const onRemoveMember = useCallback(
    (id: string): void =>
      patchReady((current) => ({ ...current, draft: removeMember(current.draft, id) })),
    [patchReady],
  );

  const onSave = useCallback((): void => {
    if (state.status !== 'ready' || state.saving) {
      return;
    }
    const { draft, saved } = state;
    patchReady((current) => ({ ...current, saving: true }));
    void client.saveWork(props.workId, buildPatch(draft, saved)).then((result) => {
      if (result.ok) {
        patchReady((current) => ({
          ...current,
          saving: false,
          saved: draft,
          outcome: { kind: 'saved' } satisfies SeriesSaveOutcome,
        }));
        props.onSaved?.();
      } else {
        patchReady((current) => ({
          ...current,
          saving: false,
          outcome: { kind: 'failed', errorKind: result.errorKind } satisfies SeriesSaveOutcome,
        }));
      }
    });
  }, [client, patchReady, props, state]);

  const onArmDissolve = useCallback(
    (): void =>
      patchReady((current) => ({
        ...current,
        dissolve: { phase: 'armed' } satisfies DissolveState,
      })),
    [patchReady],
  );
  const onCancelDissolve = useCallback(
    (): void =>
      patchReady((current) => ({
        ...current,
        dissolve: { phase: 'idle' } satisfies DissolveState,
      })),
    [patchReady],
  );

  const onDissolve = useCallback((): void => {
    if (state.status !== 'ready' || state.dissolve.phase !== 'armed') {
      return;
    }
    patchReady((current) => ({
      ...current,
      dissolve: { phase: 'running' } satisfies DissolveState,
    }));
    void client.deleteWork(props.workId).then((result) => {
      if (result.ok) {
        props.onDissolved?.();
        return;
      }
      patchReady((current) => ({
        ...current,
        dissolve: {
          phase: 'failed',
          errorKind: result.errorKind,
          ...(result.paths === undefined ? {} : { paths: result.paths }),
        } satisfies DissolveState,
      }));
    });
  }, [client, patchReady, props, state]);

  return (
    <SeriesEditorView
      state={state}
      assets={props.assets}
      onTitleChange={onTitleChange}
      onMoveMember={onMoveMember}
      onSetCover={onSetCover}
      onCoverFollowsFirst={onCoverFollowsFirst}
      onRemoveMember={onRemoveMember}
      onSave={onSave}
      onArmDissolve={onArmDissolve}
      onCancelDissolve={onCancelDissolve}
      onDissolve={onDissolve}
    />
  );
}
