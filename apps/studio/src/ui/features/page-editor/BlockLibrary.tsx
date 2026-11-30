import { blockCatalogKey } from './block-editor-model.js';
import { useState } from 'react';
import type { ReactElement } from 'react';
import type { BlockManifestView } from './block-editor-model.js';
import { blockText, localizedName } from './block-editor-messages.js';

export function BlockLibrary(props: {
  readonly blocks: readonly BlockManifestView[];
  readonly locale: string;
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
  return (
    <section aria-label={text.library} className="psb-block-library">
      <h2>{text.library}</h2>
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
          {blocks.map((block) => (
            <li key={blockCatalogKey(block)}>
              <button type="button" className="psb-button" onClick={() => props.onInsert(block)}>
                {localizedName(block.manifest.name, props.locale)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
