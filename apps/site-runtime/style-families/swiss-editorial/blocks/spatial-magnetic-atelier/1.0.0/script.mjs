const CONSTELLATION_SLOTS = [
  { ax: 0.19, ay: 0.3, scale: 1.04 },
  { ax: 0.52, ay: 0.27, scale: 0.96 },
  { ax: 0.83, ay: 0.34, scale: 1.0 },
  { ax: 0.31, ay: 0.74, scale: 1.06 },
  { ax: 0.72, ay: 0.75, scale: 1.0 },
  { ax: 0.5, ay: 0.52, scale: 0.92 },
];

function getBalancedSlots(count) {
  const cols = count <= 1 ? 1 : count === 2 ? 2 : count <= 4 ? 2 : 3;
  const rows = Math.max(1, Math.ceil(count / cols));
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ax = (col + 0.5) / cols;
    const ay = (row + 0.5) / rows;
    out.push({ ax, ay, scale: 1 });
  }
  return out;
}

function getConstellationSlot(index, count) {
  if (count === 1) return { ax: 0.5, ay: 0.5, scale: 1.15 };
  if (count === 2) {
    return index === 0 ? { ax: 0.3, ay: 0.45, scale: 1.06 } : { ax: 0.7, ay: 0.56, scale: 1.0 };
  }
  if (count <= 6) {
    return CONSTELLATION_SLOTS[index % CONSTELLATION_SLOTS.length];
  }
  const base = CONSTELLATION_SLOTS[index % CONSTELLATION_SLOTS.length];
  const band = Math.floor(index / CONSTELLATION_SLOTS.length);
  const bands = Math.ceil(count / CONSTELLATION_SLOTS.length);
  const bandTop = band / bands;
  const bandHeight = 1 / bands;
  return {
    ax: Math.min(0.88, Math.max(0.12, base.ax + (band % 2 === 1 ? 0.04 : 0))),
    ay: bandTop + base.ay * bandHeight,
    scale: base.scale * 0.88,
  };
}

export function init({ root, params, signal, reducedMotion }) {
  const rootEl = root.querySelector('.se-sma');
  const fieldEl = root.querySelector('.se-sma-field');
  const plateEls = Array.from(root.querySelectorAll('[data-sma-plate]'));
  const metaEl = root.querySelector('[data-sma-meta]');
  const capEl = root.querySelector('[data-sma-cap]');
  const exifEl = root.querySelector('[data-sma-exif]');
  const actsEl = root.querySelector('[data-sma-acts]');
  const stepBtns = Array.from(root.querySelectorAll('[data-sma-step]'));
  if (!rootEl || !fieldEl || plateEls.length === 0) return;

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
  const contrast =
    params?.proximityContrast || rootEl.getAttribute('data-psb-param-proximitycontrast') || 'calm';
  const spread =
    params?.spreadBalance || rootEl.getAttribute('data-psb-param-spreadbalance') || 'constellation';
  const showCaptions =
    params?.showCaptions !== undefined
      ? Boolean(params.showCaptions)
      : rootEl.getAttribute('data-psb-param-showcaptions') !== 'false';

  if (stepBtns[0])
    stepBtns[0].setAttribute(
      'aria-label',
      tr('上一幅作品', '上一幅作品', 'Previous plate', '前の作品'),
    );
  if (stepBtns[1])
    stepBtns[1].setAttribute(
      'aria-label',
      tr('下一幅作品', '下一幅作品', 'Next plate', '次の作品'),
    );

  const n = plateEls.length;
  const balancedSlots = getBalancedSlots(n);
  const nodes = plateEls.map((el, idx) => {
    const img = el.querySelector('img');
    const wAttr = Number(img?.getAttribute('width') || 0);
    const hAttr = Number(img?.getAttribute('height') || 0);
    const ratio = wAttr > 0 && hAttr > 0 ? wAttr / hAttr : 1.5;
    const slot = spread === 'balanced' ? balancedSlots[idx] : getConstellationSlot(idx, n);
    return {
      idx,
      el,
      ratio: Math.max(0.62, Math.min(2.35, ratio)),
      spec: slot,
      counter:
        el.querySelector('.se-sma-counter')?.textContent?.trim() ||
        String(idx + 1).padStart(2, '0'),
      caption: el.querySelector('.se-sma-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.se-sma-exif')?.textContent?.trim() || '',
      w: 280,
      h: 190,
      cx: 200,
      cy: 200,
      s: 1,
      op: 1,
      dx: 0,
      dy: 0,
    };
  });

  if (n > 6) {
    const extraBands = Math.ceil(n / 6);
    fieldEl.style.blockSize = `clamp(34rem, ${Math.min(120, 62 * extraBands)}dvh, ${42 * extraBands}rem)`;
  }

  let pointer = null;
  let activeIdx = 0;
  let lockedIdx = -1;
  let rafId = 0;
  let disposed = false;

  const isDesktop = () => (fieldEl.clientWidth || window.innerWidth || 1200) > 860;
  const pad2 = (v) => String(v).padStart(2, '0');

  function syncFooter(idx) {
    const safe = ((idx % n) + n) % n;
    activeIdx = safe;
    const nd = nodes[safe];
    if (metaEl) {
      const metaText = `${pad2(safe + 1)} / ${pad2(n)}`;
      metaEl.textContent = metaText;
      metaEl.hidden = false;
    }
    if (capEl) {
      capEl.textContent = nd.caption;
      capEl.hidden = !showCaptions || nd.caption === '';
    }
    if (exifEl) {
      exifEl.textContent = nd.exif;
      exifEl.hidden = !showCaptions || nd.exif === '';
    }
    if (actsEl) {
      actsEl.hidden = n <= 1;
    }
    nodes.forEach((item, i) => {
      const isAct = i === safe && (lockedIdx >= 0 || reducedMotion || !isDesktop());
      item.el.classList.toggle('is-active', lockedIdx >= 0 && i === lockedIdx);
      item.el.classList.toggle('is-dimmed', lockedIdx >= 0 && i !== lockedIdx);
      item.el.setAttribute('aria-pressed', String(lockedIdx === i));
      if (isAct && lockedIdx >= 0) {
        item.el.style.zIndex = '24';
      }
    });
  }

  function layoutNodes() {
    const desktop = isDesktop();
    fieldEl.classList.toggle('is-spatial', desktop);
    if (!desktop) {
      nodes.forEach((nd) => {
        nd.el.style.inlineSize = '';
        nd.el.style.blockSize = '';
        nd.el.style.transform = '';
        nd.el.style.opacity = '';
        nd.el.style.zIndex = '';
      });
      return;
    }
    const sw = Math.max(320, fieldEl.clientWidth || 1200);
    const sh = Math.max(340, fieldEl.clientHeight || 620);
    const density = n <= 1 ? 0.22 : n <= 5 ? 0.088 : Math.max(0.042, 0.44 / n);
    const baseArea = Math.min(76000, sw * sh * density);
    nodes.forEach((nd) => {
      const h = Math.round(Math.sqrt((baseArea * nd.spec.scale) / nd.ratio));
      const w = Math.round(h * nd.ratio);
      nd.w = Math.min(w, sw * (n === 1 ? 0.62 : 0.33));
      nd.h = Math.round(nd.w / nd.ratio);
      nd.cx = Math.max(nd.w * 0.5 + 24, Math.min(sw - nd.w * 0.5 - 24, sw * nd.spec.ax));
      nd.cy = Math.max(nd.h * 0.5 + 24, Math.min(sh - nd.h * 0.5 - 38, sh * nd.spec.ay));
      nd.el.style.inlineSize = `${nd.w}px`;
      nd.el.style.blockSize = `${nd.h}px`;
    });
  }

  function paintNodes() {
    if (!isDesktop()) return false;
    if (reducedMotion) {
      const minOp = contrast === 'strong' ? 0.36 : 0.56;
      const boost = contrast === 'strong' ? 1.09 : 1.05;
      nodes.forEach((nd, i) => {
        const hasFocus = lockedIdx >= 0;
        const isSel = i === lockedIdx;
        const s = hasFocus ? (isSel ? boost : 0.94) : 1;
        const op = hasFocus ? (isSel ? 1 : minOp) : 1;
        const x = nd.cx - nd.w * 0.5;
        const y = nd.cy - nd.h * 0.5;
        nd.s = s;
        nd.op = op;
        nd.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${s.toFixed(4)})`;
        nd.el.style.opacity = op.toFixed(3);
        nd.el.style.zIndex = String(isSel ? 24 : 3);
      });
      return false;
    }

    let moving = false;
    let bestIdx = activeIdx;
    let bestDist = Infinity;
    const minOp = contrast === 'strong' ? 0.26 : 0.48;
    const maxBoost = contrast === 'strong' ? 0.11 : 0.065;

    nodes.forEach((nd, i) => {
      let tgtScale = 1;
      let tgtOp = 1;
      let tgtDx = 0;
      let tgtDy = 0;

      if (lockedIdx >= 0) {
        if (i === lockedIdx) {
          tgtScale = 1 + maxBoost;
          tgtOp = 1;
        } else {
          tgtScale = 0.94;
          tgtOp = minOp;
        }
      } else if (pointer) {
        const dx = pointer.x - nd.cx;
        const dy = pointer.y - nd.cy;
        const dist = Math.hypot(dx, dy);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
        const falloff = Math.exp(-(dist * dist) / (2 * 290 * 290));
        tgtScale = 0.94 + falloff * (0.06 + maxBoost);
        tgtOp = minOp + falloff * (1 - minOp);
        tgtDx = dx * 0.045 * falloff;
        tgtDy = dy * 0.045 * falloff;
      }

      nd.s += (tgtScale - nd.s) * 0.14;
      nd.op += (tgtOp - nd.op) * 0.14;
      nd.dx += (tgtDx - nd.dx) * 0.14;
      nd.dy += (tgtDy - nd.dy) * 0.14;

      if (
        Math.abs(tgtScale - nd.s) > 0.001 ||
        Math.abs(tgtOp - nd.op) > 0.003 ||
        Math.abs(tgtDx - nd.dx) > 0.1 ||
        Math.abs(tgtDy - nd.dy) > 0.1
      ) {
        moving = true;
      }

      const x = nd.cx - nd.w * 0.5 + nd.dx;
      const y = nd.cy - nd.h * 0.5 + nd.dy;
      nd.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${nd.s.toFixed(4)})`;
      nd.el.style.opacity = nd.op.toFixed(3);
      nd.el.style.zIndex = String(Math.round(nd.s * 20));
    });

    if (lockedIdx < 0 && pointer && bestIdx !== activeIdx) {
      syncFooter(bestIdx);
    }
    return moving;
  }

  function tick() {
    rafId = 0;
    if (disposed) return;
    if (paintNodes()) {
      rafId = requestAnimationFrame(tick);
    }
  }

  function requestTick() {
    if (disposed) return;
    if (reducedMotion || !isDesktop()) {
      paintNodes();
      return;
    }
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  fieldEl.addEventListener(
    'pointermove',
    (e) => {
      if (reducedMotion || e.pointerType === 'touch' || !isDesktop() || lockedIdx >= 0) return;
      const rect = fieldEl.getBoundingClientRect();
      pointer = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      requestTick();
    },
    { signal },
  );

  fieldEl.addEventListener(
    'pointerleave',
    () => {
      pointer = null;
      requestTick();
    },
    { signal },
  );

  fieldEl.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest('[data-sma-plate]');
      if (!btn) return;
      const idx = nodes.findIndex((nd) => nd.el === btn);
      if (idx < 0) return;
      lockedIdx = lockedIdx === idx ? -1 : idx;
      syncFooter(idx);
      requestTick();
    },
    { signal },
  );

  fieldEl.addEventListener(
    'focusin',
    (e) => {
      const btn = e.target.closest('[data-sma-plate]');
      if (!btn) return;
      const idx = nodes.findIndex((nd) => nd.el === btn);
      if (idx < 0) return;
      syncFooter(idx);
    },
    { signal },
  );

  stepBtns.forEach((btn) => {
    btn.addEventListener(
      'click',
      () => {
        const dir = Number(btn.getAttribute('data-sma-step')) || 1;
        const next = (((activeIdx + dir) % n) + n) % n;
        lockedIdx = next;
        syncFooter(next);
        requestTick();
      },
      { signal },
    );
  });

  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape' && lockedIdx >= 0) {
        lockedIdx = -1;
        syncFooter(activeIdx);
        requestTick();
      }
    },
    { signal },
  );

  const ro = new ResizeObserver(() => {
    layoutNodes();
    paintNodes();
  });
  ro.observe(fieldEl);

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    },
    { once: true },
  );

  layoutNodes();
  syncFooter(0);
  paintNodes();
}
