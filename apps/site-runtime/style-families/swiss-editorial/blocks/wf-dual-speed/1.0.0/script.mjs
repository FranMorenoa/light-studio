export function init({ root, params, signal, reducedMotion }) {
  const host = root.querySelector('.se-wf-dual-speed');
  const grid = root.querySelector('.se-wds-grid');
  if (!host || !grid) return;

  const items = Array.from(grid.querySelectorAll('.se-wds-item'));
  if (items.length < 2 || reducedMotion) return;

  const win = root.ownerDocument?.defaultView;
  if (!win) return;

  const inst =
    host.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    (root.id.startsWith('block-') ? root.id.slice(6) : '');

  const trackA = [];
  const trackB = [];
  for (let i = 0; i < items.length; i += 1) {
    if (i % 2 === 0) trackA.push(items[i]);
    else trackB.push(items[i]);
  }

  const amp = params?.staggerOffset === 'subtle' ? 0.55 : 1;
  host.dataset.wdsParallax = 'active';

  let curA = 0;
  let curB = 0;
  let smoothVel = 0;
  let lastScrollY = win.scrollY || 0;
  let rafId = 0;
  let disposed = false;

  const isPaused = () => (win.innerWidth || 0) < 768;

  const setVar = (el, val) => {
    const px = `${val.toFixed(2)}px`;
    el.style.setProperty('--se-wds-y', px);
    if (inst) el.style.setProperty(`--${inst}-se-wds-y`, px);
  };

  const applyTracks = (ya, yb) => {
    for (let i = 0; i < trackA.length; i += 1) setVar(trackA[i], ya);
    for (let i = 0; i < trackB.length; i += 1) setVar(trackB[i], yb);
  };

  const computeTargets = () => {
    const vh = win.innerHeight || 1;
    const rect = grid.getBoundingClientRect();
    const p = Math.max(0, Math.min(1, (vh - rect.top) / (vh + rect.height)));
    const velA = Math.max(-44, Math.min(44, smoothVel * 0.45));
    const velB = Math.max(-56, Math.min(56, smoothVel * 0.65));
    const targetA = (p * 140 + velA) * amp;
    const rawB = -(p * 96 + velB) * amp;
    const targetB = p < 0.08 ? Math.max(-20, rawB) : rawB;
    return { targetA, targetB };
  };

  const stepFrame = () => {
    rafId = 0;
    if (disposed || signal?.aborted) return;
    if (isPaused()) {
      curA = 0;
      curB = 0;
      smoothVel = 0;
      applyTracks(0, 0);
      return;
    }
    smoothVel *= 0.88;
    if (Math.abs(smoothVel) < 0.08) smoothVel = 0;
    const { targetA, targetB } = computeTargets();
    curA += (targetA - curA) * 0.22;
    curB += (targetB - curB) * 0.22;
    if (Math.abs(targetA - curA) < 0.06) curA = targetA;
    if (Math.abs(targetB - curB) < 0.06) curB = targetB;
    applyTracks(curA, curB);
    if (
      Math.abs(targetA - curA) >= 0.06 ||
      Math.abs(targetB - curB) >= 0.06 ||
      Math.abs(smoothVel) >= 0.08
    ) {
      rafId = win.requestAnimationFrame(stepFrame);
    }
  };

  const sync = (instant) => {
    if (disposed || signal?.aborted) return;
    if (isPaused()) {
      if (rafId) {
        win.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      curA = 0;
      curB = 0;
      smoothVel = 0;
      applyTracks(0, 0);
      return;
    }
    if (instant) {
      const { targetA, targetB } = computeTargets();
      curA = targetA;
      curB = targetB;
      applyTracks(curA, curB);
      return;
    }
    if (!rafId) rafId = win.requestAnimationFrame(stepFrame);
  };

  const onScroll = () => {
    const y = win.scrollY || 0;
    const dy = y - lastScrollY;
    lastScrollY = y;
    smoothVel = Math.max(-72, Math.min(72, smoothVel * 0.45 + dy * 0.55));
    sync(false);
  };

  const onResize = () => sync(true);

  win.addEventListener('scroll', onScroll, { passive: true, signal });
  win.addEventListener('resize', onResize, { passive: true, signal });
  sync(true);

  const cleanup = () => {
    if (disposed) return;
    disposed = true;
    if (rafId) {
      win.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    delete host.dataset.wdsParallax;
    for (let i = 0; i < items.length; i += 1) {
      items[i].style.removeProperty('--se-wds-y');
      if (inst) items[i].style.removeProperty(`--${inst}-se-wds-y`);
    }
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
