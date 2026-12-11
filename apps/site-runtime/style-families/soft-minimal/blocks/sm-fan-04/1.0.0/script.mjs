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

export function init({ root, params, signal, reducedMotion }) {
  const env = setupEnv(root);
  if (!env.doc) return () => {};
  const { win, rootEl, makeEl, setCssVar } = env;
  const ac = new AbortController();
  const stageEl = rootEl.querySelector('[data-fan-stage]');
  const blades = collectDomItems(rootEl, '[data-fan-blade]');
  if (!blades.length || !stageEl) return () => ac.abort();

  const counterEl = rootEl.querySelector('[data-fan-counter]');
  const prevBtn = rootEl.querySelector('[data-fan-prev]');
  const nextBtn = rootEl.querySelector('[data-fan-next]');
  const inspectBtn = rootEl.querySelector('[data-fan-inspect]');
  const activeTitleEl = rootEl.querySelector('[data-fan-active-title]');
  const activeCapEl = rootEl.querySelector('[data-fan-active-cap]');
  const activeExifEl = rootEl.querySelector('[data-fan-active-exif]');
  const rulerEl = rootEl.querySelector('[data-fan-ruler]');
  const backdropEl = rootEl.querySelector('[data-fan-backdrop]');

  const N = blades.length;
  const isQuiet = Boolean(
    reducedMotion || win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const lightbox = createLightbox(env, blades, ac);

  let targetIdx = clamp(2, 0, N - 1);
  let visualPos = targetIdx;
  let rafId = 0;
  let dragging = false;
  let moved = false;
  let startPos = 0;
  let startVisual = targetIdx;
  let suppressClickUntil = 0;

  // Set intrinsic aspect ratio vars
  blades.forEach((b) => {
    setCssVar(b.el, 'pw', String(b.w));
    setCssVar(b.el, 'ph', String(b.h));
    b.el.style.aspectRatio = b.w + ' / ' + b.h;
  });

  // Ambient backdrop imgs if present (sm-fan-w3-01)
  const bgImgs = [];
  if (backdropEl) {
    backdropEl.replaceChildren();
    blades.forEach((b, i) => {
      const bg = makeEl('img', 'kf04-bg-img');
      bg.src = b.src;
      bg.alt = '';
      bg.decoding = 'async';
      setCssVar(bg, 'pw', String(b.w));
      setCssVar(bg, 'ph', String(b.h));
      bg.setAttribute('data-active', i === targetIdx ? 'true' : 'false');
      backdropEl.append(bg);
      bgImgs.push(bg);
    });
    const scrim = makeEl('div', 'kf04-scrim');
    backdropEl.append(scrim);
  }

  // Ruler / tick slots
  const slots = [];
  if (rulerEl) {
    rulerEl.replaceChildren();
    rulerEl.style.gridTemplateColumns = 'repeat(' + N + ', minmax(0, 1fr))';
    blades.forEach((b, i) => {
      const slot = makeEl('button', 'kf04-slot');
      slot.type = 'button';
      slot.classList.toggle('is-active', i === targetIdx);
      slot.setAttribute('aria-pressed', i === targetIdx ? 'true' : 'false');
      slot.setAttribute('aria-label', pad2(i + 1) + (b.title ? ' · ' + b.title : ''));
      const num = makeEl('span', 'kf04-slot-num', pad2(i + 1));
      const bar = makeEl('span', 'kf04-slot-bar');
      bar.setAttribute('aria-hidden', 'true');
      slot.append(num, bar);
      slot.addEventListener('click', () => goTo(i), { signal: ac.signal });
      rulerEl.append(slot);
      slots.push(slot);
    });
  }

  function applyBlade(el, tx, ty, tz, rotZ, rotX, rotY, sc, op, z, noCenter) {
    const base = noCenter
      ? 'translate3d(' + tx.toFixed(1) + 'px, ' + ty.toFixed(1) + 'px, ' + tz.toFixed(1) + 'px)'
      : 'translate3d(calc(-50% + ' +
        tx.toFixed(1) +
        'px), calc(-50% + ' +
        ty.toFixed(1) +
        'px), ' +
        tz.toFixed(1) +
        'px)';
    let r = '';
    if (rotX) r += ' rotateX(' + rotX.toFixed(2) + 'deg)';
    if (rotY) r += ' rotateY(' + rotY.toFixed(2) + 'deg)';
    if (rotZ || (!rotX && !rotY)) r += ' rotate(' + rotZ.toFixed(2) + 'deg)';
    el.style.transform = base + r + ' scale(' + sc.toFixed(3) + ')';
    el.style.opacity = op.toFixed(3);
    el.style.zIndex = String(z);
    el.style.pointerEvents = op < 0.08 ? 'none' : 'auto';
  }

  function layout(pos) {
    const stageW = stageEl.clientWidth || 960;
    const stageH = stageEl.clientHeight || 480;
    const isNarrow = stageW < 640;

    const swept = params?.wingAngle === 'swept';
    const baseH = clamp(stageH * 0.85, 240, 520);
    const gap = isNarrow ? 10 : 14;
    const widths = [];
    const scales = [];
    const weights = [];
    const rots = [];
    for (let i = 0; i < N; i += 1) {
      const d = i - pos;
      const w = Math.exp(-(d * d) / 0.95);
      const sc = 0.44 + 0.56 * w;
      const ratio = blades[i].w / blades[i].h || 1.5;
      const fullW = Math.min(isNarrow ? stageW - 44 : stageW * 0.6, baseH * ratio);
      scales.push(sc);
      widths.push(fullW * sc);
      weights.push(w);
      rots.push(clamp(d * (swept ? 6.2 : 3.4) * (1 - w * 0.75), -14, 14));
    }
    const prefix = [0];
    for (let j = 0; j < N; j += 1) prefix.push(prefix[j] + widths[j] + (j < N - 1 ? gap : 0));
    const fLow = clamp(Math.floor(pos), 0, N - 1);
    const fHigh = clamp(Math.ceil(pos), 0, N - 1);
    const frac = pos - fLow;
    const anchorX =
      prefix[fLow] +
      widths[fLow] / 2 +
      (prefix[fHigh] + widths[fHigh] / 2 - (prefix[fLow] + widths[fLow] / 2)) * frac;
    for (let k = 0; k < N; k += 1) {
      const tx = prefix[k] + widths[k] / 2 - anchorX;
      const op = clamp(0.5 + 0.5 * weights[k], 0.42, 1);
      const z = Math.round(10 + weights[k] * 25);
      applyBlade(blades[k].el, tx, 0, 0, rots[k], 0, 0, scales[k], op, z);
    }
  }

  function updateMeta(pos) {
    const idx = clamp(Math.round(pos), 0, N - 1);
    const cur = blades[idx];
    if (counterEl) counterEl.textContent = pad2(idx + 1) + ' / ' + pad2(N);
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
    blades.forEach((b, i) => {
      const on = i === idx;
      b.el.classList.toggle('is-active', on);
      b.el.setAttribute('data-active', on ? 'true' : 'false');
      b.el.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    slots.forEach((s, i) => {
      s.classList.toggle('is-active', i === idx);
      s.setAttribute('aria-pressed', i === idx ? 'true' : 'false');
    });
    bgImgs.forEach((bg, i) => bg.setAttribute('data-active', i === idx ? 'true' : 'false'));
  }

  function tick() {
    rafId = 0;
    if (dragging) {
      layout(visualPos);
      return;
    }
    if (isQuiet || !win?.requestAnimationFrame) {
      visualPos = targetIdx;
      layout(visualPos);
      return;
    }
    const diff = targetIdx - visualPos;
    if (Math.abs(diff) < 0.005) {
      visualPos = targetIdx;
      layout(visualPos);
      return;
    }
    visualPos += diff * 0.22;
    layout(visualPos);
    rafId = win.requestAnimationFrame(tick);
  }

  function scheduleTick() {
    if (isQuiet || !win?.requestAnimationFrame) {
      visualPos = targetIdx;
      layout(visualPos);
      return;
    }
    if (!rafId) rafId = win.requestAnimationFrame(tick);
  }

  function goTo(idx) {
    targetIdx = ((Math.round(idx) % N) + N) % N;
    updateMeta(targetIdx);
    scheduleTick();
  }

  blades.forEach((b, idx) => {
    b.el.addEventListener(
      'click',
      (ev) => {
        ev.stopPropagation();
        if (Date.now() < suppressClickUntil) return;
        if (idx !== targetIdx) {
          goTo(idx);
        } else {
          lightbox.open(idx);
        }
      },
      { signal: ac.signal },
    );
    b.el.addEventListener(
      'focus',
      () => {
        if (idx !== targetIdx) goTo(idx);
      },
      { signal: ac.signal },
    );
  });

  if (prevBtn) prevBtn.addEventListener('click', () => goTo(targetIdx - 1), { signal: ac.signal });
  if (nextBtn) nextBtn.addEventListener('click', () => goTo(targetIdx + 1), { signal: ac.signal });
  if (inspectBtn)
    inspectBtn.addEventListener('click', () => lightbox.open(targetIdx), { signal: ac.signal });

  // Single-finger swipe without blocking pan-y page scroll
  stageEl.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      dragging = true;
      moved = false;
      startPos = ev.clientX;
      startVisual = visualPos;
      stageEl.setAttribute('data-dragging', 'true');
    },
    { signal: ac.signal },
  );

  env.doc.addEventListener(
    'pointermove',
    (ev) => {
      if (!dragging) return;
      const cur = ev.clientX;
      const delta = cur - startPos;
      if (Math.abs(delta) >= 8) moved = true;
      const unit = clamp((stageEl.clientWidth || 720) * 0.25, 110, 220);
      visualPos = clamp(startVisual - delta / unit, -0.35, N - 0.65);
      updateMeta(visualPos);
      layout(visualPos);
    },
    { signal: ac.signal },
  );

  function finishDrag(ev) {
    if (!dragging) return;
    dragging = false;
    stageEl.removeAttribute('data-dragging');
    if (moved) {
      suppressClickUntil = Date.now() + 180;
      const cur = ev.clientX;
      const delta = cur - startPos;
      if (Math.abs(delta) >= 28) {
        goTo(targetIdx + (delta < 0 ? 1 : -1));
      } else {
        goTo(Math.round(visualPos));
      }
    }
  }
  env.doc.addEventListener('pointerup', finishDrag, { signal: ac.signal });
  env.doc.addEventListener(
    'pointercancel',
    () => {
      if (!dragging) return;
      dragging = false;
      stageEl.removeAttribute('data-dragging');
      goTo(targetIdx);
    },
    { signal: ac.signal },
  );

  rootEl.addEventListener(
    'keydown',
    (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('dialog')) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        goTo(targetIdx + 1);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        goTo(targetIdx - 1);
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        goTo(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        goTo(N - 1);
      } else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === stageEl) {
        ev.preventDefault();
        lightbox.open(targetIdx);
      }
    },
    { signal: ac.signal },
  );

  if (win) win.addEventListener('resize', () => layout(visualPos), { signal: ac.signal });

  updateMeta(targetIdx);
  layout(targetIdx);

  function cleanup() {
    if (rafId && win?.cancelAnimationFrame) {
      win.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    lightbox.destroy();
    ac.abort();
  }
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
