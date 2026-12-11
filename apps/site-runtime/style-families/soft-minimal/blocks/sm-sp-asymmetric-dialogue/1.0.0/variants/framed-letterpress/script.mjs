export function init({ root, signal, reducedMotion }) {
  const blockRoot =
    root.querySelector('[data-psb-root]') || root.querySelector('.sm-sp-letterpress');
  const inst =
    blockRoot?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };

  const doc = root.ownerDocument;
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    'zh-CN'
  ).toLowerCase();
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const isZh = lang.startsWith('zh');
  const isJa = lang.startsWith('ja');
  const t = (zh, tw, en, ja) => (isJa ? ja : isZh ? (isTw ? tw : zh) : en);

  const figs = [...root.querySelectorAll('.sm-sp2b-fig')];
  if (!blockRoot || figs.length === 0) return () => {};

  const items = figs.map((fig, index) => ({
    index,
    fig,
    trigger: fig.querySelector('[data-sm-open]'),
    img: fig.querySelector('img'),
    title: fig.querySelector('.sm-sp2b-title')?.textContent?.trim() || '',
    cap: fig.querySelector('.sm-sp2b-exif')?.textContent?.trim() || '',
  }));

  const pad2 = (n) => String(n).padStart(2, '0');
  let active = 0;
  let bar = null;
  const pills = [];

  const setActive = (idx, scroll) => {
    active = (idx + items.length) % items.length;
    items.forEach((it, i) => it.fig.classList.toggle('is-active', i === active));
    pills.forEach((p, i) => {
      const on = i === active;
      p.classList.toggle('is-active', on);
      p.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    if (scroll) {
      items[active]?.fig.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'center',
      });
    }
  };

  const band = root.querySelector('.sm-sp2b-frame-band');
  if (band && items.length > 1) {
    bar = tag(doc.createElement('div'));
    bar.className = 'sm-sp2b-bar';
    items.forEach((_, i) => {
      const btn = tag(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-sp2b-pill';
      btn.textContent = pad2(i + 1);
      btn.addEventListener('click', () => setActive(i, true), { signal });
      bar.appendChild(btn);
      pills.push(btn);
    });
    band.before(bar);
    setActive(0, false);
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
    dialog.className = 'sm-sp2b-dlg';
    dialog.setAttribute('aria-label', t('大图检视', '大圖檢視', 'Lightbox', '拡大表示'));
    const wrap = tag(doc.createElement('div'));
    wrap.className = 'sm-sp2b-dlg-wrap';
    const lbTop = tag(doc.createElement('div'));
    lbTop.className = 'sm-sp2b-dlg-top';
    lbCount = tag(doc.createElement('span'));
    lbCount.className = 'sm-sp2b-dlg-count';
    const actions = tag(doc.createElement('div'));
    actions.className = 'sm-sp2b-dlg-actions';
    const prevBtn = tag(doc.createElement('button'));
    prevBtn.type = 'button';
    prevBtn.className = 'sm-sp2b-dlg-btn';
    prevBtn.setAttribute('aria-label', t('上一幅', '上一幅', 'Previous image', '前へ'));
    prevBtn.textContent = '←';
    const nextBtn = tag(doc.createElement('button'));
    nextBtn.type = 'button';
    nextBtn.className = 'sm-sp2b-dlg-btn';
    nextBtn.setAttribute('aria-label', t('下一幅', '下一幅', 'Next image', '次へ'));
    nextBtn.textContent = '→';
    const closeBtn = tag(doc.createElement('button'));
    closeBtn.type = 'button';
    closeBtn.className = 'sm-sp2b-dlg-btn';
    closeBtn.setAttribute('aria-label', t('关闭', '關閉', 'Close lightbox', '閉じる'));
    closeBtn.textContent = '×';
    if (items.length > 1) actions.append(prevBtn, nextBtn);
    actions.append(closeBtn);
    lbTop.append(lbCount, actions);
    const stage = tag(doc.createElement('div'));
    stage.className = 'sm-sp2b-dlg-stage';
    lbImg = tag(doc.createElement('img'));
    lbImg.className = 'sm-sp2b-dlg-img';
    stage.appendChild(lbImg);
    const foot = tag(doc.createElement('div'));
    foot.className = 'sm-sp2b-dlg-foot';
    lbTitle = tag(doc.createElement('span'));
    lbTitle.className = 'sm-sp2b-title';
    lbCap = tag(doc.createElement('span'));
    lbCap.className = 'sm-sp2b-exif';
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
        setActive(idx, false);
        const d = ensureDialog();
        showSlide(idx);
        if (!d.open && typeof d.showModal === 'function') d.showModal();
      },
      { signal },
    );
  });

  return () => {
    if (dialog?.open) dialog.close();
    dialog?.remove();
    bar?.remove();
    items.forEach((it) => it.fig.classList.remove('is-active'));
  };
}
