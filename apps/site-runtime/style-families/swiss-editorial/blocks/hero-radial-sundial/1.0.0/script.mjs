const SVG_NS = ['http', '://www.w3.org/2000/svg'].join('');

export function init({ root, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-radial-sundial') || root;
  const stage = host.querySelector('.se-hrs-stage');
  const dial = host.querySelector('.se-hrs-dial');
  const center = host.querySelector('.se-hrs-center');
  const platesWrap = host.querySelector('.se-hrs-plates');
  const plates = [...host.querySelectorAll('.se-hrs-plate')];
  if (!stage || !platesWrap || plates.length === 0) return;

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

  const photoLayer = document.createElement('div');
  photoLayer.className = 'se-hrs-sweep';
  const primaryImg = plates[0]?.querySelector('img');
  if (primaryImg) {
    const img = document.createElement('img');
    img.src = primaryImg.currentSrc || primaryImg.src;
    img.alt = primaryImg.alt || '';
    photoLayer.append(img);
  }

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'se-hrs-svg');
  svg.setAttribute('aria-hidden', 'true');
  const lineV = document.createElementNS(SVG_NS, 'line');
  lineV.setAttribute('stroke', 'currentColor');
  lineV.setAttribute('stroke-width', '1');
  const lineRay = document.createElementNS(SVG_NS, 'line');
  lineRay.setAttribute('stroke', 'currentColor');
  lineRay.setAttribute('stroke-width', '1.3');
  svg.append(lineV, lineRay);

  const azBadge = document.createElement('span');
  azBadge.className = 'se-counter se-hrs-az';
  azBadge.textContent = 'SUNDIAL · 000°';

  stamp(photoLayer);
  stamp(svg);
  stamp(azBadge);
  stage.append(photoLayer, svg, azBadge);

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
    const sw = Math.max(320, stage.clientWidth || 1440);
    const sh = Math.max(320, stage.clientHeight || 900);
    const cx = sw * 0.5;
    const cy = sh * 0.5;
    const R = Math.hypot(cx, cy) + 20;

    const tSweep = smooth01(clamp01((p - 0.03) / 0.64));
    const deg = tSweep * 180;
    azBadge.textContent = `SUNDIAL · ${String(Math.round(deg)).padStart(3, '0')}°`;

    if (tSweep <= 0.002) {
      photoLayer.style.opacity = '0';
      photoLayer.style.maskImage = 'none';
      photoLayer.style.webkitMaskImage = 'none';
      svg.style.opacity = '0';
    } else if (tSweep >= 0.992) {
      photoLayer.style.opacity = '1';
      photoLayer.style.maskImage = 'none';
      photoLayer.style.webkitMaskImage = 'none';
      svg.style.opacity = '0';
    } else {
      photoLayer.style.opacity = '1';
      const m = `conic-gradient(from 0deg at 50% 50%, #000 0deg, #000 ${deg.toFixed(2)}deg, transparent ${(deg + 0.35).toFixed(2)}deg, transparent 180deg, #000 180deg, #000 ${(180 + deg).toFixed(2)}deg, transparent ${(180 + deg + 0.35).toFixed(2)}deg)`;
      photoLayer.style.maskImage = m;
      photoLayer.style.webkitMaskImage = m;

      const rad = ((deg - 90) * Math.PI) / 180;
      const x1 = cx + Math.cos(rad) * R;
      const y1 = cy + Math.sin(rad) * R;
      const x2 = cx - Math.cos(rad) * R;
      const y2 = cy - Math.sin(rad) * R;
      const op = (Math.sin(tSweep * Math.PI) * 0.68).toFixed(3);
      svg.style.opacity = '1';
      svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
      lineV.setAttribute('x1', cx.toFixed(1));
      lineV.setAttribute('y1', '0');
      lineV.setAttribute('x2', cx.toFixed(1));
      lineV.setAttribute('y2', sh.toFixed(1));
      lineV.setAttribute('stroke-opacity', (Number(op) * 0.4).toFixed(3));
      lineRay.setAttribute('x1', x1.toFixed(1));
      lineRay.setAttribute('y1', y1.toFixed(1));
      lineRay.setAttribute('x2', x2.toFixed(1));
      lineRay.setAttribute('y2', y2.toFixed(1));
      lineRay.setAttribute('stroke-opacity', op);
    }

    const fade = clamp01(1 - tSweep * 1.45);
    if (center) {
      center.style.opacity = fade.toFixed(3);
      center.style.pointerEvents = fade > 0.25 ? 'auto' : 'none';
    }
    if (platesWrap) platesWrap.style.opacity = fade.toFixed(3);
    if (dial) {
      dial.style.opacity = fade.toFixed(3);
      dial.style.transform = `translate(-50%, -50%) rotate(${(deg * 0.5).toFixed(1)}deg)`;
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

  const ro = new ResizeObserver(() => apply(curP));
  ro.observe(stage);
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

  curP = computeP();
  apply(curP);
}
