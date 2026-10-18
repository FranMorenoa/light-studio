/**
 * 作品列表：状态徽标 + 空态。
 * 明细来自 /api/state 的 `works`（契约未成文，B 树未提供时显示空态——
 * 见工作树手记的待拍板项）；本页不做业务判断，状态文案按徽标态查表。
 */
import type { ReactElement } from 'react';
import { EmptyState, StatusBadge } from '@psb/ui-kit';
import type { StatusState } from '@psb/ui-kit';

import { interpolate, messages } from '../app/messages.js';
import { workEditorHash } from '../app/router.js';
import { headingStyle, mutedStyle, pageStyle } from '../app/styles.js';
import type { WorkSummaryView } from '../data/types.js';

export interface WorksPageProps {
  readonly works: readonly WorkSummaryView[];
  readonly total: number;
}

const KIND_LABELS: Readonly<Record<WorkSummaryView['kind'], string>> = {
  single: messages.works.kindSingle,
  series: messages.works.kindSeries,
};

export function WorksPage(props: WorksPageProps): ReactElement {
  if (props.works.length === 0) {
    return (
      <div style={pageStyle}>
        <h2 style={headingStyle}>{messages.nav.works}</h2>
        <EmptyState
          title={messages.works.emptyTitle}
          description={messages.works.emptyDescription}
        />
      </div>
    );
  }
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.nav.works}</h2>
      <p style={mutedStyle}>{interpolate(messages.works.total, { count: props.total })}</p>
      <ul
        style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 'var(--space-2)' }}
      >
        {props.works.map((work) => (
          <li
            key={work.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 'var(--space-3)',
              padding: 'var(--space-2) var(--space-3)',
              border: '1px solid var(--line)',
            }}
          >
            <a href={workEditorHash(work.id)} style={{ color: 'var(--ink)' }}>
              {work.title}
            </a>
            <span style={mutedStyle}>{KIND_LABELS[work.kind]}</span>
            <WorkBadge state={work.badge} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function WorkBadge(props: { state: StatusState }): ReactElement {
  return <StatusBadge state={props.state} label={messages.works.badges[props.state]} />;
}
