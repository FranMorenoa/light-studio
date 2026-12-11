export function init({ root, params, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-about-split-dossier');
  const mainEl = root.querySelector('.sm-ab2b-main');
  if (!blk || !mainEl) return () => {};

  const inst =
    root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    'zh-CN'
  ).toLowerCase();
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const isZh = lang.startsWith('zh');
  const isJa = lang.startsWith('ja');
  const t = (zh, tw, en, ja) => (isJa ? ja : isZh ? (isTw ? tw : zh) : en);

  const mk = (tag, cls, text) => {
    const el = doc.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const proseEl = blk.querySelector('.sm-ab2b-prose');
  const notesEl = blk.querySelector('.sm-ab2b-notes');
  const bar = mk('div', 'sm-ab2b-bar');

  let pos = String(
    blk.getAttribute('data-psb-param-notesposition') || params?.notesPosition || 'below',
  );
  if (pos !== 'below' && pos !== 'beside') pos = 'below';
  let notesCollapsed = false;

  if (proseEl && notesEl) {
    const layoutBtn = mk(
      'button',
      'sm-ab2b-btn',
      t('并列双栏对照', '並列雙欄對照', 'Side-by-Side', '左右並列'),
    );
    layoutBtn.type = 'button';
    layoutBtn.setAttribute('aria-pressed', String(pos === 'beside'));
    layoutBtn.classList.toggle('is-active', pos === 'beside');
    layoutBtn.addEventListener(
      'click',
      () => {
        pos = pos === 'beside' ? 'below' : 'beside';
        blk.setAttribute('data-psb-param-notesposition', pos);
        layoutBtn.setAttribute('aria-pressed', String(pos === 'beside'));
        layoutBtn.classList.toggle('is-active', pos === 'beside');
      },
      { signal },
    );
    bar.append(layoutBtn);
  }

  if (notesEl) {
    const toggleBtn = mk(
      'button',
      'sm-ab2b-btn',
      t('收起履历笔记', '收起履歷筆記', 'Collapse CV', '履歴を畳む'),
    );
    toggleBtn.type = 'button';
    toggleBtn.setAttribute('aria-expanded', 'true');
    toggleBtn.addEventListener(
      'click',
      () => {
        notesCollapsed = !notesCollapsed;
        notesEl.classList.toggle('sm-ab2b-hidden', notesCollapsed);
        toggleBtn.setAttribute('aria-expanded', String(!notesCollapsed));
        toggleBtn.classList.toggle('is-active', notesCollapsed);
        toggleBtn.textContent = notesCollapsed
          ? t('展开履历笔记', '展開履歷筆記', 'Expand CV', '履歴を開く')
          : t('收起履历笔记', '收起履歷筆記', 'Collapse CV', '履歴を畳む');
      },
      { signal },
    );
    bar.append(toggleBtn);
  }

  if (bar.childElementCount > 0) {
    mainEl.prepend(bar);
  }

  let activeDlg = null;
  const closeDlg = () => {
    if (activeDlg) {
      if (activeDlg.open) activeDlg.close();
      activeDlg.remove();
      activeDlg = null;
    }
  };
  const proseImgs = [...blk.querySelectorAll('img')];
  proseImgs.forEach((img) => {
    img.addEventListener(
      'click',
      () => {
        closeDlg();
        const dlg = mk('dialog', 'sm-ab2b-dlg');
        const wrap = mk('div', 'sm-ab2b-dlg-wrap');
        const head = mk('div', 'sm-ab2b-dlg-head');
        const cls = mk('button', 'sm-ab2b-btn', t('关闭', '關閉', 'Close', '閉じる'));
        cls.type = 'button';
        head.append(mk('span', '', img.alt || ''), cls);
        const stage = mk('div', 'sm-ab2b-dlg-stage');
        const clone = mk('img');
        clone.src = img.currentSrc || img.src;
        clone.alt = img.alt || '';
        stage.append(clone);
        wrap.append(head, stage);
        dlg.append(wrap);
        blk.append(dlg);
        activeDlg = dlg;
        cls.addEventListener('click', closeDlg, { signal });
        dlg.addEventListener(
          'click',
          (ev) => {
            if (ev.target === dlg) closeDlg();
          },
          { signal },
        );
        if (typeof dlg.showModal === 'function') dlg.showModal();
      },
      { signal },
    );
  });

  return () => {
    notesEl?.classList.remove('sm-ab2b-hidden');
    bar.remove();
    closeDlg();
  };
}
