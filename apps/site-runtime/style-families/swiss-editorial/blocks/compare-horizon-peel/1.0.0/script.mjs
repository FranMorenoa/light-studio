export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-cmp-hpeel');
  const boxEl = root.querySelector('.se-chp-box');
  if (!host || !boxEl) return;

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

  const labelBefore = root.querySelector('.se-chp-before')?.textContent?.trim() || '';
  const labelAfter = root.querySelector('.se-chp-after')?.textContent?.trim() || '';
  const figures = [...boxEl.querySelectorAll('.se-chp-layer')];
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
  const defaultPos =
    params?.peelBias === 'skyline' || host.getAttribute('data-psb-param-peelbias') === 'skyline'
      ? 54
      : 50;
  let pos = defaultPos;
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

  const shell = mk('div', 'se-chp-shell');
  const deck = mk('div', 'se-chp-deck');
  const newStage = mk('div', 'se-chp-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '水平天际线上下卷幕对比舞台',
      '水平天際線上下捲幕對比舞台',
      'Horizontal horizon curtain stage',
      '水平カーテン比較ステージ',
    ),
  });

  const botPane = mk('div', 'se-chp-pane is-bot');
  const botImg = makeImg(items[1]);
  botPane.append(botImg);

  const topPane = mk('div', 'se-chp-pane is-top');
  const topImg = makeImg(items[0]);
  topPane.append(topImg);

  const cut = mk('div', 'se-chp-cut', { 'aria-hidden': 'true' });
  const grip = mk('button', 'se-chp-grip', {
    type: 'button',
    'aria-label': tr(
      '拖动调整水平卷幕高度',
      '拖動調整水平捲幕高度',
      'Drag to adjust curtain height',
      'ドラッグして水平カーテン位置を調整',
    ),
  });
  const gripArrows = mk('span', '', { 'aria-hidden': 'true' });
  gripArrows.textContent = '↕';
  const gripVal = mk('span', '');
  grip.append(gripArrows, gripVal);

  const topTag = mk('span', 'se-chp-tag is-top');
  const botTag = mk('span', 'se-chp-tag is-bot');
  newStage.append(botPane, topPane, cut, grip, topTag, botTag);

  const rail = mk('aside', 'se-chp-rail', {
    'aria-label': tr(
      '卷幕标高刻度尺',
      '捲幕標高刻度尺',
      'Curtain elevation scale',
      'カーテン位置目盛',
    ),
  });
  const railAxis = mk('span', 'se-chp-rail-axis', { 'aria-hidden': 'true' });
  const tick0 = mk('button', 'se-chp-tick is-t0', { type: 'button', 'data-jump': '0' });
  tick0.textContent = '0%';
  const tick54 = mk('button', 'se-chp-tick is-t54', { type: 'button', 'data-jump': '54' });
  tick54.textContent = '54%';
  const tick100 = mk('button', 'se-chp-tick is-t100', { type: 'button', 'data-jump': '100' });
  tick100.textContent = '100%';
  const needle = mk('span', 'se-chp-needle', { 'aria-hidden': 'true' });
  rail.append(railAxis, tick0, tick54, tick100, needle);

  deck.append(newStage, rail);

  const bar = mk('div', 'se-chp-bar');
  const actions = mk('div', 'se-chp-actions', {
    role: 'group',
    'aria-label': tr('卷幕控制按钮', '捲幕控制按鈕', 'Curtain controls', 'カーテン操作'),
  });
  const btnMinus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMinus.textContent = '-10%';
  const btnMid = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMid.textContent = `${defaultPos}%`;
  const btnPlus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnPlus.textContent = '+10%';
  const btnSwap = mk('button', 'psb-mini-btn', { type: 'button' });
  btnSwap.textContent = tr('⇄ 对调', '⇄ 對調', '⇄ Swap', '⇄ 入替');
  const btnReset = mk('button', 'psb-mini-btn', { type: 'button' });
  btnReset.textContent = tr('重置', '重設', 'Reset', 'リセット');
  actions.append(btnMinus, btnMid, btnPlus, btnSwap, btnReset);

  const scrub = mk('label', 'se-chp-scrub');
  const range = mk('input', 'se-chp-range', {
    type: 'range',
    min: '0',
    max: '100',
    step: '1',
    value: String(defaultPos),
    role: 'slider',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': String(defaultPos),
    'aria-label': tr(
      '水平卷幕位置百分比',
      '水平捲幕位置百分比',
      'Horizontal curtain position',
      '水平カーテン位置',
    ),
  });
  scrub.append(range);

  const readout = mk('span', 'se-chp-readout', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  const metaGrid = mk('div', 'se-chp-meta-grid');
  const makeMetaBox = (endAlign) => {
    const box = mk('div', endAlign ? 'se-chp-meta-item is-end' : 'se-chp-meta-item');
    const cEl = mk('span', 'se-counter');
    const capEl = mk('span', 'se-caption');
    const exEl = mk('span', 'se-exif');
    box.append(cEl, capEl, exEl);
    return { box, cEl, capEl, exEl };
  };
  const metaA = makeMetaBox(false);
  const metaB = makeMetaBox(true);
  metaGrid.append(metaA.box, metaB.box);

  shell.append(deck, bar, metaGrid);
  const labelsRow = host.querySelector('.se-chp-labels');
  if (labelsRow) labelsRow.hidden = true;
  boxEl.replaceWith(shell);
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
    const p = Math.round(clamp(pos, 0, 100));
    const topItem = swapped ? items[1] : items[0];
    const botItem = swapped ? items[0] : items[1];
    const tLabel = swapped ? labelAfter : labelBefore;
    const bLabel = swapped ? labelBefore : labelAfter;

    applyImg(topImg, topItem);
    applyImg(botImg, botItem);
    applyMeta(metaA, topItem);
    applyMeta(metaB, botItem);

    setProp(deck, '--hz-pos', `${p}%`);
    topPane.style.clipPath = `inset(0 0 ${100 - p}% 0)`;
    cut.style.insetBlockStart = `${p}%`;
    grip.style.insetBlockStart = `clamp(1.35rem, ${p}%, calc(100% - 1.35rem))`;
    needle.style.insetBlockStart = `${p}%`;
    gripVal.textContent = `${p}%`;

    const tText = tLabel || topItem.caption || topItem.title;
    const bText = bLabel || botItem.caption || botItem.title;
    topTag.textContent = tText;
    botTag.textContent = bText;
    topTag.hidden = !showMeta || !tText || p < 12;
    botTag.hidden = !showMeta || !bText || p > 88;

    const hasMeta =
      showMeta &&
      Boolean(
        topItem.counter ||
        topItem.caption ||
        topItem.exif ||
        botItem.counter ||
        botItem.caption ||
        botItem.exif,
      );
    metaGrid.hidden = !hasMeta;

    range.value = String(p);
    range.setAttribute('aria-valuenow', String(p));
    readout.textContent = tr(
      `上 ${p}% · 下 ${100 - p}%`,
      `上 ${p}% · 下 ${100 - p}%`,
      `TOP ${p}% · BOT ${100 - p}%`,
      `上 ${p}% · 下 ${100 - p}%`,
    );
    btnMid.setAttribute('aria-pressed', String(p === defaultPos));
    btnMid.setAttribute('data-pressed', String(p === defaultPos));
    btnSwap.setAttribute('aria-pressed', String(swapped));
    btnSwap.setAttribute('data-pressed', String(swapped));
  };

  const setFromClientY = (clientY) => {
    const rect = newStage.getBoundingClientRect();
    if (!rect.height) return;
    pos = Math.round(clamp(((clientY - rect.top) / rect.height) * 100, 0, 100));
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
      setFromClientY(e.clientY);
    },
    { signal },
  );
  grip.addEventListener(
    'pointermove',
    (e) => {
      if (gripPid === null || e.pointerId !== gripPid) return;
      setFromClientY(e.clientY);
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
      setFromClientY(e.clientY);
    },
    { signal },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!stageDragging) return;
      setFromClientY(e.clientY);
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
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      pos = clamp(pos - step, 0, 100);
      sync();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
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
  for (const tick of [tick0, tick54, tick100]) {
    tick.addEventListener(
      'click',
      () => {
        pos = clamp(Number(tick.getAttribute('data-jump')), 0, 100);
        sync();
      },
      { signal },
    );
  }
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
      pos = defaultPos;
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
      pos = defaultPos;
      swapped = false;
      sync();
    },
    { signal },
  );

  sync();
}
