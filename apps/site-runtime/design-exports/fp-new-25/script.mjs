// Interaction script for layout fp-new-25 (feature-plate).
// Ported: pointer parallax on the background image.

(() => {
  const bg = document.getElementById('parallax-bg');
  if (!bg) return;

  window.addEventListener(
    'mousemove',
    (event) => {
      const x = (event.clientX / window.innerWidth - 0.5) * 16;
      const y = (event.clientY / window.innerHeight - 0.5) * 12;
      bg.style.transform = 'scale(1.03) translate3d(' + x * -1 + 'px, ' + y * -1 + 'px, 0)';
    },
    { passive: true },
  );
})();
