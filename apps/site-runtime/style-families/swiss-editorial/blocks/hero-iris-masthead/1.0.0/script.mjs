const SVG_NS = ['http', '://www.w3.org/2000/svg'].join('');

export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-iris') || root;
  const wrap = host.querySelector('.se-ir-wrap');
  const topEl = host.querySelector('.se-ir-top');
  const leftEl = host.querySelector('.se-ir-left');
  const rightEl = host.querySelector('.se-ir-right');
  const stage = host.querySelector('.se-ir-stage');
  const aperture = host.querySelector('.se-ir-aperture');
  const img = aperture?.querySelector('img');
  if (!wrap || !stage || !aperture || !img) return;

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

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'se-ir-svg');
  svg.setAttribute('aria-hidden', 'true');
  const poly = document.createElementNS(SVG_NS, 'polygon');
  poly.setAttribute('fill', 'none');
  poly.setAttribute('stroke', 'currentColor');
  poly.setAttribute('stroke-width', '1.2');
  const ring = document.createElementNS(SVG_NS, 'circle');
  ring.setAttribute('fill', 'none');
  ring.setAttribute('stroke', 'currentColor');
  ring.setAttribute('stroke-width', '0.8');
  ring.setAttribute('stroke-dasharray', '3 5');
  svg.append(poly, ring);

  const fstopBadge = document.createElement('span');
  fstopBadge.className = 'se-counter se-ir-fstop';
  fstopBadge.textContent = 'IRIS · f/16';

  stamp(svg);
  stamp(fstopBadge);
  wrap.append(svg, fstopBadge);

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

  const stops = ['f/16', 'f/11', 'f/8', 'f/5.6', 'f/4', 'f/2.8', 'f/2', 'f/1.4'];

  const apply = (p) => {
    const sw = Math.max(320, wrap.clientWidth || 1440);
    const sh = Math.max(320, wrap.clientHeight || 900);
    const isMob = sw <= 767;
    const cx = sw * 0.5;
    const cy = sh * 0.5;
    const tExp = smooth01(clamp01((p - 0.03) / 0.62));

    const rInit = Math.min(sw * (isMob ? 0.24 : 0.16), sh * (isMob ? 0.14 : 0.2));
    const rMax = Math.hypot(cx, cy) * 1.15;
    const r = rInit + (rMax - rInit) * tExp;

    const sIdx = Math.min(stops.length - 1, Math.floor(tExp * stops.length));
    fstopBadge.textContent = `IRIS · ${stops[sIdx]}`;

    const shape = params?.irisShape;
    if (tExp >= 0.992 || shape === 'full') {
      aperture.style.clipPath = 'none';
      img.style.transform = 'none';
      svg.style.opacity = '0';
    } else if (shape === 'circle') {
      aperture.style.clipPath = `circle(${r.toFixed(1)}px at ${cx.toFixed(1)}px ${cy.toFixed(1)}px)`;
      img.style.transform = `scale(${(1.14 - tExp * 0.14).toFixed(4)})`;
      svg.style.opacity = '1';
      svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
      const op = ((1 - tExp) * 0.58 + 0.14).toFixed(3);
      poly.setAttribute('points', '');
      ring.setAttribute('cx', cx.toFixed(1));
      ring.setAttribute('cy', cy.toFixed(1));
      ring.setAttribute('r', (r + 10).toFixed(1));
      ring.setAttribute('stroke-opacity', op);
    } else {
      const rot = -Math.PI / 8 + tExp * (Math.PI / 3);
      const pts = [];
      for (let i = 0; i < 8; i++) {
        const a = rot + (i * Math.PI) / 4;
        pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
      }
      aperture.style.clipPath = `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(', ')})`;
      img.style.transform = `scale(${(1.14 - tExp * 0.14).toFixed(4)})`;
      svg.style.opacity = '1';
      svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
      const op = ((1 - tExp) * 0.58 + 0.14).toFixed(3);
      poly.setAttribute('points', pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' '));
      poly.setAttribute('stroke-opacity', op);
      ring.setAttribute('cx', cx.toFixed(1));
      ring.setAttribute('cy', cy.toFixed(1));
      ring.setAttribute('r', (r + 10).toFixed(1));
      ring.setAttribute('stroke-opacity', (Number(op) * 0.36).toFixed(3));
    }

    const coverOp = clamp01(1 - tExp * 2.2);
    if (leftEl) {
      leftEl.style.opacity = coverOp.toFixed(3);
      leftEl.style.transform = `translate3d(${(-tExp * 16).toFixed(1)}vw, 0, 0)`;
    }
    if (rightEl) {
      rightEl.style.opacity = coverOp.toFixed(3);
      rightEl.style.transform = `translate3d(${(tExp * 16).toFixed(1)}vw, 0, 0)`;
      rightEl.style.pointerEvents = coverOp > 0.25 ? 'auto' : 'none';
    }
    if (topEl) topEl.style.opacity = coverOp.toFixed(3);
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

  curP = computeP();
  apply(curP);
}
