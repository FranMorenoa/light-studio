/**
 * 项目概览：左主工作区（站点标题与去技术词摘要 + 可点四项指标 + 左对齐大照片联系表）
 * + 右可折叠变更记录栏（自动清洗哈希 / CLI 命令 / ULID 与路径）。
 *
 * 严格保持对 U1 状态投影（GET /api/state + GET /api/timeline）只读；只读锁存在时
 * 在顶部展示友好保护提示。
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import { EmptyState } from '@psb/ui-kit';

import { interpolate, messages, uiLanguage } from '../app/messages.js';
import { useRuntimeContext } from '../data/runtime-context.js';
import type {
  AssetSummaryView,
  CountsPayload,
  PageSummaryView,
  ProjectView,
  TimelineCommitView,
  WorkSummaryView,
} from '../data/types.js';
import { u3Copy } from '../features/library/u3-copy.js';
import { useSafeAssetImageUrl } from '../features/library/use-safe-image.js';
import {
  IconCamera,
  IconChevronRight,
  IconFolder,
  IconPanelRight,
  IconUpload,
} from '../features/library/u3-icons.js';
import { useReadOnlyLock } from '../features/library/use-readonly-lock.js';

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

const SHORT_FORMAT_LABELS: Readonly<Record<string, string>> = {
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'image/webp': 'WebP',
  'image/tiff': 'TIFF',
  'image/heic': 'HEIC',
  'image/avif': 'AVIF',
  'image/gif': 'GIF',
  'image/x-adobe-dng': 'DNG',
  'image/x-canon-cr2': 'CR2',
  'image/x-canon-cr3': 'CR3',
  'image/x-nikon-nef': 'NEF',
  'image/x-sony-arw': 'ARW',
  'image/x-fuji-raf': 'RAF',
};

function shortFormatLabel(mime: string): string {
  return SHORT_FORMAT_LABELS[mime] ?? mime.replace(/^image\//u, '').toUpperCase();
}

function overviewText() {
  const copy = u3Copy();
  return uiLanguage() === 'en'
    ? {
        ...copy.overview,
        unknownCommitSummary: 'Updated project files',
      }
    : {
        ...copy.overview,
        unknownCommitSummary: '更新了项目内容',
      };
}

export function ProjectOverviewPage(props: ProjectOverviewPageProps): ReactElement {
  const { project } = props;
  const { runtimeMode } = useRuntimeContext();
  const isServer = runtimeMode === 'server';
  const hasDesktopBridge =
    !isServer && typeof window !== 'undefined' && window.psbDesktop !== undefined;
  const [changelogCollapsed, setChangelogCollapsed] = useState(false);
  const { locked } = useReadOnlyLock();
  const copy = overviewText();
  const u3 = u3Copy();

  const assets = props.assets ?? [];
  const works = props.works ?? [];
  const pages = props.pages ?? [];

  // 可见副标题只放作者名与自然语言范围，绝不露出 v1/v2 或模板英文内码。
  const languageSummary = project.site.locales.join(' + ');
  const metaParts = [project.site.author.trim(), languageSummary].filter((part) => part.length > 0);

  return (
    <div
      className="psb-overview-page"
      data-preset={project.site.preset || undefined}
      data-psb="overview-page"
      data-schema-version={`v${String(project.schemaVersion)}`}
    >
      {locked ? (
        <div className="psb-overview-readonly-banner" role="status">
          {u3.common.readonlyBanner}
        </div>
      ) : null}

      <div
        className="psb-overview-grid"
        data-changelog-collapsed={changelogCollapsed ? 'true' : 'false'}
      >
        <div className="psb-overview-main">
          <header className="psb-overview-hero">
            <div className="psb-overview-hero-title-wrap">
              <h1 className="psb-overview-site-title">{project.site.name}</h1>
              {metaParts.length > 0 ? (
                <p className="psb-overview-site-meta">{metaParts.join(' · ')}</p>
              ) : null}
            </div>

            <div className="psb-overview-header-actions">
              <a className="psb-button psb-button--secondary psb-button--sm" href="#/import">
                <IconUpload size={14} />
                <span>{copy.importPhotos}</span>
              </a>
              <a className="psb-button psb-button--primary psb-button--sm" href="#/pages">
                <span>{copy.editPages}</span>
              </a>
              {isServer ? (
                <a className="psb-button psb-button--subtle psb-button--sm" href="#/preview">
                  <span>{copy.openPublish}</span>
                </a>
              ) : null}
              {hasDesktopBridge ? (
                <button
                  className="psb-button psb-button--ghost psb-button--sm"
                  data-psb="overview-reveal-folder"
                  onClick={() => {
                    void window.psbDesktop?.revealInFolder('.').catch(() => undefined);
                  }}
                  type="button"
                >
                  <IconFolder size={14} />
                  <span>{copy.revealFolder}</span>
                </button>
              ) : null}
              <button
                aria-expanded={!changelogCollapsed}
                aria-label={
                  changelogCollapsed ? copy.changelogToggleOpen : copy.changelogToggleClose
                }
                className="psb-button psb-button--ghost psb-button--sm psb-overview-fold-btn"
                data-psb="overview-toggle-changelog"
                onClick={() => setChangelogCollapsed((prev) => !prev)}
                title={changelogCollapsed ? copy.changelogToggleOpen : copy.changelogToggleClose}
                type="button"
              >
                <IconPanelRight size={16} />
              </button>
            </div>
          </header>

          <section aria-labelledby="psb-overview-counts" className="psb-overview-metrics-wrap">
            <h2 className="psb-visually-hidden" id="psb-overview-counts">
              {messages.overview.countsHeading}
            </h2>
            <div className="psb-overview-metrics">
              <OverviewMetricCard
                href="#/pages"
                label={messages.overview.countsLabels.pages}
                value={props.counts.pages}
              />
              <OverviewMetricCard
                href="#/works"
                label={messages.overview.countsLabels.works}
                value={props.counts.works}
              />
              <OverviewMetricCard
                href="#/collections"
                label={messages.overview.countsLabels.collections}
                value={props.counts.collections}
              />
              <OverviewMetricCard
                href="#/library"
                label={messages.overview.countsLabels.assets}
                value={props.counts.assets}
              />
            </div>
          </section>

          <OverviewStatusStrip pages={pages} works={works} />

          <section
            aria-labelledby="psb-overview-recent-heading"
            className="psb-overview-recent-card"
          >
            <div className="psb-overview-section-head">
              <div>
                <h2 className="psb-overview-section-title" id="psb-overview-recent-heading">
                  {messages.overview.recentHeading}
                </h2>
                <p className="psb-overview-section-desc">{messages.overview.recentDescription}</p>
              </div>
              <a className="psb-overview-viewall-link" href="#/media">
                <span>{copy.recentViewAll}</span>
                <IconChevronRight size={14} />
              </a>
            </div>

            {assets.length === 0 ? (
              <div className="psb-overview-recent-empty">
                <EmptyState
                  compact
                  description={messages.overview.recentEmptyDescription}
                  title={messages.overview.recentEmptyTitle}
                  action={
                    <a className="psb-button psb-button--primary psb-button--sm" href="#/import">
                      <IconUpload size={14} />
                      <span>{copy.importPhotos}</span>
                    </a>
                  }
                />
              </div>
            ) : (
              <ul aria-label={messages.overview.recentHeading} className="psb-overview-recent-wall">
                {assets.slice(0, RECENT_LIMIT).map((asset) => (
                  <li className="psb-overview-recent-item" key={asset.id}>
                    <a
                      className="psb-overview-recent-tile"
                      href={`#/media?selected=${encodeURIComponent(asset.id)}`}
                    >
                      <ContactSheetThumb asset={asset} />
                      <div className="psb-overview-recent-meta-row">
                        <span className="psb-overview-recent-title">
                          {asset.title.trim().length > 0 ? asset.title : u3.common.untitledPhoto}
                        </span>
                        <span className="psb-overview-recent-format">
                          {shortFormatLabel(asset.mime)}
                        </span>
                      </div>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {changelogCollapsed ? null : (
          <aside
            aria-label={copy.changelogHeading}
            className="psb-overview-side"
            data-psb="overview-changelog-pane"
          >
            <div className="psb-overview-side-head">
              <h2 className="psb-overview-side-title">{copy.changelogHeading}</h2>
              <button
                aria-label={copy.changelogToggleClose}
                className="psb-button psb-button--ghost psb-button--sm psb-overview-fold-btn"
                onClick={() => setChangelogCollapsed(true)}
                title={copy.changelogToggleClose}
                type="button"
              >
                <IconPanelRight size={15} />
              </button>
            </div>
            <TimelineSection
              copy={copy}
              fallbackSummary={copy.unknownCommitSummary}
              timeline={props.timeline}
            />
          </aside>
        )}
      </div>
    </div>
  );
}

function OverviewMetricCard(props: {
  readonly href: string;
  readonly label: string;
  readonly value: number;
}): ReactElement {
  return (
    <a className="psb-overview-metric-link" data-psb="metric-card" href={props.href}>
      <span className="psb-overview-metric-top">
        <span className="psb-overview-metric-label">{props.label}</span>
        <span aria-hidden="true" className="psb-overview-metric-arrow">
          <IconChevronRight size={13} />
        </span>
      </span>
      <strong className="psb-overview-metric-value">{props.value}</strong>
    </a>
  );
}

function ContactSheetThumb(props: { readonly asset: AssetSummaryView }): ReactElement {
  const url = useSafeAssetImageUrl(props.asset.id, 480);
  const isVideo = props.asset.mime.startsWith('video/');
  return (
    <span className="psb-overview-recent-thumb">
      {isVideo ? (
        <span aria-hidden="true" className="psb-overview-recent-placeholder">
          ▶
        </span>
      ) : url === null ? (
        <span aria-hidden="true" className="psb-overview-recent-placeholder">
          <IconCamera size={20} />
        </span>
      ) : (
        <img alt={props.asset.title} loading="lazy" src={url} />
      )}
    </span>
  );
}

/** 单行静默状态条：只当作品/页面存在待整理状态时轻声提示，全部干净时仅留一句静默说明。 */
function OverviewStatusStrip(props: {
  readonly works: readonly WorkSummaryView[];
  readonly pages: readonly PageSummaryView[];
}): ReactElement {
  const countByBadge = (badge: WorkSummaryView['badge']): number =>
    props.works.filter((work) => work.badge === badge).length;

  const items = [
    {
      key: 'dirty',
      label: messages.overview.todoDirty,
      count: countByBadge('dirty'),
      href: '#/works',
    },
    {
      key: 'failed',
      label: messages.overview.todoFailed,
      count: countByBadge('failed'),
      href: '#/works',
    },
    {
      key: 'stale',
      label: messages.overview.todoStale,
      count: countByBadge('stale'),
      href: '#/works',
    },
    {
      key: 'withdrawn',
      label: messages.overview.todoWithdrawn,
      count: props.pages.filter((page) => page.withdrawn).length,
      href: '#/pages',
    },
  ].filter((item) => item.count > 0);

  if (items.length === 0) {
    return (
      <div className="psb-overview-status-strip" data-clean="true">
        <span className="psb-overview-status-heading">{messages.overview.todoHeading}</span>
        <span className="psb-overview-status-clean">{messages.overview.todoNone}</span>
      </div>
    );
  }

  return (
    <div className="psb-overview-status-strip" data-clean="false">
      <span className="psb-overview-status-heading">{messages.overview.todoHeading}</span>
      <ul className="psb-overview-status-list">
        {items.map((item) => (
          <li className="psb-overview-status-item" key={item.key}>
            <a className="psb-overview-status-link" href={item.href}>
              <span>{item.label}</span>
              <span className="psb-overview-status-count">
                {interpolate(messages.overview.todoCount, { count: item.count })}
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** 右侧变更记录（GET /api/timeline，只读）：清洗内部哈希、CLI 命令、ULID 与项目内部路径。 */
function TimelineSection(props: {
  readonly timeline?: TimelineBlock | undefined;
  readonly fallbackSummary: string;
  readonly copy: ReturnType<typeof overviewText>;
}): ReactElement {
  const timeline = props.timeline;
  if (timeline === undefined || timeline.status === 'loading') {
    return <p className="psb-overview-side-empty">{props.copy.changelogLoading}</p>;
  }
  if (timeline.status === 'error') {
    return (
      <p className="psb-overview-side-empty" role="alert">
        {props.copy.changelogFailed}
      </p>
    );
  }
  if (timeline.commits.length === 0) {
    return <p className="psb-overview-side-empty">{props.copy.changelogEmpty}</p>;
  }
  return (
    <ul className="psb-overview-timeline" data-psb="overview-timeline">
      {timeline.commits.map((commit) => (
        <li className="psb-overview-timeline-item" key={commit.id}>
          <span aria-hidden="true" className="psb-overview-timeline-dot" />
          <div className="psb-overview-timeline-body">
            <span className="psb-overview-timeline-summary">
              {formatCommitSummary(commit.summary, props.fallbackSummary)}
            </span>
            <span className="psb-overview-timeline-meta">
              <span>{formatCommitDate(commit.date)}</span>
              {commit.author.trim().length > 0 ? <span> · {commit.author}</span> : null}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/**
 * 将提交摘要清洗为干净的自然语言记录：去掉前导短哈希、常规提交前缀、原始 CLI 命令、
 * 26 位内部编号（ULID）以及仓库内部路径碎片。
 */
export function formatCommitSummary(raw: string, fallback = '更新了项目内容'): string {
  const cleaned = raw
    .trim()
    // 去掉前导 7-40 位 hex 哈希及分隔符
    .replace(/^[0-9a-f]{7,40}\s*(?:[-:·|]\s*)?/iu, '')
    // 去掉尾部附带的短哈希标记（如 ` (a1b2c3d)` 或 ` · a1b2c3d`）
    .replace(/\s*(?:[·|]\s*|\()[0-9a-f]{7,40}\)?$/iu, '')
    // 去掉常规提交/操作前缀（如 `feat(studio): `、`import: `、`migrate: `）
    .replace(
      /^(?:feat|fix|chore|docs|refactor|style|test|import|migrate|publish|check)(?:\([^)]*\))?[:：]\s*/iu,
      '',
    )
    // 去掉 CLI 命令前缀（如 `psb import --dir /tmp/photos `、`psb migrate: `）
    .replace(
      /^(?:pnpm\s+|npx\s+)?psb\s+[a-z0-9-]+(?:\s+--?[a-z0-9-]+(?:\s+\S+)?)*\s*(?:[:：]\s*)?/iu,
      '',
    )
    // 去掉仓库内部文件相对路径与 26 位 ULID 编号
    .replace(
      /\bcontent\/(?:pages|works|assets|collections)\/[0-9A-HJKMNP-TV-Z]{26}(?:\.(?:md|json))?\b/gu,
      '',
    )
    .replace(/\b[0-9A-HJKMNP-TV-Z]{26}\b/gu, '')
    .replace(/^[:：·-]\s*/u, '')
    .replace(/\s{2,}/gu, ' ')
    .trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

/** ISO 作者时间 → `YYYY-MM-DD HH:mm`；解析不动就原样展示。 */
function formatCommitDate(iso: string): string {
  const compact = `${iso.slice(0, 10)} ${iso.slice(11, 16)}`.trim();
  return compact.length === 16 ? compact : iso;
}
