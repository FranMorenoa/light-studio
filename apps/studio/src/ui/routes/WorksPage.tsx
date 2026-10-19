/**
 * 作品列表（容器 + 纯视图）：状态徽标 + 空态 + 组照的「组照 · N 张」。
 *
 * 组照成员数走 `GET /api/library` 的 `series`（studio-http.md §3，ADR-0026
 * §3-5 拍板）：一次拿全部组照作品的 `{ id, memberCount }`，替代此前逐组照调
 * `GET /api/content/work/:id` 的 N 次请求；取不到的组照回退显示「组照」，
 * 不打挂列表。
 *
 * 明细来自 /api/state 的 `works`（B 树未提供时显示空态——见工作树手记的
 * 待拍板项）；本页不做业务判断，状态文案按徽标态查表。
 */
import { useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { EmptyState, StatusBadge } from '@psb/ui-kit';
import type { StatusState } from '@psb/ui-kit';

import { interpolate, messages } from '../app/messages.js';
import { workEditorHash } from '../app/router.js';
import { headingStyle, mutedStyle, pageStyle } from '../app/styles.js';
import type { StudioClient } from '../data/client.js';
import type { WorkSummaryView } from '../data/types.js';

export interface WorksPageProps {
  readonly client: StudioClient;
  readonly works: readonly WorkSummaryView[];
  readonly total: number;
}

/** 组照 id → 成员数（`GET /api/library` 的 `series`；取不到不进表，回退「组照」）。 */
function useSeriesCounts(
  client: StudioClient,
  works: readonly WorkSummaryView[],
): Readonly<Record<string, number>> {
  const [counts, setCounts] = useState<Readonly<Record<string, number>>>({});
  useEffect(() => {
    let cancelled = false;
    void client.library().then((result) => {
      if (cancelled || !result.ok) {
        return;
      }
      const next: Record<string, number> = {};
      result.value.series.forEach((entry) => {
        next[entry.id] = entry.memberCount;
      });
      setCounts(next);
    });
    return () => {
      cancelled = true;
    };
  }, [client, works]);
  return counts;
}

export function WorksPage(props: WorksPageProps): ReactElement {
  const seriesCounts = useSeriesCounts(props.client, props.works);
  return <WorksView works={props.works} total={props.total} seriesCounts={seriesCounts} />;
}

export interface WorksViewProps {
  readonly works: readonly WorkSummaryView[];
  readonly total: number;
  /** 组照 id → 成员数；缺项回退显示不带数量的「组照」。 */
  readonly seriesCounts: Readonly<Record<string, number>>;
}

export function WorksView(props: WorksViewProps): ReactElement {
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
            <span style={mutedStyle}>{kindLabel(work, props.seriesCounts)}</span>
            <WorkBadge state={work.badge} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** kind 文案：单图「单图」；组照有成员数给「组照 · N 张」，没有就「组照」。 */
function kindLabel(work: WorkSummaryView, seriesCounts: Readonly<Record<string, number>>): string {
  if (work.kind === 'single') {
    return messages.works.kindSingle;
  }
  const count = seriesCounts[work.id];
  return count === undefined
    ? messages.works.kindSeries
    : interpolate(messages.works.seriesCount, { count });
}

function WorkBadge(props: { state: StatusState }): ReactElement {
  return <StatusBadge state={props.state} label={messages.works.badges[props.state]} />;
}
