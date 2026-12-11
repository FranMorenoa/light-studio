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

export function init({ root, params, signal }) {
  const h = createHelpers(root, signal);
  const plates = h.collectPlates('.sm-kw31-plate');
  if (!plates.length) return () => {};
  plates[0].el.classList.add('is-active');

  const thirdsEl = root.querySelector('[data-kw31-thirds]');
  const coordsEl = root.querySelector('[data-kw31-coords]');
  const capBoxEl = root.querySelector('[data-kw31-cap-box]');
  const capTxtEl = root.querySelector('[data-kw31-cap-txt]');
  const coordLEl = root.querySelector('[data-kw31-coord-l]');
  const coordREl = root.querySelector('[data-kw31-coord-r]');
  const presetBtns = [...root.querySelectorAll('[data-kw31-preset]')];
  const thirdsBtn = root.querySelector('[data-kw31-toggle="thirds"]');
  const coordsBtn = root.querySelector('[data-kw31-toggle="coords"]');
  const capBtn = root.querySelector('[data-kw31-toggle="cap"]');
  const zoomBtn = root.querySelector('[data-kw31-zoom]');

  const p0 = plates[0];
  if (capTxtEl)
    capTxtEl.textContent =
      p0.caption || p0.exif || h.t('原片检视', 'Plate inspect', '原片檢視', '原版プレビュー');
  if (coordLEl)
    coordLEl.textContent =
      p0.exif || h.t('档案印版 01', 'ARCHIVE PLATE 01', '檔案印版 01', 'アーカイブ図版 01');
  if (coordREl)
    coordREl.textContent =
      [p0.width && p0.height ? p0.width + ' × ' + p0.height : '', h.aspectText(p0.width, p0.height)]
        .filter(Boolean)
        .join(' · ') || '01';

  const cleanBtn = presetBtns.find((b) => b.getAttribute('data-kw31-preset') === 'clean');
  const inspectBtn = presetBtns.find((b) => b.getAttribute('data-kw31-preset') === 'inspect');
  if (cleanBtn) cleanBtn.textContent = h.t('纯净', 'Clean', '純淨', 'クリーン');
  if (inspectBtn) inspectBtn.textContent = h.t('检视', 'Inspect', '檢視', '検査');
  if (thirdsBtn) thirdsBtn.textContent = h.t('三分线', 'Thirds', '三分線', '三分割');
  if (coordsBtn) coordsBtn.textContent = h.t('坐标', 'Coords', '座標', '座標');
  if (capBtn) capBtn.textContent = h.t('图注', 'Caption', '圖註', 'キャプション');
  if (zoomBtn) zoomBtn.textContent = h.t('灯箱', 'Lightbox', '燈箱', '拡大');

  const isCleanDefault = params?.overlayPreset === 'clean';
  const flags = {
    thirds: Boolean(params?.showThirds) && !isCleanDefault,
    coords: Boolean(params?.showCoords) && !isCleanDefault,
    cap: !isCleanDefault,
  };

  const sync = () => {
    thirdsEl?.classList.toggle('is-visible', flags.thirds);
    coordsEl?.classList.toggle('is-visible', flags.coords);
    capBoxEl?.classList.toggle('is-visible', flags.cap);
    ((__e, __v) => {
      __e?.setAttribute('aria-pressed', __v);
      __e?.classList.toggle('is-on', __v === 'true');
    })(thirdsBtn, String(flags.thirds));
    ((__e, __v) => {
      __e?.setAttribute('aria-pressed', __v);
      __e?.classList.toggle('is-on', __v === 'true');
    })(coordsBtn, String(flags.coords));
    ((__e, __v) => {
      __e?.setAttribute('aria-pressed', __v);
      __e?.classList.toggle('is-on', __v === 'true');
    })(capBtn, String(flags.cap));
    const isClean = !flags.thirds && !flags.coords && !flags.cap;
    for (const btn of presetBtns) {
      ((__e, __v) => {
        __e.setAttribute('aria-pressed', __v);
        __e.classList.toggle('is-on', __v === 'true');
      })(btn, String(btn.getAttribute('data-kw31-preset') === (isClean ? 'clean' : 'inspect')));
    }
  };

  for (const btn of presetBtns) {
    btn.addEventListener(
      'click',
      () => {
        const mode = btn.getAttribute('data-kw31-preset');
        if (mode === 'clean') {
          flags.thirds = false;
          flags.coords = false;
          flags.cap = false;
        } else {
          flags.thirds = true;
          flags.coords = true;
          flags.cap = true;
        }
        sync();
      },
      { signal },
    );
  }
  thirdsBtn?.addEventListener(
    'click',
    () => {
      flags.thirds = !flags.thirds;
      sync();
    },
    { signal },
  );
  coordsBtn?.addEventListener(
    'click',
    () => {
      flags.coords = !flags.coords;
      sync();
    },
    { signal },
  );
  capBtn?.addEventListener(
    'click',
    () => {
      flags.cap = !flags.cap;
      sync();
    },
    { signal },
  );
  zoomBtn?.addEventListener('click', () => h.openLightbox(plates, 0), { signal });
  sync();

  return () => {
    h.closeDialog();
  };
}
