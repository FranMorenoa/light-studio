export function init({ root, signal, reducedMotion }) {
  if (reducedMotion) return;
  const stage = root.querySelector('.se-pd-stage');
  const media = root.querySelector('.se-pd-media');
  if (!stage || !media) return;

  let rafId = 0;
  const update = () => {
    rafId = 0;
    const rect = stage.getBoundingClientRect();
    const vh = window.innerHeight || 900;
    if (rect.bottom < -80 || rect.top > vh + 80) return;
    const centerOffset = (rect.top + rect.height * 0.5 - vh * 0.5) / Math.max(vh, 1);
    const maxShift = Math.max(16, Math.min(rect.height * 0.14, 72));
    const shift = Math.max(-maxShift, Math.min(maxShift, -centerOffset * maxShift * 1.35));
    media.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0)`;
  };

  const schedule = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(update);
  };

  update();
  window.addEventListener('scroll', schedule, { passive: true, signal });
  window.addEventListener('resize', schedule, { passive: true, signal });

  signal?.addEventListener(
    'abort',
    () => {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      media.style.transform = '';
    },
    { once: true },
  );
}
