export function init({ root, params, signal }) {
  const wrap = root.querySelector('.se-chapter-index');
  if (!wrap) return;

  const rows = Array.from(wrap.querySelectorAll('.se-ci-row'));
  const previews = wrap.querySelector('.se-ci-previews');
  const plates = previews ? Array.from(previews.querySelectorAll('.se-ci-plate')) : [];

  if (plates.length === 0 || params?.showPreviewStrip === false) {
    rows.forEach((row, idx) => {
      const activateRow = () => {
        rows.forEach((r, i) => {
          if (i === idx) r.setAttribute('data-active', 'true');
          else r.removeAttribute('data-active');
        });
      };
      row.addEventListener('pointerenter', activateRow, { signal });
      row.addEventListener('focusin', activateRow, { signal });
    });
    if (rows[0]) rows[0].setAttribute('data-active', 'true');
    return;
  }

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const el = (tag, cls, text) => {
    const node =
      tag === 'button'
        ? document.createElement('button')
        : tag === 'span'
          ? document.createElement('span')
          : document.createElement('div');
    if (inst) node.setAttribute('data-psb-instance', inst);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const pad2 = (n) => String(n).padStart(2, '0');

  wrap.setAttribute('data-ci-enhanced', 'true');

  const stageHead = el('div', 'se-ci-stage-head');
  const stageCount = el('span', 'se-ci-stage-count', `01 / ${pad2(plates.length)}`);
  const stageLabel = el('span', 'se-ci-stage-label', '');
  stageHead.append(stageCount, stageLabel);

  const plateHost = el('div', 'se-ci-stage-slot');
  previews.prepend(stageHead, plateHost);

  // Detach SSR plates while enhanced so no hidden display:none lazy <img> nodes stay in DOM
  plates.forEach((p) => p.remove());

  let dotsWrap = null;
  let dotBtns = [];
  if (plates.length > 1) {
    dotsWrap = el('div', 'se-ci-dots');
    dotBtns = plates.map((_, idx) => {
      const btn = el('button', 'se-ci-dot', pad2(idx + 1));
      btn.type = 'button';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      if (idx === 0) btn.setAttribute('data-active', 'true');
      btn.addEventListener(
        'click',
        () => {
          setActive(idx, idx);
        },
        { signal },
      );
      dotsWrap.append(btn);
      return btn;
    });
    previews.append(dotsWrap);
  }

  const setActive = (rowIdx, plateIdxOverride) => {
    const safePlateIdx =
      typeof plateIdxOverride === 'number'
        ? ((plateIdxOverride % plates.length) + plates.length) % plates.length
        : ((rowIdx % plates.length) + plates.length) % plates.length;

    rows.forEach((r, i) => {
      if (i === rowIdx) r.setAttribute('data-active', 'true');
      else r.removeAttribute('data-active');
    });

    const activePlate = plates[safePlateIdx];
    if (activePlate) {
      const img = activePlate.querySelector('img');
      if (img) img.loading = 'eager';
      activePlate.setAttribute('data-active', 'true');
      if (plateHost.firstElementChild !== activePlate) {
        plateHost.replaceChildren(activePlate);
      }
    }

    dotBtns.forEach((btn, i) => {
      const isActive = i === safePlateIdx;
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      if (isActive) btn.setAttribute('data-active', 'true');
      else btn.removeAttribute('data-active');
    });

    stageCount.textContent = `${pad2(safePlateIdx + 1)} / ${pad2(plates.length)}`;
    const activeRowLabel = rows[rowIdx]?.querySelector('.se-ci-label')?.textContent?.trim() || '';
    const activePlateCap = activePlate?.querySelector('.se-caption')?.textContent?.trim() || '';
    stageLabel.textContent = activeRowLabel || activePlateCap;
  };

  rows.forEach((row, idx) => {
    row.addEventListener('pointerenter', () => setActive(idx), { signal });
    row.addEventListener('focusin', () => setActive(idx), { signal });
  });

  setActive(0, 0);

  signal?.addEventListener(
    'abort',
    () => {
      wrap.removeAttribute('data-ci-enhanced');
      rows.forEach((r) => r.removeAttribute('data-active'));
      plates.forEach((p) => p.removeAttribute('data-active'));
      stageHead.remove();
      plateHost.remove();
      if (dotsWrap) dotsWrap.remove();
      previews.append(...plates);
    },
    { once: true },
  );
}
