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
  const leftWings = collectDomItems(rootEl, '[data-fan-blade]');
  if (!leftWings.length || !stageEl) return () => ac.abort();

  const counterEl = rootEl.querySelector('[data-fan-counter]');
  const prevBtn = rootEl.querySelector('[data-fan-prev]');
  const nextBtn = rootEl.querySelector('[data-fan-next]');
  const inspectBtn = rootEl.querySelector('[data-fan-inspect]');
  const activeTitleEl = rootEl.querySelector('[data-fan-active-title]');
  const activeCapEl = rootEl.querySelector('[data-fan-active-cap]');
  const activeExifEl = rootEl.querySelector('[data-fan-active-exif]');
  const rulerEl = rootEl.querySelector('[data-fan-ruler]');

  const N = leftWings.length;
  const isQuiet = Boolean(
    reducedMotion || win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const lightbox = createLightbox(env, leftWings, ac);

  let activeIdx = 0;
  let dragging = false;
  let startX = 0;
  let suppressClickUntil = 0;

  // Dynamically create paired right wings with data-psb-instance
  const rightWings = [];
  leftWings.forEach((lw, idx) => {
    lw.el.classList.add('kfw45-wing--left');
    setCssVar(lw.el, 'pw', String(lw.w));
    setCssVar(lw.el, 'ph', String(lw.h));
    lw.el.style.aspectRatio = lw.w + ' / ' + lw.h;

    if (N >= 2) {
      const compIdx = (idx + 1) % N;
      const comp = leftWings[compIdx];
      const rw = makeEl('button', 'kfw45-blade kfw45-wing--right');
      rw.type = 'button';
      rw.setAttribute('aria-pressed', idx === activeIdx ? 'true' : 'false');
      rw.setAttribute(
        'aria-label',
        comp.alt ||
          pickLoc4(root.ownerDocument, '右翼画面', '右翼畫面', 'Right wing', '右ウィング'),
      );
      setCssVar(rw, 'pw', String(comp.w));
      setCssVar(rw, 'ph', String(comp.h));
      rw.style.aspectRatio = comp.w + ' / ' + comp.h;
      const img = makeEl('img', 'kfw45-wing-img');
      img.src = comp.src;
      img.alt = comp.alt;
      img.loading = 'lazy';
      img.draggable = false;
      rw.append(img);
      rw.addEventListener(
        'click',
        (ev) => {
          ev.stopPropagation();
          if (Date.now() < suppressClickUntil) return;
          if (idx !== activeIdx) setActive(idx);
          else lightbox.open(compIdx);
        },
        { signal: ac.signal },
      );
      stageEl.append(rw);
      rightWings.push(rw);
    }
  });

  const slots = [];
  if (rulerEl) {
    rulerEl.replaceChildren();
    rulerEl.style.gridTemplateColumns = 'repeat(' + N + ', minmax(0, 1fr))';
    leftWings.forEach((b, i) => {
      const slot = makeEl('button', 'kfw45-slot');
      slot.type = 'button';
      slot.classList.toggle('is-active', i === activeIdx);
      slot.setAttribute('aria-pressed', i === activeIdx ? 'true' : 'false');
      slot.setAttribute('aria-label', pad2(i + 1) + (b.title ? ' · ' + b.title : ''));
      const num = makeEl('span', 'kfw45-slot-num', pad2(i + 1));
      const bar = makeEl('span', 'kfw45-slot-bar');
      bar.setAttribute('aria-hidden', 'true');
      slot.append(num, bar);
      slot.addEventListener('click', () => setActive(i), { signal: ac.signal });
      rulerEl.append(slot);
      slots.push(slot);
    });
  }

  function layout() {
    const w = stageEl.clientWidth || 1000;
    const isNarrow = w < 640;
    const spaced = params?.pairBinding === 'spaced';
    const fanGap = (isNarrow ? 8 : 16) * (spaced ? 1.5 : 0.7);
    for (let i = 0; i < N; i += 1) {
      const d = i - activeIdx;
      const absD = Math.abs(d);
      const isCur = d === 0;
      const rotL = isQuiet ? 0 : isCur ? 6 : clamp(14 + absD * 7, 14, 40);
      const rotR = isQuiet ? 0 : isCur ? -6 : -clamp(14 + absD * 7, 14, 40);
      const txL = N < 2 ? 0 : isCur ? -fanGap * 0.5 : -fanGap * 0.5 - absD * (isNarrow ? 14 : 34);
      const txR = isCur ? fanGap * 0.5 : fanGap * 0.5 + absD * (isNarrow ? 14 : 34);
      const tz = isCur ? 0 : -absD * (isNarrow ? 40 : 80);
      const sc = isCur ? 1 : clamp(0.88 - absD * 0.08, 0.58, 0.88);
      const op = isCur ? 1 : clamp(0.72 - absD * 0.16, 0.22, 0.72);
      const z = 20 - absD * 3;

      const lw = leftWings[i].el;
      lw.style.transform =
        N < 2
          ? 'translate3d(-50%, -50%, 0) scale(1)'
          : 'translate3d(' +
            txL.toFixed(1) +
            'px, -50%, ' +
            tz.toFixed(1) +
            'px) rotateY(' +
            rotL.toFixed(1) +
            'deg) scale(' +
            sc.toFixed(3) +
            ')';
      lw.style.opacity = op.toFixed(3);
      lw.style.zIndex = String(z);

      if (rightWings[i]) {
        const rw = rightWings[i];
        rw.style.transform =
          'translate3d(' +
          txR.toFixed(1) +
          'px, -50%, ' +
          tz.toFixed(1) +
          'px) rotateY(' +
          rotR.toFixed(1) +
          'deg) scale(' +
          sc.toFixed(3) +
          ')';
        rw.style.opacity = op.toFixed(3);
        rw.style.zIndex = String(z);
      }
    }
  }

  function setActive(nextIdx) {
    activeIdx = ((nextIdx % N) + N) % N;
    const cur = leftWings[activeIdx];
    if (counterEl) counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(N);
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
    leftWings.forEach((lw, i) => {
      const on = i === activeIdx;
      lw.el.classList.toggle('is-active', on);
      lw.el.setAttribute('data-active', on ? 'true' : 'false');
      lw.el.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (rightWings[i]) {
        rightWings[i].classList.toggle('is-active', on);
        rightWings[i].setAttribute('data-active', on ? 'true' : 'false');
        rightWings[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    });
    slots.forEach((s, i) => {
      s.classList.toggle('is-active', i === activeIdx);
      s.setAttribute('aria-pressed', i === activeIdx ? 'true' : 'false');
    });
    layout();
  }

  leftWings.forEach((lw, idx) => {
    lw.el.addEventListener(
      'click',
      (ev) => {
        ev.stopPropagation();
        if (Date.now() < suppressClickUntil) return;
        if (idx !== activeIdx) setActive(idx);
        else lightbox.open(idx);
      },
      { signal: ac.signal },
    );
  });

  if (prevBtn)
    prevBtn.addEventListener('click', () => setActive(activeIdx - 1), { signal: ac.signal });
  if (nextBtn)
    nextBtn.addEventListener('click', () => setActive(activeIdx + 1), { signal: ac.signal });
  if (inspectBtn)
    inspectBtn.addEventListener('click', () => lightbox.open(activeIdx), { signal: ac.signal });

  stageEl.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      dragging = true;
      startX = ev.clientX;
    },
    { signal: ac.signal },
  );

  env.doc.addEventListener(
    'pointerup',
    (ev) => {
      if (!dragging) return;
      dragging = false;
      const dx = ev.clientX - startX;
      if (Math.abs(dx) >= 34) {
        suppressClickUntil = Date.now() + 180;
        setActive(activeIdx + (dx < 0 ? 1 : -1));
      }
    },
    { signal: ac.signal },
  );
  env.doc.addEventListener(
    'pointercancel',
    () => {
      dragging = false;
    },
    { signal: ac.signal },
  );

  rootEl.addEventListener(
    'keydown',
    (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('dialog')) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        setActive(activeIdx + 1);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        setActive(activeIdx - 1);
      }
    },
    { signal: ac.signal },
  );

  if (win) win.addEventListener('resize', layout, { signal: ac.signal });

  setActive(activeIdx);

  function cleanup() {
    rightWings.forEach((rw) => rw.remove());
    lightbox.destroy();
    ac.abort();
  }
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
