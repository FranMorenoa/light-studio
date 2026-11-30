/*
 * 启动页的渲染逻辑（W16 F1-B 首片）。
 *
 * 只做三件事：把用户意图转给 preload 桥、在等待时禁用两个按钮、把失败原因
 * 留在页面上（不关闭启动页）。真正的目录选择、初始化与窗口切换都在主进程。
 */
'use strict';

const template = document.getElementById('site-template');
const createButton = document.getElementById('create');
const openButton = document.getElementById('open');
const statusLine = document.getElementById('status');
const errorLine = document.getElementById('error');

function setBusy(busy) {
  createButton.disabled = busy;
  openButton.disabled = busy;
  template.disabled = busy;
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

async function run(action) {
  if (createButton.disabled || openButton.disabled) {
    return;
  }
  clearError();
  setBusy(true);
  setStatus(action === 'create' ? '正在创建站点…' : '正在打开站点…');

  let result;
  try {
    result =
      action === 'create'
        ? await window.psbDesktop.createProject(template.value)
        : await window.psbDesktop.openSiteFromLauncher();
  } catch (error) {
    setStatus('');
    showError(`操作失败：${error instanceof Error ? error.message : String(error)}`);
    setBusy(false);
    return;
  }

  if (result !== null && result.ok === true) {
    setStatus('正在打开编辑器…');
    // 主窗口出现后本窗口会被主进程关闭；按钮保持禁用避免重复提交。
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

createButton.addEventListener('click', () => {
  void run('create');
});
openButton.addEventListener('click', () => {
  void run('open');
});
