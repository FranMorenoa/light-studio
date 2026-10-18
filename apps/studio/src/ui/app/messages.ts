/**
 * Studio 界面文案（本树常量，zh-CN）。
 *
 * 为什么不是 `@psb/i18n`：i18n 包管的是**诊断**文案（code → 句子）与 CLI 文本，
 * 工作台界面文案还没进它的目录；且 `apps/studio` 的 package.json（脚手架钉住）
 * 只声明了 `@psb/ui-kit`，F8 禁止 import 未声明的内部包。常量集中在本文件，
 * 汇流后若并入 i18n 目录，只动这一处（不散落硬编码）。
 */

import type { ErrorKind } from '../data/types.js';

/** `{name}` 形占位符的唯一插值实现；缺键保留 `{name}` 原样，方便发现漏传。 */
export function interpolate(
  template: string,
  params: Readonly<Record<string, string | number>>,
): string {
  return template.replace(/\{([A-Za-z0-9_]+)\}/g, (match, key: string) => {
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}

export const messages = {
  app: {
    problemsBanner: '有 {count} 个内容文件读不懂，见右栏诊断；修好文件后刷新。',
    loading: '正在读取项目…',
    loadFailed: '读取项目失败',
    readonly: '项目正被另一个进程占用，界面切到只读。',
    navLabel: '工作台导航',
  },
  nav: {
    project: '项目',
    works: '作品',
    import: '导入',
    pages: '页面',
    settings: '设置',
    preview: '预览',
  },
  aside: {
    heading: '诊断',
    runCheck: '运行检查',
    checking: '检查中…',
    empty: '还没有检查结论。改完内容点「运行检查」，结果会列在这里。',
  },
  overview: {
    localesLabel: '站点语言',
    sourceLocaleLabel: '源语言',
    versionLabel: '项目结构版本',
    presetLabel: '模板预设',
    appVersionLabel: '应用版本',
    countsHeading: '内容计数',
    countsLabels: { pages: '页面', works: '作品', collections: '合集', assets: '素材' },
  },
  works: {
    total: '共 {count} 件',
    emptyTitle: '还没有作品',
    emptyDescription: '先在素材区导入照片，再从照片建立单图或组照作品。',
    kindSingle: '单图',
    kindSeries: '组照',
    badges: {
      idle: '未改动',
      dirty: '有未保存修改',
      saved: '已保存',
      checked: '已检查',
      fresh: '结论最新',
      stale: '结论过期',
      failed: '检查失败',
    },
  },
  import: {
    heading: '导入素材',
    directoryLabel: '照片目录',
    directoryPlaceholder: '照片所在的文件夹，例如 E:\\照片\\2026 春季扫街',
    scan: '扫描目录',
    scanning: '扫描中…',
    apply: '导入所选',
    applying: '导入中…',
    createWorksLabel: '每张照片建一个单图作品',
    scanSummary: '目录里共 {total} 个图片文件，可导入 {count} 张。',
    selectedCount: '已选 {count} 张',
    columns: {
      select: '选择',
      fileName: '文件名',
      size: '尺寸',
      bytes: '大小',
      duplicate: '重复',
    },
    duplicateMark: '与已有素材相同',
    emptyTitle: '没有可导入的照片',
    emptyDescription: '目录里没有 jpg / jpeg / png / webp / avif 照片，或都已被导入过。',
    done: '导入完成：新增 {added} 张，跳过 {skipped} 张。',
    skippedHeading: '跳过的文件',
    skipReasons: {
      unsupported: '不支持的格式',
      missing: '文件不存在',
      duplicate: '重复素材',
    },
    scanFailed: '扫描失败',
    applyFailed: '导入失败',
  },
  pages: {
    columns: { title: '标题', kind: '类型', order: '顺序', navigation: '导航', life: '状态' },
    inNavigation: '在导航',
    notInNavigation: '不在导航',
    active: '在用',
    withdrawn: '已撤下',
    kindLabels: {
      home: '首页',
      about: '关于',
      gallery: '展列页',
      'detail-preset': '详情预设',
      custom: '自定义',
    },
    emptyTitle: '还没有页面',
    emptyDescription: '首页、关于与展列页在项目初始化时生成，也可以自建页面。',
  },
  settings: {
    readOnlyBanner: '本页只有部署子路径可改；其余字段等后续波次开放编辑。',
    readOnlyHeading: '站点信息（只读）',
    tableColumns: { field: '字段', value: '值' },
    rows: {
      name: '名称',
      author: '作者',
      sourceLocale: '源语言',
      locales: '站点语言',
      preset: '模板预设',
    },
    basePathLabel: '部署子路径（basePath）',
    basePathHint: '留空部署在根路径；填写时以 / 开头、不以 / 结尾。',
    save: '保存',
    saving: '保存中…',
    saved: '已保存。',
    saveFailed: '保存失败',
  },
  preview: {
    build: '构建预览',
    refresh: '刷新',
    statusReady: '预览已就绪。',
    statusMissing: '还没有预览产物，先点「构建预览」。',
    statusUnreachable: '预览服务不可达（服务未启动或端口未反代）。',
    statusUnknown: '正在探测预览状态…',
    buildSubmitting: '正在提交构建…',
    buildSubmitted: '构建已提交，完成后点「刷新」查看。',
    buildFailed: '构建提交失败。',
    buildRunning: '正在构建预览（{phase} {done}/{total}）…',
    buildReady: '构建完成，预览已自动刷新。',
    buildFailedDetail: '构建失败（{kind}），修好后重试。',
    phaseLabels: {
      queued: '排队中',
      precheck: '前置检查',
      write: '写入产物',
    },
    pendingTitle: '预览还没有就绪',
    pendingDescription: '预览是临时构建，与已发布产物分开存放；构建完成后这里会内嵌展示站点。',
  },
} as const;

/** `errorKind`（skill-commands.md §3.4 九值）→ 界面上的一句话。 */
export const errorKindLabels = {
  usage: '参数或用法错误',
  precondition: '前置条件不满足（未连接或令牌失效）',
  schema: '数据不符合项目结构',
  diagnostics: '检查未通过',
  readonly: '当前只读，不能写入',
  locked: '项目被锁定',
  env: '本地环境不可用',
  internal: '程序内部错误',
  version: '版本不匹配',
} as const;

/** 工作台界面的语言键；首版只有源语言 zh-CN 在用，en 随 work-editor 一起备好。 */
export type StudioLang = 'zh-CN' | 'en';

/**
 * 作品编辑页（Wave 2 `features/work-editor`）的双语文案。
 *
 * 为什么单独一张表而不是并进上面的 `messages`：既有文案全是 zh-CN 单语直取
 * （`messages.app.loading`），本功能是第一处要求 zh/en 两份的界面；等汇流后
 * 界面文案整体进 i18n 目录时，只搬这一张表。`errorKinds` 的 zh-CN 直接复用
 * `errorKindLabels`（同一件事只有一处权威）。
 */
export const workEditorMessages: Readonly<
  Record<
    StudioLang,
    {
      heading: string;
      backToList: string;
      loading: string;
      loadFailed: string;
      titleLabel: string;
      bodyLabel: string;
      save: string;
      saving: string;
      saved: string;
      dirty: string;
      fileMissing: string;
      errorKinds: Readonly<Record<ErrorKind, string>>;
    }
  >
> = {
  'zh-CN': {
    heading: '编辑作品',
    backToList: '返回作品列表',
    loading: '正在读取作品…',
    loadFailed: '读取作品失败',
    titleLabel: '标题',
    bodyLabel: '正文（Markdown）',
    save: '保存',
    saving: '保存中…',
    saved: '已保存。',
    dirty: '有未保存的修改',
    fileMissing: '文件不存在：{path}',
    errorKinds: { ...errorKindLabels },
  },
  en: {
    heading: 'Edit work',
    backToList: 'Back to works',
    loading: 'Loading work…',
    loadFailed: 'Failed to load the work',
    titleLabel: 'Title',
    bodyLabel: 'Body (Markdown)',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    dirty: 'Unsaved changes',
    fileMissing: 'File not found: {path}',
    errorKinds: {
      usage: 'Invalid request',
      precondition: 'Precondition failed (not connected or token expired)',
      schema: 'Data does not match the project schema',
      diagnostics: 'Check did not pass',
      readonly: 'Read-only, cannot write',
      locked: 'Project is locked',
      env: 'Local environment unavailable',
      internal: 'Internal error',
      version: 'Version mismatch',
    },
  },
};
