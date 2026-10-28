/**
 * 页面列表（Wave 12 S2 改版）：每行是 标题 + 类型 + 顺序 + 导航 + 状态 + 简介 +
 * 行菜单（打开 / 复制 / 撤下取回 / 删除）。明细来自 `/api/state` 的 `pages`
 * （`inNavigation` 是按导航派生的投影，ADR-0057 / D-196）；状态列三态——
 * 撤下 > 当前语言未发布（`project.addresses[previewLocale]` 没有该页）> 在用。
 *
 * 生命周期动作走 S1 已验收的路由（ADR-0056 / D-195）：删除两段式确认 +
 * `POST /api/content/page/:id/delete`（首页不提供入口；有子页被拒时按信封顶层
 * `children` 映射成标题回显）；复制 `POST /api/content/page/:id/duplicate`
 * （首页与详情预设行不给入口，与服务端拒绝同向）；撤下 / 取回走页面补丁只发
 * `withdrawn` 一个键（`body` 与 `inNavigation` 已退场，ADR-0057 / ADR-0058）。
 * 行菜单用原生 `<details>`（SSR 可断言、零依赖）。
 *
 * 页头主按钮与空态入口都打开新建向导（`PageCreateWizard`：类型 → 标题与地址 →
 * 位置与导航三步，ADR-0056 的建页路由）；成功后重拉 state 并跳到新页面。
 * 删除后的焦点迁移逻辑保留（下一条 → 上一条 → 空态，focus-after-delete）。
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactElement, SyntheticEvent } from 'react';
import {
  Badge,
  ConfirmDialog,
  EmptyState,
  InlineAlert,
  PageHeader,
  SurfaceCard,
  WorkbenchTable,
} from '@psb/ui-kit';
import type { WorkbenchTableColumn } from '@psb/ui-kit';

import { neighborIdAfterDelete } from '../app/focus-after-delete.js';
import { errorKindLabels, interpolate, messages } from '../app/messages.js';
import { pageCreateTargetHash, pageEditorHash } from '../app/router.js';
import { localizedIntroText } from '../features/page-editor/page-editor-model.js';
import { PageCreateWizard } from '../features/page-create/PageCreateWizard.js';
import type { StudioClient } from '../data/client.js';
import type { ErrorKind, PageSummaryView } from '../data/types.js';

/** 删除失败态：errorKind 之外带上 precondition 的 reason token 与顶层 children id。 */
interface DeleteFailure {
  readonly errorKind: ErrorKind;
  readonly reason?: string;
  readonly children?: readonly string[];
}

/** 行内即时操作的失败：按动作区分标题（复制失败 / 撤下取回失败），按 errorKind 出正文。 */
interface ActionFailure {
  readonly kind: 'duplicate' | 'withdraw';
  readonly errorKind: ErrorKind;
}

export interface PagesPageProps {
  /** Studio 数据入口（删除 / 复制 / 撤下与新建向导都走它）。 */
  readonly client: StudioClient;
  readonly pages: readonly PageSummaryView[];
  /** 站点源语言（project.site.sourceLocale）：简介摘要按它取。 */
  readonly sourceLocale: string;
  /** `project.addresses`：状态列的「当前语言未发布」按 previewLocale 判。 */
  readonly addresses?: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** 地址判定的语言（StudioApp 的 previewLocale，缺省回源语言）。 */
  readonly previewLocale?: string;
  /** 任何写成功后通知外层（StudioApp 重拉 /api/state，列表跟着变）。 */
  readonly onSaved?: () => void;
}

const COLUMNS: readonly WorkbenchTableColumn[] = [
  { key: 'title', label: messages.pages.columns.title },
  { key: 'kind', label: messages.pages.columns.kind },
  { key: 'order', label: messages.pages.columns.order },
  { key: 'navigation', label: messages.pages.columns.navigation },
  { key: 'life', label: messages.pages.columns.life },
  { key: 'intro', label: messages.pages.columns.intro },
  { key: 'actions', label: messages.pages.columns.actions },
];

export function PagesPage(props: PagesPageProps): ReactElement {
  const text = messages.pages;
  // 二次确认的页面 id（null = 没有在确认中的行）、请求进行中、失败信封。
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<DeleteFailure | null>(null);
  // 行内即时操作的失败与成功提示（复制成功的「已复制页面」提示位）。
  const [actionFailure, setActionFailure] = useState<ActionFailure | null>(null);
  const [duplicatedId, setDuplicatedId] = useState<string | null>(null);
  // 新建向导的开合。
  const [createOpen, setCreateOpen] = useState(false);
  // 删除后的焦点迁移（visual-restoration-plan.md:354）：成功瞬间把目标记进 ref
  // （下一条 → 上一条 → 空态），等 onSaved 重拉的 props.pages 落地后在效果里落焦。
  // 用 ref 不用 state：效果里只改 ref，不触发 react-hooks/set-state-in-effect。
  // 'empty-anchor' 是哨兵串（页面 id 都是 ULID 形状，不会撞）＝空态落页面容器。
  const focusRequestRef = useRef<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const request = focusRequestRef.current;
    if (request === null) {
      return;
    }
    const root = rootRef.current;
    if (root === null) {
      return;
    }
    if (request === 'empty-anchor') {
      // 删光后列表回空态：主按钮（新建页面）是自然落点。
      if (props.pages.length === 0) {
        focusRequestRef.current = null;
        root.focus();
      }
      return;
    }
    const target = root.querySelector(`a[data-psb-id="${request}"]`);
    if (target instanceof HTMLElement) {
      focusRequestRef.current = null;
      target.focus();
    }
  }, [props.pages]);

  // 行菜单（原生 details）的「点外部 / Esc 关闭」：details 的 open 是非受控属性，
  // 这里直接摘属性，不为开合菜单重渲染整表。一次 document 级监听覆盖两种情况：
  // 点到任何**不含目标菜单**的地方（别的行、页面外、浮层）都收起已开菜单；
  // 点另一行的 summary 时该行自己开、其余收起。
  useEffect(() => {
    const closeMenusExcept = (target: Node): void => {
      rootRef.current?.querySelectorAll('details[data-psb="page-menu"][open]').forEach((menu) => {
        if (!menu.contains(target)) {
          menu.removeAttribute('open');
        }
      });
    };
    const onPointerDown = (event: MouseEvent): void => {
      if (event.target instanceof Node) {
        closeMenusExcept(event.target);
      }
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        rootRef.current
          ?.querySelectorAll('details[data-psb="page-menu"][open]')
          .forEach((menu) => menu.removeAttribute('open'));
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  /** 菜单动作执行后收起所在菜单（不重渲染整表，摘非受控 open 属性）。 */
  const closeMenuOf = (event: SyntheticEvent<HTMLElement>): void => {
    event.currentTarget.closest('details')?.removeAttribute('open');
  };

  /** 首页判定（ADR-0044 / D-183）：与路由层同一语义（Page.kind === 'home'）。 */
  const isHomeProtected = (id: string): boolean =>
    props.pages.find((page) => page.id === id)?.kind === 'home';

  const armDelete = (id: string): void => {
    // 兜底拦截：首页不进入确认流程、不发删除请求（入口已隐藏，这里防的是路径残留）。
    if (isHomeProtected(id)) {
      setFailure({ errorKind: 'precondition', reason: 'home-protected' });
      return;
    }
    setFailure(null);
    setDeleteId(id);
  };
  const cancelDelete = (): void => {
    setDeleteId(null);
  };
  const confirmDelete = (id: string): void => {
    // 第二道兜底：props 在确认间隙变化时也不对首页发请求（静默拦截，入口层已拦过）。
    if (deleting || isHomeProtected(id)) {
      return;
    }
    setDeleting(true);
    setFailure(null);
    void props.client.deletePage(id).then((result) => {
      setDeleting(false);
      setDeleteId(null);
      if (result.ok) {
        // 焦点迁移目标按删除前的行序算（下一条 → 上一条 → 空态容器）。
        focusRequestRef.current =
          neighborIdAfterDelete(
            props.pages.map((page) => page.id),
            id,
          ) ?? 'empty-anchor';
        props.onSaved?.();
        return;
      }
      setFailure({
        errorKind: result.errorKind,
        ...(result.precondition?.reason === undefined
          ? {}
          : { reason: result.precondition.reason }),
        ...(result.children === undefined ? {} : { children: result.children }),
      });
    });
  };

  const duplicatePage = (id: string): void => {
    // 下一个行内动作开始就清掉上一条的「已复制」提示，不让它永久挂着。
    setDuplicatedId(null);
    void props.client.duplicatePage(id).then((result) => {
      if (result.ok) {
        // 不跳转：留在列表（新行由重拉后的 state 出现），提示位说明已复制。
        setDuplicatedId(result.value.id);
        setActionFailure(null);
        props.onSaved?.();
        return;
      }
      setActionFailure({ kind: 'duplicate', errorKind: result.errorKind });
    });
  };

  const toggleWithdrawn = (page: PageSummaryView): void => {
    // 撤下 / 取回只发 withdrawn 一键（补丁顶层替换的语义下不带其它键最安全）。
    setDuplicatedId(null);
    void props.client.savePage(page.id, { withdrawn: !page.withdrawn }).then((result) => {
      if (result.ok) {
        setActionFailure(null);
        props.onSaved?.();
        return;
      }
      setActionFailure({ kind: 'withdraw', errorKind: result.errorKind });
    });
  };

  const addressLocale = props.previewLocale ?? props.sourceLocale;
  /** 状态列三态：撤下 > 当前语言未发布（地址表没有该页）> 在用；addresses 缺省不判。 */
  const lifeBadge = (page: PageSummaryView): ReactElement => {
    if (page.withdrawn) {
      return <Badge tone="warning">{text.withdrawn}</Badge>;
    }
    if (props.addresses === undefined) {
      return <Badge tone="success">{text.active}</Badge>;
    }
    const published = (props.addresses[addressLocale] ?? {})[page.id] !== undefined;
    return published ? (
      <Badge tone="success">{text.active}</Badge>
    ) : (
      <Badge tone="neutral">{text.unpublished}</Badge>
    );
  };

  const header = (
    <PageHeader
      title={messages.nav.pages}
      description={interpolate(text.total, { count: props.pages.length })}
      actions={
        <button
          className="psb-button psb-button--primary"
          data-psb="page-create-open"
          onClick={() => {
            setCreateOpen(true);
          }}
          type="button"
        >
          {text.createOpen}
        </button>
      }
    />
  );

  const rows = props.pages.map((page) => {
    const intro = localizedIntroText(page.intro, props.sourceLocale);
    // 复制入口的服务端同向拦截（ADR-0056 §2.2-2）：首页唯一、详情预设至多一个。
    const canDuplicate = page.kind !== 'home' && page.kind !== 'detail-preset';
    return {
      id: page.id,
      cells: {
        title: (
          <a className="psb-pages-title-link" data-psb-id={page.id} href={pageEditorHash(page.id)}>
            {page.title}
          </a>
        ),
        kind: <span className="psb-editor-muted">{text.kindLabels[page.kind]}</span>,
        order: <span className="psb-pages-order">{page.order}</span>,
        navigation: (
          <Badge tone={page.inNavigation ? 'gold' : 'neutral'}>
            {page.inNavigation ? text.inNavigation : text.notInNavigation}
          </Badge>
        ),
        life: lifeBadge(page),
        intro:
          intro.length === 0 ? (
            <span className="psb-editor-muted">—</span>
          ) : (
            <span className="psb-pages-intro" title={intro}>
              {intro}
            </span>
          ),
        // 行菜单（原生 details：SSR 可断言、零依赖）；首页行只留打开与撤下。
        actions:
          page.kind === 'home' ? (
            <details className="psb-row-menu" data-psb="page-menu">
              <summary>{text.menuSummary}</summary>
              <div className="psb-row-menu-list" role="menu">
                <a href={pageEditorHash(page.id)} role="menuitem">
                  {text.menuOpen}
                </a>
                <button
                  onClick={(event) => {
                    closeMenuOf(event);
                    toggleWithdrawn(page);
                  }}
                  role="menuitem"
                  type="button"
                >
                  {page.withdrawn ? text.restore : text.withdraw}
                </button>
              </div>
            </details>
          ) : (
            <details className="psb-row-menu" data-psb="page-menu">
              <summary>{text.menuSummary}</summary>
              <div className="psb-row-menu-list" role="menu">
                <a href={pageEditorHash(page.id)} role="menuitem">
                  {text.menuOpen}
                </a>
                {canDuplicate ? (
                  <button
                    data-psb="page-duplicate"
                    onClick={(event) => {
                      closeMenuOf(event);
                      duplicatePage(page.id);
                    }}
                    role="menuitem"
                    type="button"
                  >
                    {text.duplicate}
                  </button>
                ) : null}
                <button
                  data-psb="page-withdraw"
                  onClick={(event) => {
                    closeMenuOf(event);
                    toggleWithdrawn(page);
                  }}
                  role="menuitem"
                  type="button"
                >
                  {page.withdrawn ? text.restore : text.withdraw}
                </button>
                <button
                  className="psb-button--danger-text"
                  data-psb="page-delete"
                  onClick={(event) => {
                    closeMenuOf(event);
                    armDelete(page.id);
                  }}
                  role="menuitem"
                  type="button"
                >
                  {text.delete}
                </button>
              </div>
            </details>
          ),
      },
    };
  });

  const armed = deleteId === null ? null : props.pages.find((page) => page.id === deleteId);

  /** has-children 的子页 id → 标题回显（列表里找不到的给 id 本身）。 */
  const childTitles = (failure: DeleteFailure): string =>
    (failure.children ?? [])
      .map((id) => props.pages.find((page) => page.id === id)?.title ?? id)
      .join('、');
  /** has-children 拒绝的成句；其它按既有 token / errorKind 分支。 */
  const deleteFailureText = (failure: DeleteFailure): string => {
    if (failure.reason === 'home-protected') {
      return text.deleteBlockedHome;
    }
    if (failure.reason === 'has-children') {
      return interpolate(text.deleteBlockedChildren, { titles: childTitles(failure) });
    }
    return errorKindLabels[failure.errorKind];
  };

  return (
    <div className="psb-editor-page" data-psb="pages-page" ref={rootRef} tabIndex={-1}>
      {header}
      {props.pages.length === 0 ? (
        <EmptyState
          action={
            <button
              className="psb-button psb-button--primary"
              data-psb="page-create-open"
              onClick={() => {
                setCreateOpen(true);
              }}
              type="button"
            >
              {text.createOpen}
            </button>
          }
          title={text.emptyTitle}
          description={text.emptyDescription}
        />
      ) : (
        <SurfaceCard flush>
          <WorkbenchTable columns={COLUMNS} label={messages.nav.pages} rows={rows} />
        </SurfaceCard>
      )}
      {duplicatedId === null ? null : (
        <p className="psb-editor-note" data-psb="page-duplicated" role="status">
          {text.duplicated}
        </p>
      )}
      {actionFailure === null ? null : (
        <InlineAlert
          title={actionFailure.kind === 'duplicate' ? text.duplicateFailed : text.withdrawFailed}
          tone="danger"
        >
          {errorKindLabels[actionFailure.errorKind]}
        </InlineAlert>
      )}
      {failure === null ? null : (
        <InlineAlert title={text.deleteFailed} tone="danger">
          {deleteFailureText(failure)}
        </InlineAlert>
      )}
      <ConfirmDialog
        cancelLabel={text.deleteCancel}
        confirmLabel={text.deleteConfirmYes}
        message={text.deleteConfirm}
        onCancel={cancelDelete}
        onConfirm={() => {
          if (deleteId !== null) {
            confirmDelete(deleteId);
          }
        }}
        open={armed !== undefined && armed !== null}
        pending={deleting}
        pendingLabel={text.deleting}
        title={text.deleteHeading}
        tone="danger"
      />
      <PageCreateWizard
        addresses={props.addresses ?? {}}
        client={props.client}
        onClose={() => {
          setCreateOpen(false);
        }}
        onCreated={(id) => {
          props.onSaved?.();
          if (typeof window !== 'undefined') {
            window.location.hash = pageCreateTargetHash(id);
          }
        }}
        open={createOpen}
        pages={props.pages}
        sourceLocale={props.sourceLocale}
      />
    </div>
  );
}
