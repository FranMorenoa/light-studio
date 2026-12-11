export function init({ root, signal, reducedMotion }) {
  const blockRoot = root.querySelector('[data-psb-root]');
  const inst =
    blockRoot?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const folios = root.querySelector('.sm-ed42-folios');
  const leaves = [...root.querySelectorAll('.sm-ed42-leaf')];
  if (!blockRoot || !folios || leaves.length === 0) return () => {};

  const items = leaves.map((leaf, index) => ({
    index,
    leaf,
    trigger: leaf.querySelector('[data-sm-open]'),
    img: leaf.querySelector('img'),
    title: leaf.querySelector('.sm-ed42-title')?.textContent?.trim() || '',
    cap: leaf.querySelector('.sm-ed42-cap')?.textContent?.trim() || '',
  }));

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  const pairCount = Math.ceil(items.length / 2);
  let pairIdx = 0;
  let capsule = null;
  let countEl = null;

  const setPair = (idx, scroll) => {
    pairIdx = (idx + pairCount) % pairCount;
    const start = pairIdx * 2;
    items.forEach((it, i) => it.leaf.classList.toggle('is-active', i >= start && i < start + 2));
    if (countEl) countEl.textContent = `${pad2(pairIdx + 1)} / ${pad2(pairCount)}`;
    if (scroll) {
      items[start]?.leaf.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  if (pairCount > 1) {
    capsule = tag(doc.createElement('div'));
    capsule.className = 'sm-ed42-capsule';
    capsule.setAttribute('role', 'group');
    capsule.setAttribute('aria-label', 'Switch folio pair');
    const prev = tag(doc.createElement('button'));
    prev.type = 'button';
    prev.className = 'sm-ed42-step';
    prev.setAttribute('aria-label', 'Previous pair');
    prev.textContent = '←';
    countEl = tag(doc.createElement('span'));
    countEl.className = 'sm-ed42-count';
    const next = tag(doc.createElement('button'));
    next.type = 'button';
    next.className = 'sm-ed42-step';
    next.setAttribute('aria-label', 'Next pair');
    next.textContent = '→';
    capsule.append(prev, countEl, next);
    folios.parentNode.insertBefore(capsule, folios);
    prev.addEventListener('click', () => setPair(pairIdx - 1, true), { signal });
    next.addEventListener('click', () => setPair(pairIdx + 1, true), { signal });
    capsule.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setPair(pairIdx - 1, true);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setPair(pairIdx + 1, true);
        }
      },
      { signal },
    );
    setPair(0, false);
  }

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
    const wrap = tag(doc.createElement('div'));
    wrap.className = 'sm-lb-wrap';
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
    wrap.append(lbTop, stage, foot);
    dialog.appendChild(wrap);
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
    capsule?.remove();
    items.forEach((it) => it.leaf.classList.remove('is-active'));
  };
}
