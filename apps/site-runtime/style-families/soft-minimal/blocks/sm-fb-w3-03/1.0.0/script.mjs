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
  const curtains = root.querySelector('.sm-fb33-curtains');
  const wings = [...root.querySelectorAll('.sm-fb33-wing')];
  if (!blockRoot || !curtains || wings.length === 0) return () => {};

  const items = wings.map((w, index) => ({
    index,
    w,
    trigger: w.querySelector('[data-sm-open]'),
    img: w.querySelector('img'),
    title: w.querySelector('.sm-fb33-title')?.textContent?.trim() || '',
    cap: w.querySelector('.sm-fb33-note')?.textContent?.trim() || '',
  }));

  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const pad2 = (n) => String(n).padStart(2, '0');
  let clearSeam = false;
  const bar = tag(doc.createElement('div'));
  bar.className = 'sm-fb33-bar';
  const toggleBtn = tag(doc.createElement('button'));
  toggleBtn.type = 'button';
  toggleBtn.className = 'sm-fb33-toggle';
  toggleBtn.setAttribute('aria-pressed', 'false');
  toggleBtn.textContent = pickLoc4(doc, '微雾轻笼', '微霧輕籠', 'Light Mist', '淡い霧');
  toggleBtn.addEventListener(
    'click',
    () => {
      clearSeam = !clearSeam;
      blockRoot.classList.toggle('is-clear-seam', clearSeam);
      toggleBtn.classList.toggle('is-active', clearSeam);
      toggleBtn.setAttribute('aria-pressed', clearSeam ? 'true' : 'false');
      toggleBtn.textContent = clearSeam
        ? pickLoc4(doc, '浓雾深笼', '濃霧深籠', 'Deep Mist', '深い霧')
        : pickLoc4(doc, '微雾轻笼', '微霧輕籠', 'Light Mist', '淡い霧');
    },
    { signal },
  );
  bar.appendChild(toggleBtn);
  curtains.parentNode.insertBefore(bar, curtains);

  let rafId = 0;
  const updateDrift = () => {
    rafId = 0;
    if (reducedMotion || !win || win.innerWidth <= 740) {
      wings.forEach((w) => setLocalVar(w, 'fb33-py', '0px'));
      return;
    }
    const vh = Math.max(win.innerHeight || 800, 1);
    wings.forEach((w, i) => {
      const r = w.getBoundingClientRect();
      const t = Math.max(-1, Math.min(1, (r.top + r.height * 0.5) / vh - 0.5));
      const py = Math.round(t * (i % 2 === 0 ? 10 : -10) * 10) / 10;
      setLocalVar(w, 'fb33-py', `${py}px`);
    });
  };
  const scheduleDrift = () => {
    if (rafId || reducedMotion || !win) return;
    rafId = win.requestAnimationFrame(updateDrift);
  };
  if (win && !reducedMotion) {
    win.addEventListener('scroll', scheduleDrift, { passive: true, signal });
    win.addEventListener('resize', scheduleDrift, { passive: true, signal });
  }
  updateDrift();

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
    if (rafId && win) win.cancelAnimationFrame(rafId);
    wings.forEach((w) => {
      w.style.removeProperty('--fb33-py');
      if (inst) w.style.removeProperty(`--${inst}-fb33-py`);
    });
    if (dialog?.open) dialog.close();
    dialog?.remove();
    bar.remove();
    blockRoot.classList.remove('is-clear-seam');
  };
}
