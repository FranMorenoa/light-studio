const DEPTH_WEIGHTS = [0, -1.0, 0.72];

export function init({ root, params, signal, reducedMotion }) {
  const section = root.querySelector('.se-sdp-collage');
  if (!section) return;

  const plates = Array.from(section.querySelectorAll('.se-dpc-plate'));
  if (!plates.length || reducedMotion) return;

  let rafId = 0;

  function resetAll() {
    plates.forEach((p) => {
      p.style.transform = '';
    });
  }

  function sync() {
    rafId = 0;
    if (window.innerWidth < 768) {
      resetAll();
      return;
    }
    const vh = Math.max(1, window.innerHeight || 900);
    const secRect = section.getBoundingClientRect();
    if (secRect.bottom < -120 || secRect.top > vh + 120) return;

    const amp =
      (params?.depthAmplitude || section.dataset.psbParamDepthamplitude) === 'subtle' ? 16 : 32;

    plates.forEach((plate, i) => {
      const rect = plate.getBoundingClientRect();
      const rel = (rect.top + rect.height * 0.5 - vh * 0.5) / vh;
      const clampedRel = Math.max(-1, Math.min(1, rel));
      const weight = DEPTH_WEIGHTS[i % DEPTH_WEIGHTS.length];
      if (weight === 0) {
        plate.style.transform = '';
        return;
      }
      const dy = clampedRel * amp * weight;
      plate.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
    });
  }

  function scheduleSync() {
    if (rafId) return;
    rafId = requestAnimationFrame(sync);
  }

  section.classList.add('se-js-active');
  window.addEventListener('scroll', scheduleSync, { passive: true, signal });
  window.addEventListener('resize', scheduleSync, { passive: true, signal });
  sync();

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      resetAll();
    },
    { once: true },
  );
}
