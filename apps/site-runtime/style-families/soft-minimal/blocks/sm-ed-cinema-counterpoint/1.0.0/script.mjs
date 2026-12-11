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
  const wrapBox = root.querySelector('.sm-ed4-wrap');
  const figures = [...root.querySelectorAll('.sm-ed4-fig')];
  if (!blockRoot || !wrapBox || figures.length === 0) return () => {};

  const items = figures.map((fig, index) => ({
    index,
    fig,
    trigger: fig.querySelector('[data-sm-open]'),
    img: fig.querySelector('img'),
    title: fig.querySelector('.sm-ed4-title')?.textContent?.trim() || '',
    cap: fig.querySelector('.sm-ed4-text')?.textContent?.trim() || '',
  }));

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  let selected = -1;
  let toolbar = null;
  const pills = [];

  const applyFocus = (idx, scroll) => {
    selected = idx;
    items.forEach((it, i) => {
      it.fig.classList.toggle('is-active', idx !== -1 && i === idx);
      it.fig.classList.toggle('is-dimmed', idx !== -1 && i !== idx);
    });
    pills.forEach((p) => {
      const match = Number(p.dataset.idx) === idx;
      p.classList.toggle('is-active', match);
      p.setAttribute('aria-selected', match ? 'true' : 'false');
    });
    if (scroll && idx >= 0) {
      items[idx]?.fig.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  if (items.length > 1) {
    toolbar = tag(doc.createElement('div'));
    toolbar.className = 'sm-ed4-toolbar';
    const pillsBox = tag(doc.createElement('div'));
    pillsBox.className = 'sm-ed4-pills';
    pillsBox.setAttribute('role', 'tablist');
    pillsBox.setAttribute(
      'aria-label',
      pickLoc4(doc, '对位聚焦', '對位聚焦', 'Counterpoint focus', '対位フォーカス'),
    );
    const makePill = (label, idx) => {
      const btn = tag(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-ed4-pill';
      btn.dataset.idx = String(idx);
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === -1 ? 'true' : 'false');
      btn.textContent = label;
      if (idx === -1) btn.classList.add('is-active');
      btn.addEventListener('click', () => applyFocus(idx, idx !== -1), { signal });
      pillsBox.appendChild(btn);
      pills.push(btn);
    };
    makePill(pickLoc4(doc, '全部', '全部', 'All', 'すべて'), -1);
    items.forEach((it, i) =>
      makePill(it.title ? `${pad2(i + 1)} · ${it.title.slice(0, 14)}` : pad2(i + 1), i),
    );
    toolbar.appendChild(pillsBox);
    wrapBox.prepend(toolbar);
    pillsBox.addEventListener(
      'keydown',
      (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const cur = pills.findIndex((p) => Number(p.dataset.idx) === selected);
        const next = pills[(cur + (e.key === 'ArrowRight' ? 1 : -1) + pills.length) % pills.length];
        if (!next) return;
        const nextIdx = Number(next.dataset.idx);
        applyFocus(nextIdx, nextIdx !== -1);
        next.focus();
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
    toolbar?.remove();
    items.forEach((it) => {
      it.fig.classList.remove('is-active', 'is-dimmed');
    });
  };
}
