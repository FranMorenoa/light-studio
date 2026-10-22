/**
 * 作品编辑页的容器：取数（`getWorkContent`）→ 组装媒体列（素材 + 使用位置 +
 * 单图作品缩略图条）→ 交给纯展示层（WorkEditorView）→ 保存（`saveWork`，
 * 服务端走 `.lock`）→ 成功后通知外层刷新全局状态。
 *
 * 界面层不碰 fs / git（ARCHITECTURE.md §11.1）：frontmatter 与正文只以接口
 * 载荷的形态经过这里；标题取 frontmatter 的 `title` 字段（缺失显示空串，
 * 让用户补上而不是报错挡门）。素材接口没有 EXIF 字段，媒体列只展示现有
 * 尺寸 / 格式 / 文件 / 校验和（见 WorkEditorView）。
 *
 * 未保存离开：有脏改动时拦截文档层的同源 hash 链接（侧栏、返回、缩略图条都
 * 走这里），三选一交给 ConfirmDialog；关窗走原生 beforeunload。保存并离开
 * 失败则留在本页，原因由保存条展示。
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';

import { uiLanguage, type StudioLang } from '../../app/messages.js';
import { useStudioClient } from '../../data/context.js';
import type { AssetSummaryView, AssetUsageView, WorkSummaryView } from '../../data/types.js';
import { countGraphemes, TITLE_LIMIT } from '../../app/title.js';
import { WorkEditorView } from './WorkEditorView.js';
import type {
  WorkEditorMedia,
  WorkEditorStripItem,
  WorkEditorUsageRef,
  WorkEditorViewState,
} from './WorkEditorView.js';

export interface WorkEditorPageProps {
  /** 作品 id（路由 `#/works/<id>` 的第二段）。 */
  readonly workId: string;
  /** `/api/state` 的素材投影：媒体台 / 照片信息用。 */
  readonly assets?: readonly AssetSummaryView[];
  /** `/api/state` 的作品投影：缩略图条与所属组照标题用。 */
  readonly works?: readonly WorkSummaryView[];
  /** 界面语言；缺省取启动时定的界面语言（`?lang=en` 时为 en，见 ADR-0024）。 */
  readonly lang?: StudioLang;
  /** 保存成功后通知外层（StudioApp 重拉 /api/state，列表标题跟着变）。 */
  readonly onSaved?: () => void;
}

function readTitle(frontMatter: Readonly<Record<string, unknown>>): string {
  const title = frontMatter['title'];
  return typeof title === 'string' ? title : '';
}

function readAssetId(frontMatter: Readonly<Record<string, unknown>>): string | null {
  const assetId = frontMatter['assetId'];
  return typeof assetId === 'string' ? assetId : null;
}

type ReadyState = Extract<WorkEditorViewState, { status: 'ready' }>;

interface LibraryIndex {
  readonly usageByAssetId: Readonly<Record<string, AssetUsageView>>;
  readonly assetBySingleWorkId: Readonly<Record<string, string>>;
}

const EMPTY_INDEX: LibraryIndex = { usageByAssetId: {}, assetBySingleWorkId: {} };

export function WorkEditorPage(props: WorkEditorPageProps): ReactElement {
  const client = useStudioClient();
  const [state, setState] = useState<WorkEditorViewState>({ status: 'loading' });
  const [assetId, setAssetId] = useState<string | null>(null);
  const [index, setIndex] = useState<LibraryIndex>(EMPTY_INDEX);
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
      const title = readTitle(result.value.frontmatter);
      setAssetId(readAssetId(result.value.frontmatter));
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

  // 使用位置 / 单图作品缩略图条一次取齐（与作品列表同一个 `/api/library` 投影）；
  // 取不到只影响媒体列，不挡编辑与保存。
  useEffect(() => {
    let cancelled = false;
    void client.library().then((result) => {
      if (cancelled || !result.ok) {
        return;
      }
      const usageByAssetId: Record<string, AssetUsageView> = {};
      const assetBySingleWorkId: Record<string, string> = {};
      result.value.assets.forEach((asset) => {
        usageByAssetId[asset.id] = asset.usage;
        if (asset.usage.singleWorkId !== null) {
          assetBySingleWorkId[asset.usage.singleWorkId] = asset.id;
        }
      });
      setIndex({ usageByAssetId, assetBySingleWorkId });
    });
    return () => {
      cancelled = true;
    };
  }, [client, props.assets, props.works]);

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
    if (countGraphemes(state.title) > TITLE_LIMIT) {
      return; // I-03：超限不自动截断，也不提交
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
          },
        }));
      }
    });
  }, [client, patchReady, props, state]);

  const dirty =
    state.status === 'ready' &&
    (state.title !== state.savedTitle || state.body !== state.savedBody);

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
    if (state.status === 'ready' && countGraphemes(state.title) > TITLE_LIMIT) {
      setPendingHash(null); // 超限先回去改标题；字段错误已经给出原因
      return;
    }
    leaveTargetRef.current = pendingHash;
    onSave();
  }, [onSave, pendingHash, state]);

  return (
    <WorkEditorView
      lang={props.lang ?? uiLanguage()}
      state={state}
      media={buildMedia(props, state, assetId, index)}
      leaveOpen={pendingHash !== null}
      onTitleChange={onTitleChange}
      onBodyChange={onBodyChange}
      onSave={onSave}
      onLeaveStay={onLeaveStay}
      onLeaveDiscard={onLeaveDiscard}
      onLeaveSave={onLeaveSave}
    />
  );
}

function buildMedia(
  props: WorkEditorPageProps,
  state: WorkEditorViewState,
  assetId: string | null,
  index: LibraryIndex,
): WorkEditorMedia {
  const works = props.works ?? [];
  const assets = props.assets ?? [];
  const assetById = new Map(assets.map((asset) => [asset.id, asset]));
  const titleById = new Map(works.map((work) => [work.id, work.title]));

  const currentAsset = assetId === null ? undefined : assetById.get(assetId);
  const usage = currentAsset === undefined ? undefined : index.usageByAssetId[currentAsset.id];
  const usages: WorkEditorUsageRef[] =
    usage === undefined
      ? []
      : usage.seriesWorkIds.map((id) => ({ workId: id, title: titleById.get(id) ?? '' }));

  const strip: WorkEditorStripItem[] = works
    .filter((work) => work.kind === 'single')
    .map((work) => ({
      workId: work.id,
      title: work.title,
      assetId: index.assetBySingleWorkId[work.id] ?? null,
      current: work.id === props.workId,
    }));
  if (!strip.some((item) => item.current)) {
    strip.unshift({
      workId: props.workId,
      title: state.status === 'ready' ? state.title : '',
      assetId: currentAsset?.id ?? null,
      current: true,
    });
  }

  return {
    photo:
      currentAsset === undefined
        ? null
        : {
            assetId: currentAsset.id,
            width: currentAsset.width,
            height: currentAsset.height,
            mime: currentAsset.mime,
            path: currentAsset.path,
            sha256: currentAsset.sha256,
          },
    strip,
    usages,
  };
}

/** 保存条上的本地时刻：`HH:mm`（24 小时制，跨平台一致，不依赖 locale 输出）。 */
function clockTime(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}
