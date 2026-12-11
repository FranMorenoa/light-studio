export function init({ root, params }) {
  const rootEl = root.querySelector('[data-psb-root]') || root;
  const inst = rootEl.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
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
  const setPressed = (el, pressed) => {
    if (!el) return;
    el.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    el.classList.toggle('is-active', Boolean(pressed));
  };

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
  const tray = root.querySelector('.sm-tcw33-tray');
  const rail = root.querySelector('.sm-tcw33-rail');
  const stepBtns = [...root.querySelectorAll('[data-tcw33-step]')];
  const readout = root.querySelector('[data-tcw33-readout]');
  let dev = params?.meniscusTone === 'cleared' ? 1 : 0.42;
  let dragMode = null;
  let moved = false;
  let startX = 0;
  let startDev = dev;
  let suppressUntil = 0;

  if (rail)
    rail.setAttribute(
      'aria-label',
      t('显影进度控制条', '顯影進度控制條', 'Developing progress bar', '現像進行バー'),
    );

  const applyDev = (nextVal) => {
    dev = clamp(nextVal, 0, 1);
    const pct = Math.round(dev * 100);
    setVar(rootEl, '--sm-dev-pct', (dev * 100).toFixed(1) + '%');
    setVar(rootEl, '--sm-unrev', ((1 - dev) * 100).toFixed(1) + '%');
    setVar(rootEl, '--sm-meniscus-op', dev > 0.01 && dev < 0.99 ? '1' : '0');
    if (rail) rail.setAttribute('aria-valuenow', String(pct));
    if (readout) readout.textContent = pct + '%';
    let bestIdx = -1;
    let bestDiff = 1;
    stepBtns.forEach((b, i) => {
      const diff = Math.abs(Number(b.getAttribute('data-tcw33-step') || 0) - dev);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    });
    stepBtns.forEach((b, i) => {
      setPressed(b, i === bestIdx && bestDiff <= 0.06);
    });
  };
  applyDev(dev);

  for (const b of stepBtns) {
    on(b, 'click', () => applyDev(Number(b.getAttribute('data-tcw33-step') || 0)));
  }

  on(tray, 'pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button !== 0) return;
    dragMode = 'tray';
    moved = false;
    startX = ev.clientX;
    startDev = dev;
  });

  on(rail, 'pointerdown', (ev) => {
    dragMode = 'rail';
    moved = true;
    const r = rail.getBoundingClientRect();
    if (r.width > 0) applyDev((ev.clientX - r.left) / r.width);
    if (typeof rail.setPointerCapture === 'function') {
      try {
        rail.setPointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
    }
  });
  on(rail, 'keydown', (ev) => {
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      applyDev(dev - 0.1);
    } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      applyDev(dev + 0.1);
    }
  });

  on(doc, 'pointermove', (ev) => {
    if (!dragMode) return;
    if (dragMode === 'rail' && rail) {
      const r = rail.getBoundingClientRect();
      if (r.width > 0) applyDev((ev.clientX - r.left) / r.width);
    } else if (dragMode === 'tray' && tray) {
      const dx = ev.clientX - startX;
      if (Math.abs(dx) > 6) moved = true;
      const span = Math.max(180, tray.clientWidth * 0.55);
      applyDev(startDev + dx / span);
    }
  });

  const endDrag = () => {
    if (!dragMode) return;
    if (dragMode === 'tray' && moved) suppressUntil = Date.now() + 180;
    dragMode = null;
  };
  on(doc, 'pointerup', endDrag);
  on(doc, 'pointercancel', endDrag);

  items.forEach((it) => {
    const btn = it.node.querySelector('.sm-tcw33-bath');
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
