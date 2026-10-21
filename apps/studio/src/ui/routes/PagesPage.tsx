/**
 * 页面列表（Wave 4 S5 起可点开编辑）：每行是 标题链接 + 类型 + 顺序 + 导航 +
 * 状态 + 简介摘要。撤下的页面在状态列标「已撤下」，文件不动（withdrawn 只是
 * 不进导航与 sitemap，data-model.md §6.3）；明细来自 /api/state 的 `pages`
 * （B 树未提供时显示空态）。简介是 `Localized<string>` 原样投影（ADR-0026
 * 拍板），列表取源语言那条显示。
 *
 * 删除入口（studio-http.md §3 的 page delete 行，ADR-0043 / D-182）：行内
 * 「删除页面」两段式确认后走 `POST /api/content/page/:id/delete`，移入项目
 * 文件夹的回收区 `.trash/`（与作品 / 合集两条删除同款），指向该页的导航条目
 * 由服务端一并移除（I-10）；成功后 `onSaved` 通知外层重拉 state。确认文案按
 * ADR-0038 §2.5 硬要求写明「回收区仅在本机项目文件夹完整时有效」（中英同款）；
 * 失败按 errorKind 展示，不拼成品句子。
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import { EmptyState } from '@psb/ui-kit';

import { errorKindLabels, messages } from '../app/messages.js';
import { pageEditorHash } from '../app/router.js';
import { buttonStyle, headingStyle, mutedStyle, pageStyle } from '../app/styles.js';
import { localizedIntroText } from '../features/page-editor/page-editor-model.js';
import type { StudioClient } from '../data/client.js';
import type { ErrorKind, PageSummaryView } from '../data/types.js';

export interface PagesPageProps {
  /** Studio 数据入口（删除走 `POST /api/content/page/:id/delete`）。 */
  readonly client: StudioClient;
  readonly pages: readonly PageSummaryView[];
  /** 站点源语言（project.site.sourceLocale）：简介摘要按它取。 */
  readonly sourceLocale: string;
  /** 删除成功后通知外层（StudioApp 重拉 /api/state，列表跟着变）。 */
  readonly onSaved?: () => void;
}

export function PagesPage(props: PagesPageProps): ReactElement {
  const text = messages.pages;
  // 两段式删除的进行态：armed 的页面 id（null = 没有在确认中的行）、请求进行中、失败信封的 errorKind。
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [failure, setFailure] = useState<ErrorKind | null>(null);

  const armDelete = (id: string): void => {
    setFailure(null);
    setDeleteId(id);
  };
  const cancelDelete = (): void => {
    setFailure(null);
    setDeleteId(null);
  };
  const confirmDelete = (id: string): void => {
    if (deleting) {
      return;
    }
    setDeleting(true);
    setFailure(null);
    void props.client.deletePage(id).then((result) => {
      setDeleting(false);
      if (result.ok) {
        setDeleteId(null);
        props.onSaved?.();
        return;
      }
      setFailure(result.errorKind);
    });
  };

  if (props.pages.length === 0) {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{messages.nav.pages}</h2>
        <EmptyState title={text.emptyTitle} description={text.emptyDescription} />
      </div>
    );
  }
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.nav.pages}</h2>
      <ul
        style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--space-2)' }}
      >
        {props.pages.map((page) => {
          const intro = localizedIntroText(page.intro, props.sourceLocale);
          const armed = deleteId === page.id;
          return (
            <li
              key={page.id}
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 'var(--space-3)',
                padding: 'var(--space-2) var(--space-3)',
                border: '1px solid var(--line)',
              }}
            >
              <a href={pageEditorHash(page.id)} style={{ color: 'var(--ink)' }}>
                {page.title}
              </a>
              <span style={mutedStyle}>{text.kindLabels[page.kind]}</span>
              <span style={mutedStyle}>
                {text.columns.order} {page.order}
              </span>
              <span style={mutedStyle}>
                {page.inNavigation ? text.inNavigation : text.notInNavigation}
              </span>
              <span
                style={
                  page.withdrawn ? { ...mutedStyle, color: 'var(--danger, #b42318)' } : mutedStyle
                }
              >
                {page.withdrawn ? text.withdrawn : text.active}
              </span>
              {intro.length === 0 ? null : <span style={mutedStyle}>{intro}</span>}
              {armed ? null : (
                <span style={{ marginLeft: 'auto' }}>
                  <button
                    type="button"
                    style={buttonStyle}
                    disabled={deleting}
                    onClick={() => {
                      armDelete(page.id);
                    }}
                  >
                    {text.delete}
                  </button>
                </span>
              )}
              {armed ? (
                <span
                  style={{
                    marginLeft: 'auto',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    gap: 'var(--space-2)',
                  }}
                >
                  <span>{text.deleteConfirm}</span>
                  <button
                    type="button"
                    style={buttonStyle}
                    disabled={deleting}
                    onClick={() => {
                      confirmDelete(page.id);
                    }}
                  >
                    {text.deleteConfirmYes}
                  </button>
                  <button type="button" style={buttonStyle} onClick={cancelDelete}>
                    {text.deleteCancel}
                  </button>
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {deleting ? <p role="status">{text.deleting}</p> : null}
      {failure === null ? null : (
        <p role="alert">
          {text.deleteFailed}：{errorKindLabels[failure]}
        </p>
      )}
    </div>
  );
}
