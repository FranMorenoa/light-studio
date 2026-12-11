export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-terrace-unveil') || root;
  const wrap = host.querySelector('.se-htu-wrap');
  const mast = host.querySelector('.se-htu-mast');
  const cols = [...host.querySelectorAll('.se-htu-col')];
  if (!wrap || cols.length === 0) return;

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

  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const smooth01 = (t) => {
    const x = clamp01(t);
    return x * x * (3 - 2 * x);
  };

  const firstImg = cols[0]?.querySelector('img');
  const imgSrc = firstImg?.currentSrc || firstImg?.src || '';
  const imgAlt = firstImg?.alt || '';

  const locked = document.createElement('div');
  locked.className = 'se-htu-locked';
  if (imgSrc) {
    const lImg = document.createElement('img');
    lImg.src = imgSrc;
    lImg.alt = imgAlt;
    locked.append(lImg);
  }
  const lockedScrim = document.createElement('div');
  lockedScrim.className = 'se-htu-lscrim';
  lockedScrim.setAttribute('aria-hidden', 'true');
  locked.append(lockedScrim);

  const stageCols = document.createElement('div');
  stageCols.className = 'se-htu-cols';
  stageCols.setAttribute('aria-hidden', 'true');

  const colCount = 5;
  const colWraps = [];
  const colMonos = [];
  for (let i = 0; i < colCount; i++) {
    const colEl = document.createElement('div');
    colEl.className = 'se-htu-rcol';
    const mono = document.createElement('div');
    mono.className = 'se-htu-rmono';
    if (imgSrc) {
      const mImg = document.createElement('img');
      mImg.src = imgSrc;
      mImg.alt = '';
      mono.append(mImg);
    }
    colEl.append(mono);
    stageCols.append(colEl);
    colWraps.push(colEl);
    colMonos.push(mono);
  }

  stamp(locked);
  stamp(stageCols);
  wrap.append(locked, stageCols);

  const alignCols = () => {
    const sr = wrap.getBoundingClientRect();
    const sw = Math.max(320, sr.width || wrap.clientWidth || 1440);
    const sh = Math.max(320, sr.height || wrap.clientHeight || 900);
    colWraps.forEach((col, idx) => {
      const img = colMonos[idx]?.querySelector('img');
      if (!img) return;
      const cr = col.getBoundingClientRect();
      const ox = cr.width > 4 ? cr.left - sr.left : (sw / colCount) * idx;
      img.style.inlineSize = `${sw.toFixed(2)}px`;
      img.style.blockSize = `${sh.toFixed(2)}px`;
      img.style.left = `${(-ox).toFixed(2)}px`;
      img.style.top = '0px';
    });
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
    const tRise = clamp01((p - 0.03) / 0.65);
    const allLocked = tRise >= 0.985;
    const isGentle = params?.terraceStep === 'gentle';
    const initY = isMob
      ? [100, 100, 74, 58, 44]
      : isGentle
        ? [82, 68, 54, 40, 26]
        : [100, 100, 62, 42, 24];
    const delays = [0.28, 0.21, 0.14, 0.07, 0];

    if (allLocked) {
      stageCols.style.opacity = '0';
      locked.style.opacity = '1';
    } else {
      stageCols.style.opacity = '1';
      locked.style.opacity = '0';
      colMonos.forEach((el, idx) => {
        const lt = smooth01(clamp01((tRise - (delays[idx] ?? 0)) / (1 - (delays[idx] ?? 0))));
        const y = (initY[idx] ?? 50) * (1 - lt);
        el.style.transform = `translate3d(0, ${y.toFixed(2)}%, 0)`;
      });
    }

    if (mast) {
      const pop = clamp01(1 - smooth01(tRise) * 1.45);
      mast.style.opacity = pop.toFixed(3);
      mast.style.transform = `translate3d(0, ${(-smooth01(tRise) * 32).toFixed(1)}px, 0)`;
      mast.style.pointerEvents = pop > 0.3 ? 'auto' : 'none';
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

  const ro = new ResizeObserver(alignCols);
  ro.observe(wrap);
  window.addEventListener('scroll', handleScroll, { signal, passive: true });
  window.addEventListener('resize', handleScroll, { signal, passive: true });
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro.disconnect();
    },
    { once: true },
  );

  alignCols();
  curP = computeP();
  apply(curP);
}
