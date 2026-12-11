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
  const stage = root.querySelector('.sm-cur33-stage');
  const items = [...root.querySelectorAll('.sm-cur33-voice')].map((voice, index) => ({
    index,
    voice,
    trigger: voice.querySelector('[data-sm-open]'),
    img: voice.querySelector('img'),
    title: voice.querySelector('.sm-cur33-title')?.textContent?.trim() || '',
    cap: voice.querySelector('.sm-cur33-cap')?.textContent?.trim() || '',
  }));
  if (!blockRoot || !stage || items.length === 0) return () => {};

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
  const pairCount = Math.ceil(items.length / 2);
  let pairIdx = 0;
  let capsule = null;
  let prevBtn = null;
  let nextBtn = null;
  let countEl = null;

  const syncPair = (next) => {
    pairIdx = (next + pairCount) % pairCount;
    const start = pairIdx * 2;
    for (const it of items) {
      const show = it.index >= start && it.index < start + 2;
      it.voice.classList.toggle('is-hidden-voice', !show);
    }
    if (countEl) countEl.textContent = `${pad2(pairIdx + 1)} / ${pad2(pairCount)}`;
  };

  if (pairCount > 1) {
    capsule = tag(doc.createElement('div'));
    capsule.className = 'sm-cur33-capsule';
    capsule.setAttribute('role', 'group');
    capsule.setAttribute(
      'aria-label',
      pickLoc4(doc, '切换对谈双联', '切換對談雙聯', 'Switch dialogue pair', '対話ペア切替'),
    );
    prevBtn = tag(doc.createElement('button'));
    prevBtn.type = 'button';
    prevBtn.className = 'sm-cur33-step';
    prevBtn.setAttribute(
      'aria-label',
      pickLoc4(doc, '上一组', '上一組', 'Previous pair', '前のペア'),
    );
    prevBtn.textContent = '←';
    countEl = tag(doc.createElement('span'));
    countEl.className = 'sm-cur33-count';
    nextBtn = tag(doc.createElement('button'));
    nextBtn.type = 'button';
    nextBtn.className = 'sm-cur33-step';
    nextBtn.setAttribute('aria-label', pickLoc4(doc, '下一组', '下一組', 'Next pair', '次のペア'));
    nextBtn.textContent = '→';
    capsule.append(prevBtn, countEl, nextBtn);
    stage.after(capsule);
    syncPair(0);
  }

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

    const lbStage = tag(doc.createElement('div'));
    lbStage.className = 'sm-lb-stage';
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
    lbStage.append(pBtn, lbImg, nBtn);

    const foot = tag(doc.createElement('div'));
    foot.className = 'sm-lb-foot';
    lbTitle = tag(doc.createElement('span'));
    lbCap = tag(doc.createElement('span'));
    foot.append(lbTitle, lbCap);

    wrap.append(lbTop, lbStage, foot);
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
        lbCap.textContent = it.cap;
        lbCap.hidden = !it.cap;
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

  on(prevBtn, 'click', () => syncPair(pairIdx - 1));
  on(nextBtn, 'click', () => syncPair(pairIdx + 1));
  for (const it of items) {
    on(it.trigger, 'click', () => {
      const dlg = ensureDialog();
      dlg._showAt(it.index);
      if (!dlg.open) dlg.showModal();
    });
  }

  const cleanup = () => {
    for (const fn of cleanups) fn();
    for (const it of items) it.voice.classList.remove('is-hidden-voice');
    capsule?.remove();
    if (dialog) {
      if (dialog.open) dialog.close();
      dialog.remove();
      dialog = null;
    }
  };
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
