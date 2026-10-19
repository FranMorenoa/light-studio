/**
 * 页面列表（Wave 4 S5 起可点开编辑）：每行是 标题链接 + 类型 + 顺序 + 导航 +
 * 状态 + 简介摘要。撤下的页面在状态列标「已撤下」，文件不动（withdrawn 只是
 * 不进导航与 sitemap，data-model.md §6.3）；明细来自 /api/state 的 `pages`
 * （B 树未提供时显示空态）。简介是 `Localized<string>` 原样投影（ADR-0026
 * 拍板），列表取源语言那条显示。
 */
import type { ReactElement } from 'react';
import { EmptyState } from '@psb/ui-kit';

import { messages } from '../app/messages.js';
import { pageEditorHash } from '../app/router.js';
import { headingStyle, mutedStyle, pageStyle } from '../app/styles.js';
import { localizedIntroText } from '../features/page-editor/page-editor-model.js';
import type { PageSummaryView } from '../data/types.js';

export interface PagesPageProps {
  readonly pages: readonly PageSummaryView[];
  /** 站点源语言（project.site.sourceLocale）：简介摘要按它取。 */
  readonly sourceLocale: string;
}

export function PagesPage(props: PagesPageProps): ReactElement {
  const text = messages.pages;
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
            </li>
          );
        })}
      </ul>
    </div>
  );
}
