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

function clamp(v, min, max) {
  const n = Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function pad2(n) {
  return n < 10 ? '0' + n : String(n);
}

function setupEnv(root) {
  const doc = root?.ownerDocument;
  const win = doc?.defaultView;
  const rootEl = root.querySelector('[data-psb-root]') || root.querySelector('.sm-blk') || root;
  const inst =
    rootEl?.getAttribute('data-psb-root') || rootEl?.getAttribute('data-psb-instance') || '';

  function markInst(el) {
    if (inst && el && el.setAttribute) {
      el.setAttribute('data-psb-instance', inst);
    }
    return el;
  }

  function makeEl(tag, className, text) {
    const el =
      tag === 'button'
        ? doc.createElement('button')
        : tag === 'span'
          ? doc.createElement('span')
          : tag === 'img'
            ? doc.createElement('img')
            : tag === 'dialog'
              ? doc.createElement('dialog')
              : tag === 'p'
                ? doc.createElement('p')
                : doc.createElement('div');
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return markInst(el);
  }

  function setCssVar(el, name, val) {
    if (!el) return;
    el.style.setProperty('--' + name, String(val));
    if (inst) el.style.setProperty('--' + inst + '-' + name, String(val));
  }

  return { doc, win, rootEl, inst, markInst, makeEl, setCssVar };
}

function collectDomItems(rootEl, itemSel) {
  const nodes = [...rootEl.querySelectorAll(itemSel)];
  return nodes.map((el, idx) => {
    const img = el.querySelector('img');
    const titleEl = el.querySelector('[data-item-title]');
    const capEl = el.querySelector('[data-item-cap]');
    const exifEl = el.querySelector('[data-item-exif]');
    const w = Number(el.getAttribute('data-w')) || img?.naturalWidth || img?.width || 1440;
    const h = Number(el.getAttribute('data-h')) || img?.naturalHeight || img?.height || 960;
    return {
      el,
      idx,
      img,
      src: img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      title: titleEl?.textContent?.trim() || '',
      caption: capEl?.textContent?.trim() || '',
      exif: exifEl?.textContent?.trim() || '',
      w,
      h,
    };
  });
}

function createLightbox(env, items, ac) {
  const { rootEl, makeEl } = env;
  let dlg = null;
  let lbImg = null;
  let lbCount = null;
  let lbTitle = null;
  let lbCap = null;
  let lbExif = null;
  let cur = 0;

  function update(idx) {
    if (!items.length || !dlg) return;
    cur = ((idx % items.length) + items.length) % items.length;
    const it = items[cur];
    if (lbImg) {
      lbImg.src = it.src;
      lbImg.alt = it.alt;
    }
    if (lbCount) lbCount.textContent = pad2(cur + 1) + ' / ' + pad2(items.length);
    if (lbTitle) {
      lbTitle.textContent = it.title;
      lbTitle.hidden = !it.title;
    }
    if (lbCap) {
      lbCap.textContent = it.caption && it.caption !== it.title ? it.caption : '';
      lbCap.hidden = !lbCap.textContent;
    }
    if (lbExif) {
      lbExif.textContent = it.exif;
      lbExif.hidden = !it.exif;
    }
  }

  function ensureDialog() {
    if (dlg) return dlg;
    dlg = makeEl('dialog', 'sm-lb-dialog');
    dlg.setAttribute(
      'aria-label',
      pickLoc4(env.doc, '图片检视', '圖片檢視', 'Image viewer', '画像ビューア'),
    );

    const head = makeEl('div', 'sm-lb-head');
    lbCount = makeEl('span', 'sm-lb-count', '01 / 01');
    const actions = makeEl('div', 'sm-lb-actions');
    const prevBtn = makeEl('button', 'sm-lb-btn', '←');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', pickLoc4(env.doc, '上一张', '上一張', 'Previous', '前へ'));
    const nextBtn = makeEl('button', 'sm-lb-btn', '→');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', pickLoc4(env.doc, '下一张', '下一張', 'Next', '次へ'));
    const closeBtn = makeEl('button', 'sm-lb-btn sm-lb-close', '×');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', pickLoc4(env.doc, '关闭', '關閉', 'Close', '閉じる'));

    actions.append(prevBtn, nextBtn, closeBtn);
    head.append(lbCount, actions);

    const stage = makeEl('div', 'sm-lb-stage');
    lbImg = makeEl('img', 'sm-lb-img');
    lbImg.decoding = 'async';
    stage.append(lbImg);

    const foot = makeEl('div', 'sm-lb-foot');
    lbTitle = makeEl('p', 'sm-lb-title');
    lbCap = makeEl('p', 'sm-lb-cap');
    lbExif = makeEl('p', 'sm-lb-exif');
    foot.append(lbTitle, lbCap, lbExif);

    dlg.append(head, stage, foot);
    rootEl.append(dlg);

    prevBtn.addEventListener('click', () => update(cur - 1), { signal: ac.signal });
    nextBtn.addEventListener('click', () => update(cur + 1), { signal: ac.signal });
    closeBtn.addEventListener('click', () => close(), { signal: ac.signal });
    dlg.addEventListener(
      'click',
      (ev) => {
        if (ev.target === dlg) close();
      },
      { signal: ac.signal },
    );
    dlg.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          update(cur - 1);
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          update(cur + 1);
        }
      },
      { signal: ac.signal },
    );
    return dlg;
  }

  function open(idx) {
    if (!items.length) return;
    ensureDialog();
    update(idx);
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  }

  function close() {
    if (!dlg) return;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
  }

  function destroy() {
    close();
    if (dlg && dlg.parentNode) dlg.parentNode.removeChild(dlg);
    dlg = null;
  }

  return { open, close, destroy };
}

const SCATTER_LAYOUT = [
  { x: 22, y: 32, deg: -5.5 },
  { x: 44, y: 58, deg: 3.8 },
  { x: 58, y: 28, deg: -2.6 },
  { x: 76, y: 54, deg: 5.2 },
  { x: 28, y: 68, deg: 2.5 },
  { x: 66, y: 68, deg: -4.2 },
  { x: 48, y: 42, deg: 1.8 },
  { x: 34, y: 48, deg: -3.4 },
];

export function init({ root, signal, reducedMotion }) {
  const env = setupEnv(root);
  if (!env.doc) return () => {};
  const { win, rootEl, makeEl, setCssVar } = env;
  const ac = new AbortController();
  const stageEl = rootEl.querySelector('[data-fan-stage]');
  const prints = collectDomItems(rootEl, '[data-fan-blade]');
  if (!prints.length || !stageEl) return () => ac.abort();

  const counterEl = rootEl.querySelector('[data-fan-counter]');
  const prevBtn = rootEl.querySelector('[data-fan-prev]');
  const nextBtn = rootEl.querySelector('[data-fan-next]');
  const inspectBtn = rootEl.querySelector('[data-fan-inspect]');
  const activeTitleEl = rootEl.querySelector('[data-fan-active-title]');
  const activeCapEl = rootEl.querySelector('[data-fan-active-cap]');
  const activeExifEl = rootEl.querySelector('[data-fan-active-exif]');
  const rulerEl = rootEl.querySelector('[data-fan-ruler]');

  const N = prints.length;
  const isQuiet = Boolean(
    reducedMotion || win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const lightbox = createLightbox(env, prints, ac);

  const positions = prints.map((p, idx) => {
    const slot = SCATTER_LAYOUT[idx % SCATTER_LAYOUT.length];
    setCssVar(p.el, 'pw', String(p.w));
    setCssVar(p.el, 'ph', String(p.h));
    p.el.style.aspectRatio = p.w + ' / ' + p.h;
    return { x: slot.x, y: slot.y, deg: isQuiet ? 0 : slot.deg, z: idx + 1 };
  });

  let maxZ = N;
  let topIdx = N - 1;
  let activeDrag = null;
  let suppressClickUntil = 0;

  const slots = [];
  if (rulerEl) {
    rulerEl.replaceChildren();
    rulerEl.style.gridTemplateColumns = 'repeat(' + N + ', minmax(0, 1fr))';
    prints.forEach((p, i) => {
      const slot = makeEl('button', 'kf05-slot');
      slot.type = 'button';
      slot.classList.toggle('is-active', i === topIdx);
      slot.setAttribute('aria-pressed', i === topIdx ? 'true' : 'false');
      slot.setAttribute('aria-label', pad2(i + 1) + (p.title ? ' · ' + p.title : ''));
      const num = makeEl('span', 'kf05-slot-num', pad2(i + 1));
      const bar = makeEl('span', 'kf05-slot-bar');
      bar.setAttribute('aria-hidden', 'true');
      slot.append(num, bar);
      slot.addEventListener('click', () => bringToTop(i), { signal: ac.signal });
      rulerEl.append(slot);
      slots.push(slot);
    });
  }

  function applyTransform(idx, isTop) {
    const el = prints[idx].el;
    const st = positions[idx];
    el.style.left = st.x.toFixed(2) + '%';
    el.style.top = st.y.toFixed(2) + '%';
    el.style.zIndex = String(st.z);
    el.style.transform =
      'translate(-50%, -50%) rotate(' +
      (isTop || isQuiet ? 0 : st.deg) +
      'deg) scale(' +
      (isTop ? 1.04 : 1) +
      ')';
  }

  function syncMeta() {
    const cur = prints[topIdx];
    if (counterEl) counterEl.textContent = pad2(topIdx + 1) + ' / ' + pad2(N);
    if (activeTitleEl) {
      activeTitleEl.textContent = cur.title;
      activeTitleEl.hidden = !cur.title;
    }
    if (activeCapEl) {
      activeCapEl.textContent = cur.caption && cur.caption !== cur.title ? cur.caption : '';
      activeCapEl.hidden = !activeCapEl.textContent;
    }
    if (activeExifEl) {
      activeExifEl.textContent = cur.exif;
      activeExifEl.hidden = !cur.exif;
    }
    prints.forEach((p, i) => {
      const on = i === topIdx;
      p.el.classList.toggle('is-active', on);
      p.el.setAttribute('data-active', on ? 'true' : 'false');
      p.el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    slots.forEach((s, i) => {
      s.classList.toggle('is-active', i === topIdx);
      s.setAttribute('aria-pressed', i === topIdx ? 'true' : 'false');
    });
  }

  function bringToTop(idx) {
    const norm = ((idx % N) + N) % N;
    const prevTop = topIdx;
    maxZ += 1;
    positions[norm].z = maxZ;
    topIdx = norm;
    if (prevTop !== norm) applyTransform(prevTop, false);
    applyTransform(norm, true);
    syncMeta();
  }

  prints.forEach((p, idx) => {
    applyTransform(idx, idx === topIdx);
    p.el.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.pointerType === 'mouse' && ev.button !== 0) return;
        const wasTop = idx === topIdx;
        bringToTop(idx);
        activeDrag = {
          idx,
          wasTop,
          startX: ev.clientX,
          startY: ev.clientY,
          origX: positions[idx].x,
          origY: positions[idx].y,
          moved: false,
        };
        p.el.setAttribute('data-dragging', 'true');
      },
      { signal: ac.signal },
    );

    p.el.addEventListener(
      'click',
      (ev) => {
        ev.stopPropagation();
        if (Date.now() < suppressClickUntil) return;
        if (idx !== topIdx) bringToTop(idx);
        else lightbox.open(idx);
      },
      { signal: ac.signal },
    );
  });

  env.doc.addEventListener(
    'pointermove',
    (ev) => {
      if (!activeDrag) return;
      const dx = ev.clientX - activeDrag.startX;
      const dy = ev.clientY - activeDrag.startY;
      if (Math.hypot(dx, dy) >= 6) activeDrag.moved = true;
      const rect = stageEl.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      positions[activeDrag.idx].x = clamp(activeDrag.origX + (dx / rect.width) * 100, 14, 86);
      positions[activeDrag.idx].y = clamp(activeDrag.origY + (dy / rect.height) * 100, 18, 82);
      applyTransform(activeDrag.idx, true);
    },
    { signal: ac.signal },
  );

  function endPrintDrag() {
    if (!activeDrag) return;
    const d = activeDrag;
    activeDrag = null;
    prints[d.idx].el.removeAttribute('data-dragging');
    if (d.moved) {
      suppressClickUntil = Date.now() + 180;
    } else if (d.wasTop) {
      suppressClickUntil = Date.now() + 180;
      lightbox.open(d.idx);
    }
  }
  env.doc.addEventListener('pointerup', endPrintDrag, { signal: ac.signal });
  env.doc.addEventListener('pointercancel', endPrintDrag, { signal: ac.signal });

  if (prevBtn)
    prevBtn.addEventListener('click', () => bringToTop(topIdx - 1), { signal: ac.signal });
  if (nextBtn)
    nextBtn.addEventListener('click', () => bringToTop(topIdx + 1), { signal: ac.signal });
  if (inspectBtn)
    inspectBtn.addEventListener('click', () => lightbox.open(topIdx), { signal: ac.signal });

  rootEl.addEventListener(
    'keydown',
    (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('dialog')) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        bringToTop(topIdx + 1);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        bringToTop(topIdx - 1);
      }
    },
    { signal: ac.signal },
  );

  syncMeta();

  function cleanup() {
    lightbox.destroy();
    ac.abort();
  }
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
