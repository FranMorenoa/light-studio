/**
 * 设置：站点信息只读展示 + 一个可编辑字段（部署子路径 basePath），保存走
 * POST /api/save（kind: 'project'，id: 'project.json'，patch 按 data-model 的
 * project.json 分层给 `{ site: { basePath } }`）。
 *
 * 本页不做格式校验：basePath 的合法性是数据契约（data-model.md §6.4），判定在
 * 服务端；界面只展示失败原因（errorKind），这是 §11.1「界面不实现业务规则」。
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import { FieldGroup, ReadOnlyBanner, WorkbenchTable } from '@psb/ui-kit';

import { errorKindLabels, messages } from '../app/messages.js';
import { buttonStyle, headingStyle, inputStyle, mutedStyle, pageStyle } from '../app/styles.js';
import type { StudioClient } from '../data/client.js';
import type { ErrorKind, SavePayload, SiteView } from '../data/types.js';
import { TemplateSwapCard } from '../features/templates/TemplateSwapCard.js';

export type SaveOutcome =
  Readonly<{ ok: true; value: SavePayload }> | Readonly<{ ok: false; errorKind: ErrorKind }>;

export interface SettingsPageProps {
  readonly site: SiteView;
  readonly onSave: (patch: Readonly<Record<string, unknown>>) => Promise<SaveOutcome>;
  /** 版式卡片的数据入口（Wave 5 S4；SSR/单测不传就不渲染卡片）。 */
  readonly client?: StudioClient;
  /** 站点语言（版式卡片的 name 挑键用；缺省 zh-CN）。 */
  readonly lang?: string;
}

type SaveStatus = 'idle' | 'saving' | 'saved' | 'failed';

export function SettingsPage(props: SettingsPageProps): ReactElement {
  const [basePath, setBasePath] = useState(props.site.basePath);
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [failureKind, setFailureKind] = useState<ErrorKind | undefined>(undefined);

  const dirty = basePath !== props.site.basePath;

  const handleSave = (): void => {
    setStatus('saving');
    void props.onSave({ site: { basePath } }).then((outcome) => {
      if (outcome.ok) {
        setStatus('saved');
        setFailureKind(undefined);
      } else {
        setStatus('failed');
        setFailureKind(outcome.errorKind);
      }
    });
  };

  return (
    <div style={pageStyle}>
      <h2 style={headingStyle}>{messages.nav.settings}</h2>
      <ReadOnlyBanner reason={messages.settings.readOnlyBanner} />
      <h3>{messages.settings.readOnlyHeading}</h3>
      <WorkbenchTable
        columns={[
          { key: 'field', label: messages.settings.tableColumns.field },
          { key: 'value', label: messages.settings.tableColumns.value },
        ]}
        rows={[
          { id: 'name', field: messages.settings.rows.name, value: props.site.name },
          { id: 'author', field: messages.settings.rows.author, value: props.site.author },
          {
            id: 'sourceLocale',
            field: messages.settings.rows.sourceLocale,
            value: props.site.sourceLocale,
          },
          {
            id: 'locales',
            field: messages.settings.rows.locales,
            value: props.site.locales.join(' + '),
          },
          { id: 'preset', field: messages.settings.rows.preset, value: props.site.preset },
        ]}
      />
      <FieldGroup
        label={messages.settings.basePathLabel}
        {...(failureKind === undefined
          ? {}
          : { error: `${messages.settings.saveFailed}：${errorKindLabels[failureKind]}` })}
      >
        <input
          style={inputStyle}
          value={basePath}
          onChange={(event) => {
            setBasePath(event.target.value);
          }}
        />
      </FieldGroup>
      <p style={mutedStyle}>{messages.settings.basePathHint}</p>
      <button
        type="button"
        style={buttonStyle}
        disabled={!dirty || status === 'saving'}
        onClick={handleSave}
      >
        {status === 'saving' ? messages.settings.saving : messages.settings.save}
      </button>
      {status === 'saved' ? <p role="status">{messages.settings.saved}</p> : null}
      {props.client === undefined ? null : (
        <TemplateSwapCard client={props.client} lang={props.lang ?? 'zh-CN'} />
      )}
    </div>
  );
}
