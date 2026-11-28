import { useEffect, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import type { CompositionView } from './block-editor-model.js';
import { blockText, localizedName } from './block-editor-messages.js';

export function CompositionPicker(props: {
  readonly compositions: readonly CompositionView[];
  readonly locale: string;
  readonly blockCount: number;
  readonly currentBlocks?: readonly string[];
  readonly onInstall: (composition: CompositionView, replace: boolean) => void;
}): ReactElement {
  const [pending, setPending] = useState<CompositionView | null>(null);
  const text = blockText();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (pending === null || dialog.current === null) return;
    const element = dialog.current;
    element.showModal();
    cancel.current?.focus();
    return () => element.close();
  }, [pending]);
  return (
    <section aria-label={text.compositions}>
      <h2>{text.compositions}</h2>
      {props.compositions.length === 0 ? (
        <p>{text.emptyCompositions}</p>
      ) : (
        <ul>
          {props.compositions.map((composition) => (
            <li key={composition.compositionId}>
              <span>{localizedName(composition.recipe.name, props.locale)}</span>
              <button
                className="psb-button psb-button--sm"
                type="button"
                onClick={() => props.onInstall(composition, false)}
              >
                {text.install}
              </button>
              {props.blockCount === 0 ? null : (
                <button
                  className="psb-button psb-button--sm"
                  type="button"
                  onClick={() => setPending(composition)}
                >
                  {text.replaceComposition}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {pending === null ? null : (
        <dialog
          ref={dialog}
          role="alertdialog"
          aria-label={text.replaceComposition}
          onCancel={() => setPending(null)}
        >
          <p>{text.compositionDiff}</p>
          <p>
            {props.currentBlocks?.join(', ')} →{' '}
            {pending.recipe.entries
              .map((entry) => entry.blockId + ' / ' + entry.variantId)
              .join(', ')}
          </p>
          <p>
            {props.blockCount} → {pending.recipe.entries.length} {text.blocks}
          </p>
          <button
            className="psb-button psb-button--sm"
            type="button"
            onClick={() => {
              props.onInstall(pending, true);
              setPending(null);
            }}
          >
            {text.confirmComposition}
          </button>
          <button
            className="psb-button psb-button--sm"
            ref={cancel}
            type="button"
            onClick={() => setPending(null)}
          >
            {text.cancel}
          </button>
        </dialog>
      )}
    </section>
  );
}
