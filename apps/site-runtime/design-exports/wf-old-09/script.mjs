// Interaction script for layout wf-old-09 (waterfall-atlas).
// Ported: category filter (toggle active classes, leading dot and border colours, then show/hide items).
// Not ported: the original grid rebuild — the fragment already holds the rendered output.

(() => {
  const filterButtons = document.querySelectorAll('.filter-btn');
  const items = document.querySelectorAll('.masonry-item');

  filterButtons.forEach((button) => {
    button.addEventListener('click', function handleFilterClick() {
      filterButtons.forEach((other) => {
        other.classList.remove('active', 'bg-surface-container-highest', 'text-primary', 'border-[#2e3032]');
        other.classList.add('bg-surface-container-low', 'text-on-surface-variant', 'border-[#242526]');
        const stale = other.querySelector('.bg-primary-container');
        if (stale) stale.remove();
      });

      this.classList.add('active', 'bg-surface-container-highest', 'text-primary', 'border-[#2e3032]');
      this.classList.remove('bg-surface-container-low', 'text-on-surface-variant', 'border-[#242526]');

      const dot = document.createElement('span');
      dot.className = 'w-1.5 h-1.5 bg-primary-container inline-block';
      this.insertBefore(dot, this.firstChild);

      const filterValue = this.getAttribute('data-filter');
      items.forEach((item) => {
        const category = item.getAttribute('data-category');
        item.style.display = filterValue === 'all' || category === filterValue ? 'block' : 'none';
      });
    });
  });
})();
