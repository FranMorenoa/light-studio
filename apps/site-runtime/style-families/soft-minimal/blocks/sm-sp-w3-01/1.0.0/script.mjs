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
  const spotlist = root.querySelector('.sm-sp31-spotlist');
  const stages = [...root.querySelectorAll('.sm-sp31-stage')];
  if (!blockRoot || !spotlist || stages.length === 0) return () => {};

  const items = stages.map((st, index) => ({
    index,
    st,
    trigger: st.querySelector('[data-sm-open]'),
    img: st.querySelector('img'),
    title: st.querySelector('.sm-sp31-title')?.textContent?.trim() || '',
    cap: st.querySelector('.sm-sp31-exif')?.textContent?.trim() || '',
  }));

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  let fullLight = false;
  const bar = tag(doc.createElement('div'));
  bar.className = 'sm-sp31-bar';
  const toggleBtn = tag(doc.createElement('button'));
  toggleBtn.type = 'button';
  toggleBtn.className = 'sm-sp31-toggle';
  toggleBtn.setAttribute('aria-pressed', 'false');
  toggleBtn.textContent = pickLoc4(doc, '全亮显影', '全亮顯影', 'Full Light', '全面照明');
  toggleBtn.addEventListener(
    'click',
    () => {
      fullLight = !fullLight;
      blockRoot.classList.toggle('is-full-light', fullLight);
      toggleBtn.classList.toggle('is-active', fullLight);
      toggleBtn.setAttribute('aria-pressed', fullLight ? 'true' : 'false');
      toggleBtn.textContent = fullLight
        ? pickLoc4(doc, '局部聚光', '局部聚光', 'Spotlight', 'スポットライト')
        : pickLoc4(doc, '全亮显影', '全亮顯影', 'Full Light', '全面照明');
    },
    { signal },
  );
  bar.appendChild(toggleBtn);
  spotlist.parentNode.insertBefore(bar, spotlist);

  if (!reducedMotion) {
    blockRoot.addEventListener(
      'pointermove',
      (e) => {
        if (fullLight) return;
        const r = blockRoot.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const x = Math.max(15, Math.min(85, Math.round(((e.clientX - r.left) / r.width) * 100)));
        const y = Math.max(15, Math.min(85, Math.round(((e.clientY - r.top) / r.height) * 100)));
        setLocalVar(blockRoot, 'spot-x', `${x}%`);
        setLocalVar(blockRoot, 'spot-y', `${y}%`);
      },
      { signal },
    );
    blockRoot.addEventListener(
      'pointerleave',
      () => {
        setLocalVar(blockRoot, 'spot-x', '50%');
        setLocalVar(blockRoot, 'spot-y', '42%');
      },
      { signal },
    );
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
    dialog.setAttribute(
      'aria-label',
      pickLoc4(doc, '灯箱看图', '燈箱看圖', 'Lightbox', '拡大表示'),
    );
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
    prevBtn.setAttribute(
      'aria-label',
      pickLoc4(doc, '上一张', '上一張', 'Previous image', '前の画像へ'),
    );
    prevBtn.textContent = '←';
    const nextBtn = tag(doc.createElement('button'));
    nextBtn.type = 'button';
    nextBtn.className = 'sm-lb-btn';
    nextBtn.setAttribute(
      'aria-label',
      pickLoc4(doc, '下一张', '下一張', 'Next image', '次の画像へ'),
    );
    nextBtn.textContent = '→';
    const closeBtn = tag(doc.createElement('button'));
    closeBtn.type = 'button';
    closeBtn.className = 'sm-lb-btn';
    closeBtn.setAttribute(
      'aria-label',
      pickLoc4(doc, '关闭灯箱', '關閉燈箱', 'Close lightbox', '拡大表示を閉じる'),
    );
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
    blockRoot.classList.remove('is-full-light');
    blockRoot.style.removeProperty('--spot-x');
    blockRoot.style.removeProperty('--spot-y');
    if (inst) {
      blockRoot.style.removeProperty(`--${inst}-spot-x`);
      blockRoot.style.removeProperty(`--${inst}-spot-y`);
    }
  };
}
