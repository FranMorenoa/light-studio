/**
 * `Diagnostic` → `DiagnosisView` 的映射（P-Q07：ui-kit 只吃自有展示形状，
 * 映射写在 apps/studio）。内核只产出 `{ code, severity, params, target }`，
 * 不拼成品句子（G3）；这里按 code 查表插值，全面覆盖 `zh-CN` / `zh-TW` / `en` / `ja`。
 */
import type { DiagnosisView } from '@psb/ui-kit';

import {
  formatLocaleList,
  interpolate,
  pickText,
  uiLanguage,
  type Locale,
} from '../app/messages.js';
import type {
  AppDiagnostic,
  AssetFocalPointView,
  AssetRotationView,
  AssetSummaryView,
  ContentProblem,
  LocaleSwitcherModeView,
  ProjectView,
} from './types.js';

type CodeMessageMap = Readonly<Record<string, string>>;

const ZH_CN_CODE_MESSAGES: CodeMessageMap = {
  'address.too_long': '地址 {slug} 超过上限（当前 {length} 个显示字符，上限 {max}）',
  'address.duplicate': '语言 {locale} 下地址 {slug} 被 {count} 个实体使用（{ids}）',
  'address.reserved_word': '地址 {slug} 用了保留字 {reserved}',
  'work.cover_not_in_members': '组照封面不在成员里（封面素材 {coverAssetId}）',
  'work.series_single_member': '组照只有 {memberCount} 张，建议改为单图作品',
  'work.missing_asset': '作品引用的素材 {assetId} 不存在（字段 {field}）',
  'work.title_too_long':
    '{entityKind} {entityId} 的标题共 {length} 个字符，超过上限 {max}，请缩短后再保存',
  'page.nav_missing_translation': '导航第 {navIndex} 项缺 {locale} 文案',
  'page.catalog_target_missing': '目录项没有目标页',
  'project.locale_not_declared': '语言 {locale} 未在项目里声明（声明于 {path}）',
  'block.invalid_manifest': '板块「{blockId}」的说明文件（{field}）未通过检查：{reasonText}',
  'block.resource_invalid': '板块「{blockId}」的文件「{resource}」未通过检查：{reasonText}',
  'block.version_unsupported':
    '板块「{blockId}」的版本号（{found}）不受当前程序支持（支持 {supported}）',
  'block.adaptation_unsupported': '板块「{blockId}」的资源「{resource}」无法安全隔离：{reasonText}',
  'block.incompatible': '板块「{blockId}」与当前页面或站点不兼容（{reasonText}）',
  'block.params_invalid': '板块「{blockId}」的参数「{field}」无效（{reasonText}）',
  'block.binding_missing':
    '板块「{blockId}」的输入「{inputName}」缺少对应内容（{kind} {entityId}）',
  'block.content_insufficient':
    '板块「{blockId}」的输入「{inputName}」只有 {actual} 项内容，至少需要 {min} 项',
  'block.empty': '板块「{blockId}」的输入「{inputName}」暂无内容（{mode}）',
  'block.overflow': '板块「{blockId}」的输入「{inputName}」有 {actual} 项内容，超过上限 {max} 项',
  'block.fallback_unconfirmed':
    '板块「{blockId}」的输入「{inputName}」的少图展示确认尚未完成（{reasonText}）',
};

const ZH_TW_CODE_MESSAGES: CodeMessageMap = {
  'address.too_long': '網址 {slug} 超過上限（目前 {length} 個顯示字元，上限 {max}）',
  'address.duplicate': '語言 {locale} 下網址 {slug} 被 {count} 個實體使用（{ids}）',
  'address.reserved_word': '網址 {slug} 使用了保留字 {reserved}',
  'work.cover_not_in_members': '組照封面不在成員裡（封面素材 {coverAssetId}）',
  'work.series_single_member': '組照只有 {memberCount} 張，建議改為單圖作品',
  'work.missing_asset': '作品引用的素材 {assetId} 不存在（欄位 {field}）',
  'work.title_too_long':
    '{entityKind} {entityId} 的標題共 {length} 個字元，超過上限 {max}，請縮短後再儲存',
  'page.nav_missing_translation': '導覽第 {navIndex} 項缺少 {locale} 文案',
  'page.catalog_target_missing': '目錄項沒有目標頁',
  'project.locale_not_declared': '語言 {locale} 未在專案裡宣告（宣告於 {path}）',
  'block.invalid_manifest': '板塊「{blockId}」的說明檔案（{field}）未通過檢查：{reasonText}',
  'block.resource_invalid': '板塊「{blockId}」的檔案「{resource}」未通過檢查：{reasonText}',
  'block.version_unsupported':
    '板塊「{blockId}」的版本號（{found}）不受目前程式支援（支援 {supported}）',
  'block.adaptation_unsupported': '板塊「{blockId}」的資源「{resource}」無法安全隔離：{reasonText}',
  'block.incompatible': '板塊「{blockId}」與目前頁面或網站不相容（{reasonText}）',
  'block.params_invalid': '板塊「{blockId}」的參數「{field}」無效（{reasonText}）',
  'block.binding_missing':
    '板塊「{blockId}」的輸入「{inputName}」缺少對應內容（{kind} {entityId}）',
  'block.content_insufficient':
    '板塊「{blockId}」的輸入「{inputName}」只有 {actual} 項內容，至少需要 {min} 項',
  'block.empty': '板塊「{blockId}」的輸入「{inputName}」暫無內容（{mode}）',
  'block.overflow': '板塊「{blockId}」的輸入「{inputName}」有 {actual} 項內容，超過上限 {max} 項',
  'block.fallback_unconfirmed':
    '板塊「{blockId}」的輸入「{inputName}」的少圖展示確認尚未完成（{reasonText}）',
};

const EN_CODE_MESSAGES: CodeMessageMap = {
  'address.too_long': 'Address {slug} exceeds limit ({length} chars, max {max})',
  'address.duplicate': 'Address {slug} in {locale} is used by {count} entities ({ids})',
  'address.reserved_word': 'Address {slug} uses reserved word {reserved}',
  'work.cover_not_in_members': 'Series cover is not in members (cover asset {coverAssetId})',
  'work.series_single_member':
    'Series has only {memberCount} photo; consider converting to single work',
  'work.missing_asset': 'Work references missing asset {assetId} (field {field})',
  'work.title_too_long':
    '{entityKind} {entityId} title is {length} chars (max {max}); shorten before saving',
  'page.nav_missing_translation': 'Navigation item {navIndex} is missing {locale} label',
  'page.catalog_target_missing': 'Catalog entry has no target page',
  'project.locale_not_declared': 'Locale {locale} is not declared in project ({path})',
  'block.invalid_manifest': 'Block "{blockId}" manifest ({field}) failed check: {reasonText}',
  'block.resource_invalid': 'Block "{blockId}" resource "{resource}" failed check: {reasonText}',
  'block.version_unsupported':
    'Block "{blockId}" version ({found}) is unsupported (supported {supported})',
  'block.adaptation_unsupported':
    'Block "{blockId}" resource "{resource}" cannot be adapted safely: {reasonText}',
  'block.incompatible':
    'Block "{blockId}" is incompatible with current page or site ({reasonText})',
  'block.params_invalid': 'Block "{blockId}" param "{field}" is invalid ({reasonText})',
  'block.binding_missing':
    'Block "{blockId}" input "{inputName}" is missing target content ({kind} {entityId})',
  'block.content_insufficient':
    'Block "{blockId}" input "{inputName}" has {actual} item(s), requiring at least {min}',
  'block.empty': 'Block "{blockId}" input "{inputName}" is empty ({mode})',
  'block.overflow':
    'Block "{blockId}" input "{inputName}" has {actual} item(s), exceeding max {max}',
  'block.fallback_unconfirmed':
    'Block "{blockId}" input "{inputName}" fallback acknowledgement is unconfirmed ({reasonText})',
};

const JA_CODE_MESSAGES: CodeMessageMap = {
  'address.too_long': 'アドレス {slug} が上限を超えています（現在 {length} 文字、上限 {max}）',
  'address.duplicate':
    '言語 {locale} のアドレス {slug} が {count} 件の項目で使用されています（{ids}）',
  'address.reserved_word': 'アドレス {slug} に予約語 {reserved} が含まれています',
  'work.cover_not_in_members': '組写真カバーがメンバー外です（カバー素材 {coverAssetId}）',
  'work.series_single_member':
    '組写真が {memberCount} 枚のみです。単写真作品への変更をおすすめします',
  'work.missing_asset': '作品が参照する素材 {assetId} が見つかりません（項目 {field}）',
  'work.title_too_long':
    '{entityKind} {entityId} のタイトルが {length} 文字で上限 {max} を超えています。短くして保存してください',
  'page.nav_missing_translation': 'ナビ {navIndex} 番目の {locale} ラベルが未入力です',
  'page.catalog_target_missing': 'カタログ項目にリンク先ページがありません',
  'project.locale_not_declared': '言語 {locale} はプロジェクトで未宣言です（宣言箇所：{path}）',
  'block.invalid_manifest': 'ブロック「{blockId}」の定義ファイル（{field}）が不合格：{reasonText}',
  'block.resource_invalid': 'ブロック「{blockId}」のファイル「{resource}」が不合格：{reasonText}',
  'block.version_unsupported':
    'ブロック「{blockId}」のバージョン（{found}）は非対応です（対応：{supported}）',
  'block.adaptation_unsupported':
    'ブロック「{blockId}」のリソース「{resource}」を安全に隔離できません：{reasonText}',
  'block.incompatible': 'ブロック「{blockId}」はこのページまたはサイトと非互換です（{reasonText}）',
  'block.params_invalid': 'ブロック「{blockId}」のパラメーター「{field}」が無効：{reasonText}',
  'block.binding_missing':
    'ブロック「{blockId}」の入力「{inputName}」に対応する内容がありません（{kind} {entityId}）',
  'block.content_insufficient':
    'ブロック「{blockId}」の入力「{inputName}」が {actual} 件のみで、最低 {min} 件必要です',
  'block.empty': 'ブロック「{blockId}」の入力「{inputName}」が空です（{mode}）',
  'block.overflow':
    'ブロック「{blockId}」の入力「{inputName}」が {actual} 件あり、上限 {max} 件を超えています',
  'block.fallback_unconfirmed':
    'ブロック「{blockId}」の入力「{inputName}」の少数枚フォールバック確認が未完了です（{reasonText}）',
};

const CODE_MESSAGE_TABLES: Readonly<Record<Locale, CodeMessageMap>> = {
  'zh-CN': ZH_CN_CODE_MESSAGES,
  'zh-TW': ZH_TW_CODE_MESSAGES,
  en: EN_CODE_MESSAGES,
  ja: JA_CODE_MESSAGES,
};

const ZH_CN_BLOCK_REASON_MESSAGES: Readonly<Record<string, string>> = {
  'official-name-conflict': '与官方板块重名，请更换一个新的板块名称',
  'fonts-not-allowed': '自定义板块不能自带字体文件，请改用系统字体',
  'provenance-rejected': '自定义板块来源状态必须为 approved',
  'block-json-missing': '缺少板块说明文件 block.json',
  'block-json-parse': '说明文件 block.json 格式不是合法的 JSON',
  'id-mismatch': 'block.json 里的板块名称与所在文件夹名称不一致',
  'version-mismatch': 'block.json 里的版本号与所在版本文件夹不一致',
  'digest-mismatch': '摘要校验不匹配（文件可能被修改但未更新摘要）',
  'case-collision': '文件夹或文件存在大小写冲突，请只保留一个命名',
  'variant-missing': '找不到声明的板块样式变体',
  'variant-ambiguous': '包含多个变体但未指定变体名称',
  schema: '字段格式不符合板块配置要求',
  missing: '文件缺失，请检查文件是否放在正确目录',
  bytes: '文件大小与 block.json 中声明的不一致',
  sha256: '文件内容指纹与 block.json 中声明的不一致',
  encoding: '文件不是有效的 UTF-8 编码文本',
  escape: '路径越界或包含非法跳转（不允许指向站点 blocks 目录之外）',
  'invalid-path': '文件名或路径格式不合法',
  'not-file': '目标路径不是普通文件或文件夹类型不匹配',
  'forbidden-html-tag': 'HTML 中包含禁止的标签（如 script、style、iframe、form 等）',
  'forbidden-html-attr': 'HTML 中包含禁止的属性（如内联事件 onclick、srcdoc、action 等）',
  'unsafe-html-url': 'HTML 中的图片或链接包含不安全协议或外网资源地址',
  'invalid-markup': 'HTML 中的内容占位标记格式不正确或未闭合',
  'css-parse': '样式文件 style.css 存在语法错误',
  'remote-import': '样式文件禁止使用 @import 引入外部样式',
  'remote-font': '样式文件禁止使用 @font-face 加载远程或自定义字体',
  'remote-url': '样式文件禁止引用外网地址或危险链接，必须保证完全离线可用',
  'selector-global': '样式中存在影响整站布局的全局规则（如固定定位或修改根字号）',
  'at-rule-unsupported': '样式中使用了不受支持的规则块',
  'html-reference': '样式引用的元素编号在 HTML 中不存在',
  'namespace-collision': 'HTML 中包含重复的编号或系统保留属性',
  'script-invalid-utf8': '脚本文件 script.mjs 不是合法的 UTF-8 文本',
  'script-too-large': '脚本文件 script.mjs 超过 32 KB 体积上限',
  'script-syntax-error': '脚本文件 script.mjs 存在语法错误',
  'script-import-forbidden': '脚本中禁止使用 import、require 或外部模块引入',
  'script-missing-init':
    '脚本必须且只能导出 init({ root, inputs, params, signal, reducedMotion }) 函数',
  'script-forbidden-network': '脚本中包含联网请求接口（如 fetch / WebSocket），自定义板块禁止联网',
  'script-forbidden-eval':
    '脚本中包含动态代码执行或原型链逃逸写法（如 eval / Function / constructor）',
  'script-forbidden-dom':
    '脚本中包含高危网页修改或跨页操作（如 innerHTML / document.write / window.open）',
  'script-forbidden-storage':
    '脚本中包含浏览器存储读写（如 cookie / localStorage / sessionStorage）',
  'script-dynamic-global-access': '脚本中存在不安全的全局对象动态读取或别名传递',
  'script-forbidden-api': '脚本中包含被禁用的语法或接口',
  'resource-missing': '找不到对应的板块文件或未通过校验',
  'page-kind': '该板块不支持当前页面类型',
  'not-authorized': '该输入不允许使用少图兜底展示',
};

const ZH_TW_BLOCK_REASON_MESSAGES: Readonly<Record<string, string>> = {
  'official-name-conflict': '與官方板塊重名，請更換一個新的板塊名稱',
  'fonts-not-allowed': '自訂板塊不能自帶字型檔，請改用系統字型',
  'provenance-rejected': '自訂板塊來源狀態必須為 approved',
  'block-json-missing': '缺少板塊說明檔 block.json',
  'block-json-parse': '說明檔 block.json 格式不是合法的 JSON',
  'id-mismatch': 'block.json 裡的板塊名稱與所在資料夾名稱不一致',
  'version-mismatch': 'block.json 裡的版本號與所在版本資料夾不一致',
  'digest-mismatch': '摘要校驗不相符（檔案可能被修改但未更新摘要）',
  'case-collision': '資料夾或檔案存在大小寫衝突，請只保留一個命名',
  'variant-missing': '找不到宣告的板塊樣式變體',
  'variant-ambiguous': '包含多個變體但未指定變體名稱',
  schema: '欄位格式不符合板塊設定要求',
  missing: '檔案缺失，請檢查檔案是否放在正確目錄',
  bytes: '檔案大小與 block.json 中宣告的不一致',
  sha256: '檔案內容指紋與 block.json 中宣告的不一致',
  encoding: '檔案不是有效的 UTF-8 編碼文字',
  escape: '路徑越界或包含非法跳轉（不允許指向網站 blocks 目錄之外）',
  'invalid-path': '檔名或路徑格式不合法',
  'not-file': '目標路徑不是一般檔案或資料夾類型不相符',
  'forbidden-html-tag': 'HTML 中包含禁止的標籤（如 script、style、iframe、form 等）',
  'forbidden-html-attr': 'HTML 中包含禁止的屬性（如內聯事件 onclick、srcdoc、action 等）',
  'unsafe-html-url': 'HTML 中的圖片或連結包含不安全協定或外網資源位址',
  'invalid-markup': 'HTML 中的內容預留標記格式不正確或未閉合',
  'css-parse': '樣式檔 style.css 存在語法錯誤',
  'remote-import': '樣式檔禁止使用 @import 引入外部樣式',
  'remote-font': '樣式檔禁止使用 @font-face 載入遠端或自訂字型',
  'remote-url': '樣式檔禁止引用外網位址或危險連結，必須保證完全離線可用',
  'selector-global': '樣式中存在影響整站版面的全域規則（如固定定位或修改根字級）',
  'at-rule-unsupported': '樣式中使用了不支援的規則區塊',
  'html-reference': '樣式引用的元素編號在 HTML 中不存在',
  'namespace-collision': 'HTML 中包含重複的編號或系統保留屬性',
  'script-invalid-utf8': '指令碼檔 script.mjs 不是合法的 UTF-8 文字',
  'script-too-large': '指令碼檔 script.mjs 超過 32 KB 體積上限',
  'script-syntax-error': '指令碼檔 script.mjs 存在語法錯誤',
  'script-import-forbidden': '指令碼中禁止使用 import、require 或外部模組引入',
  'script-missing-init':
    '指令碼必須且只能匯出 init({ root, inputs, params, signal, reducedMotion }) 函式',
  'script-forbidden-network': '指令碼中包含聯網請求介面（如 fetch / WebSocket），自訂板塊禁止聯網',
  'script-forbidden-eval':
    '指令碼中包含動態程式碼執行或原型鏈逃逸寫法（如 eval / Function / constructor）',
  'script-forbidden-dom':
    '指令碼中包含高危網頁修改或跨頁操作（如 innerHTML / document.write / window.open）',
  'script-forbidden-storage':
    '指令碼中包含瀏覽器儲存讀寫（如 cookie / localStorage / sessionStorage）',
  'script-dynamic-global-access': '指令碼中存在不安全的全域物件動態讀取或別名傳遞',
  'script-forbidden-api': '指令碼中包含被禁用的語法或介面',
  'resource-missing': '找不到對應的板塊檔案或未通過校驗',
  'page-kind': '該板塊不支援目前頁面類型',
  'not-authorized': '該輸入不允許使用少圖替補展示',
};

const EN_BLOCK_REASON_MESSAGES: Readonly<Record<string, string>> = {
  'official-name-conflict': 'conflicts with an official block name; choose a distinct ID',
  'fonts-not-allowed': 'custom blocks cannot bundle font files; use system fonts',
  'provenance-rejected': 'custom block provenance must be approved',
  'block-json-missing': 'missing block.json manifest',
  'block-json-parse': 'block.json is not valid JSON',
  'id-mismatch': 'block ID in block.json does not match folder name',
  'version-mismatch': 'version in block.json does not match version folder',
  'digest-mismatch': 'digest mismatch (content changed since acknowledgement)',
  'case-collision': 'case-insensitive filename collision detected',
  'variant-missing': 'declared block variant not found',
  'variant-ambiguous': 'multiple variants exist without a default variant specified',
  schema: 'field format does not satisfy block schema requirements',
  missing: 'required file is missing',
  bytes: 'file size differs from size declared in block.json',
  sha256: 'file sha256 digest differs from block.json declaration',
  encoding: 'file is not valid UTF-8 text',
  escape: 'path escapes the site blocks directory',
  'invalid-path': 'invalid file name or path format',
  'not-file': 'target path is not a regular file',
  'forbidden-html-tag': 'HTML contains forbidden tag (such as script, style, iframe, form)',
  'forbidden-html-attr': 'HTML contains forbidden attribute (such as onclick, srcdoc, action)',
  'unsafe-html-url': 'HTML image or link uses unsafe scheme or external host',
  'invalid-markup': 'HTML slot placeholder syntax is malformed or unclosed',
  'css-parse': 'style.css contains a CSS syntax error',
  'remote-import': 'style.css must not use @import to load external stylesheets',
  'remote-font': 'style.css must not use @font-face to load remote or custom fonts',
  'remote-url': 'style.css must stay completely offline without external URLs',
  'selector-global': 'style.css contains global layout rules (fixed position or root font-size)',
  'at-rule-unsupported': 'style.css uses an unsupported CSS at-rule',
  'html-reference': 'CSS references an element ID missing in HTML',
  'namespace-collision': 'HTML uses duplicate IDs or reserved attributes',
  'script-invalid-utf8': 'script.mjs is not valid UTF-8 text',
  'script-too-large': 'script.mjs exceeds the 32 KB limit',
  'script-syntax-error': 'script.mjs contains a syntax error',
  'script-import-forbidden': 'script.mjs must not import or require external modules',
  'script-missing-init':
    'script.mjs must export init({ root, inputs, params, signal, reducedMotion })',
  'script-forbidden-network': 'script.mjs must not perform network calls (fetch / WebSocket)',
  'script-forbidden-eval':
    'script.mjs must not use dynamic execution (eval / Function / constructor)',
  'script-forbidden-dom':
    'script.mjs must not run dangerous DOM mutations (innerHTML / document.write / window.open)',
  'script-forbidden-storage':
    'script.mjs must not access browser storage (cookie / localStorage / sessionStorage)',
  'script-dynamic-global-access': 'script.mjs uses unsafe dynamic global property lookup',
  'script-forbidden-api': 'script.mjs uses a restricted syntax or API',
  'resource-missing': 'block resource is missing or failed verification',
  'page-kind': 'block does not support this page kind',
  'not-authorized': 'insufficient-content fallback is not permitted for this input',
};

const JA_BLOCK_REASON_MESSAGES: Readonly<Record<string, string>> = {
  'official-name-conflict': '公式ブロックと同名のため、別のブロック名に変更してください',
  'fonts-not-allowed': 'カスタムブロックにはフォントファイルを同梱できません',
  'provenance-rejected': 'カスタムブロックの出典ステータスは approved である必要があります',
  'block-json-missing': 'ブロック定義ファイル block.json が見つかりません',
  'block-json-parse': 'block.json の JSON 構文が不正です',
  'id-mismatch': 'block.json のブロック名とフォルダー名が一致しません',
  'version-mismatch': 'block.json のバージョンとバージョンフォルダー名が一致しません',
  'digest-mismatch': 'ダイジェスト不一致（承認後にファイル内容が変更されています）',
  'case-collision': '大文字・小文字の異なる同名ファイル／フォルダーが競合しています',
  'variant-missing': '指定されたブロックスタイル変種が見つかりません',
  'variant-ambiguous': '複数変種が存在しますが使用する変種名が未指定です',
  schema: 'フィールド形式がブロック設定スキーマに適合していません',
  missing: '必須ファイルが見つかりません',
  bytes: 'ファイルサイズが block.json の宣言値と一致しません',
  sha256: 'sha256 ハッシュ値が block.json の宣言値と一致しません',
  encoding: 'ファイルが有効な UTF-8 テキストではありません',
  escape: 'サイト blocks ディレクトリ外へのパス参照は禁止されています',
  'invalid-path': 'ファイル名またはパス形式が無効です',
  'not-file': '対象パスが通常ファイルではありません',
  'forbidden-html-tag': 'HTML に禁止タグ（script / style / iframe / form など）が含まれます',
  'forbidden-html-attr': 'HTML に禁止属性（onclick / srcdoc / action など）が含まれます',
  'unsafe-html-url': 'HTML 内の画像またはリンクに安全でないスキーム／外部URLがあります',
  'invalid-markup': 'HTML 内のスロット記述が不正または未閉鎖です',
  'css-parse': 'style.css に構文エラーがあります',
  'remote-import': 'style.css で外部 @import は使用できません',
  'remote-font': 'style.css で @font-face による外部フォント読込はできません',
  'remote-url': 'style.css は完全オフライン対応が必要で外部 URL を参照できません',
  'selector-global':
    'サイト全体に影響するグローバル指定（固定配置やルート文字サイズ変更）があります',
  'at-rule-unsupported': 'style.css で未対応の @ルールが使われています',
  'html-reference': 'スタイルが参照する要素番号が HTML に存在しません',
  'namespace-collision': 'HTML に重複番号または予約属性が含まれています',
  'script-invalid-utf8': 'script.mjs が有効な UTF-8 テキストではありません',
  'script-too-large': 'script.mjs が 32 KB 上限を超えています',
  'script-syntax-error': 'script.mjs に構文エラーがあります',
  'script-import-forbidden': 'script.mjs で import / require / 外部モジュール読込は禁止です',
  'script-missing-init':
    'script.mjs は init({ root, inputs, params, signal, reducedMotion }) のみエクスポートしてください',
  'script-forbidden-network': 'script.mjs で通信機能（fetch / WebSocket）は禁止されています',
  'script-forbidden-eval': 'script.mjs で動的評価（eval / Function / constructor）は禁止です',
  'script-forbidden-dom':
    'script.mjs で危険な DOM 操作（innerHTML / document.write / window.open）は禁止です',
  'script-forbidden-storage':
    'script.mjs でブラウザーストレージ（cookie / localStorage / sessionStorage）は禁止です',
  'script-dynamic-global-access': 'script.mjs に安全でないグローバル動的参照があります',
  'script-forbidden-api': 'script.mjs で禁止されている構文または API が使用されています',
  'resource-missing': 'ブロックファイルが見つからないか検証に失敗しました',
  'page-kind': 'このブロックは現在のページ種類に対応していません',
  'not-authorized': 'この入力では枚数不足時の代替表示が許可されていません',
};

const BLOCK_REASON_TABLES: Readonly<Record<Locale, Readonly<Record<string, string>>>> = {
  'zh-CN': ZH_CN_BLOCK_REASON_MESSAGES,
  'zh-TW': ZH_TW_BLOCK_REASON_MESSAGES,
  en: EN_BLOCK_REASON_MESSAGES,
  ja: JA_BLOCK_REASON_MESSAGES,
};

function explainBlockReason(reason: unknown, lang: Locale): string {
  const raw =
    typeof reason === 'string'
      ? reason
      : typeof reason === 'number' || typeof reason === 'boolean'
        ? String(reason)
        : '';
  return BLOCK_REASON_TABLES[lang][raw] ?? raw;
}

/** target.kind → 界面里的实体名（diagnostics.md §5 的十种 kind）。 */
const TARGET_KIND_TABLES: Readonly<Record<Locale, Readonly<Record<string, string>>>> = {
  'zh-CN': {
    project: '项目',
    asset: '素材',
    work: '作品',
    collection: '合集',
    page: '页面',
    module: '模块',
    address: '地址',
    artifact: '产物',
    repo: '仓库',
    check: '检查',
  },
  'zh-TW': {
    project: '專案',
    asset: '素材',
    work: '作品',
    collection: '合集',
    page: '頁面',
    module: '模組',
    address: '網址',
    artifact: '產物',
    repo: '倉庫',
    check: '檢查',
  },
  en: {
    project: 'Project',
    asset: 'Asset',
    work: 'Work',
    collection: 'Collection',
    page: 'Page',
    module: 'Module',
    address: 'Address',
    artifact: 'Artifact',
    repo: 'Repository',
    check: 'Check',
  },
  ja: {
    project: 'プロジェクト',
    asset: '素材',
    work: '作品',
    collection: 'コレクション',
    page: 'ページ',
    module: 'モジュール',
    address: 'アドレス',
    artifact: '成果物',
    repo: 'リポジトリ',
    check: 'チェック',
  },
};

const CONTENT_FILE_LABELS: Readonly<Record<Locale, string>> = {
  'zh-CN': '内容文件',
  'zh-TW': '內容檔案',
  en: 'Content file',
  ja: 'コンテンツファイル',
};

const PROBLEM_SEPARATOR: Readonly<Record<Locale, string>> = {
  'zh-CN': '：',
  'zh-TW': '：',
  en: ': ',
  ja: '：',
};

function targetLabelOf(target: AppDiagnostic['target'], lang: Locale): string {
  const kindLabel = TARGET_KIND_TABLES[lang][target.kind] ?? target.kind;
  return `${kindLabel} ${target.id}`;
}

/**
 * 读盘问题（state.problems）→ 右栏诊断条目。它们不是规则 code（diagnostics.md §7
 * 第一类：schema 级错误不进表），所以直接给文案与文件路径，不给 `[code]` 占位。
 */
export function toProblemViews(problems: readonly ContentProblem[]): readonly DiagnosisView[] {
  const lang = uiLanguage();
  const sep = pickText(PROBLEM_SEPARATOR, lang);
  const label = pickText(CONTENT_FILE_LABELS, lang);
  return problems.map((problem) => ({
    code: 'schema.invalid',
    severity: 'error' as const,
    message: `${problem.path}${sep}${problem.expected}`,
    targetLabel: label,
    evidencePath: problem.path,
  }));
}

/** 诊断 code + params → 可读句子；缺表回 code 本身（发布面板与右栏共用）。 */
export function diagnosticMessage(diagnostic: AppDiagnostic): string {
  const lang = uiLanguage();
  const template = pickText(CODE_MESSAGE_TABLES, lang)[diagnostic.code];
  if (template === undefined) {
    // 缺键回 code 本身（与 @psb/i18n 的 `[code]` 占位同一思路）：
    // 宁可给稳定标识，也不编一句可能误导的文案。
    return diagnostic.code;
  }
  const pairs: Array<readonly [string, string]> = Object.entries(diagnostic.params).map(
    ([key, value]) => [
      key,
      Array.isArray(value) ? formatLocaleList(value.map(String), lang) : String(value),
    ],
  );
  if (diagnostic.params['reason'] !== undefined) {
    pairs.push(['reasonText', explainBlockReason(diagnostic.params['reason'], lang)]);
  }
  return interpolate(template, Object.fromEntries(pairs));
}

export function toDiagnosisView(diagnostic: AppDiagnostic): DiagnosisView {
  const lang = uiLanguage();
  const view: DiagnosisView = {
    code: diagnostic.code,
    severity: diagnostic.severity,
    message: diagnosticMessage(diagnostic),
    targetLabel: targetLabelOf(diagnostic.target, lang),
  };
  const evidencePath = diagnostic.evidence?.path;
  if (evidencePath !== undefined) {
    return { ...view, evidencePath };
  }
  return view;
}

export function toDiagnosisViews(items: readonly AppDiagnostic[]): DiagnosisView[] {
  return items.map(toDiagnosisView);
}

/** 读取素材的顺时针无损旋转角度（缺省回退 0，ADR-0104 / D-305）。 */
export function resolveAssetRotation(asset: Pick<AssetSummaryView, 'rotation'>): AssetRotationView {
  return asset.rotation === 90 || asset.rotation === 180 || asset.rotation === 270
    ? asset.rotation
    : 0;
}

/** 读取素材旋正后的有效展示宽高（优先基于 rawWidth/rawHeight + rotation，缺省使用已投影的 width/height）。 */
export function resolveEffectiveAssetDimensions(
  asset: Pick<AssetSummaryView, 'width' | 'height' | 'rawWidth' | 'rawHeight' | 'rotation'>,
): { readonly width: number; readonly height: number } {
  if (typeof asset.rawWidth === 'number' && typeof asset.rawHeight === 'number') {
    const rotation = resolveAssetRotation(asset);
    return rotation === 90 || rotation === 270
      ? { width: asset.rawHeight, height: asset.rawWidth }
      : { width: asset.rawWidth, height: asset.rawHeight };
  }
  return { width: asset.width, height: asset.height };
}

/** 归一化界面构图焦点坐标（越界收敛至 0..1，保留最多 4 位小数，缺省 { x: 0.5, y: 0.5 }）。 */
export function resolveAssetFocalPoint(
  focalPoint?: AssetFocalPointView | null,
): AssetFocalPointView {
  const clamp = (value: number | undefined): number => {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return 0.5;
    }
    const bounded = Math.min(1, Math.max(0, value));
    const rounded = Math.round(bounded * 10000) / 10000;
    return rounded === 0 ? 0 : rounded;
  };
  if (focalPoint === undefined || focalPoint === null) {
    return { x: 0.5, y: 0.5 };
  }
  return { x: clamp(focalPoint.x), y: clamp(focalPoint.y) };
}

/** 读取站点级默认灯箱开关（缺省回退 false，ADR-0104 / D-305）。 */
export function resolveDefaultLightbox(project: Pick<ProjectView, 'settings'>): boolean {
  return project.settings.defaultLightbox === true;
}

/** 读取公开站语言切换器显示模式（缺省回退 'header-dropdown'，ADR-0105 / D-306）。 */
export function resolveLocaleSwitcher(
  project: Pick<ProjectView, 'settings'>,
): LocaleSwitcherModeView {
  const mode = project.settings.localeSwitcher;
  return mode === 'header-dropdown' ||
    mode === 'header-inline' ||
    mode === 'footer' ||
    mode === 'hidden'
    ? mode
    : 'header-dropdown';
}
