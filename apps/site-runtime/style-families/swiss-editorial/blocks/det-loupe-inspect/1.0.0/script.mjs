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

  const rootEl = root.querySelector('.se-det-loupe-inspect');
  const deck = root.querySelector('.se-dli-deck');
  const plates = Array.from(root.querySelectorAll('.se-dli-plate'));
  if (!rootEl || !deck || plates.length === 0) return;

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

  const zoomFactor = params?.loupeGain === 'subtle' ? 1.8 : 2.5;
  const studio = el('div', 'se-dli-studio');
  const left = el('div', 'se-dli-left');
  deck.parentNode.insertBefore(studio, deck);
  left.append(deck);
  studio.append(left);

  // Optical 2400px rail
  const rail = el('aside', 'se-dli-rail');
  rail.setAttribute(
    'aria-label',
    tr(
      '2400px 光学放大检片台',
      '2400px 光學放大檢片台',
      '2400px Optical Loupe',
      '2400px 光学ルーペ',
    ),
  );
  const railHead = el('div', 'se-dli-rail-head');
  const statusLbl = el('span', 'se-kicker', `${zoomFactor.toFixed(1)}× · 2400PX LOUPE`);
  const lockBtn = el(
    'button',
    'se-dli-btn',
    tr('实时跟随 · 点击锁定', '即時跟隨 · 點擊鎖定', 'LIVE · LOCK', '連動中 · クリックで固定'),
  );
  lockBtn.type = 'button';
  setAriaState(lockBtn, 'pressed', 'false');
  railHead.append(statusLbl, lockBtn);

  const viewport = el('div', 'se-dli-viewport');
  const vpCross = el('span', 'se-dli-vpcross');
  vpCross.setAttribute('aria-hidden', 'true');
  viewport.append(vpCross);

  const telemetry = el('div', 'se-dli-telemetry');
  const coordsEl = el('span', '', 'X 50% · Y 50%');
  const resEl = el('span', '', '');
  telemetry.append(coordsEl, resEl);

  const ctrls = el('div', 'se-dli-ctrls');
  const resetBtn = el('button', 'se-dli-btn', tr('焦点回中', '焦點回中', 'Center', '中央に戻す'));
  resetBtn.type = 'button';
  const tapZoomBtn = el(
    'button',
    'se-dli-btn',
    tr('原图放大镜', '原圖放大鏡', 'Zoom 2×', '2倍ルーペ'),
  );
  tapZoomBtn.type = 'button';
  setAriaState(tapZoomBtn, 'pressed', 'false');
  ctrls.append(resetBtn, tapZoomBtn);

  rail.append(railHead, viewport, telemetry, ctrls);
  studio.append(rail);

  let activeIdx = 0;
  let curX = 0.5;
  let curY = 0.5;
  let locked = false;
  let tapZoom = false;
  let rwFrac = 0.28;
  let rhFrac = 0.28;

  const setVar = (node, name, val) => {
    node.style.setProperty(name, val);
    if (inst && name.startsWith('--')) {
      node.style.setProperty(`--${inst}-${name.slice(2)}`, val);
    }
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const applyPoint = (nx, ny) => {
    curX = clamp(nx, 0, 1);
    curY = clamp(ny, 0, 1);
    const halfW = rwFrac / 2;
    const halfH = rhFrac / 2;
    const cx = clamp(curX, halfW, 1 - halfW);
    const cy = clamp(curY, halfH, 1 - halfH);
    const bgX = 1 - rwFrac > 0.001 ? ((cx - halfW) / (1 - rwFrac)) * 100 : 50;
    const bgY = 1 - rhFrac > 0.001 ? ((cy - halfH) / (1 - rhFrac)) * 100 : 50;

    const lens = plates[activeIdx]?.querySelector('.se-dli-lens');
    const img = lens?.querySelector('img');
    if (lens) {
      setVar(lens, '--lx', `${(cx * 100).toFixed(2)}%`);
      setVar(lens, '--ly', `${(cy * 100).toFixed(2)}%`);
    }
    if (img && tapZoom) {
      img.style.transformOrigin = `${(curX * 100).toFixed(1)}% ${(curY * 100).toFixed(1)}%`;
    }
    viewport.style.backgroundPosition = `${bgX.toFixed(2)}% ${bgY.toFixed(2)}%`;
    coordsEl.textContent = `X ${Math.round(curX * 100)}% · Y ${Math.round(curY * 100)}%`;
  };

  const syncLock = () => {
    const lens = plates[activeIdx]?.querySelector('.se-dli-lens');
    if (lens) lens.setAttribute('data-locked', String(locked));
    setAriaState(lockBtn, 'pressed', String(locked));
    lockBtn.textContent = locked
      ? tr('已锁定焦点 · 解锁', '已鎖定焦點 · 解鎖', 'LOCKED · UNLOCK', '固定中 · 解除')
      : tr('实时跟随 · 锁定', '即時跟隨 · 鎖定', 'LIVE · LOCK', '連動中 · 固定');
  };

  const syncTapZoom = () => {
    const lens = plates[activeIdx]?.querySelector('.se-dli-lens');
    const img = lens?.querySelector('img');
    if (lens) lens.setAttribute('data-tap-zoom', String(tapZoom));
    setAriaState(tapZoomBtn, 'pressed', String(tapZoom));
    tapZoomBtn.textContent = tapZoom
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('原图放大镜', '原圖放大鏡', 'Zoom 2×', '2倍ルーペ');
    if (img) {
      img.style.transformOrigin = `${(curX * 100).toFixed(1)}% ${(curY * 100).toFixed(1)}%`;
    }
  };

  const syncPlate = () => {
    const plate = plates[activeIdx];
    const lens = plate?.querySelector('.se-dli-lens');
    const img = lens?.querySelector('img');
    if (!img) return;
    const hiUrl = bestSrc(img);
    if (hiUrl) {
      img.src = hiUrl;
      viewport.style.backgroundImage = `url("${hiUrl.replace(/"/g, '\\"')}")`;
    }
    const w = Number(img.getAttribute('width')) || img.naturalWidth || 1200;
    const h = Number(img.getAttribute('height')) || img.naturalHeight || 800;
    const rawRatio = w > 0 && h > 0 ? w / h : 1.5;
    const vpRatio = 4 / 3;
    viewport.style.backgroundSize =
      rawRatio >= vpRatio ? `auto ${zoomFactor * 100}%` : `${zoomFactor * 100}% auto`;
    const rw = rawRatio >= vpRatio ? (vpRatio / (zoomFactor * rawRatio)) * 100 : 100 / zoomFactor;
    const rh = rawRatio >= vpRatio ? 100 / zoomFactor : (rawRatio / (zoomFactor * vpRatio)) * 100;
    rwFrac = clamp(rw / 100, 0.14, 0.46);
    rhFrac = clamp(rh / 100, 0.14, 0.46);
    if (lens) {
      setVar(lens, '--rw', `${(rwFrac * 100).toFixed(2)}%`);
      setVar(lens, '--rh', `${(rhFrac * 100).toFixed(2)}%`);
    }
    resEl.textContent = `${w} × ${h} px`;
    applyPoint(0.5, 0.5);
    syncLock();
    syncTapZoom();
  };

  plates.forEach((plate, idx) => {
    const lens = plate.querySelector('.se-dli-lens');
    if (!lens) return;
    lens.tabIndex = 0;
    lens.setAttribute('role', 'application');
    lens.setAttribute(
      'aria-label',
      tr(
        '移动光标检视 2400px 细节，点击锁定焦点',
        '移動游標檢視 2400px 細節，點擊鎖定焦點',
        'Move pointer to inspect 2400px grain',
        'ポインタ移動で 2400px の細部を検視、クリックで固定',
      ),
    );
    const ptFrom = (e) => {
      const r = lens.getBoundingClientRect();
      if (!r.width || !r.height) return null;
      return { nx: (e.clientX - r.left) / r.width, ny: (e.clientY - r.top) / r.height };
    };
    lens.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx) return;
        if (e.pointerType !== 'touch' && locked) return;
        const pt = ptFrom(e);
        if (pt) applyPoint(pt.nx, pt.ny);
      },
      { signal },
    );
    lens.addEventListener(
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
        if (!locked && pt) applyPoint(pt.nx, pt.ny);
        locked = !locked;
        syncLock();
      },
      { signal },
    );
    lens.addEventListener(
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
          locked = !locked;
          syncLock();
        }
      },
      { signal },
    );
  });

  lockBtn.addEventListener(
    'click',
    () => {
      locked = !locked;
      syncLock();
    },
    { signal },
  );
  resetBtn.addEventListener(
    'click',
    () => {
      locked = false;
      tapZoom = false;
      applyPoint(0.5, 0.5);
      syncLock();
      syncTapZoom();
    },
    { signal },
  );
  tapZoomBtn.addEventListener(
    'click',
    () => {
      tapZoom = !tapZoom;
      syncTapZoom();
    },
    { signal },
  );

  // Series switcher when multiple plates exist
  if (plates.length > 1) {
    const navRow = el('div', 'se-dli-ctrls');
    const prevBtn = el('button', 'se-dli-btn', tr('← 上一幅', '← 上一幅', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dli-btn', tr('下一幅 →', '下一幅 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(plates.length).padStart(2, '0')}`);
    navRow.append(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dli-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute(
      'aria-label',
      tr('组照缩略图', '組照縮圖', 'Series thumbnails', 'シリーズサムネイル'),
    );

    const thumbBtns = plates.map((p, i) => {
      const srcImg = p.querySelector('img');
      const b = el('button', 'se-dli-thumb');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      setAriaState(b, 'selected', i === 0 ? 'true' : 'false');
      b.setAttribute('aria-label', `${String(i + 1).padStart(2, '0')} · ${srcImg?.alt || ''}`);
      const ti = el('img');
      ti.loading = 'eager';
      ti.src = srcImg?.getAttribute('src') || '';
      ti.alt = srcImg?.alt || '';
      b.append(ti);
      strip.append(b);
      return b;
    });

    const selectPlate = (nextIdx) => {
      const len = plates.length;
      activeIdx = ((nextIdx % len) + len) % len;
      locked = false;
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
        if (document.activeElement?.classList?.contains('se-dli-lens')) return;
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

    rail.append(navRow);
    left.append(strip);
    selectPlate(0);
  } else {
    syncPlate();
  }

  // Convert <details> drawer into accessible aria-expanded toggle button
  const details = root.querySelector('.se-dli-drawer');
  const summary = details?.querySelector('.se-dli-summary');
  const note = details?.querySelector('.se-dli-note');
  if (details && summary && note && note.textContent.trim().length > 0) {
    const toggleBtn = el(
      'button',
      'se-dli-drawer-btn',
      summary.textContent?.trim() || tr('暗房手记', '暗房手記', 'Notes', '暗室メモ'),
    );
    toggleBtn.type = 'button';
    let open = details.hasAttribute('open');
    setAriaState(toggleBtn, 'expanded', String(open));
    note.hidden = !open;
    toggleBtn.addEventListener(
      'click',
      () => {
        open = !open;
        setAriaState(toggleBtn, 'expanded', String(open));
        note.hidden = !open;
      },
      { signal },
    );
    details.replaceWith(toggleBtn, note);
  }
}
