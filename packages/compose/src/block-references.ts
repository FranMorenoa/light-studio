import { ModuleSchema } from '@psb/core-schema';
import type { Binding, BlockEntityReference, PageV2 } from '@psb/core-schema';

export function collectBlockReferences(pages: readonly PageV2[]): BlockEntityReference[] {
  const references: BlockEntityReference[] = [];
  for (const page of pages) {
    for (const instance of page.layout.blocks) {
      const add = (
        inputName: string,
        kind: BlockEntityReference['kind'],
        entityId: string,
        targetPageId?: string,
      ): void => {
        references.push({
          pageId: page.id,
          instanceId: instance.instanceId,
          blockId: instance.blockId,
          inputName,
          kind,
          entityId,
          ...(targetPageId === undefined ? {} : { targetPageId }),
        });
      };
      const binding = (inputName: string, value: Binding): void => {
        switch (value.type) {
          case 'assets':
            for (const id of value.assetIds) add(inputName, 'asset', id);
            break;
          case 'works':
            for (const id of value.workIds) add(inputName, 'work', id);
            break;
          case 'collection':
            add(inputName, 'collection', value.collectionId);
            break;
          case 'entity-field':
            if (value.entity !== 'site' && value.id !== undefined)
              add(inputName, value.entity, value.id);
            break;
          case 'links':
            for (const entry of value.entries) {
              if (entry.target.type === 'external') continue;
              if (entry.target.type === 'work') add(inputName, 'work', entry.target.workId);
              else {
                add(inputName, 'page', entry.target.pageId);
                if (entry.target.type === 'block-anchor')
                  add(inputName, 'instance', entry.target.instanceId, entry.target.pageId);
              }
            }
            break;
          case 'text':
          case 'current-work':
            break;
        }
      };
      if (instance.source === 'design' || instance.source === 'project') {
        for (const [name, value] of Object.entries(instance.bindings)) binding(name, value);
      } else if (instance.blockId === 'system.legacy-module') {
        const parsed = ModuleSchema.safeParse(instance.legacyPayload);
        if (!parsed.success) continue;
        const module = parsed.data;
        if (module.type === 'catalog') {
          module.entries.forEach((entry, index) => {
            const name = `entry-${String(index)}`;
            if (entry.imageAssetId !== null) add(name, 'asset', entry.imageAssetId);
            if (entry.target.kind === 'page') add(name, 'page', entry.target.pageId);
            if (entry.target.kind === 'section') {
              const target = page.layout.blocks.filter(
                (block) => block.source === 'system' && block.blockId === 'system.legacy-module',
              )[entry.target.index];
              if (target !== undefined) add(name, 'instance', target.instanceId, page.id);
            }
          });
        } else if (module.source.mode === 'fixed')
          for (const id of module.source.workIds) add('works', 'work', id);
        else add('works', 'collection', module.source.collectionId);
      }
    }
  }
  return references;
}
