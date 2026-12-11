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

export function init({ root, signal }) {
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

    const framesWrap = root.querySelector('.sm-t15-frames');
    const topEl = root.querySelector('.sm-t15-top');
    const curtain = root.querySelector('.sm-t15-curtain');
    const frames = collectMedia(root, '.sm-t15-frame');
    if (framesWrap && frames.length > 0) {
      framesWrap.classList.add('is-managed');
      let cur = 0;
      const strip = makeEl(doc, 'div', 'sm-t15-strip', inst);
      strip.setAttribute('role', 'group');
      strip.setAttribute(
        'aria-label',
        loc4(
          '影带帧预览切换',
          '影帶影格預覽切換',
          'Story strip frame preview',
          'コマプレビュー切替',
        ),
      );
      const btns = [];
      const setActive = (idx) => {
        cur = Math.max(0, Math.min(frames.length - 1, idx));
        frames.forEach((f, i) => f.el.classList.toggle('is-active', i === cur));
        btns.forEach((b, i) =>
          ((el, on) => {
            el.setAttribute('aria-pressed', String(on));
            el.classList.toggle('is-active', Boolean(on));
          })(b, i === cur),
        );
      };
      frames.forEach((f, idx) => {
        f.el.setAttribute('data-psb-ttl-zoom', String(idx));
        f.el.setAttribute('tabindex', '0');
        f.el.setAttribute('role', 'button');
        f.el.addEventListener('click', () => lightbox.open(frames, idx), { signal });
        f.el.addEventListener(
          'keydown',
          (ev) => {
            if (ev.key === 'Enter' || ev.key === ' ') {
              ev.preventDefault();
              lightbox.open(frames, idx);
            }
          },
          { signal },
        );
        const label =
          String(idx + 1).padStart(2, '0') + (f.caption ? ' · ' + f.caption.slice(0, 16) : '');
        const b = makeEl(doc, 'button', 'sm-psb-ctrl-btn', inst, label);
        b.type = 'button';
        b.addEventListener(
          'pointerenter',
          (ev) => {
            if (ev.pointerType !== 'touch') setActive(idx);
          },
          { signal },
        );
        b.addEventListener('focusin', () => setActive(idx), { signal });
        b.addEventListener('click', () => setActive(idx), { signal });
        btns.push(b);
        strip.append(b);
      });
      if (curtain) {
        curtain.append(strip);
        cleanups.push(() => strip.remove());
      }
      if (topEl) {
        const zoomBtn = makeEl(
          doc,
          'button',
          'sm-psb-ctrl-btn',
          inst,
          loc4('查看原片', '檢視原片', 'Inspect', '拡大表示'),
        );
        zoomBtn.type = 'button';
        zoomBtn.addEventListener('click', () => lightbox.open(frames, cur), { signal });
        topEl.append(zoomBtn);
        cleanups.push(() => zoomBtn.remove());
      }
      setActive(0);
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
