function createHelpers(root, signal) {
  const inst = root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    'zh-CN'
  ).toLowerCase();
  const isEn = lang.startsWith('en');
  const isJa = lang.startsWith('ja');
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const t = (zh, en, tw, ja) => (isEn ? en : isJa ? ja || en : isTw ? tw || zh : zh);

  const stamp = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const mk = (tag, cls, text) => {
    const el = doc.createElement(tag);
    stamp(el);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const setVar = (el, name, val) => {
    if (!el) return;
    el.style.setProperty('--' + name, val);
    if (inst) el.style.setProperty('--' + inst + '-' + name, val);
  };
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));

  let activeDialog = null;
  const closeDialog = () => {
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
  };
  const openLightbox = (items, startIdx) => {
    if (!items.length) return;
    closeDialog();
    let idx = ((startIdx % items.length) + items.length) % items.length;
    const dlg = mk('dialog', 'sm-kit-dlg');
    dlg.setAttribute('aria-label', t('灯箱看图', 'Lightbox viewer', '燈箱看圖', 'ライトボックス'));
    const shell = mk('div', 'sm-kit-dlg-shell');
    const bar = mk('div', 'sm-kit-dlg-bar');
    const countEl = mk('span', 'sm-kit-dlg-count');
    const closeBtn = mk('button', 'sm-kit-dlg-btn', t('关闭', 'Close', '關閉', '閉じる'));
    closeBtn.type = 'button';
    bar.append(countEl, closeBtn);

    const stage = mk('div', 'sm-kit-dlg-stage');
    const img = mk('img', 'sm-kit-dlg-img');
    img.alt = '';
    stage.append(img);

    const foot = mk('div', 'sm-kit-dlg-foot');
    const capEl = mk('p', 'sm-kit-dlg-cap');
    const exifEl = mk('span', 'sm-kit-dlg-exif');
    const nav = mk('div', 'sm-kit-dlg-nav');
    const prevBtn = mk('button', 'sm-kit-dlg-btn', t('上一张', 'Prev', '上一張', '前へ'));
    prevBtn.type = 'button';
    const nextBtn = mk('button', 'sm-kit-dlg-btn', t('下一张', 'Next', '下一張', '次へ'));
    nextBtn.type = 'button';
    if (items.length > 1) nav.append(prevBtn, nextBtn);
    foot.append(capEl, exifEl, nav);
    shell.append(bar, stage, foot);
    dlg.append(shell);
    root.append(dlg);
    activeDialog = dlg;

    const renderFrame = () => {
      const it = items[idx];
      img.src = it.src;
      img.alt = it.alt || '';
      countEl.textContent = pad2(idx + 1) + ' / ' + pad2(items.length);
      capEl.textContent = it.caption || it.title || '';
      exifEl.textContent = it.exif || '';
    };
    prevBtn.addEventListener(
      'click',
      () => {
        idx = (idx - 1 + items.length) % items.length;
        renderFrame();
      },
      { signal },
    );
    nextBtn.addEventListener(
      'click',
      () => {
        idx = (idx + 1) % items.length;
        renderFrame();
      },
      { signal },
    );
    closeBtn.addEventListener('click', closeDialog, { signal });
    dlg.addEventListener(
      'click',
      (ev) => {
        if (ev.target === dlg) closeDialog();
      },
      { signal },
    );
    dlg.addEventListener(
      'close',
      () => {
        if (activeDialog === dlg) {
          dlg.remove();
          activeDialog = null;
        }
      },
      { signal },
    );
    renderFrame();
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  };

  const copyText = async (text) => {
    try {
      if (doc.defaultView?.navigator?.clipboard?.writeText) {
        await doc.defaultView.navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fallback below */
    }
    try {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'absolute';
      ta.style.left = '-9999px';
      doc.body.appendChild(ta);
      ta.select();
      const ok = doc.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  };

  const collectPlates = (selector) => {
    return [...root.querySelectorAll(selector)].map((el) => {
      const im = el.querySelector('img');
      const cap = el.querySelector('[data-cap]')?.textContent?.trim() || '';
      const exif = el.querySelector('[data-exif]')?.textContent?.trim() || '';
      const title = el.querySelector('[data-title]')?.textContent?.trim() || '';
      const w = im?.getAttribute('width') || '';
      const h = im?.getAttribute('height') || '';
      return {
        el,
        src: im?.currentSrc || im?.getAttribute('src') || '',
        alt: im?.getAttribute('alt') || '',
        width: w,
        height: h,
        title,
        caption: cap || title,
        exif,
      };
    });
  };

  const aspectText = (wStr, hStr) => {
    const w = Number(wStr);
    const h = Number(hStr);
    if (!w || !h) return '';
    const r = w / h;
    if (Math.abs(r - 1.5) < 0.08) return '3:2';
    if (Math.abs(r - 0.667) < 0.06) return '2:3';
    if (Math.abs(r - 1.778) < 0.08) return '16:9';
    if (Math.abs(r - 1) < 0.05) return '1:1';
    if (r > 2.1) return r.toFixed(2) + ':1';
    return w + '×' + h;
  };

  return {
    inst,
    doc,
    t,
    mk,
    stamp,
    setVar,
    pad2,
    openLightbox,
    closeDialog,
    copyText,
    collectPlates,
    aspectText,
  };
}

const STOPS = ['f/1.4', 'f/2', 'f/2.8', 'f/4', 'f/5.6', 'f/8', 'f/11'];

export function init({ root, params, signal }) {
  const h = createHelpers(root, signal);
  const plates = h.collectPlates('.sm-kw43-plate');
  if (!plates.length) return () => {};
  plates[0].el.classList.add('is-active');

  const stageEl = root.querySelector('[data-kw43-stage]');
  const dialEl = root.querySelector('[data-kw43-dial]');
  const ticks = [...root.querySelectorAll('[data-kw43-tick]')];
  const stopEl = root.querySelector('[data-kw43-stop]');
  const labelEl = root.querySelector('[data-kw43-label]');
  const zoomBtn = root.querySelector('[data-kw43-zoom]');
  const inspectBtn = root.querySelector('[data-kw43-inspect]');

  if (labelEl)
    labelEl.textContent = h.t(
      '指针或方向键拨动光圈',
      'Scrub or arrow keys',
      '指針或方向鍵撥動光圈',
      'ドラッグまたは矢印キー',
    );
  if (inspectBtn) inspectBtn.textContent = h.t('灯箱', 'Lightbox', '燈箱', '拡大');
  if (dialEl)
    dialEl.setAttribute(
      'aria-label',
      h.t('光圈刻度拨盘', 'Optical aperture dial', '光圈刻度撥盤', '絞りダイヤル'),
    );

  const initialIdx = Math.max(0, STOPS.indexOf(String(params?.defaultStop || 'f/2.8')));
  let stopIdx = initialIdx;
  let dragging = false;

  const setStop = (next) => {
    stopIdx = Math.max(0, Math.min(STOPS.length - 1, next));
    const norm = stopIdx / (STOPS.length - 1);
    h.setVar(stageEl, 'kw43-stop-idx', String(stopIdx));
    h.setVar(stageEl, 'kw43-stop-norm', norm.toFixed(3));
    if (stopEl) stopEl.textContent = STOPS[stopIdx];
    if (dialEl) {
      dialEl.setAttribute('aria-valuenow', String(stopIdx));
      dialEl.setAttribute('aria-valuetext', STOPS[stopIdx]);
    }
    ticks.forEach((t, i) => t.classList.toggle('is-active', i === stopIdx));
  };

  const scrubX = (clientX) => {
    if (!dialEl) return;
    const rect = dialEl.getBoundingClientRect();
    if (!rect.width) return;
    const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width));
    setStop(Math.floor(ratio * STOPS.length));
  };

  dialEl?.addEventListener(
    'pointerdown',
    (ev) => {
      dragging = true;
      try {
        dialEl.setPointerCapture?.(ev.pointerId);
      } catch {
        /* ignore */
      }
      scrubX(ev.clientX);
    },
    { signal },
  );
  dialEl?.addEventListener(
    'pointermove',
    (ev) => {
      if (dragging) scrubX(ev.clientX);
    },
    { signal },
  );
  dialEl?.addEventListener(
    'pointerup',
    () => {
      dragging = false;
    },
    { signal },
  );
  dialEl?.addEventListener(
    'pointercancel',
    () => {
      dragging = false;
    },
    { signal },
  );
  dialEl?.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        setStop(stopIdx + 1);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        setStop(stopIdx - 1);
      }
    },
    { signal },
  );

  ticks.forEach((btn, i) => {
    btn.addEventListener(
      'click',
      (ev) => {
        ev.stopPropagation();
        setStop(i);
      },
      { signal },
    );
  });

  zoomBtn?.addEventListener('click', () => h.openLightbox(plates, 0), { signal });
  inspectBtn?.addEventListener('click', () => h.openLightbox(plates, 0), { signal });

  setStop(initialIdx);
  return () => {
    h.closeDialog();
  };
}
