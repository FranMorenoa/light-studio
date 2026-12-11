export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w3-01');
  if (!blk) return () => {};
  const inst =
    root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') ||
    root.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const stamp = (el) => {
    if (inst) el.setAttribute('data-psb-instance', inst);
    return el;
  };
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
  const pick4 = (zh, tw, en, ja) => (isJa ? ja : isZh ? (isTw ? tw : zh) : en);
  const L = {
    lb: pick4('灯箱大图', '燈箱大圖', 'Lightbox', 'ライトボックス'),
    prev: pick4('上一幕', '上一幕', 'Prev', '前へ'),
    next: pick4('下一幕', '下一幕', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    zones: pick4('横移切片导览', '橫移切片導覽', 'Curtain scene zones', 'カーテン導覧'),
  };

  const curtain = blk.querySelector('.sm-op07-curtain');
  const actions = blk.querySelector('.sm-op07-actions');
  const framesWrap = blk.querySelector('.sm-op07-frames');
  const slideEls = Array.from(blk.querySelectorAll('.sm-op07-slide'));
  if (slideEls.length === 0) return () => {};

  const slides = slideEls.map((el, i) => {
    const img = el.querySelector('img');
    return {
      el,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op07-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op07-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op07-cap')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const zones = stamp(doc.createElement('div'));
  zones.className = 'sm-op07-zones';
  zones.setAttribute('role', 'group');
  zones.setAttribute('aria-label', L.zones);

  const zoneBtns = [];
  if (slides.length > 1) {
    slides.forEach((s, idx) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op07-zone';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.classList.toggle('is-active', Boolean(idx === 0));
      const num = stamp(doc.createElement('span'));
      num.className = 'sm-op07-zone-num';
      num.textContent = s.counter;
      const lbl = stamp(doc.createElement('span'));
      lbl.className = 'sm-op07-zone-lbl';
      lbl.textContent = s.work || s.cap || s.counter;
      btn.append(num, lbl);
      btn.addEventListener('click', () => setActive(idx), { signal });
      btn.addEventListener(
        'pointerenter',
        (ev) => {
          if (ev.pointerType && ev.pointerType !== 'mouse') return;
          const view = doc.defaultView;
          if (
            view &&
            typeof view.matchMedia === 'function' &&
            view.matchMedia('(hover: hover) and (pointer: fine)').matches
          ) {
            setActive(idx);
          }
        },
        { signal },
      );
      zones.append(btn);
      zoneBtns.push(btn);
    });
  }

  const lbBtn = stamp(doc.createElement('button'));
  lbBtn.type = 'button';
  lbBtn.className = 'sm-op07-lb-btn';
  lbBtn.textContent = L.lb;

  if (actions) {
    actions.prepend(lbBtn);
  } else if (curtain) {
    curtain.prepend(lbBtn);
  }
  if (slides.length > 1 && curtain) {
    curtain.append(zones);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op07-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op07-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op07-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op07-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op07-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op07-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op07-dlg-btn';
  closeBtn.textContent = L.close;
  if (slides.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op07-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op07-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op07-dlg-cap';
  dlgFoot.append(dlgCap);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const s = slides[activeIdx];
    const total = String(slides.length).padStart(2, '0');
    dlgMeta.textContent = `${s.counter} / ${total}${s.work ? ' · ' + s.work : ''}`;
    dlgImg.src = s.src;
    dlgImg.alt = s.alt || s.cap || s.work;
    dlgCap.textContent = s.cap;
    dlgCap.hidden = s.cap === '';
  };

  const setActive = (next) => {
    const total = slides.length;
    activeIdx = ((next % total) + total) % total;
    slides.forEach((s, i) => s.el.classList.toggle('is-active', i === activeIdx));
    zoneBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (dlg.open) syncDialog();
  };

  setActive(0);

  lbBtn.addEventListener(
    'click',
    () => {
      syncDialog();
      if (typeof dlg.showModal === 'function') dlg.showModal();
    },
    { signal },
  );
  prevBtn.addEventListener('click', () => setActive(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => setActive(activeIdx + 1), { signal });
  closeBtn.addEventListener('click', () => dlg.close(), { signal });
  dlg.addEventListener(
    'click',
    (ev) => {
      if (ev.target === dlg) dlg.close();
    },
    { signal },
  );
  blk.addEventListener(
    'keydown',
    (ev) => {
      if (slides.length <= 1) return;
      if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        setActive(activeIdx + 1);
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        setActive(activeIdx - 1);
      }
    },
    { signal },
  );

  if (framesWrap && slides.length > 1) {
    let downX = 0;
    let downY = 0;
    let tracking = false;
    framesWrap.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        tracking = true;
        downX = ev.clientX;
        downY = ev.clientY;
      },
      { signal },
    );
    framesWrap.addEventListener(
      'pointerup',
      (ev) => {
        if (!tracking) return;
        tracking = false;
        const dx = ev.clientX - downX;
        const dy = ev.clientY - downY;
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 40) {
          setActive(activeIdx + (dx < 0 ? 1 : -1));
        }
      },
      { signal },
    );
    framesWrap.addEventListener(
      'pointercancel',
      () => {
        tracking = false;
      },
      { signal },
    );
  }

  return () => {
    blk.classList.remove('is-enhanced');
    slides.forEach((s) => s.el.classList.remove('is-active'));
    zones.remove();
    lbBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
