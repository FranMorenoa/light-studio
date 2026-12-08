/**
 * 项目概览：页头 → 四项可点击指标卡 → 最近素材 / 待办（等高双栏） → 最近提交。
 *
 * 数据只来自 GET /api/state 的现有投影与 GET /api/timeline；缩略图经图片 store 取 480 档。
 * 根据 RuntimeContext 自动区分桌面端与自托管服务端：服务端隐藏本机目录打开入口，
 * 快捷动作直达网页上传（#/import）与线上发布/回切（#/preview）。
 */
import type { ReactElement } from 'react';
import { Badge, EmptyState, MetricCard, PageHeader, SurfaceCard } from '@psb/ui-kit';

import { interpolate, messages, uiLanguage } from '../app/messages.js';
import { useAssetImageUrl } from '../data/image-context.js';
import { useRuntimeContext } from '../data/runtime-context.js';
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

function overviewText() {
  return uiLanguage() === 'en'
    ? {
        metricHints: {
          pages: 'Manage pages →',
          works: 'Browse works →',
          collections: 'Organize collections →',
          assets: 'Open library →',
        },
        quickImportDesktop: 'Import photos',
        quickImportServer: 'Upload photos',
        quickLibrary: 'Open library',
        quickPreviewDesktop: 'Preview & publish',
        quickPreviewServer: 'Preview & release',
        openProjectFolder: 'Open folder',
        unknownCommitSummary: 'Updated project files',
      }
    : {
        metricHints: {
          pages: '管理页面 →',
          works: '浏览作品 →',
          collections: '管理合集 →',
          assets: '浏览素材 →',
        },
        quickImportDesktop: '导入照片',
        quickImportServer: '上传照片',
        quickLibrary: '查看素材库',
        quickPreviewDesktop: '预览与发布',
        quickPreviewServer: '线上发布与回切',
        openProjectFolder: '打开本地目录',
        unknownCommitSummary: '更新了项目内容',
      };
}

export function ProjectOverviewPage(props: ProjectOverviewPageProps): ReactElement {
  const { project } = props;
  const { runtimeMode } = useRuntimeContext();
  const isServer = runtimeMode === 'server';
  const hasDesktopBridge =
    !isServer && typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const copy = overviewText();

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
    <div className="psb-overview-page" data-psb="overview-page">
      <PageHeader
        title={project.site.name}
        description={meta.join(' · ')}
        actions={
          <div className="psb-overview-header-actions">
            <a className="psb-button psb-button--secondary psb-button--sm" href="#/import">
              {isServer ? copy.quickImportServer : copy.quickImportDesktop}
            </a>
            <a className="psb-button psb-button--primary psb-button--sm" href="#/preview">
              {isServer ? copy.quickPreviewServer : copy.quickPreviewDesktop}
            </a>
            {hasDesktopBridge ? (
              <button
                className="psb-button psb-button--subtle psb-button--sm"
                data-psb="overview-reveal-folder"
                onClick={() => {
                  void window.psbDesktop?.revealInFolder('.').catch(() => undefined);
                }}
                type="button"
              >
                {copy.openProjectFolder}
              </button>
            ) : null}
          </div>
        }
      />

      <section aria-labelledby="psb-overview-counts">
        <h2 className="psb-visually-hidden" id="psb-overview-counts">
          {messages.overview.countsHeading}
        </h2>
        <div className="psb-overview-metrics">
          <a className="psb-overview-metric-link" data-psb="overview-link-pages" href="#/pages">
            <MetricCard
              label={messages.overview.countsLabels.pages}
              value={props.counts.pages}
              hint={copy.metricHints.pages}
            />
          </a>
          <a className="psb-overview-metric-link" data-psb="overview-link-works" href="#/works">
            <MetricCard
              label={messages.overview.countsLabels.works}
              value={props.counts.works}
              hint={copy.metricHints.works}
            />
          </a>
          <a
            className="psb-overview-metric-link"
            data-psb="overview-link-collections"
            href="#/collections"
          >
            <MetricCard
              label={messages.overview.countsLabels.collections}
              value={props.counts.collections}
              hint={copy.metricHints.collections}
            />
          </a>
          <a className="psb-overview-metric-link" data-psb="overview-link-assets" href="#/library">
            <MetricCard
              label={messages.overview.countsLabels.assets}
              value={props.counts.assets}
              hint={copy.metricHints.assets}
            />
          </a>
        </div>
      </section>

      <div className="psb-overview-grid">
        <SurfaceCard
          title={messages.overview.recentHeading}
          description={messages.overview.recentDescription}
          actions={
            <div className="psb-overview-card-actions">
              <a className="psb-button psb-button--subtle psb-button--sm" href="#/library">
                {copy.quickLibrary}
              </a>
              <a className="psb-button psb-button--subtle psb-button--sm" href="#/import">
                {isServer ? copy.quickImportServer : copy.quickImportDesktop}
              </a>
            </div>
          }
        >
          {assets.length === 0 ? (
            <EmptyState
              compact
              title={messages.overview.recentEmptyTitle}
              description={messages.overview.recentEmptyDescription}
              action={
                <a className="psb-button psb-button--secondary psb-button--sm" href="#/import">
                  {isServer ? copy.quickImportServer : copy.quickImportDesktop}
                </a>
              }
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
          actions={
            <a className="psb-button psb-button--subtle psb-button--sm" href="#/preview">
              {isServer ? copy.quickPreviewServer : copy.quickPreviewDesktop}
            </a>
          }
        >
          <TodoList works={works} pages={pages} />
        </SurfaceCard>
      </div>

      <TimelineSection timeline={props.timeline} fallbackSummary={copy.unknownCommitSummary} />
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
      href: '#/works',
    },
    {
      key: 'failed',
      label: messages.overview.todoFailed,
      count: countByBadge('failed'),
      tone: 'danger' as const,
      href: '#/works',
    },
    {
      key: 'stale',
      label: messages.overview.todoStale,
      count: countByBadge('stale'),
      tone: 'warning' as const,
      href: '#/works',
    },
    {
      key: 'withdrawn',
      label: messages.overview.todoWithdrawn,
      count: props.pages.filter((page) => page.withdrawn).length,
      tone: 'neutral' as const,
      href: '#/pages',
    },
  ].filter((row) => row.count > 0);

  if (rows.length === 0) {
    return <p className="psb-overview-empty">{messages.overview.todoNone}</p>;
  }
  return (
    <ul className="psb-overview-todo">
      {rows.map((row) => (
        <li className="psb-overview-todo-item" key={row.key}>
          <a className="psb-overview-todo-link" href={row.href}>
            {row.label}
          </a>
          <Badge tone={row.tone}>
            {interpolate(messages.overview.todoCount, { count: row.count })}
          </Badge>
        </li>
      ))}
    </ul>
  );
}

/** 最近提交（GET /api/timeline，只读）：清洗内部哈希与命令行前缀，呈现为自然语言变更记录。 */
function TimelineSection(props: {
  timeline?: TimelineBlock | undefined;
  fallbackSummary: string;
}): ReactElement {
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
        <ul className="psb-overview-timeline" data-psb="overview-timeline">
          {timeline.commits.map((commit) => (
            <li className="psb-overview-timeline-item" key={commit.id}>
              <span className="psb-overview-timeline-time">{formatCommitDate(commit.date)}</span>
              <span className="psb-overview-timeline-text">
                <span className="psb-overview-timeline-summary">
                  {formatCommitSummary(commit.summary, props.fallbackSummary)}
                </span>
                {commit.author.trim().length > 0 ? (
                  <span className="psb-overview-timeline-author">{commit.author}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      )}
    </SurfaceCard>
  );
}

/**
 * 将提交摘要清洗为干净的自然语言记录：去掉前导短哈希、常规提交前缀或原始 CLI 命令串。
 */
export function formatCommitSummary(raw: string, fallback = '更新了项目内容'): string {
  const cleaned = raw
    .trim()
    // 去掉前导 7-40 位 hex 哈希及分隔符
    .replace(/^[0-9a-f]{7,40}\s*(?:[-:·|]\s*)?/iu, '')
    // 去掉尾部附带的短哈希标记（如 ` (a1b2c3d)` 或 ` · a1b2c3d`）
    .replace(/\s*(?:[·|]\s*|\()[0-9a-f]{7,40}\)?$/iu, '')
    // 去掉常规提交前缀（如 `feat(studio): `）
    .replace(/^(?:feat|fix|chore|docs|refactor|style|test)(?:\([^)]*\))?:\s*/iu, '')
    // 去掉 CLI 命令前缀（如 `psb import --dir ...`）
    .replace(/^(?:pnpm\s+|npx\s+)?psb\s+[a-z0-9-]+(?:\s+--?[a-z0-9-]+(?:\s+\S+)?)*\s*/iu, '')
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

/** ISO 作者时间 → `YYYY-MM-DD HH:mm`；解析不动就原样展示（不做时区换算）。 */
function formatCommitDate(iso: string): string {
  const compact = `${iso.slice(0, 10)} ${iso.slice(11, 16)}`.trim();
  return compact.length === 16 ? compact : iso;
}
