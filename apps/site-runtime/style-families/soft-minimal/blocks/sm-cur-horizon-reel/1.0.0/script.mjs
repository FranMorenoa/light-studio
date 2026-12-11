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

export function init({ root, signal, reducedMotion }) {
  const blockRoot = root.querySelector('[data-psb-root]');
  const inst =
    blockRoot?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const reel = root.querySelector('.sm-cur2-reel');
  const prevBtn = root.querySelector('[data-sm-reel-prev]');
  const nextBtn = root.querySelector('[data-sm-reel-next]');
  const countEl = root.querySelector('[data-sm-reel-count]');
  const items = [...root.querySelectorAll('.sm-cur2-item')].map((itemEl, index) => {
    const img = itemEl.querySelector('img');
    const title = itemEl.querySelector('.sm-cur2-title')?.textContent?.trim() || '';
    const caption = itemEl.querySelector('.sm-cur2-text')?.textContent?.trim() || '';
    return {
      index,
      el: itemEl,
      img,
      title,
      caption,
      trigger: itemEl.querySelector('[data-sm-open]'),
    };
  });

  if (items.length === 0) {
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

  let activeIndex = 0;
  const pad2 = (n) => String(n).padStart(2, '0');
  const syncCount = () => {
    if (countEl) {
      countEl.textContent = `${pad2(activeIndex + 1)} / ${pad2(items.length)}`;
    }
  };
  syncCount();

  let dialog = null;
  let lbImg = null;
  let lbCount = null;
  let lbTitle = null;
  let lbCap = null;
  let lbIndex = 0;

  const ensureDialog = () => {
    if (dialog) return dialog;
    const doc = root.ownerDocument;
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
    lbTitle.className = 'sm-lb-title';
    lbCap = tag(doc.createElement('span'));
    lbCap.className = 'sm-lb-cap';
    foot.append(lbTitle, lbCap);

    wrap.append(lbTop, stage, foot);
    dialog.append(wrap);
    (blockRoot || root).append(dialog);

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
        lbCap.textContent = it.caption;
        lbCap.hidden = !it.caption;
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

  let dragging = false;
  let dragMoved = false;
  let suppressUntil = 0;
  let startX = 0;
  let startScroll = 0;
  let scrollRaf = 0;

  const cleanups = [];
  const on = (el, type, fn, opts) => {
    if (!el) return;
    el.addEventListener(type, fn, opts);
    cleanups.push(() => el.removeEventListener(type, fn, opts));
  };

  const scrollToIndex = (idx) => {
    activeIndex = Math.max(0, Math.min(items.length - 1, idx));
    syncCount();
    const target = items[activeIndex]?.el;
    if (reel && target) {
      const left = target.offsetLeft - Math.max(0, (reel.clientWidth - target.offsetWidth) * 0.2);
      reel.scrollTo({ left: Math.max(0, left), behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  };

  on(prevBtn, 'click', () => scrollToIndex(activeIndex - 1));
  on(nextBtn, 'click', () => scrollToIndex(activeIndex + 1));

  if (reel) {
    on(
      reel,
      'scroll',
      () => {
        if (scrollRaf) return;
        scrollRaf = requestAnimationFrame(() => {
          scrollRaf = 0;
          const center = reel.scrollLeft + reel.clientWidth * 0.35;
          let best = 0;
          let bestDist = Infinity;
          for (let i = 0; i < items.length; i += 1) {
            const el = items[i].el;
            const d = Math.abs(el.offsetLeft + el.offsetWidth * 0.5 - center);
            if (d < bestDist) {
              bestDist = d;
              best = i;
            }
          }
          activeIndex = best;
          syncCount();
        });
      },
      { passive: true },
    );

    on(reel, 'pointerdown', (ev) => {
      if (ev.pointerType === 'touch' || ev.button !== 0) return;
      dragging = true;
      dragMoved = false;
      startX = ev.clientX;
      startScroll = reel.scrollLeft;
      reel.classList.add('is-dragging');
    });

    const win = root.ownerDocument.defaultView;
    on(win, 'pointermove', (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 6) dragMoved = true;
      if (dragMoved) reel.scrollLeft = startScroll - dx;
    });

    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      reel.classList.remove('is-dragging');
      if (dragMoved) {
        suppressUntil = Date.now() + 180;
        dragMoved = false;
      }
    };
    on(win, 'pointerup', endDrag);
    on(win, 'pointercancel', endDrag);

    on(
      reel,
      'wheel',
      (ev) => {
        if (Math.abs(ev.deltaY) <= Math.abs(ev.deltaX) || ev.deltaY === 0) return;
        const maxScroll = reel.scrollWidth - reel.clientWidth;
        if (maxScroll <= 1) return;
        const canRight = ev.deltaY > 0 && reel.scrollLeft < maxScroll - 1;
        const canLeft = ev.deltaY < 0 && reel.scrollLeft > 1;
        if (canRight || canLeft) {
          ev.preventDefault();
          reel.scrollLeft += ev.deltaY;
        }
      },
      { passive: false },
    );

    on(reel, 'keydown', (ev) => {
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        scrollToIndex(activeIndex + 1);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        scrollToIndex(activeIndex - 1);
      }
    });
  }

  for (const item of items) {
    on(item.trigger, 'click', (ev) => {
      if (Date.now() < suppressUntil) {
        ev.preventDefault();
        return;
      }
      activeIndex = item.index;
      syncCount();
      openLightbox(item.index);
    });
  }

  const cleanup = () => {
    if (scrollRaf) {
      cancelAnimationFrame(scrollRaf);
      scrollRaf = 0;
    }
    for (const fn of cleanups) fn();
    if (dialog) {
      if (dialog.open) dialog.close();
      dialog.remove();
      dialog = null;
    }
  };

  if (signal) {
    signal.addEventListener('abort', cleanup, { once: true });
  }
  return cleanup;
}
