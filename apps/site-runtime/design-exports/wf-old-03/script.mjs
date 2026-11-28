// Interaction script for layout wf-old-03 (waterfall-atlas).
// Ported: column-density switch, category filter, simulated "load more".
// Not ported: the original grid rebuild — the fragment already holds the rendered output.

(() => {
  const feed = document.getElementById('masonry-feed');
  const columnButtons = [
    { el: document.getElementById('btn-col-3'), columns: 3 },
    { el: document.getElementById('btn-col-4'), columns: 4 },
    { el: document.getElementById('btn-col-5'), columns: 5 },
  ].filter((entry) => entry.el !== null);

  function setColumns(columns, activeButton) {
    if (!feed) return;
    feed.classList.remove('lg:columns-3', 'lg:columns-4', 'lg:columns-5');
    feed.classList.add('lg:columns-' + columns);
    columnButtons.forEach((entry) => {
      entry.el.classList.remove('active', 'bg-surface-container-highest', 'text-primary', 'font-medium');
      entry.el.classList.add('text-on-surface-variant');
    });
    if (!activeButton) return;
    activeButton.classList.add('active', 'bg-surface-container-highest', 'text-primary', 'font-medium');
    activeButton.classList.remove('text-on-surface-variant');
  }

  columnButtons.forEach((entry) => {
    entry.el.addEventListener('click', () => setColumns(entry.columns, entry.el));
  });

  const filterButtons = document.querySelectorAll('.filter-btn');
  const items = document.querySelectorAll('.masonry-item');

  filterButtons.forEach((button) => {
    button.addEventListener('click', function handleFilterClick() {
      filterButtons.forEach((other) => {
        other.classList.remove('active', 'bg-surface-container-highest', 'text-primary');
        other.classList.add('bg-surface-container-low', 'text-on-surface-variant');
        other.classList.remove('border-surface-variant');
        other.classList.add('border-transparent');
        const stale = other.querySelector('.bg-primary-container');
        if (stale) stale.remove();
      });

      this.classList.add('active', 'bg-surface-container-highest', 'text-primary');
      this.classList.remove('bg-surface-container-low', 'text-on-surface-variant', 'border-transparent');
      this.classList.add('border-surface-variant');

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

  const loadMoreButton = document.getElementById('load-more-btn');
  if (loadMoreButton) {
    loadMoreButton.addEventListener('click', function handleLoadMore() {
      const original = this.innerHTML;
      this.innerHTML =
        '<span class="material-symbols-outlined text-[15px] animate-spin">refresh</span><span>Fetching Stream...</span>';
      this.disabled = true;
      window.setTimeout(() => {
        this.innerHTML = original;
        this.disabled = false;
      }, 900);
    });
  }
})();
