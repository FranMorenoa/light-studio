// Interaction script for layout wf-old-12 (waterfall-atlas).
// Ported: filmstrip prev/next buttons, scrubber thumb + frame readout on scroll, scrubber seek.

(() => {
  const viewport = document.getElementById('filmstrip-viewport');
  if (!viewport) return;

  const prevButton = document.getElementById('strip-prev');
  const nextButton = document.getElementById('strip-next');
  const scrubberTrack = document.getElementById('scrubber-track');
  const scrubberThumb = document.getElementById('scrubber-thumb');
  const thumbLabel = document.getElementById('thumb-label');
  const cursorFrame = document.getElementById('track-cursor-frame');
  const stripItems = document.querySelectorAll('.strip-item');
  const step = 480;

  if (prevButton) {
    prevButton.addEventListener('click', () => {
      viewport.scrollBy({ left: -step, behavior: 'smooth' });
    });
  }

  if (nextButton) {
    nextButton.addEventListener('click', () => {
      viewport.scrollBy({ left: step, behavior: 'smooth' });
    });
  }

  function updateScrubber() {
    const maxScroll = viewport.scrollWidth - viewport.clientWidth;
    const scrollRatio = maxScroll > 0 ? viewport.scrollLeft / maxScroll : 0;

    if (scrubberTrack && scrubberThumb) {
      const maxThumbTravel = scrubberTrack.clientWidth - scrubberThumb.offsetWidth;
      const thumbPosition = scrollRatio * maxThumbTravel;
      scrubberThumb.style.left = Math.max(0, Math.min(thumbPosition, maxThumbTravel)) + 'px';
    }

    const viewportCenter = viewport.scrollLeft + viewport.clientWidth / 2;
    let closestFrame = 'FRAME 001';
    let minDistance = Infinity;
    stripItems.forEach((item) => {
      const itemCenter = item.offsetLeft + item.offsetWidth / 2;
      const distance = Math.abs(viewportCenter - itemCenter);
      if (distance < minDistance) {
        minDistance = distance;
        closestFrame = item.getAttribute('data-frame') || 'FRAME 001';
      }
    });

    if (cursorFrame) cursorFrame.innerText = closestFrame;
    if (thumbLabel) thumbLabel.innerText = closestFrame.replace('FRAME ', 'F:');
  }

  viewport.addEventListener('scroll', updateScrubber, { passive: true });
  window.addEventListener('resize', updateScrubber);

  if (scrubberTrack) {
    scrubberTrack.addEventListener('click', (event) => {
      const rect = scrubberTrack.getBoundingClientRect();
      const clickX = event.clientX - rect.left;
      const ratio = Math.max(0, Math.min(1, clickX / rect.width));
      const maxScroll = viewport.scrollWidth - viewport.clientWidth;
      viewport.scrollTo({ left: ratio * maxScroll, behavior: 'smooth' });
    });
  }

  updateScrubber();
})();
