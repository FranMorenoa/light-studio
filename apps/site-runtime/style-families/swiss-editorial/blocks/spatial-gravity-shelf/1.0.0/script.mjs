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
  const host = root.querySelector('.se-sgs');
  const rail = root.querySelector('.se-sgs-rail');
  if (!host || !rail) return;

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

  const rawItems = Array.from(rail.querySelectorAll('.se-sgs-item'))
    .map((fig, idx) => {
      const img = fig.querySelector('img');
      if (!img) return null;
      const w = Number(img.getAttribute('width')) || 0;
      const h = Number(img.getAttribute('height')) || 0;
      const link = fig.querySelector('.se-sgs-link');
      const href =
        link && !link.hasAttribute('data-psb-no-link') ? link.getAttribute('href') || '' : '';
      return {
        idx,
        src: pickBestSrc(img),
        alt: img.getAttribute('alt') || '',
        width: w,
        height: h,
        ratio: Math.max(0.66, Math.min(2.35, w > 0 && h > 0 ? w / h : 1.5)),
        counter:
          fig.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
        title: fig.querySelector('.se-sgs-item-title')?.textContent?.trim() || '',
        caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: fig.querySelector('.se-exif')?.textContent?.trim() || '',
        href,
      };
    })
    .filter(Boolean);

  if (rawItems.length === 0) return;

  const align = params?.shelfAlign === 'center' ? 'center' : 'baseline';
  const waveSubtle = params?.waveGain === 'subtle';
  const showCaptions = params?.showCaptions !== false;

  const head = el('div', 'se-sgs-head', inst);
  const headline = el('div', 'se-sgs-headline', inst);
  const monoEl = el('span', 'se-sgs-mono', inst);
  const titleEl = el('h3', 'se-sgs-title', inst);
  headline.append(monoEl, titleEl);

  const acts = el('div', 'se-sgs-acts', inst);
  const prevBtn = el('button', 'se-sgs-pill', inst, {
    type: 'button',
    'aria-label': tr('上一幅', '上一幅', 'Previous', '前へ'),
  });
  prevBtn.textContent = '←';
  const nextBtn = el('button', 'se-sgs-pill', inst, {
    type: 'button',
    'aria-label': tr('下一幅', '下一幅', 'Next', '次へ'),
  });
  nextBtn.textContent = '→';
  const detailLink = el('a', 'se-sgs-detail', inst, { hidden: '' });
  detailLink.textContent = tr('作品详情 ↗', '作品詳情 ↗', 'Work Detail ↗', '作品詳細 ↗');

  if (rawItems.length > 1) acts.append(prevBtn, nextBtn);
  acts.append(detailLink);
  head.append(headline, acts);

  const stage = el('div', 'se-sgs-stage', inst, {
    'data-align': align,
    tabindex: '0',
    role: 'region',
    'aria-label': tr(
      '弹性放大画廊书架，水平移动指针放大检阅，点击任意作品聚焦',
      '彈性放大畫廊書架，水平移動指標放大檢閱，點擊任意作品聚焦',
      'Elastic gallery shelf; sweep pointer across to magnify, click any frame to focus',
      '弾性ギャラリーシェルフ・横移動で拡大、クリックで選択',
    ),
  });

  const isMobile = () => (window.innerWidth || 1200) <= 767;
  let focusIdx = isMobile() ? 0 : Math.min(rawItems.length - 1, Math.floor(rawItems.length / 2));
  let curFocus = focusIdx;
  let tgtFocus = focusIdx;
  let rafId = 0;

  const nodes = rawItems.map((item, i) => {
    const btn = el('button', i === focusIdx ? 'se-sgs-btn is-hot' : 'se-sgs-btn', inst, {
      type: 'button',
      'data-idx': String(i),
      'aria-pressed': i === focusIdx ? 'true' : 'false',
      'aria-label': `${item.counter}${item.title ? ' · ' + item.title : ''}`,
    });
    const media = el('span', 'se-sgs-media', inst);
    media.style.aspectRatio = item.ratio.toFixed(4);
    const img = el('img', '', inst, {
      src: item.src,
      alt: item.alt,
      loading: 'eager',
      decoding: 'async',
    });
    if (item.width) img.width = item.width;
    if (item.height) img.height = item.height;
    media.append(img);

    const num = el('span', 'se-sgs-num', inst);
    num.textContent = item.counter;
    btn.append(media, num);
    stage.append(btn);
    return { i, item, el: btn };
  });

  const bottom = el('div', 'se-sgs-bottom', inst);
  const capEl = el('p', 'se-sgs-cap', inst);
  const exifEl = el('span', 'se-sgs-exif', inst);
  bottom.append(capEl, exifEl);

  rail.replaceWith(head, stage, bottom);

  function syncMeta(idx) {
    const n = nodes.length;
    const safe = ((idx % n) + n) % n;
    focusIdx = safe;
    const item = nodes[safe].item;

    monoEl.textContent = `${item.counter} / ${String(n).padStart(2, '0')}`;
    titleEl.textContent = item.title || item.caption || item.counter;

    capEl.textContent = item.caption || '';
    capEl.hidden = !showCaptions || !item.caption;

    exifEl.textContent = item.exifLine || '';
    exifEl.hidden = !showCaptions || !item.exifLine;

    if (item.href) {
      detailLink.href = item.href;
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }

    nodes.forEach((nd, i) => {
      nd.el.classList.toggle('is-hot', i === safe);
      nd.el.setAttribute('aria-pressed', String(i === safe));
    });
  }

  function paintShelf() {
    if (isMobile()) {
      nodes.forEach((nd) => {
        nd.el.style.flexGrow = '';
        nd.el.style.opacity = '';
      });
      return;
    }
    if (nodes.length === 1) {
      nodes[0].el.style.flexGrow = '1';
      nodes[0].el.style.maxInlineSize = '62rem';
      nodes[0].el.style.marginInline = 'auto';
      nodes[0].el.style.opacity = '1';
      return;
    }
    const peak = waveSubtle ? 1.45 : 2.75;
    const sigma = 1.15;
    nodes.forEach((nd, i) => {
      const dist = i - curFocus;
      const g = Math.exp(-Math.pow(dist / sigma, 2));
      const w = 1 + peak * g;
      const op = 0.56 + g * 0.44;
      nd.el.style.flexGrow = w.toFixed(3);
      nd.el.style.opacity = op.toFixed(3);
    });
  }

  function requestTick() {
    if (signal?.aborted || rafId) return;
    rafId = requestAnimationFrame(tick);
  }

  function tick() {
    rafId = 0;
    if (signal?.aborted) return;
    const diff = tgtFocus - curFocus;
    if (Math.abs(diff) > 0.004) {
      curFocus += diff * (reducedMotion ? 1 : 0.16);
      const near = Math.max(0, Math.min(nodes.length - 1, Math.round(curFocus)));
      if (near !== focusIdx) syncMeta(near);
      paintShelf();
      requestTick();
    } else {
      curFocus = tgtFocus;
      paintShelf();
    }
  }

  function stepTo(idx) {
    const n = nodes.length || 1;
    const next = ((idx % n) + n) % n;
    tgtFocus = next;
    syncMeta(next);
    if (reducedMotion) {
      curFocus = next;
      paintShelf();
    } else {
      requestTick();
    }
    if (isMobile()) {
      nodes[next]?.el.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  }

  stage.addEventListener(
    'pointermove',
    (e) => {
      if (isMobile() || reducedMotion || nodes.length <= 1) return;
      const rect = stage.getBoundingClientRect();
      const u = clamp01((e.clientX - rect.left) / Math.max(1, rect.width));
      tgtFocus = u * (nodes.length - 1);
      requestTick();
    },
    { signal },
  );

  stage.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest('.se-sgs-btn');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-idx')) || 0;
      stepTo(idx);
    },
    { signal },
  );

  stage.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepTo(focusIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepTo(focusIdx - 1);
      }
    },
    { signal },
  );

  stage.addEventListener(
    'scroll',
    () => {
      if (!isMobile() || !nodes.length) return;
      const rect = stage.getBoundingClientRect();
      const centerX = rect.left + rect.width * 0.5;
      let bestIdx = focusIdx;
      let bestDist = Infinity;
      nodes.forEach((nd, i) => {
        const r = nd.el.getBoundingClientRect();
        const d = Math.abs(r.left + r.width * 0.5 - centerX);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      });
      if (bestIdx !== focusIdx) syncMeta(bestIdx);
    },
    { signal, passive: true },
  );

  prevBtn.addEventListener('click', () => stepTo(focusIdx - 1), { signal });
  nextBtn.addEventListener('click', () => stepTo(focusIdx + 1), { signal });

  const ro = new ResizeObserver(paintShelf);
  ro.observe(stage);

  signal?.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      head.remove();
      bottom.remove();
      stage.replaceWith(rail);
    },
    { once: true },
  );

  syncMeta(focusIdx);
  paintShelf();
}
