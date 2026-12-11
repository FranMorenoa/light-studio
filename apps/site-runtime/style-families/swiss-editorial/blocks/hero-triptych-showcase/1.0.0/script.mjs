export function init({ root, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-triptych-showcase') || root;
  const wrap = host.querySelector('.se-hts-wrap');
  const head = host.querySelector('.se-hts-head');
  const panels = [...host.querySelectorAll('.se-hts-panel')];
  if (!wrap || panels.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };

  host.classList.add('se-js-active');

  const centerPanel = panels.length >= 3 ? panels[1] : panels[0];
  const centerImg = centerPanel?.querySelector('img');
  const centerFull = document.createElement('div');
  centerFull.className = 'se-hts-centerfull';
  if (centerImg) {
    const img = document.createElement('img');
    img.src = centerImg.currentSrc || centerImg.src;
    img.alt = centerImg.alt || '';
    centerFull.append(img);
  }
  const scrim = document.createElement('div');
  scrim.className = 'se-hts-scrim';
  scrim.setAttribute('aria-hidden', 'true');
  centerFull.append(scrim);
  stamp(centerFull);
  wrap.append(centerFull);

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smooth01 = (t) => {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  };

  let curP = 0;
  let tgtP = 0;
  let rafId = 0;
  let lastTs = 0;
  let disposed = false;

  const computeP = () => {
    const rect = host.getBoundingClientRect();
    const vh = Math.max(320, window.innerHeight || 900);
    const span = Math.max(1, rect.height - vh);
    return clamp01(-rect.top / span);
  };

  const apply = (p) => {
    const isMob = (window.innerWidth || 1200) <= 767;
    const tExp = smooth01(clamp01((p - 0.03) / 0.62));
    const fImg = centerFull.querySelector('img');

    if (tExp >= 0.992) {
      centerFull.style.opacity = '1';
      centerFull.style.clipPath = 'none';
      if (fImg) fImg.style.transform = 'none';
    } else if (tExp <= 0.01) {
      centerFull.style.opacity = '0';
    } else {
      centerFull.style.opacity = '1';
      const topI = (isMob ? 24 : 20) * (1 - tExp);
      const sideI = (isMob ? 12 : 34) * (1 - tExp);
      const botI = (isMob ? 16 : 16) * (1 - tExp);
      centerFull.style.clipPath = `inset(${topI.toFixed(2)}% ${sideI.toFixed(2)}% ${botI.toFixed(2)}% ${sideI.toFixed(2)}%)`;
      if (fImg) fImg.style.transform = `scale(${(1.1 - tExp * 0.1).toFixed(4)})`;
    }

    const wingOp = clamp01(1 - tExp * 1.45);
    if (panels.length >= 2) {
      panels[0].style.opacity = wingOp.toFixed(3);
      panels[0].style.transform = `translate3d(${(-tExp * 46).toFixed(1)}%, 0, 0)`;
    }
    if (panels.length >= 3) {
      panels[2].style.opacity = wingOp.toFixed(3);
      panels[2].style.transform = `translate3d(${(tExp * 46).toFixed(1)}%, 0, 0)`;
    }
    if (panels.length >= 3) {
      panels[1].style.opacity = wingOp.toFixed(3);
    } else if (panels.length === 1) {
      panels[0].style.opacity = wingOp.toFixed(3);
    }

    if (head) {
      const hop = clamp01(1 - tExp * 1.8);
      head.style.opacity = hop.toFixed(3);
      head.style.transform = `translate3d(0, ${(-tExp * 42).toFixed(1)}px, 0)`;
      head.style.pointerEvents = hop > 0.25 ? 'auto' : 'none';
    }
  };

  const tick = (now) => {
    rafId = 0;
    if (disposed) return;
    const dt = lastTs ? Math.min(0.08, Math.max(0.004, (now - lastTs) / 1000)) : 0.0167;
    lastTs = now;
    tgtP = computeP();
    const dp = tgtP - curP;
    if (Math.abs(dp) > 0.0006) {
      curP += dp * Math.min(1, 1 - Math.exp(-dt * 14));
      apply(curP);
      rafId = requestAnimationFrame(tick);
    } else {
      lastTs = 0;
      curP = tgtP;
      apply(curP);
    }
  };

  const handleScroll = () => {
    if (!disposed && !rafId) {
      lastTs = 0;
      rafId = requestAnimationFrame(tick);
    }
  };

  window.addEventListener('scroll', handleScroll, { signal, passive: true });
  window.addEventListener('resize', handleScroll, { signal, passive: true });
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
    { once: true },
  );

  curP = computeP();
  apply(curP);
}
