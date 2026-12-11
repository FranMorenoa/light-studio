export function init({ root, params }) {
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
  const desk = root.querySelector('.sm-spw43-desk');
  const cycleBtn = root.querySelector('[data-spw43-cycle]');
  const resetBtn = root.querySelector('[data-spw43-reset]');
  const readout = root.querySelector('[data-spw43-readout]');
  const scatter = [
    { rx: 0.06, ry: 0.14 },
    { rx: 0.28, ry: 0.28 },
    { rx: 0.48, ry: 0.1 },
    { rx: 0.68, ry: 0.26 },
    { rx: 0.18, ry: 0.52 },
    { rx: 0.56, ry: 0.54 },
  ];
  const positions = [];
  let topZ = items.length + 2;
  let cycleIdx = 0;
  let activeDrag = null;
  let moved = false;
  let suppressUntil = 0;

  if (cycleBtn)
    cycleBtn.textContent = t('切下一帧置顶', '切下一幀置頂', 'Raise Next', '次を前面へ');
  if (resetBtn) resetBtn.textContent = t('重置桌面', '重設桌面', 'Reset Desk', 'デスクをリセット');
  if (readout)
    readout.textContent = t('策展工作台', '策展工作台', 'Curatorial Desk', 'キュレーションデスク');

  const applyPos = (idx, x, y) => {
    const el = items[idx]?.node;
    if (!el || !desk) return;
    const dw = desk.clientWidth || 1000;
    const dh = desk.clientHeight || 540;
    const ew = el.offsetWidth || 190;
    const eh = el.offsetHeight || 170;
    const cx = clamp(x, 10, Math.max(10, dw - ew - 10));
    const cy = clamp(y, 10, Math.max(10, dh - eh - 10));
    positions[idx] = { x: cx, y: cy };
    setVar(el, '--sm-x', cx.toFixed(1) + 'px');
    setVar(el, '--sm-y', cy.toFixed(1) + 'px');
  };

  const layoutDefault = () => {
    if (!desk) return;
    const dw = desk.clientWidth || 1000;
    const dh = desk.clientHeight || 540;
    const structured = params?.deskSpread === 'structured';
    items.forEach((it, i) => {
      const cfg = scatter[i % scatter.length];
      const ew = it.node.offsetWidth || 190;
      const eh = it.node.offsetHeight || 170;
      const rx = structured ? (i % 3) * 0.34 + 0.04 : cfg.rx;
      const ry = structured ? Math.floor(i / 3) * 0.46 + 0.08 : cfg.ry;
      applyPos(i, rx * (dw - ew), ry * (dh - eh));
      it.node.style.zIndex = String(i + 2);
    });
  };

  if (desk && items.length > 0) {
    desk.classList.add('is-enhanced');
    layoutDefault();
    const tId = setTimeout(layoutDefault, 120);
    timers.add(tId);
  }

  const raise = (idx) => {
    const it = items[idx];
    if (!it) return;
    topZ += 1;
    it.node.style.zIndex = String(topZ);
    if (readout)
      readout.textContent = `${it.counter} · ${it.title || t('已选中', '已選取', 'Selected', '選択中')}`;
  };

  items.forEach((it) => {
    const expandBtn = it.node.querySelector('.sm-spw43-expand');
    const imgBtn = it.node.querySelector('.sm-spw43-btn');
    if (expandBtn)
      expandBtn.setAttribute(
        'aria-label',
        t('查看大图', '檢視大圖', 'Open full frame', '全画面表示'),
      );
    on(it.node, 'pointerdown', (ev) => {
      if (ev.target.closest('.sm-spw43-expand')) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      raise(it.idx);
      activeDrag = {
        idx: it.idx,
        startX: ev.clientX,
        startY: ev.clientY,
        origX: positions[it.idx]?.x || 0,
        origY: positions[it.idx]?.y || 0,
      };
      moved = false;
      it.node.classList.add('is-grabbing');
      if (typeof it.node.setPointerCapture === 'function') {
        try {
          it.node.setPointerCapture(ev.pointerId);
        } catch {
          /* ignore */
        }
      }
    });
    on(it.node, 'keydown', (ev) => {
      const step = 18;
      const cur = positions[it.idx] || { x: 0, y: 0 };
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        applyPos(it.idx, cur.x - step, cur.y);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        applyPos(it.idx, cur.x + step, cur.y);
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        applyPos(it.idx, cur.x, cur.y - step);
      } else if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        applyPos(it.idx, cur.x, cur.y + step);
      }
    });
    on(expandBtn, 'click', () => openLightbox(items, it.idx));
    on(imgBtn, 'click', () => {
      if (Date.now() < suppressUntil) return;
      openLightbox(items, it.idx);
    });
  });

  on(doc, 'pointermove', (ev) => {
    if (!activeDrag) return;
    const dx = ev.clientX - activeDrag.startX;
    const dy = ev.clientY - activeDrag.startY;
    if (Math.hypot(dx, dy) > 6) moved = true;
    applyPos(activeDrag.idx, activeDrag.origX + dx, activeDrag.origY + dy);
  });
  const stopDrag = () => {
    if (!activeDrag) return;
    items[activeDrag.idx]?.node.classList.remove('is-grabbing');
    if (moved) suppressUntil = Date.now() + 180;
    activeDrag = null;
  };
  on(doc, 'pointerup', stopDrag);
  on(doc, 'pointercancel', stopDrag);
  on(cycleBtn, 'click', () => {
    if (!items.length) return;
    cycleIdx = (cycleIdx + 1) % items.length;
    raise(cycleIdx);
  });
  on(resetBtn, 'click', layoutDefault);
  if (win) {
    on(win, 'resize', () => {
      positions.forEach((p, i) => {
        if (p) applyPos(i, p.x, p.y);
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
