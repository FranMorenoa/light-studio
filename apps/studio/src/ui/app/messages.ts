/**
 * Studio 界面文案（本树常量，zh-CN / en 两表）。
 *
 * 为什么不是 `@psb/i18n`：i18n 包管的是**诊断**文案（code → 句子）与 CLI 文本，
 * 工作台界面文案还没进它的目录；且 `apps/studio` 的 package.json（脚手架钉住）
 * 只声明了 `@psb/ui-kit`，F8 禁止 import 未声明的内部包。常量集中在本文件，
 * 汇流后若并入 i18n 目录，只动这一处（不散落硬编码）。
 *
 * 语言选择（ADR-0024）：启动时按 URL 的 `?lang=`（`en` → en，其余 zh-CN）定一次，
 * 写进模块级 `activeLang`；组件仍按 `messages.x.y` 取值，读到的就是当前语言。
 * **改语言要整页重载**——首版不做运行时切换。缺键回退 zh-CN，并在 dev 构建下
 * 打一行 console.warn，避免静默显示 `undefined`。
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

export const zhCNMessages = {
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
    collections: '合集',
    import: '导入',
    library: '素材库',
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
  timeline: {
    heading: '最近提交',
    loading: '正在读取提交…',
    empty: '还没有提交记录。',
    loadFailed: '提交记录读取失败',
  },
  works: {
    total: '共 {count} 件',
    emptyTitle: '还没有作品',
    emptyDescription: '先在素材区导入照片，再从照片建立单图或组照作品。',
    kindSingle: '单图',
    kindSeries: '组照',
    seriesCount: '组照 · {count} 张',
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
  series: {
    heading: '编辑组照',
    backToList: '返回作品列表',
    loading: '正在读取组照…',
    loadFailed: '读取组照失败',
    fileMissing: '文件不存在：{path}',
    titleLabel: '标题',
    membersHeading: '成员（按展示顺序）',
    memberCount: '共 {count} 张',
    moveUp: '上移',
    moveDown: '下移',
    setCover: '设为封面',
    coverMark: '封面',
    coverFollowsFirst: '封面跟随首张',
    removeMember: '移出成员',
    removeLastHint: '组照至少要有一张照片，最后一张不能移出。',
    save: '保存',
    saving: '保存中…',
    saved: '已保存。',
    saveFailed: '保存失败',
    dirty: '有未保存的修改',
    dissolveHeading: '解散整组',
    dissolve: '解散整组',
    dissolveConfirm: '确认解散？只删除这件组照作品，照片素材保留。',
    dissolveConfirmYes: '确认解散',
    dissolveCancel: '取消',
    dissolving: '正在解散…',
    dissolveBlocked: '解散失败，这件组照仍被页面引用，先在对应页面里移除引用',
    referencedPaths: '（引用文件：{paths}）',
    errorKinds: {
      usage: '参数或用法错误',
      precondition: '前置条件不满足（未连接或令牌失效）',
      schema: '数据不符合项目结构',
      diagnostics: '检查未通过',
      readonly: '当前只读，不能写入',
      locked: '项目被锁定',
      env: '本地环境不可用',
      internal: '程序内部错误',
      version: '版本不匹配',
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
    drop: {
      hint: '把照片或文件夹拖到这里，直接扫描',
      hover: '松开即扫描该目录',
      busy: '正在核对拖入的路径…',
      failures: {
        noProject: '还没有打开项目。',
        outsideRoot: '只能拖入项目文件夹之内的照片。',
        expectOneDirectory: '一次请拖入同一个文件夹（或同一文件夹里的多张照片）。',
        bridge: '拿不到拖入文件的路径（此功能只在桌面壳里可用）。',
      },
    },
  },
  library: {
    heading: '素材库',
    total: '共 {count} 份素材',
    searchLabel: '搜索素材',
    searchPlaceholder: '按文件名或标题过滤…',
    filterLabel: '类型',
    filterAll: '全部',
    filterImage: '图片',
    filterVideo: '视频',
    usageMark: '被引用',
    emptyTitle: '还没有素材',
    emptyDescription: '先在导入页把照片或视频加进项目，素材会出现在这里。',
    noMatchTitle: '没有匹配的素材',
    noMatchDescription: '换个关键词，或把类型筛选切回「全部」。',
    detailHeading: '素材详情',
    detailClose: '关闭',
    detailLoading: '正在读取引用信息…',
    detailLoadFailed: '读取素材详情失败',
    detailLabels: {
      dimensions: '尺寸',
      sha256: '指纹（sha256 前 8 位）',
    },
    usageHeading: '被引用',
    usageSingleLabel: '单图作品',
    usageSeriesLabel: '组照成员',
    usageNone: '还没有作品引用这份素材。',
    revealInFolder: '在文件夹中显示',
    selectAria: '选择「{title}」',
    selectedCount: '已选 {count} 张',
    createSeriesBarLabel: '建组照',
    createSeries: '建组照',
    creating: '正在建组照…',
    clearSelection: '取消选择',
    coverLabel: '封面',
    coverFollowFirst: '跟随首张',
    createFailed: '建组照失败',
  },
  collections: {
    heading: '合集',
    total: '共 {count} 个合集',
    emptyTitle: '还没有合集',
    emptyDescription: '建一个合集把作品组织起来；合集可以嵌套，先建根级再往里挂下级。',
    treeLabel: '合集树',
    memberCount: '{count} 件作品',
    createHeading: '建合集',
    nameLabel: '名称',
    namePlaceholder: '例如：山野',
    parentLabel: '父合集',
    parentRoot: '根级（无父合集）',
    create: '建合集',
    creating: '正在建合集…',
    createFailed: '建合集失败',
    detailHeading: '合集详情',
    detailEmpty: '在树里选一个合集查看与编辑。',
    renameLabel: '改名',
    rename: '保存名称',
    reparentLabel: '父合集',
    reparent: '保存父合集',
    reparentHint: '自己与自己的下级不会出现在候选里（合集树不能成环）。',
    moveUp: '上移',
    moveDown: '下移',
    worksHeading: '合集内作品',
    worksEmpty: '这个合集还没有作品。',
    deleteHeading: '删除合集',
    delete: '删除合集',
    deleteConfirm: '确认删除？只删除这条合集本身，里面的作品文件不受影响。',
    deleteConfirmYes: '确认删除',
    deleteCancel: '取消',
    deleting: '正在删除…',
    deleteBlocked: '删除失败：这个合集还有下级合集，先把它们移走或删除。',
    deleteChildren: '下级合集：{names}',
    saving: '保存中…',
    saved: '已保存。',
    saveFailed: '保存失败',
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
    editorHeading: '编辑页面',
    backToList: '返回页面列表',
    loading: '正在读取页面…',
    loadFailed: '读取页面失败',
    titleLabel: '标题',
    introLabel: '简介',
    introLocale: '（{locale}）',
    bodyLabel: '正文（Markdown）',
    navigationLabel: '进导航',
    withdrawnLabel: '撤下页面',
    withdrawnHint: '撤下后不进导航与站点地图，页面文件保留，可随时恢复。',
    modulesSection: {
      heading: '页面模块（按展示顺序）',
      empty: '这个页面还没有模块。',
      moveUp: '上移',
      moveDown: '下移',
      remove: '删除',
      removeConfirmTitle: '删除这个模块？',
      removeConfirmMessage: '确认删除「{label}」？保存后生效，删除前可继续编辑其它内容。',
      typeLabels: { catalog: '目录', section: '章节', gallery: '展列' },
      sourceLabels: { follow: '跟随合集', fixed: '固定作品' },
      entryCount: '{count} 项',
    },
    save: '保存',
    saving: '保存中…',
    saved: '已保存。',
    dirty: '有未保存的修改',
    fileMissing: '文件不存在：{path}',
    errorKinds: {
      usage: '参数或用法错误',
      precondition: '前置条件不满足（未连接或令牌失效）',
      schema: '数据不符合项目结构',
      diagnostics: '检查未通过',
      readonly: '当前只读，不能写入',
      locked: '项目被锁定',
      env: '本地环境不可用',
      internal: '程序内部错误',
      version: '版本不匹配',
    },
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
  publish: {
    heading: '发布',
    intro: '发布＝强制重建一次并写入正式目录 dist/<locale>/；预览产物（dist/.preview/）不会转正。',
    publish: '发布',
    publishing: '正在发布（{phase} {done}/{total}）…',
    phaseLabels: {
      queued: '排队中',
      precheck: '前置检查',
      write: '写入产物',
    },
    latestBuild: '最近构建',
    noBuild: '尚未构建',
    precheckRunning: '正在运行发布级检查…',
    precheckOk: '发布级检查无阻塞结论（{warnings} 条提示）。',
    precheckBlocked: '发布级检查有 {errors} 条阻塞、{warnings} 条提示；有阻塞的发布会整批拒绝。',
    precheckFailed: '发布级检查未完成（{kind}）。',
    blockingHeading: '阻塞项（{count}）',
    doneMessage: '发布完成。',
    recordHeading: '最近一次发布',
    recordNone: '还没有发布过。',
    recordLoading: '正在读取发布记录…',
    recordFailed: '发布记录读取失败（{kind}）。',
    publishIdLabel: 'publishId',
    buildIdLabel: 'buildId',
    previousLabel: '上一次发布',
    previousNone: '（首次发布）',
    publishedAtLabel: '发布时间',
    excludedHeading: '被排除实体（{count}）',
    blockingArchiveHeading: '阻塞留档（{count}）',
    decisionExclude: '决定：{decision}',
    failures: {
      usage: '参数或用法错误。',
      precondition: '前置条件不满足。',
      'precondition:manifest-mismatch': '清单与工作区不一致：构建之后内容又改过，重新发布即可。',
      'precondition:not-found': '还没有发布过。',
      'precondition:publish-in-progress': '已有一个发布在进行中，等它结束后再试。',
      schema: '数据不符合项目结构。',
      diagnostics: '有阻塞结论：按上方阻塞项处理后重试。',
      readonly: '当前只读，不能写入。',
      locked: '项目被另一个进程占用（或构建正在进行），稍后重试。',
      env: '本地环境不可用。',
      internal: '程序内部错误。',
      version: '项目结构版本比本程序新，先升级工具。',
    },
    failuresFallback: '发布失败（{kind}）。',
  },
  templates: {
    heading: '版式',
    intro: '换版式会校验现有内容是否放得下；通过后才改设置，不会自动重新构建。',
    loading: '正在读取版式清单…',
    loadFailed: '版式清单读取失败（{kind}）。',
    currentMark: '当前',
    swap: '换用此版式',
    swapping: '正在换版…',
    swapDone: '已换版式。',
    rebuildHint: '需要重新构建后才能在预览与发布里生效。',
    failures: {
      usage: '版式名不合法。',
      precondition: '当前状态不允许换版。',
      'precondition:not-found': '这个版式不存在或读不出来。',
      'precondition:incompatible': '现有内容在这个版式下放不下，先处理下列不兼容项。',
      'precondition:invalid-state': '当前版式本身读不出来，先在检查里处理模板问题。',
      locked: '项目被另一个进程占用，稍后重试。',
      env: '本地环境不可用。',
      internal: '程序内部错误。',
    },
    failuresFallback: '换版失败（{kind}）。',
    sourceBuiltin: '内置',
    sourceProject: '项目',
    revealFolder: '在文件夹中显示',
    copyHeading: '复制内置模板',
    copyIntro: '复制一份内置模板到项目的 templates/ 下再修改；复制不会自动切换版式。',
    copyFrom: '源模板',
    copyTo: '新模板 id',
    copyToHint: '只用小写字母、数字与连字符；项目里已有同名目录会被拒绝。',
    copyShadowHint: '与内置模板同名：复制后项目模板会整目录覆盖内置。',
    copy: '复制到项目',
    copying: '正在复制…',
    copyDone: '已复制 {id}。',
    copyFailures: {
      usage: '模板 id 不合法。',
      precondition: '当前状态不允许复制。',
      'precondition:not-found': '内置模板不存在或读不出来。',
      'precondition:target-not-empty': '项目里已有同名模板目录，先换个 id。',
      'precondition:invalid-state': '模板校验没通过，没有写入项目。',
      locked: '项目被另一个进程占用，稍后重试。',
      env: '本地环境不可用。',
      internal: '程序内部错误。',
    },
    copyFailuresFallback: '复制失败（{kind}）。',
  },
};

/** 两表的形状由 zh-CN 表推出；en 表用 `satisfies` 咬住，缺键/多键都是类型错。 */
export type UiMessages = typeof zhCNMessages;

export const enMessages = {
  app: {
    problemsBanner:
      '{count} content file(s) could not be read; see diagnostics on the right, then reload.',
    loading: 'Loading project…',
    loadFailed: 'Failed to load the project',
    readonly: 'Another process holds the project; the workbench is read-only.',
    navLabel: 'Workbench navigation',
  },
  nav: {
    project: 'Project',
    works: 'Works',
    collections: 'Collections',
    import: 'Import',
    library: 'Library',
    pages: 'Pages',
    settings: 'Settings',
    preview: 'Preview',
  },
  aside: {
    heading: 'Diagnostics',
    runCheck: 'Run check',
    checking: 'Checking…',
    empty: 'No check results yet. Edit content, then run a check; results appear here.',
  },
  overview: {
    localesLabel: 'Site locales',
    sourceLocaleLabel: 'Source locale',
    versionLabel: 'Project schema version',
    presetLabel: 'Template preset',
    appVersionLabel: 'App version',
    countsHeading: 'Content counts',
    countsLabels: { pages: 'pages', works: 'works', collections: 'collections', assets: 'assets' },
  },
  timeline: {
    heading: 'Recent commits',
    loading: 'Loading commits…',
    empty: 'No commits yet.',
    loadFailed: 'Failed to load commits',
  },
  works: {
    total: '{count} work(s)',
    emptyTitle: 'No works yet',
    emptyDescription: 'Import photos first, then create single or series works from them.',
    kindSingle: 'Single',
    kindSeries: 'Series',
    seriesCount: 'Series · {count} photo(s)',
    badges: {
      idle: 'Unchanged',
      dirty: 'Unsaved changes',
      saved: 'Saved',
      checked: 'Checked',
      fresh: 'Up to date',
      stale: 'Outdated',
      failed: 'Check failed',
    },
  },
  series: {
    heading: 'Edit series',
    backToList: 'Back to works',
    loading: 'Loading the series…',
    loadFailed: 'Failed to load the series',
    fileMissing: 'File not found: {path}',
    titleLabel: 'Title',
    membersHeading: 'Members (in display order)',
    memberCount: '{count} photo(s)',
    moveUp: 'Move up',
    moveDown: 'Move down',
    setCover: 'Set as cover',
    coverMark: 'Cover',
    coverFollowsFirst: 'Cover follows first photo',
    removeMember: 'Remove member',
    removeLastHint: 'A series needs at least one photo; the last one cannot be removed.',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    saveFailed: 'Save failed',
    dirty: 'Unsaved changes',
    dissolveHeading: 'Dissolve the series',
    dissolve: 'Dissolve the series',
    dissolveConfirm: 'Dissolve for sure? Only this series work is deleted; the photos stay.',
    dissolveConfirmYes: 'Dissolve',
    dissolveCancel: 'Cancel',
    dissolving: 'Dissolving…',
    dissolveBlocked:
      'Cannot dissolve: the series is still referenced by pages; remove the reference there first',
    referencedPaths: ' (referencing files: {paths})',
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
  import: {
    heading: 'Import photos',
    directoryLabel: 'Photo folder',
    directoryPlaceholder: 'Folder holding the photos, e.g. E:\\photos\\2026-spring',
    scan: 'Scan folder',
    scanning: 'Scanning…',
    apply: 'Import selected',
    applying: 'Importing…',
    createWorksLabel: 'Create one single work per photo',
    scanSummary: '{total} image file(s) in the folder, {count} importable.',
    selectedCount: '{count} selected',
    columns: {
      select: 'Select',
      fileName: 'File name',
      size: 'Dimensions',
      bytes: 'Size',
      duplicate: 'Duplicate',
    },
    duplicateMark: 'Same as an existing asset',
    emptyTitle: 'No importable photos',
    emptyDescription:
      'The folder has no jpg / jpeg / png / webp / avif photos, or they were all imported.',
    done: 'Import finished: {added} added, {skipped} skipped.',
    skippedHeading: 'Skipped files',
    skipReasons: {
      unsupported: 'Unsupported format',
      missing: 'File not found',
      duplicate: 'Duplicate asset',
    },
    scanFailed: 'Scan failed',
    applyFailed: 'Import failed',
    drop: {
      hint: 'Drop photos or a folder here to scan',
      hover: 'Release to scan the folder',
      busy: 'Checking dropped paths…',
      failures: {
        noProject: 'No project is open yet.',
        outsideRoot: 'Only photos inside the project folder can be dropped.',
        expectOneDirectory: 'Drop one folder at a time (or several photos from the same folder).',
        bridge: 'Cannot resolve dropped file paths (desktop shell only).',
      },
    },
  },
  library: {
    heading: 'Library',
    total: '{count} asset(s)',
    searchLabel: 'Search assets',
    searchPlaceholder: 'Filter by file name or title…',
    filterLabel: 'Type',
    filterAll: 'All',
    filterImage: 'Images',
    filterVideo: 'Videos',
    usageMark: 'In use',
    emptyTitle: 'No assets yet',
    emptyDescription: 'Import photos or videos first; they will appear here.',
    noMatchTitle: 'No matching assets',
    noMatchDescription: 'Try another keyword, or switch the type filter back to all.',
    detailHeading: 'Asset details',
    detailClose: 'Close',
    detailLoading: 'Loading usage…',
    detailLoadFailed: 'Failed to load asset details',
    detailLabels: {
      dimensions: 'Dimensions',
      sha256: 'Fingerprint (first 8 of sha256)',
    },
    usageHeading: 'Used by',
    usageSingleLabel: 'Single work',
    usageSeriesLabel: 'Series member of',
    usageNone: 'No work references this asset yet.',
    revealInFolder: 'Reveal in folder',
    selectAria: 'Select "{title}"',
    selectedCount: '{count} selected',
    createSeriesBarLabel: 'Create series',
    createSeries: 'Create series',
    creating: 'Creating the series…',
    clearSelection: 'Clear selection',
    coverLabel: 'Cover',
    coverFollowFirst: 'Follow first photo',
    createFailed: 'Could not create the series',
  },
  collections: {
    heading: 'Collections',
    total: '{count} collection(s)',
    emptyTitle: 'No collections yet',
    emptyDescription:
      'Create a collection to organise works; collections nest, so start with a root and add children.',
    treeLabel: 'Collection tree',
    memberCount: '{count} work(s)',
    createHeading: 'Create collection',
    nameLabel: 'Name',
    namePlaceholder: 'e.g. Mountains',
    parentLabel: 'Parent collection',
    parentRoot: 'Root (no parent)',
    create: 'Create collection',
    creating: 'Creating the collection…',
    createFailed: 'Could not create the collection',
    detailHeading: 'Collection details',
    detailEmpty: 'Select a collection in the tree to view and edit it.',
    renameLabel: 'Rename',
    rename: 'Save name',
    reparentLabel: 'Parent collection',
    reparent: 'Save parent',
    reparentHint:
      'The collection itself and its descendants are not offered (the tree stays acyclic).',
    moveUp: 'Move up',
    moveDown: 'Move down',
    worksHeading: 'Works in this collection',
    worksEmpty: 'No works in this collection yet.',
    deleteHeading: 'Delete collection',
    delete: 'Delete collection',
    deleteConfirm:
      'Delete for sure? Only this collection entry is removed; the work files inside are untouched.',
    deleteConfirmYes: 'Delete',
    deleteCancel: 'Cancel',
    deleting: 'Deleting…',
    deleteBlocked:
      'Cannot delete: this collection still has child collections; move or delete them first.',
    deleteChildren: 'Child collections: {names}',
    saving: 'Saving…',
    saved: 'Saved.',
    saveFailed: 'Save failed',
  },
  pages: {
    columns: { title: 'Title', kind: 'Kind', order: 'Order', navigation: 'Nav', life: 'State' },
    inNavigation: 'In navigation',
    notInNavigation: 'Not in navigation',
    active: 'Live',
    withdrawn: 'Withdrawn',
    kindLabels: {
      home: 'Home',
      about: 'About',
      gallery: 'Gallery',
      'detail-preset': 'Detail preset',
      custom: 'Custom',
    },
    emptyTitle: 'No pages yet',
    emptyDescription:
      'Home, About and Gallery pages are created when the project is initialised; you can add more.',
    editorHeading: 'Edit page',
    backToList: 'Back to pages',
    loading: 'Loading the page…',
    loadFailed: 'Failed to load the page',
    titleLabel: 'Title',
    introLabel: 'Intro',
    introLocale: ' ({locale})',
    bodyLabel: 'Body (Markdown)',
    navigationLabel: 'Show in navigation',
    withdrawnLabel: 'Withdraw the page',
    withdrawnHint:
      'A withdrawn page leaves the navigation and the sitemap; the file is kept and can be restored.',
    modulesSection: {
      heading: 'Page modules (in display order)',
      empty: 'This page has no modules yet.',
      moveUp: 'Move up',
      moveDown: 'Move down',
      remove: 'Remove',
      removeConfirmTitle: 'Remove this module?',
      removeConfirmMessage:
        'Remove "{label}"? It takes effect on save; you can keep editing before saving.',
      typeLabels: { catalog: 'Catalog', section: 'Section', gallery: 'Gallery' },
      sourceLabels: { follow: 'Follows a collection', fixed: 'Fixed works' },
      entryCount: '{count} item(s)',
    },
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
  settings: {
    readOnlyBanner: 'Only the deploy base path is editable here; other fields open in later waves.',
    readOnlyHeading: 'Site info (read-only)',
    tableColumns: { field: 'Field', value: 'Value' },
    rows: {
      name: 'Name',
      author: 'Author',
      sourceLocale: 'Source locale',
      locales: 'Site locales',
      preset: 'Template preset',
    },
    basePathLabel: 'Deploy base path (basePath)',
    basePathHint:
      'Leave empty to deploy at the root; otherwise start with / and do not end with /.',
    save: 'Save',
    saving: 'Saving…',
    saved: 'Saved.',
    saveFailed: 'Save failed',
  },
  preview: {
    build: 'Build preview',
    refresh: 'Refresh',
    statusReady: 'Preview is ready.',
    statusMissing: 'No preview artefacts yet; click "Build preview" first.',
    statusUnreachable: 'Preview service unreachable (server not running or port not proxied).',
    statusUnknown: 'Probing preview status…',
    buildSubmitting: 'Submitting the build…',
    buildSubmitted: 'Build submitted; click "Refresh" when it finishes.',
    buildFailed: 'Could not submit the build.',
    buildRunning: 'Building preview ({phase} {done}/{total})…',
    buildReady: 'Build finished; the preview was refreshed automatically.',
    buildFailedDetail: 'Build failed ({kind}); fix it and retry.',
    phaseLabels: {
      queued: 'Queued',
      precheck: 'Pre-check',
      write: 'Writing artefacts',
    },
    pendingTitle: 'Preview is not ready yet',
    pendingDescription:
      'The preview is a temporary build stored apart from the published artefacts; the site is embedded here once built.',
  },
  publish: {
    heading: 'Publish',
    intro:
      'Publishing rebuilds from scratch into the formal dist/<locale>/; the preview under dist/.preview/ is never promoted.',
    publish: 'Publish',
    publishing: 'Publishing ({phase} {done}/{total})…',
    phaseLabels: {
      queued: 'Queued',
      precheck: 'Pre-check',
      write: 'Writing artefacts',
    },
    latestBuild: 'Latest build',
    noBuild: 'Not built yet',
    precheckRunning: 'Running the publish-level checks…',
    precheckOk: 'Publish-level checks pass ({warnings} notes).',
    precheckBlocked:
      '{errors} blocking and {warnings} note(s); a publish with blockers is rejected as a whole.',
    precheckFailed: 'Publish-level checks failed to run ({kind}).',
    blockingHeading: 'Blockers ({count})',
    doneMessage: 'Publish finished.',
    recordHeading: 'Latest publish',
    recordNone: 'Nothing published yet.',
    recordLoading: 'Loading the publish record…',
    recordFailed: 'Could not read the publish record ({kind}).',
    publishIdLabel: 'publishId',
    buildIdLabel: 'buildId',
    previousLabel: 'Previous publish',
    previousNone: '(first publish)',
    publishedAtLabel: 'Published at',
    excludedHeading: 'Excluded entities ({count})',
    blockingArchiveHeading: 'Blocking archive ({count})',
    decisionExclude: 'Decision: {decision}',
    failures: {
      usage: 'Usage error.',
      precondition: 'Precondition not met.',
      'precondition:manifest-mismatch':
        'The manifest does not match the workspace: content changed after the build; publish again.',
      'precondition:not-found': 'Nothing published yet.',
      'precondition:publish-in-progress': 'A publish is already running; wait for it to finish.',
      schema: 'Data does not match the project schema.',
      diagnostics: 'Blocking findings remain: resolve them above and retry.',
      readonly: 'Read-only; writing is not allowed.',
      locked: 'The project is held by another process (or a build is running); retry later.',
      env: 'Local environment unavailable.',
      internal: 'Internal error.',
      version: 'The project schema is newer than this tool; upgrade first.',
    },
    failuresFallback: 'Publish failed ({kind}).',
  },
  templates: {
    heading: 'Template',
    intro:
      'Switching templates checks whether existing content still fits; the setting changes only after it passes, and nothing is rebuilt automatically.',
    loading: 'Loading the template list…',
    loadFailed: 'Could not load the template list ({kind}).',
    currentMark: 'current',
    swap: 'Use this template',
    swapping: 'Switching…',
    swapDone: 'Template switched.',
    rebuildHint: 'Rebuild to make it visible in preview and publishing.',
    failures: {
      usage: 'Invalid template id.',
      precondition: 'The current state does not allow a switch.',
      'precondition:not-found': 'This template does not exist or cannot be read.',
      'precondition:incompatible':
        'Existing content does not fit this template; resolve the items below.',
      'precondition:invalid-state':
        'The current template itself cannot be read; fix the template findings first.',
      locked: 'The project is held by another process; retry later.',
      env: 'Local environment unavailable.',
      internal: 'Internal error.',
    },
    failuresFallback: 'Template switch failed ({kind}).',
    sourceBuiltin: 'built-in',
    sourceProject: 'project',
    revealFolder: 'Reveal in folder',
    copyHeading: 'Copy a built-in template',
    copyIntro:
      'Copy a built-in template into the project’s templates/ folder before editing it; copying does not switch the current template.',
    copyFrom: 'Source template',
    copyTo: 'New template id',
    copyToHint:
      'Lowercase letters, digits and hyphens only; an existing project folder with the same name is rejected.',
    copyShadowHint:
      'Same id as a built-in template: the project copy will override the built-in one entirely.',
    copy: 'Copy into project',
    copying: 'Copying…',
    copyDone: 'Copied {id}.',
    copyFailures: {
      usage: 'Invalid template id.',
      precondition: 'The current state does not allow copying.',
      'precondition:not-found': 'The built-in template does not exist or cannot be read.',
      'precondition:target-not-empty':
        'The project already has a template folder with this id; choose another id.',
      'precondition:invalid-state': 'The template failed validation; nothing was written.',
      locked: 'The project is held by another process; retry later.',
      env: 'Local environment unavailable.',
      internal: 'Internal error.',
    },
    copyFailuresFallback: 'Copy failed ({kind}).',
  },
} as const satisfies UiMessages;

/** 工作台界面的语言键（URL `?lang=` 只认这两个；缺省 zh-CN）。 */
export type StudioLang = 'zh-CN' | 'en';

const TABLES: Readonly<Record<StudioLang, UiMessages>> = {
  'zh-CN': zhCNMessages,
  en: enMessages,
};

let activeLang: StudioLang = 'zh-CN';

/** 启动时定一次语言（`bootstrap.tsx` / 测试调用）；不要在渲染中调用。 */
export function setUiLanguage(lang: StudioLang): void {
  activeLang = lang;
}

/** 当前语言（作品编辑页按它取自己的双语表）。 */
export function uiLanguage(): StudioLang {
  return activeLang;
}

/** URL `search` → 语言键：只认 `?lang=en`，其余一律 zh-CN（不猜别的写法）。 */
export function resolveUiLanguage(search: string): StudioLang {
  return new URLSearchParams(search).get('lang') === 'en' ? 'en' : 'zh-CN';
}

/**
 * 界面文案的取值入口：`messages.x.y` 读的是当前语言。
 *
 * 用 Proxy 而不是给每个组件加 `t` 参数：既有十个组件都按 `messages.x` 直接取值，
 * 改签名会把本轮改动摊到每个文件；语言启动时定死、整页重载才变，读时转发不引入
 * 渲染期可变状态。缺键回退 zh-CN（两表键集相等由单测咬住）。
 */
export const messages: UiMessages = new Proxy(zhCNMessages, {
  get(_target, key: string | symbol): unknown {
    const table = TABLES[activeLang] as Record<string | symbol, unknown>;
    const value = table[key];
    if (value !== undefined) {
      return value;
    }
    if (import.meta.env.DEV === true) {
      console.warn(`[studio:i18n] ${String(key)} 在 ${activeLang} 表里缺键，回退 zh-CN`);
    }
    return (zhCNMessages as Record<string | symbol, unknown>)[key];
  },
});

const zhErrorKindLabels = {
  usage: '参数或用法错误',
  precondition: '前置条件不满足（未连接或令牌失效）',
  schema: '数据不符合项目结构',
  diagnostics: '检查未通过',
  readonly: '当前只读，不能写入',
  locked: '项目被锁定',
  env: '本地环境不可用',
  internal: '程序内部错误',
  version: '版本不匹配',
} as const satisfies Readonly<Record<ErrorKind, string>>;

const enErrorKindLabels = {
  usage: 'Invalid request',
  precondition: 'Precondition failed (not connected or token expired)',
  schema: 'Data does not match the project schema',
  diagnostics: 'Check did not pass',
  readonly: 'Read-only, cannot write',
  locked: 'Project is locked',
  env: 'Local environment unavailable',
  internal: 'Internal error',
  version: 'Version mismatch',
} as const satisfies Readonly<Record<ErrorKind, string>>;

/** `errorKind`（skill-commands.md §3.4 九值）→ 界面上的一句话（按当前语言）。 */
export const errorKindLabels: Readonly<Record<ErrorKind, string>> = new Proxy(zhErrorKindLabels, {
  get(_target, key: string): string {
    const table: Record<string, string> =
      activeLang === 'en' ? enErrorKindLabels : zhErrorKindLabels;
    return table[key] ?? zhErrorKindLabels[key as ErrorKind];
  },
});

/**
 * 作品编辑页（Wave 2 `features/work-editor`）的双语文案。
 *
 * 为什么单独一张表而不是并进上面的 `messages`：编辑页是唯一带显式 `lang` 属性的
 * 页面（`WorkEditorPage` 的 props），表形状与界面壳不同；等界面文案整体进 i18n
 * 目录时一起搬。`errorKinds` 的 zh-CN 直接复用上面的 zh 表。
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
    errorKinds: zhErrorKindLabels,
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
    errorKinds: enErrorKindLabels,
  },
};
