export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-wf-ribbon-masonry');
  const grid = root.querySelector('.se-wrm-lanes');
  if (!host || !grid) return;

  const cards = Array.from(grid.querySelectorAll('.se-wrm-card'));
  if (!cards.length) return;

  const doc = root.ownerDocument;
  const win = doc?.defaultView;
  if (!win) return;

  const inst =
    host.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    (root.id.startsWith('block-') ? root.id.slice(6) : '');

  const getColCount = (w) => {
    if (w >= 860) return 3;
    if (w >= 540) return 2;
    return 1;
  };

  const getAspectHeight = (card) => {
    const img = card.querySelector('img');
    const w = Number(img?.getAttribute('width')) || img?.naturalWidth || 1500;
    const h = Number(img?.getAttribute('height')) || img?.naturalHeight || 1000;
    return (h > 0 && w > 0 ? h / w : 0.67) + 0.08;
  };

  let lanes = [];
  let currentY = [];
  let lastCols = 0;
  let smoothVel = 0;
  let lastScrollY = win.scrollY || 0;
  let rafId = 0;
  let disposed = false;

  const layoutLanes = () => {
    const w = grid.clientWidth || win.innerWidth || 1200;
    const colCount = getColCount(w);
    if (colCount === lastCols && lanes.length === colCount) return;
    lastCols = colCount;

    const heights = Array(colCount).fill(0);
    const buckets = Array.from({ length: colCount }, () => []);

    for (let i = 0; i < cards.length; i += 1) {
      let best = 0;
      for (let c = 1; c < colCount; c += 1) {
        if (heights[c] < heights[best]) best = c;
      }
      buckets[best].push(cards[i]);
      heights[best] += getAspectHeight(cards[i]);
    }

    const fragment = doc.createDocumentFragment();
    lanes = buckets.map((bucket, idx) => {
      const lane = doc.createElement('div');
      lane.className = 'se-wrm-lane';
      lane.dataset.wrmLane = String(idx);
      if (inst) lane.dataset.psbInstance = inst;
      for (let i = 0; i < bucket.length; i += 1) {
        lane.append(bucket[i]);
      }
      fragment.append(lane);
      return lane;
    });
    grid.replaceChildren(fragment);
    host.dataset.wrmActive = 'true';
    currentY = lanes.map(() => 0);
  };

  const MAX_SHIFT = 38;
  const clampShift = (v) => Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, v));

  const isFrozen = () => {
    const vw = win.innerWidth || doc.documentElement?.clientWidth || 0;
    return reducedMotion || params?.trackShift === 'even' || vw <= 720 || lanes.length < 2;
  };

  const applyOffsets = (vals) => {
    for (let i = 0; i < lanes.length; i += 1) {
      const y = clampShift(vals[i] || 0);
      const px = `${y.toFixed(2)}px`;
      lanes[i].style.setProperty('--se-wrm-y', px);
      if (inst) lanes[i].style.setProperty(`--${inst}-se-wrm-y`, px);
    }
  };

  const resetOffsets = () => {
    smoothVel = 0;
    for (let i = 0; i < lanes.length; i += 1) {
      currentY[i] = 0;
      lanes[i].style.setProperty('--se-wrm-y', '0px');
      if (inst) lanes[i].style.setProperty(`--${inst}-se-wrm-y`, '0px');
    }
  };

  const computeTargets = () => {
    const vh = win.innerHeight || 1;
    const rect = grid.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (vh - rect.top) / (vh + rect.height)));
    const centered = (progress - 0.5) * 2;
    const velTerm = Math.max(-14, Math.min(14, smoothVel * 0.28));

    if (lanes.length === 3) {
      return [
        clampShift(centered * 24 + velTerm * 0.72),
        clampShift(-centered * 32 - velTerm),
        clampShift(centered * 20 + velTerm * 0.6),
      ];
    }
    if (lanes.length === 2) {
      return [
        clampShift(centered * 20 + velTerm * 0.65),
        clampShift(-centered * 26 - velTerm * 0.8),
      ];
    }
    return lanes.map(() => 0);
  };

  const stepFrame = () => {
    rafId = 0;
    if (disposed || signal?.aborted) return;
    if (isFrozen()) {
      resetOffsets();
      return;
    }
    smoothVel *= 0.86;
    if (Math.abs(smoothVel) < 0.08) smoothVel = 0;
    const targets = computeTargets();
    let stillMoving = Math.abs(smoothVel) >= 0.08;
    for (let i = 0; i < lanes.length; i += 1) {
      const next = currentY[i] + (targets[i] - currentY[i]) * 0.16;
      if (Math.abs(targets[i] - next) < 0.08) {
        currentY[i] = targets[i];
      } else {
        currentY[i] = next;
        stillMoving = true;
      }
    }
    applyOffsets(currentY);
    if (stillMoving) {
      rafId = win.requestAnimationFrame(stepFrame);
    }
  };

  const scheduleSync = (instant) => {
    if (disposed || signal?.aborted) return;
    if (isFrozen()) {
      if (rafId) {
        win.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      resetOffsets();
      return;
    }
    if (instant) {
      const targets = computeTargets();
      currentY = targets.slice();
      applyOffsets(currentY);
      return;
    }
    if (!rafId) rafId = win.requestAnimationFrame(stepFrame);
  };

  const onScroll = () => {
    const y = win.scrollY || 0;
    const dy = y - lastScrollY;
    lastScrollY = y;
    smoothVel = Math.max(-64, Math.min(64, smoothVel * 0.4 + dy * 0.52));
    scheduleSync(false);
  };

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      layoutLanes();
      scheduleSync(true);
    });
    ro.observe(grid);
  }

  layoutLanes();
  scheduleSync(true);
  win.addEventListener('scroll', onScroll, { passive: true, signal });
  win.addEventListener(
    'resize',
    () => {
      layoutLanes();
      scheduleSync(true);
    },
    { passive: true, signal },
  );

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (rafId) {
      win.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    ro?.disconnect();
    delete host.dataset.wrmActive;
    const frag = doc.createDocumentFragment();
    for (let i = 0; i < cards.length; i += 1) frag.append(cards[i]);
    grid.replaceChildren(frag);
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
