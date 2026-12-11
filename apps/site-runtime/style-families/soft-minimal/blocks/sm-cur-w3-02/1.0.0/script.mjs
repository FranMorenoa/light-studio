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
  const baysContainer = root.querySelector('.sm-cur32-bays');
  const items = [...root.querySelectorAll('.sm-cur32-bay')].map((bay, index) => ({
    index,
    bay,
    btn: bay.querySelector('[data-sm-bay]'),
    img: bay.querySelector('img'),
    title: bay.querySelector('.sm-cur32-title')?.textContent?.trim() || '',
    loc: bay.querySelector('.sm-cur32-loc')?.textContent?.trim() || '',
    cap: bay.querySelector('.sm-cur32-cap')?.textContent?.trim() || '',
    exif: bay.querySelector('.sm-cur32-exif')?.textContent?.trim() || '',
  }));
  if (!blockRoot || !baysContainer || items.length === 0) return () => {};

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
  const ribbon = tag(doc.createElement('div'));
  ribbon.className = 'sm-cur32-ribbon';
  ribbon.hidden = true;
  const rInfo = tag(doc.createElement('div'));
  rInfo.className = 'sm-cur32-rinfo';
  const rCap = tag(doc.createElement('p'));
  rCap.className = 'sm-cur32-rcap';
  const rMeta = tag(doc.createElement('p'));
  rMeta.className = 'sm-cur32-rmeta';
  rInfo.append(rCap, rMeta);

  const rBtns = tag(doc.createElement('div'));
  rBtns.className = 'sm-cur32-rbtns';
  const lbBtn = tag(doc.createElement('button'));
  lbBtn.type = 'button';
  lbBtn.className = 'sm-cur32-btn';
  lbBtn.textContent = pickLoc4(doc, '灯箱看图', '燈箱看圖', 'Lightbox', '拡大表示');
  const closeRBtn = tag(doc.createElement('button'));
  closeRBtn.type = 'button';
  closeRBtn.className = 'sm-cur32-btn';
  closeRBtn.textContent = pickLoc4(doc, '关闭', '關閉', 'Close', '閉じる');
  rBtns.append(lbBtn, closeRBtn);

  ribbon.append(rInfo, rBtns);
  baysContainer.after(ribbon);

  let activeIdx = -1;
  const pad2 = (n) => String(n).padStart(2, '0');

  const syncBay = (nextIdx) => {
    activeIdx = nextIdx;
    const has = activeIdx >= 0 && activeIdx < items.length;
    ribbon.hidden = !has;
    for (const it of items) {
      const on = it.index === activeIdx;
      it.btn?.classList.toggle('is-active', on);
      it.btn?.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    if (has) {
      const cur = items[activeIdx];
      rCap.textContent = `${pad2(activeIdx + 1)} · ${cur.cap || cur.title}`;
      rMeta.textContent = [cur.loc, cur.exif].filter(Boolean).join(' · ');
      rMeta.hidden = !rMeta.textContent;
    }
  };

  let dialog = null;
  let lbImg = null;
  let lbCount = null;
  let lbTitle = null;
  let lbCap = null;
  let lbIndex = 0;

  const ensureDialog = () => {
    if (dialog) return dialog;
    dialog = tag(doc.createElement('dialog'));
    dialog.className = 'sm-lb-dialog';
    dialog.setAttribute(
      'aria-label',
      pickLoc4(doc, '灯箱看图', '燈箱看圖', 'Lightbox', '拡大表示'),
    );
    const wrap = tag(doc.createElement('div'));
    wrap.className = 'sm-lb-wrap';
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
    lbCap = tag(doc.createElement('span'));
    foot.append(lbTitle, lbCap);

    wrap.append(lbTop, stage, foot);
    dialog.append(wrap);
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
      if (lbCap) {
        lbCap.textContent = [it.cap, it.loc, it.exif].filter(Boolean).join(' · ');
        lbCap.hidden = !lbCap.textContent;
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

  const cleanups = [];
  const on = (el, type, fn) => {
    if (!el) return;
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener(type, fn));
  };

  for (const it of items) {
    on(it.btn, 'click', () => syncBay(it.index === activeIdx ? -1 : it.index));
  }
  on(closeRBtn, 'click', () => syncBay(-1));
  on(lbBtn, 'click', () => {
    if (activeIdx < 0) return;
    const dlg = ensureDialog();
    dlg._showAt(activeIdx);
    if (!dlg.open) dlg.showModal();
  });

  const cleanup = () => {
    for (const fn of cleanups) fn();
    for (const it of items) {
      it.btn?.classList.remove('is-active');
      it.btn?.setAttribute('aria-pressed', 'false');
    }
    ribbon.remove();
    if (dialog) {
      if (dialog.open) dialog.close();
      dialog.remove();
      dialog = null;
    }
  };
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
