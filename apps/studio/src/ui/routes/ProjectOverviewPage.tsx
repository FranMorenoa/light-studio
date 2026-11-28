/**
 * 项目概览：页头 → 四项指标 → 最近素材 / 待办 → 最近提交。
 *
 * 数据只来自 GET /api/state 的现有投影（project / counts / assets / works /
 * pages）与 GET /api/timeline；本页零判断，不新增内核字段。缩略图经图片
 * store 取 480 档，取不到就留空媒体位，不显示假图。
 */
import type { ReactElement } from 'react';
import { Badge, EmptyState, MetricCard, PageHeader, SurfaceCard } from '@psb/ui-kit';

import { interpolate, messages } from '../app/messages.js';
import { useAssetImageUrl } from '../data/image-context.js';
import type {
  AssetSummaryView,
  CountsPayload,
  PageSummaryView,
  ProjectView,
  TimelineCommitView,
  WorkSummaryView,
} from '../data/types.js';

/** 「最近提交」块的三态（StudioApp 拉取后传入；undefined = 界面还没开始拉）。 */
export type TimelineBlock =
  | Readonly<{ status: 'loading' }>
  | Readonly<{ status: 'ready'; commits: readonly TimelineCommitView[] }>
  | Readonly<{ status: 'error' }>;

export interface ProjectOverviewPageProps {
  readonly project: ProjectView;
  readonly counts: CountsPayload;
  readonly appVersion?: string;
  /** `| undefined` 是给 exactOptionalPropertyTypes 的：调用方原样转发自己的可空态。 */
  readonly timeline?: TimelineBlock | undefined;
  readonly assets?: readonly AssetSummaryView[];
  readonly works?: readonly WorkSummaryView[];
  readonly pages?: readonly PageSummaryView[];
}

const RECENT_LIMIT = 12;

export function ProjectOverviewPage(props: ProjectOverviewPageProps): ReactElement {
  const { project } = props;
  const assets = props.assets ?? [];
  const works = props.works ?? [];
  const pages = props.pages ?? [];
  const meta = [
    project.site.author,
    project.site.locales.join(' + '),
    `v${String(project.schemaVersion)}`,
    project.site.styleFamily?.id ?? project.site.preset ?? '',
  ].filter((entry) => entry.length > 0);

  return (
    <div>
      <PageHeader title={project.site.name} description={meta.join(' · ')} />

      <section aria-labelledby="psb-overview-counts">
        <h2 className="psb-visually-hidden" id="psb-overview-counts">
          {messages.overview.countsHeading}
        </h2>
        <div className="psb-overview-metrics">
          <MetricCard label={messages.overview.countsLabels.pages} value={props.counts.pages} />
          <MetricCard label={messages.overview.countsLabels.works} value={props.counts.works} />
          <MetricCard
            label={messages.overview.countsLabels.collections}
            value={props.counts.collections}
          />
          <MetricCard label={messages.overview.countsLabels.assets} value={props.counts.assets} />
        </div>
      </section>

      <div className="psb-overview-grid">
        <SurfaceCard
          title={messages.overview.recentHeading}
          description={messages.overview.recentDescription}
        >
          {assets.length === 0 ? (
            <EmptyState
              compact
              title={messages.overview.recentEmptyTitle}
              description={messages.overview.recentEmptyDescription}
            />
          ) : (
            <ul aria-label={messages.overview.recentHeading} className="psb-overview-recent">
              {assets.slice(0, RECENT_LIMIT).map((asset) => (
                <li className="psb-overview-recent-item" key={asset.id}>
                  <RecentAssetThumb asset={asset} />
                  <span className="psb-overview-recent-text">
                    <span className="psb-overview-recent-title">{asset.title}</span>
                    <span className="psb-overview-recent-meta">
                      {asset.width}×{asset.height}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </SurfaceCard>

        <SurfaceCard
          title={messages.overview.todoHeading}
          description={messages.overview.todoDescription}
        >
          <TodoList works={works} pages={pages} />
        </SurfaceCard>
      </div>

      <TimelineSection timeline={props.timeline} />
    </div>
  );
}

function RecentAssetThumb(props: { asset: AssetSummaryView }): ReactElement {
  const url = useAssetImageUrl(props.asset.id, 480);
  const isVideo = props.asset.mime.startsWith('video/');
  return (
    <span className="psb-overview-recent-thumb">
      {isVideo ? (
        <span aria-hidden="true">▶</span>
      ) : url === null ? null : (
        <img alt={props.asset.title} src={url} />
      )}
    </span>
  );
}

function TodoList(props: {
  works: readonly WorkSummaryView[];
  pages: readonly PageSummaryView[];
}): ReactElement {
  const countByBadge = (badge: WorkSummaryView['badge']): number =>
    props.works.filter((work) => work.badge === badge).length;
  const rows = [
    {
      key: 'dirty',
      label: messages.overview.todoDirty,
      count: countByBadge('dirty'),
      tone: 'warning' as const,
    },
    {
      key: 'failed',
      label: messages.overview.todoFailed,
      count: countByBadge('failed'),
      tone: 'danger' as const,
    },
    {
      key: 'stale',
      label: messages.overview.todoStale,
      count: countByBadge('stale'),
      tone: 'warning' as const,
    },
    {
      key: 'withdrawn',
      label: messages.overview.todoWithdrawn,
      count: props.pages.filter((page) => page.withdrawn).length,
      tone: 'neutral' as const,
    },
  ].filter((row) => row.count > 0);

  if (rows.length === 0) {
    return <p className="psb-overview-empty">{messages.overview.todoNone}</p>;
  }
  return (
    <ul className="psb-overview-todo">
      {rows.map((row) => (
        <li className="psb-overview-todo-item" key={row.key}>
          <span>{row.label}</span>
          <Badge tone={row.tone}>
            {interpolate(messages.overview.todoCount, { count: row.count })}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

/** 最近提交（GET /api/timeline，只读）：加载中 / 失败 / 空仓 / 列表四态。 */
function TimelineSection(props: { timeline?: TimelineBlock | undefined }): ReactElement {
  const timeline = props.timeline;
  return (
    <SurfaceCard title={messages.timeline.heading}>
      {timeline === undefined || timeline.status === 'loading' ? (
        <p className="psb-overview-empty">{messages.timeline.loading}</p>
      ) : timeline.status === 'error' ? (
        <p className="psb-overview-empty" role="alert">
          {messages.timeline.loadFailed}
        </p>
      ) : timeline.commits.length === 0 ? (
        <p className="psb-overview-empty">{messages.timeline.empty}</p>
      ) : (
        <ul className="psb-overview-timeline">
          {timeline.commits.map((commit) => (
            <li className="psb-overview-timeline-item" key={commit.id}>
              <span className="psb-overview-timeline-time">{formatCommitDate(commit.date)}</span>
              <span className="psb-overview-timeline-text">
                <span>{commit.summary}</span>
                <span className="psb-overview-recent-meta">
                  {shortHash(commit.id)} · {commit.author}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </SurfaceCard>
  );
}

/** 40 位 sha 截短成 git 惯例的 7 位展示；短了就原样（不猜）。 */
function shortHash(id: string): string {
  return id.slice(0, 7);
}

/** ISO 作者时间 → `YYYY-MM-DD HH:mm`；解析不动就原样展示（不做时区换算）。 */
function formatCommitDate(iso: string): string {
  const compact = `${iso.slice(0, 10)} ${iso.slice(11, 16)}`.trim();
  return compact.length === 16 ? compact : iso;
}
