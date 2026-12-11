export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-cmp-fslice');
  const stageEl = root.querySelector('.se-cfs-stage');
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
  const clamp = (n, min, max) => (Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);

  const labelBefore = root.querySelector('.se-cfs-before')?.textContent?.trim() || '';
  const labelAfter = root.querySelector('.se-cfs-after')?.textContent?.trim() || '';
  const figures = [...stageEl.querySelectorAll('.se-cfs-layer')];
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
  const defaultWidth =
    params?.sliceWidth === 'band' || host.getAttribute('data-psb-param-slicewidth') === 'band'
      ? 28
      : 18;
  let width = defaultWidth;
  let axis = 'vertical';
  let pos = 50;
  let swapped = false;

  const computeSlice = () => {
    const half = width / 2;
    const center = clamp(pos, half, 100 - half);
    const startPct = Math.max(0, center - half);
    const endPct = Math.max(0, 100 - (center + half));
    const spanEnd = Math.min(100, center + half);
    const isHoriz = axis === 'horizontal';
    return {
      isHoriz,
      half,
      center,
      startPct,
      endPct,
      spanEnd,
      clipPath: isHoriz
        ? `inset(${startPct.toFixed(2)}% 0 ${endPct.toFixed(2)}% 0)`
        : `inset(0 ${endPct.toFixed(2)}% 0 ${startPct.toFixed(2)}%)`,
      frameInset: isHoriz
        ? `${startPct.toFixed(2)}% 0 ${endPct.toFixed(2)}% 0`
        : `0 ${endPct.toFixed(2)}% 0 ${startPct.toFixed(2)}%`,
    };
  };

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

  const shell = mk('div', 'se-cfs-shell');
  const newStage = mk('div', 'se-cfs-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '游动光带切片对比舞台',
      '遊動光帶切片對比舞台',
      'Gliding optical ribbon compare stage',
      '可動光帯スライス比較ステージ',
    ),
  });

  const basePane = mk('div', 'se-cfs-pane is-base');
  const baseImg = makeImg(items[0]);
  basePane.append(baseImg);

  const slicePane = mk('div', 'se-cfs-pane is-slice');
  const sliceImg = makeImg(items[1]);
  slicePane.append(sliceImg);

  const baseTag = mk('span', 'se-cfs-pill se-cfs-base-tag');
  const frame = mk('div', 'se-cfs-frame');
  for (const cls of ['is-tl', 'is-tr', 'is-bl', 'is-br']) {
    frame.append(mk('span', `se-cfs-tick ${cls}`, { 'aria-hidden': 'true' }));
  }
  const ribbonTag = mk('span', 'se-cfs-pill se-cfs-ribbon-tag');
  const grip = mk('button', 'se-cfs-grip', {
    type: 'button',
    'aria-label': tr(
      '拖动平移切片光带',
      '拖動平移切片光帶',
      'Drag to glide optical ribbon',
      'ドラッグして光帯を移動',
    ),
  });
  frame.append(ribbonTag, grip);
  newStage.append(basePane, slicePane, baseTag, frame);

  const bar = mk('div', 'se-cfs-bar');
  const actions = mk('div', 'se-cfs-actions', {
    role: 'group',
    'aria-label': tr('光带切片控制', '光帶切片控制', 'Optical ribbon controls', '光帯スライス操作'),
  });
  const btnMinus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMinus.textContent = '-10%';
  const btnMid = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMid.textContent = '50%';
  const btnPlus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnPlus.textContent = '+10%';
  const btnAxis = mk('button', 'psb-mini-btn', { type: 'button' });
  const btnSwap = mk('button', 'psb-mini-btn', { type: 'button' });
  btnSwap.textContent = tr('⇄ 对调', '⇄ 對調', '⇄ Swap', '⇄ 入替');
  const btnReset = mk('button', 'psb-mini-btn', { type: 'button' });
  btnReset.textContent = tr('重置', '重設', 'Reset', 'リセット');
  actions.append(btnMinus, btnMid, btnPlus, btnAxis, btnSwap, btnReset);

  const scrub = mk('label', 'se-cfs-scrub');
  const range = mk('input', 'se-cfs-range', {
    type: 'range',
    min: '0',
    max: '100',
    step: '1',
    value: '50',
    role: 'slider',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': '50',
    'aria-label': tr(
      '滑动光学切片带位置',
      '滑動光學切片帶位置',
      'Slide optical ribbon position',
      '光帯スライス位置',
    ),
  });
  scrub.append(range);

  const readout = mk('span', 'se-cfs-readout', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  const metaGrid = mk('div', 'se-cfs-meta-grid');
  const makeMetaBox = (endAlign) => {
    const box = mk('div', endAlign ? 'se-cfs-meta-item is-end' : 'se-cfs-meta-item');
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
  const labelsRow = host.querySelector('.se-cfs-labels');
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
    const slice = computeSlice();
    const baseItem = swapped ? items[1] : items[0];
    const sliceItem = swapped ? items[0] : items[1];
    const bLabel = swapped ? labelAfter : labelBefore;
    const sLabel = swapped ? labelBefore : labelAfter;

    applyImg(baseImg, baseItem);
    applyImg(sliceImg, sliceItem);
    applyMeta(metaA, baseItem);
    applyMeta(metaB, sliceItem);

    slicePane.style.clipPath = slice.clipPath;
    frame.setAttribute('data-fs-axis', axis);
    frame.style.inset = slice.frameInset;
    grip.textContent = slice.isHoriz ? `▲ ${width}% ▼` : `◀ ${width}% ▶`;

    const bText = bLabel || baseItem.caption || baseItem.title;
    const sText = sLabel || sliceItem.caption || sliceItem.title;
    baseTag.textContent = bText;
    ribbonTag.textContent = sText;
    baseTag.classList.toggle('is-br', !slice.isHoriz && slice.startPct < 24);
    baseTag.hidden = !showMeta || !bText;
    ribbonTag.hidden = !showMeta || !sText;

    const hasMeta =
      showMeta &&
      Boolean(
        baseItem.counter ||
        baseItem.caption ||
        baseItem.exif ||
        sliceItem.counter ||
        sliceItem.caption ||
        sliceItem.exif,
      );
    metaGrid.hidden = !hasMeta;

    const cPct = Math.round(slice.center);
    range.value = String(cPct);
    range.setAttribute('aria-valuenow', String(cPct));
    readout.textContent = `${Math.round(slice.startPct)}%–${Math.round(slice.spanEnd)}%`;
    btnMid.setAttribute('aria-pressed', String(Math.abs(cPct - 50) <= 2));
    btnMid.setAttribute('data-pressed', String(Math.abs(cPct - 50) <= 2));
    btnAxis.textContent = slice.isHoriz
      ? tr('横向', '橫向', 'Horiz', '横方向')
      : tr('竖向', '直向', 'Vert', '縦方向');
    btnAxis.setAttribute('aria-pressed', String(slice.isHoriz));
    btnAxis.setAttribute('data-pressed', String(slice.isHoriz));
    btnSwap.setAttribute('aria-pressed', String(swapped));
    btnSwap.setAttribute('data-pressed', String(swapped));
  };

  const setFromClient = (clientX, clientY) => {
    const rect = newStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const frac =
      axis === 'horizontal'
        ? clamp((clientY - rect.top) / rect.height, 0, 1)
        : clamp((clientX - rect.left) / rect.width, 0, 1);
    const half = width / 2;
    pos = Math.round(clamp(frac * 100, half, 100 - half));
    sync();
  };

  let gripPid = null;
  let stageDragging = false;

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
      setFromClient(e.clientX, e.clientY);
    },
    { signal },
  );
  grip.addEventListener(
    'pointermove',
    (e) => {
      if (gripPid === null || e.pointerId !== gripPid) return;
      setFromClient(e.clientX, e.clientY);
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
      stageDragging = true;
      setFromClient(e.clientX, e.clientY);
    },
    { signal },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!stageDragging) return;
      setFromClient(e.clientX, e.clientY);
    },
    { signal },
  );
  window.addEventListener(
    'pointerup',
    () => {
      stageDragging = false;
    },
    { signal },
  );

  const onKey = (e) => {
    const slice = computeSlice();
    const step = e.shiftKey ? 10 : 4;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      pos = clamp(Math.round(slice.center) - step, slice.half, 100 - slice.half);
      sync();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      pos = clamp(Math.round(slice.center) + step, slice.half, 100 - slice.half);
      sync();
    } else if (e.key === 'Home') {
      e.preventDefault();
      pos = slice.half;
      sync();
    } else if (e.key === 'End') {
      e.preventDefault();
      pos = 100 - slice.half;
      sync();
    }
  };
  grip.addEventListener('keydown', onKey, { signal });
  range.addEventListener('keydown', onKey, { signal });

  range.addEventListener(
    'input',
    () => {
      const half = width / 2;
      pos = clamp(Number(range.value), half, 100 - half);
      sync();
    },
    { signal },
  );
  btnMinus.addEventListener(
    'click',
    () => {
      const half = width / 2;
      pos = clamp(pos - 10, half, 100 - half);
      sync();
    },
    { signal },
  );
  btnMid.addEventListener(
    'click',
    () => {
      pos = 50;
      sync();
    },
    { signal },
  );
  btnPlus.addEventListener(
    'click',
    () => {
      const half = width / 2;
      pos = clamp(pos + 10, half, 100 - half);
      sync();
    },
    { signal },
  );
  btnAxis.addEventListener(
    'click',
    () => {
      axis = axis === 'horizontal' ? 'vertical' : 'horizontal';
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
      pos = 50;
      axis = 'vertical';
      swapped = false;
      width = defaultWidth;
      sync();
    },
    { signal },
  );

  sync();
}
