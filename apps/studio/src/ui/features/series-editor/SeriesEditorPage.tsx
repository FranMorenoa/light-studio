/**
 * 组照编辑页的容器：取数（`getWorkContent`）→ 纯展示层（SeriesEditorView）→
 * 保存（`saveWork`，成员顺序 / 封面 / 标题一个补丁走 `POST /api/save`）→
 * 解散（`deleteWork`，`POST /api/content/work/:id/delete`）→ 成功后通知外层。
 *
 * 草稿运算全部在 series-editor-model（纯函数）；界面不发非法补丁——成员至少留
 * 一张、移出封面成员时封面回落「跟随首张」（data-model.md I-06 / M04-R02），
 * 服务端 schema 与检查器仍是最终权威。
 *
 * 未保存离开与单图编辑页同款：有脏改动时拦截文档层的同源 hash 链接，三选一
 * 交给 ConfirmDialog；关窗走原生 beforeunload。保存并离开失败则留在本页。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { countGraphemes, TITLE_LIMIT } from '../../app/title.js';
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
  isDirty,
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
  /** 解散成功后通知外层（StudioApp 回作品列表并落焦相邻作品，:354 口径）。 */
  readonly onDissolved?: (workId: string) => void;
}

type ReadyState = Extract<SeriesEditorViewState, { status: 'ready' }>;

export function SeriesEditorPage(props: SeriesEditorPageProps): ReactElement {
  const client = useStudioClient();
  const [state, setState] = useState<SeriesEditorViewState>({ status: 'loading' });
  const [pendingHash, setPendingHash] = useState<string | null>(null);
  const leaveTargetRef = useRef<string | null>(null);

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
    if (countGraphemes(state.draft.title) > TITLE_LIMIT) {
      return; // I-03：超限不自动截断，也不提交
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
          savedAt: clockTime(),
        }));
        props.onSaved?.();
        const target = leaveTargetRef.current;
        if (target !== null) {
          leaveTargetRef.current = null;
          setPendingHash(null);
          window.location.hash = target;
        }
      } else {
        leaveTargetRef.current = null;
        setPendingHash(null);
        patchReady((current) => ({
          ...current,
          saving: false,
          outcome: {
            kind: 'failed',
            errorKind: result.errorKind,
            ...(result.precondition?.path === undefined ? {} : { path: result.precondition.path }),
          } satisfies SeriesSaveOutcome,
        }));
      }
    });
  }, [client, patchReady, props, state]);

  const dirty = state.status === 'ready' && isDirty(state.draft, state.saved);

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [dirty]);

  // 捕获阶段拦内部 hash 链接：导航已经写在 <a> 上，冒泡到路由前先问用户。
  useEffect(() => {
    if (!dirty) {
      return;
    }
    const onClick = (event: MouseEvent): void => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target;
      if (!(target instanceof Element)) {
        return;
      }
      const anchor = target.closest('a[href^="#/"]');
      if (!(anchor instanceof HTMLAnchorElement)) {
        return;
      }
      const href = anchor.getAttribute('href');
      if (href === null || href === window.location.hash) {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      setPendingHash(href);
    };
    document.addEventListener('click', onClick, true);
    return () => {
      document.removeEventListener('click', onClick, true);
    };
  }, [dirty]);

  const onLeaveStay = useCallback((): void => {
    setPendingHash(null);
  }, []);
  const onLeaveDiscard = useCallback((): void => {
    const target = pendingHash;
    if (target === null) {
      return;
    }
    leaveTargetRef.current = null;
    setPendingHash(null);
    window.location.hash = target;
  }, [pendingHash]);
  const onLeaveSave = useCallback((): void => {
    if (pendingHash === null) {
      return;
    }
    if (state.status === 'ready' && countGraphemes(state.draft.title) > TITLE_LIMIT) {
      setPendingHash(null); // 超限先回去改标题；字段错误已经给出原因
      return;
    }
    leaveTargetRef.current = pendingHash;
    onSave();
  }, [onSave, pendingHash, state]);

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
        props.onDissolved?.(props.workId);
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
      assets={props.assets}
      leaveOpen={pendingHash !== null}
      onArmDissolve={onArmDissolve}
      onCancelDissolve={onCancelDissolve}
      onCoverFollowsFirst={onCoverFollowsFirst}
      onDissolve={onDissolve}
      onLeaveDiscard={onLeaveDiscard}
      onLeaveSave={onLeaveSave}
      onLeaveStay={onLeaveStay}
      onMoveMember={onMoveMember}
      onRemoveMember={onRemoveMember}
      onSave={onSave}
      onSetCover={onSetCover}
      onTitleChange={onTitleChange}
      state={state}
    />
  );
}

/** 保存条上的本地时刻：`HH:mm`（24 小时制，跨平台一致，不依赖 locale 输出）。 */
function clockTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
