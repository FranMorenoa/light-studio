export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-cmp-iris');
  const stageEl = root.querySelector('.se-cir-stage');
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
  const SVG_NS = ['http:', '', 'www.w3.org', '2000', 'svg'].join('/');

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
  const mkSvg = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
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

  const labelBefore = root.querySelector('.se-cir-before')?.textContent?.trim() || '';
  const labelAfter = root.querySelector('.se-cir-after')?.textContent?.trim() || '';
  const figures = [...stageEl.querySelectorAll('.se-cir-layer')];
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
  const defaultMode =
    params?.irisMode === 'crossfade' || host.getAttribute('data-psb-param-irismode') === 'crossfade'
      ? 'fade'
      : 'iris';
  let mode = defaultMode;
  let mix = 50;
  let cx = 50;
  let cy = 50;
  let swapped = false;

  const computeMetrics = (rev, xPct, yPct, w, h) => {
    const safeW = Math.max(100, Number(w) || 960);
    const safeH = Math.max(56, Number(h) || 540);
    const cxPx = (clamp(xPct, 8, 92) / 100) * safeW;
    const cyPx = (clamp(yPct, 12, 88) / 100) * safeH;
    const maxCorner = Math.hypot(Math.max(cxPx, safeW - cxPx), Math.max(cyPx, safeH - cyPx));
    const rMin = Math.max(18, 0.14 * safeH);
    const rMid = Math.max(rMin + 10, 0.39 * safeH);
    const rMax = Math.max(rMid + 14, maxCorner);

    let rPx;
    if (rev <= 0) rPx = 0;
    else if (rev >= 100) rPx = rMax + 8;
    else if (rev <= 50) rPx = rMin + ((rev - 1) / 49) * (rMid - rMin);
    else rPx = rMid + ((rev - 50) / 49) * (rMax - rMid);

    const pad = Math.min(24, safeH * 0.12);
    const candAngles = [
      0,
      Math.PI,
      Math.PI / 6,
      -Math.PI / 6,
      Math.PI / 4,
      -Math.PI / 4,
      (5 * Math.PI) / 6,
      (-5 * Math.PI) / 6,
      Math.PI / 2,
      -Math.PI / 2,
    ];
    for (let deg = 0; deg < 360; deg += 15) candAngles.push((deg * Math.PI) / 180);

    let gripX = cxPx + rPx;
    let gripY = cyPx;
    let gripVisible = rev > 0 && rev < 100;
    if (gripVisible) {
      let found = false;
      for (const a of candAngles) {
        const tx = cxPx + Math.cos(a) * rPx;
        const ty = cyPx + Math.sin(a) * rPx;
        if (tx >= pad && tx <= safeW - pad && ty >= pad && ty <= safeH - pad) {
          gripX = tx;
          gripY = ty;
          found = true;
          break;
        }
      }
      if (!found) gripVisible = false;
    }
    return { cxPx, cyPx, rPx, rMin, rMid, rMax, gripX, gripY, gripVisible, safeW, safeH };
  };

  const revFromDist = (dist, m) => {
    if (dist <= m.rMin * 0.48) return 0;
    if (dist <= m.rMin) return 1;
    if (dist <= m.rMid) return Math.round(1 + ((dist - m.rMin) / (m.rMid - m.rMin)) * 49);
    if (dist < m.rMax) return Math.round(50 + ((dist - m.rMid) / (m.rMax - m.rMid)) * 49);
    return 100;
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

  const buildTicksSvg = () => {
    const svg = mkSvg('svg', {
      class: 'se-cir-ticks',
      viewBox: '-116 -116 232 232',
      'aria-hidden': 'true',
    });
    svg.append(
      mkSvg('circle', {
        cx: '0',
        cy: '0',
        r: '103.5',
        fill: 'none',
        stroke: 'rgba(255,255,255,0.28)',
        'stroke-width': '0.65',
        'stroke-dasharray': '2 3.5',
      }),
    );
    for (let deg = 0; deg < 360; deg += 15) {
      const rad = (deg * Math.PI) / 180;
      const major = deg % 45 === 0;
      const r1 = 101;
      const r2 = major ? 109.5 : 105.5;
      svg.append(
        mkSvg('line', {
          x1: (Math.cos(rad) * r1).toFixed(2),
          y1: (Math.sin(rad) * r1).toFixed(2),
          x2: (Math.cos(rad) * r2).toFixed(2),
          y2: (Math.sin(rad) * r2).toFixed(2),
          stroke: `rgba(255,255,255,${major ? '0.95' : '0.72'})`,
          'stroke-width': major ? '1.6' : '1.0',
          'stroke-linecap': 'round',
        }),
      );
    }
    return svg;
  };

  const shell = mk('div', 'se-cir-shell');
  const newStage = mk('div', 'se-cir-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '同心光圈四季溶镜舞台',
      '同心光圈四季溶鏡舞台',
      'Concentric iris and crossfade stage',
      '同心円アイリス・クロスフェードステージ',
    ),
  });

  const basePane = mk('div', 'se-cir-pane is-base');
  const baseImg = makeImg(items[0]);
  basePane.append(baseImg);

  const revealPane = mk('div', 'se-cir-pane is-reveal');
  const topImg = makeImg(items[1]);
  revealPane.append(topImg);

  const reticle = mk('div', 'se-cir-reticle', { 'aria-hidden': 'true' });
  reticle.append(buildTicksSvg(), mk('span', 'se-cir-dot'));

  const grip = mk('button', 'se-cir-grip', {
    type: 'button',
    'aria-label': tr(
      '拖拽缩放同心光圈半径',
      '拖曳縮放同心光圈半徑',
      'Drag to resize iris radius',
      'ドラッグして同心円アイリス半径を調整',
    ),
  });
  grip.textContent = '↔';

  const tlTag = mk('span', 'se-cir-tag is-tl');
  const brTag = mk('span', 'se-cir-tag is-br');
  newStage.append(basePane, revealPane, reticle, grip, tlTag, brTag);

  const bar = mk('div', 'se-cir-bar');
  const actions = mk('div', 'se-cir-actions', {
    role: 'group',
    'aria-label': tr('光圈溶镜控制', '光圈溶鏡控制', 'Iris controls', 'アイリス操作'),
  });
  const btnMinus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMinus.textContent = '-10%';
  const btnMid = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMid.textContent = '50%';
  const btnPlus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnPlus.textContent = '+10%';
  const btnMode = mk('button', 'psb-mini-btn', { type: 'button' });
  const btnSwap = mk('button', 'psb-mini-btn', { type: 'button' });
  btnSwap.textContent = tr('⇄ 对调', '⇄ 對調', '⇄ Swap', '⇄ 入替');
  const btnReset = mk('button', 'psb-mini-btn', { type: 'button' });
  btnReset.textContent = tr('重置', '重設', 'Reset', 'リセット');
  actions.append(btnMinus, btnMid, btnPlus, btnMode, btnSwap, btnReset);

  const scrub = mk('label', 'se-cir-scrub');
  const range = mk('input', 'se-cir-range', {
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
      '控制光圈大小或溶隐比例',
      '控制光圈大小或溶隱比例',
      'Control iris radius or crossfade mix',
      'アイリス半径・フェード比率',
    ),
  });
  scrub.append(range);

  const readout = mk('span', 'se-cir-readout', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  const metaGrid = mk('div', 'se-cir-meta-grid');
  const makeMetaBox = (endAlign) => {
    const box = mk('div', endAlign ? 'se-cir-meta-item is-end' : 'se-cir-meta-item');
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
  const labelsRow = host.querySelector('.se-cir-labels');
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
    const p = Math.round(clamp(mix, 0, 100));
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
    const m = computeMetrics(p, cx, cy, w, h);

    setProp(newStage, '--cir-cx', `${cx.toFixed(1)}%`);
    setProp(newStage, '--cir-cy', `${cy.toFixed(1)}%`);
    setProp(newStage, '--cir-r', `${m.rPx.toFixed(1)}px`);

    if (mode === 'iris') {
      revealPane.style.clipPath = `circle(${m.rPx.toFixed(1)}px at ${cx.toFixed(1)}% ${cy.toFixed(1)}%)`;
      revealPane.style.opacity = '1';
      reticle.hidden = p <= 0 || p >= 100;
      grip.hidden = !m.gripVisible;
      grip.style.left = `${((m.gripX / m.safeW) * 100).toFixed(2)}%`;
      grip.style.top = `${((m.gripY / m.safeH) * 100).toFixed(2)}%`;
    } else {
      revealPane.style.clipPath = 'none';
      revealPane.style.opacity = (p / 100).toFixed(3);
      reticle.hidden = true;
      grip.hidden = true;
    }

    const bText = bLabel || baseItem.caption || baseItem.title;
    const tText = tLabel || topItem.caption || topItem.title;
    tlTag.textContent = bText;
    brTag.textContent = tText;
    tlTag.hidden = !showMeta || !bText;
    brTag.hidden = !showMeta || !tText;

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
    readout.textContent = `${100 - p}% · ${p}%`;
    btnMid.setAttribute('aria-pressed', String(p === 50));
    btnMid.setAttribute('data-pressed', String(p === 50));
    btnMode.textContent =
      mode === 'iris'
        ? tr('溶隐', '溶隱', 'Fade', 'フェード')
        : tr('光圈', '光圈', 'Iris', 'アイリス');
    btnMode.setAttribute('aria-pressed', String(mode === 'fade'));
    btnMode.setAttribute('data-pressed', String(mode === 'fade'));
    btnSwap.setAttribute('aria-pressed', String(swapped));
    btnSwap.setAttribute('data-pressed', String(swapped));
  };

  if (typeof ResizeObserver === 'function') {
    const ro = new ResizeObserver(sync);
    ro.observe(newStage);
    signal?.addEventListener('abort', () => ro.disconnect(), { once: true });
  }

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
    },
    { signal },
  );
  grip.addEventListener(
    'pointermove',
    (e) => {
      if (gripPid === null || e.pointerId !== gripPid) return;
      const rect = newStage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const m = computeMetrics(mix, cx, cy, rect.width, rect.height);
      const dist = Math.hypot(e.clientX - rect.left - m.cxPx, e.clientY - rect.top - m.cyPx);
      mix = clamp(revFromDist(dist, m), 0, 100);
      sync();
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

  const moveStage = (clientX, clientY) => {
    const rect = newStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    if (mode === 'fade') {
      mix = Math.round(clamp(((clientX - rect.left) / rect.width) * 100, 0, 100));
    } else {
      cx = clamp(((clientX - rect.left) / rect.width) * 100, 8, 92);
      cy = clamp(((clientY - rect.top) / rect.height) * 100, 12, 88);
      if (mix <= 2 || mix >= 98) mix = 50;
    }
    sync();
  };

  newStage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      stageDragging = true;
      moveStage(e.clientX, e.clientY);
    },
    { signal },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!stageDragging) return;
      moveStage(e.clientX, e.clientY);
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
  newStage.addEventListener(
    'dblclick',
    () => {
      if (mode === 'iris') {
        cx = 50;
        cy = 50;
        if (mix <= 2 || mix >= 98) mix = 50;
        sync();
      }
    },
    { signal },
  );

  const onKey = (e) => {
    const step = e.shiftKey ? 10 : 5;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      mix = clamp(mix - step, 0, 100);
      sync();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      mix = clamp(mix + step, 0, 100);
      sync();
    } else if (e.key === 'Home') {
      e.preventDefault();
      mix = 0;
      sync();
    } else if (e.key === 'End') {
      e.preventDefault();
      mix = 100;
      sync();
    }
  };
  grip.addEventListener('keydown', onKey, { signal });
  range.addEventListener('keydown', onKey, { signal });

  range.addEventListener(
    'input',
    () => {
      mix = clamp(Number(range.value), 0, 100);
      sync();
    },
    { signal },
  );
  btnMinus.addEventListener(
    'click',
    () => {
      mix = clamp(mix - 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnMid.addEventListener(
    'click',
    () => {
      mix = 50;
      cx = 50;
      cy = 50;
      sync();
    },
    { signal },
  );
  btnPlus.addEventListener(
    'click',
    () => {
      mix = clamp(mix + 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnMode.addEventListener(
    'click',
    () => {
      mode = mode === 'iris' ? 'fade' : 'iris';
      if (mode === 'iris' && (mix <= 2 || mix >= 98)) mix = 50;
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
      mix = 50;
      cx = 50;
      cy = 50;
      swapped = false;
      mode = defaultMode;
      sync();
    },
    { signal },
  );

  sync();
}
