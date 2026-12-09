/**
 * U3 阶段专用中英双语文案表：统一管理「概览 / 照片与作品 / 导入照片 / 合集管理 / 作品精编」
 * 的新增界面文字。严禁工程术语、内部版本代号与大厂黑话，只用摄影师日常能直接理解的表达。
 */
import { uiLanguage } from '../../app/messages.js';

export interface U3CopyBundle {
  readonly common: {
    readonly readonlyBanner: string;
    readonly saving: string;
    readonly save: string;
    readonly saved: string;
    readonly cancel: string;
    readonly close: string;
    readonly confirm: string;
    readonly searchClear: string;
    readonly untitledPhoto: string;
    readonly untitledWork: string;
    readonly noDate: string;
  };
  readonly overview: {
    readonly importPhotos: string;
    readonly editPages: string;
    readonly revealFolder: string;
    readonly openPublish: string;
    readonly changelogHeading: string;
    readonly changelogToggleOpen: string;
    readonly changelogToggleClose: string;
    readonly changelogEmpty: string;
    readonly changelogLoading: string;
    readonly changelogFailed: string;
    readonly recentViewAll: string;
    readonly bilingualLabel: string;
    readonly singleLangLabel: string;
  };
  readonly media: {
    readonly heading: string;
    readonly tabAll: string;
    readonly tabSingle: string;
    readonly tabSeries: string;
    readonly tabUnexhibited: string;
    readonly rescanExif: string;
    readonly rescanning: string;
    readonly rescanDone: string;
    readonly newSeries: string;
    readonly importAction: string;
    readonly collapseInspector: string;
    readonly expandInspector: string;
    readonly searchPlaceholder: string;
    readonly aspectAll: string;
    readonly aspectLandscape: string;
    readonly aspectPortrait: string;
    readonly aspectSquare: string;
    readonly statusAll: string;
    readonly statusVisible: string;
    readonly statusHidden: string;
    readonly viewGrid: string;
    readonly viewList: string;
    readonly selectAll: string;
    readonly clearSelection: string;
    readonly selectItemLabel: string;
    readonly kindSingle: string;
    readonly kindSeries: string;
    readonly kindSeriesCount: string;
    readonly kindUnexhibited: string;
    readonly hiddenTag: string;
    readonly dirtyTag: string;
    readonly emptyTitle: string;
    readonly emptyDesc: string;
    readonly emptyFilteredTitle: string;
    readonly emptyFilteredDesc: string;
    readonly clearFilters: string;
    readonly inspectorEmptyTitle: string;
    readonly inspectorEmptyDesc: string;
    readonly inspectorLoading: string;
    readonly zoomPhoto: string;
    readonly openDetailEditor: string;
    readonly openSeriesEditor: string;
    readonly titleLabel: string;
    readonly titleCount: string;
    readonly visibleSwitchLabel: string;
    readonly visibleOnHint: string;
    readonly visibleOffHint: string;
    readonly storyLabel: string;
    readonly storyPlaceholder: string;
    readonly assetDescLabel: string;
    readonly assetDescPlaceholder: string;
    readonly locationLabel: string;
    readonly locationPlaceholder: string;
    readonly collectionsLabel: string;
    readonly collectionsNone: string;
    readonly addToCollectionBtn: string;
    readonly seriesMembersHeading: string;
    readonly seriesMembersViewAll: string;
    readonly exhibitSingleBtn: string;
    readonly exhibitingSingle: string;
    readonly deleteWorkBtn: string;
    readonly deleteWorkConfirmTitle: string;
    readonly deleteWorkConfirmMsg: string;
    readonly deleteWorkConfirmYes: string;
    readonly techSummaryLabel: string;
    readonly techNoExif: string;
    readonly techDims: string;
    readonly techFormat: string;
    readonly techCamera: string;
    readonly techLens: string;
    readonly techSettings: string;
    readonly techDate: string;
    readonly batchSelected: string;
    readonly batchMakeSeries: string;
    readonly batchExhibitSingles: string;
    readonly batchAddToCollection: string;
    readonly batchShowWorks: string;
    readonly batchHideWorks: string;
    readonly createSeriesTitle: string;
    readonly createSeriesNameLabel: string;
    readonly createSeriesNamePlaceholder: string;
    readonly createSeriesPreviewHeading: string;
    readonly createSeriesKeepSinglesLabel: string;
    readonly createSeriesKeepSinglesHint: string;
    readonly createSeriesCollectionPreserveHint: string;
    readonly createSeriesSubmit: string;
    readonly createSeriesNeedPhoto: string;
    readonly createSeriesPartialRemoveWarn: string;
    readonly addCollectionModalTitle: string;
    readonly addCollectionChoose: string;
    readonly addCollectionEmpty: string;
    readonly addCollectionConfirm: string;
  };
  readonly importFlow: {
    readonly heading: string;
    readonly desktopLead: string;
    readonly serverLead: string;
    readonly postActionHeading: string;
    readonly postActionLibraryOnly: string;
    readonly postActionLibraryOnlyHint: string;
    readonly postActionCreateSingles: string;
    readonly postActionCreateSinglesHint: string;
    readonly postActionCreateSeries: string;
    readonly postActionCreateSeriesHint: string;
    readonly postActionSeriesTitleLabel: string;
    readonly postActionSeriesTitlePlaceholder: string;
    readonly creatingWorksProgress: string;
    readonly createdSinglesSummary: string;
    readonly createdSeriesSummary: string;
    readonly createdPartialWarning: string;
    readonly goMediaAction: string;
    readonly fileSizeRuleHint: string;
    readonly desktopFolderLabel: string;
    readonly pickFolderBtn: string;
    readonly scanFolderBtn: string;
    readonly emptySelectedWarn: string;
    readonly asideIdleHint: string;
  };
  readonly collections: {
    readonly heading: string;
    readonly newRootBtn: string;
    readonly newSubBtn: string;
    readonly newDialogTitle: string;
    readonly nameLabel: string;
    readonly namePlaceholder: string;
    readonly parentLabel: string;
    readonly parentRoot: string;
    readonly saveChangesBtn: string;
    readonly moveUp: string;
    readonly moveDown: string;
    readonly deleteBtn: string;
    readonly deleteBlockedChildren: string;
    readonly addWorksBtn: string;
    readonly emptyWorksTitle: string;
    readonly emptyWorksDesc: string;
    readonly removeWorkBtn: string;
    readonly openWorkBtn: string;
    readonly moveWorkLeft: string;
    readonly moveWorkRight: string;
    readonly workCount: string;
    readonly pickerTitle: string;
    readonly pickerTabWorks: string;
    readonly pickerTabSingles: string;
    readonly pickerTabSeries: string;
    readonly pickerSearchPlaceholder: string;
    readonly pickerAlreadyIn: string;
    readonly pickerSelectedCount: string;
    readonly pickerEmpty: string;
    readonly pickerConfirm: string;
  };
  readonly editors: {
    readonly backToMedia: string;
    readonly storySection: string;
    readonly captionLabel: string;
    readonly captionPlaceholder: string;
    readonly detailStoryLabel: string;
    readonly detailStoryPlaceholder: string;
    readonly sceneNoteLabel: string;
    readonly sceneNotePlaceholder: string;
    readonly customFieldsSection: string;
    readonly customFieldName: string;
    readonly customFieldValue: string;
    readonly customFieldAdd: string;
    readonly customFieldRemove: string;
    readonly visibilitySection: string;
    readonly visibilityOn: string;
    readonly visibilityOff: string;
    readonly usedInSeries: string;
    readonly cameraDetailsToggle: string;
    readonly addSeriesMembersBtn: string;
    readonly addSeriesMembersTitle: string;
    readonly addSeriesMembersConfirm: string;
  };
}

const ZH: U3CopyBundle = {
  common: {
    readonlyBanner:
      '当前处于只读保护模式（可能有其它窗口或检查工具正在读取本项目），保存与改动已暂停。',
    saving: '正在保存…',
    save: '保存更改',
    saved: '已保存',
    cancel: '取消',
    close: '关闭',
    confirm: '确认',
    searchClear: '清空搜索',
    untitledPhoto: '未命名照片',
    untitledWork: '未命名作品',
    noDate: '未知拍摄时间',
  },
  overview: {
    importPhotos: '导入照片',
    editPages: '编辑页面',
    revealFolder: '在文件夹中显示',
    openPublish: '发布站点',
    changelogHeading: '变更记录',
    changelogToggleOpen: '展开变更记录',
    changelogToggleClose: '收起变更记录',
    changelogEmpty: '还没有变更记录，保存或导入照片后会出现在这里。',
    changelogLoading: '正在读取变更记录…',
    changelogFailed: '暂时无法读取变更记录',
    recentViewAll: '查看全部照片',
    bilingualLabel: '双语站点',
    singleLangLabel: '单语站点',
  },
  media: {
    heading: '照片与作品',
    tabAll: '全部',
    tabSingle: '单图',
    tabSeries: '组照',
    tabUnexhibited: '未展出原图',
    rescanExif: '老照片一键补扫相机参数',
    rescanning: '正在补扫相机参数…',
    rescanDone: '已扫描 {scanned} 张照片，其中 {updated} 张补全了相机参数。',
    newSeries: '新建组照',
    importAction: '导入照片',
    collapseInspector: '收起右侧详情',
    expandInspector: '展开右侧详情',
    searchPlaceholder: '搜索标题、相机型号、地点…',
    aspectAll: '全部构图',
    aspectLandscape: '横构图',
    aspectPortrait: '竖构图',
    aspectSquare: '方构图',
    statusAll: '全部状态',
    statusVisible: '公开显示',
    statusHidden: '暂不公开',
    viewGrid: '网格视图',
    viewList: '列表视图',
    selectAll: '全选当前',
    clearSelection: '取消选择',
    selectItemLabel: '选中此项',
    kindSingle: '单图',
    kindSeries: '组照',
    kindSeriesCount: '组照 · {count} 张',
    kindUnexhibited: '未展出原图',
    hiddenTag: '暂不公开',
    dirtyTag: '待检查',
    emptyTitle: '还没有照片或作品',
    emptyDesc: '先导入几张照片，再挑选喜欢的作品单张展出或编为组照。',
    emptyFilteredTitle: '没有符合当前条件的内容',
    emptyFilteredDesc: '试着切换上方的分类标签或清空搜索关键词。',
    clearFilters: '查看全部',
    inspectorEmptyTitle: '挑一张照片或作品开始整理',
    inspectorEmptyDesc: '点击左侧任意卡片，在这里改标题、写作品说明、调整公开状态或加入合集。',
    inspectorLoading: '正在读取详情…',
    zoomPhoto: '放大看图',
    openDetailEditor: '进入双栏精编',
    openSeriesEditor: '编排组照与排序',
    titleLabel: '作品标题',
    titleCount: '{count} / 20 字',
    visibleSwitchLabel: '在网站上公开显示',
    visibleOnHint: '公开中：会随所属栏目与画廊出现在导出的网站里',
    visibleOffHint: '已暂不公开：原图与文稿仍保留，但不会出现在网站画廊里',
    storyLabel: '作品说明',
    storyPlaceholder: '写一段给观众看的简介或拍摄背景…',
    assetDescLabel: '照片备注',
    assetDescPlaceholder: '写下关于这张原图的说明文字…',
    locationLabel: '拍摄地点名称',
    locationPlaceholder: '例如：天津滨海图书馆、老街巷口（只显示地名，不记录经纬度）',
    collectionsLabel: '所属合集',
    collectionsNone: '暂未加入任何合集',
    addToCollectionBtn: '加入合集',
    seriesMembersHeading: '组照照片（共 {count} 张）',
    seriesMembersViewAll: '在双栏编辑页调整顺序与每张旁白 →',
    exhibitSingleBtn: '作为单图作品展出',
    exhibitingSingle: '正在新建单图…',
    deleteWorkBtn: '移出展出列表',
    deleteWorkConfirmTitle: '确认移出这件作品？',
    deleteWorkConfirmMsg: '作品信息会移入项目内的回收区，照片原图会安全保留在素材库中，不会丢失。',
    deleteWorkConfirmYes: '移出作品',
    techSummaryLabel: '照片拍摄参数与信息',
    techNoExif: '这张照片暂未读到相机参数，可在「双栏精编」或点「补扫相机参数」查看。',
    techDims: '尺寸',
    techFormat: '格式',
    techCamera: '相机',
    techLens: '镜头',
    techSettings: '曝光参数',
    techDate: '拍摄时间',
    batchSelected: '已选 {count} 项',
    batchMakeSeries: '编为组照',
    batchExhibitSingles: '作为单图展出',
    batchAddToCollection: '加入合集',
    batchShowWorks: '设为公开',
    batchHideWorks: '设为暂不公开',
    createSeriesTitle: '把选中的照片编为新组照',
    createSeriesNameLabel: '组照标题',
    createSeriesNamePlaceholder: '给这组作品起个名字（留空则记为「未命名组照」）',
    createSeriesPreviewHeading: '将包含以下 {count} 张照片',
    createSeriesKeepSinglesLabel: '保留原来的单图作品',
    createSeriesKeepSinglesHint: '勾选后，原来的单图作品仍会单独保留；不勾选则会合并为这件新组照。',
    createSeriesCollectionPreserveHint:
      '不保留原单图时，它们原本所在的合集也会自动把这件新组照接进去，不会从合集里掉队。',
    createSeriesSubmit: '创建组照',
    createSeriesNeedPhoto: '请至少选择 1 张包含照片的条目。',
    createSeriesPartialRemoveWarn:
      '新组照已建好并已同步合集，但有 {count} 件旧单图仍被页面直接引用，无法自动移出，请去对应页面调整。',
    addCollectionModalTitle: '加入合集',
    addCollectionChoose: '选择要加入的合集：',
    addCollectionEmpty: '还没有任何合集，可以先去「合集」页创建一个。',
    addCollectionConfirm: '确定加入',
  },
  importFlow: {
    heading: '导入照片',
    desktopLead: '挑选电脑文件夹里的照片加入照片库；重复照片会自动跳过。',
    serverLead: '把照片拖进来或点击选择文件上传到照片库（单张最大 100 MB，重复照片会自动跳过）。',
    postActionHeading: '导入成功后顺便怎么处理？',
    postActionLibraryOnly: '仅存入照片库，稍后自己慢慢挑',
    postActionLibraryOnlyHint: '导入的照片会先出现在「未展出原图」里，随时可以单张展出或编组照。',
    postActionCreateSingles: '导入后顺便每张新建为「单图作品」',
    postActionCreateSinglesHint: '适合已经精修筛选好的成片，入库后立即可放进页面与合集。',
    postActionCreateSeries: '导入后直接合并为一个「新组照」',
    postActionCreateSeriesHint: '适合同一场拍摄或同一主题的多张连拍，导入完一步成组。',
    postActionSeriesTitleLabel: '新组照标题',
    postActionSeriesTitlePlaceholder: '留空则记为「未命名组照」',
    creatingWorksProgress: '照片已入库，正在按你的选择建立展出作品…',
    createdSinglesSummary: '同时已为你新建了 {count} 件单图作品。',
    createdSeriesSummary: '同时已为你新建组照「{title}」（共 {count} 张）。',
    createdPartialWarning:
      '照片已全部入库，但有 {failed} 件作品未能自动新建，可在「照片与作品」里手动补建。',
    goMediaAction: '前往「照片与作品」查看 →',
    fileSizeRuleHint: '支持 JPEG / PNG / WebP / RAW 等常见摄影格式，单张不超过 100 MB。',
    desktopFolderLabel: '待扫描的本机文件夹',
    pickFolderBtn: '浏览文件夹…',
    scanFolderBtn: '扫描文件夹里的照片',
    emptySelectedWarn: '请先勾选至少一张还没入库的新照片。',
    asideIdleHint: '尚未扫描文件夹；扫描完成后会汇总新照片、重复项与跳过统计。',
  },
  collections: {
    heading: '合集管理',
    newRootBtn: '新建合集',
    newSubBtn: '加子合集',
    newDialogTitle: '新建合集',
    nameLabel: '合集名称',
    namePlaceholder: '例如：城市夜色、毕业展选片',
    parentLabel: '上级合集',
    parentRoot: '放在最外层（根合集）',
    saveChangesBtn: '保存设置',
    moveUp: '上移',
    moveDown: '下移',
    deleteBtn: '删除合集',
    deleteBlockedChildren: '下面还有 {count} 个子合集，请先把子合集移出后再删除。',
    addWorksBtn: '添加作品或照片',
    emptyWorksTitle: '这个合集里还没有作品',
    emptyWorksDesc: '点击右上角「添加作品或照片」，通过缩略图挑出要收进来的作品。',
    removeWorkBtn: '移出合集',
    openWorkBtn: '精编详情',
    moveWorkLeft: '向前移',
    moveWorkRight: '向后移',
    workCount: '{count} 件作品',
    pickerTitle: '挑选照片或作品放进合集',
    pickerTabWorks: '已有作品',
    pickerTabSingles: '选未展出照片建单图',
    pickerTabSeries: '选多张照片建新组照',
    pickerSearchPlaceholder: '按名称搜索…',
    pickerAlreadyIn: '已在当前合集',
    pickerSelectedCount: '已选 {count} 项',
    pickerEmpty: '没有可挑选的条目。',
    pickerConfirm: '加入当前合集',
  },
  editors: {
    backToMedia: '返回照片与作品',
    storySection: '作品文字与故事',
    captionLabel: '简短说明',
    captionPlaceholder: '简短的一两句话，适合画廊和图片下方展示…',
    detailStoryLabel: '完整拍摄故事',
    detailStoryPlaceholder: '记录当时的光线、灵感或完整创作过程（进入单页详情时显示）…',
    sceneNoteLabel: '当前照片旁白',
    sceneNotePlaceholder: '为当前选中的这张成员照片写一句说明…',
    customFieldsSection: '展览附注信息',
    customFieldName: '栏位名称（如：媒介、冲扫）',
    customFieldValue: '填写内容',
    customFieldAdd: '添加一条附注',
    customFieldRemove: '删除',
    visibilitySection: '网站公开状态',
    visibilityOn: '公开显示：会在网站作品列表和页面里呈现',
    visibilityOff: '暂不公开：保留照片与文字，但不对外展出',
    usedInSeries: '这张照片同时出现在以下组照中',
    cameraDetailsToggle: '照片拍摄参数与档案信息',
    addSeriesMembersBtn: '添加成员照片',
    addSeriesMembersTitle: '从照片库挑选照片加入这组作品',
    addSeriesMembersConfirm: '加入组照',
  },
};

const EN: U3CopyBundle = {
  common: {
    readonlyBanner: 'Read-only protection is active because another process holds this project.',
    saving: 'Saving…',
    save: 'Save changes',
    saved: 'Saved',
    cancel: 'Cancel',
    close: 'Close',
    confirm: 'Confirm',
    searchClear: 'Clear search',
    untitledPhoto: 'Untitled photo',
    untitledWork: 'Untitled work',
    noDate: 'Unknown date',
  },
  overview: {
    importPhotos: 'Import photos',
    editPages: 'Edit pages',
    revealFolder: 'Show in folder',
    openPublish: 'Publish site',
    changelogHeading: 'Recent activity',
    changelogToggleOpen: 'Show activity panel',
    changelogToggleClose: 'Hide activity panel',
    changelogEmpty: 'No saved changes yet. Activity appears after importing or saving.',
    changelogLoading: 'Loading activity…',
    changelogFailed: 'Could not load activity history',
    recentViewAll: 'View all photos',
    bilingualLabel: 'Bilingual',
    singleLangLabel: 'Single language',
  },
  media: {
    heading: 'Photos & Works',
    tabAll: 'All',
    tabSingle: 'Singles',
    tabSeries: 'Series',
    tabUnexhibited: 'Unexhibited',
    rescanExif: 'Rescan camera info',
    rescanning: 'Scanning camera info…',
    rescanDone: 'Scanned {scanned} photo(s); updated camera info for {updated}.',
    newSeries: 'New series',
    importAction: 'Import photos',
    collapseInspector: 'Collapse inspector',
    expandInspector: 'Expand inspector',
    searchPlaceholder: 'Search titles, cameras, places…',
    aspectAll: 'All ratios',
    aspectLandscape: 'Landscape',
    aspectPortrait: 'Portrait',
    aspectSquare: 'Square',
    statusAll: 'All visibility',
    statusVisible: 'Public',
    statusHidden: 'Hidden',
    viewGrid: 'Grid view',
    viewList: 'List view',
    selectAll: 'Select visible',
    clearSelection: 'Clear selection',
    selectItemLabel: 'Select item',
    kindSingle: 'Single',
    kindSeries: 'Series',
    kindSeriesCount: 'Series · {count}',
    kindUnexhibited: 'Unexhibited photo',
    hiddenTag: 'Hidden',
    dirtyTag: 'Needs check',
    emptyTitle: 'No photos or works yet',
    emptyDesc: 'Import photos first, then exhibit them as singles or group them into a series.',
    emptyFilteredTitle: 'No items match the current filters',
    emptyFilteredDesc: 'Try switching tabs above or clearing the search box.',
    clearFilters: 'Reset filters',
    inspectorEmptyTitle: 'Pick a photo or work to curate',
    inspectorEmptyDesc:
      'Click any item on the left to edit its title, story, visibility, or collections.',
    inspectorLoading: 'Loading details…',
    zoomPhoto: 'Zoom preview',
    openDetailEditor: 'Open full editor',
    openSeriesEditor: 'Edit sequence & notes',
    titleLabel: 'Title',
    titleCount: '{count} / 20 chars',
    visibleSwitchLabel: 'Show on published site',
    visibleOnHint: 'Visible: appears in site galleries and exported pages',
    visibleOffHint: 'Hidden: kept in your studio, excluded from exported pages',
    storyLabel: 'Story / caption',
    storyPlaceholder: 'Write a short caption or story for visitors…',
    assetDescLabel: 'Photo note',
    assetDescPlaceholder: 'Add a note for this photo…',
    locationLabel: 'Location name',
    locationPlaceholder: 'Place name shown to viewers (no coordinates)',
    collectionsLabel: 'Collections',
    collectionsNone: 'Not in any collection yet',
    addToCollectionBtn: 'Add to collection',
    seriesMembersHeading: 'Series photos ({count})',
    seriesMembersViewAll: 'Reorder photos & edit scene notes in full editor →',
    exhibitSingleBtn: 'Exhibit as single work',
    exhibitingSingle: 'Creating work…',
    deleteWorkBtn: 'Remove from works',
    deleteWorkConfirmTitle: 'Remove this work?',
    deleteWorkConfirmMsg:
      'The work moves to the project trash while your original photo stays safe in the library.',
    deleteWorkConfirmYes: 'Remove work',
    techSummaryLabel: 'Camera & photo details',
    techNoExif: 'No camera details recorded yet. Try rescanning or editing in the full editor.',
    techDims: 'Size',
    techFormat: 'Format',
    techCamera: 'Camera',
    techLens: 'Lens',
    techSettings: 'Exposure',
    techDate: 'Captured',
    batchSelected: '{count} selected',
    batchMakeSeries: 'Group as series',
    batchExhibitSingles: 'Exhibit as singles',
    batchAddToCollection: 'Add to collection',
    batchShowWorks: 'Make public',
    batchHideWorks: 'Hide from site',
    createSeriesTitle: 'Create a new series from selection',
    createSeriesNameLabel: 'Series title',
    createSeriesNamePlaceholder: 'Name this series (optional)',
    createSeriesPreviewHeading: '{count} photo(s) included',
    createSeriesKeepSinglesLabel: 'Keep existing single works',
    createSeriesKeepSinglesHint:
      'Keep standalone singles if checked, or merge them into this series when unchecked.',
    createSeriesCollectionPreserveHint:
      'When replacing singles, their collection memberships automatically transfer to this new series.',
    createSeriesSubmit: 'Create series',
    createSeriesNeedPhoto: 'Select at least one photo first.',
    createSeriesPartialRemoveWarn:
      'Series created and added to collections, but {count} old single(s) remain referenced on a page and stayed active.',
    addCollectionModalTitle: 'Add to collection',
    addCollectionChoose: 'Choose a collection:',
    addCollectionEmpty: 'No collections yet. Create one in Collections first.',
    addCollectionConfirm: 'Add now',
  },
  importFlow: {
    heading: 'Import Photos',
    desktopLead:
      'Pick a local folder on your computer; duplicate photos are automatically skipped.',
    serverLead:
      'Drop photos here or browse to upload (up to 100 MB each; duplicates skipped automatically).',
    postActionHeading: 'After photos are imported:',
    postActionLibraryOnly: 'Store in library only (organize later)',
    postActionLibraryOnlyHint: 'Imported photos appear under Unexhibited until you exhibit them.',
    postActionCreateSingles: 'Also create a Single Work for each imported photo',
    postActionCreateSinglesHint: 'Best when uploading finished selects ready for pages.',
    postActionCreateSeries: 'Combine all imported photos into a new Series',
    postActionCreateSeriesHint: 'Best for a shoot or set meant to live together.',
    postActionSeriesTitleLabel: 'New series title',
    postActionSeriesTitlePlaceholder: 'Optional title',
    creatingWorksProgress: 'Photos stored; creating works as requested…',
    createdSinglesSummary: 'Created {count} single work(s).',
    createdSeriesSummary: 'Created series "{title}" with {count} photo(s).',
    createdPartialWarning:
      'Photos are imported, but {failed} work(s) could not be created automatically.',
    goMediaAction: 'View in Photos & Works →',
    fileSizeRuleHint: 'Common photo formats up to 100 MB per file.',
    desktopFolderLabel: 'Local folder path',
    pickFolderBtn: 'Browse folder…',
    scanFolderBtn: 'Scan folder',
    emptySelectedWarn: 'Select at least one new photo to import.',
    asideIdleHint: 'Scan a folder to see new, duplicate, and skipped counts.',
  },
  collections: {
    heading: 'Collections',
    newRootBtn: 'New collection',
    newSubBtn: 'Add sub-collection',
    newDialogTitle: 'New collection',
    nameLabel: 'Collection name',
    namePlaceholder: 'e.g. Night Streets, Thesis Show',
    parentLabel: 'Parent collection',
    parentRoot: 'Top level (root)',
    saveChangesBtn: 'Save settings',
    moveUp: 'Move up',
    moveDown: 'Move down',
    deleteBtn: 'Delete collection',
    deleteBlockedChildren:
      'Contains {count} sub-collection(s). Move or remove them before deleting.',
    addWorksBtn: 'Add works or photos',
    emptyWorksTitle: 'No works in this collection yet',
    emptyWorksDesc: 'Use "Add works or photos" to visually pick works or photos to include.',
    removeWorkBtn: 'Remove',
    openWorkBtn: 'Full editor',
    moveWorkLeft: 'Move earlier',
    moveWorkRight: 'Move later',
    workCount: '{count} work(s)',
    pickerTitle: 'Add works or photos to collection',
    pickerTabWorks: 'Existing works',
    pickerTabSingles: 'Unexhibited → Singles',
    pickerTabSeries: 'Photos → New series',
    pickerSearchPlaceholder: 'Search by title…',
    pickerAlreadyIn: 'Already here',
    pickerSelectedCount: '{count} selected',
    pickerEmpty: 'No items available.',
    pickerConfirm: 'Add to collection',
  },
  editors: {
    backToMedia: 'Back to Photos & Works',
    storySection: 'Story & captions',
    captionLabel: 'Short caption',
    captionPlaceholder: 'Brief caption for galleries…',
    detailStoryLabel: 'Full story',
    detailStoryPlaceholder: 'Longer notes shown on the work detail page…',
    sceneNoteLabel: 'Selected photo note',
    sceneNotePlaceholder: 'Caption for the currently selected photo…',
    customFieldsSection: 'Exhibition notes',
    customFieldName: 'Label (e.g. Medium)',
    customFieldValue: 'Value',
    customFieldAdd: 'Add note row',
    customFieldRemove: 'Remove',
    visibilitySection: 'Visibility',
    visibilityOn: 'Public: included on exported site',
    visibilityOff: 'Hidden: kept in studio only',
    usedInSeries: 'Also appears in series',
    cameraDetailsToggle: 'Camera & file details',
    addSeriesMembersBtn: 'Add photos',
    addSeriesMembersTitle: 'Pick photos from library to append to this series',
    addSeriesMembersConfirm: 'Add to series',
  },
};

export function u3Copy(): U3CopyBundle {
  return uiLanguage() === 'en' ? EN : ZH;
}
