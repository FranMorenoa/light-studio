function pickLoc4(doc, zh, tw, en, ja) {
  const lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  if (
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo')
  ) {
    return tw;
  }
  if (lang.startsWith('ja')) return ja;
  if (lang.startsWith('en')) return en;
  return zh;
}

export function init({ root, signal }) {
  const blockRoot = root.querySelector('[data-psb-root]');
  const inst =
    blockRoot?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const wrap = root.querySelector('.sm-cur43-wrap');
  const board = root.querySelector('.sm-cur43-board');
  const items = [...root.querySelectorAll('.sm-cur43-tile')].map((tile, index) => ({
    index,
    tile,
    trigger: tile.querySelector('[data-sm-open]'),
    img: tile.querySelector('img'),
    title: tile.querySelector('.sm-cur43-title')?.textContent?.trim() || '',
  }));
  if (!blockRoot || !wrap || !board || items.length === 0) return () => {};

  const getBestSrc = (img) => {
    if (!img) return '';
    const srcset = img.getAttribute('srcset') || '';
    if (srcset) {
      let bestUrl = '';
      let bestW = -1;
      for (const part of srcset.split(',')) {
        const seg = part.trim().split(/\s+/);
        if (!seg[0]) continue;
        const w = seg[1] && seg[1].endsWith('w') ? parseInt(seg[1], 10) : 0;
        if (w >= bestW) {
          bestW = w;
          bestUrl = seg[0];
        }
      }
      if (bestUrl) return bestUrl;
    }
    return img.currentSrc || img.getAttribute('src') || '';
  };

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');

  let aside = root.querySelector('.sm-cur43-aside');
  let createdAside = false;
  if (!aside) {
    aside = tag(doc.createElement('aside'));
    aside.className = 'sm-cur43-aside';
    wrap.append(aside);
    createdAside = true;
  }

  const preview = tag(doc.createElement('div'));
  preview.className = 'sm-cur43-preview';
  const stageBtn = tag(doc.createElement('button'));
  stageBtn.type = 'button';
  stageBtn.className = 'sm-cur43-stage-btn';
  stageBtn.setAttribute(
    'aria-label',
    pickLoc4(doc, '打开灯箱', '開啟燈箱', 'Open lightbox', '拡大表示'),
  );
  const stageImg = tag(doc.createElement('img'));
  stageImg.className = 'sm-cur43-stage-img';
  stageBtn.append(stageImg);
  const metaRow = tag(doc.createElement('div'));
  metaRow.className = 'sm-cur43-stage-meta';
  const mTitle = tag(doc.createElement('span'));
  const mIdx = tag(doc.createElement('span'));
  metaRow.append(mTitle, mIdx);
  preview.append(stageBtn, metaRow);
  aside.prepend(preview);

  let activeIdx = 0;
  const setPlate = (idx) => {
    activeIdx = (idx + items.length) % items.length;
    for (const it of items) {
      it.tile.classList.toggle('is-active', it.index === activeIdx);
    }
    const cur = items[activeIdx];
    if (!cur) return;
    stageImg.src = getBestSrc(cur.img);
    stageImg.alt = cur.img?.getAttribute('alt') || cur.title || '';
    mTitle.textContent = cur.title;
    mIdx.textContent = `${pad2(activeIdx + 1)} / ${pad2(items.length)}`;
  };
  setPlate(0);

  let dialog = null;
  let lbImg = null;
  let lbCount = null;
  let lbTitle = null;
  let lbIndex = 0;

  const ensureDialog = () => {
    if (dialog) return dialog;
    dialog = tag(doc.createElement('dialog'));
    dialog.className = 'sm-lb-dialog';
    dialog.setAttribute(
      'aria-label',
      pickLoc4(doc, '灯箱看图', '燈箱看圖', 'Lightbox', '拡大表示'),
    );
    const lbWrap = tag(doc.createElement('div'));
    lbWrap.className = 'sm-lb-wrap';
    const lbTop = tag(doc.createElement('div'));
    lbTop.className = 'sm-lb-top';
    lbCount = tag(doc.createElement('span'));
    lbCount.className = 'sm-lb-count';
    const closeBtn = tag(doc.createElement('button'));
    closeBtn.type = 'button';
    closeBtn.className = 'sm-lb-btn';
    closeBtn.setAttribute('aria-label', pickLoc4(doc, '关闭', '關閉', 'Close', '閉じる'));
    closeBtn.textContent = '×';
    lbTop.append(lbCount, closeBtn);

    const stage = tag(doc.createElement('div'));
    stage.className = 'sm-lb-stage';
    const pBtn = tag(doc.createElement('button'));
    pBtn.type = 'button';
    pBtn.className = 'sm-lb-btn';
    pBtn.setAttribute('aria-label', pickLoc4(doc, '上一张', '上一張', 'Previous', '前へ'));
    pBtn.textContent = '←';
    lbImg = tag(doc.createElement('img'));
    lbImg.className = 'sm-lb-img';
    const nBtn = tag(doc.createElement('button'));
    nBtn.type = 'button';
    nBtn.className = 'sm-lb-btn';
    nBtn.setAttribute('aria-label', pickLoc4(doc, '下一张', '下一張', 'Next', '次へ'));
    nBtn.textContent = '→';
    stage.append(pBtn, lbImg, nBtn);

    const foot = tag(doc.createElement('div'));
    foot.className = 'sm-lb-foot';
    lbTitle = tag(doc.createElement('span'));
    foot.append(lbTitle);

    lbWrap.append(lbTop, stage, foot);
    dialog.append(lbWrap);
    blockRoot.append(dialog);

    const showAt = (idx) => {
      lbIndex = (idx + items.length) % items.length;
      const it = items[lbIndex];
      if (!it || !lbImg) return;
      lbImg.src = getBestSrc(it.img);
      lbImg.alt = it.img?.getAttribute('alt') || it.title || '';
      if (lbCount) lbCount.textContent = `${pad2(lbIndex + 1)} / ${pad2(items.length)}`;
      if (lbTitle) {
        lbTitle.textContent = it.title;
        lbTitle.hidden = !it.title;
      }
    };

    closeBtn.addEventListener('click', () => dialog.close());
    pBtn.addEventListener('click', () => showAt(lbIndex - 1));
    nBtn.addEventListener('click', () => showAt(lbIndex + 1));
    dialog.addEventListener('click', (ev) => {
      if (ev.target === dialog) dialog.close();
    });
    dialog.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        showAt(lbIndex - 1);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        showAt(lbIndex + 1);
      }
    });
    dialog._showAt = showAt;
    return dialog;
  };

  const openLightbox = (idx) => {
    const dlg = ensureDialog();
    dlg._showAt(idx);
    if (!dlg.open) dlg.showModal();
  };

  const cleanups = [];
  const on = (el, type, fn) => {
    if (!el) return;
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener(type, fn));
  };

  for (const it of items) {
    on(it.trigger, 'pointerenter', (ev) => {
      if (ev.pointerType === 'touch') return;
      setPlate(it.index);
    });
    on(it.trigger, 'focusin', () => setPlate(it.index));
    on(it.trigger, 'click', () => {
      setPlate(it.index);
      openLightbox(it.index);
    });
  }
  on(stageBtn, 'click', () => openLightbox(activeIdx));

  const cleanup = () => {
    for (const fn of cleanups) fn();
    for (const it of items) it.tile.classList.remove('is-active');
    preview.remove();
    if (createdAside) aside.remove();
    if (dialog) {
      if (dialog.open) dialog.close();
      dialog.remove();
      dialog = null;
    }
  };
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
