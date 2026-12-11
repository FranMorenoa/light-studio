export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-cmp-loupe');
  const stageEl = root.querySelector('.se-cl-stage');
  if (!host || !stageEl) return;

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
  const setProp = (el, name, val) => {
    if (!el) return;
    el.style.setProperty(name, val);
    if (inst && name.startsWith('--') && !name.startsWith('--psb-')) {
      el.style.setProperty(`--${inst}-${name.slice(2)}`, val);
    }
  };
  const clamp = (n, min, max) => (Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);

  const labelBefore = root.querySelector('.se-cl-before')?.textContent?.trim() || '';
  const labelAfter = root.querySelector('.se-cl-after')?.textContent?.trim() || '';
  const figures = [...stageEl.querySelectorAll('.se-cl-layer')];
  if (figures.length < 2) return;

  const items = figures.map((fig) => {
    const img = fig.querySelector('img');
    return {
      src: img?.getAttribute('src') || '',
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

  const showMeta =
    params?.showMeta !== false && host.getAttribute('data-psb-param-showmeta') !== 'false';
  const defaultPct =
    params?.apertureSize === 'wide' || host.getAttribute('data-psb-param-aperturesize') === 'wide'
      ? 60
      : 38;
  let pct = defaultPct;
  let cx = 50;
  let cy = 50;
  let pinned = true;
  let swapped = false;

  const makeImg = (item) => {
    const img = mk('img', '', {
      src: item.src,
      alt: item.alt,
      draggable: 'false',
      loading: 'eager',
      decoding: 'async',
    });
    if (item.srcset) img.setAttribute('srcset', item.srcset);
    if (item.sizes) img.setAttribute('sizes', item.sizes);
    if (item.width) img.setAttribute('width', item.width);
    if (item.height) img.setAttribute('height', item.height);
    return img;
  };

  const shell = mk('div', 'se-cl-shell');
  const newStage = mk('div', 'se-cl-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '时空透视检片镜舞台',
      '時空透視檢片鏡舞台',
      'Temporal aperture loupe stage',
      '透視ルーペ比較ステージ',
    ),
  });

  const basePane = mk('div', 'se-cl-pane is-base');
  const baseImg = makeImg(items[0]);
  basePane.append(baseImg);

  const revealPane = mk('div', 'se-cl-pane is-reveal');
  const topImg = makeImg(items[1]);
  revealPane.append(topImg);

  const ring = mk('div', 'se-cl-ring', { 'aria-hidden': 'true' });
  const ringTag = mk('span', 'se-cl-ring-tag');
  ring.append(ringTag);

  const grip = mk('button', 'se-cl-grip', {
    type: 'button',
    'aria-label': tr(
      '拖动移动检片镜位置',
      '拖動移動檢片鏡位置',
      'Drag to move loupe aperture',
      'ドラッグしてルーペ位置を移動',
    ),
  });
  grip.textContent = '⌖';

  const baseTag = mk('span', 'se-cl-tag');
  newStage.append(basePane, revealPane, ring, grip, baseTag);

  const bar = mk('div', 'se-cl-bar');
  const actions = mk('div', 'se-cl-actions', {
    role: 'group',
    'aria-label': tr('检片镜控制按钮', '檢片鏡控制按鈕', 'Aperture controls', 'ルーペ操作'),
  });
  const btnMinus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMinus.textContent = '-10%';
  const btnPin = mk('button', 'psb-mini-btn', { type: 'button' });
  const btnPlus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnPlus.textContent = '+10%';
  const btnSwap = mk('button', 'psb-mini-btn', { type: 'button' });
  btnSwap.textContent = tr('⇄ 对调', '⇄ 對調', '⇄ Swap', '⇄ 入替');
  const btnReset = mk('button', 'psb-mini-btn', { type: 'button' });
  btnReset.textContent = tr('重置', '重設', 'Reset', 'リセット');
  actions.append(btnMinus, btnPin, btnPlus, btnSwap, btnReset);

  const scrub = mk('label', 'se-cl-scrub');
  const range = mk('input', 'se-cl-range', {
    type: 'range',
    min: '0',
    max: '100',
    step: '1',
    value: String(defaultPct),
    role: 'slider',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': String(defaultPct),
    'aria-label': tr('检片镜孔径比例', '檢片鏡孔徑比例', 'Loupe aperture size', 'ルーペ口径サイズ'),
  });
  scrub.append(range);

  const readout = mk('span', 'se-cl-readout', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  const metaGrid = mk('div', 'se-cl-meta-grid');
  const makeMetaBox = (endAlign) => {
    const box = mk('div', endAlign ? 'se-cl-meta-item is-end' : 'se-cl-meta-item');
    const cEl = mk('span', 'se-counter');
    const capEl = mk('span', 'se-caption');
    const exEl = mk('span', 'se-exif');
    box.append(cEl, capEl, exEl);
    return { box, cEl, capEl, exEl };
  };
  const metaA = makeMetaBox(false);
  const metaB = makeMetaBox(true);
  metaGrid.append(metaA.box, metaB.box);

  shell.append(newStage, bar, metaGrid);
  const labelsRow = host.querySelector('.se-cl-labels');
  if (labelsRow) labelsRow.hidden = true;
  stageEl.replaceWith(shell);
  host.classList.add('is-enhanced');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const applyImg = (imgEl, item) => {
    imgEl.setAttribute('src', item.src);
    imgEl.setAttribute('alt', item.alt);
    if (item.srcset) imgEl.setAttribute('srcset', item.srcset);
    else imgEl.removeAttribute('srcset');
    if (item.sizes) imgEl.setAttribute('sizes', item.sizes);
    else imgEl.removeAttribute('sizes');
  };
  const applyMeta = (boxObj, item) => {
    boxObj.cEl.textContent = item.counter;
    boxObj.capEl.textContent = item.caption;
    boxObj.exEl.textContent = item.exif;
  };

  const sync = () => {
    const p = Math.round(clamp(pct, 0, 100));
    const baseItem = swapped ? items[1] : items[0];
    const topItem = swapped ? items[0] : items[1];
    const bLabel = swapped ? labelAfter : labelBefore;
    const tLabel = swapped ? labelBefore : labelAfter;

    applyImg(baseImg, baseItem);
    applyImg(topImg, topItem);
    applyMeta(metaA, baseItem);
    applyMeta(metaB, topItem);

    const w = newStage.clientWidth || 960;
    const h = newStage.clientHeight || 540;
    const maxR = Math.hypot(w, h) * 0.65;
    const rPx =
      p <= 0 ? 0 : p >= 100 ? maxR : Math.max(24, Math.min(w, h) * (0.08 + (p / 100) * 0.45));

    setProp(newStage, '--cl-cx', `${cx.toFixed(1)}%`);
    setProp(newStage, '--cl-cy', `${cy.toFixed(1)}%`);
    setProp(newStage, '--cl-r', `${rPx.toFixed(1)}px`);
    revealPane.style.clipPath = `circle(${rPx.toFixed(1)}px at ${cx.toFixed(1)}% ${cy.toFixed(1)}%)`;

    const showRing = p > 0 && p < 100;
    ring.hidden = !showRing;
    ring.style.insetInlineStart = `${cx.toFixed(1)}%`;
    ring.style.insetBlockStart = `${cy.toFixed(1)}%`;
    ring.style.inlineSize = `${(rPx * 2).toFixed(1)}px`;
    ring.style.blockSize = `${(rPx * 2).toFixed(1)}px`;

    grip.hidden = !showRing;
    const gx = clamp(cx + (rPx / w) * 100, 6, 94);
    grip.style.left = `${gx.toFixed(1)}%`;
    grip.style.top = `${cy.toFixed(1)}%`;

    const bText = bLabel || baseItem.caption || baseItem.title;
    const tText = tLabel || topItem.caption || topItem.title;
    baseTag.textContent = bText;
    baseTag.hidden = !showMeta || !bText;
    ringTag.textContent = tText;
    ringTag.hidden = !showMeta || !tText;

    const hasMeta =
      showMeta &&
      Boolean(
        baseItem.counter ||
        baseItem.caption ||
        baseItem.exif ||
        topItem.counter ||
        topItem.caption ||
        topItem.exif,
      );
    metaGrid.hidden = !hasMeta;

    range.value = String(p);
    range.setAttribute('aria-valuenow', String(p));
    readout.textContent = `X ${Math.round(cx)}% · Y ${Math.round(cy)}% · ${p}%`;
    btnPin.textContent = pinned
      ? tr('已定格', '已定格', 'Pinned', '固定中')
      : tr('随动', '隨動', 'Live', '連動');
    btnPin.setAttribute('aria-pressed', String(pinned));
    btnPin.setAttribute('data-pressed', String(pinned));
    btnSwap.setAttribute('aria-pressed', String(swapped));
    btnSwap.setAttribute('data-pressed', String(swapped));
  };

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(sync);
    ro.observe(newStage);
    signal?.addEventListener('abort', () => ro.disconnect(), { once: true });
  }

  const moveCenter = (clientX, clientY) => {
    const rect = newStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    cx = clamp(((clientX - rect.left) / rect.width) * 100, 6, 94);
    cy = clamp(((clientY - rect.top) / rect.height) * 100, 8, 92);
    sync();
  };

  let gripPid = null;
  let stageDownPt = null;
  let stageDragged = false;

  grip.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      e.stopPropagation();
      gripPid = e.pointerId;
      try {
        grip.setPointerCapture(gripPid);
      } catch {
        /* pointer capture unsupported */
      }
    },
    { signal },
  );
  grip.addEventListener(
    'pointermove',
    (e) => {
      if (gripPid === null || e.pointerId !== gripPid) return;
      moveCenter(e.clientX, e.clientY);
    },
    { signal },
  );
  const endGrip = (e) => {
    if (gripPid === null || (e.pointerId !== undefined && e.pointerId !== gripPid)) return;
    try {
      if (grip.hasPointerCapture?.(gripPid)) grip.releasePointerCapture(gripPid);
    } catch {
      /* pointer capture unsupported */
    }
    gripPid = null;
  };
  grip.addEventListener('pointerup', endGrip, { signal });
  grip.addEventListener('pointercancel', endGrip, { signal });

  newStage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      stageDownPt = { x: e.clientX, y: e.clientY };
      stageDragged = false;
    },
    { signal },
  );
  newStage.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      if (stageDownPt) {
        if (Math.hypot(e.clientX - stageDownPt.x, e.clientY - stageDownPt.y) > 4) {
          stageDragged = true;
        }
        moveCenter(e.clientX, e.clientY);
      } else if (!pinned && !reducedMotion) {
        moveCenter(e.clientX, e.clientY);
      }
    },
    { signal },
  );
  window.addEventListener(
    'pointerup',
    (e) => {
      if (!stageDownPt) return;
      const wasDrag = stageDragged;
      stageDownPt = null;
      stageDragged = false;
      if (!wasDrag) {
        moveCenter(e.clientX, e.clientY);
        pinned = !pinned;
        sync();
      }
    },
    { signal },
  );

  const onKey = (e) => {
    const step = e.shiftKey ? 10 : 5;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      pct = clamp(pct - step, 0, 100);
      sync();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      pct = clamp(pct + step, 0, 100);
      sync();
    } else if (e.key === 'Home') {
      e.preventDefault();
      pct = 0;
      sync();
    } else if (e.key === 'End') {
      e.preventDefault();
      pct = 100;
      sync();
    }
  };
  grip.addEventListener('keydown', onKey, { signal });
  range.addEventListener('keydown', onKey, { signal });

  range.addEventListener(
    'input',
    () => {
      pct = clamp(Number(range.value), 0, 100);
      sync();
    },
    { signal },
  );
  btnMinus.addEventListener(
    'click',
    () => {
      pct = clamp(pct - 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnPlus.addEventListener(
    'click',
    () => {
      pct = clamp(pct + 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnPin.addEventListener(
    'click',
    () => {
      pinned = !pinned;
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
      pct = defaultPct;
      cx = 50;
      cy = 50;
      pinned = true;
      swapped = false;
      sync();
    },
    { signal },
  );

  sync();
}
