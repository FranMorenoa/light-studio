import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import type {
  Asset,
  AssetArtifactFile,
  Collection,
  ExifSummary,
  Localized,
  Work,
} from '@psb/core-schema';

export const PREVIEW_LOCALES = ['zh-CN', 'zh-TW', 'en', 'ja'] as const;
export type PreviewLocale = (typeof PREVIEW_LOCALES)[number];

export type PreviewSampleAspect = 'landscape' | 'portrait' | 'wide' | 'square' | 'compare';

export interface PreviewMediaFile {
  readonly key: string;
  readonly fileName: string;
  readonly aspect: PreviewSampleAspect;
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8Array;
  readonly sha256: string;
  readonly mime: 'image/webp';
  /** 与 `packages/compose` 产出的派生路径完全一致：`assets/<sha12>-<w>.webp`。 */
  readonly path: string;
}

export interface PreviewSamplePack {
  readonly media: readonly PreviewMediaFile[];
  readonly mediaByPath: ReadonlyMap<string, PreviewMediaFile>;
  readonly mediaBySha12: ReadonlyMap<string, PreviewMediaFile>;
  readonly totalBytes: number;
  readonly assets: readonly Asset[];
  readonly assetFiles: Readonly<Record<string, readonly AssetArtifactFile[]>>;
  readonly works: readonly Work[];
  readonly singleWorks: readonly Work[];
  readonly detailSeriesWork: Extract<Work, { kind: 'series' }>;
  readonly collections: readonly Collection[];
  readonly collectionIds: {
    readonly all: string;
    readonly compare: string;
    readonly landscape: string;
    readonly portrait: string;
    readonly wide: string;
    readonly square: string;
  };
  readonly worksByAspect: Readonly<Record<PreviewSampleAspect, readonly string[]>>;
  readonly assetsByAspect: Readonly<Record<PreviewSampleAspect, readonly string[]>>;
}

interface MediaSpec {
  readonly key: string;
  readonly fileName: string;
  readonly aspect: PreviewSampleAspect;
  readonly width: number;
  readonly height: number;
}

interface WorkSeed {
  readonly index: number;
  readonly mediaKey: string;
  readonly title: Record<PreviewLocale, string>;
  readonly text: Record<PreviewLocale, string>;
  readonly location: Record<PreviewLocale, string>;
  readonly capturedAt: string;
  readonly camera: string;
  readonly lens: string;
  readonly focalLength: string;
  readonly aperture: string;
  readonly shutter: string;
  readonly iso: number;
}

const IMAGES_DIR = join(dirname(fileURLToPath(import.meta.url)), 'images');

const MEDIA_SPECS: readonly MediaSpec[] = [
  {
    key: 'landscape-01',
    fileName: 'landscape-01.webp',
    aspect: 'landscape',
    width: 1200,
    height: 800,
  },
  {
    key: 'wide-01',
    fileName: 'wide-01.webp',
    aspect: 'wide',
    width: 1280,
    height: 544,
  },
  {
    key: 'portrait-01',
    fileName: 'portrait-01.webp',
    aspect: 'portrait',
    width: 800,
    height: 1200,
  },
  {
    key: 'landscape-02',
    fileName: 'landscape-02.webp',
    aspect: 'landscape',
    width: 1200,
    height: 800,
  },
  {
    key: 'portrait-02',
    fileName: 'portrait-02.webp',
    aspect: 'portrait',
    width: 760,
    height: 1140,
  },
  {
    key: 'square-01',
    fileName: 'square-01.webp',
    aspect: 'square',
    width: 960,
    height: 960,
  },
  {
    key: 'compare-before',
    fileName: 'compare-before.webp',
    aspect: 'compare',
    width: 1080,
    height: 612,
  },
  {
    key: 'compare-after',
    fileName: 'compare-after.webp',
    aspect: 'compare',
    width: 1080,
    height: 612,
  },
];

function pad3(value: number): string {
  return String(value).padStart(3, '0');
}

export function previewAssetId(index: number): string {
  return `01JPRVSAMP00000000000AS${pad3(index)}`;
}

export function previewWorkId(index: number): string {
  return `01JPRVSAMP00000000000WK${pad3(index)}`;
}

export const PREVIEW_DETAIL_WORK_ID = '01JPRVSAMP00000000000WK099';
export const PREVIEW_COLLECTION_IDS = {
  all: '01JPRVSAMP00000000000CT001',
  compare: '01JPRVSAMP00000000000CT002',
  landscape: '01JPRVSAMP00000000000CT003',
  portrait: '01JPRVSAMP00000000000CT004',
  wide: '01JPRVSAMP00000000000CT005',
  square: '01JPRVSAMP00000000000CT006',
} as const;

export const PREVIEW_PAGE_IDS = {
  target: '01JPRVSAMP00000000000PG001',
  gallery: '01JPRVSAMP00000000000PG002',
  about: '01JPRVSAMP00000000000PG003',
  archive: '01JPRVSAMP00000000000PG004',
  home: '01JPRVSAMP00000000000PG005',
} as const;

export const PREVIEW_BLOCK_INSTANCE_ID = '01JPRVSAMP00000000000BK001';

const BASE_WORK_SEEDS: readonly Omit<WorkSeed, 'index'>[] = [
  {
    mediaKey: 'landscape-01',
    title: {
      'zh-CN': '晨市蒸汽',
      'zh-TW': '晨市蒸氣',
      en: 'Morning Market Steam',
      ja: '朝市の湯気',
    },
    text: {
      'zh-CN': '初冬清晨七点，逆光穿过街角早市蒸腾的白雾与热食摊位。',
      'zh-TW': '初冬清晨七點，逆光穿過街角早市蒸騰的白霧與熱食攤位。',
      en: 'Early winter sunlight cutting through rising steam at a neighborhood breakfast stall.',
      ja: '初冬の朝七時、街角の朝市に立ち昇る湯気を逆光が貫く。',
    },
    location: {
      'zh-CN': '沈阳 · 小河沿',
      'zh-TW': '瀋陽 · 小河沿',
      en: 'Shenyang · Xiaoheyan',
      ja: '瀋陽・小河沿',
    },
    capturedAt: '2026-01-14T07:18:00Z',
    camera: 'Leica Q2',
    lens: 'Summilux 28mm f/1.7',
    focalLength: '28mm',
    aperture: 'f/2.0',
    shutter: '1/640s',
    iso: 200,
  },
  {
    mediaKey: 'wide-01',
    title: {
      'zh-CN': '秋光倒影',
      'zh-TW': '秋光倒影',
      en: 'Autumn Puddle Reflection',
      ja: '秋光の映り込み',
    },
    text: {
      'zh-CN': '雨后校园林荫道积水如镜，行人与银杏树影在宽银幕比例中形成对称节奏。',
      'zh-TW': '雨後校園林蔭道積水如鏡，行人與銀杏樹影在寬銀幕比例中形成對稱節奏。',
      en: 'After a passing shower, campus rainwater mirrors a solitary walker beneath autumn foliage.',
      ja: '雨上がりの並木道にできた水たまりが、歩行者と秋の樹影を静かに映す。',
    },
    location: {
      'zh-CN': '天津 · 北洋园',
      'zh-TW': '天津 · 北洋園',
      en: 'Tianjin · Peiyang Campus',
      ja: '天津・北洋園',
    },
    capturedAt: '2025-11-02T16:24:00Z',
    camera: 'Hasselblad X2D 100C',
    lens: 'XCD 55mm f/2.5V',
    focalLength: '55mm',
    aperture: 'f/2.8',
    shutter: '1/500s',
    iso: 100,
  },
  {
    mediaKey: 'portrait-01',
    title: {
      'zh-CN': '冬日铁锅',
      'zh-TW': '冬日鐵鍋',
      en: 'Winter Market Chef',
      ja: '冬市の料理人',
    },
    text: {
      'zh-CN': '寒冷空气里升腾的锅气与红围裙摊主短暂抬眼的瞬间。',
      'zh-TW': '寒冷空氣裡升騰的鍋氣與紅圍裙攤主短暫抬眼的瞬間。',
      en: 'A brief pause above a steaming iron wok in freezing morning air.',
      ja: '凍てつく朝の空気のなか、湯気の向こうで顔を上げた店主。',
    },
    location: {
      'zh-CN': '哈尔滨 · 红专街',
      'zh-TW': '哈爾濱 · 紅專街',
      en: 'Harbin · Hongzhuan Street',
      ja: 'ハルビン・紅専街',
    },
    capturedAt: '2025-12-19T08:05:00Z',
    camera: 'Nikon Zf',
    lens: 'NIKKOR Z 50mm f/1.8 S',
    focalLength: '50mm',
    aperture: 'f/2.0',
    shutter: '1/400s',
    iso: 400,
  },
  {
    mediaKey: 'landscape-02',
    title: {
      'zh-CN': '灯下摊位',
      'zh-TW': '燈下攤位',
      en: 'Lantern Stall Exchange',
      ja: '暖灯の屋台',
    },
    text: {
      'zh-CN': '低矮暖光钨丝灯照亮递出的手掌与清晨第一批热气豆制品。',
      'zh-TW': '低矮暖光鎢絲燈照亮遞出的手掌與清晨第一批熱氣豆製品。',
      en: 'Warm tungsten bulbs illuminating hands exchanging goods at dawn.',
      ja: '低い裸電球の暖かな光が、早朝のやりとりをそっと照らし出す。',
    },
    location: {
      'zh-CN': '长春 · 桂林路',
      'zh-TW': '長春 · 桂林路',
      en: 'Changchun · Guilin Road',
      ja: '長春・桂林路',
    },
    capturedAt: '2025-10-11T06:42:00Z',
    camera: 'Fujifilm X-Pro3',
    lens: 'XF 35mm f/1.4 R',
    focalLength: '35mm',
    aperture: 'f/1.8',
    shutter: '1/250s',
    iso: 800,
  },
  {
    mediaKey: 'portrait-02',
    title: {
      'zh-CN': '条纹篷下',
      'zh-TW': '條紋篷下',
      en: 'Striped Awning Walk',
      ja: '縞模様の日除けの下',
    },
    text: {
      'zh-CN': '斜射日光在集市通道拉出清晰背影，黄黑条纹遮阳篷构成强烈的纵深透视。',
      'zh-TW': '斜射日光在集市通道拉出清晰背影，黃黑條紋遮陽篷構成強烈的縱深透視。',
      en: 'Slanting winter sun casting a crisp silhouette along a market arcade.',
      ja: '斜めの冬陽が市場の通路に長い影を落とし、縞の天幕が奥行きを際立たせる。',
    },
    location: {
      'zh-CN': '延吉 · 水上市场',
      'zh-TW': '延吉 · 水上市場',
      en: 'Yanji · Riverside Market',
      ja: '延吉・水上市場',
    },
    capturedAt: '2025-09-22T09:15:00Z',
    camera: 'Sony A7CR',
    lens: 'FE 40mm f/2.5 G',
    focalLength: '40mm',
    aperture: 'f/4.0',
    shutter: '1/800s',
    iso: 160,
  },
  {
    mediaKey: 'square-01',
    title: {
      'zh-CN': '晴空几何',
      'zh-TW': '晴空幾何',
      en: 'Cobalt Sky Geometry',
      ja: '青空の幾何学',
    },
    text: {
      'zh-CN': '仰拍视角将蓝黄障碍墙与伸向日光的双臂收束于 1:1 方形画幅。',
      'zh-TW': '仰拍視角將藍黃障礙牆與伸向日光的雙臂收束於 1:1 方形畫幅。',
      en: 'Looking straight upward into cobalt sky as hands reach over a geometric wall.',
      ja: '真上へ見上げる構図で、青と黄の壁面と陽射しへ伸びる手を正方形に収める。',
    },
    location: {
      'zh-CN': '青岛 · 海岸营地',
      'zh-TW': '青島 · 海岸營地',
      en: 'Qingdao · Coastal Camp',
      ja: '青島・海岸キャンプ',
    },
    capturedAt: '2025-07-08T14:30:00Z',
    camera: 'Hasselblad 500C/M',
    lens: 'Planar 80mm f/2.8',
    focalLength: '80mm',
    aperture: 'f/5.6',
    shutter: '1/1000s',
    iso: 100,
  },
  {
    mediaKey: 'compare-before',
    title: {
      'zh-CN': '美术馆人行桥 · 盛夏午后',
      'zh-TW': '美術館人行橋 · 盛夏午後',
      en: 'Museum Footbridge · Summer Afternoon',
      ja: '美術館歩道橋・盛夏の午後',
    },
    text: {
      'zh-CN': '同机位四季观察之盛夏卷：晴朗午后的明锐投影、绿荫与平静河面。',
      'zh-TW': '同機位四季觀察之盛夏卷：晴朗午後的明銳投影、綠蔭與平靜河面。',
      en: 'Same-tripod seasonal study, summer plate: crisp afternoon shadows and lush riverbanks.',
      ja: '定点の季節記録・夏：澄んだ午後の影と緑豊かな河岸。',
    },
    location: {
      'zh-CN': '河岸当代美术馆',
      'zh-TW': '河岸當代美術館',
      en: 'Riverside Contemporary Museum',
      ja: '河岸現代美術館',
    },
    capturedAt: '2025-06-21T15:10:00Z',
    camera: 'Canon EOS R5',
    lens: 'RF 35mm f/1.4L VCM',
    focalLength: '35mm',
    aperture: 'f/8.0',
    shutter: '1/500s',
    iso: 100,
  },
  {
    mediaKey: 'compare-after',
    title: {
      'zh-CN': '美术馆人行桥 · 冬日雪夜',
      'zh-TW': '美術館人行橋 · 冬日雪夜',
      en: 'Museum Footbridge · Winter Blue Hour',
      ja: '美術館歩道橋・冬の雪夜',
    },
    text: {
      'zh-CN': '同机位四季观察之冬夜卷：蓝调暮色、新雪覆桥与暖色展厅灯光形成冷暖对照。',
      'zh-TW': '同機位四季觀察之冬夜卷：藍調暮色、新雪覆橋與暖色展廳燈光形成冷暖對照。',
      en: 'Same-tripod seasonal study, winter plate: blue-hour snow meeting amber gallery glow.',
      ja: '定点の季節記録・冬：ブルーアワーの雪と美術館の暖かな灯り。',
    },
    location: {
      'zh-CN': '河岸当代美术馆',
      'zh-TW': '河岸當代美術館',
      en: 'Riverside Contemporary Museum',
      ja: '河岸現代美術館',
    },
    capturedAt: '2025-12-21T17:45:00Z',
    camera: 'Canon EOS R5',
    lens: 'RF 35mm f/1.4L VCM',
    focalLength: '35mm',
    aperture: 'f/8.0',
    shutter: '1/15s',
    iso: 400,
  },
];

const ARCHIVAL_DATES: readonly string[] = [
  '2025-05-18T08:12:00Z',
  '2025-04-04T16:40:00Z',
  '2025-02-27T07:55:00Z',
  '2024-11-19T17:10:00Z',
  '2024-10-03T09:20:00Z',
  '2024-08-15T15:05:00Z',
  '2024-06-29T18:22:00Z',
  '2024-05-09T07:35:00Z',
  '2024-03-14T11:45:00Z',
  '2024-01-22T08:08:00Z',
  '2023-11-08T16:15:00Z',
  '2023-09-17T06:50:00Z',
  '2023-07-02T14:12:00Z',
  '2023-04-25T17:30:00Z',
  '2022-12-11T08:40:00Z',
  '2022-09-05T16:00:00Z',
];

function buildAllWorkSeeds(): readonly WorkSeed[] {
  const seeds: WorkSeed[] = [];
  for (let i = 0; i < BASE_WORK_SEEDS.length; i += 1) {
    const base = BASE_WORK_SEEDS[i]!;
    seeds.push({ ...base, index: i + 1 });
  }
  for (let extra = 0; extra < 16; extra += 1) {
    const base = BASE_WORK_SEEDS[extra % BASE_WORK_SEEDS.length]!;
    const plateNumber = extra + 9;
    const plateTag = String(plateNumber).padStart(2, '0');
    seeds.push({
      ...base,
      index: plateNumber,
      capturedAt: ARCHIVAL_DATES[extra] ?? '2023-06-01T10:00:00Z',
      title: {
        'zh-CN': `${base.title['zh-CN']} · 卷 ${plateTag}`,
        'zh-TW': `${base.title['zh-TW']} · 卷 ${plateTag}`,
        en: `${base.title.en} · Plate ${plateTag}`,
        ja: `${base.title.ja}・図版 ${plateTag}`,
      },
    });
  }
  return seeds;
}

let cachedPack: PreviewSamplePack | null = null;

function toLocalized(record: Record<PreviewLocale, string>): Localized<string> {
  return {
    'zh-CN': record['zh-CN'],
    'zh-TW': record['zh-TW'],
    en: record.en,
    ja: record.ja,
  };
}

export function loadPreviewSamplePack(): PreviewSamplePack {
  if (cachedPack !== null) {
    return cachedPack;
  }

  const media: PreviewMediaFile[] = [];
  const mediaByKey = new Map<string, PreviewMediaFile>();
  const mediaByPath = new Map<string, PreviewMediaFile>();
  const mediaBySha12 = new Map<string, PreviewMediaFile>();
  let totalBytes = 0;

  for (const spec of MEDIA_SPECS) {
    const fullPath = join(IMAGES_DIR, spec.fileName);
    const bytes = new Uint8Array(readFileSync(fullPath));
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const sha12 = sha256.slice(0, 12);
    const assetPath = `assets/${sha12}-${String(spec.width)}.webp`;
    const file: PreviewMediaFile = {
      key: spec.key,
      fileName: spec.fileName,
      aspect: spec.aspect,
      width: spec.width,
      height: spec.height,
      bytes,
      sha256,
      mime: 'image/webp',
      path: assetPath,
    };
    media.push(file);
    mediaByKey.set(spec.key, file);
    mediaByPath.set(assetPath, file);
    mediaBySha12.set(sha12, file);
    totalBytes += bytes.byteLength;
  }

  const workSeeds = buildAllWorkSeeds();
  const assets: Asset[] = [];
  const assetFiles: Record<string, readonly AssetArtifactFile[]> = {};
  const singleWorks: Work[] = [];

  const worksByAspectMutable: Record<PreviewSampleAspect, string[]> = {
    landscape: [],
    portrait: [],
    wide: [],
    square: [],
    compare: [],
  };
  const assetsByAspectMutable: Record<PreviewSampleAspect, string[]> = {
    landscape: [],
    portrait: [],
    wide: [],
    square: [],
    compare: [],
  };

  for (const seed of workSeeds) {
    const file = mediaByKey.get(seed.mediaKey)!;
    const assetId = previewAssetId(seed.index);
    const workId = previewWorkId(seed.index);
    const exif: ExifSummary = {
      capturedAt: seed.capturedAt,
      camera: seed.camera,
      lens: seed.lens,
      focalLength: seed.focalLength,
      aperture: seed.aperture,
      shutter: seed.shutter,
      iso: seed.iso,
      location: null,
      readOk: true,
    };
    const asset: Asset = {
      id: assetId,
      sha256: file.sha256,
      bytes: file.bytes.byteLength,
      mime: 'image/webp',
      width: file.width,
      height: file.height,
      originalPath: `originals/${file.fileName}`,
      importedAt: '2026-02-01T00:00:00Z',
      title: seed.title['zh-CN'],
      text: toLocalized(seed.text),
      locationName: toLocalized(seed.location),
      exif,
      params: [
        { key: 'camera', label: 'Camera', value: seed.camera, source: 'exif' },
        { key: 'lens', label: 'Lens', value: seed.lens, source: 'exif' },
        {
          key: 'exposure',
          label: 'Exposure',
          value: `${seed.focalLength} · ${seed.aperture} · ${seed.shutter} · ISO ${String(seed.iso)}`,
          source: 'exif',
        },
      ],
    };
    assets.push(asset);
    assetFiles[assetId] = [
      {
        w: file.width,
        format: 'webp',
        path: file.path,
        bytes: file.bytes.byteLength,
        sha256: file.sha256,
      },
    ];
    singleWorks.push({
      id: workId,
      kind: 'single',
      title: seed.title['zh-CN'],
      text: toLocalized(seed.text),
      customFields: [
        { key: 'medium', label: 'Medium', value: 'Digital Archival Print' },
        { key: 'year', label: 'Year', value: seed.capturedAt.slice(0, 4) },
      ],
      createdAt: seed.capturedAt,
      withdrawn: false,
      assetId,
    });

    worksByAspectMutable[file.aspect].push(workId);
    assetsByAspectMutable[file.aspect].push(assetId);
  }

  const detailMemberIds = [
    previewAssetId(1),
    previewAssetId(2),
    previewAssetId(3),
    previewAssetId(4),
    previewAssetId(5),
    previewAssetId(6),
  ];

  const detailSeriesWork: Extract<Work, { kind: 'series' }> = {
    id: PREVIEW_DETAIL_WORK_ID,
    kind: 'series',
    title: '北方冬日纪事',
    text: {
      'zh-CN': '跨越数座北方城市的清晨与黄昏，记录蒸汽、冬光与建筑尺度之间的安静对话。',
      'zh-TW': '跨越數座北方城市的清晨與黃昏，記錄蒸氣、冬光與建築尺度之間的安靜對話。',
      en: 'A visual monograph tracing winter dawn light, street steam, and quiet architectural geometry across northern cities.',
      ja: '北方の街をめぐり、冬の朝霧と建築の輪郭が交差する静かな瞬間を編んだ連作。',
    },
    customFields: [
      { key: 'series', label: 'Archive', value: 'MONOGRAPH NO. 04' },
      { key: 'medium', label: 'Medium', value: 'Archival Pigment Print · 35mm / Medium Format' },
      { key: 'edition', label: 'Edition', value: 'Edition of 15 + 2 AP' },
    ],
    createdAt: '2026-01-20T10:00:00Z',
    withdrawn: false,
    members: detailMemberIds,
    coverAssetId: detailMemberIds[0]!,
    sceneNotes: {
      [detailMemberIds[0]!]: '01 · 晨市逆光与白雾',
      [detailMemberIds[1]!]: '02 · 雨后银杏倒影',
      [detailMemberIds[2]!]: '03 · 铁锅升腾的寒气',
      [detailMemberIds[3]!]: '04 · 暖灯下的早市递交',
      [detailMemberIds[4]!]: '05 · 集市条纹篷透视',
      [detailMemberIds[5]!]: '06 · 晴空方画幅构图',
    },
  };

  const works: Work[] = [...singleWorks, detailSeriesWork];

  const collections: Collection[] = [
    {
      id: PREVIEW_COLLECTION_IDS.all,
      parentId: null,
      order: 0,
      name: '精选档案',
      workIds: singleWorks.map((item) => item.id),
      withdrawn: false,
    },
    {
      id: PREVIEW_COLLECTION_IDS.compare,
      parentId: null,
      order: 1,
      name: '四季对照',
      workIds: worksByAspectMutable.compare.slice(0, 2),
      withdrawn: false,
    },
    {
      id: PREVIEW_COLLECTION_IDS.landscape,
      parentId: null,
      order: 2,
      name: '横幅选辑',
      workIds: [...worksByAspectMutable.landscape, ...worksByAspectMutable.compare],
      withdrawn: false,
    },
    {
      id: PREVIEW_COLLECTION_IDS.portrait,
      parentId: null,
      order: 3,
      name: '竖幅肖像',
      workIds: worksByAspectMutable.portrait,
      withdrawn: false,
    },
    {
      id: PREVIEW_COLLECTION_IDS.wide,
      parentId: null,
      order: 4,
      name: '宽银幕视野',
      workIds: [...worksByAspectMutable.wide, ...worksByAspectMutable.landscape],
      withdrawn: false,
    },
    {
      id: PREVIEW_COLLECTION_IDS.square,
      parentId: null,
      order: 5,
      name: '方画幅切片',
      workIds: [...worksByAspectMutable.square, ...worksByAspectMutable.landscape],
      withdrawn: false,
    },
  ];

  cachedPack = {
    media,
    mediaByPath,
    mediaBySha12,
    totalBytes,
    assets,
    assetFiles,
    works,
    singleWorks,
    detailSeriesWork,
    collections,
    collectionIds: PREVIEW_COLLECTION_IDS,
    worksByAspect: worksByAspectMutable,
    assetsByAspect: assetsByAspectMutable,
  };

  return cachedPack;
}

export function findPreviewMediaByPath(assetPath: string): PreviewMediaFile | undefined {
  const normalized = assetPath.replace(/^\/+/u, '');
  return loadPreviewSamplePack().mediaByPath.get(normalized);
}

export function findPreviewMediaBySha12(sha12: string): PreviewMediaFile | undefined {
  return loadPreviewSamplePack().mediaBySha12.get(sha12.toLowerCase());
}

export function resolvePreviewLocale(raw?: string): PreviewLocale {
  if (!raw) return 'zh-CN';
  const lowered = raw.trim().toLowerCase();
  if (lowered === 'zh-tw' || lowered === 'zh-hk' || lowered === 'zh-hant') return 'zh-TW';
  if (lowered.startsWith('zh')) return 'zh-CN';
  if (lowered.startsWith('ja')) return 'ja';
  if (lowered.startsWith('en')) return 'en';
  return 'zh-CN';
}

export function localizedSiteCopy(locale: PreviewLocale): {
  readonly siteName: string;
  readonly author: string;
  readonly footer: string;
  readonly pageTitles: {
    readonly home: string;
    readonly gallery: string;
    readonly about: string;
    readonly archive: string;
    readonly detail: string;
  };
  readonly navLabels: {
    readonly gallery: string;
    readonly about: string;
    readonly archive: string;
  };
  readonly linkLabels: readonly string[];
} {
  switch (locale) {
    case 'zh-TW':
      return {
        siteName: '光影檔案館',
        author: '林澈',
        footer: '© 2026 光影檔案館 · 原比例影像出版',
        pageTitles: {
          home: '精選首頁',
          gallery: '專題展列',
          about: '關於與聯絡',
          archive: '年度檔案',
          detail: '作品詳情',
        },
        navLabels: {
          gallery: '展列',
          about: '關於',
          archive: '檔案',
        },
        linkLabels: ['瀏覽展列', '關於作者', '查看檔案', '聯絡預約'],
      };
    case 'en':
      return {
        siteName: 'Atelier Lumina',
        author: 'Lin Che',
        footer: '© 2026 Atelier Lumina · Uncropped Photography Archive',
        pageTitles: {
          home: 'Selected Works',
          gallery: 'Exhibition Gallery',
          about: 'About & Inquiries',
          archive: 'Annual Archive',
          detail: 'Work Dossier',
        },
        navLabels: {
          gallery: 'Gallery',
          about: 'About',
          archive: 'Archive',
        },
        linkLabels: ['Explore Gallery', 'About Artist', 'Open Archive', 'Inquiries'],
      };
    case 'ja':
      return {
        siteName: '光影アーカイブ',
        author: '林 澈',
        footer: '© 2026 光影アーカイブ · 原寸写真展示',
        pageTitles: {
          home: '厳選作品',
          gallery: 'ギャラリー',
          about: 'プロフィール',
          archive: '年次アーカイブ',
          detail: '作品詳細',
        },
        navLabels: {
          gallery: '展示室',
          about: '作者について',
          archive: 'アーカイブ',
        },
        linkLabels: ['展示室を見る', '作者について', 'アーカイブへ', 'お問い合わせ'],
      };
    case 'zh-CN':
    default:
      return {
        siteName: '光影档案馆',
        author: '林澈',
        footer: '© 2026 光影档案馆 · 原比例影像出版',
        pageTitles: {
          home: '精选首页',
          gallery: '专题展列',
          about: '关于与联络',
          archive: '年度档案',
          detail: '作品详情',
        },
        navLabels: {
          gallery: '展列',
          about: '关于',
          archive: '档案',
        },
        linkLabels: ['浏览展列', '关于作者', '查看档案', '联络预约'],
      };
  }
}

type CopyTable = Record<string, Record<PreviewLocale, string>>;

const SEMANTIC_TEXT_TABLE: CopyTable = {
  kicker: {
    'zh-CN': '精选档案 · 01',
    'zh-TW': '精選檔案 · 01',
    en: 'SELECTED ARCHIVE · 01',
    ja: '厳選アーカイブ・01',
  },
  title: {
    'zh-CN': '光影之间的静默秩序',
    'zh-TW': '光影之間的靜默秩序',
    en: 'Quiet Order in Natural Light',
    ja: '自然光の中の静かな秩序',
  },
  heading: {
    'zh-CN': '北方冬日与城市切片',
    'zh-TW': '北方冬日與城市切片',
    en: 'Northern Winter & Urban Studies',
    ja: '北方の冬と都市の断片',
  },
  headline: {
    'zh-CN': '以原始画幅记录时间',
    'zh-TW': '以原始畫幅記錄時間',
    en: 'Recording Time in Native Aspect',
    ja: '原寸の画角で時間を留める',
  },
  subtitle: {
    'zh-CN': '长期纪实摄影档案 · 2021–2026 年度选集',
    'zh-TW': '長期紀實攝影檔案 · 2021–2026 年度選集',
    en: 'Long-term documentary archive · Selected plates 2021–2026',
    ja: '長期ドキュメンタリー写真アーカイブ・2021–2026 厳選集',
  },
  'title-primary': {
    'zh-CN': '晨光与蒸汽',
    'zh-TW': '晨光與蒸氣',
    en: 'Dawn Light & Steam',
    ja: '朝光と湯気',
  },
  'title-secondary': {
    'zh-CN': '建筑与投影',
    'zh-TW': '建築與投影',
    en: 'Architecture & Shadow',
    ja: '建築と影',
  },
  'body-primary': {
    'zh-CN': '清晨街角的第一束光线穿过摊位升腾的雾气，让日常秩序呈现出近似剧场的层次感。',
    'zh-TW': '清晨街角的第一束光線穿過攤位升騰的霧氣，讓日常秩序呈現出近似劇場的層次感。',
    en: 'First light across a neighborhood street market turns ordinary routines into quiet visual theater.',
    ja: '朝一番の光が市場の湯気を通り抜け、日常の風景に静かな奥行きを与える。',
  },
  'body-secondary': {
    'zh-CN': '同一机位跨越盛夏与寒冬的长期对照，保留空间几何不变，只让季节与光线推动叙事。',
    'zh-TW': '同一機位跨越盛夏與寒冬的長期對照，保留空間幾何不變，只讓季節與光線推動敘事。',
    en: 'Paired observations from the exact same tripod mark let seasons and light carry the entire story.',
    ja: '同じ三脚の位置から夏と冬を対比し、季節と光の変化だけで物語を紡ぐ。',
  },
  body: {
    'zh-CN':
      '这组影像拍摄于过去五个冬季与秋季。每张画面坚持保留相机原始画幅与自然光反差，不在后期强行裁切，让观看者能够贴近现场呼吸与空间尺度。',
    'zh-TW':
      '這組影像拍攝於過去五個冬季與秋季。每張畫面堅持保留相機原始畫幅與自然光反差，不在後期強行裁切，讓觀看者能夠貼近現場呼吸與空間尺度。',
    en: 'Photographed across five winters and autumns, every frame keeps its native camera ratio and natural tonal restraint so the viewer enters the room at its original scale.',
    ja: '過去五度の冬と秋に撮影された連作。すべてのカットで撮影時の画角と自然な階調を保ち、現場の空気とスケールをそのまま届けます。',
  },
  essay: {
    'zh-CN':
      '在城市快速更迭的间隙，摄影是一种缓慢的测量方式。我们在同一座桥、同一条早市巷口反复停留，等待云层散开或第一盏路灯亮起。',
    'zh-TW':
      '在城市快速更迭的間隙，攝影是一種緩慢的測量方式。我們在同一座橋、同一條早市巷口反覆停留，等待雲層散開或第一盞路燈亮起。',
    en: 'Amid fast-changing cities, photography becomes a slow instrument of measurement—returning to the same footbridge and market corner until the light settles.',
    ja: '移り変わる都市のなかで、写真は緩やかな計測器となる。同じ橋や朝市の角へ何度も戻り、光が落ち着く瞬間を待つ。',
  },
  statement: {
    'zh-CN':
      '我关注普通空间里的克制光影、建筑边界与人的停顿，以纸质画册的编排逻辑在线上建立长期可回看的影像档案。',
    'zh-TW':
      '我關注普通空間裡的克制光影、建築邊界與人的停頓，以紙質畫冊的編排邏輯在線上建立長期可回看的影像檔案。',
    en: 'My practice examines quiet light, architectural thresholds, and unhurried gestures, sequencing digital archives with the discipline of printed monographs.',
    ja: '日常空間の控えめな光と建築の輪郭、人の佇まいに目を向け、写真集のような構成でアーカイブを編んでいます。',
  },
  intro: {
    'zh-CN': '按季节与城市线索编排的精选摄影展列，点击任意作品可进入原比例检视。',
    'zh-TW': '按季節與城市線索編排的精選攝影展列，點擊任意作品可進入原比例檢視。',
    en: 'Curated photographs organized by season and urban study. Select any frame for full-scale inspection.',
    ja: '季節と都市の視点から編んだ写真展示室。各作品をクリックして原寸でご覧いただけます。',
  },
  summary: {
    'zh-CN': '收录 24 幅高分辨率无裁切样片与完整拍摄参数，涵盖横幅、竖幅、宽银幕与四季对照。',
    'zh-TW': '收錄 24 幅高解析度無裁切樣片與完整拍攝參數，涵蓋橫幅、直幅、寬銀幕與四季對照。',
    en: 'Featuring 24 uncropped plates with full camera notes across landscape, portrait, panoramic, and seasonal studies.',
    ja: '横位置・縦位置・ワイド・季節対比を含む24点の原寸図版と撮影記録を収録。',
  },
  bio: {
    'zh-CN':
      '林澈，独立纪实与建筑摄影师，现居天津。作品长期关注北方城市街景、季节流转与公共空间光线，曾出版两本手工装帧摄影小册。',
    'zh-TW':
      '林澈，獨立紀實與建築攝影師，現居天津。作品長期關注北方城市街景、季節流轉與公共空間光線，曾出版兩本手工裝幀攝影小冊。',
    en: 'Lin Che is an independent documentary and architectural photographer based in Tianjin, working on long-term urban light studies and small-edition photobooks.',
    ja: '林澈（リン・チェ）。天津を拠点とする独立ドキュメンタリー・建築写真家。都市の光と季節の記録を中心に活動。',
  },
  'short-bio': {
    'zh-CN': '独立摄影师 · 纪实、建筑与手工摄影书创作者。',
    'zh-TW': '獨立攝影師 · 紀實、建築與手工攝影書創作者。',
    en: 'Independent photographer · Documentary, architecture, and photobooks.',
    ja: '独立写真家・ドキュメンタリー／建築／写真集制作。',
  },
  'standard-bio': {
    'zh-CN':
      '毕业于建筑与视觉传达相关专业，近五年持续进行北方城市早市与河岸公共空间影像田野调查，作品见于多场高校与独立艺术空间群展。',
    'zh-TW':
      '畢業於建築與視覺傳達相關專業，近五年持續進行北方城市早市與河岸公共空間影像田野調查，作品見於多場高校與獨立藝術空間群展。',
    en: 'Trained in architecture and visual design, focusing for five years on urban markets, seasonal riverfronts, and quiet monograph exhibitions.',
    ja: '建築と視覚デザインを学び、過去五年間、都市の朝市や河岸空間の長期記録を続けている。',
  },
  name: {
    'zh-CN': '林澈 · Lin Che',
    'zh-TW': '林澈 · Lin Che',
    en: 'Lin Che',
    ja: '林 澈 / Lin Che',
  },
  role: {
    'zh-CN': '独立摄影师 · 纪实与建筑影像',
    'zh-TW': '獨立攝影師 · 紀實與建築影像',
    en: 'Independent Photographer · Documentary & Architecture',
    ja: '独立写真家・ドキュメンタリー＆建築',
  },
  identity: {
    'zh-CN': '天津 · 独立影像工作室 / 1999',
    'zh-TW': '天津 · 獨立影像工作室 / 1999',
    en: 'Tianjin · Independent Photo Studio',
    ja: '天津・独立写真スタジオ',
  },
  quote: {
    'zh-CN': '「克制并不是少拍，而是知道哪一道光线值得被长久留存。」',
    'zh-TW': '「克制並不是少拍，而是知道哪一道光線值得被長久留存。」',
    en: '“Restraint is not photographing less—it is knowing which light deserves to endure.”',
    ja: '「節度とは撮らないことではなく、長く残すべき光を見極めることだ。」',
  },
  attribution: {
    'zh-CN': '—— 林澈，暗房笔记（2025）',
    'zh-TW': '—— 林澈，暗房筆記（2025）',
    en: '— Lin Che, Darkroom Notes (2025)',
    ja: '—— 林澈『暗室ノート』（2025）',
  },
  citation: {
    'zh-CN': '节选自《北方冬光》展览图录 · 第 14 页',
    'zh-TW': '節選自《北方冬光》展覽圖錄 · 第 14 頁',
    en: 'Excerpt from Northern Winter Light catalog, p. 14',
    ja: '『北方の冬光』展覧会図録より抜粋・14頁',
  },
  poem: {
    'zh-CN': '清晨白雾漫过铁锅\n桥面结起薄霜\n一束暖灯从河岸亮起\n把冬夜留给寂静',
    'zh-TW': '清晨白霧漫過鐵鍋\n橋面結起薄霜\n一束暖燈從河岸亮起\n把冬夜留給寂靜',
    en: 'Morning mist over cast iron\nThin frost across the footbridge\nOne warm lamp on the far bank\nKeeping winter quiet',
    ja: '朝の霧が鉄鍋を越え\n橋の上に薄霜が降りる\n対岸の暖かな灯りが\n冬の夜を静かに保つ',
  },
  stanza: {
    'zh-CN': '在光影退去之前，保留现场最后三秒的安静。',
    'zh-TW': '在光影退去之前，保留現場最後三秒的安靜。',
    en: 'Before the twilight fades, keep the final three seconds of stillness.',
    ja: '残光が消える前に、現場の最後の三秒の静けさを留める。',
  },
  'label-before': {
    'zh-CN': '盛夏午后 · 15:10',
    'zh-TW': '盛夏午後 · 15:10',
    en: 'Summer Afternoon · 15:10',
    ja: '盛夏の午後・15:10',
  },
  'label-after': {
    'zh-CN': '冬日雪夜 · 17:45',
    'zh-TW': '冬日雪夜 · 17:45',
    en: 'Winter Blue Hour · 17:45',
    ja: '冬の雪夜・17:45',
  },
  question: {
    'zh-CN': '为什么坚持使用原比例展示而不统一裁成方块？',
    'zh-TW': '為什麼堅持使用原比例展示而不統一裁成方塊？',
    en: 'Why present every plate uncropped instead of forcing uniform tiles?',
    ja: 'なぜ正方形に統一せず原寸比率のまま展示するのですか？',
  },
  answer: {
    'zh-CN':
      '取景器里的四条边决定了呼吸感与张力；保持 3:2、2:3、2.35:1 与 1:1 原本画幅，才能忠实传达拍摄瞬间的构图判断。',
    'zh-TW':
      '取景器裡的四條邊決定了呼吸感與張力；保持 3:2、2:3、2.35:1 與 1:1 原本畫幅，才能忠實傳達拍攝瞬間的構圖判斷。',
    en: 'The four edges in the viewfinder carry the tension of the moment; preserving 3:2, 2:3, 2.35:1, and 1:1 respects the original framing.',
    ja: 'ファインダーの四辺が構図の緊張感を決めるため、3:2や2:3、2.35:1などの原寸比率を尊重しています。',
  },
  chronicle: {
    'zh-CN':
      '2026 · 《河岸四季》独立摄影书出版\n2025 · 天津当代影像年展入选\n2024 · 《晨市》个人校园展',
    'zh-TW':
      '2026 · 《河岸四季》獨立攝影書出版\n2025 · 天津當代影像年展入選\n2024 · 《晨市》個人校園展',
    en: '2026 · Four Seasons by the River photobook\n2025 · Tianjin Contemporary Photo Annual\n2024 · Morning Market solo showcase',
    ja: '2026・写真集『河岸の四季』刊行\n2025・天津現代写真年展入選\n2024・個展『朝市』開催',
  },
  milestones: {
    'zh-CN':
      '2022 · 启动北方早市长期拍摄\n2024 · 完成河岸美术馆四季定点\n2026 · 整理并上线数字画册档案',
    'zh-TW':
      '2022 · 啟動北方早市長期拍攝\n2024 · 完成河岸美術館四季定點\n2026 · 整理並上線數字畫冊檔案',
    en: '2022 · Began northern market series\n2024 · Completed riverfront seasonal plates\n2026 · Published online monograph archive',
    ja: '2022・北方朝市シリーズ開始\n2024・美術館歩道橋の四季定点完了\n2026・デジタル写真集アーカイブ公開',
  },
  gear: {
    'zh-CN':
      '主机：Leica Q2 / Hasselblad X2D 100C\n镜头：28mm f/1.7 · 35mm f/1.4 · 55mm f/2.5\n印相：哈内姆勒纯棉艺术纸',
    'zh-TW':
      '主機：Leica Q2 / Hasselblad X2D 100C\n鏡頭：28mm f/1.7 · 35mm f/1.4 · 55mm f/2.5\n印相：哈內姆勒純棉藝術紙',
    en: 'Bodies: Leica Q2 / Hasselblad X2D 100C\nLenses: 28mm f/1.7 · 35mm f/1.4 · 55mm f/2.5\nPrints: Hahnemühle Photo Rag Cotton',
    ja: 'カメラ：Leica Q2 / Hasselblad X2D 100C\nレンズ：28mm f/1.7・35mm f/1.4・55mm f/2.5\nプリント：ハーネミューレ コットン紙',
  },
  equipment: {
    'zh-CN': 'Leica Q2 · Nikon Zf · Canon EOS R5 · 碳纤维三脚架',
    'zh-TW': 'Leica Q2 · Nikon Zf · Canon EOS R5 · 碳纖維三腳架',
    en: 'Leica Q2 · Nikon Zf · Canon EOS R5 · Carbon Tripod',
    ja: 'Leica Q2・Nikon Zf・Canon EOS R5・カーボン三脚',
  },
  lenses: {
    'zh-CN': '28mm f/1.7 · 35mm f/1.4 · 50mm f/1.8 · 80mm f/2.8',
    'zh-TW': '28mm f/1.7 · 35mm f/1.4 · 50mm f/1.8 · 80mm f/2.8',
    en: '28mm f/1.7 · 35mm f/1.4 · 50mm f/1.8 · 80mm f/2.8',
    ja: '28mm f/1.7・35mm f/1.4・50mm f/1.8・80mm f/2.8',
  },
  specs: {
    'zh-CN': '画幅：3:2 / 2:3 / 2.35:1 / 1:1 · 色彩：sRGB · 纸基：无酸收藏级',
    'zh-TW': '畫幅：3:2 / 2:3 / 2.35:1 / 1:1 · 色彩：sRGB · 紙基：無酸收藏級',
    en: 'Formats: 3:2 / 2:3 / 2.35:1 / 1:1 · Profile: sRGB · Archival Cotton',
    ja: '比率：3:2 / 2:3 / 2.35:1 / 1:1・sRGB・アーカイブ仕様',
  },
  spec: {
    'zh-CN': '35MM · F/2.8 · 1/500S · ISO 100',
    'zh-TW': '35MM · F/2.8 · 1/500S · ISO 100',
    en: '35MM · F/2.8 · 1/500S · ISO 100',
    ja: '35MM・F/2.8・1/500S・ISO 100',
  },
  'spec-stamp': {
    'zh-CN': 'ARCHIVE ED. 2026 · NO. 04',
    'zh-TW': 'ARCHIVE ED. 2026 · NO. 04',
    en: 'ARCHIVE ED. 2026 · NO. 04',
    ja: 'ARCHIVE ED. 2026・NO. 04',
  },
  'frame-code': {
    'zh-CN': 'FRAME 01 / 24 · 1200×800',
    'zh-TW': 'FRAME 01 / 24 · 1200×800',
    en: 'FRAME 01 / 24 · 1200×800',
    ja: 'FRAME 01 / 24・1200×800',
  },
  num: {
    'zh-CN': '01',
    'zh-TW': '01',
    en: '01',
    ja: '01',
  },
  year: {
    'zh-CN': '2026',
    'zh-TW': '2026',
    en: '2026',
    ja: '2026',
  },
  period: {
    'zh-CN': '2021 — 2026',
    'zh-TW': '2021 — 2026',
    en: '2021 — 2026',
    ja: '2021 — 2026',
  },
  dates: {
    'zh-CN': '2025.06 — 2026.01',
    'zh-TW': '2025.06 — 2026.01',
    en: '2025.06 — 2026.01',
    ja: '2025.06 — 2026.01',
  },
  'era-label': {
    'zh-CN': '冬季卷 · 2025–2026',
    'zh-TW': '冬季卷 · 2025–2026',
    en: 'WINTER FOLIO · 2025–2026',
    ja: '冬号・2025–2026',
  },
  line1: {
    'zh-CN': '光影秩序',
    'zh-TW': '光影秩序',
    en: 'ORDER OF LIGHT',
    ja: '光と秩序',
  },
  line2: {
    'zh-CN': '北方影像档案',
    'zh-TW': '北方影像檔案',
    en: 'NORTHERN ARCHIVE',
    ja: '北方写真アーカイブ',
  },
  'scope-1': {
    'zh-CN': '01 · 建筑与空间纪录：提供完整日照周期与黄昏蓝调成片交付。',
    'zh-TW': '01 · 建築與空間紀錄：提供完整日照週期與黃昏藍調成片交付。',
    en: '01 · Architecture & Spaces: Full daylight-to-dusk visual documentation.',
    ja: '01・建築・空間記録：日中から夕暮れまでの光の変化を収録。',
  },
  'scope-2': {
    'zh-CN': '02 · 人物肖像与专题：自然光环境拍摄，适合创作者与品牌画册。',
    'zh-TW': '02 · 人物肖像與專題：自然光環境拍攝，適合創作者與品牌畫冊。',
    en: '02 · Editorial Portraits: Natural-light sessions for artists and publications.',
    ja: '02・ポートレート特集：自然光で撮る作家・ブランド向けシリーズ。',
  },
  'scope-3': {
    'zh-CN': '03 · 限量收藏微喷：附亲笔编号与无酸装裱建议。',
    'zh-TW': '03 · 限量收藏微噴：附親筆編號與無酸裝裱建議。',
    en: '03 · Signed Archival Prints: Numbered editions on cotton rag paper.',
    ja: '03・限定プリント：エディション番号入りのアーカイブ印画。',
  },
  'qr-caption': {
    'zh-CN': '扫码联络工作室与档期预约',
    'zh-TW': '掃碼聯絡工作室與檔期預約',
    en: 'Scan for studio contact & booking',
    ja: 'スタジオ連絡・予約用コード',
  },
  caption: {
    'zh-CN': '自然光拍摄 · 保留原始画幅与细节反差',
    'zh-TW': '自然光拍攝 · 保留原始畫幅與細節反差',
    en: 'Natural light · Uncropped native aspect ratio',
    ja: '自然光撮影・原寸画角のまま収録',
  },
  meta: {
    'zh-CN': '2026 · 天津 / 沈阳 / 延吉 · 24 幅原片',
    'zh-TW': '2026 · 天津 / 瀋陽 / 延吉 · 24 幅原片',
    en: '2026 · Tianjin / Shenyang / Yanji · 24 Plates',
    ja: '2026・天津／瀋陽／延吉・全24図版',
  },
  note: {
    'zh-CN': '本页使用内置本地样片实时渲染，可直接在预览窗内滚动、点击或拖动交互控件体验效果。',
    'zh-TW': '本頁使用內建本地樣片即時渲染，可直接在預覽窗內捲動、點擊或拖曳互動控制項體驗效果。',
    en: 'Rendered locally with built-in photography samples. Scroll, click, or drag directly inside the preview.',
    ja: '内蔵ローカルサンプル写真でリアルタイム描画中。プレビュー内でスクロールや操作をお試しいただけます。',
  },
  notes: {
    'zh-CN': '常驻城市：天津\n主要方向：纪实摄影 / 建筑空间\n联络邮箱：studio@example.invalid',
    'zh-TW': '常駐城市：天津\n主要方向：紀實攝影 / 建築空間\n聯絡信箱：studio@example.invalid',
    en: 'Based in: Tianjin\nFocus: Documentary & Architecture\nContact: studio@example.invalid',
    ja: '拠点：天津\n分野：ドキュメンタリー／建築写真\n連絡先：studio@example.invalid',
  },
  details: {
    'zh-CN': '展览借调 · 出版授权 · 品牌委托拍摄\n回复周期：2 个工作日内',
    'zh-TW': '展覽借調 · 出版授權 · 品牌委託拍攝\n回覆週期：2 個工作天內',
    en: 'Exhibition loans · Licensing · Commissions\nResponse time: within 2 business days',
    ja: '展示貸出・出版許諾・撮影依頼\n返信目安：2営業日以内',
  },
  rows: {
    'zh-CN':
      '2026 | 河岸四季 | 建筑对照 | 12 幅\n2025 | 北方晨市 | 纪实连作 | 18 幅\n2024 | 校园秋光 | 宽银幕 | 9 幅',
    'zh-TW':
      '2026 | 河岸四季 | 建築對照 | 12 幅\n2025 | 北方晨市 | 紀實連作 | 18 幅\n2024 | 校園秋光 | 寬銀幕 | 9 幅',
    en: '2026 | Riverfront Seasons | Architecture | 12 Plates\n2025 | Morning Markets | Documentary | 18 Plates\n2024 | Autumn Campus | Panoramic | 9 Plates',
    ja: '2026 | 河岸の四季 | 建築対比 | 12点\n2025 | 北方の朝市 | ドキュメンタリー | 18点\n2024 | 秋の並木道 | ワイド | 9点',
  },
  schedule: {
    'zh-CN': '春季 · 华北城市建筑专题\n夏季 · 海岸光线田野拍摄\n秋冬 · 暗房印相与画册编排',
    'zh-TW': '春季 · 華北城市建築專題\n夏季 · 海岸光線田野拍攝\n秋冬 · 暗房印相與畫冊編排',
    en: 'Spring · Urban architecture commissions\nSummer · Coastal daylight studies\nAutumn/Winter · Archival printing & monographs',
    ja: '春・都市建築シリーズ\n夏・海岸の自然光記録\n秋冬・プリント制作と写真集編集',
  },
  credits: {
    'zh-CN': '摄影与编辑：林澈 · 纸张顾问：光影工坊 · 校色：北方暗房',
    'zh-TW': '攝影與編輯：林澈 · 紙張顧問：光影工坊 · 校色：北方暗房',
    en: 'Photography & Editing: Lin Che · Paper & Color: Northern Darkroom',
    ja: '写真・編集：林澈・製本・色校正：北方暗室',
  },
  'credits-line': {
    'zh-CN': '摄影 · 林澈 / 排版 · 光影档案馆 / 2026',
    'zh-TW': '攝影 · 林澈 / 排版 · 光影檔案館 / 2026',
    en: 'Photography · Lin Che / Editorial · Atelier Lumina / 2026',
    ja: '写真・林澈／編集・光影アーカイブ／2026',
  },
  credit: {
    'zh-CN': '林澈摄影档案 · 保留全部署名权',
    'zh-TW': '林澈攝影檔案 · 保留全部署名權',
    en: 'Lin Che Photo Archive · All rights reserved',
    ja: '林澈写真アーカイブ・無断転載禁',
  },
  colophon: {
    'zh-CN': '本站以原比例影像与系统字体排印，零外部资源依赖，确保长期稳定归档与阅读。',
    'zh-TW': '本站以原比例影像與系統字體排印，零外部資源依賴，確保長期穩定歸檔與閱讀。',
    en: 'Typeset with system fonts and uncropped photographs for durable, self-contained archiving.',
    ja: 'システム書体と原寸写真のみで構成された、長期保存に適した静かなアーカイブサイト。',
  },
  salutation: {
    'zh-CN': '致每一位停步观看的朋友：',
    'zh-TW': '致每一位停步觀看的朋友：',
    en: 'Dear visitor,',
    ja: 'ご覧くださる皆さまへ、',
  },
  signature: {
    'zh-CN': '林澈 · 写于初冬天津',
    'zh-TW': '林澈 · 寫於初冬天津',
    en: 'Lin Che · Tianjin, Early Winter',
    ja: '林澈・初冬の天津にて',
  },
};

export function sampleTextForInput(
  inputName: string,
  locale: PreviewLocale,
  options?: { readonly richText?: boolean },
): string {
  const exact = SEMANTIC_TEXT_TABLE[inputName];
  let base: string;
  if (exact !== undefined) {
    base = exact[locale];
  } else if (inputName.includes('title') || inputName.includes('head')) {
    base = SEMANTIC_TEXT_TABLE['title']![locale];
  } else if (
    inputName.includes('sub') ||
    inputName.includes('kicker') ||
    inputName.includes('tag')
  ) {
    base = SEMANTIC_TEXT_TABLE['subtitle']![locale];
  } else if (
    inputName.includes('note') ||
    inputName.includes('caption') ||
    inputName.includes('marginalia') ||
    inputName.includes('footnote') ||
    inputName.includes('annotation')
  ) {
    base = SEMANTIC_TEXT_TABLE['caption']![locale];
  } else if (
    inputName.includes('bio') ||
    inputName.includes('letter') ||
    inputName.includes('foreword') ||
    inputName.includes('preface') ||
    inputName.includes('manifesto') ||
    inputName.includes('practice') ||
    inputName.includes('method') ||
    inputName.includes('manual') ||
    inputName.includes('dialogue') ||
    inputName.includes('principles') ||
    inputName.includes('motifs') ||
    inputName.includes('overview') ||
    inputName.includes('echo') ||
    inputName.includes('copy') ||
    inputName.includes('bodies')
  ) {
    base = SEMANTIC_TEXT_TABLE['body']![locale];
  } else {
    base = SEMANTIC_TEXT_TABLE['note']![locale];
  }

  if (options?.richText === true && !base.includes('\n')) {
    return `${base}\n\n${SEMANTIC_TEXT_TABLE['caption']![locale]}`;
  }
  return base;
}
