/*
 * 启动页渲染逻辑（阶段 3-1 暗房双栏：左栏最近站点直达 / 右栏卡片选搭配新建）。
 *
 * 保持与既有自动化契约兼容：隐藏 `<select id="site-template">` 与卡片双选同步，
 * 所有操作经 window.psbDesktop 白名单具名方法进主进程。
 */
'use strict';

const templateSelect = document.getElementById('site-template');
const starterCards = Array.from(document.querySelectorAll('.starter-card'));
const recentList = document.getElementById('recent-list');
const recentEmpty = document.getElementById('recent-empty');
const createButton = document.getElementById('create');
const openButton = document.getElementById('open');
const statusLine = document.getElementById('status');
const errorLine = document.getElementById('error');

let busy = false;

function setBusy(nextBusy) {
  busy = nextBusy;
  createButton.disabled = nextBusy;
  openButton.disabled = nextBusy;
  templateSelect.disabled = nextBusy;
  for (const card of starterCards) {
    card.disabled = nextBusy;
  }
  for (const btn of recentList.querySelectorAll('button')) {
    btn.disabled = nextBusy;
  }
}

function setStatus(text) {
  statusLine.textContent = text;
}

function showError(text) {
  errorLine.textContent = text;
  errorLine.hidden = false;
}

function clearError() {
  errorLine.textContent = '';
  errorLine.hidden = true;
}

function selectTemplate(templateId) {
  templateSelect.value = templateId;
  for (const card of starterCards) {
    const active = card.getAttribute('data-template') === templateId;
    card.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function shortenPath(fullPath) {
  const parts = String(fullPath).split(/[\\/]/).filter(Boolean);
  if (parts.length <= 2) {
    return fullPath;
  }
  return `…\\${parts.slice(-2).join('\\')}`;
}

function renderRecentProjects(entries) {
  recentList.replaceChildren();
  if (!Array.isArray(entries) || entries.length === 0) {
    recentList.hidden = true;
    recentEmpty.hidden = false;
    return;
  }
  recentList.hidden = false;
  recentEmpty.hidden = true;
  for (const entry of entries) {
    if (!entry || typeof entry.root !== 'string') {
      continue;
    }
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'recent-item-btn';
    btn.title = entry.root;
    btn.disabled = busy;
    btn.setAttribute('data-recent-root', entry.root);

    const name = document.createElement('span');
    name.className = 'recent-item-name';
    name.textContent =
      typeof entry.name === 'string' && entry.name.length > 0 ? entry.name : entry.root;

    const pathLine = document.createElement('span');
    pathLine.className = 'recent-item-path';
    pathLine.textContent = shortenPath(entry.root);

    btn.append(name, pathLine);
    btn.addEventListener('click', () => {
      void openRecent(entry.root);
    });
    li.append(btn);
    recentList.append(li);
  }
}

async function loadRecentProjects() {
  if (typeof window.psbDesktop?.getRecentProjects !== 'function') {
    renderRecentProjects([]);
    return;
  }
  try {
    const entries = await window.psbDesktop.getRecentProjects();
    renderRecentProjects(entries);
  } catch {
    renderRecentProjects([]);
  }
}

async function openRecent(root) {
  if (busy) {
    return;
  }
  clearError();
  setBusy(true);
  setStatus('正在打开站点…');
  try {
    const result = await window.psbDesktop.switchProject(root);
    if (result !== null && result.ok === true) {
      setStatus('正在打开编辑器…');
      return;
    }
    setBusy(false);
    setStatus('');
    showError(
      result !== null && typeof result.message === 'string'
        ? result.message
        : '无法打开该最近站点，可能已被移动或删除。',
    );
    await loadRecentProjects();
  } catch (error) {
    setBusy(false);
    setStatus('');
    showError(`操作失败：${error instanceof Error ? error.message : String(error)}`);
  }
}

async function run(action) {
  if (busy) {
    return;
  }
  clearError();
  setBusy(true);
  setStatus(action === 'create' ? '正在创建站点…' : '正在打开站点…');

  let result;
  try {
    result =
      action === 'create'
        ? await window.psbDesktop.createProject(templateSelect.value)
        : await window.psbDesktop.openSiteFromLauncher();
  } catch (error) {
    setStatus('');
    showError(`操作失败：${error instanceof Error ? error.message : String(error)}`);
    setBusy(false);
    return;
  }

  if (result !== null && result.ok === true) {
    setStatus('正在打开编辑器…');
    return;
  }

  setBusy(false);
  if (result !== null && result.canceled === true) {
    setStatus('已取消，可以继续选择。');
    return;
  }
  setStatus('');
  showError(result !== null && typeof result.message === 'string' ? result.message : '操作失败。');
}

for (const card of starterCards) {
  card.addEventListener('click', () => {
    const templateId = card.getAttribute('data-template');
    if (templateId) {
      selectTemplate(templateId);
    }
  });
}

templateSelect.addEventListener('change', () => {
  selectTemplate(templateSelect.value);
});

createButton.addEventListener('click', () => {
  void run('create');
});

openButton.addEventListener('click', () => {
  void run('open');
});

selectTemplate(templateSelect.value || 'photography-portfolio');
void loadRecentProjects();
