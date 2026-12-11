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
  const shell = root.querySelector('.sm-fb34-shell');
  const ribbon = root.querySelector('.sm-fb34-ribbon');
  const cards = [...root.querySelectorAll('.sm-fb34-card')];
  if (!blockRoot || !shell || !ribbon || cards.length === 0) return () => {};

  const items = cards.map((card, index) => ({
    index,
    card,
    trigger: card.querySelector('[data-sm-open]'),
    img: card.querySelector('img'),
    title: card.querySelector('.sm-fb34-title')?.textContent?.trim() || '',
    cap: card.querySelector('.sm-fb34-loc')?.textContent?.trim() || '',
  }));

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  let active = 0;
  let bar = null;
  const pills = [];

  const setActive = (idx, scroll) => {
    active = (idx + items.length) % items.length;
    items.forEach((it, i) => it.card.classList.toggle('is-active', i === active));
    pills.forEach((p, i) => {
      const on = i === active;
      p.classList.toggle('is-active', on);
      p.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (scroll) {
      items[active]?.card.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }
  };

  if (items.length > 1) {
    bar = tag(doc.createElement('div'));
    bar.className = 'sm-fb34-bar';
    bar.setAttribute('role', 'tablist');
    bar.setAttribute(
      'aria-label',
      pickLoc4(doc, '丝带书签标记', '絲帶書籤標記', 'Ribbon markers', 'リボンマーカー'),
    );
    items.forEach((it, i) => {
      const btn = tag(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-fb34-pill';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
      btn.textContent = pad2(i + 1);
      btn.addEventListener('click', () => setActive(i, true), { signal });
      bar.appendChild(btn);
      pills.push(btn);
    });
    shell.parentNode.insertBefore(bar, shell);
    setActive(0, false);
  }

  let dragStartX = 0;
  let dragScrollLeft = 0;
  let dragging = false;
  let didDrag = false;

  ribbon.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      dragging = true;
      didDrag = false;
      dragStartX = e.clientX;
      dragScrollLeft = ribbon.scrollLeft;
    },
    { signal },
  );
  ribbon.addEventListener(
    'pointermove',
    (e) => {
      if (!dragging) return;
      const dx = e.clientX - dragStartX;
      if (Math.abs(dx) > 6) {
        didDrag = true;
        ribbon.classList.add('is-dragging');
      }
      if (didDrag) ribbon.scrollLeft = dragScrollLeft - dx;
    },
    { signal },
  );
  const stopDrag = () => {
    dragging = false;
    ribbon.classList.remove('is-dragging');
  };
  ribbon.addEventListener('pointerup', stopDrag, { signal });
  ribbon.addEventListener('pointercancel', stopDrag, { signal });
  ribbon.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && ribbon.scrollWidth > ribbon.clientWidth) {
        e.preventDefault();
        ribbon.scrollLeft += e.deltaY;
      }
    },
    { passive: false, signal },
  );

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
    setActive(lbIndex, false);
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
        if (didDrag) {
          didDrag = false;
          return;
        }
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
    bar?.remove();
    ribbon.classList.remove('is-dragging');
    items.forEach((it) => it.card.classList.remove('is-active'));
  };
}
