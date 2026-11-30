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
  digest: 'fd4f17a5098dab2de1c9aa8729ced0b5f93fb0dbc975024a72314dcf8bca0cf6',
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
  const aboutPageId = newId();
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy('关于与联系', 'About & Contact'),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block(paper, 'folio-author', {
          avatar: { type: 'assets', assetIds: [] },
          heading: text(copy('关于作者', 'About the photographer')),
          subtitle: text(
            copy('独立摄影师 · 纪实与人像', 'Independent photographer · Documentary & portrait'),
          ),
          bio: text(
            copy(
              '在这里写一段个人简介、拍摄方向与创作经历。可以在页面编辑器预览里直接点击这段文字修改。',
              'Write a short biography, photographic focus, and background here. Click any text in the preview to edit.',
            ),
          ),
          highlights: text(copy('常驻城市：\n常用器材：', 'Based in:\nPrimary gear:')),
        }),
        block(paper, 'folio-pricing', {
          heading: text(copy('拍摄服务与报价', 'Services & pricing')),
          summary: text(
            copy(
              '以下为可编辑的服务档位示例，未填写的第三档不会在网站上显示。',
              'Editable service tiers below. Any empty tier is automatically omitted on the site.',
            ),
          ),
          'tier1-name': text(copy('个人肖像 / 约拍', 'Portrait session')),
          'tier1-price': text(copy('面议 / 档期预约', 'By inquiry')),
          'tier1-details': text(
            copy(
              '包含沟通定位、约 2 小时拍摄与精选成片交付。',
              'Includes consultation, ~2h shoot, and curated final selects.',
            ),
          ),
          'tier2-name': text(copy('活动 / 商业项目记录', 'Editorial & event coverage')),
          'tier2-price': text(copy('按天或项目报价', 'Per day or project')),
          'tier2-details': text(
            copy(
              '适合展览开幕、品牌视觉与专题报道拍摄。',
              'Tailored for exhibitions, editorial stories, and brand commissions.',
            ),
          ),
          'tier3-name': text(''),
          'tier3-price': text(''),
          'tier3-details': text(''),
          note: text(
            copy(
              '可根据拍摄城市与交付周期调整具体方案。',
              'Rates and deliverables vary by location and scope.',
            ),
          ),
        }),
        block(paper, 'folio-contact', {
          heading: text(copy('联系与预约', 'Get in touch')),
          note: text(
            copy(
              '欢迎通过下方邮箱、电话或外部主页联系合作与约拍。',
              'Reach out via email, phone, or external links below for commissions and inquiries.',
            ),
          ),
          links: { type: 'links', entries: [] },
          qrcode: { type: 'assets', assetIds: [] },
          'qrcode-caption': text(''),
        }),
      ],
    },
  });
  for (const addresses of Object.values(project.addresses))
    addresses[aboutPageId] = 'about-contact';
  project.navigation.push({ pageId: aboutPageId, label: {}, order: topics.length });

  pages.push({
    ...home,
    id: newId(),
    kind: 'detail-preset',
    title: copy('作品详情', 'Work detail'),
    order: topics.length + 2,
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
