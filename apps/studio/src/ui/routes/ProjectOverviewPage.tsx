/**
 * 项目概览：名称 / 双语 / 版本 + 内容计数 + 最近提交（只读时间线）。
 * 数据来自 GET /api/state（project 与 counts）与 GET /api/timeline（commits），
 * 本页零判断，纯展示。
 */
import type { ReactElement } from 'react';

import { messages } from '../app/messages.js';
import {
  definitionListStyle,
  headingStyle,
  mutedStyle,
  pageStyle,
  stackStyle,
} from '../app/styles.js';
import type { CountsPayload, ProjectView, TimelineCommitView } from '../data/types.js';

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
}

export function ProjectOverviewPage(props: ProjectOverviewPageProps): ReactElement {
  const { project } = props;
  const rows: readonly (readonly [string, string])[] = [
    [messages.overview.localesLabel, project.site.locales.join(' + ')],
    [messages.overview.sourceLocaleLabel, project.site.sourceLocale],
    [messages.overview.versionLabel, `v${String(project.schemaVersion)}`],
    [messages.overview.presetLabel, project.site.preset],
    ...(props.appVersion === undefined
      ? []
      : ([[messages.overview.appVersionLabel, props.appVersion]] as readonly (readonly [
          string,
          string,
        ])[])),
  ];
  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{project.site.name}</h2>
      <p style={mutedStyle}>{project.site.author}</p>
      <dl style={definitionListStyle}>
        {rows.map(([label, value]) => (
          <OverviewRow key={label} label={label} value={value} />
        ))}
      </dl>
      <section aria-label={messages.overview.countsHeading}>
        <h3>{messages.overview.countsHeading}</h3>
        <ul style={{ ...stackStyle, listStyle: 'none', margin: 0, padding: 0 }}>
          <li>
            {messages.overview.countsLabels.pages}：{String(props.counts.pages)}
          </li>
          <li>
            {messages.overview.countsLabels.works}：{String(props.counts.works)}
          </li>
          <li>
            {messages.overview.countsLabels.collections}：{String(props.counts.collections)}
          </li>
          <li>
            {messages.overview.countsLabels.assets}：{String(props.counts.assets)}
          </li>
        </ul>
      </section>
      <TimelineSection timeline={props.timeline} />
    </div>
  );
}

/** 最近提交（GET /api/timeline，只读）：加载中 / 失败 / 空仓 / 列表四态。 */
function TimelineSection(props: { timeline?: TimelineBlock | undefined }): ReactElement | null {
  const timeline = props.timeline;
  if (timeline === undefined || timeline.status === 'loading') {
    return (
      <section aria-label={messages.timeline.heading}>
        <h3>{messages.timeline.heading}</h3>
        <p style={mutedStyle}>{messages.timeline.loading}</p>
      </section>
    );
  }
  if (timeline.status === 'error') {
    return (
      <section aria-label={messages.timeline.heading}>
        <h3>{messages.timeline.heading}</h3>
        <p role="alert" style={mutedStyle}>
          {messages.timeline.loadFailed}
        </p>
      </section>
    );
  }
  return (
    <section aria-label={messages.timeline.heading}>
      <h3>{messages.timeline.heading}</h3>
      {timeline.commits.length === 0 ? (
        <p style={mutedStyle}>{messages.timeline.empty}</p>
      ) : (
        <ul style={{ ...stackStyle, listStyle: 'none', margin: 0, padding: 0 }}>
          {timeline.commits.map((commit) => (
            <li
              key={commit.id}
              style={{
                border: '1px solid var(--line)',
                padding: 'var(--space-2) var(--space-3)',
              }}
            >
              <div>{commit.summary}</div>
              <div style={{ color: 'var(--muted)', fontSize: 'var(--text-sm)' }}>
                {shortHash(commit.id)} · {commit.author} · {formatCommitDate(commit.date)}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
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

function OverviewRow(props: { label: string; value: string }): ReactElement {
  return (
    <>
      <dt style={{ color: 'var(--muted)' }}>{props.label}</dt>
      <dd style={{ margin: 0 }}>{props.value}</dd>
    </>
  );
}
