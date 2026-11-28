// Interaction script for layout wf-old-04 (waterfall-atlas).
// Ported: rhythm/dense view switch (toggles lg:col-span-2 on the wide cards), simulated "load more".
// Not ported: the original grid rebuild — the fragment already holds the rendered output.

(() => {
  const viewRhythm = document.getElementById('view-rhythm');
  const viewDense = document.getElementById('view-dense');
  const loadButton = document.getElementById('load-more-btn');

  // The original captured a static list of the wide cards. Resolve the same set here
  // without depending on the extracted #stream-container wrapper.
  const wideCards = Array.from(document.querySelectorAll('.photo-card')).filter((card) =>
    card.classList.contains('lg:col-span-2'),
  );

  function setActive(activeButton, idleButton) {
    idleButton.classList.remove('active', 'bg-surface-container-highest', 'text-primary');
    idleButton.classList.add('text-on-surface-variant');
    activeButton.classList.add('active', 'bg-surface-container-highest', 'text-primary');
    activeButton.classList.remove('text-on-surface-variant');
  }

  if (viewRhythm && viewDense) {
    viewDense.addEventListener('click', () => {
      setActive(viewDense, viewRhythm);
      wideCards.forEach((card) => card.classList.remove('lg:col-span-2'));
    });
    viewRhythm.addEventListener('click', () => {
      setActive(viewRhythm, viewDense);
      wideCards.forEach((card) => card.classList.add('lg:col-span-2'));
    });
  }

  if (loadButton) {
    loadButton.addEventListener('click', function handleLoadMore() {
      this.innerHTML =
        '<span class="material-symbols-outlined text-[13px] animate-spin">sync</span><span>STREAMING DATA...</span>';
      this.disabled = true;
      window.setTimeout(() => {
        this.innerHTML = '<span>ALL STREAM DATA LOADED</span>';
        this.classList.add('text-outline-strong', 'pointer-events-none');
      }, 800);
    });
  }
})();
