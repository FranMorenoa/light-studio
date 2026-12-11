export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-split-compare');
  const stageEl = root.querySelector('.se-cmp-stage');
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

  const labelBefore = root.querySelector('.se-cmp-before')?.textContent?.trim() || '';
  const labelAfter = root.querySelector('.se-cmp-after')?.textContent?.trim() || '';
  const figures = [...stageEl.querySelectorAll('.se-cmp-layer')];
  if (figures.length === 0) return;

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

  if (items.length < 2) return;

  const showLabels =
    params?.showLabels !== false && host.getAttribute('data-psb-param-showlabels') !== 'false';
  let mode =
    params?.splitMode === 'side-by-side' ||
    host.getAttribute('data-psb-param-splitmode') === 'side-by-side'
      ? 'side-by-side'
      : 'overlay-sweep';
  let pos = 50;
  let swapped = false;

  const shell = mk('div', 'se-cmp-shell');
  const newStage = mk('div', 'se-cmp-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': tr(
      '双时刻拉幕对比舞台',
      '雙時刻拉幕對比舞台',
      'Split curtain comparison stage',
      '分割カーテン比較ステージ',
    ),
  });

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

  const basePane = mk('div', 'se-cmp-pane is-base');
  const baseImg = makeImg(items[0]);
  const baseTag = mk('span', 'se-cmp-tag is-left');
  basePane.append(baseImg);

  const topPane = mk('div', 'se-cmp-pane is-top');
  const topImg = makeImg(items[1]);
  const topTag = mk('span', 'se-cmp-tag is-right');
  topPane.append(topImg);

  const divider = mk('div', 'se-cmp-divider', { 'aria-hidden': 'true' });
  const grip = mk('button', 'se-cmp-grip', {
    type: 'button',
    'aria-label': tr(
      '拖动调整对比分割线位置',
      '拖動調整對比分割線位置',
      'Drag to adjust split position',
      'ドラッグして分割線位置を調整',
    ),
  });
  grip.textContent = '↔';

  newStage.append(basePane, topPane, baseTag, topTag, divider, grip);

  const bar = mk('div', 'se-cmp-bar');
  const actions = mk('div', 'se-cmp-actions', {
    role: 'group',
    'aria-label': tr('对比控制按钮', '對比控制按鈕', 'Compare controls', '比較操作'),
  });
  const btnMinus = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-label': tr('减少 10%', '減少 10%', 'Decrease 10%', '10% 減らす'),
  });
  btnMinus.textContent = '-10%';
  const btnMid = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMid.textContent = '50%';
  const btnPlus = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-label': tr('增加 10%', '增加 10%', 'Increase 10%', '10% 増やす'),
  });
  btnPlus.textContent = '+10%';
  const btnSwap = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-pressed': 'false',
    'data-pressed': 'false',
    'aria-label': tr(
      '对调前后两幅照片',
      '對調前後兩幅照片',
      'Swap before and after plates',
      '前後の写真を入れ替え',
    ),
  });
  btnSwap.textContent = tr('⇄ 对调', '⇄ 對調', '⇄ Swap', '⇄ 入替');
  const btnMode = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-pressed': String(mode === 'side-by-side'),
    'data-pressed': String(mode === 'side-by-side'),
    'aria-label': tr(
      '切换拉幕或并置模式',
      '切換拉幕或並列模式',
      'Toggle split or side-by-side mode',
      '分割・並置モード切替',
    ),
  });
  btnMode.textContent = tr('并置', '並列', 'Side', '並置');
  const btnReset = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-label': tr('重置对比状态', '重設對比狀態', 'Reset comparison', '比較をリセット'),
  });
  btnReset.textContent = tr('重置', '重設', 'Reset', 'リセット');
  actions.append(btnMinus, btnMid, btnPlus, btnSwap, btnMode, btnReset);

  const scrub = mk('label', 'se-cmp-scrub');
  const range = mk('input', 'se-cmp-range', {
    type: 'range',
    min: '0',
    max: '100',
    step: '1',
    value: '50',
    role: 'slider',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': '50',
    'aria-label': tr('对比分割比例', '對比分割比例', 'Comparison split ratio', '比較分割比率'),
  });
  scrub.append(range);

  const readout = mk('span', 'se-cmp-readout', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  const metaGrid = mk('div', 'se-cmp-meta-grid');
  const makeMetaBox = (endAlign) => {
    const box = mk('div', endAlign ? 'se-cmp-meta-item is-end' : 'se-cmp-meta-item');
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

  const labelsRow = host.querySelector('.se-cmp-labels');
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
    const p = Math.round(clamp(pos, 0, 100));
    const itemLeft = swapped ? items[1] : items[0];
    const itemRight = swapped ? items[0] : items[1];
    const tagLeft = swapped ? labelAfter : labelBefore;
    const tagRight = swapped ? labelBefore : labelAfter;

    host.setAttribute('data-cmp-mode', mode);
    setProp(newStage, '--cmp-pos', `${p}%`);

    if (mode === 'overlay-sweep') {
      topPane.style.clipPath = `inset(0 ${100 - p}% 0 0)`;
      topPane.style.opacity = '1';
      divider.style.insetInlineStart = `${p}%`;
      grip.style.insetInlineStart = `${p}%`;
    } else {
      topPane.style.clipPath = 'none';
      topPane.style.opacity = String(clamp(0.35 + (p / 100) * 0.65, 0.35, 1));
    }

    applyImg(baseImg, itemLeft);
    applyImg(topImg, itemRight);
    applyMeta(metaA, itemLeft);
    applyMeta(metaB, itemRight);

    const hasMeta =
      showLabels &&
      Boolean(
        itemLeft.counter ||
        itemLeft.caption ||
        itemLeft.exif ||
        itemRight.counter ||
        itemRight.caption ||
        itemRight.exif,
      );
    metaGrid.hidden = !hasMeta;

    const textLeft = tagLeft || itemLeft.caption || itemLeft.title;
    const textRight = tagRight || itemRight.caption || itemRight.title;
    baseTag.textContent = textLeft;
    topTag.textContent = textRight;
    baseTag.hidden = !showLabels || !textLeft || (mode === 'overlay-sweep' && p > 92);
    topTag.hidden = !showLabels || !textRight || (mode === 'overlay-sweep' && p < 8);
    if (mode === 'side-by-side') {
      basePane.append(baseTag);
      topPane.append(topTag);
    } else {
      newStage.append(baseTag, topTag);
    }

    range.value = String(p);
    range.setAttribute('aria-valuenow', String(p));
    readout.textContent = `${p}% · ${100 - p}%`;
    btnMid.setAttribute('aria-pressed', String(p === 50));
    btnMid.setAttribute('data-pressed', String(p === 50));
    btnSwap.setAttribute('aria-pressed', String(swapped));
    btnSwap.setAttribute('data-pressed', String(swapped));
    btnMode.setAttribute('aria-pressed', String(mode === 'side-by-side'));
    btnMode.setAttribute('data-pressed', String(mode === 'side-by-side'));
  };

  const setFromClientX = (clientX) => {
    const rect = newStage.getBoundingClientRect();
    if (!rect.width) return;
    pos = Math.round(clamp(((clientX - rect.left) / rect.width) * 100, 0, 100));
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
      setFromClientX(e.clientX);
    },
    { signal },
  );
  grip.addEventListener(
    'pointermove',
    (e) => {
      if (gripPid === null || e.pointerId !== gripPid) return;
      setFromClientX(e.clientX);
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
      if (mode !== 'overlay-sweep') return;
      stageDragging = true;
      setFromClientX(e.clientX);
    },
    { signal },
  );
  window.addEventListener(
    'pointermove',
    (e) => {
      if (!stageDragging) return;
      setFromClientX(e.clientX);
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

  const onSliderKey = (e) => {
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
  grip.addEventListener('keydown', onSliderKey, { signal });
  range.addEventListener('keydown', onSliderKey, { signal });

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
  btnSwap.addEventListener(
    'click',
    () => {
      swapped = !swapped;
      sync();
    },
    { signal },
  );
  btnMode.addEventListener(
    'click',
    () => {
      mode = mode === 'side-by-side' ? 'overlay-sweep' : 'side-by-side';
      sync();
    },
    { signal },
  );
  btnReset.addEventListener(
    'click',
    () => {
      pos = 50;
      swapped = false;
      mode =
        params?.splitMode === 'side-by-side' ||
        host.getAttribute('data-psb-param-splitmode') === 'side-by-side'
          ? 'side-by-side'
          : 'overlay-sweep';
      sync();
    },
    { signal },
  );

  sync();
}
