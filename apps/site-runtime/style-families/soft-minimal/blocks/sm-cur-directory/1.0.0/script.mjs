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
  const split = root.querySelector('.sm-cur1-split');
  const cards = [...root.querySelectorAll('.sm-cur1-card')];
  if (!blockRoot || !split || cards.length === 0) {
    return () => {};
  }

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

  const items = cards.map((card, index) => {
    const trigger = card.querySelector('.sm-cur1-trigger');
    const img = card.querySelector('img');
    return {
      index,
      card,
      trigger,
      img,
      idxText:
        card.querySelector('.sm-cur1-idx')?.textContent?.trim() ||
        String(index + 1).padStart(2, '0'),
      title: card.querySelector('.sm-cur1-title')?.textContent?.trim() || '',
      caption: card.querySelector('.sm-cur1-cap')?.textContent?.trim() || '',
      exif: card.querySelector('.sm-cur1-exif')?.textContent?.trim() || '',
    };
  });

  const doc = root.ownerDocument;
  const preview = tag(doc.createElement('div'));
  preview.className = 'sm-cur1-preview';
  const stageBtn = tag(doc.createElement('button'));
  stageBtn.type = 'button';
  stageBtn.className = 'sm-cur1-stage-btn';
  stageBtn.setAttribute(
    'aria-label',
    pickLoc4(doc, '打开灯箱', '開啟燈箱', 'Open lightbox', '拡大表示'),
  );
  const stageImg = tag(doc.createElement('img'));
  stageImg.className = 'sm-cur1-stage-img';
  stageBtn.append(stageImg);

  const foot = tag(doc.createElement('div'));
  foot.className = 'sm-cur1-preview-foot';
  const info = tag(doc.createElement('div'));
  info.className = 'sm-cur1-preview-info';
  const pTitle = tag(doc.createElement('h3'));
  pTitle.className = 'sm-cur1-preview-title';
  const pCap = tag(doc.createElement('p'));
  pCap.className = 'sm-cur1-preview-cap';
  const pMeta = tag(doc.createElement('span'));
  pMeta.className = 'sm-cur1-preview-meta';
  info.append(pTitle, pCap, pMeta);

  const openBtn = tag(doc.createElement('button'));
  openBtn.type = 'button';
  openBtn.className = 'sm-cur1-open-btn';
  openBtn.textContent = pickLoc4(doc, '灯箱看图', '燈箱看圖', 'Lightbox', '拡大表示');

  foot.append(info, openBtn);
  preview.append(stageBtn, foot);
  split.append(preview);
  blockRoot.classList.add('is-dir-ready');

  let activeIdx = 0;
  let hoverTimer = 0;
  let dialog = null;
  let lbImg = null;
  let lbCount = null;
  let lbTitle = null;
  let lbCap = null;
  let lbIndex = 0;
  const pad2 = (n) => String(n).padStart(2, '0');

  const selectIndex = (idx) => {
    activeIdx = Math.max(0, Math.min(items.length - 1, idx));
    for (const it of items) {
      it.trigger?.setAttribute('aria-pressed', it.index === activeIdx ? 'true' : 'false');
      it.trigger?.classList.toggle('is-active', it.index === activeIdx);
    }
    const cur = items[activeIdx];
    if (!cur) return;
    stageImg.src = getBestSrc(cur.img);
    stageImg.alt = cur.img?.getAttribute('alt') || cur.title || '';
    pTitle.textContent = cur.title || cur.idxText;
    pCap.textContent = cur.caption;
    pCap.hidden = !cur.caption;
    const metaParts = [cur.idxText, cur.exif].filter(Boolean);
    pMeta.textContent = metaParts.join(' · ');
    pMeta.hidden = metaParts.length === 0;
  };
  selectIndex(0);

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

    const lbFoot = tag(doc.createElement('div'));
    lbFoot.className = 'sm-lb-foot';
    lbTitle = tag(doc.createElement('span'));
    lbTitle.className = 'sm-cur1-title';
    lbCap = tag(doc.createElement('span'));
    lbFoot.append(lbTitle, lbCap);

    wrap.append(lbTop, stage, lbFoot);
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
        lbCap.textContent = it.caption || it.exif;
        lbCap.hidden = !(it.caption || it.exif);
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
  const on = (el, type, fn, opts) => {
    if (!el) return;
    el.addEventListener(type, fn, opts);
    cleanups.push(() => el.removeEventListener(type, fn, opts));
  };

  const clearHover = () => {
    if (hoverTimer) {
      clearTimeout(hoverTimer);
      hoverTimer = 0;
    }
  };

  for (const it of items) {
    on(it.trigger, 'click', () => {
      clearHover();
      if (it.index === activeIdx) {
        openLightbox(activeIdx);
      } else {
        selectIndex(it.index);
      }
    });
    on(it.trigger, 'pointerenter', (ev) => {
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      clearHover();
      if (it.index === activeIdx) return;
      hoverTimer = setTimeout(() => {
        hoverTimer = 0;
        selectIndex(it.index);
      }, 90);
    });
    on(it.trigger, 'pointerleave', clearHover);
    on(it.trigger, 'focusin', () => {
      clearHover();
      selectIndex(it.index);
    });
    on(it.trigger, 'keydown', (ev) => {
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowRight') {
        ev.preventDefault();
        const next = (it.index + 1) % items.length;
        selectIndex(next);
        items[next]?.trigger?.focus();
      } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const prev = (it.index - 1 + items.length) % items.length;
        selectIndex(prev);
        items[prev]?.trigger?.focus();
      }
    });
  }

  on(stageBtn, 'click', () => openLightbox(activeIdx));
  on(openBtn, 'click', () => openLightbox(activeIdx));

  const cleanup = () => {
    clearHover();
    for (const fn of cleanups) fn();
    blockRoot.classList.remove('is-dir-ready');
    preview.remove();
    if (dialog) {
      if (dialog.open) dialog.close();
      dialog.remove();
      dialog = null;
    }
  };

  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
