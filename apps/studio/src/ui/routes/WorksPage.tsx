/**
 * 作品列表（容器 + 纯视图）：状态徽标 + 空态 + 组照的「组照 · N 张」。
 *
 * WorkSummary 契约只有 `{ id, kind, title, badge }`（studio-http.md §3 state 行，
 * 不改契约）：组照的成员数按任务书口径按需调 `GET /api/content/work/:id` 取
 * `members` 数出来——与素材库的 usage 标记同款（本地单用户工具，N 次轻量 GET
 * 可接受；取不到的组照回退显示「组照」，不打挂列表）。更好的口径（WorkSummary
 * 直接带 memberCount）记在 S3 日志的待拍板项里。
 *
 * 明细来自 /api/state 的 `works`（契约未成文前的扩展，B 树未提供时显示空态——
 * 见工作树手记的待拍板项）；本页不做业务判断，状态文案按徽标态查表。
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

/** 组照 id → 成员数（`GET /api/content/work/:id` 的 members 长度；取不到不进表）。 */
function useSeriesCounts(
  client: StudioClient,
  works: readonly WorkSummaryView[],
): Readonly<Record<string, number>> {
  const [counts, setCounts] = useState<Readonly<Record<string, number>>>({});
  useEffect(() => {
    let cancelled = false;
    const seriesWorks = works.filter((work) => work.kind === 'series');
    void Promise.all(seriesWorks.map((work) => client.getWorkContent(work.id))).then((results) => {
      if (cancelled) {
        return;
      }
      const next: Record<string, number> = {};
      seriesWorks.forEach((work, index) => {
        const result = results[index];
        if (result === undefined || !result.ok) {
          return;
        }
        const members = result.value.frontmatter['members'];
        if (Array.isArray(members)) {
          next[work.id] = members.length;
        }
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
