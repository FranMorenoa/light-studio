export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w3-05');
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
    inspect: pick4('查看原图', '檢視原圖', 'Open Full', '全画面表示'),
    prev: pick4('上一时刻', '上一時刻', 'Prev', '前へ'),
    next: pick4('下一时刻', '下一時刻', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    ruler: pick4('视界时辰标尺', '視界時辰標尺', 'Daylight time ruler', '時間帯ルーラー'),
  };

  const actions = blk.querySelector('.sm-op11-actions');
  const track = blk.querySelector('.sm-op11-track');
  const slideEls = Array.from(blk.querySelectorAll('.sm-op11-slide'));
  if (slideEls.length === 0) return () => {};

  const slides = slideEls.map((el, i) => {
    const img = el.querySelector('img');
    const media = el.querySelector('.sm-op11-media');
    return {
      el,
      media,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op11-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op11-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op11-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-op11-exif')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const ruler = stamp(doc.createElement('div'));
  ruler.className = 'sm-op11-ruler-bar';
  ruler.setAttribute('role', 'group');
  ruler.setAttribute('aria-label', L.ruler);

  const slotBtns = [];
  if (slides.length > 1) {
    slides.forEach((s, idx) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op11-slot';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.classList.toggle('is-active', Boolean(idx === 0));
      const num = stamp(doc.createElement('span'));
      num.className = 'sm-op11-slot-num';
      num.textContent = s.counter;
      const lbl = stamp(doc.createElement('span'));
      lbl.className = 'sm-op11-slot-lbl';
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
      ruler.append(btn);
      slotBtns.push(btn);
    });
    blk.append(ruler);
  }

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op11-inspect-btn';
  inspectBtn.textContent = L.inspect;
  if (actions) actions.prepend(inspectBtn);
  else blk.prepend(inspectBtn);

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op11-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op11-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op11-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op11-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op11-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op11-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op11-dlg-btn';
  closeBtn.textContent = L.close;
  if (slides.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op11-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op11-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op11-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-op11-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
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
    dlgExif.textContent = s.exif;
    dlgExif.hidden = s.exif === '';
  };

  const setActive = (next) => {
    const total = slides.length;
    activeIdx = ((next % total) + total) % total;
    slides.forEach((s, i) => s.el.classList.toggle('is-active', i === activeIdx));
    slotBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (dlg.open) syncDialog();
  };

  setActive(0);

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

  if (track && slides.length > 1) {
    let downX = 0;
    let downY = 0;
    let tracking = false;
    track.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        tracking = true;
        downX = ev.clientX;
        downY = ev.clientY;
      },
      { signal },
    );
    track.addEventListener(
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
    track.addEventListener(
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
    ruler.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
