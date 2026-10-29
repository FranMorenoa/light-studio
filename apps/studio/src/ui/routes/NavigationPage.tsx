/**
 * 导航编辑页（Wave 12 S2，ADR-0057 / D-196）：`Project.navigation` 的可视化编辑。
 *
 * 真相源只有导航表：列表 = 排序后的草稿，保存 = `POST /api/save` 的 project 补丁
 * 整表替换（槽位 order 按下标归一），服务端同锁校验槽位并回写受影响页面的
 * `inNavigation` 镜像。页面的勾选框已退场——`inNavigation` 是派生投影，不是可写
 * 字段；本页是导航的唯一编辑入口（ADR-0056 的建页路由在 `inNavigation: true` 时
 * 同锁追加条目，是创建侧的另一个写点）。
 *
 * 交互：槽位上移/下移（键盘与 e2e 路径）+ HTML5 原生拖拽（跨多位，落点高亮）；
 * 逐语言 label 输入（空串 = 保存时省略该语言键，构建回退源语言）；撤下中的条目
 * 保留显示（删除线 + 提示），不自动删除。保存失败保留草稿可重试。
 */
import { useState } from 'react';
import type { ChangeEvent, DragEvent, ReactElement } from 'react';
import { EmptyState, PageHeader, SaveDock, SurfaceCard } from '@psb/ui-kit';
import type { SaveDockState } from '@psb/ui-kit';

import { errorKindLabels, interpolate, messages } from '../app/messages.js';
import type { StudioClient } from '../data/client.js';
import type { PageSummaryView } from '../data/types.js';
import {
  addEntry,
  buildNavigationPatch,
  hasMissingSourceLabel,
  isNavigationDirty,
  moveEntryTo,
  readNavigationDraft,
  removeEntryAt,
  updateEntryLabel,
} from '../features/navigation/navigation-model.js';
import type {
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
  // 保存失败的原因：nav-slot-occupied 有专属文案（并发下才会出现——本页补丁的
  // order 按下标归一，自身不会撞槽），其余按 errorKind。
  const [failureKind, setFailureKind] = useState<string | null>(null);
  const [addPageId, setAddPageId] = useState('');
  // 拖拽态：dragIndex = 拖起的行，dropIndex = 当前悬停的落点（高亮用）。
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);

  const addressLocale = props.locale;
  const titleOf = (pageId: string): string =>
    props.pages.find((page) => page.id === pageId)?.title ?? pageId;
  const withdrawnOf = (pageId: string): boolean =>
    props.pages.find((page) => page.id === pageId)?.withdrawn ?? false;
  const inNav = new Set(draft.map((entry) => entry.pageId));
  const candidates = props.pages.filter((page) => !inNav.has(page.id));

  const dirty = isNavigationDirty(draft, initial);
  const missingLabel = hasMissingSourceLabel(draft, props.sourceLocale);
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
    if (status === 'saving' || !dirty || missingLabel) {
      return;
    }
    setStatus('saving');
    setFailureKind(null);
    void client
      .save({
        kind: 'project',
        id: 'project.json',
        patch: { navigation: buildNavigationPatch(draft) },
      })
      .then((result) => {
        if (result.ok) {
          // 成功即归一：草稿与快照同形（label 省略空键），dirty 当场清掉；外层
          // onSaved 重拉 state 只是让页面列表的导航徽章跟着变。保存失败保留草稿
          // 可重试（nav-slot-occupied 有专属文案，其余按 errorKind）。
          const normalized = buildNormalizedDraft(draft);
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
    event.preventDefault(); // 允许落点
    setDropIndex(index);
  };

  const rows = draft.map((entry, index) => {
    const withdrawn = withdrawnOf(entry.pageId);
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
        {/* 标题与地址同列上下排（分列显示，不粘连）；撤下提示跟在标题后。 */}
        <span className="psb-nav-entry-main">
          <span className={withdrawn ? 'psb-nav-entry-title is-withdrawn' : 'psb-nav-entry-title'}>
            {titleOf(entry.pageId)}
            {withdrawn ? <em className="psb-nav-entry-hint">{text.withdrawnHint}</em> : null}
          </span>
          <span className="psb-nav-entry-address">
            {props.addresses[addressLocale]?.[entry.pageId] ?? text.addressMissing}
          </span>
        </span>
        <span className="psb-nav-entry-labels">
          {props.locales.map((locale) => {
            const value = entry.label[locale] ?? '';
            const unfilled = locale !== props.sourceLocale && value === '';
            return (
              <label className="psb-nav-entry-label" key={locale}>
                <span className="psb-editor-muted">
                  {locale + (unfilled ? ' · ' + text.labelUnfilled : '')}
                </span>
                <input
                  aria-label={interpolate(text.labelField, { locale })}
                  className="psb-input"
                  data-psb="navigation-label"
                  data-locale={locale}
                  value={value}
                  onChange={(event: ChangeEvent<HTMLInputElement>) => {
                    setDraft((current) =>
                      updateEntryLabel(current, index, locale, event.currentTarget.value),
                    );
                  }}
                />
                {unfilled && (entry.label[props.sourceLocale] ?? '') !== '' ? (
                  <button
                    type="button"
                    className="psb-button psb-button--ghost psb-button--sm"
                    data-psb="navigation-label-copy"
                    data-locale={locale}
                    onClick={() => {
                      setDraft((current) =>
                        updateEntryLabel(
                          current,
                          index,
                          locale,
                          entry.label[props.sourceLocale] ?? '',
                        ),
                      );
                    }}
                  >
                    {text.copyLabelFromSource}
                  </button>
                ) : null}
              </label>
            );
          })}
        </span>
        <span className="psb-nav-entry-actions">
          <button
            aria-label={text.moveUp}
            className="psb-button psb-button--ghost psb-button--sm"
            data-index={index}
            data-psb="navigation-move-up"
            disabled={index === 0}
            onClick={() => {
              setDraft((current) => moveEntryTo(current, index, index - 1));
            }}
            type="button"
          >
            {text.moveUp}
          </button>
          <button
            aria-label={text.moveDown}
            className="psb-button psb-button--ghost psb-button--sm"
            data-index={index}
            data-psb="navigation-move-down"
            disabled={index === draft.length - 1}
            onClick={() => {
              setDraft((current) => moveEntryTo(current, index, index + 1));
            }}
            type="button"
          >
            {text.moveDown}
          </button>
          <button
            className="psb-button psb-button--ghost psb-button--sm"
            data-index={index}
            data-psb="navigation-remove"
            onClick={() => {
              setDraft((current) => removeEntryAt(current, index));
            }}
            type="button"
          >
            {text.remove}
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
      {missingLabel ? (
        <p className="psb-form-error" role="alert">
          {text.labelRequired}
        </p>
      ) : null}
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
        saveDisabled={!dirty || missingLabel}
        saveLabel={text.save}
        saveTestId="navigation-save"
        state={dockState}
      />
    </div>
  );
}

/**
 * 保存成功后的草稿归一：补丁的 label 已省略空键、order 已按下标编号，把草稿
 * 同步成同一形状（清掉空串语言键），dirty 随外层重拉自然消失。
 */
function buildNormalizedDraft(
  draft: readonly NavigationEntryDraft[],
): readonly NavigationEntryDraft[] {
  return buildNavigationPatch(draft).map((entry) => ({
    pageId: entry.pageId,
    label: entry.label,
  }));
}
