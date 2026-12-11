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
  const setLocalVar = (el, name, val) => {
    el.style.setProperty(`--${name}`, val);
    if (inst) el.style.setProperty(`--${inst}-${name}`, val);
  };
  const band = root.querySelector('.sm-fb45-band');
  const figs = [...root.querySelectorAll('.sm-fb45-fig')];
  if (!blockRoot || !band || figs.length === 0) return () => {};

  const items = figs.map((fig, index) => ({
    index,
    fig,
    trigger: fig.querySelector('[data-sm-open]'),
    img: fig.querySelector('img'),
    title: fig.querySelector('.sm-fb45-title')?.textContent?.trim() || '',
    cap: fig.querySelector('.sm-fb45-note')?.textContent?.trim() || '',
  }));

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  let flatGround = false;
  const bar = tag(doc.createElement('div'));
  bar.className = 'sm-fb45-bar';
  const toggleBtn = tag(doc.createElement('button'));
  toggleBtn.type = 'button';
  toggleBtn.className = 'sm-fb45-toggle';
  toggleBtn.setAttribute('aria-pressed', 'false');
  toggleBtn.textContent = 'Flat Paper';
  toggleBtn.addEventListener(
    'click',
    () => {
      flatGround = !flatGround;
      blockRoot.classList.toggle('is-flat-ground', flatGround);
      toggleBtn.classList.toggle('is-active', flatGround);
      toggleBtn.setAttribute('aria-pressed', flatGround ? 'true' : 'false');
      toggleBtn.textContent = flatGround ? 'Restore Dusk' : 'Flat Paper';
    },
    { signal },
  );
  bar.appendChild(toggleBtn);
  band.parentNode.insertBefore(bar, band);

  if (!reducedMotion) {
    blockRoot.addEventListener(
      'pointermove',
      (e) => {
        const r = blockRoot.getBoundingClientRect();
        if (!r.height) return;
        const pct = Math.round(((e.clientY - r.top) / r.height) * 100);
        setLocalVar(blockRoot, 'fb45-cut', `${Math.max(45, Math.min(100, pct))}%`);
      },
      { signal },
    );
    blockRoot.addEventListener('pointerleave', () => setLocalVar(blockRoot, 'fb45-cut', '100%'), {
      signal,
    });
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
    bar.remove();
    blockRoot.classList.remove('is-flat-ground');
    blockRoot.style.removeProperty('--fb45-cut');
    if (inst) blockRoot.style.removeProperty(`--${inst}-fb45-cut`);
  };
}
