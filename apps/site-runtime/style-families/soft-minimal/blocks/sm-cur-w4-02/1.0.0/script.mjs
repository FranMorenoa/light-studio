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
  const actsEl = root.querySelector('.sm-cur42-acts');
  const items = [...root.querySelectorAll('.sm-cur42-act')].map((act, index) => ({
    index,
    act,
    trigger: act.querySelector('[data-sm-open]'),
    img: act.querySelector('img'),
    idxText:
      act.querySelector('.sm-cur42-idx')?.textContent?.trim() || String(index + 1).padStart(2, '0'),
    title: act.querySelector('.sm-cur42-title')?.textContent?.trim() || '',
    cap: act.querySelector('.sm-cur42-cap')?.textContent?.trim() || '',
  }));
  if (!blockRoot || !actsEl || items.length === 0) return () => {};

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
  let bar = null;
  let pills = [];
  let activeIdx = 0;

  const setActive = (idx) => {
    activeIdx = (idx + items.length) % items.length;
    for (let i = 0; i < items.length; i += 1) {
      const on = i === activeIdx;
      items[i].act.classList.toggle('is-active', on);
      pills[i]?.classList.toggle('is-active', on);
      pills[i]?.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
  };

  if (items.length > 1) {
    bar = tag(doc.createElement('div'));
    bar.className = 'sm-cur42-bar';
    bar.setAttribute('role', 'group');
    bar.setAttribute(
      'aria-label',
      pickLoc4(doc, '时令幕次', '時令幕次', 'Seasonal acts', '季節の章'),
    );
    pills = items.map((it) => {
      const b = tag(doc.createElement('button'));
      b.type = 'button';
      b.className = 'sm-cur42-pill';
      b.textContent = it.title ? `${it.idxText} · ${it.title}` : it.idxText;
      bar.append(b);
      return b;
    });
    actsEl.parentNode.insertBefore(bar, actsEl);
    setActive(0);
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

  pills.forEach((btn, i) => {
    on(btn, 'click', () => setActive(i));
    on(btn, 'keydown', (ev) => {
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        const next = (i + 1) % pills.length;
        setActive(next);
        pills[next]?.focus();
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        const prev = (i - 1 + pills.length) % pills.length;
        setActive(prev);
        pills[prev]?.focus();
      }
    });
  });

  for (const it of items) {
    on(it.trigger, 'click', () => {
      setActive(it.index);
      const dlg = ensureDialog();
      dlg._showAt(it.index);
      if (!dlg.open) dlg.showModal();
    });
  }

  const cleanup = () => {
    for (const fn of cleanups) fn();
    for (const it of items) it.act.classList.remove('is-active');
    bar?.remove();
    if (dialog) {
      if (dialog.open) dialog.close();
      dialog.remove();
      dialog = null;
    }
  };
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
