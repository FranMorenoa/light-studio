export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-cmp-dwipe');
  const stageEl = root.querySelector('.se-cdw-stage');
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
  const clamp = (n, min, max) => (Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);

  const labelBefore = root.querySelector('.se-cdw-before')?.textContent?.trim() || '';
  const labelAfter = root.querySelector('.se-cdw-after')?.textContent?.trim() || '';
  const figures = [...stageEl.querySelectorAll('.se-cdw-layer')];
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
  const defaultSlope =
    params?.wipeSlope === 'steep' || host.getAttribute('data-psb-param-wipeslope') === 'steep'
      ? 'steep'
      : 'classic';
  let slope = defaultSlope;
  let pos = 50;
  let swapped = false;

  const getAngle = () => (slope === 'steep' ? 62 : 45);
  const getDelta = (angleDeg) => 9 / (16 * Math.tan((angleDeg * Math.PI) / 180));

  const computeCut = (rawPos, angleDeg) => {
    const p = clamp(rawPos, 0, 100);
    const delta = getDelta(angleDeg);
    const u = p / 100;
    const x0 = -delta / 2 + u * (1 + delta);
    const fn = (x, y) => x - x0 - (0.5 - y) * delta;
    const box = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    const poly = [];
    for (let i = 0; i < 4; i += 1) {
      const a = box[i];
      const b = box[(i + 1) % 4];
      const fa = fn(a[0], a[1]);
      const fb = fn(b[0], b[1]);
      const aIn = fa <= 1e-9;
      const bIn = fb <= 1e-9;
      if (aIn && bIn) {
        poly.push(b);
      } else if (aIn && !bIn) {
        const t = fa / (fa - fb);
        poly.push([clamp(a[0] + t * (b[0] - a[0]), 0, 1), clamp(a[1] + t * (b[1] - a[1]), 0, 1)]);
      } else if (!aIn && bIn) {
        const t = fa / (fa - fb);
        poly.push([clamp(a[0] + t * (b[0] - a[0]), 0, 1), clamp(a[1] + t * (b[1] - a[1]), 0, 1)]);
        poly.push(b);
      }
    }
    let area = 0;
    for (let i = 0; i < poly.length; i += 1) {
      const [x1, y1] = poly[i];
      const [x2, y2] = poly[(i + 1) % poly.length];
      area += x1 * y2 - x2 * y1;
    }
    area = clamp(Math.abs(area) * 0.5, 0, 1);

    let clipPath;
    if (poly.length < 3 || area <= 0.0005) {
      clipPath = 'polygon(0% 0%, 0% 0%, 0% 100%, 0% 100%)';
    } else if (area >= 0.9995) {
      clipPath = 'polygon(0% 0%, 100% 0%, 100% 100%, 0% 100%)';
    } else {
      clipPath = `polygon(${poly.map(([x, y]) => `${(x * 100).toFixed(2)}% ${(y * 100).toFixed(2)}%`).join(', ')})`;
    }

    const rawPts = [];
    const xTop = x0 + 0.5 * delta;
    if (xTop >= -1e-6 && xTop <= 1 + 1e-6) rawPts.push([clamp(xTop, 0, 1), 0]);
    const xBot = x0 - 0.5 * delta;
    if (xBot >= -1e-6 && xBot <= 1 + 1e-6) rawPts.push([clamp(xBot, 0, 1), 1]);
    const yLeft = 0.5 + x0 / delta;
    if (yLeft >= -1e-6 && yLeft <= 1 + 1e-6) rawPts.push([0, clamp(yLeft, 0, 1)]);
    const yRight = 0.5 + (x0 - 1) / delta;
    if (yRight >= -1e-6 && yRight <= 1 + 1e-6) rawPts.push([1, clamp(yRight, 0, 1)]);

    const pts = [];
    for (const pt of rawPts) {
      if (!pts.some((q) => Math.hypot(q[0] - pt[0], q[1] - pt[1]) < 1e-4)) pts.push(pt);
    }
    const hasCut =
      pts.length >= 2 &&
      area > 0.002 &&
      area < 0.998 &&
      Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) > 0.015;
    const p1 = hasCut ? pts[0] : [0, 0];
    const p2 = hasCut ? pts[1] : [0, 0];

    return {
      pos: p,
      area,
      clipPath,
      hasCut,
      x1: p1[0] * 1600,
      y1: p1[1] * 900,
      x2: p2[0] * 1600,
      y2: p2[1] * 900,
      gx: hasCut ? ((p1[0] + p2[0]) / 2) * 100 : p,
      gy: hasCut ? ((p1[1] + p2[1]) / 2) * 100 : 50,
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

  const shell = mk('div', 'se-cdw-shell');
  const newStage = mk('div', 'se-cdw-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '斜线光幕切镜对比舞台',
      '斜線光幕切鏡對比舞台',
      'Diagonal shear comparison stage',
      '斜めワイプ比較ステージ',
    ),
  });

  const basePane = mk('div', 'se-cdw-pane is-base');
  const baseImg = makeImg(items[1]);
  basePane.append(baseImg);

  const topPane = mk('div', 'se-cdw-pane is-top');
  const topImg = makeImg(items[0]);
  topPane.append(topImg);

  const svg = mkSvg('svg', {
    class: 'se-cdw-svg',
    viewBox: '0 0 1600 900',
    preserveAspectRatio: 'none',
    'aria-hidden': 'true',
  });
  const haloLine = mkSvg('line', {
    stroke: 'rgba(0, 0, 0, 0.48)',
    'stroke-width': '5.5',
    'stroke-linecap': 'round',
  });
  const mainLine = mkSvg('line', {
    stroke: 'rgba(255, 255, 255, 0.96)',
    'stroke-width': '2.25',
    'stroke-linecap': 'round',
  });
  svg.append(haloLine, mainLine);

  const grip = mk('button', 'se-cdw-grip', {
    type: 'button',
    'aria-label': tr(
      '拖动调整斜线切镜位置',
      '拖動調整斜線切鏡位置',
      'Drag to adjust diagonal wipe',
      'ドラッグして斜めワイプ位置を調整',
    ),
  });
  grip.textContent = '↔';

  const tlTag = mk('span', 'se-cdw-tag is-tl');
  const brTag = mk('span', 'se-cdw-tag is-br');
  newStage.append(basePane, topPane, svg, grip, tlTag, brTag);

  const bar = mk('div', 'se-cdw-bar');
  const actions = mk('div', 'se-cdw-actions', {
    role: 'group',
    'aria-label': tr('斜切控制按钮', '斜切控制按鈕', 'Diagonal wipe controls', '斜めワイプ操作'),
  });
  const btnMinus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMinus.textContent = '-10%';
  const btnMid = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMid.textContent = '50%';
  const btnPlus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnPlus.textContent = '+10%';
  const btnSlope = mk('button', 'psb-mini-btn', { type: 'button' });
  const btnSwap = mk('button', 'psb-mini-btn', { type: 'button' });
  btnSwap.textContent = tr('⇄ 对调', '⇄ 對調', '⇄ Swap', '⇄ 入替');
  const btnReset = mk('button', 'psb-mini-btn', { type: 'button' });
  btnReset.textContent = tr('重置', '重設', 'Reset', 'リセット');
  actions.append(btnMinus, btnMid, btnPlus, btnSlope, btnSwap, btnReset);

  const scrub = mk('label', 'se-cdw-scrub');
  const range = mk('input', 'se-cdw-range', {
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
      '斜线光幕切镜比例',
      '斜線光幕切鏡比例',
      'Diagonal wipe position',
      '斜めワイプ位置',
    ),
  });
  scrub.append(range);

  const readout = mk('span', 'se-cdw-readout', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  const metaGrid = mk('div', 'se-cdw-meta-grid');
  const makeMetaBox = (endAlign) => {
    const box = mk('div', endAlign ? 'se-cdw-meta-item is-end' : 'se-cdw-meta-item');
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
  const labelsRow = host.querySelector('.se-cdw-labels');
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
    const angle = getAngle();
    const cut = computeCut(pos, angle);
    const p = Math.round(cut.pos);
    const leadPct = Math.round(cut.area * 100);
    const topItem = swapped ? items[1] : items[0];
    const baseItem = swapped ? items[0] : items[1];
    const tlLabel = swapped ? labelAfter : labelBefore;
    const brLabel = swapped ? labelBefore : labelAfter;

    applyImg(topImg, topItem);
    applyImg(baseImg, baseItem);
    applyMeta(metaA, topItem);
    applyMeta(metaB, baseItem);
    topPane.style.clipPath = cut.clipPath;

    svg.hidden = !cut.hasCut;
    haloLine.setAttribute('x1', cut.x1.toFixed(1));
    haloLine.setAttribute('y1', cut.y1.toFixed(1));
    haloLine.setAttribute('x2', cut.x2.toFixed(1));
    haloLine.setAttribute('y2', cut.y2.toFixed(1));
    mainLine.setAttribute('x1', cut.x1.toFixed(1));
    mainLine.setAttribute('y1', cut.y1.toFixed(1));
    mainLine.setAttribute('x2', cut.x2.toFixed(1));
    mainLine.setAttribute('y2', cut.y2.toFixed(1));

    grip.hidden = !cut.hasCut;
    grip.style.left = `${cut.gx.toFixed(2)}%`;
    grip.style.top = `${cut.gy.toFixed(2)}%`;
    grip.style.transform = `translate(-50%, -50%) rotate(${90 - angle}deg)`;

    const tlText = tlLabel || topItem.caption || topItem.title;
    const brText = brLabel || baseItem.caption || baseItem.title;
    tlTag.textContent = tlText;
    brTag.textContent = brText;
    tlTag.hidden = !showMeta || !tlText || leadPct < 8;
    brTag.hidden = !showMeta || !brText || 100 - leadPct < 8;

    const hasMeta =
      showMeta &&
      Boolean(
        topItem.counter ||
        topItem.caption ||
        topItem.exif ||
        baseItem.counter ||
        baseItem.caption ||
        baseItem.exif,
      );
    metaGrid.hidden = !hasMeta;

    range.value = String(p);
    range.setAttribute('aria-valuenow', String(p));
    readout.textContent = `${leadPct}% · ${100 - leadPct}% · ${angle}°`;
    btnMid.setAttribute('aria-pressed', String(p === 50));
    btnMid.setAttribute('data-pressed', String(p === 50));
    btnSlope.textContent = `${angle}°`;
    btnSlope.setAttribute('aria-pressed', String(slope === 'steep'));
    btnSlope.setAttribute('data-pressed', String(slope === 'steep'));
    btnSwap.setAttribute('aria-pressed', String(swapped));
    btnSwap.setAttribute('data-pressed', String(swapped));
  };

  const setFromClient = (clientX, clientY) => {
    const rect = newStage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = clamp((clientX - rect.left) / rect.width, 0, 1);
    const ny = clamp((clientY - rect.top) / rect.height, 0, 1);
    const delta = getDelta(getAngle());
    const x0 = nx - (0.5 - ny) * delta;
    pos = Math.round(clamp(((x0 + delta / 2) / (1 + delta)) * 100, 0, 100));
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
    const step = e.shiftKey ? 10 : 4;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      pos = clamp(pos - step, 0, 100);
      sync();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      pos = clamp(pos + step, 0, 100);
      sync();
    } else if (e.key === 'Home') {
      e.preventDefault();
      pos = 0;
      sync();
    } else if (e.key === 'End') {
      e.preventDefault();
      pos = 100;
      sync();
    }
  };
  grip.addEventListener('keydown', onKey, { signal });
  range.addEventListener('keydown', onKey, { signal });

  range.addEventListener(
    'input',
    () => {
      pos = clamp(Number(range.value), 0, 100);
      sync();
    },
    { signal },
  );
  btnMinus.addEventListener(
    'click',
    () => {
      pos = clamp(pos - 10, 0, 100);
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
      pos = clamp(pos + 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnSlope.addEventListener(
    'click',
    () => {
      slope = slope === 'steep' ? 'classic' : 'steep';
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
      swapped = false;
      slope = defaultSlope;
      sync();
    },
    { signal },
  );

  sync();
}
