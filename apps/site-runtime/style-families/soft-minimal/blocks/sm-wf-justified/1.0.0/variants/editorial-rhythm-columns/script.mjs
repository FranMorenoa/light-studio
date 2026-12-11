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
  const rootEl = root.querySelector('[data-psb-root]') || root.querySelector('.sm-wf-rhythm-cols');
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

  const nodes = [...root.querySelectorAll('.sm-wf1b-item')];
  const items = nodes.map((el, index) => {
    const img = el.querySelector('img');
    const titleEl = el.querySelector('.sm-wf1b-text');
    const caption = (titleEl?.textContent || img?.getAttribute('alt') || '').trim();
    return {
      el,
      img,
      index,
      src: img?.getAttribute('src') || img?.currentSrc || '',
      srcset: img?.getAttribute('srcset') || '',
      alt: img?.getAttribute('alt') || caption,
      caption,
    };
  });

  if (items.length === 0) return () => {};

  const dlg = makeEl(doc, 'dialog', 'sm-wf1b-dlg', inst);
  dlg.setAttribute(
    'aria-label',
    t('图片灯箱检视', '圖片燈箱檢視', 'Image inspection', 'ライトボックス表示'),
  );

  const bar = makeEl(doc, 'div', 'sm-wf1b-dlg-bar', inst);
  const meta = makeEl(doc, 'div', 'sm-wf1b-dlg-meta', inst);
  const countEl = makeEl(doc, 'span', 'sm-wf1b-dlg-count', inst, '');
  const titleEl = makeEl(doc, 'p', 'sm-wf1b-dlg-title', inst, '');
  meta.append(countEl, titleEl);

  const closeBtn = makeEl(doc, 'button', 'sm-wf1b-btn', inst, t('关闭', '關閉', 'Close', '閉じる'));
  closeBtn.type = 'button';
  bar.append(meta, closeBtn);

  const stage = makeEl(doc, 'div', 'sm-wf1b-dlg-stage', inst);
  const prevBtn = makeEl(doc, 'button', 'sm-wf1b-btn', inst, t('上一张', '上一張', 'Prev', '前へ'));
  prevBtn.type = 'button';
  const pic = makeEl(doc, 'img', 'sm-wf1b-dlg-img', inst);
  pic.alt = '';
  const nextBtn = makeEl(doc, 'button', 'sm-wf1b-btn', inst, t('下一张', '下一張', 'Next', '次へ'));
  nextBtn.type = 'button';
  stage.append(prevBtn, pic, nextBtn);

  dlg.append(bar, stage);
  root.append(dlg);
  cleanups.push(() => {
    if (dlg.open) dlg.close();
    dlg.remove();
  });

  let activeIdx = 0;
  function renderSlide() {
    const item = items[activeIdx];
    if (!item) return;
    const src = item.img?.currentSrc || item.src;
    if (src) pic.setAttribute('src', src);
    if (item.srcset) pic.setAttribute('srcset', item.srcset);
    else pic.removeAttribute('srcset');
    pic.alt = item.alt || '';
    countEl.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    titleEl.textContent = item.caption || item.alt || '';
    prevBtn.disabled = items.length <= 1;
    nextBtn.disabled = items.length <= 1;
  }

  function step(delta) {
    if (items.length <= 1) return;
    activeIdx = (activeIdx + delta + items.length) % items.length;
    renderSlide();
  }

  function openAt(idx) {
    activeIdx = Math.max(0, Math.min(items.length - 1, idx));
    renderSlide();
    if (!dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
  }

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

  items.forEach((item, idx) => {
    item.el.setAttribute('data-psb-wf-item', String(idx));
    if (!item.el.hasAttribute('tabindex')) item.el.setAttribute('tabindex', '0');
    if (!item.el.hasAttribute('role')) item.el.setAttribute('role', 'button');
    if (!item.el.hasAttribute('aria-label') && (item.caption || item.alt)) {
      item.el.setAttribute('aria-label', item.caption || item.alt);
    }
    item.el.addEventListener('click', () => openAt(idx), { signal: localSig });
    item.el.addEventListener(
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

  const gridEl = root.querySelector('.sm-wf1b-grid');
  if (gridEl) {
    const ctrlBar = makeEl(doc, 'div', 'sm-wf1b-bar', inst);
    const metaLabel = makeEl(
      doc,
      'span',
      'sm-wf1b-meta',
      inst,
      `${String(items.length).padStart(2, '0')} ${t('帧', '幀', 'frames', '枚')}`,
    );
    const ctrls = makeEl(doc, 'div', 'sm-wf1b-ctrls', inst);

    const colTrack = makeEl(doc, 'div', 'sm-wf1b-track', inst);
    colTrack.setAttribute('role', 'group');
    colTrack.setAttribute('aria-label', t('栏数', '欄數', 'Columns', '列数'));
    let curCols = String(rootEl?.getAttribute('data-psb-param-columns') || params?.columns || '3');
    if (curCols !== '2' && curCols !== '3') curCols = '3';
    const colBtns = ['2', '3'].map((c) => {
      const b = makeEl(doc, 'button', 'sm-wf1b-btn', inst, `${c}${t('列', '欄', 'C', '列')}`);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(c === curCols));
      b.classList.toggle('is-active', c === curCols);
      b.addEventListener(
        'click',
        () => {
          curCols = c;
          rootEl?.setAttribute('data-psb-param-columns', c);
          colBtns.forEach((x, idx) => {
            const on = ['2', '3'][idx] === curCols;
            x.setAttribute('aria-pressed', String(on));
            x.classList.toggle('is-active', on);
          });
        },
        { signal: localSig },
      );
      colTrack.append(b);
      return b;
    });

    let curCadence = String(
      rootEl?.getAttribute('data-psb-param-staggercadence') || params?.staggerCadence || 'gentle',
    );
    if (curCadence !== 'gentle' && curCadence !== 'aligned') curCadence = 'gentle';
    const cadenceBtn = makeEl(
      doc,
      'button',
      'sm-wf1b-btn',
      inst,
      t('错落节奏', '錯落節奏', 'Cadence', '段差'),
    );
    cadenceBtn.type = 'button';
    cadenceBtn.setAttribute('aria-pressed', String(curCadence === 'gentle'));
    cadenceBtn.classList.toggle('is-active', curCadence === 'gentle');
    cadenceBtn.addEventListener(
      'click',
      () => {
        curCadence = curCadence === 'gentle' ? 'aligned' : 'gentle';
        rootEl?.setAttribute('data-psb-param-staggercadence', curCadence);
        cadenceBtn.setAttribute('aria-pressed', String(curCadence === 'gentle'));
        cadenceBtn.classList.toggle('is-active', curCadence === 'gentle');
      },
      { signal: localSig },
    );

    ctrls.append(colTrack, cadenceBtn);
    ctrlBar.append(metaLabel, ctrls);
    gridEl.before(ctrlBar);
    cleanups.push(() => ctrlBar.remove());
  }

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
