const LABELS = {
  'zh-CN': {
    stage: '垂直地平拉幕与 A/B 瞬切对比台',
    grip: '上下拖动调整垂直拉幕位置',
    controls: '对比模式与控制',
    wipeMode: '垂直拉幕',
    blinkMode: 'A/B 闪切',
    blinkToggle: '切换 A / B',
    reset: '重置',
    inspect: '灯箱检视',
    range: '垂直分割比例',
    viewer: '双帧灯箱对照',
    prev: '上一幅',
    next: '下一幅',
    close: '关闭',
  },
  'zh-TW': {
    stage: '垂直地平拉幕與 A/B 瞬切對比台',
    grip: '上下拖曳調整垂直拉幕位置',
    controls: '對比模式與控制',
    wipeMode: '垂直拉幕',
    blinkMode: 'A/B 閃切',
    blinkToggle: '切換 A / B',
    reset: '重設',
    inspect: '燈箱檢視',
    range: '垂直分割比例',
    viewer: '雙幀燈箱對照',
    prev: '上一幅',
    next: '下一幅',
    close: '關閉',
  },
  en: {
    stage: 'Horizon wipe and A/B blink comparison stage',
    grip: 'Drag vertically to adjust horizon split',
    controls: 'Comparison mode and controls',
    wipeMode: 'Horizon Wipe',
    blinkMode: 'A/B Blink',
    blinkToggle: 'Flip A / B',
    reset: 'Reset',
    inspect: 'Inspect',
    range: 'Vertical wipe ratio',
    viewer: 'Comparison lightbox viewer',
    prev: 'Previous',
    next: 'Next',
    close: 'Close',
  },
  ja: {
    stage: '水平分割ワイプ＆A/B瞬時切替ステージ',
    grip: '上下にドラッグして水平分割線を調整',
    controls: '比較モードと操作',
    wipeMode: '水平ワイプ',
    blinkMode: 'A/B フリッカー',
    blinkToggle: 'A / B 切替',
    reset: 'リセット',
    inspect: '拡大確認',
    range: '上下分割比率',
    viewer: '比較ライトボックス表示',
    prev: '前へ',
    next: '次へ',
    close: '閉じる',
  },
};

function pickLocale() {
  const lang = (document.documentElement?.lang || 'zh-CN').toLowerCase();
  if (lang.startsWith('ja')) return 'ja';
  if (lang.includes('tw') || lang.includes('hant') || lang.includes('hk')) return 'zh-TW';
  if (lang.startsWith('zh')) return 'zh-CN';
  return 'en';
}

export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-split-horizon');
  const stageEl = root.querySelector('.se-cmp-stage');
  if (!host || !stageEl) return;

  const t = LABELS[pickLocale()];
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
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
  const setVar = (el, name, val) => {
    if (!el) return;
    el.style.setProperty(name, val);
    if (inst && name.startsWith('--') && !name.startsWith('--psb-')) {
      el.style.setProperty(`--${inst}-${name.slice(2)}`, val);
    }
  };
  const clamp = (n, min, max) => (Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min);

  const labelA = root.querySelector('.se-cmp-before')?.textContent?.trim() || '';
  const labelB = root.querySelector('.se-cmp-after')?.textContent?.trim() || '';
  const figures = [...stageEl.querySelectorAll('.se-cmp-layer')];
  if (figures.length < 2) return;

  const items = figures.slice(0, 2).map((fig, idx) => {
    const img = fig.querySelector('img');
    const w = fig.getAttribute('data-w')?.trim() || img?.getAttribute('width') || '';
    const h = fig.getAttribute('data-h')?.trim() || img?.getAttribute('height') || '';
    return {
      slot: idx === 0 ? 'A' : 'B',
      src: img?.getAttribute('src') || '',
      srcset: img?.getAttribute('srcset') || '',
      sizes: img?.getAttribute('sizes') || '',
      alt: img?.getAttribute('alt') || '',
      width: w,
      height: h,
      counter: fig.querySelector('.se-counter')?.textContent?.trim() || '',
      caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
      exif: fig.querySelector('.se-exif')?.textContent?.trim() || '',
      title: fig.getAttribute('data-title')?.trim() || '',
    };
  });

  const showLabels =
    params?.showLabels !== false && host.getAttribute('data-psb-param-showlabels') !== 'false';
  const defaultMode =
    params?.compareMode === 'blink-ab' ||
    host.getAttribute('data-psb-param-comparemode') === 'blink-ab'
      ? 'blink-ab'
      : 'horizon-wipe';

  let mode = defaultMode;
  let posY = 50;
  let blinkActive = 'A';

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

  const shell = mk('div', 'se-hz-shell');
  const stage = mk('div', 'se-hz-stage', {
    tabindex: '0',
    role: 'group',
    'aria-label': t.stage,
  });

  const basePane = mk('div', 'se-hz-pane is-base');
  basePane.append(makeImg(items[0]));
  const topPane = mk('div', 'se-hz-pane is-top');
  topPane.append(makeImg(items[1]));

  const tagTop = mk('span', 'se-hz-tag is-top-label');
  const tagBottom = mk('span', 'se-hz-tag is-bottom-label');
  const divider = mk('div', 'se-hz-divider', { 'aria-hidden': 'true' });
  const grip = mk('button', 'se-hz-grip', {
    type: 'button',
    role: 'slider',
    'aria-orientation': 'vertical',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': '50',
    'aria-label': t.grip,
  });
  grip.textContent = '↕';

  stage.append(basePane, topPane, tagTop, tagBottom, divider, grip);

  const bar = mk('div', 'se-hz-bar');
  const actions = mk('div', 'se-hz-actions', { role: 'group', 'aria-label': t.controls });
  const btnWipe = mk('button', 'se-hz-btn', { type: 'button', 'aria-pressed': 'false' });
  btnWipe.textContent = t.wipeMode;
  const btnBlink = mk('button', 'se-hz-btn', { type: 'button', 'aria-pressed': 'false' });
  btnBlink.textContent = t.blinkMode;
  const btnFlipAB = mk('button', 'se-hz-btn', { type: 'button', 'aria-pressed': 'false' });
  const btnInspect = mk('button', 'se-hz-btn', { type: 'button' });
  btnInspect.textContent = t.inspect;
  const btnReset = mk('button', 'se-hz-btn', { type: 'button' });
  btnReset.textContent = t.reset;
  actions.append(btnWipe, btnBlink, btnFlipAB, btnInspect, btnReset);

  const scrub = mk('label', 'se-hz-scrub');
  const range = mk('input', 'se-hz-range', {
    type: 'range',
    min: '0',
    max: '100',
    step: '1',
    value: '50',
    'aria-label': t.range,
  });
  scrub.append(range);

  const readout = mk('span', 'se-meta', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  // Two-column aligned technical dossier
  const dossier = mk('div', 'se-hz-dossier');
  const makeDossierCol = (item, rawLabel) => {
    const col = mk('div', 'se-hz-dcol');
    const head = mk('div', 'se-hz-dhead');
    const slotTag = mk('span', 'se-counter', `${item.slot}${rawLabel ? ` · ${rawLabel}` : ''}`);
    const dimsText = item.width && item.height ? `${item.width} × ${item.height} PX` : '';
    const dimsEl = mk('span', 'se-meta', dimsText);
    head.append(slotTag, dimsEl);
    const capEl = mk('span', 'se-caption', item.caption || item.title);
    const exifEl = mk('span', 'se-exif', item.exif);
    col.append(head, capEl, exifEl);
    return col;
  };
  const hasDossierData = items.some(
    (it) => it.caption || it.title || it.exif || (it.width && it.height),
  );
  dossier.append(makeDossierCol(items[0], labelA), makeDossierCol(items[1], labelB));
  dossier.hidden = !hasDossierData;

  shell.append(stage, bar, dossier);
  const labelsRow = host.querySelector('.se-cmp-labels');
  if (labelsRow) labelsRow.hidden = true;
  stageEl.replaceWith(shell);
  host.classList.add('is-enhanced');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const sync = () => {
    const p = Math.round(clamp(posY, 0, 100));
    host.setAttribute('data-hz-mode', mode);
    host.setAttribute('data-blink-active', blinkActive);
    setVar(stage, '--se-y', `${p}%`);

    const topTxtA = labelA || items[0].caption || items[0].title || 'A';
    const topTxtB = labelB || items[1].caption || items[1].title || 'B';

    if (mode === 'horizon-wipe') {
      basePane.hidden = false;
      topPane.hidden = false;
      topPane.style.clipPath = `inset(${p}% 0 0 0)`;
      divider.style.insetBlockStart = `${p}%`;
      grip.style.insetBlockStart = `${p}%`;
      grip.setAttribute('aria-valuenow', String(p));
      tagTop.textContent = `A · ${topTxtA}`;
      tagBottom.textContent = `B · ${topTxtB}`;
      tagTop.hidden = !showLabels || p < 8;
      tagBottom.hidden = !showLabels || p > 92;
      scrub.hidden = false;
      readout.textContent = `Y ${p}% / ${100 - p}%`;
    } else {
      topPane.style.clipPath = 'none';
      basePane.hidden = blinkActive !== 'A';
      topPane.hidden = blinkActive !== 'B';
      tagTop.textContent = blinkActive === 'A' ? `A · ${topTxtA}` : `B · ${topTxtB}`;
      tagTop.hidden = !showLabels;
      tagBottom.hidden = true;
      scrub.hidden = true;
      readout.textContent = `[ ${blinkActive} ]`;
    }

    range.value = String(p);
    btnWipe.setAttribute('aria-pressed', String(mode === 'horizon-wipe'));
    btnWipe.setAttribute('data-pressed', String(mode === 'horizon-wipe'));
    btnBlink.setAttribute('aria-pressed', String(mode === 'blink-ab'));
    btnBlink.setAttribute('data-pressed', String(mode === 'blink-ab'));
    btnFlipAB.textContent = `${t.blinkToggle} (${blinkActive})`;
    btnFlipAB.setAttribute('aria-pressed', String(blinkActive === 'B'));
    btnFlipAB.setAttribute('data-pressed', String(blinkActive === 'B'));
  };

  const setFromClientY = (clientY) => {
    const rect = stage.getBoundingClientRect();
    if (!rect.height) return;
    posY = Math.round(clamp(((clientY - rect.top) / rect.height) * 100, 0, 100));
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

  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      if (mode !== 'horizon-wipe') return;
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
    const step = e.shiftKey ? 10 : 5;
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
      e.preventDefault();
      e.stopPropagation();
      posY = clamp(posY - step, 0, 100);
      sync();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      posY = clamp(posY + step, 0, 100);
      sync();
    } else if (e.key === 'Home') {
      e.preventDefault();
      e.stopPropagation();
      posY = 0;
      sync();
    } else if (e.key === 'End') {
      e.preventDefault();
      e.stopPropagation();
      posY = 100;
      sync();
    } else if (e.key === ' ' && e.target === stage) {
      e.preventDefault();
      e.stopPropagation();
      mode = 'blink-ab';
      blinkActive = blinkActive === 'A' ? 'B' : 'A';
      sync();
    }
  };
  stage.addEventListener('keydown', onKey, { signal });
  grip.addEventListener('keydown', onKey, { signal });
  range.addEventListener('keydown', onKey, { signal });
  range.addEventListener(
    'input',
    () => {
      posY = clamp(Number(range.value), 0, 100);
      sync();
    },
    { signal },
  );

  btnWipe.addEventListener(
    'click',
    () => {
      mode = 'horizon-wipe';
      sync();
    },
    { signal },
  );
  btnBlink.addEventListener(
    'click',
    () => {
      mode = 'blink-ab';
      sync();
    },
    { signal },
  );
  btnFlipAB.addEventListener(
    'click',
    () => {
      mode = 'blink-ab';
      blinkActive = blinkActive === 'A' ? 'B' : 'A';
      sync();
    },
    { signal },
  );
  btnReset.addEventListener(
    'click',
    () => {
      mode = defaultMode;
      posY = 50;
      blinkActive = 'A';
      sync();
    },
    { signal },
  );

  // Native lightbox inspection
  let dlg = null;
  let lbImg = null;
  let lbCount = null;
  let lbCap = null;
  let lbExif = null;
  let lbIdx = 0;

  const updateDialog = (rawIdx) => {
    lbIdx = ((rawIdx % 2) + 2) % 2;
    const item = items[lbIdx];
    if (lbImg) {
      lbImg.setAttribute('src', item.src);
      lbImg.setAttribute('alt', item.alt);
    }
    if (lbCount) lbCount.textContent = `${item.slot} · 0${lbIdx + 1} / 02`;
    if (lbCap) {
      lbCap.textContent = item.caption || item.title;
      lbCap.hidden = !(item.caption || item.title);
    }
    if (lbExif) {
      lbExif.textContent = item.exif;
      lbExif.hidden = !item.exif;
    }
  };
  const closeDialog = () => {
    if (!dlg) return;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
  };
  const openDialog = (startIdx) => {
    if (!dlg) {
      dlg = mk('dialog', 'se-lb-dialog', { 'aria-label': t.viewer });
      const head = mk('div', 'se-lb-head');
      lbCount = mk('span', 'se-meta');
      const lbActions = mk('div', 'se-lb-actions');
      const prevBtn = mk('button', 'se-hz-btn', { type: 'button', 'aria-label': t.prev });
      prevBtn.textContent = '←';
      const nextBtn = mk('button', 'se-hz-btn', { type: 'button', 'aria-label': t.next });
      nextBtn.textContent = '→';
      const closeBtn = mk('button', 'se-hz-btn', { type: 'button', 'aria-label': t.close });
      closeBtn.textContent = '×';
      lbActions.append(prevBtn, nextBtn, closeBtn);
      head.append(lbCount, lbActions);

      const lbStage = mk('div', 'se-lb-stage');
      lbImg = mk('img', 'se-lb-img', { decoding: 'async' });
      lbStage.append(lbImg);

      const foot = mk('div', 'se-lb-foot');
      lbCap = mk('span', 'se-caption');
      lbExif = mk('span', 'se-exif');
      foot.append(lbCap, lbExif);
      dlg.append(head, lbStage, foot);
      host.append(dlg);

      prevBtn.addEventListener('click', () => updateDialog(lbIdx - 1), { signal });
      nextBtn.addEventListener('click', () => updateDialog(lbIdx + 1), { signal });
      closeBtn.addEventListener('click', closeDialog, { signal });
      dlg.addEventListener(
        'click',
        (e) => {
          if (e.target === dlg) closeDialog();
        },
        { signal },
      );
      dlg.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'ArrowLeft') {
            e.preventDefault();
            updateDialog(lbIdx - 1);
          } else if (e.key === 'ArrowRight') {
            e.preventDefault();
            updateDialog(lbIdx + 1);
          }
        },
        { signal },
      );
    }
    updateDialog(startIdx);
    if (typeof dlg.showModal === 'function') {
      if (!dlg.open) dlg.showModal();
    } else {
      dlg.setAttribute('open', '');
    }
  };

  btnInspect.addEventListener(
    'click',
    () => openDialog(mode === 'blink-ab' && blinkActive === 'B' ? 1 : 0),
    { signal },
  );

  signal.addEventListener(
    'abort',
    () => {
      closeDialog();
      if (dlg && dlg.parentNode) dlg.parentNode.removeChild(dlg);
      dlg = null;
    },
    { once: true },
  );

  sync();
}
