/**
 * 作品编辑页的容器：取数（`getWorkContent`）→ 交给纯展示层（WorkEditorView）
 * → 保存（`saveWork`，服务端走 `.lock`）→ 成功后通知外层刷新全局状态。
 *
 * 界面层不碰 fs / git（ARCHITECTURE.md §11.1）：frontmatter 与正文只以接口
 * 载荷的形态经过这里；标题取 frontmatter 的 `title` 字段（缺失显示空串，
 * 让用户补上而不是报错挡门）。
 */
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';

import { uiLanguage, type StudioLang } from '../../app/messages.js';
import { useStudioClient } from '../../data/context.js';
import { WorkEditorView } from './WorkEditorView.js';
import type { WorkEditorViewState } from './WorkEditorView.js';

export interface WorkEditorPageProps {
  /** 作品 id（路由 `#/works/<id>` 的第二段）。 */
  readonly workId: string;
  /** 界面语言；缺省取启动时定的界面语言（`?lang=en` 时为 en，见 ADR-0024）。 */
  readonly lang?: StudioLang;
  /** 保存成功后通知外层（StudioApp 重拉 /api/state，列表标题跟着变）。 */
  readonly onSaved?: () => void;
}

function readTitle(frontMatter: Readonly<Record<string, unknown>>): string {
  const title = frontMatter['title'];
  return typeof title === 'string' ? title : '';
}

type ReadyState = Extract<WorkEditorViewState, { status: 'ready' }>;

export function WorkEditorPage(props: WorkEditorPageProps): ReactElement {
  const client = useStudioClient();
  const [state, setState] = useState<WorkEditorViewState>({ status: 'loading' });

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
      const title = readTitle(result.value.frontmatter);
      setState({
        status: 'ready',
        title,
        body: result.value.body,
        savedTitle: title,
        savedBody: result.value.body,
        saving: false,
        outcome: null,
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
    (title: string): void => patchReady((current) => ({ ...current, title })),
    [patchReady],
  );
  const onBodyChange = useCallback(
    (body: string): void => patchReady((current) => ({ ...current, body })),
    [patchReady],
  );

  const onSave = useCallback((): void => {
    if (state.status !== 'ready' || state.saving) {
      return;
    }
    const { title, body } = state;
    patchReady((current) => ({ ...current, saving: true }));
    void client.saveWork(props.workId, { title, body }).then((result) => {
      if (result.ok) {
        patchReady((current) => ({
          ...current,
          saving: false,
          savedTitle: title,
          savedBody: body,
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
            ...(result.precondition?.path === undefined ? {} : { path: result.precondition.path }),
          },
        }));
      }
    });
  }, [client, patchReady, props, state]);

  return (
    <WorkEditorView
      lang={props.lang ?? uiLanguage()}
      state={state}
      onTitleChange={onTitleChange}
      onBodyChange={onBodyChange}
      onSave={onSave}
    />
  );
}
