function pickBestSrc(img) {
  if (!img) return '';
  const rawSet = img.getAttribute('srcset') || '';
  let bestUrl = '';
  let bestW = -1;
  for (const part of rawSet.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    if (!url) continue;
    const match = /^(\d+)w$/i.exec(tokens[1] || '');
    const w = match ? Number(match[1]) : 0;
    if (w > bestW) {
      bestW = w;
      bestUrl = url;
    }
  }
  return bestUrl || img.getAttribute('src') || '';
}

function el(tag, className, inst, attrs) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (inst) node.setAttribute('data-psb-instance', inst);
  if (attrs) {
    for (const [key, val] of Object.entries(attrs)) {
      if (val !== undefined && val !== null) node.setAttribute(key, String(val));
    }
  }
  return node;
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function smooth01(t) {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
}

export function init({ root, params, signal, reducedMotion }) {
  if (!root || signal?.aborted) return;
  const host = root.querySelector('.se-scl');
  const deck = root.querySelector('.se-scl-deck');
  if (!host || !deck) return;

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

  const items = Array.from(deck.querySelectorAll('.se-scl-pane'))
    .map((fig, idx) => {
      const img = fig.querySelector('img');
      if (!img) return null;
      const link = fig.querySelector('.se-scl-link');
      const href =
        link && !link.hasAttribute('data-psb-no-link') ? link.getAttribute('href') || '' : '';
      return {
        idx,
        src: pickBestSrc(img),
        alt: img.getAttribute('alt') || '',
        width: Number(img.getAttribute('width')) || 0,
        height: Number(img.getAttribute('height')) || 0,
        counter:
          fig.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
        title: fig.querySelector('.se-scl-item-title')?.textContent?.trim() || '',
        caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: fig.querySelector('.se-exif')?.textContent?.trim() || '',
        href,
      };
    })
    .filter(Boolean);

  if (items.length === 0) return;

  const pairs = [];
  if (items.length === 1) {
    pairs.push([items[0], items[0]]);
  } else {
    for (let i = 0; i < items.length; i += 2) {
      pairs.push([items[i], items[(i + 1) % items.length]]);
    }
  }

  const windowShape = params?.windowShape === 'circle' ? 'circle' : 'pillar';
  const windowScale = params?.windowScale === 'wide' ? 'wide' : 'medium';
  const showCaptions = params?.showCaptions !== false;

  let pairIdx = 0;
  let swapped = false;
  let curX = 0.58;
  let curY = 0.5;
  let tgtX = 0.58;
  let tgtY = 0.5;
  let expandProgress = 0;
  let expanding = false;
  let rafId = 0;

  const stage = el('div', 'se-scl-stage', inst, {
    tabindex: '0',
    role: 'button',
    'data-swapped': 'false',
    'aria-label': tr(
      '双景穿梭视窗，移动指针游走探看另一意境，点击画面将窗内景象扩张至全屏并互换内外世界',
      '雙景穿梭視窗，移動指標遊走探看另一意境，點擊畫面將窗內景象擴張至全螢幕並互換內外世界',
      'Dual-atmosphere lens stage; glide pointer to steer portal, click to expand and swap worlds',
      '二景ポータルステージ・ポインタで覗き込み、クリックで内外を入替拡大',
    ),
  });

  const outerEl = el('div', 'se-scl-outer', inst);
  const outImg = el('img', '', inst, { loading: 'eager', decoding: 'async' });
  outerEl.append(outImg);

  const innerEl = el('div', 'se-scl-inner', inst, { 'aria-hidden': 'true' });
  const inImg = el('img', '', inst, { loading: 'eager', decoding: 'async', alt: '' });
  innerEl.append(inImg);

  const frameEl = el(
    'div',
    windowShape === 'circle' ? 'se-scl-frame is-circle' : 'se-scl-frame',
    inst,
    {
      'aria-hidden': 'true',
    },
  );
  const tagEl = el('span', 'se-scl-tag', inst);
  frameEl.append(tagEl);

  stage.append(outerEl, innerEl, frameEl);

  const foot = el('div', 'se-scl-foot', inst);
  const infoEl = el('div', 'se-scl-info', inst);
  const monoEl = el('span', 'se-scl-mono', inst);
  const titleEl = el('h3', 'se-scl-title', inst);
  const capEl = el('p', 'se-scl-cap', inst);
  const exifEl = el('p', 'se-scl-exif', inst);
  infoEl.append(monoEl, titleEl, capEl, exifEl);

  const ctrlEl = el('div', 'se-scl-ctrl', inst);
  const pickRow = el('div', 'se-scl-acts', inst);
  const pickBtns = pairs.map((_, i) => {
    const btn = el('button', i === 0 ? 'se-scl-pill is-active' : 'se-scl-pill', inst, {
      type: 'button',
      'data-pair-idx': String(i),
      'aria-pressed': i === 0 ? 'true' : 'false',
    });
    btn.textContent = String(i + 1).padStart(2, '0');
    pickRow.append(btn);
    return btn;
  });

  const actionRow = el('div', 'se-scl-acts', inst);
  const prevBtn = el('button', 'se-scl-pill', inst, {
    type: 'button',
    'aria-label': tr('上一组双景', '上一組雙景', 'Previous pair', '前のペア'),
  });
  prevBtn.textContent = '←';
  const nextBtn = el('button', 'se-scl-pill', inst, {
    type: 'button',
    'aria-label': tr('下一组双景', '下一組雙景', 'Next pair', '次のペア'),
  });
  nextBtn.textContent = '→';
  const swapBtn = el('button', 'se-scl-pill', inst, {
    type: 'button',
    'aria-pressed': 'false',
  });
  swapBtn.textContent = tr('对调内外景 ⇄', '對調內外景 ⇄', 'Swap Worlds ⇄', '内外を入替 ⇄');
  const detailLink = el('a', 'se-scl-detail', inst, { hidden: '' });
  detailLink.textContent = tr('作品详情 ↗', '作品詳情 ↗', 'Work Detail ↗', '作品詳細 ↗');

  if (pairs.length > 1) {
    actionRow.append(prevBtn, nextBtn);
  } else {
    pickRow.hidden = true;
  }
  actionRow.append(swapBtn, detailLink);
  if (!pickRow.hidden) ctrlEl.append(pickRow);
  ctrlEl.append(actionRow);
  foot.append(infoEl, ctrlEl);

  deck.replaceWith(stage, foot);

  function windowDims() {
    const wide = windowScale === 'wide';
    const isMob = (window.innerWidth || 1200) <= 860;
    if (windowShape === 'circle') {
      const r = isMob ? (wide ? 0.34 : 0.28) : wide ? 0.28 : 0.22;
      return { r };
    }
    return {
      w: isMob ? (wide ? 0.56 : 0.44) : wide ? 0.38 : 0.27,
      h: isMob ? (wide ? 0.8 : 0.72) : wide ? 0.84 : 0.76,
    };
  }

  function syncMedia() {
    const pair = pairs[pairIdx] || pairs[0];
    const outerItem = swapped ? pair[1] : pair[0];
    const innerItem = swapped ? pair[0] : pair[1];

    outImg.src = outerItem.src;
    outImg.alt = outerItem.alt;
    if (outerItem.width) outImg.width = outerItem.width;
    if (outerItem.height) outImg.height = outerItem.height;

    inImg.src = innerItem.src;
    if (innerItem.width) inImg.width = innerItem.width;
    if (innerItem.height) inImg.height = innerItem.height;

    const innerLabel = innerItem.title || innerItem.caption || innerItem.counter;
    tagEl.textContent = innerLabel;
    tagEl.hidden = !innerLabel;

    stage.setAttribute('data-swapped', String(swapped));
    swapBtn.setAttribute('aria-pressed', String(swapped));
    swapBtn.classList.toggle('is-active', swapped);

    monoEl.textContent = tr(
      `外景 ${outerItem.counter} · 窗景 ${innerItem.counter}`,
      `外景 ${outerItem.counter} · 窗景 ${innerItem.counter}`,
      `OUTER ${outerItem.counter} · PORTAL ${innerItem.counter}`,
      `外景 ${outerItem.counter} · 窓景 ${innerItem.counter}`,
    );

    const outName = outerItem.title || outerItem.caption || outerItem.counter;
    const inName = innerItem.title || innerItem.caption || innerItem.counter;
    titleEl.textContent = outName === inName ? outName : `${outName}  ×  ${inName}`;

    const capText = outerItem.caption || '';
    capEl.textContent = capText;
    capEl.hidden = !showCaptions || !capText;

    const exifText = outerItem.exifLine || '';
    exifEl.textContent = exifText;
    exifEl.hidden = !showCaptions || !exifText;

    if (outerItem.href) {
      detailLink.href = outerItem.href;
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }

    pickBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === pairIdx));
      b.classList.toggle('is-active', i === pairIdx);
    });
  }

  function paintLens() {
    const rect = stage.getBoundingClientRect();
    const sw = Math.max(240, rect.width || 960);
    const sh = Math.max(200, rect.height || 460);
    const e = smooth01(expandProgress);

    if (windowShape === 'circle') {
      const { r } = windowDims();
      const baseR = Math.min(sw, sh) * r;
      const maxR = Math.hypot(sw, sh) * 0.75;
      const curR = baseR + (maxR - baseR) * e;
      const minX = baseR / sw + 0.04;
      const minY = baseR / sh + 0.05;
      const cx = Math.max(minX, Math.min(1 - minX, curX));
      const cy = Math.max(minY, Math.min(1 - minY, curY));
      const px = cx * sw;
      const py = cy * sh;

      innerEl.style.clipPath = `circle(${curR.toFixed(1)}px at ${px.toFixed(1)}px ${py.toFixed(1)}px)`;
      frameEl.style.inset = 'auto';
      frameEl.style.left = `${(px - curR).toFixed(1)}px`;
      frameEl.style.top = `${(py - curR).toFixed(1)}px`;
      frameEl.style.inlineSize = `${(curR * 2).toFixed(1)}px`;
      frameEl.style.blockSize = `${(curR * 2).toFixed(1)}px`;
      frameEl.style.opacity = (1 - e).toFixed(3);

      if (!reducedMotion) {
        const nx = (cx - 0.5) * 2;
        const ny = (cy - 0.5) * 2;
        outerEl.style.transform = `translate3d(${(-nx * 14).toFixed(1)}px, ${(-ny * 10).toFixed(1)}px, 0)`;
        inImg.style.transform = `translate3d(${(nx * 10 * (1 - e)).toFixed(1)}px, ${(ny * 8 * (1 - e)).toFixed(1)}px, 0) scale(${(1.04 - e * 0.04).toFixed(4)})`;
      } else {
        outerEl.style.transform = 'none';
        inImg.style.transform = 'none';
      }
      return;
    }

    const { w, h } = windowDims();
    const minX = w * 0.5 + 0.04;
    const maxX = 1 - minX;
    const minY = h * 0.5 + 0.05;
    const maxY = 1 - minY;
    const cx = Math.max(minX, Math.min(maxX, curX));
    const cy = Math.max(minY, Math.min(maxY, curY));

    const topPct = (cy - h * 0.5) * 100 * (1 - e);
    const botPct = (1 - (cy + h * 0.5)) * 100 * (1 - e);
    const leftPct = (cx - w * 0.5) * 100 * (1 - e);
    const rightPct = (1 - (cx + w * 0.5)) * 100 * (1 - e);

    innerEl.style.clipPath = `inset(${topPct.toFixed(2)}% ${rightPct.toFixed(2)}% ${botPct.toFixed(2)}% ${leftPct.toFixed(2)}%)`;
    frameEl.style.inset = `${topPct.toFixed(2)}% ${rightPct.toFixed(2)}% ${botPct.toFixed(2)}% ${leftPct.toFixed(2)}%`;
    frameEl.style.opacity = (1 - e).toFixed(3);

    if (!reducedMotion) {
      const nx = (cx - 0.5) * 2;
      const ny = (cy - 0.5) * 2;
      outerEl.style.transform = `translate3d(${(-nx * 14).toFixed(1)}px, ${(-ny * 10).toFixed(1)}px, 0)`;
      inImg.style.transform = `translate3d(${(nx * 10 * (1 - e)).toFixed(1)}px, ${(ny * 8 * (1 - e)).toFixed(1)}px, 0) scale(${(1.04 - e * 0.04).toFixed(4)})`;
    } else {
      outerEl.style.transform = 'none';
      inImg.style.transform = 'none';
    }
  }

  function requestTick() {
    if (signal?.aborted || rafId) return;
    rafId = requestAnimationFrame(tick);
  }

  function tick() {
    rafId = 0;
    if (signal?.aborted) return;
    let moving = false;
    const dx = tgtX - curX;
    const dy = tgtY - curY;
    if (Math.abs(dx) > 0.0008 || Math.abs(dy) > 0.0008) {
      const lerp = reducedMotion ? 1 : 0.16;
      curX += dx * lerp;
      curY += dy * lerp;
      moving = true;
    }
    if (expanding) {
      expandProgress = Math.min(1, expandProgress + 0.08);
      moving = true;
      if (expandProgress >= 1) {
        expanding = false;
        swapped = !swapped;
        expandProgress = 0;
        syncMedia();
      }
    }
    paintLens();
    if (moving) requestTick();
  }

  function triggerSwap() {
    if (expanding) return;
    if (reducedMotion) {
      swapped = !swapped;
      syncMedia();
      paintLens();
      return;
    }
    expanding = true;
    expandProgress = 0.08;
    paintLens();
    requestTick();
  }

  function selectPair(nextIdx) {
    pairIdx = ((nextIdx % pairs.length) + pairs.length) % pairs.length;
    swapped = false;
    expanding = false;
    expandProgress = 0;
    syncMedia();
    paintLens();
  }

  stage.addEventListener(
    'pointermove',
    (e) => {
      if (reducedMotion || expanding) return;
      const rect = stage.getBoundingClientRect();
      tgtX = clamp01((e.clientX - rect.left) / Math.max(1, rect.width));
      tgtY = clamp01((e.clientY - rect.top) / Math.max(1, rect.height));
      curX += (tgtX - curX) * 0.25;
      curY += (tgtY - curY) * 0.25;
      paintLens();
      requestTick();
    },
    { signal },
  );

  stage.addEventListener(
    'pointerleave',
    () => {
      if (expanding) return;
      tgtX = 0.58;
      tgtY = 0.5;
      requestTick();
    },
    { signal },
  );

  stage.addEventListener('click', triggerSwap, { signal });
  stage.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerSwap();
      } else if (e.key === 'ArrowRight' && pairs.length > 1) {
        e.preventDefault();
        selectPair(pairIdx + 1);
      } else if (e.key === 'ArrowLeft' && pairs.length > 1) {
        e.preventDefault();
        selectPair(pairIdx - 1);
      }
    },
    { signal },
  );

  swapBtn.addEventListener('click', triggerSwap, { signal });
  prevBtn.addEventListener('click', () => selectPair(pairIdx - 1), { signal });
  nextBtn.addEventListener('click', () => selectPair(pairIdx + 1), { signal });
  pickBtns.forEach((b) =>
    b.addEventListener(
      'click',
      (e) => {
        const idx = Number(e.currentTarget.getAttribute('data-pair-idx')) || 0;
        selectPair(idx);
      },
      { signal },
    ),
  );

  const ro = new ResizeObserver(paintLens);
  ro.observe(stage);

  signal?.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      foot.remove();
      stage.replaceWith(deck);
    },
    { once: true },
  );

  syncMedia();
  paintLens();
}
