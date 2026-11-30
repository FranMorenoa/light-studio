import { blockCatalogKey } from './block-editor-model.js';
import { useState } from 'react';
import type { ReactElement } from 'react';
import type { AppDiagnostic } from '../../data/types.js';
import { diagnosticMessage } from '../../data/mapping.js';
import type { BlockManifestView } from './block-editor-model.js';
import { blockText, localizedName } from './block-editor-messages.js';

export function BlockLibrary(props: {
  readonly blocks: readonly BlockManifestView[];
  readonly locale: string;
  readonly projectBlockDiagnostics?: readonly AppDiagnostic[];
  readonly onInsert: (block: BlockManifestView) => void;
}): ReactElement {
  const text = blockText();
  const [category, setCategory] = useState('');
  const categories = [
    ...new Set(
      props.blocks.flatMap((block) =>
        block.manifest.category === undefined ? [] : [block.manifest.category],
      ),
    ),
  ].sort();
  const blocks = props.blocks.filter(
    (block) => category === '' || block.manifest.category === category,
  );
  const projectBlockDiagnostics = props.projectBlockDiagnostics ?? [];
  return (
    <section aria-label={text.library} className="psb-block-library">
      <h2>{text.library}</h2>
      {projectBlockDiagnostics.length === 0 ? null : (
        <div role="alert" className="psb-project-block-errors" data-testid="project-block-errors">
          <p>{text.projectBlockErrorsTitle}</p>
          <ul>
            {projectBlockDiagnostics.map((item, index) => (
              <li key={index}>{diagnosticMessage(item)}</li>
            ))}
          </ul>
        </div>
      )}
      {categories.length < 2 ? null : (
        <label>
          {text.category}
          <select value={category} onChange={(event) => setCategory(event.target.value)}>
            <option value="">{text.all}</option>
            {categories.map((entry) => (
              <option key={entry}>{entry}</option>
            ))}
          </select>
        </label>
      )}
      {blocks.length === 0 ? (
        <p role="status">{text.emptyLibrary}</p>
      ) : (
        <ul>
          {blocks.map((block) => {
            const origin = block.origin === 'project' ? 'project' : 'official';
            const originLabel = origin === 'project' ? text.originProject : text.originOfficial;
            return (
              <li key={blockCatalogKey(block)} data-origin={origin}>
                <button type="button" className="psb-button" onClick={() => props.onInsert(block)}>
                  <span>{localizedName(block.manifest.name, props.locale)}</span>
                  <span className="psb-block-origin" data-origin={origin}>
                    {originLabel}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
