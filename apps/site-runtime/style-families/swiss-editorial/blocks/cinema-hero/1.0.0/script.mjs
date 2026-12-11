export function init({ root, signal, reducedMotion }) {
  if (reducedMotion) return;
  const host = root.querySelector('.se-cinema-hero') || root;
  const screens = [...host.querySelectorAll('.se-ch-screen')];
  if (screens.length === 0) return;

  let rafId = 0;
  let disposed = false;

  const update = () => {
    rafId = 0;
    if (disposed) return;
    const vh = Math.max(320, window.innerHeight || 900);
    for (const screen of screens) {
      const img = screen.querySelector('img');
      if (!img) continue;
      const rect = screen.getBoundingClientRect();
      const progress = Math.max(0, Math.min(1, (vh - rect.top) / (vh + rect.height)));
      const py = (-6 + progress * 12).toFixed(2);
      const sc = (1.06 + (1 - progress) * 0.04).toFixed(3);
      img.style.transform = `translate3d(0, ${py}%, 0) scale(${sc})`;
    }
  };

  const schedule = () => {
    if (!rafId && !disposed) rafId = requestAnimationFrame(update);
  };

  window.addEventListener('scroll', schedule, { signal, passive: true });
  window.addEventListener('resize', schedule, { signal, passive: true });
  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
    },
    { once: true },
  );

  update();
}
