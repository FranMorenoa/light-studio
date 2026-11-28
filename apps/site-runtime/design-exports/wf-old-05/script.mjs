// Interaction script for layout wf-old-05 (waterfall-atlas).
// Ported: drag-to-scroll (x1.75) and vertical wheel turned into horizontal scroll (x1.5).

(() => {
  const container = document.getElementById('gallery-container');
  if (!container) return;

  let isDown = false;
  let startX = 0;
  let scrollLeft = 0;

  container.addEventListener('mousedown', (event) => {
    isDown = true;
    startX = event.pageX - container.offsetLeft;
    scrollLeft = container.scrollLeft;
  });

  window.addEventListener('mouseup', () => {
    isDown = false;
  });

  container.addEventListener('mouseleave', () => {
    isDown = false;
  });

  container.addEventListener('mousemove', (event) => {
    if (!isDown) return;
    event.preventDefault();
    const x = event.pageX - container.offsetLeft;
    const walk = (x - startX) * 1.75;
    container.scrollLeft = scrollLeft - walk;
  });

  container.addEventListener(
    'wheel',
    (event) => {
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        event.preventDefault();
        container.scrollLeft += event.deltaY * 1.5;
      }
    },
    { passive: false },
  );
})();
