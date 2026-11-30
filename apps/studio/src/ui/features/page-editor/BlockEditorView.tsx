import { catalogBlockForInstance } from './block-editor-model.js';
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import type { PageLayout } from '@psb/core-schema';
import type { AppDiagnostic } from '../../data/types.js';
import { BEFORE_ROUTE_CHANGE } from '../../app/router.js';
import { diagnosticMessage } from '../../data/mapping.js';
import { BlockLibrary } from './BlockLibrary.js';
import { BlockList } from './BlockList.js';
import { BlockInspector } from './BlockInspector.js';
import type { BindingOptions } from './BlockInspector.js';
import { CompositionPicker } from './CompositionPicker.js';
import { appendBlock, installComposition, moveBlock, newBlockId } from './block-editor-model.js';
import type { BlockManifestView, CompositionView } from './block-editor-model.js';
import { blockText } from './block-editor-messages.js';
import { isPageDirty } from './page-editor-model.js';
import { mountPreviewTextBridge } from './preview-edit-bridge.js';
import type { PageDraft } from './page-editor-model.js';
import type { PageEditorViewState } from './PageEditorView.js';

export function BlockEditorView(props: {
  readonly state: Extract<PageEditorViewState, { status: 'ready' }>;
  readonly options: Omit<BindingOptions, 'blocks'>;
  readonly blocks: readonly BlockManifestView[];
  readonly compositions: readonly CompositionView[];
  readonly diagnostics?: readonly AppDiagnostic[];
  readonly projectBlockDiagnostics?: readonly AppDiagnostic[];
  readonly catalogStatus: 'loading' | 'ready' | 'failed';
  readonly onDraftChange: (draft: PageDraft) => void;
  readonly onSave: () => void;
  readonly onBuild: () => void;
  readonly preview: ReactElement;
  readonly onExport?: (name: string) => Promise<boolean>;
}): ReactElement {
  const text = blockText();
  const { draft } = props.state;
  const { onDraftChange } = props;
  const layout = draft.layout;
  const update = useCallback(
    (next: PageLayout): void => onDraftChange({ ...draft, layout: next }),
    [draft, onDraftChange],
  );
  const dirty = isPageDirty(draft, props.state.saved);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [removed, setRemoved] = useState<{
    block: PageLayout['blocks'][number];
    index: number;
  } | null>(null);
  const [exportName, setExportName] = useState('');
  const [exported, setExported] = useState<boolean | null>(null);
  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return;
    const unload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = '';
    };
    const navigate = (event: Event): void => {
      if (!window.confirm(text.leave)) event.preventDefault();
    };
    window.addEventListener('beforeunload', unload);
    window.addEventListener(BEFORE_ROUTE_CHANGE, navigate);
    return () => {
      window.removeEventListener('beforeunload', unload);
      window.removeEventListener(BEFORE_ROUTE_CHANGE, navigate);
    };
  }, [dirty, text.leave]);

  // 预览点字 → 选板块 + 聚焦输入框：与诊断按钮共用同一段定位逻辑（W16）。
  const selectAndFocus = useCallback((instanceId: string, inputName?: string): void => {
    setMode('edit');
    setSelectedId(instanceId);
    requestAnimationFrame(() => {
      const fieldsetId =
        inputName === undefined
          ? 'block-param-' + instanceId
          : 'block-input-' + instanceId + '-' + inputName;
      const fieldset = document.getElementById(fieldsetId);
      // 文字位有 textarea 时聚焦输入框；其它绑定沿用原行为（聚焦 fieldset）。
      const focusable =
        fieldset?.querySelector<HTMLElement>('textarea') ??
        fieldset ??
        document.getElementById('block-row-' + instanceId);
      focusable?.focus();
    });
  }, []);

  useEffect(() => {
    if (mode !== 'preview' || layout === undefined || typeof document === 'undefined') return;
    const frame = document.querySelector<HTMLIFrameElement>(
      'iframe.psb-preview-frame[data-kind="preview"]',
    );
    if (frame === null) return;
    let cleanup = (): void => undefined;
    const attach = (): void => {
      cleanup();
      cleanup = mountPreviewTextBridge(frame, {
        blocks: layout.blocks,
        manifests: props.blocks,
        locale: props.options.locale,
        sourceLocale: props.options.locale,
        options: props.options,
        labels: text,
        onPick: (target) => {
          if (target.ensureText === true) {
            const block = layout.blocks.find((entry) => entry.instanceId === target.instanceId);
            if (block !== undefined && block.bindings[target.inputName] === undefined) {
              update({
                ...layout,
                blocks: layout.blocks.map((entry) =>
                  entry.instanceId === target.instanceId
                    ? ({
                        ...entry,
                        bindings: {
                          ...entry.bindings,
                          [target.inputName]: {
                            type: 'text',
                            value: { [props.options.locale]: '' },
                          },
                        },
                      } as PageLayout['blocks'][number])
                    : entry,
                ),
              });
            }
          }
          selectAndFocus(target.instanceId, target.inputName);
        },
      });
    };
    attach();
    frame.addEventListener('load', attach);
    return () => {
      frame.removeEventListener('load', attach);
      cleanup();
    };
  }, [mode, draft, props.blocks, props.options, selectAndFocus, text, layout, update]);

  if (layout === undefined) return <p role="alert">{text.unavailable}</p>;
  const selected = layout.blocks.find((block) => block.instanceId === selectedId);
  const diagnostics =
    props.state.outcome?.kind === 'failed'
      ? (props.state.outcome.diagnostics ?? [])
      : (props.diagnostics ?? []);
  const selectedManifest =
    selected === undefined ? undefined : catalogBlockForInstance(props.blocks, selected);
  return (
    <section className="psb-block-editor" data-testid="block-editor">
      <div className="psb-builder-modebar">
        <h1>{draft.title}</h1>
        <button
          className="psb-button psb-button--sm"
          type="button"
          aria-pressed={mode === 'edit'}
          onClick={() => setMode('edit')}
        >
          {text.editing}
        </button>
        <button
          className="psb-button psb-button--sm"
          type="button"
          aria-pressed={mode === 'preview'}
          onClick={() => setMode('preview')}
        >
          {text.preview}
        </button>
        <button
          className="psb-button psb-button--sm"
          type="button"
          onClick={props.onSave}
          disabled={!dirty || props.state.saving}
        >
          {props.state.saving ? text.saving : text.save}
        </button>
        <button
          className="psb-button psb-button--sm"
          type="button"
          onClick={props.onBuild}
          disabled={dirty || props.state.saving}
        >
          {text.build}
        </button>
        <span role="status">
          {dirty ? text.dirty : props.state.outcome?.kind === 'saved' ? text.saved : ''}
        </span>
      </div>
      {props.state.outcome?.kind === 'failed' || diagnostics.length > 0 ? (
        <div role="alert">
          {text.failed}{' '}
          {props.state.outcome?.kind === 'failed' ? '(' + props.state.outcome.errorKind + ')' : ''}
          {diagnostics.map((diagnostic, index) => {
            const instanceId = diagnostic.params['instanceId'];
            const inputName = diagnostic.params['inputName'];
            if (
              typeof instanceId !== 'string' ||
              !layout.blocks.some((block) => block.instanceId === instanceId)
            )
              return <p key={index}>{diagnosticMessage(diagnostic)}</p>;
            return (
              <button
                className="psb-button psb-button--sm"
                type="button"
                key={index}
                data-testid="block-diagnostic"
                onClick={() => {
                  selectAndFocus(instanceId, typeof inputName === 'string' ? inputName : undefined);
                }}
              >
                {diagnosticMessage(diagnostic)}
              </button>
            );
          })}
        </div>
      ) : null}
      {mode === 'preview' ? (
        props.preview
      ) : (
        <>
          <div className="psb-block-metadata">
            <label>
              {text.title}
              <input
                id="page-editor-title"
                value={draft.title}
                onChange={(event) => props.onDraftChange({ ...draft, title: event.target.value })}
              />
            </label>
            <label>
              {text.intro}
              <textarea
                value={draft.intro}
                onChange={(event) => props.onDraftChange({ ...draft, intro: event.target.value })}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={draft.withdrawn}
                onChange={(event) =>
                  props.onDraftChange({ ...draft, withdrawn: event.target.checked })
                }
              />
              {text.withdrawn}
            </label>
          </div>
          {props.catalogStatus === 'ready' ? null : (
            <p role={props.catalogStatus === 'failed' ? 'alert' : 'status'}>
              {props.catalogStatus === 'failed' ? text.failed : text.loading}
            </p>
          )}
          <div className="psb-block-grid">
            <div>
              <BlockLibrary
                blocks={props.blocks}
                locale={props.options.locale}
                {...(props.projectBlockDiagnostics === undefined
                  ? {}
                  : { projectBlockDiagnostics: props.projectBlockDiagnostics })}
                onInsert={(block) => {
                  const variant = block.manifest.variants[0];
                  if (!variant) return;
                  const next = appendBlock(layout, block, variant.id, newBlockId);
                  update(next);
                  setSelectedId(next.blocks.at(-1)?.instanceId ?? null);
                }}
              />
              <CompositionPicker
                compositions={props.compositions}
                locale={props.options.locale}
                blockCount={layout.blocks.length}
                currentBlocks={layout.blocks.map(
                  (block) => block.blockId + ' / ' + block.variantId,
                )}
                onInstall={(composition, replace) => {
                  const next = installComposition(
                    replace ? { ...layout, blocks: [] } : layout,
                    composition,
                    props.blocks,
                    newBlockId,
                  );
                  update(next);
                  setRemoved(null);
                  setSelectedId(next.blocks[0]?.instanceId ?? null);
                }}
              />
            </div>
            <div>
              <BlockList
                blocks={layout.blocks}
                manifests={props.blocks}
                locale={props.options.locale}
                selectedId={selectedId}
                onSelect={setSelectedId}
                onMove={(from, to) =>
                  update({ ...layout, blocks: moveBlock(layout.blocks, from, to) })
                }
                onRemove={(index) => {
                  const block = layout.blocks[index];
                  if (!block) return;
                  setRemoved({ block, index });
                  requestAnimationFrame(() =>
                    document.getElementById('block-undo-delete')?.focus(),
                  );
                  update({
                    ...layout,
                    blocks: layout.blocks.filter((_, position) => position !== index),
                  });
                  setSelectedId(
                    layout.blocks[index + 1]?.instanceId ??
                      layout.blocks[index - 1]?.instanceId ??
                      null,
                  );
                }}
              />
              {removed === null ? null : (
                <button
                  className="psb-button psb-button--sm"
                  id="block-undo-delete"
                  type="button"
                  onClick={() => {
                    const blocks = [...layout.blocks];
                    blocks.splice(Math.min(removed.index, blocks.length), 0, removed.block);
                    update({ ...layout, blocks });
                    setSelectedId(removed.block.instanceId);
                    requestAnimationFrame(() =>
                      document.getElementById('block-row-' + removed.block.instanceId)?.focus(),
                    );
                    setRemoved(null);
                  }}
                >
                  {text.undo}
                </button>
              )}
            </div>
            <div>
              {selected?.source === 'design' || selected?.source === 'project' ? (
                <BlockInspector
                  block={selected}
                  manifest={selectedManifest}
                  manifests={props.blocks}
                  options={{ ...props.options, blocks: layout.blocks }}
                  onChange={(block) =>
                    update({
                      ...layout,
                      blocks: layout.blocks.map((entry) =>
                        entry.instanceId === block.instanceId ? block : entry,
                      ),
                    })
                  }
                />
              ) : (
                <p>{selected === undefined ? text.selectBlock : text.legacy}</p>
              )}
            </div>
          </div>
          {props.onExport === undefined ? null : (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void props.onExport?.(exportName).then(setExported);
              }}
            >
              <label>
                {text.exportName}
                <input
                  value={exportName}
                  required
                  onChange={(event) => setExportName(event.target.value)}
                />
              </label>
              <button
                className="psb-button psb-button--sm"
                type="submit"
                disabled={layout.blocks.length === 0}
              >
                {text.export}
              </button>
              {exported === null ? null : (
                <p role="status">{exported ? text.exported : text.failed}</p>
              )}
            </form>
          )}
        </>
      )}
    </section>
  );
}
