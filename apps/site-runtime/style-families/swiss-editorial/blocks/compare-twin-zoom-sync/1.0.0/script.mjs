export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-twin-compare');
  const gridEl = root.querySelector('.se-tw-grid');
  if (!host || !gridEl) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const loc = (() => {
    const docLang = (document?.documentElement?.lang || '').toLowerCase();
    if (docLang.startsWith('ja')) return 'ja';
    if (docLang.startsWith('zh')) {
      return docLang.includes('tw') ||
        docLang.includes('hant') ||
        docLang.includes('hk') ||
        docLang.includes('mo')
        ? 'zh-TW'
        : 'zh-CN';
    }
    if (docLang.startsWith('en')) return 'en';
    return 'zh-CN';
  })();
  const tr = (cn, tw, en, ja) =>
    loc === 'zh-TW' ? tw : loc === 'ja' ? ja : loc === 'en' ? en : cn;

  const mk = (tag, className, attrs) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) el.setAttribute(k, String(v));
      }
    }
    if (inst) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const clamp = (n, min, max) => (Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);
  const getBestSrc = (img) => {
    if (!img) return '';
    const rawSet = img.getAttribute('srcset') || '';
    let bestUrl = img.getAttribute('src') || img.currentSrc || '';
    let bestW = 0;
    for (const part of rawSet.split(',')) {
      const seg = part.trim().split(/\s+/);
      const url = seg[0];
      const m = /^(\d+)w$/i.exec(seg[1] || '');
      const w = m ? Number(m[1]) : 0;
      if (url && w >= bestW) {
        bestW = w;
        bestUrl = url;
      }
    }
    return bestUrl;
  };

  const labelBefore = root.querySelector('.se-tw-before')?.textContent?.trim() || '';
  const labelAfter = root.querySelector('.se-tw-after')?.textContent?.trim() || '';
  const figures = [...gridEl.querySelectorAll('.se-tw-plate')];
  if (figures.length < 2) return;

  const items = figures.map((fig) => {
    const img = fig.querySelector('img');
    return {
      src: img?.getAttribute('src') || '',
      bestSrc: getBestSrc(img),
      srcset: img?.getAttribute('srcset') || '',
      sizes: img?.getAttribute('sizes') || '',
      alt: img?.getAttribute('alt') || '',
      width: img?.getAttribute('width') || '',
      height: img?.getAttribute('height') || '',
      counter: fig.querySelector('.se-counter')?.textContent?.trim() || '',
      caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
      exif: fig.querySelector('.se-exif')?.textContent?.trim() || '',
      title: fig.getAttribute('data-title')?.trim() || '',
    };
  });

  const showExif =
    params?.showExif !== false && host.getAttribute('data-psb-param-showexif') !== 'false';
  let x = 50;
  let y = 52;
  let zoomPct = 44; // 0..100 -> 1.5x..4.0x (44 => 2.6x)
  let locked = true;
  let swapped = false;

  const zoomFromPct = (pct) => 1.5 + (clamp(pct, 0, 100) / 100) * 2.5;

  const makeImg = (item, useBest) => {
    const img = mk('img', useBest ? 'se-tw-loupe-img' : '', {
      src: useBest ? item.bestSrc || item.src : item.src,
      alt: item.alt,
      draggable: 'false',
      loading: 'eager',
      decoding: 'async',
    });
    if (!useBest && item.srcset) img.setAttribute('srcset', item.srcset);
    if (!useBest && item.sizes) img.setAttribute('sizes', item.sizes);
    if (item.width) img.setAttribute('width', item.width);
    if (item.height) img.setAttribute('height', item.height);
    return img;
  };

  const shell = mk('div', 'se-tw-shell');
  const platesRow = mk('div', 'se-tw-plates');

  const createPlate = (idx) => {
    const plate = mk('div', 'se-tw-stage-plate', {
      tabindex: '0',
      role: 'group',
      'aria-label': tr(
        `第 ${idx + 1} 幅对照画面，点击或拖动选择同步放大坐标`,
        `第 ${idx + 1} 幅對照畫面，點擊或拖動選擇同步放大座標`,
        `Plate ${idx + 1}, click or drag to target synchronized loupe`,
        `対照画面 ${idx + 1}・クリックまたはドラッグで同期拡大位置を選択`,
      ),
    });
    const img = makeImg(items[idx], false);
    const tag = mk('span', 'se-tw-tag');
    const fov = mk('div', 'se-tw-fov', { 'aria-hidden': 'true' });
    const reticle = mk('div', 'se-tw-reticle', { 'aria-hidden': 'true' });
    const grip = mk('button', 'se-tw-reticle-grip', {
      type: 'button',
      'aria-label': tr(
        '拖动同步放大准星坐标',
        '拖動同步放大準星座標',
        'Drag synchronized loupe coordinate',
        'ドラッグして同期拡大座標を移動',
      ),
    });
    grip.textContent = '+';
    plate.append(img, tag, fov, reticle, grip);
    return { plate, img, tag, fov, reticle, grip };
  };

  const plateA = createPlate(0);
  const plateB = createPlate(1);
  platesRow.append(plateA.plate, plateB.plate);

  const bar = mk('div', 'se-tw-bar');
  const actions = mk('div', 'se-tw-actions', {
    role: 'group',
    'aria-label': tr(
      '同步检片控制',
      '同步檢片控制',
      'Synchronized loupe controls',
      '同期ルーペ操作',
    ),
  });
  const btnMinus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMinus.textContent = '-10%';
  const btnLock = mk('button', 'psb-mini-btn', { type: 'button' });
  const btnPlus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnPlus.textContent = '+10%';
  const btnSwap = mk('button', 'psb-mini-btn', { type: 'button' });
  btnSwap.textContent = tr('⇄ 对调', '⇄ 對調', '⇄ Swap', '⇄ 入替');
  const btnReset = mk('button', 'psb-mini-btn', { type: 'button' });
  btnReset.textContent = tr('重置', '重設', 'Reset', 'リセット');
  actions.append(btnMinus, btnLock, btnPlus, btnSwap, btnReset);

  const scrub = mk('label', 'se-tw-scrub');
  const range = mk('input', 'se-tw-range', {
    type: 'range',
    min: '0',
    max: '100',
    step: '1',
    value: String(zoomPct),
    role: 'slider',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': String(zoomPct),
    'aria-label': tr(
      '同步放大倍率比例',
      '同步放大倍率比例',
      'Synchronized magnification',
      '同期拡大倍率',
    ),
  });
  scrub.append(range);

  const readout = mk('span', 'se-tw-readout', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  const loupesRow = mk('div', 'se-tw-loupes');
  const createLoupe = (idx) => {
    const card = mk('figure', 'se-tw-loupe-card');
    const head = mk('figcaption', 'se-tw-loupe-head');
    const title = mk('span', '');
    const mag = mk('span', '');
    head.append(title, mag);
    const view = mk('div', 'se-tw-loupe-view');
    const img = makeImg(items[idx], true);
    const tick = mk('span', 'se-tw-loupe-tick', { 'aria-hidden': 'true' });
    view.append(img, tick);
    card.append(head, view);
    return { card, title, mag, view, img, tick };
  };
  const loupeA = createLoupe(0);
  const loupeB = createLoupe(1);
  loupesRow.append(loupeA.card, loupeB.card);

  const metaGrid = mk('div', 'se-tw-meta-grid');
  const makeMetaBox = (endAlign) => {
    const box = mk('div', endAlign ? 'se-tw-meta-item is-end' : 'se-tw-meta-item');
    const cEl = mk('span', 'se-counter');
    const capEl = mk('span', 'se-caption');
    const exEl = mk('span', 'se-exif');
    box.append(cEl, capEl, exEl);
    return { box, cEl, capEl, exEl };
  };
  const metaA = makeMetaBox(false);
  const metaB = makeMetaBox(true);
  metaGrid.append(metaA.box, metaB.box);

  shell.append(platesRow, bar, loupesRow, metaGrid);
  const headRow = host.querySelector('.se-tw-head');
  if (headRow) headRow.hidden = true;
  gridEl.replaceWith(shell);
  host.classList.add('is-enhanced');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const applyImg = (imgEl, item, bestOnly) => {
    imgEl.setAttribute('src', bestOnly ? item.bestSrc || item.src : item.src);
    imgEl.setAttribute('alt', item.alt);
    if (!bestOnly && item.srcset) imgEl.setAttribute('srcset', item.srcset);
    else imgEl.removeAttribute('srcset');
    if (!bestOnly && item.sizes) imgEl.setAttribute('sizes', item.sizes);
    else imgEl.removeAttribute('sizes');
  };
  const applyMeta = (boxObj, item) => {
    boxObj.cEl.textContent = item.counter;
    boxObj.capEl.textContent = item.caption;
    boxObj.exEl.textContent = item.exif;
  };

  const sync = () => {
    const pct = Math.round(clamp(zoomPct, 0, 100));
    const zoom = zoomFromPct(pct);
    const fx = clamp(x, 5, 95);
    const fy = clamp(y, 8, 92);

    const tx = clamp(50 - fx * zoom, 100 - 100 * zoom, 0);
    const ty = clamp(50 - fy * zoom, 100 - 100 * zoom, 0);
    const fovW = 100 / zoom;
    const fovH = 100 / zoom;
    const fovLeft = -tx / zoom;
    const fovTop = -ty / zoom;
    const tickX = clamp(fx * zoom + tx, 4, 96);
    const tickY = clamp(fy * zoom + ty, 4, 96);

    const itemA = swapped ? items[1] : items[0];
    const itemB = swapped ? items[0] : items[1];
    const lblA = swapped ? labelAfter : labelBefore;
    const lblB = swapped ? labelBefore : labelAfter;

    applyImg(plateA.img, itemA, false);
    applyImg(plateB.img, itemB, false);
    applyImg(loupeA.img, itemA, true);
    applyImg(loupeB.img, itemB, true);
    applyMeta(metaA, itemA);
    applyMeta(metaB, itemB);

    for (const pl of [plateA, plateB]) {
      pl.fov.style.left = `${fovLeft.toFixed(2)}%`;
      pl.fov.style.top = `${fovTop.toFixed(2)}%`;
      pl.fov.style.width = `${fovW.toFixed(2)}%`;
      pl.fov.style.height = `${fovH.toFixed(2)}%`;
      pl.reticle.style.left = `${fx.toFixed(1)}%`;
      pl.reticle.style.top = `${fy.toFixed(1)}%`;
      pl.grip.style.left = `${fx.toFixed(1)}%`;
      pl.grip.style.top = `${fy.toFixed(1)}%`;
    }

    for (const lp of [loupeA, loupeB]) {
      lp.img.style.transform = `translate(${tx.toFixed(2)}%, ${ty.toFixed(2)}%) scale(${zoom.toFixed(3)})`;
      lp.tick.style.insetInlineStart = `${tickX.toFixed(2)}%`;
      lp.tick.style.insetBlockStart = `${tickY.toFixed(2)}%`;
      lp.mag.textContent = `${zoom.toFixed(1)}×`;
    }

    const tA = lblA || itemA.caption || itemA.title;
    const tB = lblB || itemB.caption || itemB.title;
    plateA.tag.textContent = tA;
    plateB.tag.textContent = tB;
    plateA.tag.hidden = !showExif || !tA;
    plateB.tag.hidden = !showExif || !tB;
    loupeA.title.textContent = tA || tr('局部 A', '局部 A', 'LOUPE A', 'ルーペ A');
    loupeB.title.textContent = tB || tr('局部 B', '局部 B', 'LOUPE B', 'ルーペ B');

    const hasMeta =
      showExif &&
      Boolean(
        itemA.counter ||
        itemA.caption ||
        itemA.exif ||
        itemB.counter ||
        itemB.caption ||
        itemB.exif,
      );
    metaGrid.hidden = !hasMeta;

    range.value = String(pct);
    range.setAttribute('aria-valuenow', String(pct));
    readout.textContent = `${zoom.toFixed(1)}× · ${Math.round(fx)}%,${Math.round(fy)}%`;
    btnLock.textContent = locked
      ? tr('已锁定', '已鎖定', 'Locked', 'ロック中')
      : tr('随动', '隨動', 'Follow', '追従');
    btnLock.setAttribute('aria-pressed', String(locked));
    btnLock.setAttribute('data-pressed', String(locked));
    btnSwap.setAttribute('aria-pressed', String(swapped));
    btnSwap.setAttribute('data-pressed', String(swapped));
  };

  for (const pl of [plateA, plateB]) {
    let gripPid = null;
    let mouseDragging = false;

    const pointFromEvent = (e) => {
      const rect = pl.plate.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      x = clamp(((e.clientX - rect.left) / rect.width) * 100, 5, 95);
      y = clamp(((e.clientY - rect.top) / rect.height) * 100, 8, 92);
      sync();
    };

    pl.grip.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        e.stopPropagation();
        gripPid = e.pointerId;
        try {
          pl.grip.setPointerCapture(gripPid);
        } catch {
          /* pointer capture unsupported */
        }
        locked = true;
        pointFromEvent(e);
      },
      { signal },
    );
    pl.grip.addEventListener(
      'pointermove',
      (e) => {
        if (gripPid === null || e.pointerId !== gripPid) return;
        pointFromEvent(e);
      },
      { signal },
    );
    const endGrip = (e) => {
      if (gripPid === null || (e.pointerId !== undefined && e.pointerId !== gripPid)) return;
      try {
        if (pl.grip.hasPointerCapture?.(gripPid)) pl.grip.releasePointerCapture(gripPid);
      } catch {
        /* pointer capture unsupported */
      }
      gripPid = null;
    };
    pl.grip.addEventListener('pointerup', endGrip, { signal });
    pl.grip.addEventListener('pointercancel', endGrip, { signal });

    pl.plate.addEventListener(
      'pointerdown',
      (e) => {
        if (e.pointerType !== 'mouse' || e.button !== 0) return;
        mouseDragging = true;
        locked = true;
        pointFromEvent(e);
      },
      { signal },
    );
    pl.plate.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        if (mouseDragging || (!locked && !reducedMotion)) {
          pointFromEvent(e);
        }
      },
      { signal },
    );
    window.addEventListener(
      'pointerup',
      () => {
        mouseDragging = false;
      },
      { signal },
    );

    pl.grip.addEventListener(
      'keydown',
      (e) => {
        const step = e.shiftKey ? 8 : 3;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          x = clamp(x - step, 5, 95);
          locked = true;
          sync();
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          x = clamp(x + step, 5, 95);
          locked = true;
          sync();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          y = clamp(y - step, 8, 92);
          locked = true;
          sync();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          y = clamp(y + step, 8, 92);
          locked = true;
          sync();
        }
      },
      { signal },
    );
  }

  range.addEventListener(
    'keydown',
    (e) => {
      const step = e.shiftKey ? 10 : 5;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
        e.preventDefault();
        zoomPct = clamp(zoomPct - step, 0, 100);
        sync();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
        e.preventDefault();
        zoomPct = clamp(zoomPct + step, 0, 100);
        sync();
      } else if (e.key === 'Home') {
        e.preventDefault();
        zoomPct = 0;
        sync();
      } else if (e.key === 'End') {
        e.preventDefault();
        zoomPct = 100;
        sync();
      }
    },
    { signal },
  );
  range.addEventListener(
    'input',
    () => {
      zoomPct = clamp(Number(range.value), 0, 100);
      sync();
    },
    { signal },
  );

  btnMinus.addEventListener(
    'click',
    () => {
      zoomPct = clamp(zoomPct - 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnPlus.addEventListener(
    'click',
    () => {
      zoomPct = clamp(zoomPct + 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnLock.addEventListener(
    'click',
    () => {
      locked = !locked;
      sync();
    },
    { signal },
  );
  btnSwap.addEventListener(
    'click',
    () => {
      swapped = !swapped;
      sync();
    },
    { signal },
  );
  btnReset.addEventListener(
    'click',
    () => {
      x = 50;
      y = 52;
      zoomPct = 44;
      locked = true;
      swapped = false;
      sync();
    },
    { signal },
  );

  sync();
}
