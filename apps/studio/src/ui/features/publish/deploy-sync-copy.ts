import { pickText, type Locale } from '../../app/messages.js';
import type { DeploySyncPlatformView } from '../../data/types.js';

export interface DeploySyncCopy {
  readonly heading: string;
  readonly rootDirLabel: string;
  readonly rootDirHint: string;
  readonly desktopOnlyHint: string;
  readonly vaultUnavailableWarning: string;
  readonly readOnlyNotice: string;
  readonly platformLabels: Readonly<Record<DeploySyncPlatformView, string>>;
  readonly fields: {
    readonly cfAccountId: string;
    readonly cfProjectName: string;
    readonly cfBranch: string;
    readonly cfEnvironment: string;
    readonly cfEnvProd: string;
    readonly cfEnvPreview: string;
    readonly cfApiToken: string;
    readonly ghOwner: string;
    readonly ghRepo: string;
    readonly ghBranch: string;
    readonly ghPublishDir: string;
    readonly ghDirRoot: string;
    readonly ghDirDocs: string;
    readonly ghToken: string;
    readonly ossRegion: string;
    readonly ossBucket: string;
    readonly ossPrefix: string;
    readonly ossCustomDomain: string;
    readonly ossAkId: string;
    readonly ossAkSecret: string;
    readonly customDomainOptional: string;
  };
  readonly vault: {
    readonly title: string;
    readonly savedWithHint: string;
    readonly notSaved: string;
    readonly saveTargetBtn: string;
    readonly saveSecretBtn: string;
    readonly replaceSecretBtn: string;
    readonly cancelEditBtn: string;
    readonly removeSecretBtn: string;
    readonly savedOk: string;
  };
  readonly actions: {
    readonly checkPlanBtn: string;
    readonly checkingPlan: string;
    readonly syncNowBtn: string;
    readonly syncingBtn: string;
    readonly clearSnapshotsBtn: string;
    readonly rollbackBtn: string;
    readonly snapshotMissingTip: string;
  };
  readonly diffDialog: {
    readonly title: string;
    readonly confirmBtn: string;
    readonly cancelBtn: string;
    readonly summaryCounts: string;
    readonly safeDeleteNote: string;
    readonly targetUrlLabel: string;
    readonly firstManifestNote: string;
  };
  readonly rollbackDialog: {
    readonly title: string;
    readonly message: string;
    readonly confirmBtn: string;
    readonly cancelBtn: string;
  };
  readonly history: {
    readonly title: string;
    readonly empty: string;
    readonly snapshotsNote: string;
    readonly verifyLabels: Readonly<
      Record<'passed' | 'warnings' | 'failed' | 'unverified', string>
    >;
  };
  readonly result: {
    readonly syncOk: string;
    readonly rollbackOk: string;
    readonly syncSummary: string;
  };
}

const DEPLOY_SYNC_COPY: Readonly<Record<Locale, DeploySyncCopy>> = {
  'zh-CN': {
    heading: '一键同步上线',
    rootDirLabel: '网站根目录（包含 index.html）',
    rootDirHint:
      '自动封装单语言根入口或多语言大门页、.nojekyll 与 _headers，直接对应正式导出的外层文件夹。',
    desktopOnlyHint:
      '平台密钥安全保险箱与一键加密同步仅在桌面端软件中可用；网页模式下请改用导出 ZIP 手动上传。',
    vaultUnavailableWarning: '当前系统未启用加密凭证保险箱，为保障账号安全已禁止保存密钥。',
    readOnlyNotice: '当前站点处于只读保护中，保存平台配置与同步操作已暂停。',
    platformLabels: {
      'cloudflare-pages': 'Cloudflare Pages',
      'github-pages': 'GitHub Pages',
      'alibaba-oss': '阿里云 OSS',
    },
    fields: {
      cfAccountId: '账号 ID',
      cfProjectName: 'Pages 项目名',
      cfBranch: '生产分支',
      cfEnvironment: '发布环境',
      cfEnvProd: '正式站',
      cfEnvPreview: '预览站',
      cfApiToken: 'API 令牌（系统保险箱加密保存）',
      ghOwner: '仓库所有者',
      ghRepo: '仓库名',
      ghBranch: '发布分支',
      ghPublishDir: '发布目录',
      ghDirRoot: '/（根目录）',
      ghDirDocs: '/docs 目录',
      ghToken: '访问令牌（系统保险箱加密保存）',
      ossRegion: '地域（如 cn-hongkong）',
      ossBucket: '存储桶名称',
      ossPrefix: '子目录前缀（可选）',
      ossCustomDomain: '自定义域名（建议填写）',
      ossAkId: 'AccessKey ID',
      ossAkSecret: 'AccessKey Secret（系统保险箱加密保存）',
      customDomainOptional: '自定义域名（可选）',
    },
    vault: {
      title: '平台凭证（系统安全保险箱）',
      savedWithHint: '已加密保存（{hint}）',
      notSaved: '尚未保存平台凭证',
      saveTargetBtn: '保存目标配置',
      saveSecretBtn: '加密保存凭证',
      replaceSecretBtn: '更换凭证',
      cancelEditBtn: '取消更换',
      removeSecretBtn: '移除凭证',
      savedOk: '已加密存入系统凭证保险箱。',
    },
    actions: {
      checkPlanBtn: '检查权限与变动',
      checkingPlan: '正在核对平台与变动…',
      syncNowBtn: '确认同步上线',
      syncingBtn: '正在同步…',
      clearSnapshotsBtn: '清空本地快照',
      rollbackBtn: '退回此版',
      snapshotMissingTip: '对应本地快照已被清理，无法退回',
    },
    diffDialog: {
      title: '确认同步清单与上线',
      confirmBtn: '开始同步上线',
      cancelBtn: '取消',
      summaryCounts:
        '本次将新增 {added} 项、更新 {updated} 项、清理 {deleted} 项失效旧文件，跳过 {unchanged} 项未改动文件。',
      safeDeleteNote:
        '安全保护：仅清理光影工坊专属清单登记的失效文件，仓库或存储桶里原有的其他文件绝不会被触碰。',
      targetUrlLabel: '预计上线网址',
      firstManifestNote:
        '首次将写入 .psb-sync-manifest.json 专属受管清单，不影响同目录原有无关文件。',
    },
    rollbackDialog: {
      title: '确认退回历史版本',
      message: '将按选中的历史记录把线上站点恢复到对应版本，并自动核验公网访问结果。',
      confirmBtn: '确认退回',
      cancelBtn: '取消',
    },
    history: {
      title: '最近上线档案与版本退回',
      empty: '尚未记录过平台上线。',
      snapshotsNote: '阿里云本地恢复快照：共 {count} 份（{size}）',
      verifyLabels: {
        passed: '公网巡检通过',
        warnings: '巡检有提醒',
        failed: '巡检异常',
        unverified: '未巡检',
      },
    },
    result: {
      syncOk: '已完成同步并记入上线档案单。',
      rollbackOk: '已恢复至选定历史版本并更新上线档案单。',
      syncSummary: '上传 {uploaded} 项 · 清理 {deleted} 项',
    },
  },
  'zh-TW': {
    heading: '一鍵同步上線',
    rootDirLabel: '網站根目錄（包含 index.html）',
    rootDirHint:
      '自動封裝單語根入口或多語入口頁、.nojekyll 與 _headers，對應正式匯出的外層資料夾。',
    desktopOnlyHint:
      '平台金鑰保險箱與一鍵加密同步僅在桌面端軟體中可用；網頁模式請改為匯出 ZIP 手動上傳。',
    vaultUnavailableWarning: '目前系統未啟用加密憑證保險箱，為保障帳號安全已禁止儲存金鑰。',
    readOnlyNotice: '目前站點處於唯讀保護中，儲存配置與同步操作已停用。',
    platformLabels: {
      'cloudflare-pages': 'Cloudflare Pages',
      'github-pages': 'GitHub Pages',
      'alibaba-oss': '阿里雲 OSS',
    },
    fields: {
      cfAccountId: '帳號 ID',
      cfProjectName: 'Pages 專案名稱',
      cfBranch: '生產分支',
      cfEnvironment: '發布環境',
      cfEnvProd: '正式站',
      cfEnvPreview: '預覽站',
      cfApiToken: 'API 權杖（系統保險箱加密保存）',
      ghOwner: '倉庫擁有者',
      ghRepo: '倉庫名稱',
      ghBranch: '發布分支',
      ghPublishDir: '發布目錄',
      ghDirRoot: '/（根目錄）',
      ghDirDocs: '/docs 目錄',
      ghToken: '存取權杖（系統保險箱加密保存）',
      ossRegion: '地域（如 cn-hongkong）',
      ossBucket: '儲存桶名稱',
      ossPrefix: '子目錄前綴（可選）',
      ossCustomDomain: '自訂網域（建議填寫）',
      ossAkId: 'AccessKey ID',
      ossAkSecret: 'AccessKey Secret（系統保險箱加密保存）',
      customDomainOptional: '自訂網域（可選）',
    },
    vault: {
      title: '平台憑證（系統安全保險箱）',
      savedWithHint: '已加密儲存（{hint}）',
      notSaved: '尚未儲存平台憑證',
      saveTargetBtn: '儲存目標配置',
      saveSecretBtn: '加密儲存憑證',
      replaceSecretBtn: '更換憑證',
      cancelEditBtn: '取消更換',
      removeSecretBtn: '移除憑證',
      savedOk: '已加密存入系統憑證保險箱。',
    },
    actions: {
      checkPlanBtn: '檢查權限與變動',
      checkingPlan: '正在核對平台與變動…',
      syncNowBtn: '確認同步上線',
      syncingBtn: '正在同步…',
      clearSnapshotsBtn: '清空本地快照',
      rollbackBtn: '退回此版',
      snapshotMissingTip: '對應本地快照已被清理，無法退回',
    },
    diffDialog: {
      title: '確認同步清單與上線',
      confirmBtn: '開始同步上線',
      cancelBtn: '取消',
      summaryCounts:
        '本次將新增 {added} 項、更新 {updated} 項、清理 {deleted} 項失效舊檔，略過 {unchanged} 項未變動檔案。',
      safeDeleteNote:
        '安全保護：僅清理光影工坊專屬清單登記的失效檔案，倉庫或儲存桶原有其他檔案絕不被觸碰。',
      targetUrlLabel: '預計上線網址',
      firstManifestNote: '首次將寫入 .psb-sync-manifest.json 專屬受管清單，不影響原有其他檔案。',
    },
    rollbackDialog: {
      title: '確認退回歷史版本',
      message: '將依所選歷史紀錄將線上站點恢復至對應版本，並自動核驗公網存取狀態。',
      confirmBtn: '確認退回',
      cancelBtn: '取消',
    },
    history: {
      title: '最近上線檔案與版本退回',
      empty: '尚未記錄平台同步上線。',
      snapshotsNote: '阿里雲本地恢復快照：共 {count} 份（{size}）',
      verifyLabels: {
        passed: '公網巡檢通過',
        warnings: '巡檢有提醒',
        failed: '巡檢異常',
        unverified: '未巡檢',
      },
    },
    result: {
      syncOk: '已完成同步並記入上線檔案單。',
      rollbackOk: '已恢復至選定歷史版本並更新上線檔案單。',
      syncSummary: '上傳 {uploaded} 項 · 清理 {deleted} 項',
    },
  },
  en: {
    heading: 'One-Click Sync',
    rootDirLabel: 'Site root folder (contains index.html)',
    rootDirHint:
      'Packages single-locale root or multi-locale gateway index.html, .nojekyll, and _headers automatically.',
    desktopOnlyHint:
      'Encrypted credential vault and one-click sync are only available in the desktop app. Use ZIP export in browser mode.',
    vaultUnavailableWarning:
      'OS credential encryption is unavailable here; saving secrets is blocked to prevent plaintext storage.',
    readOnlyNotice: 'Read-only lock active: saving targets and syncing are disabled.',
    platformLabels: {
      'cloudflare-pages': 'Cloudflare Pages',
      'github-pages': 'GitHub Pages',
      'alibaba-oss': 'Alibaba Cloud OSS',
    },
    fields: {
      cfAccountId: 'Account ID',
      cfProjectName: 'Pages project name',
      cfBranch: 'Production branch',
      cfEnvironment: 'Environment',
      cfEnvProd: 'Production',
      cfEnvPreview: 'Preview',
      cfApiToken: 'API token (encrypted in OS vault)',
      ghOwner: 'Repository owner',
      ghRepo: 'Repository name',
      ghBranch: 'Publish branch',
      ghPublishDir: 'Publish folder',
      ghDirRoot: '/ (root)',
      ghDirDocs: '/docs folder',
      ghToken: 'Access token (encrypted in OS vault)',
      ossRegion: 'Region (e.g. cn-hongkong)',
      ossBucket: 'Bucket name',
      ossPrefix: 'Key prefix (optional)',
      ossCustomDomain: 'Custom domain (recommended)',
      ossAkId: 'AccessKey ID',
      ossAkSecret: 'AccessKey Secret (encrypted in OS vault)',
      customDomainOptional: 'Custom domain (optional)',
    },
    vault: {
      title: 'Credentials (OS encrypted vault)',
      savedWithHint: 'Encrypted & stored ({hint})',
      notSaved: 'No credentials stored yet',
      saveTargetBtn: 'Save target config',
      saveSecretBtn: 'Save to vault',
      replaceSecretBtn: 'Replace secret',
      cancelEditBtn: 'Cancel',
      removeSecretBtn: 'Remove',
      savedOk: 'Saved in OS encrypted vault.',
    },
    actions: {
      checkPlanBtn: 'Check permissions & diff',
      checkingPlan: 'Checking target & diff…',
      syncNowBtn: 'Sync online',
      syncingBtn: 'Syncing…',
      clearSnapshotsBtn: 'Clear local snapshots',
      rollbackBtn: 'Restore',
      snapshotMissingTip: 'Local snapshot was cleared; restore unavailable',
    },
    diffDialog: {
      title: 'Confirm file changes & sync',
      confirmBtn: 'Start sync',
      cancelBtn: 'Cancel',
      summaryCounts:
        'Will add {added}, update {updated}, remove {deleted} obsolete managed files, and skip {unchanged} unchanged files.',
      safeDeleteNote:
        'Safety guard: only obsolete files listed in Light Studio manifest are removed; unrelated files stay untouched.',
      targetUrlLabel: 'Target URL',
      firstManifestNote:
        'First sync creates .psb-sync-manifest.json without touching existing unrelated files.',
    },
    rollbackDialog: {
      title: 'Confirm restore',
      message:
        'Restore the live site to the selected historical version and re-verify the public URL.',
      confirmBtn: 'Restore version',
      cancelBtn: 'Cancel',
    },
    history: {
      title: 'Recent sync history & restore',
      empty: 'No platform sync recorded yet.',
      snapshotsNote: 'OSS local restore snapshots: {count} ({size})',
      verifyLabels: {
        passed: 'Live check passed',
        warnings: 'Passed with warnings',
        failed: 'Live check failed',
        unverified: 'Unverified',
      },
    },
    result: {
      syncOk: 'Synced and recorded in deployments ledger.',
      rollbackOk: 'Restored selected release and updated ledger.',
      syncSummary: 'Uploaded {uploaded} · Cleaned {deleted}',
    },
  },
  ja: {
    heading: 'ワンクリック同期公開',
    rootDirLabel: 'サイトルートフォルダー（index.html を含む層）',
    rootDirHint:
      '単言語ルートまたは多言語入口ページ・.nojekyll・_headers を自動構成して同期します。',
    desktopOnlyHint:
      '認証金庫とワンクリック同期はデスクトップアプリ専用です。ブラウザモードでは ZIP 出力をご利用ください。',
    vaultUnavailableWarning:
      'OS の暗号化キーストアが利用できないため、平文保存を防ぐため認証情報の保存は無効です。',
    readOnlyNotice: '読み取り専用ロック中のため、設定保存と同期は無効です。',
    platformLabels: {
      'cloudflare-pages': 'Cloudflare Pages',
      'github-pages': 'GitHub Pages',
      'alibaba-oss': 'Alibaba Cloud OSS',
    },
    fields: {
      cfAccountId: 'アカウント ID',
      cfProjectName: 'Pages プロジェクト名',
      cfBranch: '本番ブランチ',
      cfEnvironment: '公開環境',
      cfEnvProd: '本番サイト',
      cfEnvPreview: 'プレビュー',
      cfApiToken: 'API トークン（OS 金庫に暗号化保存）',
      ghOwner: 'リポジトリ所有者',
      ghRepo: 'リポジトリ名',
      ghBranch: '公開ブランチ',
      ghPublishDir: '公開ディレクトリ',
      ghDirRoot: '/（ルート）',
      ghDirDocs: '/docs フォルダー',
      ghToken: 'アクセストークン（OS 金庫に暗号化保存）',
      ossRegion: 'リージョン（例: cn-hongkong）',
      ossBucket: 'バケット名',
      ossPrefix: 'パスプレフィックス（任意）',
      ossCustomDomain: 'カスタムドメイン（推奨）',
      ossAkId: 'AccessKey ID',
      ossAkSecret: 'AccessKey Secret（OS 金庫に暗号化保存）',
      customDomainOptional: 'カスタムドメイン（任意）',
    },
    vault: {
      title: '認証情報（OS 暗号化金庫）',
      savedWithHint: '暗号化保存済み（{hint}）',
      notSaved: '認証情報は未保存です',
      saveTargetBtn: '公開先設定を保存',
      saveSecretBtn: '暗号化して保存',
      replaceSecretBtn: '入れ替える',
      cancelEditBtn: 'キャンセル',
      removeSecretBtn: '削除',
      savedOk: 'OS の暗号化金庫に保存しました。',
    },
    actions: {
      checkPlanBtn: '権限と差分を確認',
      checkingPlan: '権限と差分を確認中…',
      syncNowBtn: 'ワンクリック同期',
      syncingBtn: '同期中…',
      clearSnapshotsBtn: 'ローカルスナップショット削除',
      rollbackBtn: 'この版へ戻す',
      snapshotMissingTip: 'ローカルスナップショットが削除済みのため戻せません',
    },
    diffDialog: {
      title: '同期差分と公開の確認',
      confirmBtn: '同期を開始',
      cancelBtn: 'キャンセル',
      summaryCounts:
        '追加 {added} 件・更新 {updated} 件・旧ファイル削除 {deleted} 件（変更なし {unchanged} 件はスキップ）。',
      safeDeleteNote:
        '安全保護：Light Studio 管理リスト内の古いファイルのみ削除し、既存の関係ないファイルには一切触れません。',
      targetUrlLabel: '公開予定 URL',
      firstManifestNote:
        '初回同期時に .psb-sync-manifest.json を作成します。他のファイルは保持されます。',
    },
    rollbackDialog: {
      title: '以前のバージョンへ戻す確認',
      message: '選択した履歴の状態でサイトを復元し、公開 URL を自動検証します。',
      confirmBtn: '復元する',
      cancelBtn: 'キャンセル',
    },
    history: {
      title: '最近の公開履歴と復元',
      empty: '同期公開の履歴はまだありません。',
      snapshotsNote: 'OSS ローカル復元スナップショット：{count} 件（{size}）',
      verifyLabels: {
        passed: '公開チェック合格',
        warnings: '注意あり',
        failed: '公開チェック異常',
        unverified: '未検証',
      },
    },
    result: {
      syncOk: '同期を完了し、公開台帳に記録しました。',
      rollbackOk: '選択したバージョンへ復元しました。',
      syncSummary: 'アップロード {uploaded} 件 · 削除 {deleted} 件',
    },
  },
};

export function deploySyncCopy(lang?: Locale): DeploySyncCopy {
  return pickText(DEPLOY_SYNC_COPY, lang);
}
