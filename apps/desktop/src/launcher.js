'use strict';

(function () {
  var THEME_STORAGE_KEY = 'psb-desktop-launcher-theme';

  var TEMPLATE_INFO = {
    'photography-portfolio': {
      name: '摄影作品集',
      desc: '含首页、展列、关于与联系，适合绝大多数摄影站开篇。',
      pages: ['首页', '精选作品集', '专题故事', '关于与联系'],
      look: '暗房炭黑底色 · 极简底轨按钮 · 现代无衬线与衬线混排',
    },
    'swiss-editorial-portfolio': {
      name: '瑞士编排画册',
      desc: '纸白细线分栏 · 刊物目录与双拼对照。',
      pages: ['封面目录页', '刊物专栏', '双拼对照集', '作者档案与联系'],
      look: '暖纸白画布 · 建筑细线分栏 · 编目档案排版',
    },
    'soft-minimal-gallery': {
      name: '柔弧极简画廊',
      desc: '暖白大片留白 · 静物画廊与原片细节。',
      pages: ['画廊首页', '静态原比例瀑布流', '单作细览页', '联系与约拍'],
      look: '美术馆柔光白 · 微弧边角 · 大留白呼吸感',
    },
    'darkroom-narrative': {
      name: '暗房叙事胶片',
      desc: '深墨暗房影调 · 滚屏叙事与检片剧场。',
      pages: ['影调序幕', '时间轴暗房长卷', '底片检视厅', '关于与展览'],
      look: '深墨暗房影调 · 柔雾渐变转场 · 检片剧场体验',
    },
    'swiss-exhibition-chronicle': {
      name: '瑞士展陈编年',
      desc: '折屏巨幕开场 · 空间长廊与时间轴。',
      pages: ['折屏展厅入口', '空间长廊专题', '跨年时间轴', '履历与联系'],
      look: '影院深灰 · 折屏开场视窗 · 结构化编年刻度',
    },
    'soft-minimal-monograph': {
      name: '柔弧藏书画册',
      desc: '大幕导览入口 · 藏书函套与光桌看片。',
      pages: ['藏书扉页导览', '主题画册目录', '光桌看片台', '出版与联系'],
      look: '柔光暖纸 · 柔雾胶囊按钮 · 藏书级跨页阅读节奏',
    },
    blank: {
      name: '空白站点',
      desc: '仅含基本首页，从零自行搭建栏目与页面。',
      pages: ['基础首页'],
      look: '干净素底骨架 · 自由增减版块与自定义目录',
    },
  };

  var createForm = document.getElementById('create-form');
  var createBtn = document.getElementById('create');
  var openBtn = document.getElementById('open');
  var restoreOpenBtn = document.getElementById('restore');
  var themeToggleBtn = document.getElementById('theme-toggle');

  var templateSelect = document.getElementById('site-template');
  var templateCards = Array.prototype.slice.call(document.querySelectorAll('.np-tpl-card'));
  var previewButtons = Array.prototype.slice.call(
    document.querySelectorAll('[data-preview-template]'),
  );

  var siteNameInput = document.getElementById('site-name');
  var siteNameError = document.getElementById('site-name-error');
  var siteAuthorInput = document.getElementById('site-author');
  var localeButtons = Array.prototype.slice.call(
    document.querySelectorAll('#locale-group [data-locale]'),
  );

  var pickDirBtn = document.getElementById('pick-dir');
  var clearDirBtn = document.getElementById('clear-dir');
  var dirPathDisplay = document.getElementById('dir-path-display');
  var dirStatusEl = document.getElementById('dir-status');
  var dirStatusText = document.getElementById('dir-status-text');
  var openExistingDirBtn = document.getElementById('open-existing-dir');

  var pickSeedFilesBtn = document.getElementById('pick-seed-files');
  var pickSeedDirBtn = document.getElementById('pick-seed-dir');
  var clearSeedBtn = document.getElementById('clear-seed');
  var seedSummaryBadge = document.getElementById('seed-summary-badge');
  var seedSelectedInfo = document.getElementById('seed-selected-info');

  var statusEl = document.getElementById('status');
  var cancelNoteEl = document.getElementById('cancel-note');
  var footerSummary = document.getElementById('footer-summary');
  var recentList = document.getElementById('recent-list');
  var recentEmpty = document.getElementById('recent-empty');

  var previewDialog = document.getElementById('tpl-preview-dialog');
  var previewTitle = document.getElementById('tpl-preview-title');
  var previewDesc = document.getElementById('tpl-preview-desc');
  var previewPages = document.getElementById('tpl-preview-pages');
  var previewLook = document.getElementById('tpl-preview-look');
  var previewApplyBtn = document.getElementById('tpl-preview-apply');
  var previewCloseBtn = document.getElementById('tpl-preview-close');
  var previewCancelBtn = document.getElementById('tpl-preview-cancel');

  var restoreDialog = document.getElementById('restore-dialog');
  var restoreCloseBtn = document.getElementById('restore-close');
  var restoreCancelBtn = document.getElementById('restore-cancel');
  var restorePickArchiveBtn = document.getElementById('restore-pick-archive');
  var restoreArchiveLabel = document.getElementById('restore-archive-label');
  var restorePickDirBtn = document.getElementById('restore-pick-dir');
  var restoreDirLabel = document.getElementById('restore-dir-label');
  var restoreDirStatus = document.getElementById('restore-dir-status');
  var restoreErrorEl = document.getElementById('restore-error');
  var restoreSubmitBtn = document.getElementById('restore-submit');

  var busy = false;
  var selectedTemplate = (templateSelect && templateSelect.value) || 'photography-portfolio';
  var selectedLocaleMode = 'zh';
  var pickedDir = null;
  var dirInspection = null;
  var seedState = { mode: 'none', dir: null, files: [] };
  var previewingTemplateId = selectedTemplate;
  var restoreState = { archivePath: null, targetRoot: null, dirInspection: null };
  var nameTouched = false;

  function bridge() {
    return window.psbDesktop || null;
  }

  function applyTheme(theme) {
    var normalized = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', normalized);
    if (themeToggleBtn) {
      themeToggleBtn.textContent = normalized === 'light' ? '深色界面' : '浅色界面';
      themeToggleBtn.setAttribute('aria-pressed', normalized === 'light' ? 'true' : 'false');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, normalized);
    } catch {
      // ignore storage failure
    }
    var b = bridge();
    if (b && typeof b.setWindowTheme === 'function') {
      void b.setWindowTheme(normalized);
    }
  }

  function initTheme() {
    var stored = 'dark';
    try {
      if (window.localStorage.getItem(THEME_STORAGE_KEY) === 'light') {
        stored = 'light';
      }
    } catch {
      stored = 'dark';
    }
    applyTheme(stored);
  }

  function showStatus(msg) {
    if (cancelNoteEl) {
      cancelNoteEl.hidden = true;
      cancelNoteEl.textContent = '';
    }
    if (!statusEl) {
      return;
    }
    if (!msg) {
      statusEl.hidden = true;
      statusEl.textContent = '';
      return;
    }
    statusEl.hidden = false;
    statusEl.textContent = msg;
  }

  function showCancelNote(msg) {
    showStatus('');
    if (!cancelNoteEl) {
      return;
    }
    cancelNoteEl.hidden = false;
    cancelNoteEl.textContent = msg;
  }

  function formatBytes(bytes) {
    if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) {
      return '';
    }
    if (bytes < 1024) {
      return bytes + ' B';
    }
    if (bytes < 1024 * 1024) {
      return (bytes / 1024).toFixed(1) + ' KB';
    }
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function validateSiteName(showIfEmpty) {
    if (!siteNameInput || !siteNameError) {
      return true;
    }
    var raw = siteNameInput.value;
    var trimmed = raw.trim();
    var err = '';
    if (trimmed.length === 0) {
      err = '请填写网站名称，不能留空（不会直接用文件夹名替代）。';
    } else if (trimmed.endsWith('.') || raw.endsWith(' ')) {
      err = '网站名称不能以空格或英文句点结尾，请调整后再继续。';
    }

    if (err && (showIfEmpty || nameTouched)) {
      siteNameError.hidden = false;
      siteNameError.textContent = err;
      siteNameInput.setAttribute('aria-invalid', 'true');
    } else {
      siteNameError.hidden = true;
      siteNameError.textContent = '';
      siteNameInput.setAttribute('aria-invalid', 'false');
    }
    return err === '';
  }

  function isTargetDirBlocking() {
    if (!dirInspection) {
      return false;
    }
    return dirInspection.state !== 'missing' && dirInspection.state !== 'empty';
  }

  function syncCreateEnabled() {
    var nameOk = validateSiteName(false);
    var dirBlocked = isTargetDirBlocking();
    if (createBtn) {
      createBtn.disabled = busy || !nameOk || dirBlocked;
    }
  }

  function syncFooterSummary() {
    if (!footerSummary) {
      return;
    }
    var info = TEMPLATE_INFO[selectedTemplate] || { name: selectedTemplate };
    var localeText = selectedLocaleMode === 'zh,en' ? '中英双语' : '仅简体中文';
    var parts = ['已选：' + info.name, localeText];
    if (pickedDir && dirInspection) {
      if (dirInspection.state === 'missing' || dirInspection.state === 'empty') {
        parts.push('目标空文件夹已就绪');
      } else if (dirInspection.state === 'existing-project') {
        parts.push('目标为已有站点');
      } else {
        parts.push('目标文件夹非空');
      }
    } else {
      parts.push('待选文件夹');
    }
    if (seedState.mode === 'files' && seedState.files.length > 0) {
      parts.push('附带 ' + seedState.files.length + ' 张照片');
    } else if (seedState.mode === 'dir' && seedState.dir) {
      parts.push('附带照片目录');
    }
    footerSummary.textContent = parts.join(' · ');
  }

  function setBusy(nextBusy, actionLabel) {
    busy = nextBusy;
    if (createBtn) {
      createBtn.textContent =
        nextBusy && actionLabel === 'create' ? '正在创建站点与历史…' : '新建站点并打开';
    }
    if (openBtn) {
      openBtn.disabled = nextBusy;
    }
    if (restoreOpenBtn) {
      restoreOpenBtn.disabled = nextBusy;
    }
    if (pickDirBtn) {
      pickDirBtn.disabled = nextBusy;
    }
    var recentBtns = recentList ? recentList.querySelectorAll('button') : [];
    for (var i = 0; i < recentBtns.length; i += 1) {
      recentBtns[i].disabled = nextBusy;
    }
    syncCreateEnabled();
    syncRestoreSubmitState();
  }

  function syncTemplateSelection(templateId) {
    if (!TEMPLATE_INFO[templateId]) {
      return;
    }
    selectedTemplate = templateId;
    if (templateSelect && templateSelect.value !== templateId) {
      templateSelect.value = templateId;
    }
    for (var i = 0; i < templateCards.length; i += 1) {
      var card = templateCards[i];
      var isMatch = card.getAttribute('data-template') === templateId;
      card.classList.toggle('is-selected', isMatch);
      card.setAttribute('aria-checked', isMatch ? 'true' : 'false');
      card.setAttribute('tabindex', isMatch ? '0' : '-1');
    }
    syncFooterSummary();
  }

  function syncLocaleSelection(mode) {
    selectedLocaleMode = mode === 'zh,en' ? 'zh,en' : 'zh';
    for (var i = 0; i < localeButtons.length; i += 1) {
      var btn = localeButtons[i];
      var match = btn.getAttribute('data-locale') === selectedLocaleMode;
      btn.setAttribute('aria-pressed', match ? 'true' : 'false');
    }
    syncFooterSummary();
  }

  function renderDirInspection() {
    if (!dirPathDisplay || !dirStatusEl || !dirStatusText || !clearDirBtn || !openExistingDirBtn) {
      return;
    }
    if (!pickedDir || !dirInspection) {
      dirPathDisplay.textContent =
        '尚未选择存放文件夹（可现在选好，或点击下方「新建站点并打开」时再选）';
      dirPathDisplay.removeAttribute('title');
      dirPathDisplay.classList.add('is-placeholder');
      clearDirBtn.hidden = true;
      dirStatusEl.hidden = true;
      dirStatusEl.className = 'np-dir-status';
      openExistingDirBtn.hidden = true;
      syncCreateEnabled();
      syncFooterSummary();
      return;
    }

    dirPathDisplay.textContent = pickedDir;
    dirPathDisplay.title = pickedDir;
    dirPathDisplay.classList.remove('is-placeholder');
    clearDirBtn.hidden = false;
    dirStatusEl.hidden = false;
    openExistingDirBtn.hidden = true;

    if (dirInspection.state === 'missing') {
      dirStatusEl.className = 'np-dir-status is-ok';
      dirStatusText.textContent = '目标文件夹尚未建立，创建时会自动新建并初始化站点。';
    } else if (dirInspection.state === 'empty') {
      dirStatusEl.className = 'np-dir-status is-ok';
      dirStatusText.textContent = '该文件夹为空，可以安全新建摄影站点。';
    } else if (dirInspection.state === 'existing-project') {
      dirStatusEl.className = 'np-dir-status is-warn';
      var titleSuffix = dirInspection.siteName ? '（「' + dirInspection.siteName + '」）' : '';
      dirStatusText.textContent =
        '该目录里已有一个建好的摄影站点' + titleSuffix + '，不能覆盖创建。';
      openExistingDirBtn.hidden = false;
    } else if (dirInspection.state === 'not-directory') {
      dirStatusEl.className = 'np-dir-status is-danger';
      dirStatusText.textContent = '所选路径不是文件夹，无法在此创建站点，请改选空文件夹。';
    } else {
      dirStatusEl.className = 'np-dir-status is-danger';
      dirStatusText.textContent =
        '该目录不是空的（已有 ' +
        String(dirInspection.entryCount || 1) +
        ' 项内容），请另选空文件夹；为保护原有文件，无法在此创建。';
    }
    syncCreateEnabled();
    syncFooterSummary();
  }

  function renderSeedSummary() {
    if (!seedSummaryBadge || !seedSelectedInfo || !clearSeedBtn) {
      return;
    }
    if (seedState.mode === 'files' && seedState.files.length > 0) {
      seedSummaryBadge.textContent = '已选 ' + seedState.files.length + ' 张照片';
      seedSelectedInfo.hidden = false;
      var previewNames = seedState.files
        .slice(0, 3)
        .map(function (item) {
          return item.name;
        })
        .join('、');
      var tail = seedState.files.length > 3 ? ' 等 ' + seedState.files.length + ' 张' : '';
      seedSelectedInfo.textContent = '已选照片文件：' + previewNames + tail;
      clearSeedBtn.hidden = false;
    } else if (seedState.mode === 'dir' && seedState.dir) {
      seedSummaryBadge.textContent = '照片目录 · ' + String(seedState.photoCount || 0) + ' 张';
      seedSelectedInfo.hidden = false;
      seedSelectedInfo.textContent =
        '已选照片文件夹：' +
        seedState.dir +
        '（识别到 ' +
        String(seedState.photoCount || 0) +
        ' 个可导入文件）';
      clearSeedBtn.hidden = false;
    } else {
      seedSummaryBadge.textContent = '未添加';
      seedSelectedInfo.hidden = true;
      seedSelectedInfo.textContent = '';
      clearSeedBtn.hidden = true;
    }
    syncFooterSummary();
  }

  function openTemplatePreview(templateId) {
    var info = TEMPLATE_INFO[templateId];
    if (!info || !previewDialog) {
      return;
    }
    previewingTemplateId = templateId;
    if (previewTitle) {
      previewTitle.textContent = info.name;
    }
    if (previewDesc) {
      previewDesc.textContent = info.desc;
    }
    if (previewPages) {
      previewPages.innerHTML = '';
      for (var i = 0; i < info.pages.length; i += 1) {
        var li = document.createElement('li');
        li.textContent = info.pages[i];
        previewPages.appendChild(li);
      }
    }
    if (previewLook) {
      previewLook.textContent = info.look;
    }
    if (previewApplyBtn) {
      previewApplyBtn.disabled = selectedTemplate === templateId;
      previewApplyBtn.textContent = selectedTemplate === templateId ? '当前已选用' : '改用这套搭配';
    }
    if (typeof previewDialog.showModal === 'function') {
      previewDialog.showModal();
    } else {
      previewDialog.setAttribute('open', 'open');
    }
  }

  function closeTemplatePreview() {
    if (!previewDialog) {
      return;
    }
    if (typeof previewDialog.close === 'function' && previewDialog.open) {
      previewDialog.close();
    } else {
      previewDialog.removeAttribute('open');
    }
  }

  function syncRestoreSubmitState() {
    if (!restoreSubmitBtn) {
      return;
    }
    var hasArchive = Boolean(restoreState.archivePath);
    var dirBlocked =
      restoreState.dirInspection &&
      restoreState.dirInspection.state !== 'missing' &&
      restoreState.dirInspection.state !== 'empty';
    restoreSubmitBtn.disabled = busy || !hasArchive || Boolean(dirBlocked);
  }

  function renderRestoreDialogState() {
    if (restoreArchiveLabel) {
      if (restoreState.archivePath) {
        restoreArchiveLabel.textContent =
          restoreState.archiveName + ' (' + formatBytes(restoreState.archiveBytes) + ')';
        restoreArchiveLabel.classList.remove('is-placeholder');
      } else {
        restoreArchiveLabel.textContent = '尚未选择 .tar.gz 或 .tgz 备份包';
        restoreArchiveLabel.classList.add('is-placeholder');
      }
    }
    if (restoreDirLabel) {
      if (restoreState.targetRoot) {
        restoreDirLabel.textContent = restoreState.targetRoot;
        restoreDirLabel.classList.remove('is-placeholder');
      } else {
        restoreDirLabel.textContent = '尚未选择目标空文件夹（点右侧先选好，或开始恢复时挑选）';
        restoreDirLabel.classList.add('is-placeholder');
      }
    }
    if (restoreDirStatus) {
      var ins = restoreState.dirInspection;
      if (!restoreState.targetRoot || !ins) {
        restoreDirStatus.hidden = true;
        restoreDirStatus.textContent = '';
        restoreDirStatus.className = 'np-dir-status';
      } else {
        restoreDirStatus.hidden = false;
        if (ins.state === 'missing' || ins.state === 'empty') {
          restoreDirStatus.className = 'np-dir-status is-ok';
          restoreDirStatus.textContent =
            ins.state === 'missing'
              ? '目标文件夹尚未创建，恢复时会自动新建并解包站点。'
              : '目标文件夹为空，可以安全解包恢复。';
        } else if (ins.state === 'existing-project') {
          restoreDirStatus.className = 'np-dir-status is-warn';
          restoreDirStatus.textContent = '该文件夹里已经有摄影站点，请另选空文件夹以免覆盖。';
        } else {
          restoreDirStatus.className = 'np-dir-status is-danger';
          restoreDirStatus.textContent = '所选目标不是空文件夹，请换一个空文件夹。';
        }
      }
    }
    syncRestoreSubmitState();
  }

  function openRestoreDialog() {
    if (!restoreDialog) {
      return;
    }
    if (restoreErrorEl) {
      restoreErrorEl.hidden = true;
      restoreErrorEl.textContent = '';
    }
    renderRestoreDialogState();
    if (typeof restoreDialog.showModal === 'function') {
      restoreDialog.showModal();
    } else {
      restoreDialog.setAttribute('open', 'open');
    }
  }

  function closeRestoreDialog() {
    if (!restoreDialog) {
      return;
    }
    if (typeof restoreDialog.close === 'function' && restoreDialog.open) {
      restoreDialog.close();
    } else {
      restoreDialog.removeAttribute('open');
    }
  }

  function shortDirLabel(absRoot) {
    if (typeof absRoot !== 'string') {
      return '';
    }
    var parts = absRoot.split(/[\\/]+/u).filter(Boolean);
    if (parts.length <= 2) {
      return absRoot;
    }
    return parts.slice(-2).join(' / ');
  }

  async function refreshRecent() {
    if (!recentList || !recentEmpty) {
      return;
    }
    var b = bridge();
    if (!b || typeof b.getRecentProjects !== 'function') {
      return;
    }
    try {
      var entries = await b.getRecentProjects();
      recentList.innerHTML = '';
      if (!Array.isArray(entries) || entries.length === 0) {
        recentEmpty.hidden = false;
        return;
      }
      recentEmpty.hidden = true;
      var shown = entries.slice(0, 8);
      for (var i = 0; i < shown.length; i += 1) {
        var entry = shown[i];
        var li = document.createElement('li');
        var itemBtn = document.createElement('button');
        itemBtn.type = 'button';
        itemBtn.className = 'np-recent-btn';
        itemBtn.setAttribute('data-recent-root', entry.root);
        itemBtn.title = entry.root;

        var titleSpan = document.createElement('span');
        titleSpan.className = 'np-recent-name';
        titleSpan.textContent = entry.name || entry.root;

        var subSpan = document.createElement('span');
        subSpan.className = 'np-recent-sub';
        var tplName =
          entry.templateId && TEMPLATE_INFO[entry.templateId]
            ? TEMPLATE_INFO[entry.templateId].name + ' · '
            : '';
        subSpan.textContent = tplName + shortDirLabel(entry.root);

        itemBtn.appendChild(titleSpan);
        itemBtn.appendChild(subSpan);
        (function (targetRoot) {
          itemBtn.addEventListener('click', function () {
            void openRecent(targetRoot);
          });
        })(entry.root);
        li.appendChild(itemBtn);
        recentList.appendChild(li);
      }
    } catch {
      recentEmpty.hidden = false;
    }
  }

  async function openRecent(root) {
    if (busy) {
      return;
    }
    var b = bridge();
    if (!b || typeof b.switchProject !== 'function') {
      showStatus('桌面通道尚未就绪。');
      return;
    }
    showStatus('');
    setBusy(true, 'open');
    try {
      var res = await b.switchProject(root);
      if (res && !res.ok) {
        showStatus(res.message || '打开站点失败。');
        void refreshRecent();
      }
    } catch (error) {
      showStatus(error && error.message ? error.message : String(error));
    } finally {
      setBusy(false, '');
    }
  }

  if (themeToggleBtn) {
    themeToggleBtn.addEventListener('click', function () {
      var cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'light' ? 'dark' : 'light');
    });
  }

  for (var i = 0; i < templateCards.length; i += 1) {
    (function (card) {
      card.addEventListener('click', function (event) {
        var target = event.target;
        if (target && target.closest && target.closest('[data-preview-template]')) {
          return;
        }
        syncTemplateSelection(card.getAttribute('data-template'));
      });
      card.addEventListener('keydown', function (event) {
        var idx = templateCards.indexOf(card);
        if (idx < 0) {
          return;
        }
        var nextIdx = -1;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
          nextIdx = (idx + 1) % templateCards.length;
        } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
          nextIdx = (idx - 1 + templateCards.length) % templateCards.length;
        } else if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          syncTemplateSelection(card.getAttribute('data-template'));
          return;
        }
        if (nextIdx >= 0) {
          event.preventDefault();
          var targetCard = templateCards[nextIdx];
          syncTemplateSelection(targetCard.getAttribute('data-template'));
          targetCard.focus();
        }
      });
    })(templateCards[i]);
  }

  for (var j = 0; j < previewButtons.length; j += 1) {
    (function (btn) {
      btn.addEventListener('click', function (event) {
        event.stopPropagation();
        var tid = btn.getAttribute('data-preview-template');
        if (tid) {
          openTemplatePreview(tid);
        }
      });
    })(previewButtons[j]);
  }

  if (previewCloseBtn) {
    previewCloseBtn.addEventListener('click', closeTemplatePreview);
  }
  if (previewCancelBtn) {
    previewCancelBtn.addEventListener('click', closeTemplatePreview);
  }
  if (previewApplyBtn) {
    previewApplyBtn.addEventListener('click', function () {
      syncTemplateSelection(previewingTemplateId);
      closeTemplatePreview();
    });
  }

  if (templateSelect) {
    templateSelect.addEventListener('change', function () {
      syncTemplateSelection(templateSelect.value);
    });
  }

  if (siteNameInput) {
    siteNameInput.addEventListener('input', function () {
      nameTouched = true;
      syncCreateEnabled();
    });
    siteNameInput.addEventListener('blur', function () {
      nameTouched = true;
      validateSiteName(true);
      syncCreateEnabled();
    });
  }

  for (var k = 0; k < localeButtons.length; k += 1) {
    (function (btn) {
      btn.addEventListener('click', function () {
        syncLocaleSelection(btn.getAttribute('data-locale'));
      });
    })(localeButtons[k]);
  }

  if (pickDirBtn) {
    pickDirBtn.addEventListener('click', async function () {
      if (busy) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.pickNewSiteDirectory !== 'function') {
        showStatus('桌面通道尚未就绪。');
        return;
      }
      showStatus('');
      var res = await b.pickNewSiteDirectory();
      if (res && !res.canceled) {
        pickedDir = res.path;
        dirInspection = res.inspection;
        renderDirInspection();
      }
    });
  }

  if (clearDirBtn) {
    clearDirBtn.addEventListener('click', function () {
      pickedDir = null;
      dirInspection = null;
      renderDirInspection();
    });
  }

  if (openExistingDirBtn) {
    openExistingDirBtn.addEventListener('click', async function () {
      if (busy || !pickedDir) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.openSiteFromLauncher !== 'function') {
        return;
      }
      showStatus('');
      setBusy(true, 'open');
      try {
        var res = await b.openSiteFromLauncher(pickedDir);
        if (res && !res.ok && !res.canceled) {
          showStatus(res.message || '打开站点失败。');
        }
      } catch (error) {
        showStatus(error && error.message ? error.message : String(error));
      } finally {
        setBusy(false, '');
      }
    });
  }

  if (pickSeedFilesBtn) {
    pickSeedFilesBtn.addEventListener('click', async function () {
      if (busy) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.pickSeedFiles !== 'function') {
        return;
      }
      var res = await b.pickSeedFiles();
      if (res && !res.canceled && Array.isArray(res.files) && res.files.length > 0) {
        seedState = { mode: 'files', dir: null, files: res.files, photoCount: res.files.length };
        renderSeedSummary();
      }
    });
  }

  if (pickSeedDirBtn) {
    pickSeedDirBtn.addEventListener('click', async function () {
      if (busy) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.pickSeedDirectory !== 'function') {
        return;
      }
      var res = await b.pickSeedDirectory();
      if (res && !res.canceled && res.path) {
        seedState = { mode: 'dir', dir: res.path, files: [], photoCount: res.photoCount || 0 };
        renderSeedSummary();
      }
    });
  }

  if (clearSeedBtn) {
    clearSeedBtn.addEventListener('click', function () {
      seedState = { mode: 'none', dir: null, files: [], photoCount: 0 };
      renderSeedSummary();
    });
  }

  if (createForm) {
    createForm.addEventListener('submit', async function (event) {
      event.preventDefault();
      if (busy) {
        return;
      }
      nameTouched = true;
      if (!validateSiteName(true)) {
        if (siteNameInput) {
          siteNameInput.focus();
        }
        syncCreateEnabled();
        return;
      }
      if (isTargetDirBlocking()) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.createProject !== 'function') {
        showStatus('桌面通道尚未就绪。');
        return;
      }

      showStatus('');
      setBusy(true, 'create');
      try {
        var templateId =
          (templateSelect && templateSelect.value) || selectedTemplate || 'photography-portfolio';
        var payload = {
          siteTemplate: templateId,
          name: siteNameInput ? siteNameInput.value.trim() : '',
          author: siteAuthorInput ? siteAuthorInput.value.trim() : '',
          sourceLocale: 'zh',
          locales: selectedLocaleMode === 'zh,en' ? ['zh', 'en'] : ['zh'],
        };
        if (pickedDir) {
          payload.root = pickedDir;
        }
        if (seedState.mode === 'dir' && seedState.dir) {
          payload.seedDirectory = seedState.dir;
        } else if (seedState.mode === 'files' && seedState.files.length > 0) {
          payload.seedFiles = seedState.files.map(function (item) {
            return item.path;
          });
        }

        var res = await b.createProject(payload);
        if (res && !res.ok) {
          if (res.canceled) {
            showCancelNote('已取消，可以继续选择。');
          } else {
            showStatus(res.message || '新建站点失败。');
          }
        }
      } catch (error) {
        showStatus(error && error.message ? error.message : String(error));
      } finally {
        setBusy(false, '');
      }
    });
  }

  if (openBtn) {
    openBtn.addEventListener('click', async function () {
      if (busy) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.openSiteFromLauncher !== 'function') {
        showStatus('桌面通道尚未就绪。');
        return;
      }
      showStatus('');
      setBusy(true, 'open');
      try {
        var res = await b.openSiteFromLauncher();
        if (res && !res.ok) {
          if (res.canceled) {
            showCancelNote('已取消，可以继续选择。');
          } else {
            showStatus(res.message || '打开站点失败。');
          }
        }
      } catch (error) {
        showStatus(error && error.message ? error.message : String(error));
      } finally {
        setBusy(false, '');
      }
    });
  }

  if (restoreOpenBtn) {
    restoreOpenBtn.addEventListener('click', openRestoreDialog);
  }
  if (restoreCloseBtn) {
    restoreCloseBtn.addEventListener('click', closeRestoreDialog);
  }
  if (restoreCancelBtn) {
    restoreCancelBtn.addEventListener('click', closeRestoreDialog);
  }

  if (restorePickArchiveBtn) {
    restorePickArchiveBtn.addEventListener('click', async function () {
      if (busy) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.pickBackupArchive !== 'function') {
        return;
      }
      var res = await b.pickBackupArchive();
      if (res && !res.canceled) {
        restoreState.archivePath = res.path;
        restoreState.archiveName = res.name;
        restoreState.archiveBytes = res.bytes;
        if (restoreErrorEl) {
          restoreErrorEl.hidden = true;
          restoreErrorEl.textContent = '';
        }
        renderRestoreDialogState();
      }
    });
  }

  if (restorePickDirBtn) {
    restorePickDirBtn.addEventListener('click', async function () {
      if (busy) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.pickNewSiteDirectory !== 'function') {
        return;
      }
      var res = await b.pickNewSiteDirectory();
      if (res && !res.canceled) {
        restoreState.targetRoot = res.path;
        restoreState.dirInspection = res.inspection;
        if (restoreErrorEl) {
          restoreErrorEl.hidden = true;
          restoreErrorEl.textContent = '';
        }
        renderRestoreDialogState();
      }
    });
  }

  if (restoreSubmitBtn) {
    restoreSubmitBtn.addEventListener('click', async function () {
      if (busy || !restoreState.archivePath) {
        return;
      }
      var b = bridge();
      if (!b || typeof b.restoreProject !== 'function') {
        return;
      }
      if (restoreErrorEl) {
        restoreErrorEl.hidden = true;
        restoreErrorEl.textContent = '';
      }
      setBusy(true, 'restore');
      restoreSubmitBtn.textContent = '正在校验与解包恢复…';
      try {
        var res = await b.restoreProject({
          archivePath: restoreState.archivePath,
          targetRoot: restoreState.targetRoot || undefined,
        });
        if (res && !res.ok && !res.canceled) {
          if (restoreErrorEl) {
            restoreErrorEl.hidden = false;
            restoreErrorEl.textContent = res.message || '从备份包恢复失败。';
          }
        }
      } catch (error) {
        if (restoreErrorEl) {
          restoreErrorEl.hidden = false;
          restoreErrorEl.textContent = error && error.message ? error.message : String(error);
        }
      } finally {
        setBusy(false, '');
        restoreSubmitBtn.textContent = '开始恢复并打开站点';
      }
    });
  }

  initTheme();
  syncTemplateSelection(selectedTemplate);
  syncLocaleSelection(selectedLocaleMode);
  renderDirInspection();
  renderSeedSummary();
  syncCreateEnabled();
  void refreshRecent();
})();
