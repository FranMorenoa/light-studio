const SVG_NS = ['http', '://www.w3.org/2000/svg'].join('');

export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-hero-oblique-slash') || root;
  const canvas = host.querySelector('.se-hos-canvas');
  const poster = host.querySelector('.se-hos-poster');
  const bladesWrap = host.querySelector('.se-hos-blades');
  const blades = [...host.querySelectorAll('.se-hos-blade')];
  if (!canvas || !bladesWrap || blades.length === 0) return;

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

  const cutEl = blades[0].querySelector('.se-hos-cut');
  const imgEl = cutEl?.querySelector('img');
  if (!cutEl || !imgEl) return;

  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', 'se-hos-svg');
  svg.setAttribute('aria-hidden', 'true');
  const line = document.createElementNS(SVG_NS, 'line');
  line.setAttribute('stroke', 'currentColor');
  line.setAttribute('stroke-width', '1.4');
  svg.append(line);
  stamp(svg);
  canvas.append(svg);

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
    const sw = Math.max(320, canvas.clientWidth || 1440);
    const sh = Math.max(320, canvas.clientHeight || 900);
    const isMob = sw <= 767;
    const isWide = params?.slashAngle === 'wide';
    const tSweep = smooth01(clamp01((p - 0.03) / 0.62));

    if (tSweep >= 0.992) {
      cutEl.style.clipPath = 'none';
      imgEl.style.transform = 'none';
      svg.style.opacity = '0';
    } else {
      const topXInit = isMob ? 1.12 : isWide ? 0.78 : 0.66;
      const botXInit = isMob ? 0.16 : isWide ? 0.42 : 0.32;
      const topX = (topXInit - tSweep * (topXInit + 0.45)) * sw;
      const botX = (botXInit - tSweep * (botXInit + 0.45)) * sw;
      cutEl.style.clipPath = `polygon(${topX.toFixed(1)}px 0px, ${sw}px 0px, ${sw}px ${sh}px, ${botX.toFixed(1)}px ${sh}px)`;
      imgEl.style.transform = `scale(${(1.08 - tSweep * 0.08).toFixed(4)})`;

      if (params?.showBladeLine === false) {
        svg.style.opacity = '0';
      } else {
        svg.style.opacity = '1';
        svg.setAttribute('viewBox', `0 0 ${sw} ${sh}`);
        line.setAttribute('x1', topX.toFixed(1));
        line.setAttribute('y1', '0');
        line.setAttribute('x2', botX.toFixed(1));
        line.setAttribute('y2', String(sh));
        line.setAttribute('stroke-opacity', ((1 - tSweep) * 0.55 + 0.15).toFixed(3));
      }
    }

    if (poster) {
      const pop = clamp01(1 - tSweep * 1.55);
      poster.style.opacity = pop.toFixed(3);
      poster.style.transform = `translate3d(${(-tSweep * 36).toFixed(1)}px, ${(-tSweep * 24).toFixed(1)}px, 0)`;
      poster.style.pointerEvents = pop > 0.25 ? 'auto' : 'none';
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
  ro.observe(canvas);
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
