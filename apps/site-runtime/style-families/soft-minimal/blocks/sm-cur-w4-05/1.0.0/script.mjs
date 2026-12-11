function pickLoc4(doc, zh, tw, en, ja) {
  const lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  if (
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo')
  ) {
    return tw;
  }
  if (lang.startsWith('ja')) return ja;
  if (lang.startsWith('en')) return en;
  return zh;
}

export function init({ root, signal }) {
  const holdingsBox = root.querySelector('.sm-cur45-holdings');
  const holdings = Array.from(root.querySelectorAll('.sm-cur45-holding'));
  if (!holdingsBox || holdings.length < 2) return () => {};

  const inst =
    root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst) el.setAttribute('data-psb-instance', inst);
    return el;
  };

  const bar = tag(document.createElement('div'));
  bar.className = 'sm-cur45-bar';
  bar.setAttribute('role', 'tablist');
  bar.setAttribute(
    'aria-label',
    pickLoc4(
      root.ownerDocument,
      '馆藏画页筛选',
      '館藏畫頁篩選',
      'Archival folio filter',
      'アーカイブ絞り込み',
    ),
  );

  const buttons = [];
  const makePill = (label, filterIndex) => {
    const btn = tag(document.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-cur45-pill';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', filterIndex === -1 ? 'true' : 'false');
    btn.dataset.filter = String(filterIndex);
    btn.textContent = label;
    if (filterIndex === -1) btn.classList.add('is-active');
    bar.appendChild(btn);
    buttons.push(btn);
    return btn;
  };

  makePill(
    pickLoc4(root.ownerDocument, '全部', '全部', 'All', 'すべて') +
      ' (' +
      String(holdings.length).padStart(2, '0') +
      ')',
    -1,
  );
  holdings.forEach((h, i) => {
    const idxText = h.querySelector('.sm-cur45-idx')?.textContent?.trim();
    const titleText = h.querySelector('.sm-cur45-title')?.textContent?.trim();
    const label = idxText || String(i + 1).padStart(2, '0');
    const btn = makePill(titleText ? label + ' · ' + titleText.slice(0, 18) : label, i);
    btn.setAttribute(
      'aria-label',
      pickLoc4(root.ownerDocument, '查看画页 ', '檢視畫頁 ', 'Show folio ', '画葉を表示 ') +
        (titleText || label),
    );
  });

  holdingsBox.parentNode.insertBefore(bar, holdingsBox);

  let activeFilter = -1;
  const applyFilter = (target) => {
    activeFilter = target;
    buttons.forEach((b) => {
      const match = Number(b.dataset.filter) === target;
      b.classList.toggle('is-active', match);
      b.setAttribute('aria-selected', match ? 'true' : 'false');
    });
    holdings.forEach((h, i) => {
      const hide = target !== -1 && i !== target;
      h.classList.toggle('is-hidden-holding', hide);
    });
  };

  bar.addEventListener(
    'click',
    (e) => {
      const btn = e.target.closest('.sm-cur45-pill');
      if (!btn) return;
      applyFilter(Number(btn.dataset.filter));
    },
    { signal },
  );

  bar.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      const curIdx = buttons.findIndex((b) => Number(b.dataset.filter) === activeFilter);
      const step = e.key === 'ArrowRight' ? 1 : -1;
      const next = buttons[(curIdx + step + buttons.length) % buttons.length];
      if (!next) return;
      e.preventDefault();
      applyFilter(Number(next.dataset.filter));
      next.focus();
    },
    { signal },
  );

  return () => {
    holdings.forEach((h) => h.classList.remove('is-hidden-holding'));
    bar.remove();
  };
}
