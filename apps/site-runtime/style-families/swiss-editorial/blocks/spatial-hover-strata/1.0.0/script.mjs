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

export function init({ root, params, signal, reducedMotion }) {
  if (!root || signal?.aborted) return;
  const host = root.querySelector('.se-shs');
  const ssrStage = root.querySelector('.se-shs-stage');
  if (!host || !ssrStage) return;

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

  const rawItems = Array.from(ssrStage.querySelectorAll('.se-shs-col'))
    .map((fig, idx) => {
      const img = fig.querySelector('img');
      if (!img) return null;
      const link = fig.querySelector('.se-shs-link');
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
        title: fig.querySelector('.se-shs-item-title')?.textContent?.trim() || '',
        caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: fig.querySelector('.se-exif')?.textContent?.trim() || '',
        href,
      };
    })
    .filter(Boolean);

  if (rawItems.length === 0) return;

  const strataShift = params?.strataShift === 'stepped' ? 'stepped' : 'wave';
  const strataGap = params?.strataGap === 'open' ? 'open' : 'hairline';
  const showCaptions = params?.showCaptions !== false;

  const optical = el('div', 'se-shs-optical', inst, {
    'data-hover': 'false',
    'data-gap': strataGap,
    tabindex: '0',
    role: 'button',
    'aria-label': tr(
      '纵深切片视差画面，移动指针触发光柱涟漪，点击切换作品',
      '縱深切片視差畫面，移動指標觸發光柱漣漪，點擊切換作品',
      'Optical slice stage; move pointer to ripple columns, click to cascade next work',
      '光学スリット視差ステージ・ポインタで揺らぎ、クリックで次作へ',
    ),
  });

  const foot = el('div', 'se-shs-foot', inst);
  const infoEl = el('div', 'se-shs-info', inst);
  const monoEl = el('span', 'se-shs-mono', inst);
  const titleEl = el('h3', 'se-shs-title', inst);
  const capEl = el('p', 'se-shs-cap', inst);
  const exifEl = el('p', 'se-shs-exif', inst);
  infoEl.append(monoEl, titleEl, capEl, exifEl);

  const ctrlEl = el('div', 'se-shs-ctrl', inst);
  const picksRow = el('div', 'se-shs-acts', inst);
  const pickBtns = rawItems.map((it, i) => {
    const b = el('button', i === 0 ? 'se-shs-pill is-active' : 'se-shs-pill', inst, {
      type: 'button',
      'data-pick': String(i),
      'aria-pressed': i === 0 ? 'true' : 'false',
    });
    b.textContent = it.counter;
    picksRow.append(b);
    return b;
  });
  if (rawItems.length <= 1) picksRow.hidden = true;

  const actionRow = el('div', 'se-shs-acts', inst);
  const prevBtn = el('button', 'se-shs-pill', inst, {
    type: 'button',
    'aria-label': tr('上一幅', '上一幅', 'Previous', '前へ'),
  });
  prevBtn.textContent = '←';
  const nextBtn = el('button', 'se-shs-pill', inst, {
    type: 'button',
    'aria-label': tr('下一幅', '下一幅', 'Next', '次へ'),
  });
  nextBtn.textContent = '→';
  const detailLink = el('a', 'se-shs-detail', inst, { hidden: '' });
  detailLink.textContent = tr('作品详情 ↗', '作品詳情 ↗', 'Work Detail ↗', '作品詳細 ↗');

  if (rawItems.length > 1) actionRow.append(prevBtn, nextBtn);
  actionRow.append(detailLink);
  if (!picksRow.hidden) ctrlEl.append(picksRow);
  ctrlEl.append(actionRow);
  foot.append(infoEl, ctrlEl);

  ssrStage.replaceWith(optical, foot);

  let cols = [];
  let curIdx = 0;
  let ptrX = -1;
  let ptrY = 0.5;
  let hoverActive = false;
  let rafId = 0;
  let settleTimer = 0;

  function sliceCount() {
    return (window.innerWidth || 1200) <= 860 ? 5 : 7;
  }

  function syncFooter(idx) {
    const n = rawItems.length;
    const safe = ((idx % n) + n) % n;
    curIdx = safe;
    const it = rawItems[safe];
    monoEl.textContent = `${it.counter} / ${String(n).padStart(2, '0')}`;
    titleEl.textContent = it.title || it.caption || it.counter;

    capEl.textContent = it.caption || '';
    capEl.hidden = !showCaptions || !it.caption;

    exifEl.textContent = it.exifLine || '';
    exifEl.hidden = !showCaptions || !it.exifLine;

    if (it.href) {
      detailLink.href = it.href;
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }

    pickBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === safe));
      b.classList.toggle('is-active', i === safe);
    });
  }

  function alignSlices() {
    const stageRect = optical.getBoundingClientRect();
    const sw = Math.max(280, stageRect.width || optical.clientWidth || 1200);
    cols.forEach((col) => {
      const left = col.el.getBoundingClientRect().left - stageRect.left;
      col.backImg.style.inlineSize = `${sw.toFixed(2)}px`;
      col.backImg.style.left = `${(-left).toFixed(2)}px`;
      col.frontImg.style.inlineSize = `${sw.toFixed(2)}px`;
      col.frontImg.style.left = `${(-left).toFixed(2)}px`;
    });
  }

  function buildSlices() {
    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = 0;
    }
    const n = sliceCount();
    const item = rawItems[curIdx] || rawItems[0];
    optical.replaceChildren();
    cols = [];

    for (let i = 0; i < n; i += 1) {
      const colEl = el('div', 'se-shs-slice', inst, { 'data-slice': String(i) });
      const curtain = el('div', 'se-shs-curtain', inst);
      const backLayer = el('div', 'se-shs-layer is-back', inst);
      const backImg = el('img', '', inst, {
        src: item.src,
        alt: i === 0 ? item.alt : '',
        loading: 'eager',
        decoding: 'async',
      });
      backLayer.append(backImg);

      const frontLayer = el('div', 'se-shs-layer is-front', inst, { 'aria-hidden': 'true' });
      const frontImg = el('img', '', inst, {
        src: item.src,
        alt: '',
        loading: 'eager',
        decoding: 'async',
      });
      frontLayer.append(frontImg);

      curtain.append(backLayer, frontLayer);
      colEl.append(curtain);
      optical.append(colEl);

      cols.push({
        i,
        el: colEl,
        curtain,
        frontLayer,
        backImg,
        frontImg,
        curY: 0,
        tgtY: 0,
        curS: 1,
        tgtS: 1,
      });
    }
    alignSlices();
    syncFooter(curIdx);
  }

  function transitionTo(nextIdx, dirHint = 1) {
    if (rawItems.length <= 1) return;
    const nItems = rawItems.length;
    const safe = ((nextIdx % nItems) + nItems) % nItems;
    if (safe === curIdx && !settleTimer) return;

    if (settleTimer) {
      clearTimeout(settleTimer);
      settleTimer = 0;
      cols.forEach((col) => {
        col.backImg.src = col.frontImg.src;
        col.frontLayer.style.transition = 'none';
        col.frontLayer.style.clipPath = 'inset(100% 0 0 0)';
        col.frontLayer.style.opacity = '0';
      });
    }

    const item = rawItems[safe];
    syncFooter(safe);

    if (reducedMotion) {
      cols.forEach((col, i) => {
        col.backImg.src = item.src;
        if (i === 0) col.backImg.alt = item.alt;
        col.frontImg.src = item.src;
        col.frontLayer.style.opacity = '0';
      });
      return;
    }

    const n = cols.length;
    const startClip = dirHint >= 0 ? 'inset(100% 0 0 0)' : 'inset(0 0 100% 0)';
    cols.forEach((col) => {
      col.frontImg.src = item.src;
      col.frontLayer.style.transition = 'none';
      col.frontLayer.style.clipPath = startClip;
      col.frontLayer.style.opacity = '1';
    });
    void optical.offsetWidth;

    let maxDelay = 0;
    const mid = (n - 1) / 2;
    cols.forEach((col, i) => {
      const delay =
        strataShift === 'stepped'
          ? Math.round((dirHint >= 0 ? i : n - 1 - i) * 44)
          : Math.round(Math.abs(i - mid) * 58);
      if (delay > maxDelay) maxDelay = delay;
      col.frontLayer.style.transition = `clip-path 500ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`;
      col.frontLayer.style.clipPath = 'inset(0% 0 0 0)';
    });

    settleTimer = window.setTimeout(() => {
      settleTimer = 0;
      if (signal?.aborted) return;
      cols.forEach((col, i) => {
        col.backImg.src = item.src;
        if (i === 0) col.backImg.alt = item.alt;
        col.frontLayer.style.transition = 'none';
        col.frontLayer.style.opacity = '0';
      });
    }, maxDelay + 540);
  }

  function requestTick() {
    if (signal?.aborted || rafId) return;
    rafId = requestAnimationFrame(tick);
  }

  function tick() {
    rafId = 0;
    if (signal?.aborted) return;
    const n = cols.length || 1;
    let moving = false;
    cols.forEach((col, i) => {
      if (hoverActive && !reducedMotion) {
        const centerU = (i + 0.5) / n;
        const dist = Math.abs(centerU - ptrX);
        const wave = Math.exp(-Math.pow(dist * 3.8, 2));
        const verticalBias = (ptrY - 0.5) * 28;
        if (strataShift === 'stepped') {
          const stepOffset = (i - (n - 1) * 0.5) * 6;
          col.tgtY = stepOffset * (1 - wave * 0.5) + verticalBias * 0.65;
        } else {
          const phase = Math.sin((centerU - ptrX) * Math.PI * 2.2);
          col.tgtY = (1 - wave) * phase * 18 + (1 - wave * 0.65) * verticalBias * 0.55;
        }
        col.tgtS = 1 + wave * 0.024;
      } else {
        col.tgtY = 0;
        col.tgtS = 1;
      }
      col.curY += (col.tgtY - col.curY) * 0.16;
      col.curS += (col.tgtS - col.curS) * 0.16;
      if (Math.abs(col.tgtY - col.curY) > 0.08 || Math.abs(col.tgtS - col.curS) > 0.0005) {
        moving = true;
      }
      col.curtain.style.transform = `translate3d(0, ${col.curY.toFixed(2)}px, 0) scale(${col.curS.toFixed(4)})`;
    });
    if (moving) requestTick();
  }

  optical.addEventListener(
    'pointermove',
    (e) => {
      if (reducedMotion) return;
      const rect = optical.getBoundingClientRect();
      ptrX = clamp01((e.clientX - rect.left) / Math.max(1, rect.width));
      ptrY = clamp01((e.clientY - rect.top) / Math.max(1, rect.height));
      hoverActive = true;
      optical.setAttribute('data-hover', 'true');
      requestTick();
    },
    { signal },
  );

  optical.addEventListener(
    'pointerleave',
    () => {
      hoverActive = false;
      optical.setAttribute('data-hover', 'false');
      if (!reducedMotion) requestTick();
    },
    { signal },
  );

  optical.addEventListener(
    'click',
    (e) => {
      const rect = optical.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(1, rect.width);
      const dir = relX < 0.28 ? -1 : 1;
      transitionTo(curIdx + dir, dir);
    },
    { signal },
  );

  optical.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight' || e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        transitionTo(curIdx + 1, 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        transitionTo(curIdx - 1, -1);
      }
    },
    { signal },
  );

  pickBtns.forEach((b) =>
    b.addEventListener(
      'click',
      (e) => {
        const idx = Number(e.currentTarget.getAttribute('data-pick')) || 0;
        transitionTo(idx, idx >= curIdx ? 1 : -1);
      },
      { signal },
    ),
  );
  prevBtn.addEventListener('click', () => transitionTo(curIdx - 1, -1), { signal });
  nextBtn.addEventListener('click', () => transitionTo(curIdx + 1, 1), { signal });

  let lastCount = sliceCount();
  const ro = new ResizeObserver(() => {
    const nextCount = sliceCount();
    if (nextCount !== lastCount) {
      lastCount = nextCount;
      buildSlices();
    } else {
      alignSlices();
    }
  });
  ro.observe(optical);

  signal?.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (settleTimer) clearTimeout(settleTimer);
      ro.disconnect();
      foot.remove();
      optical.replaceWith(ssrStage);
    },
    { once: true },
  );

  buildSlices();
}
