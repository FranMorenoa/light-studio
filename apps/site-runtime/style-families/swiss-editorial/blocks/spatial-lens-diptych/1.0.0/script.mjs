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
  const host = root.querySelector('.se-sld');
  const ssrStage = root.querySelector('.se-sld-stage');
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

  const rawItems = Array.from(ssrStage.querySelectorAll('.se-sld-col'))
    .map((fig, idx) => {
      const img = fig.querySelector('img');
      if (!img) return null;
      const link = fig.querySelector('.se-sld-link');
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
        title: fig.querySelector('.se-sld-item-title')?.textContent?.trim() || '',
        caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: fig.querySelector('.se-exif')?.textContent?.trim() || '',
        href,
      };
    })
    .filter(Boolean);

  if (rawItems.length === 0) return;

  const panelItems = rawItems.slice(0, 6);
  const n = panelItems.length;
  const gentleBias = params?.splitBias === 'gentle';
  const tallHeight = params?.panelHeight === 'tall';
  const showLabels = params?.showLabels !== false;

  const stage = el('div', 'se-sld-elastic', inst, {
    'data-solo': 'false',
    'data-height': tallHeight ? 'tall' : 'cinema',
    role: 'region',
    'aria-label': tr(
      '弹性分屏焦点舞台，移动指针扩展悬停画面，点击进入全幅精读',
      '彈性分割焦點舞台，移動指標擴展懸停畫面，點擊進入全幅精讀',
      'Elastic split-focus stage; glide pointer to expand panel, click for solo focus',
      '弾性分割フォーカスステージ・ホバーで拡張、クリックで単独表示',
    ),
  });

  const panelRefs = panelItems.map((item, i) => {
    const btn = el('button', 'se-sld-panel', inst, {
      type: 'button',
      'data-idx': String(i),
      'aria-pressed': 'false',
      'aria-label': `${item.counter}${item.title ? ' · ' + item.title : ''}`,
    });
    const img = el('img', '', inst, {
      src: item.src,
      alt: item.alt,
      loading: 'eager',
      decoding: 'async',
    });
    if (item.width) img.width = item.width;
    if (item.height) img.height = item.height;
    const scrim = el('div', 'se-sld-scrim', inst, { 'aria-hidden': 'true' });
    const tag = el('span', 'se-sld-tag', inst);
    const mono = el('span', 'se-sld-tag-mono', inst);
    mono.textContent = item.counter;
    const titleSpan = el('strong', 'se-sld-tag-title', inst);
    const labelText = item.title || item.caption;
    titleSpan.textContent = labelText;
    titleSpan.hidden = !labelText;
    tag.append(mono, titleSpan);
    btn.append(img, scrim, tag);
    stage.append(btn);
    return { btn, img, item };
  });

  const focusBar = el('div', 'se-sld-focusbar', inst);
  const topBar = el('div', 'se-sld-focusbar-top', inst);
  const backBtn = el('button', 'se-sld-pill', inst, { type: 'button' });
  backBtn.textContent = tr('← 恢复分屏', '← 恢復分割', '← Restore Split', '← 分割に戻す');
  const stepActs = el('div', 'se-sld-acts', inst);
  const prevBtn = el('button', 'se-sld-pill', inst, {
    type: 'button',
    'aria-label': tr('上一幅', '上一幅', 'Previous', '前へ'),
  });
  prevBtn.textContent = '←';
  const nextBtn = el('button', 'se-sld-pill', inst, {
    type: 'button',
    'aria-label': tr('下一幅', '下一幅', 'Next', '次へ'),
  });
  nextBtn.textContent = '→';
  if (n > 1) stepActs.append(prevBtn, nextBtn);
  topBar.append(backBtn, stepActs);

  const soloFoot = el('div', 'se-sld-solo-foot', inst);
  const soloCopy = el('div', 'se-sld-solo-copy', inst);
  const sMonoEl = el('span', 'se-sld-solo-mono', inst);
  const sTitleEl = el('h4', 'se-sld-solo-title', inst);
  const sCapEl = el('p', 'se-sld-solo-cap', inst);
  soloCopy.append(sMonoEl, sTitleEl, sCapEl);

  const soloActs = el('div', 'se-sld-acts', inst);
  const detailLink = el('a', 'se-sld-detail', inst, { hidden: '' });
  detailLink.textContent = tr('作品详情 ↗', '作品詳情 ↗', 'Work Detail ↗', '作品詳細 ↗');
  soloActs.append(detailLink);
  soloFoot.append(soloCopy, soloActs);

  focusBar.append(topBar, soloFoot);
  stage.append(focusBar);

  ssrStage.replaceWith(stage);

  let weights = Array.from({ length: n }, () => 1);
  let targetW = Array.from({ length: n }, () => 1);
  let soloIdx = -1;
  let hoverIdx = -1;
  let ptrNorm = 0.5;
  let rafId = 0;

  function syncSoloMeta(idx) {
    const item = panelItems[idx] || panelItems[0];
    sMonoEl.textContent = `${item.counter} / ${String(n).padStart(2, '0')}`;
    sTitleEl.textContent = item.title || item.caption || item.counter;

    const parts = [item.caption, item.exifLine].filter(Boolean);
    const subText = parts.join(' — ');
    sCapEl.textContent = subText;
    sCapEl.hidden = !showLabels || !subText;

    if (item.href) {
      detailLink.href = item.href;
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }
  }

  function applyWeights() {
    for (let i = 0; i < n; i += 1) {
      const ref = panelRefs[i];
      ref.btn.style.flexGrow = weights[i].toFixed(4);
      ref.btn.classList.toggle('is-dim', soloIdx < 0 && hoverIdx >= 0 && hoverIdx !== i);
      ref.btn.classList.toggle('is-collapsed', soloIdx >= 0 && soloIdx !== i);
      ref.btn.setAttribute('aria-pressed', String(soloIdx === i));
      if (!reducedMotion) {
        const shift = soloIdx >= 0 ? 0 : (ptrNorm - 0.5) * (i === hoverIdx ? -3.5 : 2.2);
        const sc = soloIdx === i ? 1.0 : hoverIdx === i ? 1.02 : 1.06;
        ref.img.style.transform = `translate3d(${shift.toFixed(2)}%, 0, 0) scale(${sc.toFixed(3)})`;
      } else {
        ref.img.style.transform = 'none';
      }
    }
  }

  function requestTick() {
    if (signal?.aborted || rafId) return;
    rafId = requestAnimationFrame(tick);
  }

  function tick() {
    rafId = 0;
    if (signal?.aborted) return;
    const lerp = reducedMotion ? 1 : 0.16;
    let moving = false;
    for (let i = 0; i < n; i += 1) {
      const d = targetW[i] - weights[i];
      if (Math.abs(d) > 0.003) {
        weights[i] += d * lerp;
        moving = true;
      } else {
        weights[i] = targetW[i];
      }
    }
    applyWeights();
    if (moving) requestTick();
  }

  function setSolo(idx) {
    if (n <= 1 && idx >= 0 && soloIdx === 0) {
      idx = -1;
    }
    soloIdx = idx;
    const isSolo = soloIdx >= 0;
    stage.setAttribute('data-solo', String(isSolo));
    if (isSolo) {
      targetW = panelItems.map((_, i) => (i === soloIdx ? 10 : 0.0001));
      syncSoloMeta(soloIdx);
    } else {
      targetW = Array.from({ length: n }, () => 1);
    }
    if (reducedMotion) {
      weights = [...targetW];
      applyWeights();
    } else {
      requestTick();
    }
  }

  stage.addEventListener(
    'pointermove',
    (e) => {
      if (soloIdx >= 0 || reducedMotion || n <= 1) return;
      if ((window.innerWidth || 1200) <= 767) return;
      const rect = stage.getBoundingClientRect();
      ptrNorm = clamp01((e.clientX - rect.left) / Math.max(1, rect.width));
      const col = e.target.closest('.se-sld-panel');
      hoverIdx = col
        ? Number(col.getAttribute('data-idx'))
        : Math.min(n - 1, Math.floor(ptrNorm * n));
      const peak = gentleBias ? 2.4 : 4.8;
      targetW = panelItems.map((_, i) => {
        const center = (i + 0.5) / n;
        const dist = Math.abs(ptrNorm - center);
        return 0.72 + Math.exp(-(dist * dist) / (2 * 0.24 * 0.24)) * peak;
      });
      requestTick();
    },
    { signal },
  );

  stage.addEventListener(
    'pointerleave',
    () => {
      if (soloIdx >= 0) return;
      hoverIdx = -1;
      ptrNorm = 0.5;
      targetW = Array.from({ length: n }, () => 1);
      if (!reducedMotion) requestTick();
    },
    { signal },
  );

  stage.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('.se-sld-focusbar')) return;
      const col = e.target.closest('.se-sld-panel');
      if (!col) return;
      const idx = Number(col.getAttribute('data-idx')) || 0;
      if (soloIdx === idx) {
        setSolo(-1);
      } else {
        setSolo(idx);
      }
    },
    { signal },
  );

  backBtn.addEventListener('click', () => setSolo(-1), { signal });
  prevBtn.addEventListener(
    'click',
    () => {
      const next = soloIdx >= 0 ? (soloIdx - 1 + n) % n : 0;
      setSolo(next);
    },
    { signal },
  );
  nextBtn.addEventListener(
    'click',
    () => {
      const next = soloIdx >= 0 ? (soloIdx + 1) % n : 0;
      setSolo(next);
    },
    { signal },
  );

  window.addEventListener(
    'keydown',
    (e) => {
      if (soloIdx < 0) return;
      if (e.key === 'Escape') {
        setSolo(-1);
      } else if (e.key === 'ArrowRight' && n > 1) {
        setSolo((soloIdx + 1) % n);
      } else if (e.key === 'ArrowLeft' && n > 1) {
        setSolo((soloIdx - 1 + n) % n);
      }
    },
    { signal },
  );

  signal?.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      stage.replaceWith(ssrStage);
    },
    { once: true },
  );

  applyWeights();
}
