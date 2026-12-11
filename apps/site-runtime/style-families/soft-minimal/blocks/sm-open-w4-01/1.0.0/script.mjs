export function init({ root, signal, reducedMotion }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w4-01');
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
    inspect: pick4('查看原图', '檢視原圖', 'Lightbox', '拡大表示'),
    prev: pick4('上一帧', '上一幀', 'Prev', '前へ'),
    next: pick4('下一帧', '下一幀', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    group: pick4('横向悬停切帧', '橫向懸停切影格', 'Curtain frame scrubber', 'スクラブ切替'),
  };

  const stage = blk.querySelector('.sm-op12-stage');
  const actions = blk.querySelector('.sm-op12-actions');
  const hud = blk.querySelector('.sm-op12-hud');
  const slideEls = Array.from(blk.querySelectorAll('.sm-op12-slide'));
  if (slideEls.length === 0) return () => {};

  const slides = slideEls.map((el, i) => {
    const img = el.querySelector('img');
    const media = el.querySelector('.sm-op12-media');
    return {
      el,
      media,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op12-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      cap: el.querySelector('.sm-op12-cap')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const bars = stamp(doc.createElement('div'));
  bars.className = 'sm-op12-bars';
  bars.setAttribute('role', 'group');
  bars.setAttribute('aria-label', L.group);

  const barBtns = slides.map((s, idx) => {
    const btn = stamp(doc.createElement('button'));
    btn.type = 'button';
    btn.className = 'sm-op12-bar';
    btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    btn.classList.toggle('is-active', Boolean(idx === 0));
    btn.textContent = s.counter;
    btn.addEventListener('click', () => setActive(idx), { signal });
    bars.append(btn);
    return btn;
  });

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op12-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (actions) {
    if (slides.length > 1) actions.prepend(bars);
    actions.prepend(inspectBtn);
  } else if (hud) {
    if (slides.length > 1) hud.append(bars);
    hud.append(inspectBtn);
  } else {
    if (slides.length > 1) blk.append(bars);
    blk.append(inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op12-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op12-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op12-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op12-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op12-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op12-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op12-dlg-btn';
  closeBtn.textContent = L.close;
  if (slides.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op12-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op12-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op12-dlg-cap';
  dlgFoot.append(dlgCap);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const s = slides[activeIdx];
    const total = String(slides.length).padStart(2, '0');
    dlgMeta.textContent = `${s.counter} / ${total}`;
    dlgImg.src = s.src;
    dlgImg.alt = s.alt || s.cap;
    dlgCap.textContent = s.cap;
    dlgCap.hidden = s.cap === '';
  };

  const setActive = (next) => {
    const total = slides.length;
    activeIdx = ((next % total) + total) % total;
    slides.forEach((s, i) => s.el.classList.toggle('is-active', i === activeIdx));
    barBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (dlg.open) syncDialog();
  };

  setActive(0);

  if (stage && slides.length > 1 && !reducedMotion) {
    stage.addEventListener(
      'pointermove',
      (ev) => {
        if (ev.pointerType && ev.pointerType !== 'mouse') return;
        const view = doc.defaultView;
        if (
          !view ||
          typeof view.matchMedia !== 'function' ||
          !view.matchMedia('(hover: hover) and (pointer: fine)').matches
        ) {
          return;
        }
        const rect = stage.getBoundingClientRect();
        if (!rect.width) return;
        const t = Math.max(0, Math.min(0.9999, (ev.clientX - rect.left) / rect.width));
        const idx = Math.floor(t * slides.length);
        if (idx !== activeIdx) setActive(idx);
      },
      { signal },
    );
  }

  slides.forEach((s) => {
    if (s.media) {
      s.media.addEventListener(
        'click',
        () => {
          syncDialog();
          if (typeof dlg.showModal === 'function') dlg.showModal();
        },
        { signal },
      );
    }
  });
  inspectBtn.addEventListener(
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

  if (stage && slides.length > 1) {
    let downX = 0;
    let downY = 0;
    let tracking = false;
    stage.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        tracking = true;
        downX = ev.clientX;
        downY = ev.clientY;
      },
      { signal },
    );
    stage.addEventListener(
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
    stage.addEventListener(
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
    bars.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
