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

const LAYOUT_OFFSETS = [
  { x: -190, y: -30, scale: 1.08, depth: 1.0 },
  { x: 280, y: -115, scale: 0.96, depth: 1.0 },
  { x: 295, y: 245, scale: 0.94, depth: 0.88 },
  { x: -290, y: 285, scale: 0.88, depth: 0.88 },
  { x: -720, y: -140, scale: 0.96, depth: 1.0 },
  { x: 750, y: 55, scale: 0.98, depth: 1.0 },
  { x: -690, y: 285, scale: 0.9, depth: 0.88 },
  { x: 730, y: -355, scale: 0.92, depth: 0.88 },
  { x: -240, y: -365, scale: 0.92, depth: 1.0 },
  { x: 255, y: -455, scale: 0.86, depth: 0.88 },
  { x: -740, y: -485, scale: 0.88, depth: 1.0 },
  { x: 755, y: 445, scale: 0.9, depth: 1.0 },
];

function computePlateCoord(idx, total) {
  if (total === 1) return { x: 0, y: 0, scale: 1.25, depth: 1.0 };
  if (idx < LAYOUT_OFFSETS.length) return LAYOUT_OFFSETS[idx];
  const ring = Math.floor((idx - LAYOUT_OFFSETS.length) / 6) + 2;
  const angle = idx * 2.3999632;
  const rx = Math.cos(angle) * 420 * ring;
  const ry = Math.sin(angle) * 280 * ring;
  return { x: rx, y: ry, scale: 0.88, depth: idx % 2 === 0 ? 1.0 : 0.88 };
}

export function init({ root, params, signal, reducedMotion }) {
  if (!root || signal?.aborted) return;
  const host = root.querySelector('.se-sfc');
  const viewport = root.querySelector('.se-sfc-viewport');
  if (!host || !viewport) return;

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

  const rawItems = Array.from(viewport.querySelectorAll('.se-sfc-print'))
    .map((fig, idx) => {
      const img = fig.querySelector('img');
      if (!img) return null;
      const w = Number(img.getAttribute('width')) || 0;
      const h = Number(img.getAttribute('height')) || 0;
      const link = fig.querySelector('.se-sfc-link');
      const href =
        link && !link.hasAttribute('data-psb-no-link') ? link.getAttribute('href') || '' : '';
      return {
        idx,
        src: pickBestSrc(img),
        alt: img.getAttribute('alt') || '',
        width: w,
        height: h,
        ratio: w > 0 && h > 0 ? w / h : 1.5,
        counter:
          fig.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
        title: fig.querySelector('.se-sfc-item-title')?.textContent?.trim() || '',
        caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: fig.querySelector('.se-exif')?.textContent?.trim() || '',
        href,
      };
    })
    .filter(Boolean);

  if (rawItems.length === 0) return;

  const dense = params?.canvasDensity === 'compact';
  const feather = params?.edgeFeather === 'crisp' ? 'crisp' : 'soft';
  const showCaptions = params?.showCaptions !== false;

  const stage = el('div', 'se-sfc-stage', inst, {
    tabindex: '0',
    role: 'region',
    'data-feather': feather,
    'aria-label': tr(
      '无限二维无边漫游展厅，按住拖曳向任意方向漫游',
      '無限二維無邊漫遊展廳，按住拖曳向任意方向漫遊',
      'Infinite 2D gallery canvas; drag in any direction to pan',
      '無限2Dギャラリーキャンバス・全方向ドラッグで移動',
    ),
  });

  const nodes = rawItems.map((item, idx) => {
    const coord = computePlateCoord(idx, rawItems.length);
    const btn = el('button', idx === 0 ? 'se-sfc-plate is-active' : 'se-sfc-plate', inst, {
      type: 'button',
      'data-idx': String(idx),
      'aria-pressed': idx === 0 ? 'true' : 'false',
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
    const tag = el('span', 'se-sfc-platetag', inst);
    const labelPart = item.title || item.caption;
    tag.textContent = labelPart ? `${item.counter} · ${labelPart}` : item.counter;
    if (!showCaptions) tag.hidden = true;
    btn.append(img, tag);
    stage.append(btn);
    return { idx, item, coord, el: btn, w: 300, h: 200 };
  });

  const foot = el('div', 'se-sfc-foot', inst);
  const infoEl = el('div', 'se-sfc-info', inst);
  const monoEl = el('span', 'se-sfc-mono', inst);
  const titleEl = el('h3', 'se-sfc-title', inst);
  const capEl = el('p', 'se-sfc-cap', inst);
  const exifEl = el('p', 'se-sfc-exif', inst);
  infoEl.append(monoEl, titleEl, capEl, exifEl);

  const actsEl = el('div', 'se-sfc-acts', inst);
  const prevBtn = el('button', 'se-sfc-pill', inst, {
    type: 'button',
    'aria-label': tr('上一幅作品', '上一幅作品', 'Previous work', '前の作品'),
  });
  prevBtn.textContent = '←';
  const nextBtn = el('button', 'se-sfc-pill', inst, {
    type: 'button',
    'aria-label': tr('下一幅作品', '下一幅作品', 'Next work', '次の作品'),
  });
  nextBtn.textContent = '→';
  const centerBtn = el('button', 'se-sfc-pill', inst, { type: 'button' });
  centerBtn.textContent = tr('归中初景 ↺', '歸中初景 ↺', 'Center View ↺', '中央に戻す ↺');
  const detailLink = el('a', 'se-sfc-detail', inst, { hidden: '' });
  detailLink.textContent = tr('作品详情 ↗', '作品詳情 ↗', 'Work Detail ↗', '作品詳細 ↗');

  if (rawItems.length > 1) actsEl.append(prevBtn, nextBtn);
  actsEl.append(centerBtn, detailLink);
  foot.append(infoEl, actsEl);

  viewport.replaceWith(stage, foot);

  let activeIdx = 0;
  let camX = 0;
  let camY = 0;
  let tgtX = 0;
  let tgtY = 0;
  let vx = 0;
  let vy = 0;
  let glidingToTarget = false;
  let drag = null;
  let rafId = 0;

  function isGridMode() {
    return (window.innerWidth || 1200) <= 860 || Boolean(reducedMotion);
  }

  function wrapToroid(val, span) {
    const half = span * 0.5;
    let v = (val + half) % span;
    if (v < 0) v += span;
    return v - half;
  }

  function formatCoord(n) {
    const r = Math.round(n);
    return `${r >= 0 ? '+' : '-'}${String(Math.min(9999, Math.abs(r))).padStart(3, '0')}`;
  }

  function updateCoordText() {
    const nd = nodes[activeIdx];
    if (!nd) return;
    monoEl.textContent = `${nd.item.counter} / ${String(nodes.length).padStart(2, '0')} · X ${formatCoord(camX)} · Y ${formatCoord(camY)}`;
  }

  function syncFooter(idx) {
    const safe = ((idx % nodes.length) + nodes.length) % nodes.length;
    activeIdx = safe;
    const nd = nodes[safe];
    nodes.forEach((n, i) => {
      n.el.classList.toggle('is-active', i === safe);
      n.el.setAttribute('aria-pressed', String(i === safe));
    });
    updateCoordText();
    titleEl.textContent = nd.item.title || nd.item.caption || nd.item.counter;

    capEl.textContent = nd.item.caption || '';
    capEl.hidden = !showCaptions || !nd.item.caption;

    exifEl.textContent = nd.item.exifLine || '';
    exifEl.hidden = !showCaptions || !nd.item.exifLine;

    if (nd.item.href) {
      detailLink.href = nd.item.href;
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }
  }

  function sizePlates() {
    const grid = isGridMode();
    stage.setAttribute('data-layout', grid ? 'grid' : 'canvas');
    if (grid) {
      nodes.forEach((nd) => {
        nd.el.style.inlineSize = '';
        nd.el.style.blockSize = '';
        nd.el.style.transform = '';
        nd.el.style.zIndex = '';
      });
      return;
    }
    const sw = Math.max(640, stage.clientWidth || 1320);
    const baseSpan = Math.min(335, Math.max(235, sw * (dense ? 0.2 : 0.23)));
    nodes.forEach((nd) => {
      const r = Math.max(0.62, Math.min(2.35, nd.item.ratio || 1.5));
      let w = baseSpan * nd.coord.scale;
      let h = w / r;
      const maxH = (dense ? 270 : 305) * nd.coord.scale;
      if (h > maxH) {
        h = maxH;
        w = h * r;
      }
      nd.w = w;
      nd.h = h;
      nd.el.style.inlineSize = `${w.toFixed(1)}px`;
      nd.el.style.blockSize = `${h.toFixed(1)}px`;
    });
  }

  function paintCanvas() {
    if (isGridMode()) {
      updateCoordText();
      return;
    }
    const sw = Math.max(640, stage.clientWidth || 1320);
    const sh = Math.max(400, stage.clientHeight || 640);
    const spread = dense ? 0.82 : 1;
    const tileW = dense ? 1820 : 2140;
    const tileH = dense ? 1180 : 1400;

    nodes.forEach((nd) => {
      const depth = nd.coord.depth;
      const wx = wrapToroid(nd.coord.x * spread - camX * depth, tileW);
      const wy = wrapToroid(nd.coord.y * spread - camY * depth, tileH);
      const px = sw * 0.5 + wx - nd.w * 0.5;
      const py = sh * 0.5 + wy - nd.h * 0.5;
      const z = depth >= 0.95 ? 20 : 10;
      nd.el.style.zIndex = String(z);
      nd.el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0)`;
    });
    updateCoordText();
  }

  function requestTick() {
    if (signal?.aborted || rafId || isGridMode()) return;
    rafId = requestAnimationFrame(tick);
  }

  function tick() {
    rafId = 0;
    if (signal?.aborted || isGridMode()) return;
    if (glidingToTarget) {
      camX += (tgtX - camX) * 0.2;
      camY += (tgtY - camY) * 0.2;
      paintCanvas();
      if (Math.hypot(tgtX - camX, tgtY - camY) > 1.2) {
        requestTick();
      } else {
        camX = tgtX;
        camY = tgtY;
        glidingToTarget = false;
        paintCanvas();
      }
      return;
    }
    if (!drag && (Math.abs(vx) > 0.18 || Math.abs(vy) > 0.18)) {
      camX -= vx;
      camY -= vy;
      vx *= 0.91;
      vy *= 0.91;
      paintCanvas();
      requestTick();
    }
  }

  function focusItem(idx) {
    const safe = ((idx % nodes.length) + nodes.length) % nodes.length;
    syncFooter(safe);
    if (isGridMode()) return;
    const nd = nodes[safe];
    const spread = dense ? 0.82 : 1;
    vx = 0;
    vy = 0;
    tgtX = (nd.coord.x * spread) / nd.coord.depth;
    tgtY = (nd.coord.y * spread) / nd.coord.depth;
    glidingToTarget = true;
    requestTick();
  }

  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (isGridMode()) return;
      if (e.button !== undefined && e.button !== 0) return;
      glidingToTarget = false;
      vx = 0;
      vy = 0;
      const plateBtn = e.target.closest('.se-sfc-plate');
      drag = {
        id: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        moved: false,
        clickedIdx: plateBtn ? Number(plateBtn.getAttribute('data-idx')) : -1,
      };
      stage.classList.add('is-dragging');
      try {
        stage.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    },
    { signal },
  );

  stage.addEventListener(
    'pointermove',
    (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.lastX;
      const dy = e.clientY - drag.lastY;
      if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
        drag.moved = true;
      }
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      camX -= dx;
      camY -= dy;
      vx = dx;
      vy = dy;
      paintCanvas();
    },
    { signal },
  );

  const endDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const st = drag;
    drag = null;
    stage.classList.remove('is-dragging');
    if (!st.moved && st.clickedIdx >= 0) {
      focusItem(st.clickedIdx);
    } else {
      requestTick();
    }
  };

  stage.addEventListener('pointerup', endDrag, { signal });
  stage.addEventListener('pointercancel', endDrag, { signal });
  stage.addEventListener(
    'pointerover',
    (e) => {
      const btn = e.target.closest('.se-sfc-plate');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-idx')) || 0;
      if (idx !== activeIdx) syncFooter(idx);
    },
    { signal },
  );
  stage.addEventListener(
    'click',
    (e) => {
      if (!isGridMode()) return;
      const btn = e.target.closest('.se-sfc-plate');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-idx')) || 0;
      syncFooter(idx);
    },
    { signal },
  );
  stage.addEventListener(
    'keydown',
    (e) => {
      if (isGridMode()) return;
      const step = 160;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        camX -= step;
        paintCanvas();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        camX += step;
        paintCanvas();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        camY -= step;
        paintCanvas();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        camY += step;
        paintCanvas();
      }
    },
    { signal },
  );

  prevBtn.addEventListener('click', () => focusItem(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => focusItem(activeIdx + 1), { signal });
  centerBtn.addEventListener(
    'click',
    () => {
      syncFooter(0);
      if (isGridMode()) {
        camX = 0;
        camY = 0;
        updateCoordText();
        return;
      }
      vx = 0;
      vy = 0;
      tgtX = 0;
      tgtY = 0;
      glidingToTarget = true;
      requestTick();
    },
    { signal },
  );

  const ro = new ResizeObserver(() => {
    sizePlates();
    paintCanvas();
  });
  ro.observe(stage);

  signal?.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
      foot.remove();
      stage.replaceWith(viewport);
    },
    { once: true },
  );

  sizePlates();
  syncFooter(0);
  paintCanvas();
}
