/**
 * 照片与作品宿主页（阶段 4 U1）：承接 `#/media`、旧 `#/works` 与旧 `#/library` 入口。
 *
 * 本阶段保持既有 `WorksPage` 与 `LibraryPage` 的真实读写业务不变，通过去描边顶部页签
 * 在作品列表与素材库之间切换，为 U3 合流为统一工作区预留稳定挂载点。
 */
import type { ReactElement } from 'react';

import { messages } from '../app/messages.js';
import type { MediaTab } from '../app/router.js';
import type { StudioClient } from '../data/client.js';
import type { AssetSummaryView, WorkSummaryView } from '../data/types.js';
import { LibraryPage } from '../features/library/LibraryPage.js';
import { WorksPage } from './WorksPage.js';

export interface MediaHostPageProps {
  readonly activeTab: MediaTab;
  readonly client: StudioClient;
  readonly works: readonly WorkSummaryView[];
  readonly totalWorks: number;
  readonly assets: readonly AssetSummaryView[];
  readonly focusWorkId?: string | null | undefined;
  readonly onFocused?: () => void;
  readonly onOpenWork: (workId: string) => void;
  readonly onImported: () => void;
  readonly onTabChange: (tab: MediaTab) => void;
}

export function MediaHostPage(props: MediaHostPageProps): ReactElement {
  const isLibrary = props.activeTab === 'library';
  const text = messages.topbar;

  return (
    <div className="psb-media-host" data-media-tab={props.activeTab} data-psb="media-host">
      <div
        aria-label={text.mediaTabLabel}
        className="psb-host-tabs"
        data-psb="media-host-tabs"
        role="tablist"
      >
        <button
          aria-selected={!isLibrary}
          className="psb-host-tab"
          data-psb="media-tab-works"
          onClick={() => {
            props.onTabChange('works');
          }}
          role="tab"
          type="button"
        >
          {text.mediaTabWorks}
        </button>
        <button
          aria-selected={isLibrary}
          className="psb-host-tab"
          data-psb="media-tab-library"
          onClick={() => {
            props.onTabChange('library');
          }}
          role="tab"
          type="button"
        >
          {text.mediaTabLibrary}
        </button>
      </div>

      {isLibrary ? (
        <LibraryPage
          assets={props.assets}
          client={props.client}
          onImported={props.onImported}
          onOpenWork={props.onOpenWork}
          works={props.works}
        />
      ) : (
        <WorksPage
          assets={props.assets}
          client={props.client}
          {...(props.focusWorkId === undefined ? {} : { focusWorkId: props.focusWorkId })}
          {...(props.onFocused === undefined ? {} : { onFocused: props.onFocused })}
          total={props.totalWorks}
          works={props.works}
        />
      )}
    </div>
  );
}
