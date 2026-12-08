/**
 * 导航编辑页（Wave 12 S2，ADR-0057 / D-196）：`Project.navigation` 的可视化编辑。
 *
 * 真相源只有导航表：列表 = 排序后的草稿，保存 = `POST /api/save` 的 project 补丁
 * 整表替换（槽位 order 按下标归一），服务端同锁校验槽位并回写受影响页面的
 * `inNavigation` 镜像。
 *
 * 交互：槽位上移/下移 + HTML5 原生拖拽；label 未填时以页面原标题作输入占位提示，
 * 不阻塞保存（保存时回退到页面原标题）；行操作按钮带清晰边框底色与图标。
 */
import { useMemo, useState } from 'react';
import type { ChangeEvent, DragEvent, ReactElement } from 'react';
import { EmptyState, PageHeader, SaveDock, SurfaceCard } from '@psb/ui-kit';
import type { SaveDockState } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../app/messages.js';
import type { StudioClient } from '../data/client.js';
import type { PageSummaryView } from '../data/types.js';
import {
  addEntry,
  buildNavigationPatch,
  isNavigationDirty,
  moveEntryTo,
  readNavigationDraft,
  removeEntryAt,
  updateEntryLabel,
} from '../features/navigation/navigation-model.js';
import type {
  BuildNavigationPatchOptions,
  NavigationEntryDraft,
  NavigationSourceEntry,
} from '../features/navigation/navigation-model.js';

export interface NavigationPageProps {
  /** 保存走 client.save 的 project 补丁（宿主传入；SSR 单测不必包 context）。 */
  readonly client: StudioClient;
  /** `project.navigation` 原样（读入时按 order 排序）。 */
  readonly navigation: readonly NavigationSourceEntry[];
  readonly pages: readonly PageSummaryView[];
  /** `project.addresses`：当前语言的地址列。 */
  readonly addresses: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** `site.locales`：label 按它逐语言出输入框。 */
  readonly locales: readonly string[];
  readonly sourceLocale: string;
  /** 地址列显示用的语言（StudioApp 的 previewLocale，缺省回源语言）。 */
  readonly locale: string;
  /** 保存成功后通知外层（StudioApp 重拉 /api/state，页面列表的导航徽章跟着变）。 */
  readonly onSaved?: () => void;
}

type SaveStatus = 'idle' | 'saving' | 'failed';

export function NavigationPage(props: NavigationPageProps): ReactElement {
  const text = messages.navigationEditor;
  const client = props.client;
  const [draft, setDraft] = useState<readonly NavigationEntryDraft[]>(() =>
    readNavigationDraft(props.navigation),
  );
  const [initial, setInitial] = useState<readonly NavigationEntryDraft[]>(() =>
    readNavigationDraft(props.navigation),
  );
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [failureKind, setFailureKind] = useState<string | null>(null);
  const [addPageId, setAddPageId] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const addressLocale = props.locale;
  const labelLocales = props.locales.length === 0 ? [props.sourceLocale] : props.locales;
  const fallbackTitles = useMemo<Readonly<Record<string, string>>>(() => {
    const map: Record<string, string> = {};
    for (const page of props.pages) {
      map[page.id] = page.title;
    }
    return map;
  }, [props.pages]);

  const titleOf = (pageId: string): string => fallbackTitles[pageId] ?? pageId;
  const withdrawnOf = (pageId: string): boolean =>
    props.pages.find((page) => page.id === pageId)?.withdrawn ?? false;
  const inNav = new Set(draft.map((entry) => entry.pageId));
  const candidates = props.pages.filter((page) => !inNav.has(page.id));

  const dirty = isNavigationDirty(draft, initial);
  const dockState: SaveDockState =
    status === 'saving' ? 'saving' : status === 'failed' ? 'failed' : dirty ? 'dirty' : 'saved';
  const dockMessage =
    status === 'saving'
      ? text.saving
      : status === 'failed'
        ? text.saveFailed
        : dirty
          ? text.dirty
          : text.unchanged;

  const handleSave = (): void => {
    if (status === 'saving' || !dirty) {
      return;
    }
    setStatus('saving');
    setFailureKind(null);
    const patchOptions: BuildNavigationPatchOptions = {
      sourceLocale: props.sourceLocale,
      fallbackTitles,
    };
    const patchNavigation = buildNavigationPatch(draft, patchOptions);
    void client
      .save({
        kind: 'project',
        id: 'project.json',
        patch: { navigation: patchNavigation },
      })
      .then((result) => {
        if (result.ok) {
          const normalized = buildNormalizedDraft(draft, patchOptions);
          setDraft(normalized);
          setInitial(normalized);
          setStatus('idle');
          props.onSaved?.();
          return;
        }
        setStatus('failed');
        setFailureKind(result.precondition?.reason ?? result.errorKind);
      });
  };

  const handleAdd = (): void => {
    if (addPageId === '') {
      return;
    }
    setDraft(addEntry(draft, addPageId, props.sourceLocale, titleOf(addPageId)));
    setAddPageId('');
    setStatus('idle');
  };

  const onDrop = (index: number): void => {
    if (dragIndex !== null) {
      setDraft(moveEntryTo(draft, dragIndex, index));
    }
    setDragIndex(null);
    setDropIndex(null);
  };

  const onDragOver = (event: DragEvent<HTMLLIElement>, index: number): void => {
    event.preventDefault();
    setDropIndex(index);
  };

  const rows = draft.map((entry, index) => {
    const withdrawn = withdrawnOf(entry.pageId);
    const pageTitle = titleOf(entry.pageId);
    return (
      <li
        className={
          dropIndex === index && dragIndex !== null
            ? 'psb-nav-entry is-drop-target'
            : 'psb-nav-entry'
        }
        data-drop-target={dropIndex === index && dragIndex !== null ? 'true' : undefined}
        data-index={index}
        data-psb="navigation-entry"
        draggable
        key={entry.pageId}
        onDragEnd={() => {
          setDragIndex(null);
          setDropIndex(null);
        }}
        onDragOver={(event) => {
          onDragOver(event, index);
        }}
        onDragStart={() => {
          setDragIndex(index);
        }}
        onDrop={() => {
          onDrop(index);
        }}
      >
        <span
          aria-label={text.moveDragLabel}
          className="psb-nav-entry-grip"
          data-psb="navigation-grip"
        >
          ⠿
        </span>
        <span className="psb-nav-entry-slot">{index + 1}</span>
        <span className="psb-nav-entry-main">
          <span className={withdrawn ? 'psb-nav-entry-title is-withdrawn' : 'psb-nav-entry-title'}>
            {pageTitle}
            {withdrawn ? <em className="psb-nav-entry-hint">{text.withdrawnHint}</em> : null}
          </span>
          <span className="psb-nav-entry-address">
            {props.addresses[addressLocale]?.[entry.pageId] ?? text.addressMissing}
          </span>
        </span>
        <span className="psb-nav-entry-labels">
          <EntryLabels
            entry={entry}
            locales={labelLocales}
            pageTitle={pageTitle}
            sourceLocale={props.sourceLocale}
            onLabelChange={(locale, value) => {
              setDraft((current) => updateEntryLabel(current, index, locale, value));
            }}
          />
        </span>
        <span className="psb-nav-entry-actions">
          <button
            aria-label={text.moveUp}
            className="psb-button psb-button--subtle psb-button--sm psb-nav-action-btn"
            data-index={index}
            data-psb="navigation-move-up"
            disabled={index === 0}
            onClick={() => {
              setDraft((current) => moveEntryTo(current, index, index - 1));
            }}
            title={text.moveUp}
            type="button"
          >
            <svg
              aria-hidden="true"
              fill="none"
              height="13"
              stroke="currentColor"
              strokeWidth="1.7"
              viewBox="0 0 16 16"
              width="13"
            >
              <path d="M8 12V4m0 0-3.5 3.5M8 4l3.5 3.5" />
            </svg>
            <span>{text.moveUp}</span>
          </button>
          <button
            aria-label={text.moveDown}
            className="psb-button psb-button--subtle psb-button--sm psb-nav-action-btn"
            data-index={index}
            data-psb="navigation-move-down"
            disabled={index === draft.length - 1}
            onClick={() => {
              setDraft((current) => moveEntryTo(current, index, index + 1));
            }}
            title={text.moveDown}
            type="button"
          >
            <svg
              aria-hidden="true"
              fill="none"
              height="13"
              stroke="currentColor"
              strokeWidth="1.7"
              viewBox="0 0 16 16"
              width="13"
            >
              <path d="M8 4v8m0 0-3.5-3.5M8 12l3.5-3.5" />
            </svg>
            <span>{text.moveDown}</span>
          </button>
          <button
            aria-label={text.remove}
            className="psb-button psb-button--subtle psb-button--sm psb-nav-action-btn psb-nav-action-btn--remove"
            data-index={index}
            data-psb="navigation-remove"
            onClick={() => {
              setDraft((current) => removeEntryAt(current, index));
            }}
            title={text.remove}
            type="button"
          >
            <svg
              aria-hidden="true"
              fill="none"
              height="13"
              stroke="currentColor"
              strokeWidth="1.7"
              viewBox="0 0 16 16"
              width="13"
            >
              <path d="M4 4l8 8M12 4l-8 8" />
            </svg>
            <span>{text.remove}</span>
          </button>
        </span>
      </li>
    );
  });

  return (
    <div className="psb-editor-page" data-psb="navigation-page">
      <PageHeader title={messages.nav.navigation} description={text.description} />
      {draft.length === 0 && candidates.length === 0 ? (
        <EmptyState title={text.emptyTitle} description={text.emptyDescription} />
      ) : (
        <SurfaceCard flush>
          {draft.length === 0 ? (
            <p className="psb-editor-muted" data-psb="navigation-empty">
              {text.emptyDescription}
            </p>
          ) : (
            <ul aria-label={messages.nav.navigation} className="psb-nav-editor-list">
              {rows}
            </ul>
          )}
          <div className="psb-nav-editor-add" data-psb="navigation-add">
            <label htmlFor="navigation-add-select">{text.addLabel}</label>
            {candidates.length === 0 ? (
              <p className="psb-editor-muted">{text.noCandidates}</p>
            ) : (
              <>
                <select
                  className="psb-input"
                  id="navigation-add-select"
                  value={addPageId}
                  onChange={(event) => {
                    setAddPageId(event.currentTarget.value);
                  }}
                >
                  <option value="">{text.addChoose}</option>
                  {candidates.map((page) => (
                    <option key={page.id} value={page.id}>
                      {page.title}
                    </option>
                  ))}
                </select>
                <button
                  className="psb-button psb-button--secondary"
                  disabled={addPageId === ''}
                  onClick={handleAdd}
                  type="button"
                >
                  {text.addLabel}
                </button>
              </>
            )}
          </div>
        </SurfaceCard>
      )}
      <SaveDock
        error={
          status === 'failed'
            ? failureKind === 'nav-slot-occupied'
              ? text.slotConflict
              : failureKind === null
                ? text.saveFailed
                : (errorKindLabels[failureKind as keyof typeof errorKindLabels] ?? text.saveFailed)
            : undefined
        }
        message={dockMessage}
        onSave={handleSave}
        saveDisabled={!dirty}
        saveLabel={text.save}
        saveTestId="navigation-save"
        state={dockState}
      />
    </div>
  );
}

/**
 * 保存成功后的草稿归一：补丁的 label 已省略空键并按需回退原标题、order 已按下标编号，
 * 把草稿同步成同一形状，dirty 随外层重拉自然消失。
 */
function buildNormalizedDraft(
  draft: readonly NavigationEntryDraft[],
  options?: BuildNavigationPatchOptions,
): readonly NavigationEntryDraft[] {
  return buildNavigationPatch(draft, options).map((entry) => ({
    pageId: entry.pageId,
    label: entry.label,
  }));
}

function EntryLabels(props: {
  readonly entry: NavigationEntryDraft;
  readonly locales: readonly string[];
  readonly pageTitle: string;
  readonly sourceLocale: string;
  readonly onLabelChange: (locale: string, value: string) => void;
}): ReactElement {
  const text = messages.navigationEditor;
  const settings = messages.pages.pageSettings;
  const [activeTab, setActiveTab] = useState(props.sourceLocale);
  const activeLocale = props.locales.includes(activeTab)
    ? activeTab
    : (props.locales[0] ?? props.sourceLocale);
  const value = props.entry.label[activeLocale] ?? '';
  const unfilled = activeLocale !== props.sourceLocale && value === '';
  const sourceValue = props.entry.label[props.sourceLocale] ?? '';
  return (
    <span className="psb-nav-entry-label">
      <span className="psb-inline-row" data-psb="navigation-label-tabs">
        {props.locales.map((locale) => {
          const tabUnfilled =
            locale !== props.sourceLocale && (props.entry.label[locale] ?? '') === '';
          return (
            <button
              key={locale}
              type="button"
              className="psb-button psb-button--subtle psb-button--sm psb-nav-label-tab"
              data-psb="navigation-label-tab"
              data-locale={locale}
              aria-pressed={activeLocale === locale}
              onClick={() => {
                setActiveTab(locale);
              }}
            >
              {locale + (tabUnfilled ? ' · ' + text.labelUnfilled : '')}
            </button>
          );
        })}
      </span>
      <input
        aria-label={interpolate(text.labelField, { locale: activeLocale })}
        className="psb-input"
        data-psb="navigation-label"
        data-locale={activeLocale}
        placeholder={props.pageTitle}
        value={value}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          props.onLabelChange(activeLocale, event.currentTarget.value);
        }}
      />
      {unfilled ? <span className="psb-builder-hint">{settings.introUnfilled}</span> : null}
      {activeLocale !== props.sourceLocale ? (
        <button
          type="button"
          className="psb-button psb-button--subtle psb-button--sm"
          data-psb="navigation-label-copy"
          data-locale={activeLocale}
          disabled={sourceValue === '' || value === sourceValue}
          onClick={() => {
            props.onLabelChange(activeLocale, sourceValue);
          }}
        >
          {text.copyLabelFromSource}
        </button>
      ) : null}
    </span>
  );
}
