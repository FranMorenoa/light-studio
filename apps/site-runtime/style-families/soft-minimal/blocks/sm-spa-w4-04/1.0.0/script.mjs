export function init({ root, params, reducedMotion }) {
  const rootEl = root.querySelector('[data-psb-root]') || root;
  const inst = rootEl.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const _lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  const _loc =
    _lang.startsWith('zh-tw') ||
    _lang.startsWith('zh-hant') ||
    _lang.startsWith('zh-hk') ||
    _lang.startsWith('zh-mo')
      ? 1
      : _lang.startsWith('ja')
        ? 3
        : _lang.startsWith('en')
          ? 2
          : 0;
  const t = (zh, tw, en, ja) => [zh, tw, en, ja][_loc];
  const cleanups = [];
  const rafs = new Set();
  const timers = new Set();
  let activeDialog = null;

  const setVar = (el, name, value) => {
    if (!el) return;
    el.style.setProperty(name, value);
    if (inst && name.startsWith('--')) {
      el.style.setProperty(`--${inst}-${name.slice(2)}`, value);
    }
  };

  const tag = (el, cls, text) => {
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const on = (el, type, fn, opts) => {
    if (!el) return;
    el.addEventListener(type, fn, opts);
    cleanups.push(() => el.removeEventListener(type, fn, opts));
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const collectItems = (selector) => {
    const nodes = [...root.querySelectorAll(selector)];
    return nodes.map((node, idx) => {
      const img = node.querySelector('img');
      const titleEl = node.querySelector('[data-sm-title]');
      const capEl = node.querySelector('[data-sm-cap]');
      const exifEl = node.querySelector('[data-sm-exif]');
      const idxEl = node.querySelector('[data-sm-idx]');
      return {
        node,
        idx,
        src: img?.currentSrc || img?.getAttribute('src') || '',
        alt: img?.getAttribute('alt') || '',
        width: img?.getAttribute('width') || '',
        height: img?.getAttribute('height') || '',
        counter: idxEl?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
        title: titleEl?.textContent?.trim() || '',
        caption: capEl?.textContent?.trim() || '',
        exif: exifEl?.textContent?.trim() || '',
      };
    });
  };

  const openLightbox = (items, startIdx) => {
    if (!items.length) return;
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
    let cur = clamp(startIdx, 0, items.length - 1);
    const dlg = tag(doc.createElement('dialog'), 'sm-lb-dlg');
    dlg.setAttribute(
      'aria-label',
      t('作品灯箱预览', '作品燈箱預覽', 'Lightbox preview', '作品ライトボックス'),
    );

    const head = tag(doc.createElement('div'), 'sm-lb-head');
    const countEl = tag(doc.createElement('span'), 'sm-lb-count');
    const actions = tag(doc.createElement('div'), 'sm-lb-actions');
    const prevBtn = tag(
      doc.createElement('button'),
      'sm-lb-btn',
      t('上一张', '上一張', 'Prev', '前へ'),
    );
    prevBtn.type = 'button';
    const nextBtn = tag(
      doc.createElement('button'),
      'sm-lb-btn',
      t('下一张', '下一張', 'Next', '次へ'),
    );
    nextBtn.type = 'button';
    const closeBtn = tag(
      doc.createElement('button'),
      'sm-lb-btn',
      t('关闭', '關閉', 'Close', '閉じる'),
    );
    closeBtn.type = 'button';
    if (items.length > 1) actions.append(prevBtn, nextBtn);
    actions.append(closeBtn);
    head.append(countEl, actions);

    const stage = tag(doc.createElement('div'), 'sm-lb-stage');
    const img = tag(doc.createElement('img'), 'sm-lb-img');
    stage.append(img);

    const foot = tag(doc.createElement('div'), 'sm-lb-foot');
    const titleEl = tag(doc.createElement('span'), 'sm-lb-title');
    const capEl = tag(doc.createElement('p'), 'sm-lb-cap');
    const exifEl = tag(doc.createElement('span'), 'sm-lb-exif');
    foot.append(titleEl, capEl, exifEl);

    dlg.append(head, stage, foot);

    const renderFrame = () => {
      const it = items[cur];
      countEl.textContent = `${String(cur + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
      img.src = it.src;
      img.alt = it.alt;
      if (it.width) img.setAttribute('width', it.width);
      if (it.height) img.setAttribute('height', it.height);
      titleEl.textContent = it.title;
      titleEl.hidden = !it.title;
      capEl.textContent = it.caption;
      capEl.hidden = !it.caption;
      exifEl.textContent = it.exif;
      exifEl.hidden = !it.exif;
      prevBtn.disabled = cur <= 0;
      nextBtn.disabled = cur >= items.length - 1;
    };

    const closeDlg = () => {
      if (dlg.open) dlg.close();
      dlg.remove();
      if (activeDialog === dlg) activeDialog = null;
    };

    prevBtn.addEventListener('click', () => {
      if (cur > 0) {
        cur -= 1;
        renderFrame();
      }
    });
    nextBtn.addEventListener('click', () => {
      if (cur < items.length - 1) {
        cur += 1;
        renderFrame();
      }
    });
    closeBtn.addEventListener('click', closeDlg);
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) closeDlg();
    });
    dlg.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft' && cur > 0) {
        ev.preventDefault();
        cur -= 1;
        renderFrame();
      } else if (ev.key === 'ArrowRight' && cur < items.length - 1) {
        ev.preventDefault();
        cur += 1;
        renderFrame();
      }
    });
    dlg.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      closeDlg();
    });

    rootEl.append(dlg);
    activeDialog = dlg;
    renderFrame();
    dlg.showModal();
  };

  const items = collectItems('[data-sm-item]');
  const stage = root.querySelector('.sm-spw44-stage');
  const strip = root.querySelector('.sm-spw44-strip');
  const leftBtn = root.querySelector('[data-spw44-left]');
  const rightBtn = root.querySelector('[data-spw44-right]');
  const readout = root.querySelector('[data-spw44-readout]');
  const allowSkew = !reducedMotion && params?.stripSkew !== 'straight';
  let offsetX = 0;
  let skewDeg = 0;
  let dragging = false;
  let moved = false;
  let startX = 0;
  let startOffset = 0;
  let lastX = 0;
  let suppressUntil = 0;
  let rafId = 0;

  if (leftBtn) leftBtn.textContent = t('‹ 向左卷片', '‹ 向左捲片', '‹ Scroll Left', '‹ 左へ送る');
  if (rightBtn)
    rightBtn.textContent = t('向右卷片 ›', '向右捲片 ›', 'Scroll Right ›', '右へ送る ›');

  const getMax = () => (!stage || !strip ? 0 : Math.max(0, strip.scrollWidth - stage.clientWidth));

  const renderStrip = () => {
    if (!stage) return;
    setVar(stage, '--sm-track-x', (-offsetX).toFixed(1) + 'px');
    const applied = allowSkew ? skewDeg : 0;
    setVar(stage, '--sm-skew', applied.toFixed(2) + 'deg');
    if (readout) readout.textContent = applied.toFixed(1) + '°';
  };

  const tickDecay = () => {
    rafId = 0;
    skewDeg *= 0.84;
    if (Math.abs(skewDeg) < 0.08) {
      skewDeg = 0;
      renderStrip();
      return;
    }
    renderStrip();
    rafId = requestAnimationFrame(() => {
      rafs.delete(rafId);
      tickDecay();
    });
    rafs.add(rafId);
  };

  const startDecay = () => {
    if (!allowSkew || rafId) return;
    rafId = requestAnimationFrame(() => {
      rafs.delete(rafId);
      tickDecay();
    });
    rafs.add(rafId);
  };

  const nudge = (delta, skewPulse) => {
    const maxS = getMax();
    offsetX = clamp(offsetX + delta, 0, maxS);
    if (allowSkew) skewDeg = skewPulse;
    renderStrip();
    startDecay();
  };

  on(leftBtn, 'click', () => nudge(-240, 3.5));
  on(rightBtn, 'click', () => nudge(240, -3.5));

  if (stage) {
    on(
      stage,
      'wheel',
      (ev) => {
        const delta = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
        if (Math.abs(delta) < 3) return;
        const maxS = getMax();
        if (maxS <= 1) return;
        if ((delta < 0 && offsetX <= 0.5) || (delta > 0 && offsetX >= maxS - 0.5)) return;
        ev.preventDefault();
        const prev = offsetX;
        offsetX = clamp(offsetX + delta * 0.95, 0, maxS);
        skewDeg = clamp(-(offsetX - prev) * 0.14, -7, 7);
        renderStrip();
        startDecay();
      },
      { passive: false },
    );

    on(stage, 'pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      dragging = true;
      moved = false;
      startX = ev.clientX;
      lastX = ev.clientX;
      startOffset = offsetX;
      stage.classList.add('is-dragging');
    });
    on(doc, 'pointermove', (ev) => {
      if (!dragging) return;
      const dx = ev.clientX - startX;
      const stepDx = ev.clientX - lastX;
      lastX = ev.clientX;
      if (Math.abs(dx) > 7) moved = true;
      offsetX = clamp(startOffset - dx, 0, getMax());
      skewDeg = clamp(stepDx * 0.25, -7, 7);
      renderStrip();
    });
    const endDrag = () => {
      if (!dragging) return;
      dragging = false;
      stage.classList.remove('is-dragging');
      if (moved) suppressUntil = Date.now() + 180;
      startDecay();
    };
    on(doc, 'pointerup', endDrag);
    on(doc, 'pointercancel', endDrag);
    on(stage, 'keydown', (ev) => {
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        nudge(-240, 3.5);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        nudge(240, -3.5);
      }
    });
  }

  if (win) {
    on(win, 'resize', () => {
      offsetX = clamp(offsetX, 0, getMax());
      renderStrip();
    });
  }
  renderStrip();

  items.forEach((it) => {
    const btn = it.node.querySelector('.sm-spw44-btn');
    on(btn, 'click', () => {
      if (Date.now() < suppressUntil) return;
      openLightbox(items, it.idx);
    });
  });

  return () => {
    for (const id of rafs) cancelAnimationFrame(id);
    rafs.clear();
    for (const id of timers) clearTimeout(id);
    timers.clear();
    for (const fn of cleanups) fn();
    cleanups.length = 0;
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
  };
}
