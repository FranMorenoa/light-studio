/**
 * 页面列表：WorkbenchTable 展示 标题 / 类型 / 顺序 / 导航 / 状态。
 * 明细来自 /api/state 的 `pages`（契约未成文，B 树未提供时显示空态）。
 */
import type { ReactElement } from 'react';
import { EmptyState, WorkbenchTable } from '@psb/ui-kit';

import { messages } from '../app/messages.js';
import { headingStyle, pageStyle } from '../app/styles.js';
import type { PageSummaryView } from '../data/types.js';

export interface PagesPageProps {
  readonly pages: readonly PageSummaryView[];
}

export function PagesPage(props: PagesPageProps): ReactElement {
  if (props.pages.length === 0) {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{messages.nav.pages}</h2>
        <EmptyState
          title={messages.pages.emptyTitle}
          description={messages.pages.emptyDescription}
        />
      </div>
    );
  }
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.nav.pages}</h2>
      <WorkbenchTable
        columns={[
          { key: 'title', label: messages.pages.columns.title },
          { key: 'kind', label: messages.pages.columns.kind },
          { key: 'order', label: messages.pages.columns.order },
          { key: 'navigation', label: messages.pages.columns.navigation },
          { key: 'life', label: messages.pages.columns.life },
        ]}
        rows={props.pages.map((page) => ({
          id: page.id,
          title: page.title,
          kind: messages.pages.kindLabels[page.kind],
          order: String(page.order),
          navigation: page.inNavigation
            ? messages.pages.inNavigation
            : messages.pages.notInNavigation,
          life: page.withdrawn ? messages.pages.withdrawn : messages.pages.active,
        }))}
      />
    </div>
  );
}
