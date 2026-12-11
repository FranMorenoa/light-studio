function setInstAttr(el, inst) {
  if (!inst || !el) return el;
  el.setAttribute('data-psb-instance', inst);
  return el;
}

function makeEl(doc, tag, cls, inst, text) {
  const el = doc.createElement(tag);
  if (cls) el.className = cls;
  if (text !== undefined) el.textContent = text;
  return setInstAttr(el, inst);
}

function pickLocale4(root, zh, tw, enVal, ja) {
  const lang = (
    root?.ownerDocument?.documentElement?.getAttribute?.('lang') ||
    root?.ownerDocument?.documentElement?.lang ||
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
  if (lang.startsWith('en')) return enVal;
  return zh;
}

function collectMedia(root, sel) {
  return [...root.querySelectorAll(sel)].map((el, index) => {
    const img = el.querySelector('img');
    const cap = el.querySelector('figcaption');
    return {
      el,
      img,
      index,
      src: img?.getAttribute('src') || img?.currentSrc || '',
      srcset: img?.getAttribute('srcset') || '',
      alt: img?.getAttribute('alt') || '',
      caption: (cap?.textContent || img?.getAttribute('alt') || '').trim(),
    };
  });
}

function createLightbox(root, inst, signal) {
  const doc = root.ownerDocument;
  const loc4 = (zh, tw, enVal, ja) => pickLocale4(root, zh, tw, enVal, ja);
  const dlg = makeEl(doc, 'dialog', 'sm-psb-dlg', inst);
  dlg.setAttribute(
    'aria-label',
    loc4('图版灯箱检视', '圖版燈箱檢視', 'Frame inspection', '図版拡大表示'),
  );

  const bar = makeEl(doc, 'div', 'sm-psb-dlg-bar', inst);
  const meta = makeEl(doc, 'div', 'sm-psb-dlg-meta', inst);
  const countEl = makeEl(doc, 'span', 'sm-psb-dlg-count', inst, '');
  const titleEl = makeEl(doc, 'p', 'sm-psb-dlg-title', inst, '');
  meta.append(countEl, titleEl);

  const closeBtn = makeEl(
    doc,
    'button',
    'sm-psb-ctrl-btn',
    inst,
    loc4('关闭', '關閉', 'Close', '閉じる'),
  );
  closeBtn.type = 'button';
  bar.append(meta, closeBtn);

  const stage = makeEl(doc, 'div', 'sm-psb-dlg-stage', inst);
  const prevBtn = makeEl(
    doc,
    'button',
    'sm-psb-ctrl-btn',
    inst,
    loc4('上一张', '上一張', 'Prev', '前へ'),
  );
  prevBtn.type = 'button';
  const pic = makeEl(doc, 'img', 'sm-psb-dlg-img', inst);
  pic.alt = '';
  const nextBtn = makeEl(
    doc,
    'button',
    'sm-psb-ctrl-btn',
    inst,
    loc4('下一张', '下一張', 'Next', '次へ'),
  );
  nextBtn.type = 'button';
  stage.append(prevBtn, pic, nextBtn);

  dlg.append(bar, stage);
  root.append(dlg);

  let activeList = [];
  let activeIdx = 0;

  function renderSlide() {
    const it = activeList[activeIdx];
    if (!it) return;
    const src = it.img?.currentSrc || it.src;
    if (src) pic.setAttribute('src', src);
    if (it.srcset) pic.setAttribute('srcset', it.srcset);
    else pic.removeAttribute('srcset');
    pic.alt = it.alt || '';
    countEl.textContent =
      String(activeIdx + 1).padStart(2, '0') + ' / ' + String(activeList.length).padStart(2, '0');
    titleEl.textContent = it.caption || it.alt || '';
    prevBtn.disabled = activeList.length <= 1;
    nextBtn.disabled = activeList.length <= 1;
  }

  function step(d) {
    if (activeList.length <= 1) return;
    activeIdx = (activeIdx + d + activeList.length) % activeList.length;
    renderSlide();
  }

  closeBtn.addEventListener('click', () => dlg.close(), { signal });
  prevBtn.addEventListener('click', () => step(-1), { signal });
  nextBtn.addEventListener('click', () => step(1), { signal });
  dlg.addEventListener(
    'click',
    (ev) => {
      if (ev.target === dlg) dlg.close();
    },
    { signal },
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
    { signal },
  );

  return {
    open(list, idx) {
      if (!list || !list.length) return;
      activeList = list;
      activeIdx = Math.max(0, Math.min(list.length - 1, idx));
      renderSlide();
      if (!dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
    },
    destroy() {
      if (dlg.open) dlg.close();
      dlg.remove();
    },
  };
}

export function init({ root, signal, params }) {
  const ac = new AbortController();
  const cleanups = [() => ac.abort()];
  const onAbort = () => cleanup();
  signal?.addEventListener('abort', onAbort, { once: true });

  const localSig = ac.signal;
  const rootEl = root.querySelector('[data-psb-root]');
  const inst = rootEl?.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
  const loc4 = (zh, tw, enVal, ja) => pickLocale4(root, zh, tw, enVal, ja);
  const lightbox = createLightbox(root, inst, localSig);
  cleanups.push(() => lightbox.destroy());

  {
    const signal = localSig;

    const stage = root.querySelector('.sm-t12-stage');
    const topEl = root.querySelector('.sm-t12-top');
    const botEl = root.querySelector('.sm-t12-bot');
    const frames = collectMedia(root, '.sm-t12-frame');
    if (stage) {
      const track = makeEl(doc, 'div', 'sm-psb-ctrl-track', inst);
      track.setAttribute('role', 'group');
      track.setAttribute(
        'aria-label',
        loc4('影幕氛围切换', '影幕氛圍切換', 'Scrim atmosphere', '幕の雰囲気切替'),
      );
      const modes = [
        { id: 'mist', zh: '轻雾', en: 'Mist', tw: '輕霧', ja: '淡霧' },
        { id: 'curtain', zh: '暗幕', en: 'Curtain', tw: '暗幕', ja: '暗幕' },
        { id: 'paper', zh: '纯净', en: 'Pure', tw: '純淨', ja: '無垢' },
      ];
      let cur = String(rootEl?.getAttribute('data-psb-param-atmo') || params?.atmo || 'curtain');
      if (!modes.some((m) => m.id === cur)) cur = 'curtain';
      const btns = modes.map((m) => {
        const b = makeEl(doc, 'button', 'sm-psb-ctrl-btn', inst, loc4(m.zh, m.tw, m.en, m.ja));
        b.type = 'button';
        ((el, on) => {
          el.setAttribute('aria-pressed', String(on));
          el.classList.toggle('is-active', Boolean(on));
        })(b, m.id === cur);
        b.addEventListener(
          'click',
          () => {
            cur = m.id;
            rootEl?.setAttribute('data-psb-param-atmo', m.id);
            btns.forEach((x, i) =>
              ((el, on) => {
                el.setAttribute('aria-pressed', String(on));
                el.classList.toggle('is-active', Boolean(on));
              })(x, modes[i].id === m.id),
            );
          },
          { signal },
        );
        track.append(b);
        return b;
      });
      if (botEl) {
        botEl.append(track);
        cleanups.push(() => track.remove());
      }
      if (frames.length > 0 && topEl) {
        const zoomBtn = makeEl(
          doc,
          'button',
          'sm-psb-ctrl-btn sm-psb-ctrl-btn--on-dark',
          inst,
          loc4('灯箱查看', '燈箱檢視', 'Inspect', '拡大表示'),
        );
        zoomBtn.type = 'button';
        zoomBtn.addEventListener('click', () => lightbox.open(frames, 0), { signal });
        topEl.append(zoomBtn);
        cleanups.push(() => zoomBtn.remove());
      }
    }
  }

  function cleanup() {
    signal?.removeEventListener('abort', onAbort);
    while (cleanups.length) {
      const fn = cleanups.pop();
      try {
        fn();
      } catch {
        // ignore cleanup error
      }
    }
  }
  return cleanup;
}
