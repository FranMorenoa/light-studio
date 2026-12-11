function makeEl(doc, tag, cls, inst, text) {
  const el = doc.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  if (inst) el.setAttribute('data-psb-instance', inst);
  return el;
}

export function init({ root, signal, params }) {
  const ac = new AbortController();
  const cleanups = [() => ac.abort()];
  const onAbort = () => cleanup();
  signal?.addEventListener('abort', onAbort, { once: true });

  const localSig = ac.signal;
  const rootEl =
    root.querySelector('[data-psb-root]') || root.querySelector('.sm-pure-horizon-row');
  const inst =
    rootEl?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const doc = root.ownerDocument;
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    ''
  ).toLowerCase();
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const isZh = lang.startsWith('zh');
  const isJa = lang.startsWith('ja');
  const t = (zh, tw, en, ja) => (isJa ? ja : isZh ? (isTw ? tw : zh) : en);

  const rowEl = root.querySelector('.sm-pptb-row');
  const figs = [...root.querySelectorAll('.sm-pptb-item')];
  const items = figs.map((el, idx) => {
    const img = el.querySelector('img');
    return {
      el,
      img,
      idx,
      src: img?.getAttribute('src') || img?.currentSrc || '',
      srcset: img?.getAttribute('srcset') || '',
      alt: img?.getAttribute('alt') || '',
    };
  });

  if (!rowEl || items.length === 0) return () => {};

  const dlg = makeEl(doc, 'dialog', 'sm-pptb-dlg', inst);
  dlg.setAttribute('aria-label', t('原幅灯箱检视', '原幅燈箱檢視', 'Frame inspect', '拡大表示'));

  const bar = makeEl(doc, 'div', 'sm-pptb-dlg-bar', inst);
  const meta = makeEl(doc, 'div', 'sm-pptb-dlg-meta', inst);
  const countEl = makeEl(doc, 'span', 'sm-pptb-dlg-count', inst, '');
  const titleEl = makeEl(doc, 'p', 'sm-pptb-dlg-title', inst, '');
  meta.append(countEl, titleEl);

  const closeBtn = makeEl(doc, 'button', 'sm-pptb-btn', inst, t('关闭', '關閉', 'Close', '閉じる'));
  closeBtn.type = 'button';
  bar.append(meta, closeBtn);

  const stage = makeEl(doc, 'div', 'sm-pptb-dlg-stage', inst);
  const prevBtn = makeEl(doc, 'button', 'sm-pptb-btn', inst, t('上一张', '上一張', 'Prev', '前へ'));
  prevBtn.type = 'button';
  const pic = makeEl(doc, 'img', 'sm-pptb-dlg-img', inst);
  pic.alt = '';
  const nextBtn = makeEl(doc, 'button', 'sm-pptb-btn', inst, t('下一张', '下一張', 'Next', '次へ'));
  nextBtn.type = 'button';
  stage.append(prevBtn, pic, nextBtn);

  dlg.append(bar, stage);
  root.append(dlg);
  cleanups.push(() => {
    if (dlg.open) dlg.close();
    dlg.remove();
  });

  let activeIdx = 0;
  const renderSlide = () => {
    const it = items[activeIdx];
    if (!it) return;
    const src = it.img?.currentSrc || it.src;
    if (src) pic.setAttribute('src', src);
    if (it.srcset) pic.setAttribute('srcset', it.srcset);
    else pic.removeAttribute('srcset');
    pic.alt = it.alt || '';
    countEl.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    titleEl.textContent = it.alt || '';
    prevBtn.disabled = items.length <= 1;
    nextBtn.disabled = items.length <= 1;
  };
  const step = (delta) => {
    if (items.length <= 1) return;
    activeIdx = (activeIdx + delta + items.length) % items.length;
    renderSlide();
  };
  const openAt = (idx) => {
    activeIdx = Math.max(0, Math.min(items.length - 1, idx));
    renderSlide();
    if (!dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
  };

  closeBtn.addEventListener('click', () => dlg.close(), { signal: localSig });
  prevBtn.addEventListener('click', () => step(-1), { signal: localSig });
  nextBtn.addEventListener('click', () => step(1), { signal: localSig });
  dlg.addEventListener(
    'click',
    (ev) => {
      if (ev.target === dlg) dlg.close();
    },
    { signal: localSig },
  );
  dlg.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        step(-1);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        step(1);
      }
    },
    { signal: localSig },
  );

  const ctrlBar = makeEl(doc, 'div', 'sm-pptb-bar', inst);
  let curProp = String(
    rootEl?.getAttribute('data-psb-param-proportion') || params?.proportion || 'center-focus',
  );
  if (curProp !== 'even' && curProp !== 'center-focus') curProp = 'center-focus';
  const propBtn = makeEl(
    doc,
    'button',
    'sm-pptb-btn',
    inst,
    curProp === 'even'
      ? t('中幅聚光', '中幅聚光', 'Center Focus', '中央重視')
      : t('等宽三列', '等寬三欄', 'Equal 3-Col', '均等3列'),
  );
  propBtn.type = 'button';
  propBtn.setAttribute('aria-pressed', String(curProp === 'even'));
  propBtn.classList.toggle('is-active', curProp === 'even');
  propBtn.addEventListener(
    'click',
    () => {
      curProp = curProp === 'even' ? 'center-focus' : 'even';
      rootEl?.setAttribute('data-psb-param-proportion', curProp);
      propBtn.setAttribute('aria-pressed', String(curProp === 'even'));
      propBtn.classList.toggle('is-active', curProp === 'even');
      propBtn.textContent =
        curProp === 'even'
          ? t('中幅聚光', '中幅聚光', 'Center Focus', '中央重視')
          : t('等宽三列', '等寬三欄', 'Equal 3-Col', '均等3列');
    },
    { signal: localSig },
  );

  let showIdx =
    String(
      rootEl?.getAttribute('data-psb-param-showindexmark') ?? params?.showIndexMark ?? 'false',
    ) === 'true';
  const idxBtn = makeEl(doc, 'button', 'sm-pptb-btn', inst, t('编号', '編號', 'Index', '番号'));
  idxBtn.type = 'button';
  idxBtn.setAttribute('aria-pressed', String(showIdx));
  idxBtn.classList.toggle('is-active', showIdx);
  idxBtn.addEventListener(
    'click',
    () => {
      showIdx = !showIdx;
      rootEl?.setAttribute('data-psb-param-showindexmark', String(showIdx));
      idxBtn.setAttribute('aria-pressed', String(showIdx));
      idxBtn.classList.toggle('is-active', showIdx);
    },
    { signal: localSig },
  );

  ctrlBar.append(propBtn, idxBtn);
  rowEl.before(ctrlBar);
  cleanups.push(() => ctrlBar.remove());

  items.forEach((it, idx) => {
    it.el.setAttribute('data-psb-pp-item', String(idx));
    if (!it.el.hasAttribute('tabindex')) it.el.setAttribute('tabindex', '0');
    if (!it.el.hasAttribute('role')) it.el.setAttribute('role', 'button');
    if (!it.el.hasAttribute('aria-label') && it.alt) it.el.setAttribute('aria-label', it.alt);
    it.el.addEventListener('click', () => openAt(idx), { signal: localSig });
    it.el.addEventListener(
      'keydown',
      (ev) => {
        if (ev.key === 'Enter' || ev.key === ' ') {
          ev.preventDefault();
          openAt(idx);
        }
      },
      { signal: localSig },
    );
  });

  function cleanup() {
    signal?.removeEventListener('abort', onAbort);
    while (cleanups.length) {
      const fn = cleanups.pop();
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
  }
  return cleanup;
}
