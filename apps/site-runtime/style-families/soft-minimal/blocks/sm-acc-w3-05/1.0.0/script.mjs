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
  const stageEl = rootEl.querySelector('[data-acc-stage]');
  const items = collectDomItems(rootEl, '[data-acc-item]');
  if (!items.length || !stageEl) return () => ac.abort();

  const counterEl = rootEl.querySelector('[data-acc-counter]');
  const prevBtn = rootEl.querySelector('[data-acc-prev]');
  const nextBtn = rootEl.querySelector('[data-acc-next]');
  const inspectBtn = rootEl.querySelector('[data-acc-inspect]');
  const activeTitleEl = rootEl.querySelector('[data-acc-active-title]');
  const activeCapEl = rootEl.querySelector('[data-acc-active-cap]');
  const activeExifEl = rootEl.querySelector('[data-acc-active-exif]');
  const pillsWrap = rootEl.querySelector('[data-acc-pills]');
  const zonesWrap = rootEl.querySelector('[data-acc-zones]');

  const N = items.length;
  const isQuiet = Boolean(
    reducedMotion || win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const lightbox = createLightbox(env, items, ac);

  let activeIdx = clamp(0, 0, N - 1);

  let dragging = false;
  let startPos = 0;
  let suppressClickUntil = 0;
  let lastSwitchTime = 0;
  const HYSTERESIS = 0.18;

  // Apply intrinsic aspect vars
  items.forEach((it) => {
    setCssVar(it.el, 'pw', String(it.w));
    setCssVar(it.el, 'ph', String(it.h));
  });

  // Stationary zones if present
  const zoneBtns = [];
  if (zonesWrap) {
    zonesWrap.replaceChildren();
    zonesWrap.style.gridTemplateColumns = 'repeat(' + N + ', minmax(0, 1fr))';
    items.forEach((it, idx) => {
      const zBtn = makeEl('button', 'kaw35-zone-btn');
      zBtn.type = 'button';
      zBtn.classList.toggle('is-active', idx === activeIdx);
      zBtn.setAttribute('aria-expanded', idx === activeIdx ? 'true' : 'false');
      zBtn.setAttribute('aria-pressed', idx === activeIdx ? 'true' : 'false');
      zBtn.setAttribute('aria-label', pad2(idx + 1) + (it.title ? ' · ' + it.title : ''));
      const tag = makeEl('span', 'kaw35-zone-tag', pad2(idx + 1));
      tag.setAttribute('aria-hidden', 'true');
      zBtn.append(tag);
      zBtn.addEventListener(
        'click',
        () => {
          if (Date.now() < suppressClickUntil) return;
          if (idx !== activeIdx) setActive(idx);
          else lightbox.open(idx);
        },
        { signal: ac.signal },
      );
      zBtn.addEventListener('focus', () => setActive(idx), { signal: ac.signal });
      zonesWrap.append(zBtn);
      zoneBtns.push(zBtn);
    });
  }

  // Mobile pills
  const pills = [];
  if (pillsWrap) {
    pillsWrap.replaceChildren();
    items.forEach((it, idx) => {
      const pill = makeEl('button', 'kaw35-pill', pad2(idx + 1));
      pill.type = 'button';
      pill.classList.toggle('is-active', idx === activeIdx);
      pill.setAttribute('aria-pressed', idx === activeIdx ? 'true' : 'false');
      pill.addEventListener('click', () => setActive(idx), { signal: ac.signal });
      pillsWrap.append(pill);
      pills.push(pill);
    });
  }

  function applyHysteresis(u, curIdx, total) {
    const clamped = clamp(u, 0, total - 0.0001);
    const raw = Math.floor(clamped);
    if (raw === curIdx) return curIdx;
    if (raw === curIdx + 1 && clamped < curIdx + 1 + HYSTERESIS) return curIdx;
    if (raw === curIdx - 1 && clamped > curIdx - HYSTERESIS) return curIdx;
    return raw;
  }

  function layout() {
    const activePct = N === 1 ? 100 : 68;
    const peerPct = N === 1 ? 0 : (100 - activePct) / (N - 1);
    const skew = params?.bladeShear === 'gentle' ? 1.4 : 2.6;
    let acc = 0;
    for (let i = 0; i < N; i += 1) {
      const w = i === activeIdx ? activePct : peerPct;
      const x1 = acc;
      const x2 = acc + w;
      const mid = (x1 + x2) * 0.5;
      acc = x2;
      const el = items[i].el;
      const inner = el.querySelector('[data-acc-inner]');
      const tag = el.querySelector('[data-acc-tag]');
      const tx1 = i === 0 ? 0 : clamp(x1 + skew, 0, 100);
      const tx2 = i === N - 1 ? 100 : clamp(x2 + skew, 0, 100);
      const bx2 = i === N - 1 ? 100 : clamp(x2 - skew, 0, 100);
      const bx1 = i === 0 ? 0 : clamp(x1 - skew, 0, 100);
      el.style.clipPath =
        'polygon(' +
        tx1.toFixed(2) +
        '% 0%, ' +
        tx2.toFixed(2) +
        '% 0%, ' +
        bx2.toFixed(2) +
        '% 100%, ' +
        bx1.toFixed(2) +
        '% 100%)';
      if (inner) {
        const shiftX = i === activeIdx ? 0 : (mid - 50) * 0.14;
        inner.style.transform = isQuiet ? 'none' : 'translate3d(' + shiftX.toFixed(2) + '%, 0, 0)';
      }
      if (tag) tag.style.left = 'calc(' + x1.toFixed(2) + '% + 10px)';
    }
  }

  function syncMeta() {
    const cur = items[activeIdx];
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
  }

  function setActive(nextIdx) {
    activeIdx = ((nextIdx % N) + N) % N;
    stageEl.setAttribute('data-active', String(activeIdx));
    items.forEach((it, i) => {
      const on = i === activeIdx;
      it.el.classList.toggle('is-active', on);
      it.el.setAttribute('data-active', on ? 'true' : 'false');
      const btn = it.el.querySelector('[data-acc-open]');
      if (btn) {
        btn.setAttribute('aria-expanded', on ? 'true' : 'false');
        btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        btn.setAttribute('tabindex', on ? '0' : '-1');
      }
      if (zoneBtns[i]) {
        zoneBtns[i].classList.toggle('is-active', on);
        zoneBtns[i].setAttribute('aria-expanded', on ? 'true' : 'false');
        zoneBtns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      if (pills[i]) {
        pills[i].classList.toggle('is-active', on);
        pills[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
    });
    layout();
    syncMeta();
  }

  if (!isQuiet) {
    const targetSurface = zonesWrap || stageEl;
    targetSurface.addEventListener(
      'pointermove',
      (ev) => {
        if (dragging || (ev.pointerType && ev.pointerType !== 'mouse')) return;
        const rect = targetSurface.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const now = Date.now();
        if (now - lastSwitchTime < 90 && !zonesWrap) return;
        const u = ((ev.clientX - rect.left) / rect.width) * N;
        const next = applyHysteresis(u, activeIdx, N);
        if (next !== activeIdx) {
          lastSwitchTime = now;
          setActive(next);
        }
      },
      { signal: ac.signal },
    );
  }

  items.forEach((it, idx) => {
    const btn = it.el.querySelector('[data-acc-open]');
    if (btn) {
      btn.addEventListener(
        'click',
        (ev) => {
          ev.stopPropagation();
          if (Date.now() < suppressClickUntil) return;

          if (idx !== activeIdx) setActive(idx);
          else lightbox.open(idx);
        },
        { signal: ac.signal },
      );
    }
  });

  if (prevBtn)
    prevBtn.addEventListener('click', () => setActive(activeIdx - 1), { signal: ac.signal });
  if (nextBtn)
    nextBtn.addEventListener('click', () => setActive(activeIdx + 1), { signal: ac.signal });
  if (inspectBtn)
    inspectBtn.addEventListener('click', () => lightbox.open(activeIdx), { signal: ac.signal });

  // Swipe support
  stageEl.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      dragging = true;
      startPos = ev.clientX;
    },
    { signal: ac.signal },
  );

  env.doc.addEventListener(
    'pointerup',
    (ev) => {
      if (!dragging) return;
      dragging = false;
      const curPos = ev.clientX;
      const delta = curPos - startPos;
      if (Math.abs(delta) >= 34) {
        suppressClickUntil = Date.now() + 180;
        setActive(activeIdx + (delta < 0 ? 1 : -1));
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
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        setActive(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        setActive(N - 1);
      } else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === stageEl) {
        ev.preventDefault();
        lightbox.open(activeIdx);
      }
    },
    { signal: ac.signal },
  );

  if (win) win.addEventListener('resize', layout, { signal: ac.signal });

  setActive(activeIdx);

  function cleanup() {
    lightbox.destroy();
    ac.abort();
  }
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
