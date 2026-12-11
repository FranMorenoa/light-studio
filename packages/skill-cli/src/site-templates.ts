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
const swissEditorial: StyleFamilyReference = {
  id: 'swiss-editorial',
  version: '1.0.0',
  digest: '1c678a6caa813a85b9aee9224b8eb871a740e90ce80d3c5121d794f0ae8a64e7',
};
const softMinimal: StyleFamilyReference = {
  id: 'soft-minimal',
  version: '1.0.0',
  digest: 'f216c3695c689874047a198f684d57e85000c9b306d5106236c3945d97c830c9',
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
  {
    id: 'swiss-editorial-portfolio',
    category: 'editorial',
    assemble: swissEditorialPortfolio,
  },
  { id: 'soft-minimal-gallery', category: 'minimal', assemble: softMinimalGallery },
  { id: 'darkroom-narrative', category: 'narrative', assemble: darkroomNarrative },
  {
    id: 'swiss-exhibition-chronicle',
    category: 'exhibition',
    assemble: swissExhibitionChronicle,
  },
  {
    id: 'soft-minimal-monograph',
    category: 'monograph',
    assemble: softMinimalMonograph,
  },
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

function makeBlockHelper(
  locale: string,
  newId: () => string,
  family: StyleFamilyReference,
): {
  readonly copy: (zh: string, en: string) => string;
  readonly text: (value: string) => Binding;
  readonly block: (
    blockId: string,
    bindings: DesignBlockInstance['bindings'],
    surface?: DesignBlockInstance['surface'],
  ) => DesignBlockInstance;
} {
  const chinese = locale.toLowerCase().startsWith('zh');
  const copy = (zh: string, en: string): string => (chinese ? zh : en);
  const text = (value: string): Binding => ({ type: 'text', value: { [locale]: value } });
  const block = (
    blockId: string,
    bindings: DesignBlockInstance['bindings'],
    surface?: DesignBlockInstance['surface'],
  ): DesignBlockInstance => ({
    source: 'design',
    instanceId: newId(),
    family,
    blockId,
    blockVersion: '1.0.0',
    variantId: 'default',
    params: {},
    bindings,
    ...(surface === undefined ? {} : { surface }),
  });
  return { copy, text, block };
}

function swissEditorialPortfolio(
  project: ProjectV2,
  home: PageV2,
  newId: () => string,
): SiteSkeleton {
  const locale = project.site.sourceLocale;
  const { copy, text, block } = makeBlockHelper(locale, newId, swissEditorial);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const galleryIds: string[] = [];
  const topics = [
    { title: copy('街头纪实', 'Street'), address: 'street' },
    { title: copy('建筑与光', 'Architecture'), address: 'architecture' },
  ];

  for (const [order, { title, address }] of topics.entries()) {
    const collectionId = newId();
    const pageId = newId();
    galleryIds.push(pageId);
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
          block('wf-justified', {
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
    for (const addresses of Object.values(project.addresses)) addresses[pageId] = address;
    project.navigation.push({ pageId, label: {}, order });
  }

  const aboutPageId = newId();
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy('关于与联络', 'About & Contact'),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block('about-artist-monograph', {
          kicker: text(copy('关于', 'About')),
          heading: text(copy('关于摄影师', 'About the Photographer')),
          subtitle: text(
            copy(
              '独立摄影师 · 纪实与视觉研究',
              'Independent photographer · Documentary & visual study',
            ),
          ),
          statement: text(
            copy(
              '专注于城市肌理、建筑光线与长期时间跨度的影像档案，可在编辑器预览中直接点击修订文字。',
              'Focused on urban textures, architectural light, and long-horizon archives. Click copy in the editor to revise.',
            ),
          ),
          chronicle: text(
            copy(
              '常驻城市：\n主要媒介：\n合作出版：',
              'Based in:\nPrimary medium:\nSelected publications:',
            ),
          ),
          portrait: { type: 'assets', assetIds: [] },
          actions: { type: 'links', entries: [] },
        }),
        block('about-contact-hub-card', {
          kicker: text(copy('联络', 'Contact')),
          heading: text(copy('委托与联络', 'Inquiries & Commissions')),
          note: text(
            copy(
              '欢迎通过下方方式联系展览借调、出版授权或商业委托拍摄。',
              'Reach out below for exhibition loans, licensing, or commissioned assignments.',
            ),
          ),
          'qr-caption': text(''),
          channels: { type: 'links', entries: [] },
          qrcodes: { type: 'assets', assetIds: [] },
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
    title: copy('档案详情', 'Archive detail'),
    order: topics.length + 2,
    layout: {
      ...home.layout,
      blocks: [
        block('det-archive-dossier', {
          work: { type: 'current-work', fields: ['title', 'text', 'members'] },
          note: text(''),
        }),
      ],
    },
  });

  const firstGalleryId = galleryIds[0];
  const chapterEntries = topics.map((topic, index) => ({
    label: { [locale]: topic.title },
    target: { type: 'page' as const, pageId: galleryIds[index]! },
  }));
  const homeBlocks: DesignBlockInstance[] = [
    block('hero-atelier-veil', {
      kicker: text(copy('精选档案', 'Selected Works')),
      title: text(project.site.name),
      subtitle: text(
        copy(
          '瑞士编辑部网格秩序与高反差排版 · 摄影作品集',
          'Swiss editorial grid discipline & high-contrast typography · Portfolio',
        ),
      ),
      featured: { type: 'works', workIds: [] },
      actions: {
        type: 'links',
        entries:
          firstGalleryId === undefined
            ? []
            : [
                {
                  label: { [locale]: copy('浏览展列', 'View gallery') },
                  role: 'primary',
                  target: { type: 'page', pageId: firstGalleryId },
                },
              ],
      },
    }),
    block('curatorial-chapter-index', {
      chapters: { type: 'links', entries: chapterEntries },
      previews: { type: 'works', workIds: [] },
    }),
    block('text-exhibition-statement', {
      kicker: text(copy('策展前言', 'Statement')),
      title: text(copy('观看的秩序', 'Order of Seeing')),
      subtitle: text(''),
      body: text(
        copy(
          '本站装配瑞士编辑部样式族，导入作品后可直接归入对应专题页面并自动同步首页目录。',
          'Configured with the Swiss Editorial style family. Import works to populate collections and chapter navigation.',
        ),
      ),
      meta: text(''),
    }),
    block('fn-colophon-spec-note', {
      kicker: text(copy('站点索引', 'Colophon')),
      title: text(project.site.name),
      body: text(
        copy(
          '全站保留原生无裁切比例与结构化编目。',
          'Built with uncropped plates and archival structure.',
        ),
      ),
      'spec-stamp': text(''),
    }),
  ];

  return {
    project: {
      ...project,
      site: {
        ...project.site,
        styleFamily: swissEditorial,
        theme: {
          palette: 'paper',
          fontPair: 'serif-editorial',
          radiusTier: 'sharp',
          buttonKit: 'minimal-rail',
          scalePreset: 'standard',
        },
      },
    },
    pages: [{ ...home, layout: { ...home.layout, blocks: homeBlocks } }, ...pages],
    collections,
  };
}

function softMinimalGallery(project: ProjectV2, home: PageV2, newId: () => string): SiteSkeleton {
  const locale = project.site.sourceLocale;
  const { copy, text, block } = makeBlockHelper(locale, newId, softMinimal);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const galleryIds: string[] = [];
  const topics = [
    { title: copy('静物画廊', 'Stillness'), address: 'stillness' },
    { title: copy('空间切片', 'Spaces'), address: 'spaces' },
  ];

  for (const [order, { title, address }] of topics.entries()) {
    const collectionId = newId();
    const pageId = newId();
    galleryIds.push(pageId);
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
          block('sm-wf-justified', {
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
    for (const addresses of Object.values(project.addresses)) addresses[pageId] = address;
    project.navigation.push({ pageId, label: {}, order });
  }

  const aboutPageId = newId();
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy('自述与联系', 'About & Contact'),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block('sm-about-statement', {
          title: text(copy('创作陈述', 'Statement')),
          subtitle: text(
            copy('克制、留白与原比例呈现', 'Restraint, space, and uncropped fidelity'),
          ),
          statement: text(
            copy(
              '每张照片在画廊中保持原始画幅，不被裁切与多余装饰遮盖，以呼吸感形成安静阅读节奏。',
              'Every photograph retains its native aspect ratio in calm gallery whitespace.',
            ),
          ),
          notes: text(''),
          cta: { type: 'links', entries: [] },
        }),
        block('sm-about-profile', {
          avatar: { type: 'assets', assetIds: [] },
          name: text(project.site.author),
          role: text(copy('摄影师 · 视觉创作者', 'Photographer & Visual Artist')),
          bio: text(
            copy(
              '用柔和自然光记录日常瞬间的长期视觉笔记，可在工作台中随时替换文字与肖像。',
              'Quiet visual notes photographed in natural light. Update bio and portrait anytime in Studio.',
            ),
          ),
          notes: text(copy('常驻城市：\n出版与展览：', 'Based in:\nExhibitions & books:')),
          cta: { type: 'links', entries: [] },
        }),
        block('sm-about-contact', {
          title: text(copy('联系与合作', 'Contact & Commissions')),
          intro: text(
            copy(
              '欢迎通过邮件或社媒渠道联系收藏、约拍与合作项目。',
              'Available for print editions, editorial assignments, and commissions.',
            ),
          ),
          details: text(copy('邮箱：\n工作室地址：', 'Email:\nStudio:')),
          qr: { type: 'assets', assetIds: [] },
          cta: { type: 'links', entries: [] },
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
    title: copy('检视详情', 'Inspection detail'),
    order: topics.length + 2,
    layout: {
      ...home.layout,
      blocks: [
        block('sm-detail-inspect', {
          work: { type: 'current-work', fields: ['title', 'text', 'members'] },
        }),
      ],
    },
  });

  const firstGalleryId = galleryIds[0];
  const homeBlocks: DesignBlockInstance[] = [
    block('sm-open-stage', {
      heading: text(project.site.name),
      subtitle: text(
        copy(
          '柔弧极简留白与无裁切影像画廊',
          'Soft minimal whitespace & uncropped photography gallery',
        ),
      ),
      meta: text(''),
      works: { type: 'works', workIds: [] },
      cta: {
        type: 'links',
        entries:
          firstGalleryId === undefined
            ? []
            : [
                {
                  label: { [locale]: copy('进入画廊', 'Enter gallery') },
                  target: { type: 'page', pageId: firstGalleryId },
                },
              ],
      },
    }),
    block('sm-pure-triptych', {
      works: { type: 'works', workIds: [] },
    }),
    block('sm-cur-directory', {
      intro: text(
        copy(
          '按专题浏览摄影作品系列，并在右侧工作台随时调整主题纸色与排版比例。',
          'Explore curated series below and adjust paper palette or proportions anytime in Studio.',
        ),
      ),
      works: { type: 'works', workIds: [] },
    }),
  ];

  return {
    project: {
      ...project,
      site: {
        ...project.site,
        styleFamily: softMinimal,
        theme: {
          palette: 'pure',
          fontPair: 'sans-modern',
          radiusTier: 'soft',
          buttonKit: 'editorial-pill',
          scalePreset: 'standard',
        },
      },
    },
    pages: [{ ...home, layout: { ...home.layout, blocks: homeBlocks } }, ...pages],
    collections,
  };
}

function darkroomNarrative(project: ProjectV2, home: PageV2, newId: () => string): SiteSkeleton {
  const locale = project.site.sourceLocale;
  const { copy, text, block } = makeBlockHelper(locale, newId, swissEditorial);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const collectionIds: string[] = [];
  const galleryIds: string[] = [];
  const topics = [
    { title: copy('长夜叙事', 'Nocturnes'), address: 'nocturnes' },
    { title: copy('银盐暗房', 'Darkroom'), address: 'darkroom' },
  ];

  for (const [order, { title, address }] of topics.entries()) {
    const collectionId = newId();
    const pageId = newId();
    collectionIds.push(collectionId);
    galleryIds.push(pageId);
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
          block(
            'wf-cinema-rhythms',
            {
              works: {
                type: 'collection',
                collectionId,
                includeDescendants: false,
                selection: 'all',
              },
            },
            { tone: 'darkroom', scrollTransition: 'curtain-reveal' },
          ),
        ],
      },
    });
    for (const addresses of Object.values(project.addresses)) addresses[pageId] = address;
    project.navigation.push({ pageId, label: {}, order });
  }

  const aboutPageId = newId();
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy('暗房自述与联系', 'About & Darkroom Notes'),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block(
          'about-artist-monograph',
          {
            kicker: text(copy('暗房手记', 'Monograph')),
            heading: text(copy('关于作者', 'About the Artist')),
            subtitle: text(
              copy('暗房叙事 · 长卷系列摄影', 'Darkroom narrative · Sequential monographs'),
            ),
            statement: text(
              copy(
                '在暗房弱光下将时间凝成连续影像叙事，保持阴影层次与文字旁白的同步节奏。',
                'Sequencing shadows and visual essays from darkroom contact sheets into long-form web narratives.',
              ),
            ),
            chronicle: text(
              copy('创作媒介：\n暗房工艺：\n展览与出版：', 'Medium:\nProcess:\nExhibitions:'),
            ),
            portrait: { type: 'assets', assetIds: [] },
            actions: { type: 'links', entries: [] },
          },
          { tone: 'darkroom' },
        ),
        block(
          'about-contact-hub-card',
          {
            kicker: text(copy('联系', 'Contact')),
            heading: text(copy('收藏与授权联络', 'Editions & Inquiries')),
            note: text(
              copy(
                '手工银盐印相收藏或叙事出版合作请联系下方方式。',
                'Get in touch for silver gelatin editions or editorial narrative collaborations.',
              ),
            ),
            'qr-caption': text(''),
            channels: { type: 'links', entries: [] },
            qrcodes: { type: 'assets', assetIds: [] },
          },
          { tone: 'darkroom' },
        ),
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
    title: copy('暗房剧场详情', 'Darkroom theater detail'),
    order: topics.length + 2,
    layout: {
      ...home.layout,
      blocks: [
        block(
          'det-darkroom-theater',
          {
            work: { type: 'current-work', fields: ['title', 'text', 'members'] },
            note: text(''),
          },
          { tone: 'darkroom' },
        ),
      ],
    },
  });

  const firstGalleryId = galleryIds[0];
  const primaryCollectionId = collectionIds[0]!;
  const chapterEntries = topics.map((topic, index) => ({
    label: { [locale]: topic.title },
    target: { type: 'page' as const, pageId: galleryIds[index]! },
  }));
  const homeBlocks: DesignBlockInstance[] = [
    block(
      'hero-letterbox-cinema',
      {
        kicker: text(copy('暗房叙事系列', 'Darkroom Narrative')),
        title: text(project.site.name),
        subtitle: text(
          copy(
            '黑金暗房调性与宽银幕叙事序列',
            'Darkroom palette with widescreen sequential storytelling',
          ),
        ),
        meta: text(''),
        featured: { type: 'works', workIds: [] },
        cta: {
          type: 'links',
          entries:
            firstGalleryId === undefined
              ? []
              : [
                  {
                    label: { [locale]: copy('展开影像长卷', 'Enter sequence') },
                    role: 'primary',
                    target: { type: 'page', pageId: firstGalleryId },
                  },
                ],
        },
      },
      { tone: 'darkroom' },
    ),
    block(
      'scroll-sticky-prose-photo-beats',
      {
        essay: text(
          copy(
            '左侧叙事文字随视口停驻，右侧系列组图随滚动渐次揭示。为「长夜叙事」合集添加作品后即自动展开多节拍滚动体验。',
            'Sticky editorial prose anchors the left column while photographic beats unfold on scroll. Assign works to Nocturnes to activate the full sequence.',
          ),
        ),
        works: {
          type: 'collection',
          collectionId: primaryCollectionId,
          includeDescendants: false,
          selection: 'all',
        },
      },
      { tone: 'darkroom', scrollTransition: 'curtain-reveal' },
    ),
    block(
      'curatorial-chapter-index',
      {
        chapters: { type: 'links', entries: chapterEntries },
        previews: { type: 'works', workIds: [] },
      },
      { tone: 'darkroom', scrollTransition: 'soft-glow' },
    ),
    block(
      'fn-colophon-spec-note',
      {
        kicker: text(copy('暗房编注', 'Colophon')),
        title: text(project.site.name),
        body: text(
          copy(
            '搭载渐进式滚动转场，在系统开启减少动态效果偏好时自动直接就位。',
            'Equipped with progressive scroll reveal transitions, honoring prefers-reduced-motion automatically.',
          ),
        ),
        'spec-stamp': text(''),
      },
      { tone: 'darkroom' },
    ),
  ];

  return {
    project: {
      ...project,
      site: {
        ...project.site,
        styleFamily: swissEditorial,
        theme: {
          palette: 'darkroom',
          fontPair: 'serif-editorial',
          radiusTier: 'sharp',
          buttonKit: 'curtain-fill',
          scalePreset: 'display',
        },
      },
    },
    pages: [{ ...home, layout: { ...home.layout, blocks: homeBlocks } }, ...pages],
    collections,
  };
}

function swissExhibitionChronicle(
  project: ProjectV2,
  home: PageV2,
  newId: () => string,
): SiteSkeleton {
  const locale = project.site.sourceLocale;
  const { copy, text, block } = makeBlockHelper(locale, newId, swissEditorial);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const galleryIds: string[] = [];
  const collectionIds: string[] = [];
  const topics = [
    { title: copy('空间策展', 'Spatial'), address: 'spatial' },
    { title: copy('编年档案', 'Chronicle'), address: 'chronicle' },
  ];

  for (const [order, { title, address }] of topics.entries()) {
    const collectionId = newId();
    const pageId = newId();
    collectionIds.push(collectionId);
    galleryIds.push(pageId);
    collections.push({
      id: collectionId,
      parentId: null,
      order,
      name: title,
      workIds: [],
      withdrawn: false,
    });
    const blockEntry =
      order === 0
        ? block('spatial-morph-gallery', {
            works: {
              type: 'collection',
              collectionId,
              includeDescendants: false,
              selection: 'all',
            },
          })
        : block('tl-vertical-spine-milestones', {
            'era-label': text(copy('时间脉络', 'Chronology')),
            summary: text(
              copy(
                '按真实拍摄时间呈现影像创作阶段，导入带拍摄日期的作品后自动延展时间节点。',
                'Chronological archive arranged by EXIF capture dates.',
              ),
            ),
            works: {
              type: 'collection',
              collectionId,
              includeDescendants: false,
              selection: 'all',
            },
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
        blocks: [blockEntry],
      },
    });
    for (const addresses of Object.values(project.addresses)) addresses[pageId] = address;
    project.navigation.push({ pageId, label: {}, order });
  }

  const aboutPageId = newId();
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy('画廊名片与访谈', 'Visiting Card & Q&A'),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block('about-studio-visiting-card', {
          kicker: text(copy('画廊名片', 'Studio Card')),
          heading: text(project.site.name),
          bio: text(
            copy(
              '专注于长期专题纪实与空间摄影，可在编辑器中直接替换工作室简介与展览记录。',
              'Long-horizon documentary and spatial photography studio. Edit copy directly in Studio.',
            ),
          ),
          'series-note': text(copy('常驻专题：\n策展方向：', 'Core series:\nCuratorial focus:')),
          'booking-note': text(
            copy('约拍与借展合作请通过下方方式联络。', 'Contact below for loans or commissions.'),
          ),
          qrcodes: { type: 'assets', assetIds: [] },
          actions: { type: 'links', entries: [] },
        }),
        block('about-interview-qa', {
          kicker: text(copy('对话', 'Q&A')),
          heading: text(copy('创作问答', 'Studio Dialogue')),
          intro: text(
            copy(
              '关于光线、媒介与编辑方法的几个简短回答。',
              'Notes on light, process, and sequence.',
            ),
          ),
          dialogue: text(
            copy(
              '问：为什么坚持原比例？\n答：保留取景器中的完整空间关系。',
              'Q: Why keep native proportions?\nA: To honor the spatial tension captured in frame.',
            ),
          ),
          plates: { type: 'works', workIds: [] },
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
    title: copy('放大镜检片详情', 'Loupe inspection detail'),
    order: topics.length + 2,
    layout: {
      ...home.layout,
      blocks: [
        block('det-loupe-inspect', {
          work: { type: 'current-work', fields: ['title', 'text', 'members'] },
          note: text(''),
        }),
      ],
    },
  });

  const firstGalleryId = galleryIds[0];
  const homeBlocks: DesignBlockInstance[] = [
    block('hero-cinema-fold', {
      kicker: text(copy('展陈与编年', 'Exhibition & Chronicle')),
      title: text(project.site.name),
      subtitle: text(
        copy(
          '折屏开场、空间长廊与摄影画册跨页 · 瑞士展陈配比',
          'Folded curtain opening, spatial galleries & photobook spread',
        ),
      ),
      meta: text(''),
      featured: { type: 'works', workIds: [] },
      actions: {
        type: 'links',
        entries:
          firstGalleryId === undefined
            ? []
            : [
                {
                  label: { [locale]: copy('进入空间展厅', 'Enter Exhibition') },
                  role: 'primary',
                  target: { type: 'page', pageId: firstGalleryId },
                },
              ],
      },
    }),
    block('photobook-spread', {
      works: {
        type: 'collection',
        collectionId: collectionIds[0]!,
        includeDescendants: false,
        selection: 'all',
      },
    }),
    block('curatorial-chapter-index', {
      chapters: {
        type: 'links',
        entries: topics.map((topic, index) => ({
          label: { [locale]: topic.title },
          target: { type: 'page' as const, pageId: galleryIds[index]! },
        })),
      },
      previews: { type: 'works', workIds: [] },
    }),
  ];

  return {
    project: {
      ...project,
      site: {
        ...project.site,
        styleFamily: swissEditorial,
        theme: {
          palette: 'paper',
          fontPair: 'serif-editorial',
          radiusTier: 'sharp',
          buttonKit: 'curtain-fill',
          scalePreset: 'display',
        },
      },
    },
    pages: [{ ...home, layout: { ...home.layout, blocks: homeBlocks } }, ...pages],
    collections,
  };
}

function softMinimalMonograph(project: ProjectV2, home: PageV2, newId: () => string): SiteSkeleton {
  const locale = project.site.sourceLocale;
  const { copy, text, block } = makeBlockHelper(locale, newId, softMinimal);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const galleryIds: string[] = [];
  const collectionIds: string[] = [];
  const topics = [
    { title: copy('画册章回', 'Monograph'), address: 'monograph' },
    { title: copy('纯图序列', 'Sequence'), address: 'sequence' },
  ];

  for (const [order, { title, address }] of topics.entries()) {
    const collectionId = newId();
    const pageId = newId();
    collectionIds.push(collectionId);
    galleryIds.push(pageId);
    collections.push({
      id: collectionId,
      parentId: null,
      order,
      name: title,
      workIds: [],
      withdrawn: false,
    });
    const blockEntry =
      order === 0
        ? block('sm-book-03', {
            preface: text(
              copy(
                '布面收藏函套式画册页面，向对应合集添加作品后自动平展全套跨页。',
                'Slipcase monograph spread calibrated for uncropped paper sequences.',
              ),
            ),
            works: {
              type: 'collection',
              collectionId,
              includeDescendants: false,
              selection: 'all',
            },
          })
        : block('sm-pure-02', {
            works: {
              type: 'collection',
              collectionId,
              includeDescendants: false,
              selection: 'all',
            },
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
        blocks: [blockEntry],
      },
    });
    for (const addresses of Object.values(project.addresses)) addresses[pageId] = address;
    project.navigation.push({ pageId, label: {}, order });
  }

  const aboutPageId = newId();
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy('版记与联络', 'Colophon & Contact'),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block('sm-about-w4-01', {
          heading: text(project.site.author),
          statement: text(
            copy(
              '用暖白纸面留白与原片呼吸节奏编辑线上影书，所有版权与出版说明均可在此处自由增删。',
              'Editing uncropped paper monographs with calm spacing and tactile restraint.',
            ),
          ),
          details: text(copy('印刷与装帧：\n常驻工作地：', 'Print & binding:\nStudio location:')),
          portrait: { type: 'assets', assetIds: [] },
          cta: { type: 'links', entries: [] },
        }),
        block('sm-about-contact', {
          title: text(copy('藏书与合作联系', 'Editions & Commissions')),
          intro: text(
            copy(
              '如需典藏手工画册、借展或约拍合作，欢迎通过下方联络渠道沟通。',
              'Reach out below for archival prints, book inquiries, or commissions.',
            ),
          ),
          details: text(copy('联系邮箱：\n个人主页：', 'Email:\nWebsite:')),
          qr: { type: 'assets', assetIds: [] },
          cta: { type: 'links', entries: [] },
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
    title: copy('光桌细节详情', 'Light-table loupe detail'),
    order: topics.length + 2,
    layout: {
      ...home.layout,
      blocks: [
        block('sm-detail-08', {
          work: { type: 'current-work', fields: ['title', 'text', 'members'] },
        }),
      ],
    },
  });

  const firstGalleryId = galleryIds[0];
  const homeBlocks: DesignBlockInstance[] = [
    block('sm-open-w3-01', {
      heading: text(project.site.name),
      subtitle: text(
        copy(
          '柔弧极简画册版 · 照片即导航大幕',
          'Soft Minimal Monograph · Full-frame photographic entry',
        ),
      ),
      meta: text(''),
      works: { type: 'works', workIds: [] },
      cta: {
        type: 'links',
        entries:
          firstGalleryId === undefined
            ? []
            : [
                {
                  label: { [locale]: copy('翻阅画册', 'Open Monograph') },
                  target: { type: 'page', pageId: firstGalleryId },
                },
              ],
      },
    }),
    block('sm-pure-08', {
      works: { type: 'works', workIds: [] },
    }),
    block('sm-spa-01', {
      works: {
        type: 'collection',
        collectionId: collectionIds[0]!,
        includeDescendants: false,
        selection: 'all',
      },
    }),
  ];

  return {
    project: {
      ...project,
      site: {
        ...project.site,
        styleFamily: softMinimal,
        theme: {
          palette: 'paper',
          fontPair: 'serif-editorial',
          radiusTier: 'soft',
          buttonKit: 'editorial-pill',
          scalePreset: 'standard',
        },
      },
    },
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
