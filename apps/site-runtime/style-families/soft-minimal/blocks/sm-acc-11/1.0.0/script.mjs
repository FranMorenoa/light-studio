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

export function init({ root, signal, reducedMotion }) {
  const env = setupEnv(root);
  if (!env.doc) return () => {};
  const { win, rootEl, makeEl } = env;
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
  const twinStage = rootEl.querySelector('[data-acc-twin]');

  const N = items.length;
  const isQuiet = Boolean(
    reducedMotion || win?.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  const lightbox = createLightbox(env, items, ac);

  let activeIdx = clamp(0, 0, N - 1);
  let hoverTimer = 0;
  let dragging = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let suppressClickUntil = 0;

  const pills = [];
  if (pillsWrap) {
    pillsWrap.replaceChildren();
    items.forEach((it, idx) => {
      const pill = makeEl(
        'button',
        'ka11-pill',
        pad2(idx + 1) + (it.title ? ' · ' + it.title.slice(0, 10) : ''),
      );
      pill.type = 'button';
      pill.classList.toggle('is-active', idx === activeIdx);
      pill.setAttribute('aria-pressed', idx === activeIdx ? 'true' : 'false');
      pill.addEventListener(
        'click',
        () => {
          clearHover();
          setActive(idx);
        },
        { signal: ac.signal },
      );
      pillsWrap.append(pill);
      pills.push(pill);
    });
  }

  const twinBays = [];
  if (twinStage && N > 0) {
    twinStage.replaceChildren();
    items.forEach((_, idx) => {
      const compIdx = N > 1 ? (idx + 1) % N : 0;
      const comp = items[compIdx];
      const bay = makeEl('div', 'ka11-twin-bay');
      const trig = makeEl('button', 'ka11-twin-hit');
      trig.type = 'button';
      trig.setAttribute('aria-pressed', idx === activeIdx ? 'true' : 'false');
      trig.setAttribute(
        'aria-label',
        pad2(idx + 1) + pickLoc4(root.ownerDocument, ' 副图', ' 副圖', ' companion', ' 補助図'),
      );
      const code = makeEl('span', 'ka11-idx', pad2(idx + 1));
      trig.append(code);
      const imgBtn = makeEl('button', 'ka11-img-btn');
      imgBtn.type = 'button';
      imgBtn.setAttribute(
        'aria-label',
        comp.alt || pickLoc4(root.ownerDocument, '查看原图', '檢視原圖', 'Inspect', '拡大表示'),
      );
      const img = makeEl('img', 'ka11-twin-img');
      img.src = comp.src;
      img.alt = comp.alt;
      img.loading = 'lazy';
      imgBtn.append(img);
      bay.append(imgBtn, trig);
      trig.addEventListener(
        'click',
        () => {
          clearHover();
          setActive(idx);
        },
        { signal: ac.signal },
      );
      imgBtn.addEventListener(
        'click',
        () => {
          if (idx !== activeIdx) {
            clearHover();
            setActive(idx);
          } else {
            lightbox.open(compIdx);
          }
        },
        { signal: ac.signal },
      );
      twinStage.append(bay);
      twinBays.push({ bay, trig, imgBtn });
    });
  }

  function clearHover() {
    if (hoverTimer && win) {
      win.clearTimeout(hoverTimer);
      hoverTimer = 0;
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

  function setActive(nextIdx, options = {}) {
    const norm = ((nextIdx % N) + N) % N;
    activeIdx = norm;
    stageEl.setAttribute('data-active', String(activeIdx));
    items.forEach((it, i) => {
      const on = i === activeIdx;
      it.el.classList.toggle('is-active', on);
      it.el.setAttribute('data-active', on ? 'true' : 'false');
      const side = i < activeIdx ? 'left' : i > activeIdx ? 'right' : 'active';
      it.el.setAttribute('data-side', side);
      const trig = it.el.querySelector('[data-acc-trig]');
      const openBtn = it.el.querySelector('[data-acc-open]');
      if (trig) {
        trig.setAttribute('aria-expanded', on ? 'true' : 'false');
        trig.setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      if (openBtn) {
        openBtn.setAttribute('tabindex', on ? '0' : '-1');
      }
      if (pills[i]) {
        pills[i].classList.toggle('is-active', on);
        pills[i].setAttribute('aria-pressed', on ? 'true' : 'false');
      }
      if (twinBays[i]) {
        twinBays[i].bay.classList.toggle('is-active', on);
        twinBays[i].bay.setAttribute('data-active', on ? 'true' : 'false');
        twinBays[i].trig.setAttribute('aria-pressed', on ? 'true' : 'false');
        twinBays[i].imgBtn.setAttribute('tabindex', on ? '0' : '-1');
      }
    });

    if (options.focusTrig) {
      const trig = items[activeIdx].el.querySelector('[data-acc-trig]');
      if (trig) trig.focus();
    }
    syncMeta();
  }

  // Stepped vertical offsets for diagonal / plinth / stepped blocks

  items.forEach((it, idx) => {
    const trig = it.el.querySelector('[data-acc-trig]');
    const openBtn = it.el.querySelector('[data-acc-open]');
    if (!isQuiet) {
      it.el.addEventListener(
        'pointerenter',
        (ev) => {
          if (ev.pointerType && ev.pointerType !== 'mouse') return;
          clearHover();
          if (idx === activeIdx) return;
          hoverTimer = win
            ? win.setTimeout(() => {
                hoverTimer = 0;
                setActive(idx);
              }, 95)
            : 0;
        },
        { signal: ac.signal },
      );
      it.el.addEventListener('pointerleave', clearHover, { signal: ac.signal });
    }
    if (trig) {
      trig.addEventListener(
        'click',
        (ev) => {
          ev.stopPropagation();
          if (Date.now() < suppressClickUntil) return;
          clearHover();
          if (idx !== activeIdx) {
            setActive(idx);
          }
        },
        { signal: ac.signal },
      );
    }
    if (openBtn) {
      openBtn.addEventListener(
        'click',
        (ev) => {
          ev.stopPropagation();
          if (Date.now() < suppressClickUntil) return;
          clearHover();
          if (idx !== activeIdx) {
            setActive(idx);
          } else {
            lightbox.open(idx);
          }
        },
        { signal: ac.signal },
      );
    }
    it.el.addEventListener(
      'click',
      () => {
        if (Date.now() < suppressClickUntil) return;
        clearHover();
        if (idx !== activeIdx) {
          setActive(idx);
        } else {
          lightbox.open(idx);
        }
      },
      { signal: ac.signal },
    );
  });

  if (prevBtn) {
    prevBtn.addEventListener(
      'click',
      () => {
        clearHover();
        setActive(activeIdx - 1);
      },
      { signal: ac.signal },
    );
  }
  if (nextBtn) {
    nextBtn.addEventListener(
      'click',
      () => {
        clearHover();
        setActive(activeIdx + 1);
      },
      { signal: ac.signal },
    );
  }
  if (inspectBtn) {
    inspectBtn.addEventListener(
      'click',
      () => {
        lightbox.open(activeIdx);
      },
      { signal: ac.signal },
    );
  }

  // Pointer swipe on stage (preserves pan-y scroll)
  stageEl.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      dragging = true;
      dragStartX = ev.clientX;
      dragStartY = ev.clientY;
    },
    { signal: ac.signal },
  );

  const docEl = env.doc;
  docEl.addEventListener(
    'pointerup',
    (ev) => {
      if (!dragging) return;
      dragging = false;
      const dx = ev.clientX - dragStartX;
      const dy = ev.clientY - dragStartY;
      if (Math.abs(dx) >= 36 && Math.abs(dx) > Math.abs(dy)) {
        suppressClickUntil = Date.now() + 180;
        clearHover();
        setActive(activeIdx + (dx < 0 ? 1 : -1));
      }
    },
    { signal: ac.signal },
  );
  docEl.addEventListener(
    'pointercancel',
    () => {
      dragging = false;
    },
    { signal: ac.signal },
  );

  // Keyboard navigation
  rootEl.addEventListener(
    'keydown',
    (ev) => {
      if (ev.target && ev.target.closest && ev.target.closest('dialog')) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        clearHover();
        setActive(activeIdx + 1, { focusTrig: Boolean(ev.target.closest('[data-acc-trig]')) });
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        clearHover();
        setActive(activeIdx - 1, { focusTrig: Boolean(ev.target.closest('[data-acc-trig]')) });
      } else if (ev.key === 'Home') {
        ev.preventDefault();
        clearHover();
        setActive(0);
      } else if (ev.key === 'End') {
        ev.preventDefault();
        clearHover();
        setActive(N - 1);
      } else if ((ev.key === 'Enter' || ev.key === ' ') && ev.target === stageEl) {
        ev.preventDefault();
        lightbox.open(activeIdx);
      }
    },
    { signal: ac.signal },
  );

  setActive(activeIdx);

  function cleanup() {
    clearHover();
    lightbox.destroy();
    ac.abort();
  }
  if (signal) signal.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
