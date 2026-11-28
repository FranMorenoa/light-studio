// Interaction script for layout wf-old-14 (waterfall-atlas).
// Ported: horizontal scroll progress bar + percentage, slide-left/right buttons, drag-to-scroll
// (x1.5), wheel turned into horizontal scroll, category filter with show/hide.

(() => {
  const scrollBox = document.getElementById('scroll-wrapper');
  if (!scrollBox) return;

  const progressBar = document.getElementById('scroll-progress-bar');
  const progressText = document.getElementById('scroll-percentage');
  const leftButton = document.getElementById('slide-left');
  const rightButton = document.getElementById('slide-right');
  const filterButtons = document.querySelectorAll('.filter-btn');
  const photoCards = document.querySelectorAll('.photo-card');

  function updateProgress() {
    const maxScroll = scrollBox.scrollWidth - scrollBox.clientWidth;
    const percent = maxScroll <= 0 ? 100 : Math.min(100, Math.max(0, Math.round((scrollBox.scrollLeft / maxScroll) * 100)));
    if (progressBar) progressBar.style.width = percent + '%';
    if (progressText) progressText.textContent = percent + '%';
  }

  scrollBox.addEventListener('scroll', updateProgress, { passive: true });
  window.addEventListener('resize', updateProgress);

  if (leftButton) {
    leftButton.addEventListener('click', () => {
      scrollBox.scrollBy({ left: -420, behavior: 'smooth' });
    });
  }

  if (rightButton) {
    rightButton.addEventListener('click', () => {
      scrollBox.scrollBy({ left: 420, behavior: 'smooth' });
    });
  }

  let isDown = false;
  let startX = 0;
  let scrollLeft = 0;

  scrollBox.addEventListener('mousedown', (event) => {
    isDown = true;
    scrollBox.classList.add('cursor-grabbing');
    startX = event.pageX - scrollBox.offsetLeft;
    scrollLeft = scrollBox.scrollLeft;
  });

  window.addEventListener('mouseup', () => {
    isDown = false;
    scrollBox.classList.remove('cursor-grabbing');
  });

  scrollBox.addEventListener('mousemove', (event) => {
    if (!isDown) return;
    event.preventDefault();
    const x = event.pageX - scrollBox.offsetLeft;
    scrollBox.scrollLeft = scrollLeft - (x - startX) * 1.5;
  });

  scrollBox.addEventListener(
    'wheel',
    (event) => {
      if (Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
        scrollBox.scrollLeft += event.deltaY;
        event.preventDefault();
      }
    },
    { passive: false },
  );

  filterButtons.forEach((button) => {
    button.addEventListener('click', function handleFilterClick() {
      filterButtons.forEach((other) => {
        other.classList.remove('active', 'bg-surface-container-highest', 'text-primary');
        other.classList.add('bg-surface-container-low', 'text-on-surface-variant');
        const stale = other.querySelector('.bg-primary-container');
        if (stale) stale.remove();
      });

      this.classList.add('active', 'bg-surface-container-highest', 'text-primary');
      this.classList.remove('bg-surface-container-low', 'text-on-surface-variant');

      const dot = document.createElement('span');
      dot.className = 'w-1.5 h-1.5 bg-primary-container inline-block';
      this.insertBefore(dot, this.firstChild);

      const filterValue = this.getAttribute('data-filter');
      photoCards.forEach((card) => {
        const category = card.getAttribute('data-category');
        if (filterValue === 'all' || category === filterValue) {
          card.style.display = 'block';
          card.style.opacity = '1';
        } else {
          card.style.display = 'none';
        }
      });

      updateProgress();
    });
  });

  updateProgress();
})();
