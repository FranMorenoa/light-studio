import { blockCatalogKey, type EditableBlockInstance } from './block-editor-model.js';
import { useState } from 'react';
import type { ReactElement } from 'react';
import { isSafeExternalUrl } from '@psb/core-schema';
import type { Binding, PageLayout } from '@psb/core-schema';
import type {
  AssetSummaryView,
  CollectionSummaryView,
  PageSummaryView,
  WorkSummaryView,
} from '../../data/types.js';
import type { BlockManifestView, BlockInputView, ParamsNodeView } from './block-editor-model.js';
import { replaceBlock, updateBlockBinding, updateBlockParams } from './block-editor-model.js';
import { blockText, localizedName } from './block-editor-messages.js';
import { resolveBindingText } from './preview-edit-bridge.js';

export function ParamsFields(props: {
  readonly id: string;
  readonly schema: ParamsNodeView;
  readonly value: unknown;
  readonly onChange: (value: unknown) => void;
  readonly label?: string;
}): ReactElement {
  const { schema, value } = props;
  const text = blockText();
  if (schema.type === 'object') {
    const values =
      typeof value === 'object' && value !== null && !Array.isArray(value)
        ? (value as Record<string, unknown>)
        : {};
    return (
      <fieldset id={props.id} tabIndex={-1}>
        <legend>{props.label ?? text.parameters}</legend>
        {Object.entries(schema.properties).map(([key, child]) => (
          <ParamsFields
            key={key}
            id={props.id + '-' + key}
            schema={child}
            label={key}
            value={values[key] ?? child.default}
            onChange={(next) => props.onChange({ ...values, [key]: next })}
          />
        ))}
      </fieldset>
    );
  }
  if (schema.type === 'array') {
    const values: unknown[] = Array.isArray(value) ? (value as unknown[]) : [];
    return (
      <fieldset>
        <legend>{props.label}</legend>
        {values.map((entry, index) => (
          <div key={index}>
            <ParamsFields
              id={props.id + '-' + index}
              schema={schema.items}
              value={entry}
              label={String(index + 1)}
              onChange={(next) =>
                props.onChange(values.map((item, position) => (position === index ? next : item)))
              }
            />
            <button
              className="psb-button psb-button--sm"
              type="button"
              disabled={values.length <= (schema.minItems ?? 0)}
              onClick={() => props.onChange(values.filter((_, position) => position !== index))}
            >
              {text.remove}
            </button>
          </div>
        ))}
        <button
          className="psb-button psb-button--sm"
          type="button"
          disabled={values.length >= (schema.maxItems ?? Number.POSITIVE_INFINITY)}
          onClick={() =>
            props.onChange([
              ...values,
              schema.items.default ??
                (schema.items.type === 'object'
                  ? {}
                  : schema.items.type === 'boolean'
                    ? false
                    : schema.items.type === 'string'
                      ? ''
                      : schema.items.type === 'array'
                        ? []
                        : schema.items.type === 'enum'
                          ? schema.items.values[0]
                          : 0),
            ])
          }
        >
          {text.add}
        </button>
      </fieldset>
    );
  }
  const control =
    schema.type === 'boolean' ? (
      <input
        id={props.id}
        type="checkbox"
        checked={value === true}
        onChange={(event) => props.onChange(event.target.checked)}
      />
    ) : schema.type === 'enum' ? (
      <select
        id={props.id}
        value={String(
          Math.max(
            0,
            schema.values.findIndex((entry) => JSON.stringify(entry) === JSON.stringify(value)),
          ),
        )}
        onChange={(event) => props.onChange(schema.values[Number(event.target.value)])}
      >
        {schema.values.map((entry, index) => (
          <option key={index} value={index}>
            {typeof entry === 'string' ? entry : JSON.stringify(entry)}
          </option>
        ))}
      </select>
    ) : schema.type === 'string' ? (
      <input
        id={props.id}
        type="text"
        value={typeof value === 'string' ? value : ''}
        minLength={schema.minLength}
        maxLength={schema.maxLength}
        onChange={(event) => props.onChange(event.target.value)}
      />
    ) : (
      <input
        id={props.id}
        type="number"
        step={schema.type === 'integer' ? 1 : 'any'}
        min={schema.minimum}
        max={schema.maximum}
        value={typeof value === 'number' ? value : ''}
        onChange={(event) =>
          props.onChange(event.target.value === '' ? null : Number(event.target.value))
        }
      />
    );
  return (
    <div className="psb-block-field">
      <label htmlFor={props.id}>{props.label}</label>
      {control}
    </div>
  );
}

export interface BindingOptions {
  readonly pageId: string;
  readonly locale: string;
  readonly pages: readonly PageSummaryView[];
  readonly works: readonly WorkSummaryView[];
  readonly collections: readonly CollectionSummaryView[];
  readonly assets: readonly AssetSummaryView[];
  readonly blocks: PageLayout['blocks'];
}

function missingBinding(
  binding: Binding | undefined,
  options: BindingOptions,
  input: BlockInputView,
): boolean {
  if (binding === undefined) return true;
  if (binding.type === 'collection')
    return !options.collections.some((item) => item.id === binding.collectionId);
  if (binding.type === 'text')
    return !Object.values(binding.value).some((value) => value.trim() !== '');
  if (binding.type === 'entity-field') {
    if (binding.entity === 'site') return false;
    const id = binding.id ?? (binding.entity === 'page' ? options.pageId : undefined);
    return (
      id === undefined ||
      !(
        binding.entity === 'page'
          ? options.pages
          : binding.entity === 'work'
            ? options.works
            : options.assets
      ).some((item) => item.id === id)
    );
  }
  if (binding.type === 'works')
    return (
      binding.workIds.length === 0 ||
      binding.workIds.some((id) => {
        const work = options.works.find((item) => item.id === id);
        return (
          work === undefined ||
          (input.expand === 'cover' &&
            (work.coverAssetId === null ||
              !options.assets.some((asset) => asset.id === work.coverAssetId)))
        );
      })
    );
  if (binding.type === 'assets')
    return (
      binding.assetIds.length === 0 ||
      binding.assetIds.some((id) => !options.assets.some((item) => item.id === id))
    );
  if (binding.type === 'links')
    return binding.entries.some((entry) => {
      const target = entry.target;
      if (target.type === 'page') return !options.pages.some((item) => item.id === target.pageId);
      if (target.type === 'work') return !options.works.some((item) => item.id === target.workId);
      if (target.type === 'external') return !isSafeExternalUrl(target.url);
      return (
        !options.pages.some((item) => item.id === target.pageId) ||
        (target.pageId === options.pageId &&
          !options.blocks.some((item) => item.instanceId === target.instanceId))
      );
    });
  return false;
}

function BindingField(props: {
  readonly id: string;
  readonly input: BlockInputView;
  readonly binding: Binding | undefined;
  readonly options: BindingOptions;
  readonly onChange: (binding: Binding | null) => void;
}): ReactElement {
  const text = blockText();
  const { input, binding, options } = props;
  const [lastText, setLastText] = useState<string | undefined>(undefined);
  const resolved = resolveBindingText(binding, options, options.locale, options.locale);
  const selectedType = binding?.type ?? input.type;
  const chooseType = (type: string): void => {
    if (type === 'collection' && options.collections[0])
      props.onChange({
        type,
        collectionId: options.collections[0].id,
        includeDescendants: false,
        selection: 'all',
      });
    if (type === 'works') props.onChange({ type, workIds: [] });
    if (type === 'assets') props.onChange({ type, assetIds: [] });
    if (type === 'text') props.onChange({ type, value: { [options.locale]: '' } });
    if (type === 'entity-field')
      props.onChange({ type, entity: 'page', field: input.fields?.[0] ?? 'title' });
    if (type === 'current-work')
      props.onChange({ type, fields: input.fields?.length ? input.fields : ['title'] });
    if (type === 'links') props.onChange({ type, entries: [] });
  };
  const invalid =
    missingBinding(binding, options, input) && (binding !== undefined || input.required);
  const types =
    input.type === 'works' || input.type === 'collection'
      ? ['works', 'collection']
      : input.type === 'text'
        ? ['text', 'entity-field']
        : input.type === 'context'
          ? ['current-work']
          : [input.type];
  return (
    <fieldset
      id={props.id}
      tabIndex={-1}
      aria-invalid={invalid}
      aria-describedby={invalid ? props.id + '-error' : undefined}
    >
      <legend>
        {input.name}
        {input.required ? ' *' : ''}
      </legend>
      {invalid ? (
        <p role="status" id={props.id + '-error'}>
          {text.missing}
        </p>
      ) : null}
      <label>
        {text.bindings}
        <select
          value={binding === undefined ? '' : selectedType}
          onChange={(event) =>
            event.target.value === '' ? props.onChange(null) : chooseType(event.target.value)
          }
        >
          <option value="">{text.unbound}</option>
          {types.map((type) => (
            <option key={type} value={type}>
              {type === 'entity-field'
                ? text.field
                : type === 'current-work'
                  ? text.context
                  : text[type as 'works' | 'assets' | 'collection' | 'text' | 'links']}
            </option>
          ))}
        </select>
      </label>
      {binding?.type === 'text' ? (
        <>
          <textarea
            aria-label={input.name}
            value={binding.value[options.locale] ?? ''}
            onChange={(event) =>
              props.onChange({
                ...binding,
                value: { ...binding.value, [options.locale]: event.target.value },
              })
            }
          />
          {input.required ? null : (
            <div className="psb-block-text-actions">
              <button
                type="button"
                onClick={() => {
                  setLastText(resolved.value);
                  props.onChange({
                    ...binding,
                    value: Object.fromEntries(Object.keys(binding.value).map((key) => [key, ''])),
                  });
                }}
              >
                {text.hideText}
              </button>
              {lastText === undefined ? null : (
                <button
                  type="button"
                  onClick={() =>
                    props.onChange({
                      ...binding,
                      value: { ...binding.value, [options.locale]: lastText },
                    })
                  }
                >
                  {text.restoreText}
                </button>
              )}
            </div>
          )}
        </>
      ) : null}
      {binding === undefined && input.type === 'text' && !input.required ? (
        <p role="status">{text.defaultEmpty}</p>
      ) : null}
      {binding?.type === 'entity-field' ? (
        <div>
          <label>
            {text.field}
            {input.fields === undefined ? (
              <input
                value={binding.field}
                onChange={(event) => props.onChange({ ...binding, field: event.target.value })}
              />
            ) : (
              <select
                value={binding.field}
                onChange={(event) => props.onChange({ ...binding, field: event.target.value })}
              >
                {input.fields.map((field) => (
                  <option key={field}>{field}</option>
                ))}
              </select>
            )}
          </label>
          <select
            aria-label={text.linkTarget}
            value={binding.entity}
            onChange={(event) => {
              const entity = event.target.value as 'site' | 'page' | 'work' | 'asset';
              const id =
                entity === 'page'
                  ? options.pageId
                  : entity === 'work'
                    ? options.works[0]?.id
                    : entity === 'asset'
                      ? options.assets[0]?.id
                      : undefined;
              props.onChange({
                type: 'entity-field',
                entity,
                field: input.fields?.[0] ?? (entity === 'site' ? 'name' : 'title'),
                ...(id === undefined ? {} : { id }),
              });
            }}
          >
            {['page', 'site', 'work', 'asset'].map((entity) => (
              <option key={entity}>{entity}</option>
            ))}
          </select>
          {binding.entity === 'site' ? null : (
            <select
              aria-label={text.choose}
              value={binding.id ?? (binding.entity === 'page' ? options.pageId : '')}
              onChange={(event) => props.onChange({ ...binding, id: event.target.value })}
            >
              {binding.id === undefined ? (
                <option value="">{text.choose}</option>
              ) : (
                <option value={binding.id}>{binding.id}</option>
              )}
              {(binding.entity === 'page'
                ? options.pages
                : binding.entity === 'work'
                  ? options.works
                  : options.assets
              )
                .filter((entry) => entry.id !== binding.id)
                .map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.title || entry.id}
                  </option>
                ))}
            </select>
          )}
          {resolved.shared ? (
            <div className="psb-block-text-source">
              <p role="status">
                {text.sourcePrefix}
                {resolved.source ?? text.unknown} · {text.sharedWarning}
              </p>
              <button
                type="button"
                onClick={() =>
                  props.onChange({
                    type: 'text',
                    value: { [options.locale]: resolved.value },
                  })
                }
              >
                {text.makeLocal}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
      {binding?.type === 'collection' ? (
        <div>
          <select
            aria-label={text.collection}
            value={binding.collectionId}
            onChange={(event) => props.onChange({ ...binding, collectionId: event.target.value })}
          >
            <option value="">{text.choose}</option>
            {options.collections.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
          <label>
            <input
              type="checkbox"
              checked={binding.includeDescendants}
              onChange={(event) =>
                props.onChange({ ...binding, includeDescendants: event.target.checked })
              }
            />
            {text.includeDescendants}
          </label>
        </div>
      ) : null}
      {binding?.type === 'works' || binding?.type === 'assets' ? (
        <select
          multiple
          aria-label={input.name}
          value={binding.type === 'works' ? binding.workIds : binding.assetIds}
          onChange={(event) => {
            const chosen = Array.from(event.target.selectedOptions, (option) => option.value);
            const previous = binding.type === 'works' ? binding.workIds : binding.assetIds;
            const ids = [
              ...previous.filter((id) => chosen.includes(id)),
              ...chosen.filter((id) => !previous.includes(id)),
            ];
            props.onChange(
              binding.type === 'works'
                ? { type: 'works', workIds: ids }
                : { type: 'assets', assetIds: ids },
            );
          }}
        >
          {(binding.type === 'works' ? binding.workIds : binding.assetIds)
            .filter(
              (id) =>
                !(binding.type === 'works' ? options.works : options.assets).some(
                  (entry) => entry.id === id,
                ),
            )
            .map((id) => (
              <option key={id} value={id}>
                {text.missing} · {id}
              </option>
            ))}
          {(binding.type === 'works' ? options.works : options.assets).map((item) => (
            <option key={item.id} value={item.id}>
              {item.title || item.id}
            </option>
          ))}
        </select>
      ) : null}
      {binding?.type === 'links' ? (
        <div>
          {binding.entries.map((entry, index) => {
            const target = entry.target;
            const key =
              target.type === 'page'
                ? 'page:' + target.pageId
                : target.type === 'work'
                  ? 'work:' + target.workId
                  : target.type === 'external'
                    ? 'external'
                    : 'anchor:' + target.pageId + ':' + target.instanceId;
            const externalInvalid =
              target.type === 'external' && target.url !== '' && !isSafeExternalUrl(target.url);
            return (
              <div key={index}>
                <input
                  aria-label={text.linkLabel}
                  value={entry.label[options.locale] ?? ''}
                  onChange={(event) =>
                    props.onChange({
                      ...binding,
                      entries: binding.entries.map((item, position) =>
                        position === index
                          ? {
                              ...item,
                              label: { ...item.label, [options.locale]: event.target.value },
                            }
                          : item,
                      ),
                    })
                  }
                />
                <select
                  aria-label={text.linkTarget}
                  value={key}
                  onChange={(event) => {
                    if (event.target.value === 'external') {
                      props.onChange({
                        ...binding,
                        entries: binding.entries.map((item, position) =>
                          position === index
                            ? {
                                ...item,
                                target: {
                                  type: 'external' as const,
                                  url: target.type === 'external' ? target.url : '',
                                },
                              }
                            : item,
                        ),
                      });
                      return;
                    }
                    const [type, id, instanceId] = event.target.value.split(':');
                    if (id === undefined) return;
                    const next =
                      type === 'page'
                        ? { type: 'page' as const, pageId: id }
                        : type === 'work'
                          ? { type: 'work' as const, workId: id }
                          : {
                              type: 'block-anchor' as const,
                              pageId: id,
                              instanceId: instanceId ?? id,
                            };
                    props.onChange({
                      ...binding,
                      entries: binding.entries.map((item, position) =>
                        position === index ? { ...item, target: next } : item,
                      ),
                    });
                  }}
                >
                  {target.type === 'external' ? null : <option value={key}>{key}</option>}
                  <option value="external">{text.externalLink}</option>
                  {options.pages.map((page) => (
                    <option key={page.id} value={'page:' + page.id}>
                      {text.page} · {page.title}
                    </option>
                  ))}
                  {options.works.map((work) => (
                    <option key={work.id} value={'work:' + work.id}>
                      {text.work} · {work.title}
                    </option>
                  ))}
                  {options.blocks.map((block) => (
                    <option
                      key={block.instanceId}
                      value={'anchor:' + options.pageId + ':' + block.instanceId}
                    >
                      {text.anchor} · {block.blockId}
                    </option>
                  ))}
                </select>
                {target.type === 'external' ? (
                  <>
                    <input
                      aria-label={text.externalUrl}
                      placeholder="https:// / mailto: / tel:"
                      value={target.url}
                      aria-invalid={externalInvalid}
                      onChange={(event) =>
                        props.onChange({
                          ...binding,
                          entries: binding.entries.map((item, position) =>
                            position === index
                              ? {
                                  ...item,
                                  target: { type: 'external', url: event.target.value },
                                }
                              : item,
                          ),
                        })
                      }
                    />
                    {externalInvalid ? <p role="alert">{text.invalidExternalUrl}</p> : null}
                  </>
                ) : null}
                <button
                  className="psb-button psb-button--sm"
                  type="button"
                  onClick={() =>
                    props.onChange({
                      ...binding,
                      entries: binding.entries.filter((_, position) => position !== index),
                    })
                  }
                >
                  {text.remove}
                </button>
              </div>
            );
          })}
          <button
            className="psb-button psb-button--sm"
            type="button"
            onClick={() =>
              props.onChange({
                ...binding,
                entries: [
                  ...binding.entries,
                  {
                    label: { [options.locale]: '' },
                    target: { type: 'page', pageId: options.pageId },
                  },
                ],
              })
            }
          >
            {text.add}
          </button>
          <button
            className="psb-button psb-button--sm"
            type="button"
            onClick={() =>
              props.onChange({
                ...binding,
                entries: [
                  ...binding.entries,
                  {
                    label: { [options.locale]: '' },
                    target: { type: 'external', url: '' },
                  },
                ],
              })
            }
          >
            {text.addExternal}
          </button>
        </div>
      ) : null}
    </fieldset>
  );
}

export function BlockInspector(props: {
  readonly block: EditableBlockInstance;
  readonly manifest: BlockManifestView | undefined;
  readonly manifests: readonly BlockManifestView[];
  readonly options: BindingOptions;
  readonly onChange: (block: EditableBlockInstance) => void;
}): ReactElement {
  const text = blockText();
  const variant = props.manifest?.manifest.variants.find(
    (item) => item.id === props.block.variantId,
  );
  const currentOrigin = props.block.source === 'project' ? 'project' : 'official';
  return (
    <section aria-label={text.inspector}>
      <h2>{text.inspector}</h2>
      <p className="psb-block-origin" data-origin={currentOrigin}>
        {currentOrigin === 'project' ? text.originProject : text.originOfficial}
      </p>
      <label>
        {text.replace}
        <select
          value={props.manifest === undefined ? '' : blockCatalogKey(props.manifest)}
          onChange={(event) => {
            const block = props.manifests.find(
              (entry) => blockCatalogKey(entry) === event.target.value,
            );
            const first = block?.manifest.variants[0];
            if (block && first) props.onChange(replaceBlock(props.block, block, first.id));
          }}
        >
          <option value="">{text.choose}</option>
          {props.manifests.map((entry) => {
            const originLabel =
              entry.origin === 'project' ? text.originProject : text.originOfficial;
            return (
              <option key={blockCatalogKey(entry)} value={blockCatalogKey(entry)}>
                {`${localizedName(entry.manifest.name, props.options.locale)} (${originLabel})`}
              </option>
            );
          })}
        </select>
      </label>
      {props.manifest === undefined ? (
        <p>{text.unavailable}</p>
      ) : (
        <>
          <label>
            {text.variant}
            <select
              value={props.block.variantId}
              onChange={(event) => {
                if (props.manifest)
                  props.onChange(replaceBlock(props.block, props.manifest, event.target.value));
              }}
            >
              {props.manifest.manifest.variants.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {localizedName(entry.name, props.options.locale)}
                </option>
              ))}
            </select>
          </label>
          {variant?.paramsSchema === undefined ? null : (
            <ParamsFields
              id={'block-param-' + props.block.instanceId}
              schema={variant.paramsSchema}
              value={props.block.params}
              onChange={(value) =>
                props.onChange(updateBlockParams(props.block, value as Record<string, unknown>))
              }
            />
          )}
          <h3>{text.bindings}</h3>
          {props.manifest.manifest.inputs.map((input) => (
            <BindingField
              key={input.name}
              id={'block-input-' + props.block.instanceId + '-' + input.name}
              input={input}
              binding={props.block.bindings[input.name]}
              options={props.options}
              onChange={(binding) =>
                props.onChange(updateBlockBinding(props.block, input.name, binding))
              }
            />
          ))}
        </>
      )}
    </section>
  );
}
