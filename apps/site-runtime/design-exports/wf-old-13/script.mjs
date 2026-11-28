// Interaction script for layout wf-old-13 (waterfall-atlas).
// Ported: wheel turned into horizontal scroll, scroll-left/right buttons, axis meter readout,
// dense/compact mode class swap, simulated "fetch more" batch.

(() => {
  const scrollContainer = document.getElementById('scroll-container');
  const axisPos = document.getElementById('axis-pos');
  const leftButton = document.getElementById('btn-scroll-left');
  const rightButton = document.getElementById('btn-scroll-right');
  const fetchButton = document.getElementById('btn-fetch-more');
  const denseButton = document.getElementById('btn-mode-dense');
  const compactButton = document.getElementById('btn-mode-compact');

  if (scrollContainer) {
    scrollContainer.addEventListener(
      'wheel',
      (event) => {
        if (event.deltaY === 0) return;
        event.preventDefault();
        scrollContainer.scrollLeft += event.deltaY * 1.5;
      },
      { passive: false },
    );

    scrollContainer.addEventListener('scroll', () => {
      if (!axisPos) return;
      const meters = (scrollContainer.scrollLeft / 60).toFixed(2);
      axisPos.textContent = (meters < 10 ? '0' : '') + meters + 'm';
    });
  }

  if (leftButton && scrollContainer) {
    leftButton.addEventListener('click', () => {
      scrollContainer.scrollBy({ left: -420, behavior: 'smooth' });
    });
  }

  if (rightButton && scrollContainer) {
    rightButton.addEventListener('click', () => {
      scrollContainer.scrollBy({ left: 420, behavior: 'smooth' });
    });
  }

  if (denseButton && compactButton) {
    denseButton.addEventListener('click', () => {
      denseButton.className =
        'px-2 py-0.5 bg-surface-container-highest text-primary font-medium tracking-wider transition-colors';
      compactButton.className =
        'px-2 py-0.5 text-outline-strong hover:text-on-surface tracking-wider transition-colors';
    });
    compactButton.addEventListener('click', () => {
      compactButton.className =
        'px-2 py-0.5 bg-surface-container-highest text-primary font-medium tracking-wider transition-colors';
      denseButton.className =
        'px-2 py-0.5 text-outline-strong hover:text-on-surface tracking-wider transition-colors';
    });
  }

  if (fetchButton) {
    fetchButton.addEventListener('click', function handleFetchMore() {
      const original = this.innerHTML;
      this.innerHTML =
        '<span class="material-symbols-outlined text-[14px] animate-spin">refresh</span><span>INDEXING...</span>';
      this.disabled = true;
      window.setTimeout(() => {
        this.innerHTML = original;
        this.disabled = false;
        if (scrollContainer) scrollContainer.scrollBy({ left: 300, behavior: 'smooth' });
      }, 600);
    });
  }
})();
