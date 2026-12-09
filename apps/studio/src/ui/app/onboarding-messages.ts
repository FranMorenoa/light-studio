import { messages } from './messages.js';
import type { StarterTemplateId } from './onboarding-helpers.js';

export interface StarterTemplateDetailCopy {
  readonly pages: readonly string[];
  readonly look: string;
}

export interface OnboardingExtraCopy {
  readonly serverPill: string;
  readonly themeToLight: string;
  readonly themeToDark: string;
  readonly securityBarLogin: string;
  readonly securityBarSetup: string;
  readonly lockoutHintActive: string;
  readonly languageLabel: string;
  readonly languageCurrent: string;
  readonly languageHint: string;
  readonly previewSummaryTitle: string;
  readonly previewHeadingPages: string;
  readonly previewHeadingLook: string;
  readonly previewToggleShow: string;
  readonly previewToggleHide: string;
  readonly starterDetails: Readonly<Record<StarterTemplateId, StarterTemplateDetailCopy>>;
  readonly dropzonePrompt: string;
  readonly dropzoneSub: string;
  readonly clearFile: string;
}

const zhCNExtraCopy: OnboardingExtraCopy = {
  serverPill: '自托管工作台',
  themeToLight: '浅色界面',
  themeToDark: '深色界面',
  securityBarLogin: '连续输错 5 次将暂停登录 15 分钟 · 已启用安全会话保护',
  securityBarSetup: '管理密码仅用于解锁当前自托管工作台，建议不少于 8 位',
  lockoutHintActive: '为保护网站与图库安全，当前暂时锁定，倒计时结束后会自动恢复输入。',
  languageLabel: '默认语言',
  languageCurrent: '仅简体中文',
  languageHint: '新建后随时可在工作台「设置 → 多语言与目录」里增加英文版本。',
  previewSummaryTitle: '当前搭配结构与风格',
  previewHeadingPages: '初始页面构成',
  previewHeadingLook: '视觉与排版特点',
  previewToggleShow: '展开搭配详情',
  previewToggleHide: '收起搭配详情',
  starterDetails: {
    'photography-portfolio': {
      pages: ['首页', '精选作品集', '专题故事', '关于与联系'],
      look: '暗房炭黑底色 · 极简底轨按钮 · 现代无衬线与衬线混排',
    },
    'swiss-editorial-portfolio': {
      pages: ['封面目录页', '刊物专栏', '双拼对照集', '作者档案与联系'],
      look: '暖纸白画布 · 建筑细线分栏 · 编目档案排版',
    },
    'soft-minimal-gallery': {
      pages: ['画廊首页', '原比例瀑布流', '单作细览页', '联系与约拍'],
      look: '美术馆柔光白 · 微弧边角 · 大留白呼吸感',
    },
    'darkroom-narrative': {
      pages: ['影调序幕', '时间轴暗房长卷', '底片检视厅', '关于与展览'],
      look: '深墨暗房影调 · 柔雾渐变转场 · 检片剧场体验',
    },
    'swiss-exhibition-chronicle': {
      pages: ['折屏展厅入口', '空间长廊专题', '跨年时间轴', '履历与联系'],
      look: '影院深灰 · 折屏开场视窗 · 结构化编年刻度',
    },
    'soft-minimal-monograph': {
      pages: ['藏书扉页导览', '主题画册目录', '光桌看片台', '出版与联系'],
      look: '柔光暖纸 · 柔雾胶囊按钮 · 藏书级跨页阅读节奏',
    },
    blank: {
      pages: ['基础首页'],
      look: '干净素底骨架 · 自由增减页面与栏目结构',
    },
  },
  dropzonePrompt: '把 .tar.gz 或 .tgz 备份包拖到这里，或点击选择文件',
  dropzoneSub: '恢复时会自动校验备份完整度并补齐历史记录，不会保留或覆盖旧登录凭据。',
  clearFile: '清除重选',
};

const enExtraCopy: OnboardingExtraCopy = {
  serverPill: 'Self-hosted Workbench',
  themeToLight: 'Light theme',
  themeToDark: 'Dark theme',
  securityBarLogin: 'Locks for 15 minutes after 5 failed attempts · Protected session cookie',
  securityBarSetup: 'This password protects access to your self-hosted studio workbench.',
  lockoutHintActive:
    'Sign-in is temporarily paused to protect your library and unlocks automatically when the timer reaches zero.',
  languageLabel: 'Default language',
  languageCurrent: 'Simplified Chinese',
  languageHint: 'Additional site languages can be enabled anytime later in Site Settings.',
  previewSummaryTitle: 'Selected starter structure & look',
  previewHeadingPages: 'Starter pages',
  previewHeadingLook: 'Visual & typography',
  previewToggleShow: 'Show starter details',
  previewToggleHide: 'Hide starter details',
  starterDetails: {
    'photography-portfolio': {
      pages: ['Home', 'Selected Works', 'Photo Essay', 'About & Contact'],
      look: 'Darkroom charcoal ground, crisp captions, balanced editorial pairing.',
    },
    'swiss-editorial-portfolio': {
      pages: ['Index Cover', 'Editorial Columns', 'Diptych Pairs', 'Profile & Contact'],
      look: 'Warm paper ground, crisp Swiss hairlines, catalog typography.',
    },
    'soft-minimal-gallery': {
      pages: ['Gallery Home', 'Aspect Grid', 'Work Detail', 'Contact'],
      look: 'Soft museum white, gentle corners, generous breathing room.',
    },
    'darkroom-narrative': {
      pages: ['Opening Plate', 'Timeline Scroll', 'Negative Theater', 'Exhibition Note'],
      look: 'Deep darkroom ink, soft tone transitions, theatrical sequence.',
    },
    'swiss-exhibition-chronicle': {
      pages: ['Folding Stage', 'Corridor Essays', 'Chronicle Axis', 'CV & Contact'],
      look: 'Cinema slate, folded viewport opening, chronological ticks.',
    },
    'soft-minimal-monograph': {
      pages: ['Monograph Title', 'Slipcase Index', 'Light-table', 'Colophon'],
      look: 'Warm archival paper, pill navigation, book-like pacing.',
    },
    blank: {
      pages: ['Starter Home'],
      look: 'Minimal clean frame ready to compose from scratch.',
    },
  },
  dropzonePrompt: 'Drop a .tar.gz or .tgz backup archive here, or pick a file',
  dropzoneSub:
    'Archive integrity and version history are prepared safely without exposing old tokens.',
  clearFile: 'Clear selection',
};

export function getOnboardingCopy(): OnboardingExtraCopy {
  return messages.auth.loginSubmit === 'Sign in' ? enExtraCopy : zhCNExtraCopy;
}
