/**
 * 页面列表（Wave 4 S5 起可点开编辑）：每行是 标题 + 类型 + 顺序 + 导航 +
 * 状态 + 简介 + 行操作。撤下的页面在状态列标「已撤下」，文件不动（withdrawn
 * 只是不进导航与 sitemap，data-model.md §6.3）；明细来自 /api/state 的
 * `pages`（B 树未提供时显示空态）。简介是 `Localized<string>` 原样投影
 * （ADR-0026 拍板），列表取源语言那条显示。
 *
 * 删除入口（studio-http.md §3 的 page delete 行，ADR-0043 / D-182）：行内
 * 「删除页面」经 ConfirmDialog 二次确认后走 `POST /api/content/page/:id/delete`，
 * 移入项目文件夹的回收区 `.trash/`（与作品 / 合集两条删除同款），指向该页的
 * 导航条目由服务端一并移除（I-10）；成功后 `onSaved` 通知外层重拉 state。
 * 确认文案按 ADR-0038 §2.5 硬要求写明「回收区仅在本机项目文件夹完整时有效」
 * （中英同款）；失败按 errorKind 展示，不拼成品句子。
 *
 * 首页不提供删除出口（ADR-0044 / D-183，双层拦截的界面半边）：`kind: 'home'`
 * 的行**不渲染**删除按钮（双层取「隐藏」），`armDelete` / `confirmDelete` 再各拦
 * 一道——客户端对首页不发出删除请求；服务端拒绝（precondition / home-protected）
 * 按 reason token 查 `messages.pages.deleteBlockedHome` 展示（中英双份，不拼句子）。
 *
 * 页头「新建页面」缺口：客户端与内核都没有页面创建接口（client.ts 只有页面
 * 保存 / 删除；studio-http.md §3 无 page create），B1 不摆假入口，登记在
 * 工作树手记与交付报告。
 */
import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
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
import { pageEditorHash } from '../app/router.js';
import { localizedIntroText } from '../features/page-editor/page-editor-model.js';
import type { StudioClient } from '../data/client.js';
import type { ErrorKind, PageSummaryView } from '../data/types.js';

/** 删除失败态：errorKind 之外带上 precondition 的 reason token（home-protected 按它翻文案）。 */
interface DeleteFailure {
  readonly errorKind: ErrorKind;
  readonly reason?: string;
}

export interface PagesPageProps {
  /** Studio 数据入口（删除走 `POST /api/content/page/:id/delete`）。 */
  readonly client: StudioClient;
  readonly pages: readonly PageSummaryView[];
  /** 站点源语言（project.site.sourceLocale）：简介摘要按它取。 */
  readonly sourceLocale: string;
  /** 删除成功后通知外层（StudioApp 重拉 /api/state，列表跟着变）。 */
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
      // 页面列表空态没有主按钮（页面创建接口不存在，不摆假入口）：落点 = 页面容器。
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
      const preconditionReason = result.precondition?.reason;
      setFailure(
        preconditionReason === undefined
          ? { errorKind: result.errorKind }
          : { errorKind: result.errorKind, reason: preconditionReason },
      );
    });
  };

  const header = (
    <PageHeader
      title={messages.nav.pages}
      description={interpolate(text.total, { count: props.pages.length })}
    />
  );

  if (props.pages.length === 0) {
    return (
      <div className="psb-editor-page" data-psb="pages-page" ref={rootRef} tabIndex={-1}>
        {header}
        <EmptyState title={text.emptyTitle} description={text.emptyDescription} />
      </div>
    );
  }

  const rows = props.pages.map((page) => {
    const intro = localizedIntroText(page.intro, props.sourceLocale);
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
        life: (
          <Badge tone={page.withdrawn ? 'warning' : 'success'}>
            {page.withdrawn ? text.withdrawn : text.active}
          </Badge>
        ),
        intro:
          intro.length === 0 ? (
            <span className="psb-editor-muted">—</span>
          ) : (
            <span className="psb-pages-intro" title={intro}>
              {intro}
            </span>
          ),
        // 首页行不提供删除入口（ADR-0044 / D-183：隐藏，站点入口不给删除出口）。
        actions:
          page.kind === 'home' ? (
            <span className="psb-editor-muted">—</span>
          ) : (
            <button
              className="psb-button psb-button--ghost psb-button--sm"
              data-psb="page-delete"
              onClick={() => {
                armDelete(page.id);
              }}
              type="button"
            >
              {text.delete}
            </button>
          ),
      },
    };
  });

  const armed = deleteId === null ? null : props.pages.find((page) => page.id === deleteId);

  return (
    <div className="psb-editor-page" data-psb="pages-page" ref={rootRef} tabIndex={-1}>
      {header}
      <SurfaceCard flush>
        <WorkbenchTable columns={COLUMNS} label={messages.nav.pages} rows={rows} />
      </SurfaceCard>
      {failure === null ? null : (
        <InlineAlert title={text.deleteFailed} tone="danger">
          {/* home-protected 按 reason token 查表（ADR-0044 / D-183），其余按 errorKind 分支。 */}
          {failure.reason === 'home-protected'
            ? text.deleteBlockedHome
            : errorKindLabels[failure.errorKind]}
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
    </div>
  );
}
