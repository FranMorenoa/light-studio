export function init({ root }) {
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
  const stage = root.querySelector('.sm-spw41-stage');
  const prevBtn = root.querySelector('[data-spw41-prev]');
  const nextBtn = root.querySelector('[data-spw41-next]');
  const readout = root.querySelector('[data-spw41-readout]');
  let activeIdx = 0;
  let lastWheelAt = 0;
  let dragging = false;
  let startX = 0;
  let startY = 0;
  let suppressUntil = 0;

  if (prevBtn) prevBtn.textContent = t('‹ 浅景', '‹ 淺景', '‹ Shallower', '‹ 手前へ');
  if (nextBtn) nextBtn.textContent = t('深景 ›', '深景 ›', 'Deeper ›', '奥へ ›');

  if (stage && items.length > 0) {
    stage.classList.add('is-enhanced');
    const applyDepth = (nextIdx) => {
      activeIdx = clamp(Math.round(nextIdx), 0, items.length - 1);
      items.forEach((it, i) => {
        const d = i - activeIdx;
        let px = 0;
        let py = 0;
        let pz = 0;
        let ps = 1;
        let po = 1;
        let z = items.length + 5;
        if (d > 0) {
          px = d * 34;
          py = -d * 10;
          pz = -d * 200;
          ps = Math.max(0.46, 1 - d * 0.14);
          po = Math.max(0.14, 0.72 - d * 0.15);
          z = items.length + 4 - d;
        } else if (d < 0) {
          pz = 180;
          ps = 1.18;
          po = 0;
          z = items.length + 6;
        }
        setVar(it.node, '--sm-px', px + 'px');
        setVar(it.node, '--sm-py', py + 'px');
        setVar(it.node, '--sm-pz', pz + 'px');
        setVar(it.node, '--sm-ps', ps.toFixed(3));
        setVar(it.node, '--sm-po', po.toFixed(2));
        it.node.style.zIndex = String(z);
        it.node.classList.toggle('is-active', d === 0);
        it.node.classList.toggle('is-clickable', d >= 0 && po > 0.1);
      });
      if (prevBtn) prevBtn.disabled = activeIdx <= 0;
      if (nextBtn) nextBtn.disabled = activeIdx >= items.length - 1;
      if (readout)
        readout.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    };
    applyDepth(0);

    on(prevBtn, 'click', () => applyDepth(activeIdx - 1));
    on(nextBtn, 'click', () => applyDepth(activeIdx + 1));
    on(
      stage,
      'wheel',
      (ev) => {
        const dy = Math.abs(ev.deltaY) >= Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
        if (Math.abs(dy) < 6) return;
        const dir = dy > 0 ? 1 : -1;
        if ((dir < 0 && activeIdx === 0) || (dir > 0 && activeIdx === items.length - 1)) return;
        ev.preventDefault();
        const now = Date.now();
        if (now - lastWheelAt < 230) return;
        lastWheelAt = now;
        applyDepth(activeIdx + dir);
      },
      { passive: false },
    );
    on(stage, 'pointerdown', (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      dragging = true;
      startX = ev.clientX;
      startY = ev.clientY;
    });
    on(doc, 'pointermove', (ev) => {
      if (!dragging) return;
      const dy = ev.clientY - startY;
      const dx = ev.clientX - startX;
      const dist = Math.abs(dy) >= Math.abs(dx) ? dy : dx;
      if (Math.abs(dist) > 28) {
        dragging = false;
        suppressUntil = Date.now() + 200;
        applyDepth(activeIdx + (dist < 0 ? 1 : -1));
      }
    });
    const endDrag = () => {
      dragging = false;
    };
    on(doc, 'pointerup', endDrag);
    on(doc, 'pointercancel', endDrag);
    on(stage, 'keydown', (ev) => {
      if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        applyDepth(activeIdx - 1);
      } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        applyDepth(activeIdx + 1);
      }
    });

    items.forEach((it) => {
      const btn = it.node.querySelector('.sm-spw41-btn');
      on(btn, 'click', () => {
        if (Date.now() < suppressUntil) return;
        if (it.idx !== activeIdx) {
          applyDepth(it.idx);
          return;
        }
        openLightbox(items, it.idx);
      });
    });
  }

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
