/**
 * 项目概览：名称 / 双语 / 版本 + 内容计数。
 * 数据来自 GET /api/state（project 与 counts），本页零判断，纯展示。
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
import type { CountsPayload, ProjectView } from '../data/types.js';

export interface ProjectOverviewPageProps {
  readonly project: ProjectView;
  readonly counts: CountsPayload;
  readonly appVersion?: string;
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
    </div>
  );
}

function OverviewRow(props: { label: string; value: string }): ReactElement {
  return (
    <>
      <dt style={{ color: 'var(--muted)' }}>{props.label}</dt>
      <dd style={{ margin: 0 }}>{props.value}</dd>
    </>
  );
}
