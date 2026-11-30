import type {
  Binding,
  Collection,
  DesignBlockInstance,
  PageV2,
  ProjectV2,
  StyleFamilyReference,
} from '@psb/core-schema';
import { loadBlock, loadStyleFamily } from '@psb/templates';

import { createNodeResourceSource } from './block-source.js';

const paper: StyleFamilyReference = {
  id: 'folio-paper',
  version: '1.0.0',
  digest: '28075e4adff488324a154595a12bc3bb97ca8fbf1b9665080732a1e93f399049',
};
const gallery: StyleFamilyReference = {
  id: 'folio-gallery',
  version: '1.0.0',
  digest: '7754de50be156d3af440b8160cb74dd12f1bf27eaea923ba4531086690a65d3f',
};

interface SiteSkeleton {
  readonly project: ProjectV2;
  readonly pages: readonly PageV2[];
  readonly collections: readonly Collection[];
}

interface SiteTemplate {
  readonly id: string;
  readonly category: string;
  assemble(project: ProjectV2, home: PageV2, newId: () => string): SiteSkeleton;
}

const recipes: readonly SiteTemplate[] = [
  { id: 'photography-portfolio', category: 'editorial', assemble: photographyPortfolio },
];

function photographyPortfolio(project: ProjectV2, home: PageV2, newId: () => string): SiteSkeleton {
  const locale = project.site.sourceLocale;
  const chinese = locale.toLowerCase().startsWith('zh');
  const copy = (zh: string, en: string): string => (chinese ? zh : en);
  const text = (value: string): Binding => ({ type: 'text', value: { [locale]: value } });
  const block = (
    family: StyleFamilyReference,
    blockId: string,
    bindings: DesignBlockInstance['bindings'],
  ): DesignBlockInstance => ({
    source: 'design',
    instanceId: newId(),
    family,
    blockId,
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings,
  });
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const topics = [
    { title: copy('街头', 'Street'), address: 'street' },
    { title: copy('风光', 'Landscape'), address: 'landscape' },
  ];
  const homeBlocks: DesignBlockInstance[] = [
    block(paper, 'folio-intro', {
      headline: text(copy('摄影作品集', 'Photography portfolio')),
      caption: text(''),
    }),
  ];
  for (const [order, { title, address }] of topics.entries()) {
    const collectionId = newId();
    const pageId = newId();
    collections.push({
      id: collectionId,
      parentId: null,
      order,
      name: title,
      workIds: [],
      withdrawn: false,
    });
    pages.push({
      ...home,
      id: pageId,
      kind: 'gallery',
      title,
      order: order + 1,
      inNavigation: true,
      layout: {
        ...home.layout,
        blocks: [
          block(gallery, 'folio-works', {
            works: {
              type: 'collection',
              collectionId,
              includeDescendants: false,
              selection: 'all',
            },
          }),
        ],
      },
    });
    homeBlocks.push(
      block(gallery, 'folio-topic', {
        title: { type: 'entity-field', entity: 'page', id: pageId, field: 'title' },
        cover: { type: 'assets', assetIds: [] },
        destination: { type: 'links', entries: [{ label: {}, target: { type: 'page', pageId } }] },
      }),
    );
    for (const addresses of Object.values(project.addresses)) addresses[pageId] = address;
    project.navigation.push({ pageId, label: {}, order });
  }
  pages.push({
    ...home,
    id: newId(),
    kind: 'detail-preset',
    title: copy('作品详情', 'Work detail'),
    order: topics.length + 1,
    layout: {
      ...home.layout,
      blocks: [
        block(gallery, 'folio-detail', {
          work: { type: 'current-work', fields: ['members', 'text'] },
        }),
      ],
    },
  });
  return {
    project,
    pages: [{ ...home, layout: { ...home.layout, blocks: homeBlocks } }, ...pages],
    collections,
  };
}

export async function assembleSiteTemplate(
  id: string,
  project: ProjectV2,
  home: PageV2,
  roots: readonly string[],
  newId: () => string,
): Promise<SiteSkeleton | null> {
  const recipe = recipes.find((candidate) => candidate.id === id);
  if (recipe === undefined) return null;
  const skeleton = recipe.assemble(project, home, newId);
  const sources = new Map<string, ReturnType<typeof createNodeResourceSource>>();
  for (const root of roots) {
    const source = createNodeResourceSource(root);
    const family = await loadStyleFamily(source);
    if (family.ok && family.value.provenance.status === 'approved')
      sources.set(family.value.digest, source);
  }
  for (const page of skeleton.pages)
    for (const block of page.layout.blocks) {
      if (block.source !== 'design' || block.family === undefined) return null;
      const source = sources.get(block.family.digest);
      if (source === undefined) return null;
      const loaded = await loadBlock(source, {
        blockId: block.blockId,
        version: block.blockVersion,
        variantId: block.variantId,
      });
      if (
        !loaded.ok ||
        loaded.value.manifest.provenance.status !== 'approved' ||
        loaded.value.manifest.styleFamilyId !== block.family.id ||
        loaded.value.manifest.familyVersion !== block.family.version ||
        !loaded.value.manifest.pageKinds.includes(page.kind)
      )
        return null;
    }
  return skeleton;
}
