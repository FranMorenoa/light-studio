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

export function init({ root, params, signal, reducedMotion }) {
  if (!root || signal?.aborted) return;
  const host = root.querySelector('.se-skt');
  const canvas = root.querySelector('.se-skt-canvas');
  if (!host || !canvas) return;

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

  const rawItems = Array.from(canvas.querySelectorAll('.se-skt-card'))
    .map((fig, idx) => {
      const img = fig.querySelector('img');
      if (!img) return null;
      const w = Number(img.getAttribute('width')) || 0;
      const h = Number(img.getAttribute('height')) || 0;
      const link = fig.querySelector('.se-skt-link');
      const href =
        link && !link.hasAttribute('data-psb-no-link') ? link.getAttribute('href') || '' : '';
      return {
        idx,
        src: pickBestSrc(img),
        alt: img.getAttribute('alt') || '',
        width: w,
        height: h,
        ratio: Math.max(0.55, Math.min(2.35, w > 0 && h > 0 ? w / h : 1.5)),
        counter:
          fig.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
        title: fig.querySelector('.se-skt-item-title')?.textContent?.trim() || '',
        caption: fig.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: fig.querySelector('.se-exif')?.textContent?.trim() || '',
        href,
      };
    })
    .filter(Boolean);

  if (rawItems.length === 0) return;

  const lively = params?.driftCadence === 'lively';
  const compact = params?.stageDensity === 'compact';
  const showCaptions = params?.showCaptions !== false;
  const headlineText =
    typeof params?.headerTitle === 'string' && params.headerTitle.trim()
      ? params.headerTitle.trim()
      : tr('光影在移动中显影', '光影在移動中顯影', 'LIGHT IN MOTION', '光と影の動きの中で現像');

  const stage = el('div', 'se-skt-stage', inst, {
    'data-frozen': 'false',
    'data-active': 'false',
    'data-density': compact ? 'compact' : 'expansive',
    tabindex: '0',
    role: 'region',
    'aria-label': tr(
      '留白手势轨迹舞台，移动指针涌现作品，点击任意画面定格精读',
      '留白手勢軌跡舞台，移動指標湧現作品，點擊任意畫面定格精讀',
      'Kinetic trail stage; move pointer to reveal plates, click any plate to freeze',
      '軌跡トレイルステージ・ポインタ移動で出現、クリックで固定',
    ),
  });

  const centerEl = el('div', 'se-skt-center', inst, { 'aria-hidden': 'true' });
  const hlEl = el('h3', 'se-skt-headline', inst);
  hlEl.textContent = headlineText;
  const subEl = el('p', 'se-skt-sub', inst);
  subEl.textContent = tr(
    '移动指针挥洒画面 · 点击任意帧定格',
    '移動指標揮灑畫面 · 點擊任意幀定格',
    'MOVE POINTER TO REVEAL · CLICK ANY PLATE TO FREEZE',
    'ポインタ移動で展開 · クリックでフレーム固定',
  );
  centerEl.append(hlEl, subEl);

  const layerEl = el('div', 'se-skt-layer', inst);
  stage.append(centerEl, layerEl);

  const bar = el('div', 'se-skt-bar', inst);
  const copyEl = el('div', 'se-skt-copy', inst);
  const monoEl = el('span', 'se-skt-mono', inst);
  const titleEl = el('h4', 'se-skt-title', inst);
  const capEl = el('p', 'se-skt-cap', inst);
  const exifEl = el('p', 'se-skt-exif', inst);
  copyEl.append(monoEl, titleEl, capEl, exifEl);

  const acts = el('div', 'se-skt-acts', inst);
  const prevBtn = el('button', 'se-skt-pill', inst, {
    type: 'button',
    'aria-label': tr('上一帧', '上一幀', 'Previous frame', '前のフレーム'),
  });
  prevBtn.textContent = '←';
  const nextBtn = el('button', 'se-skt-pill', inst, {
    type: 'button',
    'aria-label': tr('下一帧', '下一幀', 'Next frame', '次のフレーム'),
  });
  nextBtn.textContent = '→';
  const toggleBtn = el('button', 'se-skt-pill', inst, {
    type: 'button',
    'aria-pressed': 'false',
  });
  toggleBtn.textContent = tr('定格当前帧', '定格目前幀', 'Freeze Frame', '現在フレームを固定');
  const reseedBtn = el('button', 'se-skt-pill', inst, { type: 'button' });
  reseedBtn.textContent = tr('重排初景 ↺', '重排初景 ↺', 'Reset Tableau ↺', '配置をリセット ↺');
  const detailLink = el('a', 'se-skt-detail', inst, { hidden: '' });
  detailLink.textContent = tr('作品详情 ↗', '作品詳情 ↗', 'Work Detail ↗', '作品詳細 ↗');

  if (rawItems.length > 1) acts.append(prevBtn, nextBtn);
  acts.append(toggleBtn, reseedBtn, detailLink);
  bar.append(copyEl, acts);

  canvas.replaceWith(stage, bar);

  let livePlates = [];
  let nextSeq = 0;
  let zCounter = 10;
  let lastSpawn = null;
  let lastPtr = null;
  let frozenPlate = null;
  const timers = new Set();

  function syncFooter(item) {
    const target = item || rawItems[0];
    monoEl.textContent = `${target.counter} / ${String(rawItems.length).padStart(2, '0')}`;
    titleEl.textContent = target.title || target.caption || target.counter;

    capEl.textContent = target.caption || '';
    capEl.hidden = !showCaptions || !target.caption;

    exifEl.textContent = target.exifLine || '';
    exifEl.hidden = !showCaptions || !target.exifLine;

    if (target.href) {
      detailLink.href = target.href;
      detailLink.hidden = false;
    } else {
      detailLink.removeAttribute('href');
      detailLink.hidden = true;
    }

    toggleBtn.setAttribute('aria-pressed', String(Boolean(frozenPlate)));
    toggleBtn.classList.toggle('is-active', Boolean(frozenPlate));
    toggleBtn.textContent = frozenPlate
      ? tr('继续挥洒 ↺', '繼續揮灑 ↺', 'Resume Trail ↺', '軌跡を再開 ↺')
      : tr('定格当前帧', '定格目前幀', 'Freeze Frame', '現在フレームを固定');
  }

  function computePlateDims(item) {
    const sw = Math.max(280, stage.clientWidth || 1200);
    const r = item.ratio || 1.5;
    const baseArea = sw < 680 ? (compact ? 11200 : 13600) : compact ? 34000 : 44000;
    const h = Math.round(Math.sqrt(baseArea / r));
    const w = Math.round(h * r);
    return { w, h };
  }

  function freezeOnPlate(rec) {
    if (!rec) return;
    frozenPlate = rec;
    stage.setAttribute('data-frozen', 'true');
    const sw = Math.max(280, stage.clientWidth || 1200);
    const sh = Math.max(240, stage.clientHeight || 560);
    const maxW = Math.min(sw * 0.74, 720);
    const maxH = sh * 0.82;
    const scale = Math.min(maxW / rec.w, maxH / rec.h);
    const cx = sw * 0.5 - rec.w * 0.5;
    const cy = sh * 0.5 - rec.h * 0.5;

    livePlates.forEach((pl) => {
      if (pl === rec) {
        pl.el.classList.add('is-spotlight');
        pl.el.classList.remove('is-frozen-dim');
        pl.el.style.opacity = '1';
        pl.el.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0) rotate(0deg) scale(${scale.toFixed(3)})`;
      } else {
        pl.el.classList.remove('is-spotlight');
        pl.el.classList.add('is-frozen-dim');
        pl.el.style.opacity = '0';
      }
    });
    syncFooter(rec.item);
  }

  function unfreeze() {
    if (!frozenPlate) return;
    frozenPlate = null;
    stage.setAttribute('data-frozen', 'false');
    livePlates.forEach((pl) => {
      pl.el.classList.remove('is-spotlight', 'is-frozen-dim');
      pl.el.style.opacity = '1';
      pl.el.style.transform = `translate3d(${(pl.x - pl.w * 0.5).toFixed(1)}px, ${(pl.y - pl.h * 0.5).toFixed(1)}px, 0) rotate(${pl.rot.toFixed(2)}deg) scale(1)`;
    });
    syncFooter(livePlates[livePlates.length - 1]?.item);
  }

  function spawnPlateAt(x, y, vx = 0, vy = 0, immediate = false, forcedItem = null) {
    if (signal?.aborted) return null;
    const item = forcedItem || rawItems[nextSeq % rawItems.length];
    if (!forcedItem) nextSeq += 1;
    const { w, h } = computePlateDims(item);
    const sw = Math.max(280, stage.clientWidth || 1200);
    const sh = Math.max(240, stage.clientHeight || 560);

    const clampedX = Math.max(w * 0.5 + 14, Math.min(sw - w * 0.5 - 14, x));
    const clampedY = Math.max(h * 0.5 + 14, Math.min(sh - h * 0.5 - 14, y));
    const maxRot = lively ? 8.5 : 5.2;
    const rot = Math.max(-maxRot, Math.min(maxRot, vx * (lively ? 0.2 : 0.14)));
    const driftX = Math.max(-28, Math.min(28, vx * 0.26));
    const driftY = Math.max(-22, Math.min(22, vy * 0.26));

    const plateBtn = el('button', 'se-skt-plate', inst, {
      type: 'button',
      'aria-label': `${item.counter}${item.title ? ' · ' + item.title : ''}`,
    });
    plateBtn.style.inlineSize = `${w}px`;
    plateBtn.style.blockSize = `${h}px`;
    plateBtn.style.zIndex = String(++zCounter);

    const img = el('img', '', inst, {
      src: item.src,
      alt: item.alt,
      loading: 'eager',
      decoding: 'async',
    });
    if (item.width) img.width = item.width;
    if (item.height) img.height = item.height;
    plateBtn.append(img);

    const fx = Math.max(w * 0.5 + 14, Math.min(sw - w * 0.5 - 14, clampedX + driftX));
    const fy = Math.max(h * 0.5 + 14, Math.min(sh - h * 0.5 - 14, clampedY + driftY));
    const rec = { item, el: plateBtn, w, h, x: fx, y: fy, rot };

    plateBtn.addEventListener(
      'click',
      (ev) => {
        ev.stopPropagation();
        if (frozenPlate === rec) {
          unfreeze();
        } else {
          freezeOnPlate(rec);
        }
      },
      { signal },
    );

    layerEl.append(plateBtn);
    if (immediate || reducedMotion) {
      plateBtn.style.opacity = '1';
      plateBtn.style.transform = `translate3d(${(fx - w * 0.5).toFixed(1)}px, ${(fy - h * 0.5).toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(1)`;
    } else {
      plateBtn.style.transition = 'none';
      plateBtn.style.opacity = '0';
      plateBtn.style.transform = `translate3d(${(clampedX - w * 0.5).toFixed(1)}px, ${(clampedY - h * 0.5).toFixed(1)}px, 0) rotate(${(rot * 1.35).toFixed(2)}deg) scale(0.84)`;
      void plateBtn.offsetWidth;
      plateBtn.style.transition =
        'transform 560ms cubic-bezier(0.22, 1, 0.36, 1), opacity 340ms ease';
      plateBtn.style.opacity = '1';
      plateBtn.style.transform = `translate3d(${(fx - w * 0.5).toFixed(1)}px, ${(fy - h * 0.5).toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg) scale(1)`;
    }

    livePlates.push(rec);
    syncFooter(item);

    const cap = Math.min(8, Math.max(4, rawItems.length));
    while (livePlates.length > cap) {
      const old = livePlates.shift();
      if (old && old !== frozenPlate) {
        old.el.classList.add('is-leaving');
        old.el.style.transform = `translate3d(${(old.x - old.w * 0.5).toFixed(1)}px, ${(old.y - old.h * 0.5).toFixed(1)}px, 0) rotate(${old.rot.toFixed(2)}deg) scale(0.92)`;
        const tid = window.setTimeout(() => {
          timers.delete(tid);
          old.el.remove();
        }, 420);
        timers.add(tid);
      }
    }
    return rec;
  }

  function seedTableau() {
    for (const tid of timers) clearTimeout(tid);
    timers.clear();
    frozenPlate = null;
    stage.setAttribute('data-frozen', 'false');
    stage.setAttribute('data-active', 'false');
    layerEl.replaceChildren();
    livePlates = [];
    lastSpawn = null;
    nextSeq = 0;

    const sw = Math.max(280, stage.clientWidth || 1200);
    const sh = Math.max(240, stage.clientHeight || 560);

    if (rawItems.length === 1) {
      spawnPlateAt(sw * 0.5, sh * 0.5, 0, 0, true, rawItems[0]);
      return;
    }

    const spots =
      sw < 680
        ? [
            [sw * 0.26, sh * 0.2, -9, 2],
            [sw * 0.76, sh * 0.23, 9, -2],
            [sw * 0.5, sh * 0.8, 4, 4],
          ]
        : [
            [sw * 0.16, sh * 0.24, -11, 4],
            [sw * 0.84, sh * 0.25, 11, -4],
            [sw * 0.24, sh * 0.76, 8, 4],
          ];
    const seedCount = Math.min(rawItems.length, 3);
    for (let i = 0; i < seedCount; i += 1) {
      const [sx, sy, svx, svy] = spots[i];
      spawnPlateAt(sx, sy, svx, svy, true);
    }
  }

  function stepItem(dir) {
    if (rawItems.length <= 1) return;
    const currentIdx = frozenPlate
      ? frozenPlate.item.idx
      : (livePlates[livePlates.length - 1]?.item.idx ?? 0);
    const targetIdx = (((currentIdx + dir) % rawItems.length) + rawItems.length) % rawItems.length;
    const sw = Math.max(280, stage.clientWidth || 1200);
    const sh = Math.max(240, stage.clientHeight || 560);
    const wasFrozen = Boolean(frozenPlate);
    if (wasFrozen) unfreeze();
    const rec = spawnPlateAt(
      sw * 0.5,
      sh * 0.5,
      dir * 10,
      0,
      Boolean(reducedMotion),
      rawItems[targetIdx],
    );
    if (wasFrozen && rec) freezeOnPlate(rec);
  }

  stage.addEventListener(
    'pointermove',
    (e) => {
      if (frozenPlate || reducedMotion) return;
      const rect = stage.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      const stepDist = lively ? 80 : 122;
      const vx = lastPtr ? x - lastPtr.x : 0;
      const vy = lastPtr ? y - lastPtr.y : 0;
      lastPtr = { x, y };

      if (!lastSpawn) {
        lastSpawn = { x, y };
        return;
      }
      if (Math.hypot(x - lastSpawn.x, y - lastSpawn.y) >= stepDist) {
        lastSpawn = { x, y };
        stage.setAttribute('data-active', 'true');
        spawnPlateAt(x, y, vx, vy, false);
      }
    },
    { signal },
  );

  stage.addEventListener(
    'click',
    (e) => {
      if (e.target.closest('.se-skt-plate')) return;
      if (frozenPlate) {
        unfreeze();
        return;
      }
      if (reducedMotion) {
        stepItem(1);
        return;
      }
      const rect = stage.getBoundingClientRect();
      stage.setAttribute('data-active', 'true');
      spawnPlateAt(e.clientX - rect.left, e.clientY - rect.top, 0, 0, false);
    },
    { signal },
  );

  stage.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && frozenPlate) {
        unfreeze();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepItem(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepItem(-1);
      }
    },
    { signal },
  );

  toggleBtn.addEventListener(
    'click',
    () => {
      if (frozenPlate) {
        unfreeze();
      } else if (livePlates.length) {
        freezeOnPlate(livePlates[livePlates.length - 1]);
      }
    },
    { signal },
  );

  prevBtn.addEventListener('click', () => stepItem(-1), { signal });
  nextBtn.addEventListener('click', () => stepItem(1), { signal });
  reseedBtn.addEventListener('click', seedTableau, { signal });

  signal?.addEventListener(
    'abort',
    () => {
      for (const tid of timers) clearTimeout(tid);
      timers.clear();
      bar.remove();
      stage.replaceWith(canvas);
    },
    { once: true },
  );

  seedTableau();
}
