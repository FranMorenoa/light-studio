/**
 * 页面编辑页的容器（Wave 4 S5；ADR-0026 §3-4 拍板后正文开放）：取数
 * （`getPageContent`）→ 交给纯展示层（PageEditorView）→ 保存（`savePage`，
 * 服务端走 `.lock`）→ 成功后通知外层重拉全局状态（列表的标题/导航/撤下标记跟着变）。
 *
 * 可编辑五个键：title / intro（源语言那条，其它语言键保留）/ inNavigation /
 * withdrawn 四个 frontmatter 键 + `body` 正文（studio-http.md §3 注对 page 与
 * work 同样开放，ADR-0026 拍板）；modules、order、parentId 不进补丁。
 * 界面层不碰 fs / git（ARCHITECTURE.md §11.1）。
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { useStudioClient } from '../../data/context.js';
import { PageEditorView } from './PageEditorView.js';
import type { PageEditorViewState } from './PageEditorView.js';
import {
  buildPagePatch,
  isPageDirty,
  moveModule,
  readPageDraft,
  removeModule,
} from './page-editor-model.js';
import type { PageDraft } from './page-editor-model.js';

export interface PageEditorPageProps {
  /** 页面 id（路由 `#/pages/<id>` 的第二段）。 */
  readonly pageId: string;
  /** 站点源语言（project.site.sourceLocale）：简介编辑与保存都按它取/放。 */
  readonly sourceLocale: string;
  /** 保存成功后通知外层（StudioApp 重拉 /api/state，列表投影跟着变）。 */
  readonly onSaved?: () => void;
}

type ReadyState = Extract<PageEditorViewState, { status: 'ready' }>;

export function PageEditorPage(props: PageEditorPageProps): ReactElement {
  const client = useStudioClient();
  const [state, setState] = useState<PageEditorViewState>({ status: 'loading' });
  // 读盘时的 intro 完整映射：保存补丁要整对象替换，其它语言键从这里带回。
  const [introAll, setIntroAll] = useState<Readonly<Record<string, unknown>>>({});

  useEffect(() => {
    let alive = true;
    // 复位到读取中不在这里同步做（react-hooks/set-state-in-effect）：
    // StudioApp 用 key=<pageId> 渲染本组件，换页面就是重挂载，初始态自然是 loading。
    void client.getPageContent(props.pageId).then((result) => {
      if (!alive) {
        return; // 路由已切走 / 换了页面：过期响应不落地
      }
      if (!result.ok) {
        setState({
          status: 'loadFailed',
          errorKind: result.errorKind,
          ...(result.precondition?.path === undefined ? {} : { path: result.precondition.path }),
        });
        return;
      }
      const saved = readPageDraft(result.value.frontmatter, props.sourceLocale, result.value.body);
      setIntroAll(readIntroAll(result.value.frontmatter));
      setState({
        status: 'ready',
        draft: saved,
        saved,
        saving: false,
        outcome: null,
      });
    });
    return () => {
      alive = false;
    };
  }, [client, props.pageId, props.sourceLocale]);

  const patchReady = useCallback((patch: (current: ReadyState) => ReadyState): void => {
    setState((current) => (current.status === 'ready' ? patch(current) : current));
  }, []);

  const onTitleChange = useCallback(
    (title: string): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, title } })),
    [patchReady],
  );
  const onIntroChange = useCallback(
    (intro: string): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, intro } })),
    [patchReady],
  );
  const onBodyChange = useCallback(
    (body: string): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, body } })),
    [patchReady],
  );
  const onNavigationChange = useCallback(
    (inNavigation: boolean): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, inNavigation } })),
    [patchReady],
  );
  const onWithdrawnChange = useCallback(
    (withdrawn: boolean): void =>
      patchReady((current) => ({ ...current, draft: { ...current.draft, withdrawn } })),
    [patchReady],
  );

  // 模块编排（Wave 5 S5）：上移/下移/删除只动数组的顺序与成员，raw 原样保留。
  const onModuleMove = useCallback(
    (index: number, delta: -1 | 1): void =>
      patchReady((current) => ({
        ...current,
        draft: { ...current.draft, modules: moveModule(current.draft.modules, index, delta) },
      })),
    [patchReady],
  );
  const onRemoveConfirm = useCallback(
    (index: number): void =>
      patchReady((current) => ({
        ...current,
        draft: { ...current.draft, modules: removeModule(current.draft.modules, index) },
      })),
    [patchReady],
  );

  const onSave = useCallback((): void => {
    if (state.status !== 'ready' || state.saving) {
      return;
    }
    if (!isPageDirty(state.draft, state.saved)) {
      return; // 与视图的禁用同口径：不脏不发请求
    }
    const draft: PageDraft = state.draft;
    patchReady((current) => ({ ...current, saving: true }));
    void client
      .savePage(props.pageId, buildPagePatch(draft, introAll, props.sourceLocale))
      .then((result) => {
        if (result.ok) {
          patchReady((current) => ({
            ...current,
            saving: false,
            saved: draft,
            outcome: { kind: 'saved' },
          }));
          props.onSaved?.();
        } else {
          patchReady((current) => ({
            ...current,
            saving: false,
            outcome: {
              kind: 'failed',
              errorKind: result.errorKind,
              ...(result.precondition?.path === undefined
                ? {}
                : { path: result.precondition.path }),
            },
          }));
        }
      });
  }, [client, introAll, patchReady, props, state]);

  return (
    <PageEditorView
      state={state}
      sourceLocale={props.sourceLocale}
      onTitleChange={onTitleChange}
      onIntroChange={onIntroChange}
      onBodyChange={onBodyChange}
      onNavigationChange={onNavigationChange}
      onWithdrawnChange={onWithdrawnChange}
      onModuleMove={onModuleMove}
      onRemoveConfirm={onRemoveConfirm}
      onSave={onSave}
    />
  );
}

/** 只留字符串值的 intro 映射（非映射/非字符串值原样丢弃，编辑器不背坏数据）。 */
function readIntroAll(frontmatter: Readonly<Record<string, unknown>>): Record<string, unknown> {
  const intro = frontmatter['intro'];
  if (typeof intro !== 'object' || intro === null) {
    return {};
  }
  return { ...(intro as Record<string, unknown>) };
}
