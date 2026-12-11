export function init({ root, params }) {
  const rootEl = root.querySelector('[data-psb-root]') || root;
  const inst = rootEl.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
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
  const matrix = root.querySelector('.sm-sp03-matrix');
  const bar = root.querySelector('.sm-sp03-bar');
  const scrub = root.querySelector('.sm-sp03-scrub');
  const decBtn = root.querySelector('[data-sp03-dec]');
  const incBtn = root.querySelector('[data-sp03-inc]');
  const readout = root.querySelector('[data-sp03-readout]');
  let cols = params?.densityMode === 'dense' ? 5 : 4;
  let dragging = false;

  if (decBtn)
    decBtn.setAttribute(
      'aria-label',
      t(
        '放大画幅（减少列数）',
        '放大畫幅（減少欄數）',
        'Larger frames (fewer columns)',
        '写真を拡大（列数を減らす）',
      ),
    );
  if (incBtn)
    incBtn.setAttribute(
      'aria-label',
      t(
        '收紧列数（增加密度）',
        '收緊欄數（增加密度）',
        'More columns (denser index)',
        '列数を増やす（高密度表示）',
      ),
    );
  if (scrub)
    scrub.setAttribute(
      'aria-label',
      t(
        '拖动调整矩阵列数密度',
        '拖曳調整矩陣欄數密度',
        'Drag to adjust grid density',
        'ドラッグで列密度を調整',
      ),
    );

  const applyCols = (next) => {
    cols = clamp(Math.round(next), 2, 6);
    const pct = ((cols - 2) / 4) * 100;
    const gap =
      cols <= 2
        ? 'clamp(24px, 3.6vw, 48px)'
        : cols >= 5
          ? 'clamp(8px, 1.2vw, 14px)'
          : 'clamp(16px, 2.2vw, 28px)';
    const tier = cols >= 5 ? 'index' : cols <= 2 ? 'large' : 'wall';
    const smCols = cols <= 2 ? 1 : cols >= 5 ? 3 : 2;
    setVar(rootEl, '--sm-s3-cols', String(cols));
    setVar(rootEl, '--sm-s3-cols-sm', String(smCols));
    setVar(rootEl, '--sm-s3-gap', gap);
    setVar(rootEl, '--sm-s3-pct', pct.toFixed(1) + '%');
    if (matrix) matrix.setAttribute('data-density-tier', tier);
    if (scrub) scrub.setAttribute('aria-valuenow', String(cols));
    if (readout) {
      readout.textContent =
        cols <= 2
          ? t('2 列 · 大画幅', '2 欄 · 大畫幅', '2 Cols · Large', '2列 · 大判表示')
          : cols >= 6
            ? t('6 列 · 索引', '6 欄 · 索引', '6 Cols · Index', '6列 · インデックス')
            : cols === 4
              ? t('4 列 · 展墙', '4 欄 · 展牆', '4 Cols · Wall', '4列 · 展示壁')
              : `${cols} ${t('列', '欄', 'Cols', '列')}`;
    }
  };
  applyCols(cols);

  const fromX = (x) => {
    if (!scrub) return;
    const r = scrub.getBoundingClientRect();
    if (!r.width) return;
    applyCols(2 + clamp((x - r.left) / r.width, 0, 1) * 4);
  };

  on(scrub, 'pointerdown', (ev) => {
    dragging = true;
    if (typeof scrub.setPointerCapture === 'function') {
      try {
        scrub.setPointerCapture(ev.pointerId);
      } catch {
        /* ignore */
      }
    }
    fromX(ev.clientX);
  });
  on(scrub, 'pointermove', (ev) => {
    if (dragging) fromX(ev.clientX);
  });
  const stop = () => {
    dragging = false;
  };
  on(scrub, 'pointerup', stop);
  on(scrub, 'pointercancel', stop);
  on(scrub, 'keydown', (ev) => {
    if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown') {
      ev.preventDefault();
      applyCols(cols - 1);
    } else if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      applyCols(cols + 1);
    }
  });
  on(decBtn, 'click', () => applyCols(cols % 2 === 0 ? cols - 2 : cols - 1));
  on(incBtn, 'click', () => applyCols(cols % 2 === 0 ? cols + 2 : cols + 1));
  on(
    bar,
    'wheel',
    (ev) => {
      const dy = Math.abs(ev.deltaY) >= Math.abs(ev.deltaX) ? ev.deltaY : ev.deltaX;
      if (Math.abs(dy) < 4) return;
      const dir = dy > 0 ? 1 : -1;
      if ((dir < 0 && cols <= 2) || (dir > 0 && cols >= 6)) return;
      ev.preventDefault();
      applyCols(cols + dir);
    },
    { passive: false },
  );

  items.forEach((it) => {
    const btn = it.node.querySelector('.sm-sp03-btn');
    on(btn, 'click', () => openLightbox(items, it.idx));
  });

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
