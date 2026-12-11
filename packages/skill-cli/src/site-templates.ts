import type {
  Binding,
  Collection,
  DesignBlockInstance,
  PageV2,
  ProjectV2,
  StyleFamilyReference,
} from '@psb/core-schema';
import { resolveLocale, type Locale } from '@psb/i18n';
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
  digest: '8cca5573b36f854b1ae659650cd114e5a2c531c43711bb08f78c4ed02e467049',
};
const softMinimal: StyleFamilyReference = {
  id: 'soft-minimal',
  version: '1.0.0',
  digest: '43f2d28101c07b633616fe8a54abfababd4a3a9a427df0b29154798e236f6ec7',
};

export type LocalizedRecipeText = Readonly<Record<Locale, string>>;

interface SiteSkeleton {
  readonly project: ProjectV2;
  readonly pages: readonly PageV2[];
  readonly collections: readonly Collection[];
}

export interface SiteTemplateMetadata {
  readonly id: string;
  readonly category: string;
  readonly name: LocalizedRecipeText;
  readonly description: LocalizedRecipeText;
}

interface SiteTemplate extends SiteTemplateMetadata {
  assemble(project: ProjectV2, home: PageV2, newId: () => string): SiteSkeleton;
}

const recipes: readonly SiteTemplate[] = [
  {
    id: 'photography-portfolio',
    category: 'editorial',
    name: {
      'zh-CN': '摄影作品集',
      'zh-TW': '攝影作品集',
      en: 'Photography Portfolio',
      ja: '写真ポートフォリオ',
    },
    description: {
      'zh-CN': '含首页、展列、关于与联系',
      'zh-TW': '含首頁、展列、關於與聯絡',
      en: 'Home, gallery, about & contact pages',
      ja: 'ホーム・ギャラリー・プロフィール・連絡先付き',
    },
    assemble: photographyPortfolio,
  },
  {
    id: 'swiss-editorial-portfolio',
    category: 'editorial',
    name: {
      'zh-CN': '瑞士编排画册',
      'zh-TW': '瑞士編排畫冊',
      en: 'Swiss Editorial Folio',
      ja: 'スイス編集写真集',
    },
    description: {
      'zh-CN': '纸白细线分栏 · 刊物目录与双拼对照',
      'zh-TW': '紙白細線分欄 · 刊物目錄與雙拼對照',
      en: 'Paper-white rules · Catalog & paired plates',
      ja: '紙白の罫線レイアウト · カタログと見開き比較',
    },
    assemble: swissEditorialPortfolio,
  },
  {
    id: 'soft-minimal-gallery',
    category: 'minimal',
    name: {
      'zh-CN': '柔弧极简画廊',
      'zh-TW': '柔弧極簡藝廊',
      en: 'Soft Minimal Gallery',
      ja: 'ソフトミニマルギャラリー',
    },
    description: {
      'zh-CN': '暖白大片留白 · 静物画廊与原片细节',
      'zh-TW': '暖白大片留白 · 靜物藝廊與原片細節',
      en: 'Warm whitespace · Still-life & detail view',
      ja: '温かみのある余白 · 静物ギャラリーと原板詳細',
    },
    assemble: softMinimalGallery,
  },
  {
    id: 'darkroom-narrative',
    category: 'narrative',
    name: {
      'zh-CN': '暗房叙事胶片',
      'zh-TW': '暗房敘事底片',
      en: 'Darkroom Narrative',
      ja: '暗室フィルムストーリー',
    },
    description: {
      'zh-CN': '深墨暗房影调 · 滚屏叙事与检片剧场',
      'zh-TW': '深墨暗房影調 · 捲動敘事與檢片劇場',
      en: 'Deep charcoal film · Story & light-table',
      ja: '深墨トーン · スクロール物語とライトテーブル',
    },
    assemble: darkroomNarrative,
  },
  {
    id: 'swiss-exhibition-chronicle',
    category: 'exhibition',
    name: {
      'zh-CN': '瑞士展陈编年',
      'zh-TW': '瑞士展陳編年',
      en: 'Swiss Exhibition Chronicle',
      ja: 'スイス展示クロニクル',
    },
    description: {
      'zh-CN': '折屏巨幕开场 · 空间长廊与时间轴',
      'zh-TW': '折屏巨幕開場 · 空間長廊與時間軸',
      en: 'Split fold cover · Corridor & timeline',
      ja: '見開き大画面カバー · 展示回廊とタイムライン',
    },
    assemble: swissExhibitionChronicle,
  },
  {
    id: 'soft-minimal-monograph',
    category: 'monograph',
    name: {
      'zh-CN': '柔弧藏书画册',
      'zh-TW': '柔弧藏書畫冊',
      en: 'Soft Minimal Monograph',
      ja: 'ソフトミニマルモノグラフ',
    },
    description: {
      'zh-CN': '大幕导览入口 · 藏书函套与光桌看片',
      'zh-TW': '大幕導覽入口 · 藏書函套與光桌看片',
      en: 'Grand curtain · Slipcase & light table',
      ja: '大幕イントロ · 帙入り画集とライトテーブル',
    },
    assemble: softMinimalMonograph,
  },
];

export const SITE_TEMPLATE_RECIPES: readonly SiteTemplateMetadata[] = recipes.map(
  ({ id, category, name, description }) => ({
    id,
    category,
    name,
    description,
  }),
);

function makeSiteTextHelpers(project: ProjectV2): {
  readonly copy: (table: LocalizedRecipeText) => string;
  readonly localizedRecord: (table: LocalizedRecipeText) => Record<string, string>;
  readonly text: (value: LocalizedRecipeText | string) => Binding;
} {
  const locale = project.site.sourceLocale;
  const resolvedSource = resolveLocale(locale, 'en');
  const targetLocales = Array.from(new Set([locale, ...project.site.locales]));
  const copy = (table: LocalizedRecipeText): string => table[resolvedSource];
  const localizedRecord = (table: LocalizedRecipeText): Record<string, string> => {
    const out: Record<string, string> = {};
    for (const loc of targetLocales) {
      out[loc] = table[resolveLocale(loc, resolvedSource)];
    }
    return out;
  };
  const text = (value: LocalizedRecipeText | string): Binding => ({
    type: 'text',
    value: typeof value === 'string' ? { [locale]: value } : localizedRecord(value),
  });
  return { copy, localizedRecord, text };
}

function photographyPortfolio(project: ProjectV2, home: PageV2, newId: () => string): SiteSkeleton {
  const { copy, localizedRecord, text } = makeSiteTextHelpers(project);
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
  const topics: readonly { readonly titleMap: LocalizedRecipeText; readonly address: string }[] = [
    {
      titleMap: { 'zh-CN': '街头', 'zh-TW': '街頭', en: 'Street', ja: 'ストリート' },
      address: 'street',
    },
    {
      titleMap: { 'zh-CN': '风光', 'zh-TW': '風景', en: 'Landscape', ja: '風景' },
      address: 'landscape',
    },
  ];
  const homeBlocks: DesignBlockInstance[] = [
    block(paper, 'folio-intro', {
      headline: text({
        'zh-CN': '摄影作品集',
        'zh-TW': '攝影作品集',
        en: 'Photography portfolio',
        ja: '写真ポートフォリオ',
      }),
      caption: text(''),
    }),
  ];
  for (const [order, { titleMap, address }] of topics.entries()) {
    const title = copy(titleMap);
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
    project.navigation.push({ pageId, label: localizedRecord(titleMap), order });
  }
  const aboutPageId = newId();
  const aboutTitleMap: LocalizedRecipeText = {
    'zh-CN': '关于与联系',
    'zh-TW': '關於與聯絡',
    en: 'About & Contact',
    ja: 'プロフィール・連絡先',
  };
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy(aboutTitleMap),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block(paper, 'folio-author', {
          avatar: { type: 'assets', assetIds: [] },
          heading: text({
            'zh-CN': '关于作者',
            'zh-TW': '關於作者',
            en: 'About the photographer',
            ja: 'フォトグラファーについて',
          }),
          subtitle: text({
            'zh-CN': '独立摄影师 · 纪实与人像',
            'zh-TW': '獨立攝影師 · 紀實與人像',
            en: 'Independent photographer · Documentary & portrait',
            ja: 'インディペンデント写真家 · ドキュメンタリー・ポートレート',
          }),
          bio: text({
            'zh-CN':
              '在这里写一段个人简介、拍摄方向与创作经历。可以在页面编辑器预览里直接点击这段文字修改。',
            'zh-TW':
              '在這裡寫一段個人簡介、拍攝方向與創作經歷。可在頁面編輯器預覽中直接點選這段文字修改。',
            en: 'Write a short biography, photographic focus, and background here. Click any text in the preview to edit.',
            ja: 'プロフィールや撮影テーマ、制作経歴をここに記載します。ページ編集のプレビュー上で文章をクリックして直接編集できます。',
          }),
          highlights: text({
            'zh-CN': '常驻城市：\n常用器材：',
            'zh-TW': '常駐城市：\n常用器材：',
            en: 'Based in:\nPrimary gear:',
            ja: '活動拠点：\n主な使用機材：',
          }),
        }),
        block(paper, 'folio-pricing', {
          heading: text({
            'zh-CN': '拍摄服务与报价',
            'zh-TW': '拍攝服務與報價',
            en: 'Services & pricing',
            ja: '撮影プラン・料金',
          }),
          summary: text({
            'zh-CN': '以下为可编辑的服务档位示例，未填写的第三档不会在网站上显示。',
            'zh-TW': '以下為可編輯的服務方案範例，未填寫的第三方案不會在網站上顯示。',
            en: 'Editable service tiers below. Any empty tier is automatically omitted on the site.',
            ja: '編集可能なプラン例です。未入力の3つ目のプランは公開サイトに表示されません。',
          }),
          'tier1-name': text({
            'zh-CN': '个人肖像 / 约拍',
            'zh-TW': '個人肖像 / 預約拍攝',
            en: 'Portrait session',
            ja: 'ポートレート撮影',
          }),
          'tier1-price': text({
            'zh-CN': '面议 / 档期预约',
            'zh-TW': '面議 / 檔期預約',
            en: 'By inquiry',
            ja: '要相談・日程調整',
          }),
          'tier1-details': text({
            'zh-CN': '包含沟通定位、约 2 小时拍摄与精选成片交付。',
            'zh-TW': '包含事前溝通、約 2 小時拍攝與精選成品交付。',
            en: 'Includes consultation, ~2h shoot, and curated final selects.',
            ja: '事前打ち合わせ・約2時間の撮影・セレクト納品を含みます。',
          }),
          'tier2-name': text({
            'zh-CN': '活动 / 商业项目记录',
            'zh-TW': '活動 / 商業專案紀錄',
            en: 'Editorial & event coverage',
            ja: 'イベント・コマーシャル撮影',
          }),
          'tier2-price': text({
            'zh-CN': '按天或项目报价',
            'zh-TW': '依天數或專案報價',
            en: 'Per day or project',
            ja: '日額または案件ごとの見積り',
          }),
          'tier2-details': text({
            'zh-CN': '适合展览开幕、品牌视觉与专题报道拍摄。',
            'zh-TW': '適合展覽開幕、品牌視覺與專題報導拍攝。',
            en: 'Tailored for exhibitions, editorial stories, and brand commissions.',
            ja: '展示会の記録やブランドビジュアル、取材記事の撮影に適しています。',
          }),
          'tier3-name': text(''),
          'tier3-price': text(''),
          'tier3-details': text(''),
          note: text({
            'zh-CN': '可根据拍摄城市与交付周期调整具体方案。',
            'zh-TW': '可依拍攝城市與交付時程調整具體方案。',
            en: 'Rates and deliverables vary by location and scope.',
            ja: '撮影地や納期に応じてプラン内容を調整いたします。',
          }),
        }),
        block(paper, 'folio-contact', {
          heading: text({
            'zh-CN': '联系与预约',
            'zh-TW': '聯絡與預約',
            en: 'Get in touch',
            ja: 'お問い合わせ・撮影依頼',
          }),
          note: text({
            'zh-CN': '欢迎通过下方邮箱、电话或外部主页联系合作与约拍。',
            'zh-TW': '歡迎透過下方電子信箱、電話或外部連結聯絡合作與預約拍攝。',
            en: 'Reach out via email, phone, or external links below for commissions and inquiries.',
            ja: '撮影のご依頼や展示のご相談は、下記のメールやリンクよりお気軽にお問い合わせください。',
          }),
          links: { type: 'links', entries: [] },
          qrcode: { type: 'assets', assetIds: [] },
          'qrcode-caption': text(''),
        }),
      ],
    },
  });
  for (const addresses of Object.values(project.addresses))
    addresses[aboutPageId] = 'about-contact';
  project.navigation.push({
    pageId: aboutPageId,
    label: localizedRecord(aboutTitleMap),
    order: topics.length,
  });

  pages.push({
    ...home,
    id: newId(),
    kind: 'detail-preset',
    title: copy({
      'zh-CN': '作品详情',
      'zh-TW': '作品詳情',
      en: 'Work detail',
      ja: '作品詳細',
    }),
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
  project: ProjectV2,
  newId: () => string,
  family: StyleFamilyReference,
): {
  readonly copy: (table: LocalizedRecipeText) => string;
  readonly localizedRecord: (table: LocalizedRecipeText) => Record<string, string>;
  readonly text: (value: LocalizedRecipeText | string) => Binding;
  readonly block: (
    blockId: string,
    bindings: DesignBlockInstance['bindings'],
    surface?: DesignBlockInstance['surface'],
  ) => DesignBlockInstance;
} {
  const { copy, localizedRecord, text } = makeSiteTextHelpers(project);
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
  return { copy, localizedRecord, text, block };
}

function swissEditorialPortfolio(
  project: ProjectV2,
  home: PageV2,
  newId: () => string,
): SiteSkeleton {
  const { copy, localizedRecord, text, block } = makeBlockHelper(project, newId, swissEditorial);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const galleryIds: string[] = [];
  const topics: readonly { readonly titleMap: LocalizedRecipeText; readonly address: string }[] = [
    {
      titleMap: { 'zh-CN': '街头纪实', 'zh-TW': '街頭紀實', en: 'Street', ja: 'ストリート' },
      address: 'street',
    },
    {
      titleMap: { 'zh-CN': '建筑与光', 'zh-TW': '建築與光', en: 'Architecture', ja: '建築と光' },
      address: 'architecture',
    },
  ];

  for (const [order, { titleMap, address }] of topics.entries()) {
    const title = copy(titleMap);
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
    project.navigation.push({ pageId, label: localizedRecord(titleMap), order });
  }

  const aboutPageId = newId();
  const aboutTitleMap: LocalizedRecipeText = {
    'zh-CN': '关于与联络',
    'zh-TW': '關於與聯絡',
    en: 'About & Contact',
    ja: 'プロフィール・連絡先',
  };
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy(aboutTitleMap),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block('about-artist-monograph', {
          kicker: text({ 'zh-CN': '关于', 'zh-TW': '關於', en: 'About', ja: 'プロフィール' }),
          heading: text({
            'zh-CN': '关于摄影师',
            'zh-TW': '關於攝影師',
            en: 'About the Photographer',
            ja: '写真家について',
          }),
          subtitle: text({
            'zh-CN': '独立摄影师 · 纪实与视觉研究',
            'zh-TW': '獨立攝影師 · 紀實與視覺研究',
            en: 'Independent photographer · Documentary & visual study',
            ja: '写真家 · ドキュメンタリーと視覚研究',
          }),
          statement: text({
            'zh-CN':
              '专注于城市肌理、建筑光线与长期时间跨度的影像档案，可在编辑器预览中直接点击修订文字。',
            'zh-TW':
              '專注於城市肌理、建築光線與長期時間跨度的影像檔案，可在編輯器預覽中直接點選修訂文字。',
            en: 'Focused on urban textures, architectural light, and long-horizon archives. Click copy in the editor to revise.',
            ja: '都市の質感、建築の光、長期アーカイブを軸に制作しています。エディターのプレビューから文章を直接書き換えられます。',
          }),
          chronicle: text({
            'zh-CN': '常驻城市：\n主要媒介：\n合作出版：',
            'zh-TW': '常駐城市：\n主要媒材：\n合作出版：',
            en: 'Based in:\nPrimary medium:\nSelected publications:',
            ja: '拠点：\n主な表現媒体：\n出版・掲載実績：',
          }),
          portrait: { type: 'assets', assetIds: [] },
          actions: { type: 'links', entries: [] },
        }),
        block('about-contact-hub-card', {
          kicker: text({ 'zh-CN': '联络', 'zh-TW': '聯絡', en: 'Contact', ja: '連絡先' }),
          heading: text({
            'zh-CN': '委托与联络',
            'zh-TW': '委託與聯絡',
            en: 'Inquiries & Commissions',
            ja: '制作依頼・お問い合わせ',
          }),
          note: text({
            'zh-CN': '欢迎通过下方方式联系展览借调、出版授权或商业委托拍摄。',
            'zh-TW': '歡迎透過下方方式聯絡展覽借展、出版授權或商業委託拍攝。',
            en: 'Reach out below for exhibition loans, licensing, or commissioned assignments.',
            ja: '展示貸出、出版許諾、撮影のご依頼は下記よりご連絡ください。',
          }),
          'qr-caption': text(''),
          channels: { type: 'links', entries: [] },
          qrcodes: { type: 'assets', assetIds: [] },
        }),
      ],
    },
  });
  for (const addresses of Object.values(project.addresses))
    addresses[aboutPageId] = 'about-contact';
  project.navigation.push({
    pageId: aboutPageId,
    label: localizedRecord(aboutTitleMap),
    order: topics.length,
  });

  pages.push({
    ...home,
    id: newId(),
    kind: 'detail-preset',
    title: copy({
      'zh-CN': '档案详情',
      'zh-TW': '檔案詳情',
      en: 'Archive detail',
      ja: 'アーカイブ詳細',
    }),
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
    label: localizedRecord(topic.titleMap),
    target: { type: 'page' as const, pageId: galleryIds[index]! },
  }));
  const homeBlocks: DesignBlockInstance[] = [
    block('hero-atelier-veil', {
      kicker: text({
        'zh-CN': '精选档案',
        'zh-TW': '精選檔案',
        en: 'Selected Works',
        ja: '厳選アーカイブ',
      }),
      title: text(project.site.name),
      subtitle: text({
        'zh-CN': '瑞士编辑部网格秩序与高反差排版 · 摄影作品集',
        'zh-TW': '瑞士編輯部格線秩序與高反差排版 · 攝影作品集',
        en: 'Swiss editorial grid discipline & high-contrast typography · Portfolio',
        ja: 'スイス派グリッド構成と端正なタイポグラフィ · 写真集',
      }),
      featured: { type: 'works', workIds: [] },
      actions: {
        type: 'links',
        entries:
          firstGalleryId === undefined
            ? []
            : [
                {
                  label: localizedRecord({
                    'zh-CN': '浏览展列',
                    'zh-TW': '瀏覽展列',
                    en: 'View gallery',
                    ja: 'ギャラリーを見る',
                  }),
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
      kicker: text({
        'zh-CN': '策展前言',
        'zh-TW': '策展前言',
        en: 'Statement',
        ja: 'ステートメント',
      }),
      title: text({
        'zh-CN': '观看的秩序',
        'zh-TW': '觀看的秩序',
        en: 'Order of Seeing',
        ja: '見ることの秩序',
      }),
      subtitle: text(''),
      body: text({
        'zh-CN': '本站装配瑞士编辑部样式族，导入作品后可直接归入对应专题页面并自动同步首页目录。',
        'zh-TW': '本站裝配瑞士編輯部樣式族，匯入作品後可直接歸入對應專題頁面並自動同步首頁目錄。',
        en: 'Configured with the Swiss Editorial style family. Import works to populate collections and chapter navigation.',
        ja: 'スイス・エディトリアル様式をベースに構成されています。作品を取り込むと各特集ページと目次に自動反映されます。',
      }),
      meta: text(''),
    }),
    block('fn-colophon-spec-note', {
      kicker: text({
        'zh-CN': '站点索引',
        'zh-TW': '站點索引',
        en: 'Colophon',
        ja: '奥付・構成',
      }),
      title: text(project.site.name),
      body: text({
        'zh-CN': '全站保留原生无裁切比例与结构化编目。',
        'zh-TW': '全站保留原始無裁切比例與結構化編目。',
        en: 'Built with uncropped plates and archival structure.',
        ja: 'すべての写真をトリミングなしの原版比率で構造的に編纂しています。',
      }),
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
  const { copy, localizedRecord, text, block } = makeBlockHelper(project, newId, softMinimal);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const galleryIds: string[] = [];
  const topics: readonly { readonly titleMap: LocalizedRecipeText; readonly address: string }[] = [
    {
      titleMap: {
        'zh-CN': '静物画廊',
        'zh-TW': '靜物藝廊',
        en: 'Stillness',
        ja: '静物ギャラリー',
      },
      address: 'stillness',
    },
    {
      titleMap: {
        'zh-CN': '空间切片',
        'zh-TW': '空間切片',
        en: 'Spaces',
        ja: '空間の断片',
      },
      address: 'spaces',
    },
  ];

  for (const [order, { titleMap, address }] of topics.entries()) {
    const title = copy(titleMap);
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
    project.navigation.push({ pageId, label: localizedRecord(titleMap), order });
  }

  const aboutPageId = newId();
  const aboutTitleMap: LocalizedRecipeText = {
    'zh-CN': '自述与联系',
    'zh-TW': '自述與聯絡',
    en: 'About & Contact',
    ja: 'ステートメント・連絡先',
  };
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy(aboutTitleMap),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block('sm-about-statement', {
          title: text({
            'zh-CN': '创作陈述',
            'zh-TW': '創作陳述',
            en: 'Statement',
            ja: '制作ステートメント',
          }),
          subtitle: text({
            'zh-CN': '克制、留白与原比例呈现',
            'zh-TW': '克制、留白與原比例呈現',
            en: 'Restraint, space, and uncropped fidelity',
            ja: '抑制・余白・原版比率による展示',
          }),
          statement: text({
            'zh-CN':
              '每张照片在画廊中保持原始画幅，不被裁切与多余装饰遮盖，以呼吸感形成安静阅读节奏。',
            'zh-TW':
              '每張照片在藝廊中保持原始畫幅，不被裁切與多餘裝飾遮蓋，以呼吸感形成安靜閱讀節奏。',
            en: 'Every photograph retains its native aspect ratio in calm gallery whitespace.',
            ja: 'すべての写真の本来の縦横比を守り、過度な装飾を排した静かな余白のなかで作品を味わえます。',
          }),
          notes: text(''),
          cta: { type: 'links', entries: [] },
        }),
        block('sm-about-profile', {
          avatar: { type: 'assets', assetIds: [] },
          name: text(project.site.author),
          role: text({
            'zh-CN': '摄影师 · 视觉创作者',
            'zh-TW': '攝影師 · 視覺創作者',
            en: 'Photographer & Visual Artist',
            ja: '写真家・ビジュアルアーティスト',
          }),
          bio: text({
            'zh-CN': '用柔和自然光记录日常瞬间的长期视觉笔记，可在工作台中随时替换文字与肖像。',
            'zh-TW': '用柔和自然光記錄日常瞬間的長期視覺筆記，可在工作台中隨時替換文字與肖像。',
            en: 'Quiet visual notes photographed in natural light. Update bio and portrait anytime in Studio.',
            ja: '柔らかな自然光のもとで日常の断片を綴る長期プロジェクト。プロフィール文や肖像はスタジオからいつでも更新できます。',
          }),
          notes: text({
            'zh-CN': '常驻城市：\n出版与展览：',
            'zh-TW': '常駐城市：\n出版與展覽：',
            en: 'Based in:\nExhibitions & books:',
            ja: '活動拠点：\n展示・写真集：',
          }),
          cta: { type: 'links', entries: [] },
        }),
        block('sm-about-contact', {
          title: text({
            'zh-CN': '联系与合作',
            'zh-TW': '聯絡與合作',
            en: 'Contact & Commissions',
            ja: 'お問い合わせ・制作依頼',
          }),
          intro: text({
            'zh-CN': '欢迎通过邮件或社媒渠道联系收藏、约拍与合作项目。',
            'zh-TW': '歡迎透過電子郵件或社群媒體聯絡典藏、約拍與合作專案。',
            en: 'Available for print editions, editorial assignments, and commissions.',
            ja: 'プリント作品のコレクション、撮影依頼、コラボレーションのご相談を承っています。',
          }),
          details: text({
            'zh-CN': '邮箱：\n工作室地址：',
            'zh-TW': '信箱：\n工作室地址：',
            en: 'Email:\nStudio:',
            ja: 'メール：\nスタジオ所在地：',
          }),
          qr: { type: 'assets', assetIds: [] },
          cta: { type: 'links', entries: [] },
        }),
      ],
    },
  });
  for (const addresses of Object.values(project.addresses))
    addresses[aboutPageId] = 'about-contact';
  project.navigation.push({
    pageId: aboutPageId,
    label: localizedRecord(aboutTitleMap),
    order: topics.length,
  });

  pages.push({
    ...home,
    id: newId(),
    kind: 'detail-preset',
    title: copy({
      'zh-CN': '检视详情',
      'zh-TW': '檢視詳情',
      en: 'Inspection detail',
      ja: '詳細ビュー',
    }),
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
      subtitle: text({
        'zh-CN': '柔弧极简留白与无裁切影像画廊',
        'zh-TW': '柔弧極簡留白與無裁切影像藝廊',
        en: 'Soft minimal whitespace & uncropped photography gallery',
        ja: '柔らかな余白とノートリミングの写真ギャラリー',
      }),
      meta: text(''),
      works: { type: 'works', workIds: [] },
      cta: {
        type: 'links',
        entries:
          firstGalleryId === undefined
            ? []
            : [
                {
                  label: localizedRecord({
                    'zh-CN': '进入画廊',
                    'zh-TW': '進入藝廊',
                    en: 'Enter gallery',
                    ja: 'ギャラリーへ',
                  }),
                  target: { type: 'page', pageId: firstGalleryId },
                },
              ],
      },
    }),
    block('sm-pure-triptych', {
      works: { type: 'works', workIds: [] },
    }),
    block('sm-cur-directory', {
      intro: text({
        'zh-CN': '按专题浏览摄影作品系列，并在右侧工作台随时调整主题纸色与排版比例。',
        'zh-TW': '依專題瀏覽攝影作品系列，並在右側工作台隨時調整主題紙色與排版比例。',
        en: 'Explore curated series below and adjust paper palette or proportions anytime in Studio.',
        ja: 'シリーズごとの作品一覧をご覧いただけます。紙面トーンや余白バランスはスタジオから随時変更できます。',
      }),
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
  const { copy, localizedRecord, text, block } = makeBlockHelper(project, newId, swissEditorial);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const collectionIds: string[] = [];
  const galleryIds: string[] = [];
  const topics: readonly { readonly titleMap: LocalizedRecipeText; readonly address: string }[] = [
    {
      titleMap: { 'zh-CN': '长夜叙事', 'zh-TW': '長夜敘事', en: 'Nocturnes', ja: '夜の物語' },
      address: 'nocturnes',
    },
    {
      titleMap: { 'zh-CN': '银盐暗房', 'zh-TW': '銀鹽暗房', en: 'Darkroom', ja: '銀塩暗室' },
      address: 'darkroom',
    },
  ];

  for (const [order, { titleMap, address }] of topics.entries()) {
    const title = copy(titleMap);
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
    project.navigation.push({ pageId, label: localizedRecord(titleMap), order });
  }

  const aboutPageId = newId();
  const aboutTitleMap: LocalizedRecipeText = {
    'zh-CN': '暗房自述与联系',
    'zh-TW': '暗房自述與聯絡',
    en: 'About & Darkroom Notes',
    ja: '暗室ノート・連絡先',
  };
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy(aboutTitleMap),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block(
          'about-artist-monograph',
          {
            kicker: text({
              'zh-CN': '暗房手记',
              'zh-TW': '暗房手記',
              en: 'Monograph',
              ja: '暗室ノート',
            }),
            heading: text({
              'zh-CN': '关于作者',
              'zh-TW': '關於作者',
              en: 'About the Artist',
              ja: '作者について',
            }),
            subtitle: text({
              'zh-CN': '暗房叙事 · 长卷系列摄影',
              'zh-TW': '暗房敘事 · 長卷系列攝影',
              en: 'Darkroom narrative · Sequential monographs',
              ja: '暗室ストーリー · 連続組写真',
            }),
            statement: text({
              'zh-CN': '在暗房弱光下将时间凝成连续影像叙事，保持阴影层次与文字旁白的同步节奏。',
              'zh-TW': '在暗房微光下將時間凝成連續影像敘事，保持陰影層次與文字旁白的同步節奏。',
              en: 'Sequencing shadows and visual essays from darkroom contact sheets into long-form web narratives.',
              ja: '暗室のほのかな光の下で紡ぐ時間の連なり。陰影の階調とテキストの語りが呼応する物語構成です。',
            }),
            chronicle: text({
              'zh-CN': '创作媒介：\n暗房工艺：\n展览与出版：',
              'zh-TW': '創作媒材：\n暗房工藝：\n展覽與出版：',
              en: 'Medium:\nProcess:\nExhibitions:',
              ja: '使用媒体：\n暗室技法：\n展示・刊行：',
            }),
            portrait: { type: 'assets', assetIds: [] },
            actions: { type: 'links', entries: [] },
          },
          { tone: 'darkroom' },
        ),
        block(
          'about-contact-hub-card',
          {
            kicker: text({ 'zh-CN': '联系', 'zh-TW': '聯絡', en: 'Contact', ja: '連絡先' }),
            heading: text({
              'zh-CN': '收藏与授权联络',
              'zh-TW': '典藏與授權聯絡',
              en: 'Editions & Inquiries',
              ja: 'プリント所蔵・お問い合わせ',
            }),
            note: text({
              'zh-CN': '手工银盐印相收藏或叙事出版合作请联系下方方式。',
              'zh-TW': '手工銀鹽放相典藏或敘事出版合作請透過下方方式聯絡。',
              en: 'Get in touch for silver gelatin editions or editorial narrative collaborations.',
              ja: '手焼きゼラチンシルバープリントの所蔵や写真集・企画のご相談は下記よりご連絡ください。',
            }),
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
  project.navigation.push({
    pageId: aboutPageId,
    label: localizedRecord(aboutTitleMap),
    order: topics.length,
  });

  pages.push({
    ...home,
    id: newId(),
    kind: 'detail-preset',
    title: copy({
      'zh-CN': '暗房剧场详情',
      'zh-TW': '暗房劇場詳情',
      en: 'Darkroom theater detail',
      ja: '暗室シアター詳細',
    }),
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
    label: localizedRecord(topic.titleMap),
    target: { type: 'page' as const, pageId: galleryIds[index]! },
  }));
  const homeBlocks: DesignBlockInstance[] = [
    block(
      'hero-letterbox-cinema',
      {
        kicker: text({
          'zh-CN': '暗房叙事系列',
          'zh-TW': '暗房敘事系列',
          en: 'Darkroom Narrative',
          ja: '暗室ナラティブ',
        }),
        title: text(project.site.name),
        subtitle: text({
          'zh-CN': '黑金暗房调性与宽银幕叙事序列',
          'zh-TW': '黑金暗房調性與寬銀幕敘事序列',
          en: 'Darkroom palette with widescreen sequential storytelling',
          ja: '深墨ダークルーム基調とシネマティックな連続組写真',
        }),
        meta: text(''),
        featured: { type: 'works', workIds: [] },
        cta: {
          type: 'links',
          entries:
            firstGalleryId === undefined
              ? []
              : [
                  {
                    label: localizedRecord({
                      'zh-CN': '展开影像长卷',
                      'zh-TW': '展開影像長卷',
                      en: 'Enter sequence',
                      ja: '物語をひらく',
                    }),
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
        essay: text({
          'zh-CN':
            '左侧叙事文字随视口停驻，右侧系列组图随滚动渐次揭示。为「长夜叙事」合集添加作品后即自动展开多节拍滚动体验。',
          'zh-TW':
            '左側敘事文字隨視窗停駐，右側系列組圖隨捲動漸次揭示。為「長夜敘事」合集新增作品後即自動展開多節拍捲動體驗。',
          en: 'Sticky editorial prose anchors the left column while photographic beats unfold on scroll. Assign works to Nocturnes to activate the full sequence.',
          ja: '左側の語りに寄り添いながら、スクロールに合わせて写真が段階的に立ち現れます。「夜の物語」コレクションに作品を追加すると連続シークエンスが展開します。',
        }),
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
        kicker: text({
          'zh-CN': '暗房编注',
          'zh-TW': '暗房編註',
          en: 'Colophon',
          ja: '暗室ノート',
        }),
        title: text(project.site.name),
        body: text({
          'zh-CN': '搭载渐进式滚动转场，在系统开启减少动态效果偏好时自动直接就位。',
          'zh-TW': '搭載漸進式捲動轉場，在系統開啟減少動態效果偏好時自動直接就位。',
          en: 'Equipped with progressive scroll reveal transitions, honoring prefers-reduced-motion automatically.',
          ja: '段階的なスクロール演出を備え、視覚効果の軽減設定（prefers-reduced-motion）にも自動対応します。',
        }),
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
  const { copy, localizedRecord, text, block } = makeBlockHelper(project, newId, swissEditorial);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const galleryIds: string[] = [];
  const collectionIds: string[] = [];
  const topics: readonly { readonly titleMap: LocalizedRecipeText; readonly address: string }[] = [
    {
      titleMap: { 'zh-CN': '空间策展', 'zh-TW': '空間策展', en: 'Spatial', ja: '空間展示' },
      address: 'spatial',
    },
    {
      titleMap: {
        'zh-CN': '编年档案',
        'zh-TW': '編年檔案',
        en: 'Chronicle',
        ja: '年表アーカイブ',
      },
      address: 'chronicle',
    },
  ];

  for (const [order, { titleMap, address }] of topics.entries()) {
    const title = copy(titleMap);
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
            'era-label': text({
              'zh-CN': '时间脉络',
              'zh-TW': '時間脈絡',
              en: 'Chronology',
              ja: '制作年表',
            }),
            summary: text({
              'zh-CN': '按真实拍摄时间呈现影像创作阶段，导入带拍摄日期的作品后自动延展时间节点。',
              'zh-TW': '依實際拍攝時間呈現影像創作階段，匯入含拍攝日期的作品後自動延展時間節點。',
              en: 'Chronological archive arranged by EXIF capture dates.',
              ja: '撮影日時に沿って作品の変遷を辿ります。撮影情報（EXIF）付きの作品を追加すると年表が自動で伸びます。',
            }),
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
    project.navigation.push({ pageId, label: localizedRecord(titleMap), order });
  }

  const aboutPageId = newId();
  const aboutTitleMap: LocalizedRecipeText = {
    'zh-CN': '画廊名片与访谈',
    'zh-TW': '畫廊名片與訪談',
    en: 'Visiting Card & Q&A',
    ja: 'スタジオ名刺・対話',
  };
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy(aboutTitleMap),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block('about-studio-visiting-card', {
          kicker: text({
            'zh-CN': '画廊名片',
            'zh-TW': '畫廊名片',
            en: 'Studio Card',
            ja: 'スタジオカード',
          }),
          heading: text(project.site.name),
          bio: text({
            'zh-CN': '专注于长期专题纪实与空间摄影，可在编辑器中直接替换工作室简介与展览记录。',
            'zh-TW': '專注於長期專題紀實與空間攝影，可在編輯器中直接替換工作室簡介與展覽紀錄。',
            en: 'Long-horizon documentary and spatial photography studio. Edit copy directly in Studio.',
            ja: '長期ドキュメンタリーと空間写真を専門とするスタジオです。紹介文や展示記録はエディターから直接編集できます。',
          }),
          'series-note': text({
            'zh-CN': '常驻专题：\n策展方向：',
            'zh-TW': '常駐專題：\n策展方向：',
            en: 'Core series:\nCuratorial focus:',
            ja: '継続シリーズ：\nキュレーション方針：',
          }),
          'booking-note': text({
            'zh-CN': '约拍与借展合作请通过下方方式联络。',
            'zh-TW': '約拍與借展合作請透過下方方式聯絡。',
            en: 'Contact below for loans or commissions.',
            ja: '展示貸出や撮影のご依頼は下記よりお問い合わせください。',
          }),
          qrcodes: { type: 'assets', assetIds: [] },
          actions: { type: 'links', entries: [] },
        }),
        block('about-interview-qa', {
          kicker: text({ 'zh-CN': '对话', 'zh-TW': '對話', en: 'Q&A', ja: '対話' }),
          heading: text({
            'zh-CN': '创作问答',
            'zh-TW': '創作問答',
            en: 'Studio Dialogue',
            ja: '制作に関するQ&A',
          }),
          intro: text({
            'zh-CN': '关于光线、媒介与编辑方法的几个简短回答。',
            'zh-TW': '關於光線、媒材與編輯方法的幾個簡短回答。',
            en: 'Notes on light, process, and sequence.',
            ja: '光、媒体、編集の視座についての短い覚書。',
          }),
          dialogue: text({
            'zh-CN': '问：为什么坚持原比例？\n答：保留取景器中的完整空间关系。',
            'zh-TW': '問：為什麼堅持原比例？\n答：保留觀景窗中的完整空間關係。',
            en: 'Q: Why keep native proportions?\nA: To honor the spatial tension captured in frame.',
            ja: 'Q：なぜトリミングしないのですか？\nA：ファインダー内で完結した空間の緊張感をそのまま残すためです。',
          }),
          plates: { type: 'works', workIds: [] },
        }),
      ],
    },
  });
  for (const addresses of Object.values(project.addresses))
    addresses[aboutPageId] = 'about-contact';
  project.navigation.push({
    pageId: aboutPageId,
    label: localizedRecord(aboutTitleMap),
    order: topics.length,
  });

  pages.push({
    ...home,
    id: newId(),
    kind: 'detail-preset',
    title: copy({
      'zh-CN': '放大镜检片详情',
      'zh-TW': '放大鏡檢片詳情',
      en: 'Loupe inspection detail',
      ja: 'ルーペ拡大詳細',
    }),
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
      kicker: text({
        'zh-CN': '展陈与编年',
        'zh-TW': '展陳與編年',
        en: 'Exhibition & Chronicle',
        ja: '展示と年代記',
      }),
      title: text(project.site.name),
      subtitle: text({
        'zh-CN': '折屏开场、空间长廊与摄影画册跨页 · 瑞士展陈配比',
        'zh-TW': '折屏開場、空間長廊與攝影畫冊跨頁 · 瑞士展陳配比',
        en: 'Folded curtain opening, spatial galleries & photobook spread',
        ja: '見開きカバー・展示回廊・写真集スプレッド構成',
      }),
      meta: text(''),
      featured: { type: 'works', workIds: [] },
      actions: {
        type: 'links',
        entries:
          firstGalleryId === undefined
            ? []
            : [
                {
                  label: localizedRecord({
                    'zh-CN': '进入空间展厅',
                    'zh-TW': '進入空間展廳',
                    en: 'Enter Exhibition',
                    ja: '空間展示へ',
                  }),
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
          label: localizedRecord(topic.titleMap),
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
  const { copy, localizedRecord, text, block } = makeBlockHelper(project, newId, softMinimal);
  const pages: PageV2[] = [];
  const collections: Collection[] = [];
  const galleryIds: string[] = [];
  const collectionIds: string[] = [];
  const topics: readonly { readonly titleMap: LocalizedRecipeText; readonly address: string }[] = [
    {
      titleMap: {
        'zh-CN': '画册章回',
        'zh-TW': '畫冊章回',
        en: 'Monograph',
        ja: '写真集・章',
      },
      address: 'monograph',
    },
    {
      titleMap: {
        'zh-CN': '纯图序列',
        'zh-TW': '純圖序列',
        en: 'Sequence',
        ja: '写真シークエンス',
      },
      address: 'sequence',
    },
  ];

  for (const [order, { titleMap, address }] of topics.entries()) {
    const title = copy(titleMap);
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
            preface: text({
              'zh-CN': '布面收藏函套式画册页面，向对应合集添加作品后自动平展全套跨页。',
              'zh-TW': '布面典藏函套式畫冊頁面，向對應合集新增作品後自動展開全套跨頁。',
              en: 'Slipcase monograph spread calibrated for uncropped paper sequences.',
              ja: '布貼り帙入り写真集を思わせる見開きページ。対応コレクションに作品を追加すると自動で展開します。',
            }),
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
    project.navigation.push({ pageId, label: localizedRecord(titleMap), order });
  }

  const aboutPageId = newId();
  const aboutTitleMap: LocalizedRecipeText = {
    'zh-CN': '版记与联络',
    'zh-TW': '版記與聯絡',
    en: 'Colophon & Contact',
    ja: '奥付・連絡先',
  };
  pages.push({
    ...home,
    id: aboutPageId,
    kind: 'about',
    title: copy(aboutTitleMap),
    order: topics.length + 1,
    inNavigation: true,
    layout: {
      ...home.layout,
      blocks: [
        block('sm-about-w4-01', {
          heading: text(project.site.author),
          statement: text({
            'zh-CN':
              '用暖白纸面留白与原片呼吸节奏编辑线上影书，所有版权与出版说明均可在此处自由增删。',
            'zh-TW':
              '以暖白紙面留白與原片呼吸節奏編輯線上攝影書，所有版權與出版說明皆可在此自由增刪。',
            en: 'Editing uncropped paper monographs with calm spacing and tactile restraint.',
            ja: '柔らかな紙白の余白と原版の呼吸感で編み上げたオンライン写真集。奥付や出版情報はここで自由に更新できます。',
          }),
          details: text({
            'zh-CN': '印刷与装帧：\n常驻工作地：',
            'zh-TW': '印刷與裝幀：\n常駐工作地：',
            en: 'Print & binding:\nStudio location:',
            ja: '印刷・製本：\n制作拠点：',
          }),
          portrait: { type: 'assets', assetIds: [] },
          cta: { type: 'links', entries: [] },
        }),
        block('sm-about-contact', {
          title: text({
            'zh-CN': '藏书与合作联系',
            'zh-TW': '藏書與合作聯絡',
            en: 'Editions & Commissions',
            ja: '限定版・ご依頼について',
          }),
          intro: text({
            'zh-CN': '如需典藏手工画册、借展或约拍合作，欢迎通过下方联络渠道沟通。',
            'zh-TW': '如需典藏手工畫冊、借展或約拍合作，歡迎透過下方聯絡管道聯繫。',
            en: 'Reach out below for archival prints, book inquiries, or commissions.',
            ja: 'ハンドメイド写真集のお求め、展示貸出、撮影のご相談は下記よりお気軽にご連絡ください。',
          }),
          details: text({
            'zh-CN': '联系邮箱：\n个人主页：',
            'zh-TW': '聯絡信箱：\n個人網站：',
            en: 'Email:\nWebsite:',
            ja: 'メールアドレス：\nウェブサイト：',
          }),
          qr: { type: 'assets', assetIds: [] },
          cta: { type: 'links', entries: [] },
        }),
      ],
    },
  });
  for (const addresses of Object.values(project.addresses))
    addresses[aboutPageId] = 'about-contact';
  project.navigation.push({
    pageId: aboutPageId,
    label: localizedRecord(aboutTitleMap),
    order: topics.length,
  });

  pages.push({
    ...home,
    id: newId(),
    kind: 'detail-preset',
    title: copy({
      'zh-CN': '光桌细节详情',
      'zh-TW': '光桌細節詳情',
      en: 'Light-table loupe detail',
      ja: 'ライトテーブル詳細',
    }),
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
      subtitle: text({
        'zh-CN': '柔弧极简画册版 · 照片即导航大幕',
        'zh-TW': '柔弧極簡畫冊版 · 照片即導覽大幕',
        en: 'Soft Minimal Monograph · Full-frame photographic entry',
        ja: '柔らかなモノグラフ構成 · 写真がそのまま扉となる導入',
      }),
      meta: text(''),
      works: { type: 'works', workIds: [] },
      cta: {
        type: 'links',
        entries:
          firstGalleryId === undefined
            ? []
            : [
                {
                  label: localizedRecord({
                    'zh-CN': '翻阅画册',
                    'zh-TW': '翻閱畫冊',
                    en: 'Open Monograph',
                    ja: '画集をひらく',
                  }),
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

export function assembleSiteTemplateSkeleton(
  id: string,
  project: ProjectV2,
  home: PageV2,
  newId: () => string,
): SiteSkeleton | null {
  const recipe = recipes.find((candidate) => candidate.id === id);
  return recipe === undefined ? null : recipe.assemble(project, home, newId);
}

export async function assembleSiteTemplate(
  id: string,
  project: ProjectV2,
  home: PageV2,
  roots: readonly string[],
  newId: () => string,
): Promise<SiteSkeleton | null> {
  const skeleton = assembleSiteTemplateSkeleton(id, project, home, newId);
  if (skeleton === null) return null;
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
