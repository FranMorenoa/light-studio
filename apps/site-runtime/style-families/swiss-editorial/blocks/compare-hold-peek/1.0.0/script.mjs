export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-cmp-peek');
  const deckEl = root.querySelector('.se-cp-deck');
  if (!host || !deckEl) return;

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

  const labelBefore = root.querySelector('.se-cp-before')?.textContent?.trim() || '';
  const labelAfter = root.querySelector('.se-cp-after')?.textContent?.trim() || '';
  const figures = [...deckEl.querySelectorAll('.se-cp-frame')];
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
  const speed =
    params?.blinkSpeed === 'dissolve' ||
    host.getAttribute('data-psb-param-blinkspeed') === 'dissolve'
      ? 'dissolve'
      : 'instant';

  let mix = 0;
  let peeking = false;
  let autoBlink = false;
  let blinkTimer = 0;
  let swapped = false;
  let spaceHeld = false;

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

  const shell = mk('div', 'se-cp-shell');
  const stage = mk('div', 'se-cp-stage', {
    tabindex: '0',
    role: 'region',
    'aria-label': tr(
      '按住透视瞬切暗房台，按住画幅或空格键透视另一幅作品',
      '按住透視瞬切暗房台，按住畫幅或空白鍵透視另一幅作品',
      'Press and hold blink proofing stage',
      '長押し・スペースキー切替暗室比較ステージ',
    ),
  });

  const basePane = mk('div', 'se-cp-pane is-base');
  const baseImg = makeImg(items[0]);
  basePane.append(baseImg);

  const topPane = mk('div', 'se-cp-pane is-top');
  const topImg = makeImg(items[1]);
  topPane.append(topImg);

  const badge = mk('div', 'se-cp-badge', { 'aria-live': 'polite' });
  const badgeDot = mk('span', 'se-cp-dot', { 'aria-hidden': 'true' });
  const badgeText = mk('span', '');
  badge.append(badgeDot, badgeText);

  const hint = mk('span', 'se-cp-hint');
  stage.append(basePane, topPane, badge, hint);

  const bar = mk('div', 'se-cp-bar');
  const actions = mk('div', 'se-cp-actions', {
    role: 'group',
    'aria-label': tr('瞬切控制按钮', '瞬切控制按鈕', 'Blink proofing controls', '瞬時切替操作'),
  });
  const btnMinus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnMinus.textContent = '-10%';
  const btnHold = mk('button', 'psb-mini-btn', { type: 'button', 'aria-pressed': 'false' });
  btnHold.textContent = tr('按住透视', '按住透視', 'Hold Peek', '長押し比較');
  const btnPlus = mk('button', 'psb-mini-btn', { type: 'button' });
  btnPlus.textContent = '+10%';
  const btnAuto = mk('button', 'psb-mini-btn', {
    type: 'button',
    'aria-pressed': 'false',
    'data-pressed': 'false',
    'aria-disabled': String(Boolean(reducedMotion)),
    'data-disabled': String(Boolean(reducedMotion)),
  });
  btnAuto.textContent = tr('节拍对照', '節拍對照', 'Auto Blink', '自動点滅');
  const btnSwap = mk('button', 'psb-mini-btn', { type: 'button' });
  btnSwap.textContent = tr('⇄ 对调', '⇄ 對調', '⇄ Swap', '⇄ 入替');
  const btnReset = mk('button', 'psb-mini-btn', { type: 'button' });
  btnReset.textContent = tr('重置', '重設', 'Reset', 'リセット');
  actions.append(btnMinus, btnHold, btnPlus, btnAuto, btnSwap, btnReset);

  const scrub = mk('label', 'se-cp-scrub');
  const range = mk('input', 'se-cp-range', {
    type: 'range',
    min: '0',
    max: '100',
    step: '1',
    value: '0',
    role: 'slider',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    'aria-valuenow': '0',
    'aria-label': tr('显影混合比例', '顯影混合比例', 'Blink blend mix', 'ブレンド比率'),
  });
  scrub.append(range);

  const readout = mk('span', 'se-cp-readout', { 'aria-live': 'polite' });
  bar.append(actions, scrub, readout);

  const metaGrid = mk('div', 'se-cp-meta-grid');
  const makeMetaBox = (endAlign) => {
    const box = mk('div', endAlign ? 'se-cp-meta-item is-end' : 'se-cp-meta-item');
    const cEl = mk('span', 'se-counter');
    const capEl = mk('span', 'se-caption');
    const exEl = mk('span', 'se-exif');
    box.append(cEl, capEl, exEl);
    return { box, cEl, capEl, exEl };
  };
  const metaA = makeMetaBox(false);
  const metaB = makeMetaBox(true);
  metaGrid.append(metaA.box, metaB.box);

  shell.append(stage, bar, metaGrid);
  const labelsRow = host.querySelector('.se-cp-labels');
  if (labelsRow) labelsRow.hidden = true;
  deckEl.replaceWith(shell);
  host.classList.add('is-enhanced');
  host.setAttribute('data-cp-speed', speed);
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

  const stopAuto = () => {
    if (blinkTimer) {
      window.clearInterval(blinkTimer);
      blinkTimer = 0;
    }
    autoBlink = false;
  };

  const sync = () => {
    const baseItem = swapped ? items[1] : items[0];
    const topItem = swapped ? items[0] : items[1];
    const bLabel = swapped ? labelAfter : labelBefore;
    const tLabel = swapped ? labelBefore : labelAfter;

    applyImg(baseImg, baseItem);
    applyImg(topImg, topItem);
    applyMeta(metaA, baseItem);
    applyMeta(metaB, topItem);

    const effectiveMix = peeking ? 100 : Math.round(clamp(mix, 0, 100));
    topPane.style.opacity = (effectiveMix / 100).toFixed(3);
    host.setAttribute('data-cp-peeking', String(peeking || effectiveMix >= 50));

    const activeItem = effectiveMix >= 50 ? topItem : baseItem;
    const activeLbl = effectiveMix >= 50 ? tLabel : bLabel;
    const badgeStr = activeLbl || activeItem.caption || activeItem.title;
    badgeText.textContent = badgeStr;
    badge.hidden = !showMeta || !badgeStr;

    hint.textContent = peeking
      ? tr('松开返回', '放開返回', 'Release', '離して戻る')
      : tr('按住透视', '按住透視', 'Hold to peek', '長押しで比較');
    hint.hidden = !showMeta;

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

    range.value = String(effectiveMix);
    range.setAttribute('aria-valuenow', String(effectiveMix));
    readout.textContent = `${100 - effectiveMix}% · ${effectiveMix}%`;
    btnHold.setAttribute('aria-pressed', String(peeking));
    btnHold.setAttribute('data-pressed', String(peeking));
    btnAuto.setAttribute('aria-pressed', String(autoBlink));
    btnAuto.setAttribute('data-pressed', String(autoBlink));
    btnSwap.setAttribute('aria-pressed', String(swapped));
    btnSwap.setAttribute('data-pressed', String(swapped));
  };

  const beginPeek = () => {
    stopAuto();
    if (!peeking) {
      peeking = true;
      sync();
    }
  };
  const endPeek = () => {
    spaceHeld = false;
    if (peeking) {
      peeking = false;
      sync();
    }
  };

  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      beginPeek();
    },
    { signal },
  );
  stage.addEventListener('pointercancel', endPeek, { signal });
  stage.addEventListener('blur', endPeek, { signal });

  btnHold.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      beginPeek();
    },
    { signal },
  );
  btnHold.addEventListener('pointercancel', endPeek, { signal });
  btnHold.addEventListener('blur', endPeek, { signal });

  window.addEventListener('pointerup', endPeek, { signal });
  window.addEventListener('pointercancel', endPeek, { signal });
  window.addEventListener('blur', endPeek, { signal });

  stage.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Space' || e.key === ' ') {
        e.preventDefault();
        if (!e.repeat && !spaceHeld) {
          spaceHeld = true;
          beginPeek();
        }
      }
    },
    { signal },
  );
  btnHold.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        if (!e.repeat && !spaceHeld) {
          spaceHeld = true;
          beginPeek();
        }
      }
    },
    { signal },
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (e.code === 'Space' || e.key === ' ' || e.key === 'Enter') {
        if (spaceHeld || peeking) endPeek();
      }
    },
    { signal },
  );

  const onSliderKey = (e) => {
    const step = e.shiftKey ? 20 : 10;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      stopAuto();
      mix = clamp(mix - step, 0, 100);
      sync();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      stopAuto();
      mix = clamp(mix + step, 0, 100);
      sync();
    } else if (e.key === 'Home') {
      e.preventDefault();
      stopAuto();
      mix = 0;
      sync();
    } else if (e.key === 'End') {
      e.preventDefault();
      stopAuto();
      mix = 100;
      sync();
    }
  };
  range.addEventListener('keydown', onSliderKey, { signal });
  range.addEventListener(
    'input',
    () => {
      stopAuto();
      peeking = false;
      mix = clamp(Number(range.value), 0, 100);
      sync();
    },
    { signal },
  );

  btnMinus.addEventListener(
    'click',
    () => {
      stopAuto();
      peeking = false;
      mix = clamp(mix - 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnPlus.addEventListener(
    'click',
    () => {
      stopAuto();
      peeking = false;
      mix = clamp(mix + 10, 0, 100);
      sync();
    },
    { signal },
  );
  btnAuto.addEventListener(
    'click',
    () => {
      if (reducedMotion) return;
      if (autoBlink) {
        stopAuto();
        mix = 0;
        sync();
      } else {
        autoBlink = true;
        peeking = false;
        mix = 100;
        sync();
        blinkTimer = window.setInterval(() => {
          mix = mix >= 50 ? 0 : 100;
          sync();
        }, 2000);
      }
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
      stopAuto();
      peeking = false;
      mix = 0;
      swapped = false;
      sync();
    },
    { signal },
  );

  signal?.addEventListener('abort', stopAuto, { once: true });
  sync();
}
