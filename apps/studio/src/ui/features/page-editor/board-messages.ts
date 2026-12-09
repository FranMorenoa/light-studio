/**
 * Stage U4 页面编辑器与动线白板专用双语词典。
 * 说明：按 U4 写域规范集中维护在 page-editor/ 下，不改动 app/messages.ts。
 */
import { uiLanguage } from '../../app/messages.js';

const zh = {
  // 顶栏模式与动作
  topbarBackToPages: '页面与动线',
  topbarSwitcherLabel: '切换编辑页面',
  topbarThemeShortcut: '全站外观',
  topbarPagesList: '页面列表',
  topbarFlowBoard: '动线白板',
  topbarCreatePage: '新建页面',
  topbarSiteFooter: '全站页脚',
  topbarTidyBoard: '一键整齐排布',
  topbarToggleLeft: '收起/展开左侧栏',
  topbarToggleRight: '收起/展开检查器',

  // 左栏四页签
  leftTabPages: '页面',
  leftTabTemplates: '模板',
  leftTabOrder: '顺序',
  leftTabAssets: '素材',
  leftTabNavLabel: '编辑器左侧功能页签',

  // 左栏「页面」1+2 树
  sectionNavPages: '顶部菜单',
  sectionInnerPages: '独立内页',
  sectionDetailPreset: '作品详情样式',
  setHomeAction: '设为首页',
  setHomeConfirmTitle: '更换网站首页？',
  setHomeConfirmBody: '确认将「{title}」设为网站首页吗？原首页将变为普通菜单页，地址入口也会切换。',
  setHomeConfirmOk: '确认设为首页',
  deletePageAction: '删除页面',
  deletePageConfirmTitle: '确认删除这个页面？',
  deletePageConfirmBody: '即将删除「{title}」（文件将移出当前项目），确认继续吗？',
  deletePageConfirmOk: '确认删除',
  deletePageFailed: '未能删除页面，请确认未被其他页面固定引用后重试。',
  addToNav: '放入顶栏',
  removeFromNav: '移出顶栏',
  editCurrentTag: '编辑中',
  homeTag: '首页',
  emptyNavTree: '暂无顶部菜单页',
  emptyInnerTree: '暂无独立内页',
  detailPresetSummary: '全站作品点开后的统一详情版式。',
  footerSummaryLabel: '页脚版权与补充说明',
  footerPlaceholder: '例如：© 2026 个人摄影作品集',
  footerSave: '保存页脚',
  footerSaved: '全站页脚已保存',

  // 左栏「模板」587+ 库
  familyFilterAll: '全部风格',
  familyFilterSwiss: '瑞士编辑风',
  familyFilterSoft: '柔弧极简',
  familyFilterLegacy: '暗房基础',
  familyFilterCustom: '本站自定义',
  loadMoreBlocks: '加载更多（剩余 {count} 套）',
  blockMatchCount: '共匹配 {count} 套',
  previewBlock: '查看大图与说明',
  previewDialogTitle: '板块效果预览',
  replaceCurrentBlock: '替换当前板块',
  insertIntoPage: '+ 插入到当前页',
  noBlockSelectedForReplace: '未选中可替换板块，将改为插入到页面末尾',
  blockMetaInputs: '可填槽位',
  blockMetaFamily: '所属风格',

  // 左栏「顺序」& 「素材」
  deleteBlockConfirmTitle: '确认移除这个板块？',
  deleteBlockConfirmBody: '确认从当前页面移除板块「{title}」吗？移除前请核对绑定内容。',
  deleteBlockConfirmOk: '确认移除',
  assetsPanelTitle: '本站素材与作品速选',
  assetsPanelHint:
    '点选下方作品或图片，可直接绑定到当前选中板块的对应图片槽位，或在图片库补充照片。',
  assetsPanelTargetSlot: '当前写入槽位：{slot}',
  assetsPanelNoSlot: '先在页面点选带图片或作品槽位的板块，点击素材即可快捷填入。',
  assetsWorksHeading: '已发布与草稿作品（{count}）',
  assetsImagesHeading: '照片原图素材（{count}）',
  assetsPickSuccess: '已填入当前板块槽位',
  assetsGoLibrary: '前往素材库管理',

  // 右栏检查器 & 预览
  readOnlyBannerTitle: '项目当前处于只读保护（存在未关闭的写入锁）',
  readOnlyBannerDetail: '当前不可修改或保存页面结构，请先结束其他客户端或终端里的写入操作。',
  entityLabels: {
    page: '站内页面',
    site: '全站信息',
    work: '摄影作品',
    asset: '单张照片',
  } as Readonly<Record<string, string>>,
  missingTargetPrefix: '原目标不存在',
  previewScaleNote: '画布已按当前窗口比例等比缩放显示（实际宽 {width}px）',

  // 动线白板
  boardHintLine1: '先选起点卡片上的圆点，再点击终点卡片即可连线；点连线中点 × 可取消跳转。',
  boardHintReadOnly: '只读模式：不可拖动连线或改动顶部菜单结构。',
  boardNavHubTitle: '顶部导航',
  boardNavHubSub: '网站顶栏常驻菜单 · 点击左侧图标切回列表调序',
  boardOrphanSectionNote: '无入口提醒',
  boardOrphanBadge: '暂无入口',
  boardOrphanHelper: '当前没有顶部菜单或页内按钮指向该页面',
  boardPutInNav: '放入顶栏',
  boardOutgoingTitle: '页面出口',
  boardNoOutgoing: '暂无对外跳转（可在编辑器为按钮或板块绑目标）',
  boardConnectingFrom: '正在从「{title}」选择跳转终点 — 点击右侧任意目标卡片完成连线，或点此取消',
  boardCancelConnect: '取消连线',
  boardSameTargetAlert: '不能把页面连向自身。',
  boardEditPageBtn: '编辑此页',
  boardNonPageLabels: {
    work: '作品详情',
    'block-anchor': '页内锚点',
    external: '外部链接',
  } as Readonly<Record<string, string>>,
  boardSlotSummary: '槽位：{source}',
  boardNavOrderDrawerTitle: '顶部菜单顺序与多语言标题',
  boardSaveFailAlert: '保存页面跳转失败，请检查锁定状态或字段合法性后重试。',
  boardLinkCreatedNote: '已将「{from}」中的跳转指向「{to}」。',
  boardLinkRemovedNote: '已移除「{from}」的对应跳转连接。',
  boardUnlinkLabel: '取消此连线',
  boardLegendReachable: '可从首页或顶栏访问',
  boardLegendOrphan: '孤立页面 / 未接入主循环',
  boardEmptyPageHint: '点击左下「新建页面」添加第一个独立页面。',
};

const en: typeof zh = {
  topbarBackToPages: 'Pages & Flow',
  topbarSwitcherLabel: 'Switch page',
  topbarThemeShortcut: 'Site theme',
  topbarPagesList: 'Page List',
  topbarFlowBoard: 'Flow Board',
  topbarCreatePage: 'New Page',
  topbarSiteFooter: 'Site Footer',
  topbarTidyBoard: 'Tidy Layout',
  topbarToggleLeft: 'Toggle left panel',
  topbarToggleRight: 'Toggle inspector',

  leftTabPages: 'Pages',
  leftTabTemplates: 'Templates',
  leftTabOrder: 'Order',
  leftTabAssets: 'Assets',
  leftTabNavLabel: 'Editor left panel tabs',

  sectionNavPages: 'Top Navigation',
  sectionInnerPages: 'Standalone Pages',
  sectionDetailPreset: 'Work Detail Style',
  setHomeAction: 'Set as Home',
  setHomeConfirmTitle: 'Change site home page?',
  setHomeConfirmBody: 'Set "{title}" as the new home page? Entry URLs will update accordingly.',
  setHomeConfirmOk: 'Confirm Home',
  deletePageAction: 'Delete Page',
  deletePageConfirmTitle: 'Delete this page?',
  deletePageConfirmBody: 'Delete "{title}" from the project? This cannot be undone easily.',
  deletePageConfirmOk: 'Delete Page',
  deletePageFailed: 'Could not delete this page. Make sure no fixed references remain.',
  addToNav: 'Add to Top Nav',
  removeFromNav: 'Remove from Top Nav',
  editCurrentTag: 'Editing',
  homeTag: 'Home',
  emptyNavTree: 'No top-nav pages yet',
  emptyInnerTree: 'No standalone pages yet',
  detailPresetSummary: 'Shared detail view layout for individual works.',
  footerSummaryLabel: 'Site footer notice',
  footerPlaceholder: 'e.g. © 2026 Studio Portfolio',
  footerSave: 'Save Footer',
  footerSaved: 'Footer saved',

  familyFilterAll: 'All Styles',
  familyFilterSwiss: 'Swiss Editorial',
  familyFilterSoft: 'Soft Minimal',
  familyFilterLegacy: 'Darkroom Base',
  familyFilterCustom: 'Site Custom',
  loadMoreBlocks: 'Load more ({count} left)',
  blockMatchCount: '{count} matched',
  previewBlock: 'Preview details',
  previewDialogTitle: 'Block Preview',
  replaceCurrentBlock: 'Replace Current Block',
  insertIntoPage: '+ Insert to Page',
  noBlockSelectedForReplace: 'No block selected — will insert at end of page',
  blockMetaInputs: 'Slots',
  blockMetaFamily: 'Style Family',

  deleteBlockConfirmTitle: 'Remove this block?',
  deleteBlockConfirmBody: 'Remove block "{title}" from this page?',
  deleteBlockConfirmOk: 'Remove',
  assetsPanelTitle: 'Works & Image Quick Picker',
  assetsPanelHint: 'Click a work or image below to bind it into the selected block slot.',
  assetsPanelTargetSlot: 'Target slot: {slot}',
  assetsPanelNoSlot: 'Select a block with a work/photo slot first to quick-fill.',
  assetsWorksHeading: 'Works ({count})',
  assetsImagesHeading: 'Image Assets ({count})',
  assetsPickSuccess: 'Applied to selected block slot',
  assetsGoLibrary: 'Open Media Library',

  readOnlyBannerTitle: 'Read-only protection active (write lock held)',
  readOnlyBannerDetail: 'Editing and saving are disabled until the existing lock is released.',
  entityLabels: {
    page: 'Site Page',
    site: 'Site Info',
    work: 'Work',
    asset: 'Image Asset',
  },
  missingTargetPrefix: 'Missing target',
  previewScaleNote: 'Scaled proportionally to fit stage ({width}px target width)',

  boardHintLine1:
    'Pick an anchor dot on a source card then click any target card to link; click × on a curve to unlink.',
  boardHintReadOnly: 'Read-only lock active: linking and navigation changes are disabled.',
  boardNavHubTitle: 'Top Navigation',
  boardNavHubSub: 'Persistent header menu · switch to Page List to reorder slots',
  boardOrphanSectionNote: 'No entry',
  boardOrphanBadge: 'No entry',
  boardOrphanHelper: 'No top-nav item or page link reaches this page',
  boardPutInNav: 'Put in Top Nav',
  boardOutgoingTitle: 'Outgoing links',
  boardNoOutgoing: 'No outgoing links yet',
  boardConnectingFrom: 'Linking from "{title}" — click a destination card, or click here to cancel',
  boardCancelConnect: 'Cancel link',
  boardSameTargetAlert: 'A page cannot link to itself.',
  boardEditPageBtn: 'Edit Page',
  boardNonPageLabels: {
    work: 'Work detail',
    'block-anchor': 'Page anchor',
    external: 'External URL',
  },
  boardSlotSummary: 'Slot: {source}',
  boardNavOrderDrawerTitle: 'Top Menu Order & Labels',
  boardSaveFailAlert: 'Failed to save link change. Check lock status or field rules.',
  boardLinkCreatedNote: 'Linked "{from}" to "{to}".',
  boardLinkRemovedNote: 'Removed link from "{from}".',
  boardUnlinkLabel: 'Unlink edge',
  boardLegendReachable: 'Reachable from Home / Top Nav',
  boardLegendOrphan: 'Unreachable orphan or isolated loop',
  boardEmptyPageHint: 'Create your first standalone page with "New Page".',
};

export function boardText(): typeof zh {
  return uiLanguage() === 'en' ? en : zh;
}

export function formatBoardMsg(
  template: string,
  vars: Readonly<Record<string, string | number>>,
): string {
  let out = template;
  for (const [key, value] of Object.entries(vars)) {
    out = out.replaceAll(`{${key}}`, String(value));
  }
  return out;
}
