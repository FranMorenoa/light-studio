export function init({ root, params, signal }) {
  const setAriaState = (n, k, v) => {
    const s = String(v);
    if (k === 'pressed') {
      n.setAttribute('aria-pressed', s);
      n.setAttribute('data-pressed', s);
    } else if (k === 'selected') {
      n.setAttribute('aria-selected', s);
      n.setAttribute('data-selected', s);
    } else if (k === 'expanded') {
      n.setAttribute('aria-expanded', s);
      n.setAttribute('data-expanded', s);
    } else if (k === 'current') {
      n.setAttribute('aria-current', s);
      n.setAttribute('data-current', s);
    }
  };
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const makeTag = (tag) => {
    switch (tag) {
      case 'button':
        return document.createElement('button');
      case 'span':
        return document.createElement('span');
      case 'img':
        return document.createElement('img');
      case 'code':
        return document.createElement('code');
      case 'p':
        return document.createElement('p');
      case 'figure':
        return document.createElement('figure');
      case 'figcaption':
        return document.createElement('figcaption');
      case 'aside':
        return document.createElement('aside');
      case 'nav':
        return document.createElement('nav');
      case 'article':
        return document.createElement('article');
      case 'strong':
        return document.createElement('strong');
      case 'small':
        return document.createElement('small');
      case 'dl':
        return document.createElement('dl');
      case 'dt':
        return document.createElement('dt');
      case 'dd':
        return document.createElement('dd');
      default:
        return document.createElement('div');
    }
  };
  const el = (tag, cls, text) => {
    const node = makeTag(tag);
    if (inst) node.setAttribute('data-psb-instance', inst);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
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

  const platesWrap = root.querySelector('.se-dslc-plates');
  const rail = root.querySelector('.se-dslc-rail');
  const plates = Array.from(root.querySelectorAll('.se-dslc-plate'));
  if (!platesWrap || !rail || plates.length === 0) return;

  const left = el('div', 'se-dslc-left');
  platesWrap.parentNode.insertBefore(left, platesWrap);
  left.append(platesWrap);

  const bestSrc = (img) => {
    const ss = img?.getAttribute('srcset') || '';
    let url = img?.currentSrc || img?.getAttribute('src') || '';
    let bestW = 0;
    for (const part of ss.split(',')) {
      const tokens = part.trim().split(/\s+/);
      const u = tokens[0];
      const w = parseInt(tokens[1] || '0', 10);
      if (u && w > bestW) {
        bestW = w;
        url = u;
      }
    }
    return url;
  };

  const lensBox = el('div', 'se-dslc-lensbox');
  const lensHead = el('div', 'se-dslc-lenshead');
  const badge = el('span', 'se-kicker', '3.0× · 2400PX');
  const pinBtn = el(
    'button',
    'se-dslc-btn',
    tr('实时跟随 · 锁定', '即時跟隨 · 鎖定', 'LIVE · PIN', '連動中 · 固定'),
  );
  pinBtn.type = 'button';
  setAriaState(pinBtn, 'pressed', 'false');
  lensHead.append(badge, pinBtn);

  const lens = el('div', 'se-dslc-lens');
  const cross = el('span', 'se-dslc-cross');
  cross.setAttribute('aria-hidden', 'true');
  lens.append(cross);

  const telemetry = el('div', 'se-dslc-telemetry');
  const xyEl = el('span', '', 'X 50% · Y 50%');
  const resEl = el('span', '', '');
  telemetry.append(xyEl, resEl);

  const ctrls = el('div', 'se-dslc-ctrls');
  const resetBtn = el('button', 'se-dslc-btn', tr('靶心归中', '靶心歸中', 'Center', '中央に戻す'));
  resetBtn.type = 'button';
  const tapBtn = el(
    'button',
    'se-dslc-btn',
    tr('原图放大镜', '原圖放大鏡', 'Zoom 2×', '2倍ルーペ'),
  );
  tapBtn.type = 'button';
  setAriaState(tapBtn, 'pressed', 'false');
  ctrls.append(resetBtn, tapBtn);

  lensBox.append(lensHead, lens, telemetry, ctrls);
  rail.prepend(lensBox);

  const setVar = (node, name, val) => {
    node.style.setProperty(name, val);
    if (inst && name.startsWith('--')) {
      node.style.setProperty(`--${inst}-${name.slice(2)}`, val);
    }
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const initY = params?.cropFocus === 'upper-third' ? 0.3 : 0.5;
  let activeIdx = 0;
  let curX = 0.5;
  let curY = initY;
  let pinned = false;
  let tapZoom = false;
  let rwFrac = 0.22;
  let rhFrac = 0.22;

  const applyPoint = (nx, ny) => {
    curX = clamp(nx, 0, 1);
    curY = clamp(ny, 0, 1);
    const halfW = rwFrac / 2;
    const halfH = rhFrac / 2;
    const cx = clamp(curX, halfW, 1 - halfW);
    const cy = clamp(curY, halfH, 1 - halfH);
    const bgX = 1 - rwFrac > 0.001 ? ((cx - halfW) / (1 - rwFrac)) * 100 : 50;
    const bgY = 1 - rhFrac > 0.001 ? ((cy - halfH) / (1 - rhFrac)) * 100 : 50;

    const vp = plates[activeIdx]?.querySelector('.se-dslc-viewport');
    const img = vp?.querySelector('img');
    if (vp) {
      setVar(vp, '--sx', `${(cx * 100).toFixed(2)}%`);
      setVar(vp, '--sy', `${(cy * 100).toFixed(2)}%`);
    }
    if (img && tapZoom) {
      img.style.transformOrigin = `${(curX * 100).toFixed(1)}% ${(curY * 100).toFixed(1)}%`;
    }
    lens.style.backgroundPosition = `${bgX.toFixed(2)}% ${bgY.toFixed(2)}%`;
    xyEl.textContent = `X ${Math.round(curX * 100)}% · Y ${Math.round(curY * 100)}%`;
  };

  const syncPin = () => {
    const vp = plates[activeIdx]?.querySelector('.se-dslc-viewport');
    if (vp) vp.setAttribute('data-pinned', String(pinned));
    setAriaState(pinBtn, 'pressed', String(pinned));
    pinBtn.textContent = pinned
      ? tr('已锁定靶心 · 解锁', '已鎖定靶心 · 解鎖', 'PINNED · UNPIN', '固定中 · 解除')
      : tr('实时跟随 · 锁定', '即時跟隨 · 鎖定', 'LIVE · PIN', '連動中 · 固定');
  };

  const syncTapZoom = () => {
    const vp = plates[activeIdx]?.querySelector('.se-dslc-viewport');
    const img = vp?.querySelector('img');
    if (vp) vp.setAttribute('data-tap-zoom', String(tapZoom));
    setAriaState(tapBtn, 'pressed', String(tapZoom));
    tapBtn.textContent = tapZoom
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('原图放大镜', '原圖放大鏡', 'Zoom 2×', '2倍ルーペ');
    if (img) {
      img.style.transformOrigin = `${(curX * 100).toFixed(1)}% ${(curY * 100).toFixed(1)}%`;
    }
  };

  const syncPlate = () => {
    const vp = plates[activeIdx]?.querySelector('.se-dslc-viewport');
    const img = vp?.querySelector('img');
    if (!vp || !img) return;
    if (!vp.querySelector('.se-dslc-reticle')) {
      const ret = el('span', 'se-dslc-reticle');
      ret.setAttribute('aria-hidden', 'true');
      vp.append(ret);
    }
    const hiUrl = bestSrc(img);
    if (hiUrl) {
      img.src = hiUrl;
      lens.style.backgroundImage = `url("${hiUrl.replace(/"/g, '\\"')}")`;
    }
    const w = Number(img.getAttribute('width')) || img.naturalWidth || 1200;
    const h = Number(img.getAttribute('height')) || img.naturalHeight || 800;
    const rawRatio = w > 0 && h > 0 ? w / h : 1.5;
    const zoom = 3;
    lens.style.backgroundSize = rawRatio >= 1 ? `auto ${zoom * 100}%` : `${zoom * 100}% auto`;
    const rw = rawRatio >= 1 ? (1 / (zoom * rawRatio)) * 100 : 100 / zoom;
    const rh = rawRatio >= 1 ? 100 / zoom : (rawRatio / zoom) * 100;
    rwFrac = clamp(rw / 100, 0.1, 0.38);
    rhFrac = clamp(rh / 100, 0.1, 0.38);
    setVar(vp, '--srw', `${(rwFrac * 100).toFixed(2)}%`);
    setVar(vp, '--srh', `${(rhFrac * 100).toFixed(2)}%`);
    resEl.textContent = `${w} × ${h} px`;
    applyPoint(0.5, initY);
    syncPin();
    syncTapZoom();
  };

  plates.forEach((plate, idx) => {
    const vp = plate.querySelector('.se-dslc-viewport');
    if (!vp) return;
    vp.tabIndex = 0;
    vp.setAttribute('role', 'application');
    vp.setAttribute(
      'aria-label',
      tr(
        '悬停同步 3× 光学放大，点击锁定靶心',
        '懸停同步 3× 光學放大，點擊鎖定靶心',
        'Hover to inspect 3× optical crop',
        'ホバーで 3倍光学拡大、クリックで位置固定',
      ),
    );
    const ptFrom = (e) => {
      const r = vp.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return { nx: (e.clientX - r.left) / r.width, ny: (e.clientY - r.top) / r.height };
    };
    vp.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx) return;
        if (e.pointerType !== 'touch' && pinned) return;
        const pt = ptFrom(e);
        if (pt) applyPoint(pt.nx, pt.ny);
      },
      { signal },
    );
    vp.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const pt = ptFrom(e);
        if (e.pointerType === 'touch') {
          if (pt) applyPoint(pt.nx, pt.ny);
          tapZoom = !tapZoom;
          syncTapZoom();
          return;
        }
        if (!pinned && pt) applyPoint(pt.nx, pt.ny);
        pinned = !pinned;
        syncPin();
      },
      { signal },
    );
    vp.addEventListener(
      'keydown',
      (e) => {
        if (idx !== activeIdx) return;
        const step = 0.06;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          applyPoint(curX - step, curY);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          applyPoint(curX + step, curY);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          applyPoint(curX, curY - step);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          applyPoint(curX, curY + step);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pinned = !pinned;
          syncPin();
        }
      },
      { signal },
    );
  });

  pinBtn.addEventListener(
    'click',
    () => {
      pinned = !pinned;
      syncPin();
    },
    { signal },
  );
  resetBtn.addEventListener(
    'click',
    () => {
      pinned = false;
      tapZoom = false;
      applyPoint(0.5, initY);
      syncPin();
      syncTapZoom();
    },
    { signal },
  );
  tapBtn.addEventListener(
    'click',
    () => {
      tapZoom = !tapZoom;
      syncTapZoom();
    },
    { signal },
  );

  if (plates.length > 1) {
    const nav = el('div', 'se-dslc-ctrls');
    const prevBtn = el('button', 'se-dslc-btn', tr('← 上一幅', '← 上一幅', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dslc-btn', tr('下一幅 →', '下一幅 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(plates.length).padStart(2, '0')}`);
    nav.append(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dslc-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute(
      'aria-label',
      tr('组照缩略图', '組照縮圖', 'Series thumbnails', 'シリーズサムネイル'),
    );

    const thumbBtns = plates.map((p, i) => {
      const img = p.querySelector('img');
      const b = el('button', 'se-dslc-thumb');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      setAriaState(b, 'selected', i === 0 ? 'true' : 'false');
      b.setAttribute('aria-label', `${String(i + 1).padStart(2, '0')} · ${img?.alt || ''}`);
      const ti = el('img');
      ti.loading = 'eager';
      ti.src = img?.getAttribute('src') || '';
      ti.alt = img?.alt || '';
      b.append(ti);
      strip.append(b);
      return b;
    });

    const selectPlate = (nextIdx) => {
      const len = plates.length;
      activeIdx = ((nextIdx % len) + len) % len;
      pinned = false;
      tapZoom = false;
      plates.forEach((p, i) => {
        p.hidden = i !== activeIdx;
      });
      thumbBtns.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
      syncPlate();
    };

    prevBtn.addEventListener('click', () => selectPlate(activeIdx - 1), { signal });
    nextBtn.addEventListener('click', () => selectPlate(activeIdx + 1), { signal });
    thumbBtns.forEach((b, i) => b.addEventListener('click', () => selectPlate(i), { signal }));

    root.addEventListener(
      'keydown',
      (e) => {
        if (!root.contains(document.activeElement)) return;
        if (document.activeElement?.classList?.contains('se-dslc-viewport')) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectPlate(activeIdx - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectPlate(activeIdx + 1);
        }
      },
      { signal },
    );

    lensBox.append(nav);
    left.append(strip);
    selectPlate(0);
  } else {
    syncPlate();
  }
}
