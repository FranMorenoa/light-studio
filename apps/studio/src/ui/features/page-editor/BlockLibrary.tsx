import { blockCatalogKey } from './block-editor-model.js';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { InlineAlert } from '@psb/ui-kit';
import type { AppDiagnostic } from '../../data/types.js';
import { uiLanguage } from '../../app/messages.js';
import { diagnosticMessage } from '../../data/mapping.js';
import type { BlockManifestView } from './block-editor-model.js';
import { blockText, localizedName } from './block-editor-messages.js';

type OriginFilter = 'all' | 'swiss-editorial' | 'soft-minimal' | 'legacy-official' | 'project';

function blockOriginGroup(block: BlockManifestView): Exclude<OriginFilter, 'all'> {
  if (block.origin === 'project') {
    return 'project';
  }
  const familyId = block.family?.id ?? block.manifest.styleFamilyId;
  if (familyId === 'swiss-editorial') {
    return 'swiss-editorial';
  }
  if (familyId === 'soft-minimal') {
    return 'soft-minimal';
  }
  return 'legacy-official';
}

export function BlockLibrary(props: {
  readonly blocks: readonly BlockManifestView[];
  readonly locale: string;
  readonly projectBlockDiagnostics?: readonly AppDiagnostic[];
  readonly onInsert: (block: BlockManifestView) => void;
}): ReactElement {
  const text = blockText();
  const isEn = uiLanguage() === 'en';
  const [category, setCategory] = useState('');
  const [query, setQuery] = useState('');
  const [originFilter, setOriginFilter] = useState<OriginFilter>('all');

  const categories = [
    ...new Set(
      props.blocks.flatMap((block) =>
        block.manifest.category === undefined ? [] : [block.manifest.category],
      ),
    ),
  ].sort();

  const availableGroups = new Set(props.blocks.map(blockOriginGroup));
  const normalizedQuery = query.trim().toLowerCase();

  const blocks = props.blocks.filter((block) => {
    if (category !== '' && block.manifest.category !== category) {
      return false;
    }
    if (originFilter !== 'all' && blockOriginGroup(block) !== originFilter) {
      return false;
    }
    if (normalizedQuery === '') {
      return true;
    }
    const name = localizedName(block.manifest.name, props.locale).toLowerCase();
    const cat = (block.manifest.category ?? '').toLowerCase();
    return (
      name.includes(normalizedQuery) ||
      cat.includes(normalizedQuery) ||
      block.blockId.toLowerCase().includes(normalizedQuery)
    );
  });

  const projectBlockDiagnostics = props.projectBlockDiagnostics ?? [];
  const groupLabels: Record<OriginFilter, string> = isEn
    ? {
        all: 'All',
        'swiss-editorial': 'Swiss Editorial',
        'soft-minimal': 'Soft Minimal',
        'legacy-official': 'Other Official',
        project: 'Site Custom',
      }
    : {
        all: '全部来源',
        'swiss-editorial': '瑞士编辑风',
        'soft-minimal': '柔弧极简',
        'legacy-official': '既有官方',
        project: '本站自定义',
      };

  const filterButtons: OriginFilter[] = (
    ['all', 'swiss-editorial', 'soft-minimal', 'legacy-official', 'project'] as const
  ).filter((key) => key === 'all' || availableGroups.has(key));

  return (
    <section aria-label={text.library} className="psb-block-library">
      <h2>{text.library}</h2>
      {projectBlockDiagnostics.length === 0 ? null : (
        <div className="psb-project-block-errors" data-testid="project-block-errors">
          <InlineAlert title={text.projectBlockErrorsTitle} tone="warning">
            <ul>
              {projectBlockDiagnostics.map((item, index) => (
                <li key={index}>{diagnosticMessage(item)}</li>
              ))}
            </ul>
          </InlineAlert>
        </div>
      )}
      {props.blocks.length === 0 ? null : (
        <div className="psb-block-library-filters">
          <input
            aria-label={isEn ? 'Search blocks' : '搜索板块'}
            className="psb-input psb-block-library-search"
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isEn ? 'Search blocks…' : '按名称或分类搜索…'}
            type="search"
            value={query}
          />
          {filterButtons.length > 2 ? (
            <div
              className="psb-block-library-origins"
              role="group"
              aria-label={isEn ? 'Source' : '来源筛选'}
            >
              {filterButtons.map((group) => (
                <button
                  aria-pressed={originFilter === group}
                  className="psb-button psb-button--subtle psb-button--sm"
                  key={group}
                  onClick={() => setOriginFilter(group)}
                  type="button"
                >
                  {groupLabels[group]}
                </button>
              ))}
            </div>
          ) : null}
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
            const group = blockOriginGroup(block);
            const originLabel =
              origin === 'project'
                ? text.originProject
                : group === 'swiss-editorial' || group === 'soft-minimal'
                  ? `${text.originOfficial} · ${groupLabels[group]}`
                  : text.originOfficial;
            const name = localizedName(block.manifest.name, props.locale);
            return (
              <li key={blockCatalogKey(block)} data-origin={origin}>
                <button
                  aria-label={name}
                  className="psb-button"
                  onClick={() => props.onInsert(block)}
                  type="button"
                >
                  <span className="psb-block-library-name">{name}</span>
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
