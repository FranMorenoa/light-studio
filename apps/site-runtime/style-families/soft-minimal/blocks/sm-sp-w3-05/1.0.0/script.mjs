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
  const grid = root.querySelector('.sm-sp35-grid');
  const entries = [...root.querySelectorAll('.sm-sp35-entry')];
  if (!blockRoot || !grid || entries.length === 0) return () => {};

  const items = entries.map((entry, index) => ({
    index,
    entry,
    trigger: entry.querySelector('[data-sm-open]'),
    img: entry.querySelector('img'),
    title: entry.querySelector('.sm-sp35-title')?.textContent?.trim() || '',
    cap: entry.querySelector('.sm-sp35-cap')?.textContent?.trim() || '',
  }));

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  let pinned = false;
  const bar = tag(doc.createElement('div'));
  bar.className = 'sm-sp35-bar';
  const pinBtn = tag(doc.createElement('button'));
  pinBtn.type = 'button';
  pinBtn.className = 'sm-sp35-toggle';
  pinBtn.setAttribute('aria-pressed', 'false');
  pinBtn.textContent = pickLoc4(
    doc,
    '固定放大镜 (2.2×)',
    '固定放大鏡 (2.2×)',
    'Pin Loupe (2.2x)',
    'ルーペ固定 (2.2×)',
  );
  pinBtn.addEventListener(
    'click',
    () => {
      pinned = !pinned;
      pinBtn.classList.toggle('is-active', pinned);
      pinBtn.setAttribute('aria-pressed', pinned ? 'true' : 'false');
      pinBtn.textContent = pinned
        ? pickLoc4(doc, '取消固定放大镜', '取消固定放大鏡', 'Unpin Loupe', 'ルーペ解除')
        : pickLoc4(
            doc,
            '固定放大镜 (2.2×)',
            '固定放大鏡 (2.2×)',
            'Pin Loupe (2.2x)',
            'ルーペ固定 (2.2×)',
          );
      items.forEach((it) => {
        if (!it.img) return;
        setLocalVar(it.img, 'sp35-s', pinned ? '2.2' : '1');
        if (!pinned) {
          setLocalVar(it.img, 'sp35-ox', '50%');
          setLocalVar(it.img, 'sp35-oy', '50%');
        }
      });
    },
    { signal },
  );
  bar.appendChild(pinBtn);
  grid.parentNode.insertBefore(bar, grid);

  items.forEach((it) => {
    if (!it.trigger || !it.img || reducedMotion) return;
    it.trigger.addEventListener(
      'pointermove',
      (e) => {
        const r = it.img.getBoundingClientRect();
        if (!r.width || !r.height) return;
        const ox = Math.max(0, Math.min(100, Math.round(((e.clientX - r.left) / r.width) * 100)));
        const oy = Math.max(0, Math.min(100, Math.round(((e.clientY - r.top) / r.height) * 100)));
        setLocalVar(it.img, 'sp35-ox', `${ox}%`);
        setLocalVar(it.img, 'sp35-oy', `${oy}%`);
        setLocalVar(it.img, 'sp35-s', '2.2');
      },
      { signal },
    );
    it.trigger.addEventListener(
      'pointerleave',
      () => {
        if (pinned) return;
        setLocalVar(it.img, 'sp35-s', '1');
        setLocalVar(it.img, 'sp35-ox', '50%');
        setLocalVar(it.img, 'sp35-oy', '50%');
      },
      { signal },
    );
  });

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
    items.forEach((it) => {
      if (!it.img) return;
      for (const v of ['sp35-ox', 'sp35-oy', 'sp35-s']) {
        it.img.style.removeProperty(`--${v}`);
        if (inst) it.img.style.removeProperty(`--${inst}-${v}`);
      }
    });
  };
}
