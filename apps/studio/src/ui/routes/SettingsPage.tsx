/**
 * 设置：左列站点信息（只读事实 + 唯一可编辑字段 basePath），右列版式卡。
 *
 * basePath 的合法性是数据契约（data-model.md §6.4），判定在服务端；界面只展示
 * 失败原因（errorKind），这是 §11.1「界面不实现业务规则」。
 */
import { useState } from 'react';
import type { ReactElement } from 'react';
import { FieldGroup, PageHeader, SaveDock, SurfaceCard } from '@psb/ui-kit';
import type { SaveDockState } from '@psb/ui-kit';

import { errorKindLabels, messages } from '../app/messages.js';
import type { StudioClient } from '../data/client.js';
import type { ErrorKind, PageSummaryView, SavePayload, SiteView } from '../data/types.js';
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
  /** 换版预检用的页面清单（kind + 标题）。 */
  readonly pages?: readonly PageSummaryView[];
  /** 换版成功后「重建预览」的宿主入口。 */
  readonly onBuildPreview?: () => void;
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

  const dockState: SaveDockState =
    status === 'saving' ? 'saving' : status === 'failed' ? 'failed' : dirty ? 'dirty' : 'saved';
  const dockMessage =
    status === 'saving'
      ? messages.settings.saving
      : status === 'failed'
        ? messages.settings.saveFailed
        : status === 'saved'
          ? messages.settings.saved
          : dirty
            ? messages.settings.dirty
            : messages.settings.unchanged;

  return (
    <div className="psb-settings-page" data-psb="settings-page">
      <PageHeader title={messages.nav.settings} description={messages.settings.description} />
      <div className="psb-settings-grid" data-psb="settings-grid">
        <SurfaceCard
          title={messages.settings.siteCardTitle}
          description={messages.settings.siteCardDescription}
        >
          <dl className="psb-fact-list" data-psb="settings-facts">
            <Fact label={messages.settings.rows.name} value={props.site.name} />
            <Fact label={messages.settings.rows.author} value={props.site.author} />
            <Fact label={messages.settings.rows.sourceLocale} value={props.site.sourceLocale} />
            <Fact label={messages.settings.rows.locales} value={props.site.locales.join(' + ')} />
            <Fact label={messages.settings.rows.preset} value={props.site.preset} />
          </dl>
          <p className="psb-hint">{messages.settings.readOnlyNote}</p>
          <FieldGroup
            htmlFor="settings-base-path"
            label={messages.settings.basePathLabel}
            hint={messages.settings.basePathHint}
            {...(failureKind === undefined
              ? {}
              : { error: `${messages.settings.saveFailed}：${errorKindLabels[failureKind]}` })}
          >
            <input
              className="psb-input"
              id="settings-base-path"
              value={basePath}
              onChange={(event) => {
                setBasePath(event.target.value);
              }}
            />
          </FieldGroup>
          <SaveDock
            message={dockMessage}
            onSave={handleSave}
            saveDisabled={!dirty}
            saveLabel={status === 'saving' ? messages.settings.saving : messages.settings.save}
            saveTestId="settings-save"
            state={dockState}
          />
        </SurfaceCard>

        {props.client === undefined ? null : (
          <TemplateSwapCard
            client={props.client}
            lang={props.lang ?? 'zh-CN'}
            {...(props.pages === undefined ? {} : { pages: props.pages })}
            {...(props.onBuildPreview === undefined
              ? {}
              : { onRebuildPreview: props.onBuildPreview })}
          />
        )}
      </div>
    </div>
  );
}

function Fact(props: { readonly label: string; readonly value: string }): ReactElement {
  return (
    <div className="psb-fact">
      <dt>{props.label}</dt>
      <dd>{props.value}</dd>
    </div>
  );
}
