function setInstAttr(el, inst) {
  if (!inst || !el) return el;
  el.setAttribute('data-psb-instance', inst);
  return el;
}

function makeEl(doc, tag, cls, inst, text) {
  const el = doc.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return setInstAttr(el, inst);
}

function pickLocale4(root, zh, tw, enVal, ja) {
  const lang = (
    root?.ownerDocument?.documentElement?.getAttribute?.('lang') ||
    root?.ownerDocument?.documentElement?.lang ||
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
  if (lang.startsWith('en')) return enVal;
  return zh;
}

export function init({ root, signal, params, reducedMotion }) {
  const ac = new AbortController();
  const cleanups = [() => ac.abort()];
  const onAbort = () => cleanup();
  signal?.addEventListener('abort', onAbort, { once: true });

  const localSig = ac.signal;
  const rootEl = root.querySelector('[data-psb-root]');
  const inst = rootEl?.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
  const loc4 = (zh, tw, enVal, ja) => pickLocale4(root, zh, tw, enVal, ja);
  const cont = root.querySelector('.sm-p13-strip');
  const figs = [...root.querySelectorAll('.sm-p13-frame')];

  const items = figs.map((el, i) => {
    const img = el.querySelector('img');
    const linkEl = el.querySelector('.sm-p13-link');
    const idxEl = el.querySelector('.sm-p13-idx');
    if (idxEl) idxEl.setAttribute('data-psb-pp-idx', String(i));
    return {
      el,
      img,
      linkEl,
      href: linkEl?.getAttribute('href') || '',
      src: img?.getAttribute('src') || img?.currentSrc || '',
      srcset: img?.getAttribute('srcset') || '',
      alt: img?.getAttribute('alt') || '',
    };
  });

  if (cont && items.length > 0) {
    // Native <dialog> frame inspect
    const dlg = makeEl(doc, 'dialog', 'sm-psb-dlg', inst);
    dlg.setAttribute(
      'aria-label',
      loc4('原幅灯箱检视', '原幅燈箱檢視', 'Frame inspect', 'オリジナル拡大表示'),
    );

    const bar = makeEl(doc, 'div', 'sm-psb-dlg-bar', inst);
    const meta = makeEl(doc, 'div', 'sm-psb-dlg-meta', inst);
    const countEl = makeEl(doc, 'span', 'sm-psb-dlg-count', inst, '');
    const titleEl = makeEl(doc, 'p', 'sm-psb-dlg-title', inst, '');
    meta.append(countEl, titleEl);

    const actions = makeEl(doc, 'div', 'sm-psb-dlg-actions', inst);
    const workLink = makeEl(
      doc,
      'a',
      'sm-psb-ctrl-btn sm-psb-dlg-link',
      inst,
      loc4('作品详情', '作品詳情', 'Details', '作品詳細'),
    );
    workLink.hidden = true;
    const closeBtn = makeEl(
      doc,
      'button',
      'sm-psb-ctrl-btn',
      inst,
      loc4('关闭', '關閉', 'Close', '閉じる'),
    );
    closeBtn.type = 'button';
    actions.append(workLink, closeBtn);
    bar.append(meta, actions);

    const stage = makeEl(doc, 'div', 'sm-psb-dlg-stage', inst);
    const prevBtn = makeEl(
      doc,
      'button',
      'sm-psb-ctrl-btn',
      inst,
      loc4('上一张', '上一張', 'Prev', '前へ'),
    );
    prevBtn.type = 'button';
    const pic = makeEl(doc, 'img', 'sm-psb-dlg-img', inst);
    pic.alt = '';
    const nextBtn = makeEl(
      doc,
      'button',
      'sm-psb-ctrl-btn',
      inst,
      loc4('下一张', '下一張', 'Next', '次へ'),
    );
    nextBtn.type = 'button';
    stage.append(prevBtn, pic, nextBtn);

    dlg.append(bar, stage);
    root.append(dlg);
    cleanups.push(() => {
      if (dlg.open) dlg.close();
      dlg.remove();
    });

    let activeIdx = 0;
    const renderSlide = () => {
      const it = items[activeIdx];
      if (!it) return;
      const src = it.img?.currentSrc || it.src;
      if (src) pic.setAttribute('src', src);
      if (it.srcset) pic.setAttribute('srcset', it.srcset);
      else pic.removeAttribute('srcset');
      pic.alt = it.alt || '';
      countEl.textContent =
        String(activeIdx + 1).padStart(2, '0') + ' / ' + String(items.length).padStart(2, '0');
      titleEl.textContent = it.alt || '';
      if (it.href && it.href !== '#') {
        workLink.setAttribute('href', it.href);
        workLink.hidden = false;
      } else {
        workLink.hidden = true;
      }
      prevBtn.disabled = items.length <= 1;
      nextBtn.disabled = items.length <= 1;
    };
    const step = (d) => {
      if (items.length <= 1) return;
      activeIdx = (activeIdx + d + items.length) % items.length;
      renderSlide();
    };
    const openAt = (idx) => {
      activeIdx = Math.max(0, Math.min(items.length - 1, idx));
      renderSlide();
      if (!dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
    };

    closeBtn.addEventListener('click', () => dlg.close(), { signal: localSig });
    prevBtn.addEventListener('click', () => step(-1), { signal: localSig });
    nextBtn.addEventListener('click', () => step(1), { signal: localSig });
    dlg.addEventListener(
      'click',
      (ev) => {
        if (ev.target === dlg) dlg.close();
      },
      { signal: localSig },
    );
    dlg.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          step(-1);
        } else if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          step(1);
        }
      },
      { signal: localSig },
    );

    // Index & Ruler toolbar
    const ctrlBar = makeEl(doc, 'div', 'sm-psb-pp-bar', inst);
    const idxInit =
      String(
        rootEl?.getAttribute('data-psb-param-showindexmark') ?? params?.showIndexMark ?? 'true',
      ) !== 'false';
    let showIdx = idxInit;
    let showRuler = false;

    const idxBtn = makeEl(
      doc,
      'button',
      'sm-psb-ctrl-btn',
      inst,
      loc4('编号', '編號', 'Index', '番号'),
    );
    idxBtn.type = 'button';
    ((el, on) => {
      el.setAttribute('aria-pressed', String(on));
      el.classList.toggle('is-active', Boolean(on));
    })(idxBtn, showIdx);
    idxBtn.addEventListener(
      'click',
      () => {
        showIdx = !showIdx;
        rootEl?.setAttribute('data-psb-param-showindexmark', String(showIdx));
        ((el, on) => {
          el.setAttribute('aria-pressed', String(on));
          el.classList.toggle('is-active', Boolean(on));
        })(idxBtn, showIdx);
      },
      { signal: localSig },
    );

    const rulerBtn = makeEl(
      doc,
      'button',
      'sm-psb-ctrl-btn',
      inst,
      loc4('标尺线', '標尺線', 'Ruler', 'ルーラー'),
    );
    rulerBtn.type = 'button';
    ((el, on) => {
      el.setAttribute('aria-pressed', String(on));
      el.classList.toggle('is-active', Boolean(on));
    })(rulerBtn, false);
    rulerBtn.addEventListener(
      'click',
      () => {
        showRuler = !showRuler;
        cont.classList.toggle('sm-psb-ruler-on', showRuler);
        ((el, on) => {
          el.setAttribute('aria-pressed', String(on));
          el.classList.toggle('is-active', Boolean(on));
        })(rulerBtn, showRuler);
      },
      { signal: localSig },
    );

    ctrlBar.append(idxBtn, rulerBtn);
    cont.before(ctrlBar);
    cleanups.push(() => {
      ctrlBar.remove();
      cont.classList.remove('sm-psb-ruler-on');
    });

    // Touch tap focus & desktop click/keyboard lightbox
    let touchFocusedIdx = -1;
    let lastPointerType = '';
    let suppressClickUntil = 0;

    items.forEach((it, idx) => {
      const target = it.linkEl || it.el;
      target.setAttribute('data-psb-pp-item', String(idx));
      if (!it.linkEl) {
        if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '0');
        if (!target.hasAttribute('role')) target.setAttribute('role', 'button');
        if (!target.hasAttribute('aria-label') && it.alt) target.setAttribute('aria-label', it.alt);
      }
      target.addEventListener(
        'pointerdown',
        (ev) => {
          lastPointerType = ev.pointerType || '';
        },
        { signal: localSig },
      );
      target.addEventListener(
        'click',
        (ev) => {
          if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
          ev.preventDefault();
          if (Date.now() < suppressClickUntil) return;
          if (lastPointerType === 'touch' && touchFocusedIdx !== idx) {
            touchFocusedIdx = idx;
            items.forEach((other, j) =>
              other.linkEl
                ? other.linkEl.classList.toggle('is-touch-focused', j === idx)
                : other.el.classList.toggle('is-touch-focused', j === idx),
            );
            return;
          }
          openAt(idx);
        },
        { signal: localSig },
      );
      if (!it.linkEl) {
        target.addEventListener(
          'keydown',
          (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              openAt(idx);
            }
          },
          { signal: localSig },
        );
      }
    });

    // Horizontal strip wheel pass-through + drag-to-scroll + keyboard
    cont.setAttribute('tabindex', '0');
    cont.addEventListener(
      'keydown',
      (ev) => {
        if (ev.target !== cont) return;
        const stepPx = Math.max(240, Math.round(cont.clientWidth * 0.55));
        if (ev.key === 'ArrowRight') {
          ev.preventDefault();
          cont.scrollBy({ left: stepPx, behavior: reducedMotion ? 'auto' : 'smooth' });
        } else if (ev.key === 'ArrowLeft') {
          ev.preventDefault();
          cont.scrollBy({ left: -stepPx, behavior: reducedMotion ? 'auto' : 'smooth' });
        }
      },
      { signal: localSig },
    );
    cont.addEventListener(
      'wheel',
      (ev) => {
        const max = cont.scrollWidth - cont.clientWidth;
        if (max <= 1) return;
        const dy = ev.deltaY || 0;
        const dx = ev.deltaX || 0;
        const delta = Math.abs(dx) > Math.abs(dy) ? dx : dy;
        if (Math.abs(delta) < 1) return;
        if ((delta < 0 && cont.scrollLeft <= 1) || (delta > 0 && cont.scrollLeft >= max - 1))
          return;
        ev.preventDefault();
        cont.scrollLeft = Math.max(0, Math.min(max, cont.scrollLeft + delta));
      },
      { signal: localSig, passive: false },
    );
    let dragging = false;
    let didDrag = false;
    let startX = 0;
    let startLeft = 0;
    cont.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.pointerType === 'touch' || ev.button !== 0) return;
        dragging = true;
        didDrag = false;
        startX = ev.clientX;
        startLeft = cont.scrollLeft;
      },
      { signal: localSig },
    );
    doc.addEventListener(
      'pointermove',
      (ev) => {
        if (!dragging) return;
        const dx = ev.clientX - startX;
        if (!didDrag && Math.abs(dx) > 6) {
          didDrag = true;
          cont.classList.add('is-dragging');
        }
        if (didDrag) cont.scrollLeft = startLeft - dx;
      },
      { signal: localSig },
    );
    const stopDrag = () => {
      if (!dragging) return;
      dragging = false;
      cont.classList.remove('is-dragging');
      if (didDrag) {
        suppressClickUntil = Date.now() + 140;
        didDrag = false;
      }
    };
    doc.addEventListener('pointerup', stopDrag, { signal: localSig });
    doc.addEventListener('pointercancel', stopDrag, { signal: localSig });
    cont.addEventListener('dragstart', (ev) => ev.preventDefault(), { signal: localSig });
  }

  function cleanup() {
    signal?.removeEventListener('abort', onAbort);
    while (cleanups.length) {
      const fn = cleanups.pop();
      try {
        fn();
      } catch {
        // ignore cleanup error
      }
    }
  }
  return cleanup;
}
