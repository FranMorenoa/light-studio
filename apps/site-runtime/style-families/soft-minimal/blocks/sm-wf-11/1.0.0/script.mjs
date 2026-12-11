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

function collectDomItems(root, itemSelector) {
  const nodes = [...root.querySelectorAll(itemSelector)];
  return nodes.map((el, index) => {
    const img = el.querySelector('img');
    const titleEl = el.querySelector(
      '[class$="-title"], [class$="-cap"], [class$="-text"], figcaption',
    );
    const exifEl = el.querySelector('[class$="-exif"]');
    const titleText = (titleEl?.textContent || img?.getAttribute('alt') || '').trim();
    const exifText = (exifEl?.textContent || '').trim();
    return {
      el,
      img,
      index,
      src: img?.getAttribute('src') || img?.currentSrc || '',
      srcset: img?.getAttribute('srcset') || '',
      alt: img?.getAttribute('alt') || titleText,
      caption: titleText,
      exif: exifText,
      w: Number(img?.getAttribute('width') || img?.naturalWidth || 0),
      h: Number(img?.getAttribute('height') || img?.naturalHeight || 0),
    };
  });
}

function createLightbox(root, inst, signal) {
  const doc = root.ownerDocument;
  const loc4 = (zh, tw, enVal, ja) => pickLocale4(root, zh, tw, enVal, ja);
  const dlg = makeEl(doc, 'dialog', 'sm-psb-dlg', inst);
  dlg.setAttribute(
    'aria-label',
    loc4('图片灯箱检视', '圖片燈箱檢視', 'Image inspection', 'ライトボックス表示'),
  );

  const bar = makeEl(doc, 'div', 'sm-psb-dlg-bar', inst);
  const meta = makeEl(doc, 'div', 'sm-psb-dlg-meta', inst);
  const countEl = makeEl(doc, 'span', 'sm-psb-dlg-count', inst, '');
  const titleEl = makeEl(doc, 'p', 'sm-psb-dlg-title', inst, '');
  meta.append(countEl, titleEl);

  const closeBtn = makeEl(
    doc,
    'button',
    'sm-psb-ctrl-btn',
    inst,
    loc4('关闭', '關閉', 'Close', '閉じる'),
  );
  closeBtn.type = 'button';
  closeBtn.setAttribute(
    'aria-label',
    loc4('关闭灯箱', '關閉燈箱', 'Close lightbox', '拡大表示を閉じる'),
  );
  bar.append(meta, closeBtn);

  const stage = makeEl(doc, 'div', 'sm-psb-dlg-stage', inst);
  const prevBtn = makeEl(
    doc,
    'button',
    'sm-psb-ctrl-btn',
    inst,
    loc4('上一张', '上一張', 'Prev', '前へ'),
  );
  prevBtn.type = 'button';
  prevBtn.setAttribute('aria-label', loc4('上一张', '上一張', 'Previous frame', '前のコマへ'));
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
  nextBtn.setAttribute('aria-label', loc4('下一张', '下一張', 'Next frame', '次のコマへ'));
  stage.append(prevBtn, pic, nextBtn);

  const footEl = makeEl(doc, 'p', 'sm-psb-dlg-foot', inst, '');
  dlg.append(bar, stage, footEl);
  root.append(dlg);

  let activeList = [];
  let activeIdx = 0;

  function renderSlide() {
    const item = activeList[activeIdx];
    if (!item) return;
    const src = item.img?.currentSrc || item.src;
    if (src) pic.setAttribute('src', src);
    if (item.srcset) pic.setAttribute('srcset', item.srcset);
    else pic.removeAttribute('srcset');
    pic.alt = item.alt || '';
    const num = String(activeIdx + 1).padStart(2, '0');
    const tot = String(activeList.length).padStart(2, '0');
    countEl.textContent = num + ' / ' + tot;
    titleEl.textContent = item.caption || item.alt || '';
    footEl.textContent = item.exif || '';
    footEl.hidden = !item.exif;
    prevBtn.disabled = activeList.length <= 1;
    nextBtn.disabled = activeList.length <= 1;
  }

  function step(delta) {
    if (activeList.length <= 1) return;
    activeIdx = (activeIdx + delta + activeList.length) % activeList.length;
    renderSlide();
  }

  closeBtn.addEventListener('click', () => dlg.close(), { signal });
  prevBtn.addEventListener('click', () => step(-1), { signal });
  nextBtn.addEventListener('click', () => step(1), { signal });
  dlg.addEventListener(
    'click',
    (ev) => {
      if (ev.target === dlg) dlg.close();
    },
    { signal },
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
    { signal },
  );

  return {
    open(list, idx) {
      if (!list || list.length === 0) return;
      activeList = list;
      activeIdx = Math.max(0, Math.min(list.length - 1, idx));
      renderSlide();
      if (!dlg.open && typeof dlg.showModal === 'function') {
        dlg.showModal();
      }
    },
    destroy() {
      if (dlg.open) dlg.close();
      dlg.remove();
    },
  };
}

export function init({ root, signal, reducedMotion }) {
  const ac = new AbortController();
  const cleanups = [() => ac.abort()];
  const onAbort = () => cleanup();
  signal?.addEventListener('abort', onAbort, { once: true });

  const localSig = ac.signal;
  const rootEl = root.querySelector('[data-psb-root]');
  const inst = rootEl?.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
  const loc4 = (zh, tw, enVal, ja) => pickLocale4(root, zh, tw, enVal, ja);
  const items = collectDomItems(root, '.sm-wf11-item');
  const lightbox = createLightbox(root, inst, localSig);
  cleanups.push(() => lightbox.destroy());

  let suppressClickUntil = 0;

  items.forEach((item, idx) => {
    item.el.setAttribute('data-psb-wf-item', String(idx));
    if (!item.el.hasAttribute('tabindex')) item.el.setAttribute('tabindex', '0');
    if (!item.el.hasAttribute('role')) item.el.setAttribute('role', 'button');
    if (!item.el.hasAttribute('aria-label') && (item.caption || item.alt)) {
      item.el.setAttribute('aria-label', item.caption || item.alt);
    }
    item.el.addEventListener(
      'click',
      () => {
        if (Date.now() < suppressClickUntil) return;
        const visible = items.filter((x) => !x.el.classList.contains('is-filtered-out'));
        const vIdx = visible.indexOf(item);
        lightbox.open(visible.length ? visible : items, vIdx >= 0 ? vIdx : idx);
      },
      { signal: localSig },
    );
    item.el.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          const visible = items.filter((x) => !x.el.classList.contains('is-filtered-out'));
          const vIdx = visible.indexOf(item);
          lightbox.open(visible.length ? visible : items, vIdx >= 0 ? vIdx : idx);
        }
      },
      { signal: localSig },
    );
  });

  {
    const signal = localSig;

    const track = root.querySelector('.sm-wf11-track');
    if (track && items.length > 1) {
      track.setAttribute('tabindex', '0');
      track.setAttribute(
        'aria-label',
        loc4('横带影集', '橫帶影集', 'Filmstrip gallery', 'フィルムストリップ'),
      );
      const navRow = makeEl(doc, 'div', 'sm-psb-nav-row', inst);
      const countEl = makeEl(
        doc,
        'span',
        'sm-psb-ctrl-meta',
        inst,
        String(items.length).padStart(2, '0') + loc4(' 帧', ' 幀', ' frames', ' 枚'),
      );
      const navBtns = makeEl(doc, 'div', 'sm-psb-nav-btns', inst);
      const prev = makeEl(
        doc,
        'button',
        'sm-psb-ctrl-btn',
        inst,
        loc4('上一屏', '上一幕', 'Prev', '前へ'),
      );
      prev.type = 'button';
      const next = makeEl(
        doc,
        'button',
        'sm-psb-ctrl-btn',
        inst,
        loc4('下一屏', '下一幕', 'Next', '次へ'),
      );
      next.type = 'button';
      navBtns.append(prev, next);
      navRow.append(countEl, navBtns);
      track.after(navRow);
      cleanups.push(() => navRow.remove());

      const stepScroll = (dir) => {
        const step = Math.max(240, Math.round(track.clientWidth * 0.55)) * dir;
        if (typeof track.scrollBy === 'function') {
          track.scrollBy({ left: step, behavior: reducedMotion ? 'auto' : 'smooth' });
        } else {
          track.scrollLeft += step;
        }
      };
      prev.addEventListener('click', () => stepScroll(-1), { signal });
      next.addEventListener('click', () => stepScroll(1), { signal });
      track.addEventListener(
        'keydown',
        (ev) => {
          if (ev.target !== track) return;
          if (ev.key === 'ArrowRight') {
            ev.preventDefault();
            stepScroll(1);
          } else if (ev.key === 'ArrowLeft') {
            ev.preventDefault();
            stepScroll(-1);
          }
        },
        { signal },
      );
      track.addEventListener(
        'wheel',
        (ev) => {
          if (ev.ctrlKey) return;
          const max = track.scrollWidth - track.clientWidth;
          if (max <= 1) return;
          const dy = ev.deltaY || 0;
          const dx = ev.deltaX || 0;
          if (Math.abs(dy) > Math.abs(dx) && dy !== 0) {
            if ((dy < 0 && track.scrollLeft <= 1) || (dy > 0 && track.scrollLeft >= max - 1))
              return;
            ev.preventDefault();
            track.scrollLeft += dy;
          }
        },
        { signal, passive: false },
      );

      let isDown = false;
      let dragged = false;
      let startX = 0;
      let startLeft = 0;
      track.addEventListener(
        'pointerdown',
        (ev) => {
          if (ev.pointerType === 'touch' || ev.button !== 0) return;
          isDown = true;
          dragged = false;
          startX = ev.clientX;
          startLeft = track.scrollLeft;
        },
        { signal },
      );
      doc.addEventListener(
        'pointermove',
        (ev) => {
          if (!isDown) return;
          const dx = ev.clientX - startX;
          if (!dragged && Math.abs(dx) > 5) {
            dragged = true;
            track.classList.add('is-dragging');
          }
          if (dragged) track.scrollLeft = startLeft - dx;
        },
        { signal },
      );
      const stopDrag = () => {
        if (!isDown) return;
        isDown = false;
        track.classList.remove('is-dragging');
        if (dragged) {
          suppressClickUntil = Date.now() + 140;
          dragged = false;
        }
      };
      doc.addEventListener('pointerup', stopDrag, { signal });
      doc.addEventListener('pointercancel', stopDrag, { signal });
      track.addEventListener('dragstart', (ev) => ev.preventDefault(), { signal });
    }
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
