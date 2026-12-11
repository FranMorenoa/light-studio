export function init({ root, signal }) {
  const blockRoot = root.querySelector('[data-psb-root]');
  const inst =
    blockRoot?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const wrap = root.querySelector('.sm-sp32-wrap');
  const plates = [...root.querySelectorAll('.sm-sp32-plate')];
  if (!blockRoot || !wrap || plates.length === 0) return () => {};

  const items = plates.map((plate, index) => ({
    index,
    plate,
    trigger: plate.querySelector('[data-sm-open]'),
    img: plate.querySelector('img'),
    title: plate.querySelector('.sm-sp32-title')?.textContent?.trim() || '',
    cap: plate.querySelector('.sm-sp32-cap')?.textContent?.trim() || '',
  }));

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  let hideTicks = false;
  const bar = tag(doc.createElement('div'));
  bar.className = 'sm-sp32-bar';
  const tickBtn = tag(doc.createElement('button'));
  tickBtn.type = 'button';
  tickBtn.className = 'sm-sp32-btn';
  tickBtn.setAttribute('aria-pressed', 'false');
  tickBtn.textContent = 'Hide Corner Ticks';
  tickBtn.addEventListener(
    'click',
    () => {
      hideTicks = !hideTicks;
      blockRoot.classList.toggle('is-no-ticks', hideTicks);
      tickBtn.classList.toggle('is-active', hideTicks);
      tickBtn.setAttribute('aria-pressed', hideTicks ? 'true' : 'false');
      tickBtn.textContent = hideTicks ? 'Show Corner Ticks' : 'Hide Corner Ticks';
    },
    { signal },
  );
  const openBtn = tag(doc.createElement('button'));
  openBtn.type = 'button';
  openBtn.className = 'sm-sp32-btn';
  openBtn.textContent = 'Open Lightbox';
  bar.append(tickBtn, openBtn);
  wrap.parentNode.insertBefore(bar, wrap);

  let dialog = null;
  let lbImg = null;
  let lbCount = null;
  let lbTitle = null;
  let lbCap = null;
  let lbIndex = 0;

  const ensureDialog = () => {
    if (dialog) return dialog;
    dialog = tag(doc.createElement('dialog'));
    dialog.className = 'sm-lb-dialog';
    dialog.setAttribute('aria-label', 'Lightbox');
    const lbWrap = tag(doc.createElement('div'));
    lbWrap.className = 'sm-lb-wrap';
    const lbTop = tag(doc.createElement('div'));
    lbTop.className = 'sm-lb-top';
    lbCount = tag(doc.createElement('span'));
    lbCount.className = 'sm-lb-count';
    const actions = tag(doc.createElement('div'));
    actions.className = 'sm-lb-actions';
    const prevBtn = tag(doc.createElement('button'));
    prevBtn.type = 'button';
    prevBtn.className = 'sm-lb-btn';
    prevBtn.setAttribute('aria-label', 'Previous image');
    prevBtn.textContent = '←';
    const nextBtn = tag(doc.createElement('button'));
    nextBtn.type = 'button';
    nextBtn.className = 'sm-lb-btn';
    nextBtn.setAttribute('aria-label', 'Next image');
    nextBtn.textContent = '→';
    const closeBtn = tag(doc.createElement('button'));
    closeBtn.type = 'button';
    closeBtn.className = 'sm-lb-btn';
    closeBtn.setAttribute('aria-label', 'Close lightbox');
    closeBtn.textContent = '×';
    actions.append(prevBtn, nextBtn, closeBtn);
    lbTop.append(lbCount, actions);
    const stage = tag(doc.createElement('div'));
    stage.className = 'sm-lb-stage';
    lbImg = tag(doc.createElement('img'));
    lbImg.className = 'sm-lb-img';
    stage.appendChild(lbImg);
    const foot = tag(doc.createElement('div'));
    foot.className = 'sm-lb-foot';
    lbTitle = tag(doc.createElement('span'));
    lbTitle.className = 'sm-lb-title';
    lbCap = tag(doc.createElement('span'));
    lbCap.className = 'sm-lb-cap';
    foot.append(lbTitle, lbCap);
    lbWrap.append(lbTop, stage, foot);
    dialog.appendChild(lbWrap);
    blockRoot.appendChild(dialog);

    prevBtn.addEventListener('click', () => showSlide(lbIndex - 1), { signal });
    nextBtn.addEventListener('click', () => showSlide(lbIndex + 1), { signal });
    closeBtn.addEventListener('click', () => dialog.close(), { signal });
    dialog.addEventListener(
      'click',
      (e) => {
        if (e.target === dialog) dialog.close();
      },
      { signal },
    );
    dialog.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          showSlide(lbIndex - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          showSlide(lbIndex + 1);
        }
      },
      { signal },
    );
    return dialog;
  };

  const showSlide = (idx) => {
    lbIndex = (idx + items.length) % items.length;
    const it = items[lbIndex];
    if (lbImg && it.img) {
      lbImg.src = it.img.currentSrc || it.img.getAttribute('src') || '';
      lbImg.alt = it.img.getAttribute('alt') || it.title;
    }
    if (lbCount) lbCount.textContent = `${pad2(lbIndex + 1)} / ${pad2(items.length)}`;
    if (lbTitle) lbTitle.textContent = it.title;
    if (lbCap) lbCap.textContent = it.cap;
  };

  openBtn.addEventListener(
    'click',
    () => {
      const d = ensureDialog();
      showSlide(0);
      if (!d.open) d.showModal();
    },
    { signal },
  );

  items.forEach((it, idx) => {
    if (!it.trigger) return;
    it.trigger.addEventListener(
      'click',
      () => {
        const d = ensureDialog();
        showSlide(idx);
        if (!d.open) d.showModal();
      },
      { signal },
    );
  });

  return () => {
    if (dialog?.open) dialog.close();
    dialog?.remove();
    bar.remove();
    blockRoot.classList.remove('is-no-ticks');
  };
}
