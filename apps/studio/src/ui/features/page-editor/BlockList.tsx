import { catalogBlockForInstance } from './block-editor-model.js';
import { useRef } from 'react';
import type { ReactElement } from 'react';
import type { PageLayout } from '@psb/core-schema';
import { messages } from '../../app/messages.js';
import type { BlockManifestView } from './block-editor-model.js';
import { blockText, localizedName } from './block-editor-messages.js';

export function BlockList(props: {
  readonly blocks: PageLayout['blocks'];
  readonly manifests: readonly BlockManifestView[];
  readonly locale: string;
  readonly selectedId: string | null;
  readonly onSelect: (id: string) => void;
  readonly onMove: (from: number, to: number) => void;
  readonly onRemove: (index: number) => void;
  readonly onDuplicate?: (index: number) => void;
}): ReactElement {
  const text = blockText();
  const duplicateLabel = messages.pages.builder.duplicate;
  const dragging = useRef<number | null>(null);
  return (
    <section aria-label={text.list}>
      <h2>{text.list}</h2>
      <p className="psb-hint" id="block-sort-instructions">
        {text.keyboard}
      </p>
      <ol className="psb-block-list" aria-describedby="block-sort-instructions">
        {props.blocks.map((block, index) => {
          const manifest = catalogBlockForInstance(props.manifests, block);
          const label =
            manifest === undefined
              ? block.blockId
              : localizedName(manifest.manifest.name, props.locale);
          const selected = props.selectedId === block.instanceId;
          return (
            <li
              key={block.instanceId}
              data-selected={selected}
              draggable
              onDragStart={() => {
                dragging.current = index;
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging.current !== null) props.onMove(dragging.current, index);
                dragging.current = null;
              }}
            >
              <button
                type="button"
                id={'block-row-' + block.instanceId}
                className="psb-button psb-button--sm psb-block-select"
                aria-pressed={selected}
                onClick={() => props.onSelect(block.instanceId)}
                onKeyDown={(event) => {
                  if (!event.ctrlKey || (event.key !== 'ArrowUp' && event.key !== 'ArrowDown'))
                    return;
                  event.preventDefault();
                  props.onMove(index, index + (event.key === 'ArrowUp' ? -1 : 1));
                }}
              >
                <span aria-hidden="true" className="psb-block-row-grip">
                  ⠿
                </span>
                <span className="psb-block-row-num">{String(index + 1).padStart(2, '0')}</span>
                <span className="psb-block-row-label">{label}</span>
                {block.source === 'project' ? (
                  <span className="psb-block-origin" data-origin="project">
                    {text.originProject}
                  </span>
                ) : null}
              </button>
              <div className="psb-block-actions">
                <button
                  className="psb-button psb-button--subtle psb-button--sm"
                  type="button"
                  disabled={index === 0}
                  aria-label={text.up + ' ' + label}
                  onClick={() => props.onMove(index, index - 1)}
                >
                  {text.up}
                </button>
                <button
                  className="psb-button psb-button--subtle psb-button--sm"
                  type="button"
                  disabled={index === props.blocks.length - 1}
                  aria-label={text.down + ' ' + label}
                  onClick={() => props.onMove(index, index + 1)}
                >
                  {text.down}
                </button>
                {props.onDuplicate === undefined ? null : (
                  <button
                    className="psb-button psb-button--subtle psb-button--sm"
                    type="button"
                    aria-label={duplicateLabel + ' ' + label}
                    onClick={() => props.onDuplicate?.(index)}
                  >
                    {duplicateLabel}
                  </button>
                )}
                <button
                  className="psb-button psb-button--danger psb-button--sm"
                  type="button"
                  aria-label={text.remove + ' ' + label}
                  onClick={() => props.onRemove(index)}
                >
                  {text.remove}
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      {props.blocks.length === 0 ? <p>{text.emptyPage}</p> : null}
    </section>
  );
}
