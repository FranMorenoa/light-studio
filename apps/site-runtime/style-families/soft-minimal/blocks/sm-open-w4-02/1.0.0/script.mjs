export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w4-02');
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
    prev: pick4('上一帧', '上一幀', 'Prev', '前へ'),
    next: pick4('下一帧', '下一幀', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    group: pick4(
      '滚轮光圈幕布切换',
      '滾輪光圈幕布切換',
      'Shutter plate selector',
      'シャッター切替',
    ),
  };

  const right = blk.querySelector('.sm-op13-right');
  const actions = blk.querySelector('.sm-op13-actions');
  const reel = blk.querySelector('.sm-op13-reel');
  const plateEls = Array.from(blk.querySelectorAll('.sm-op13-plate'));
  if (plateEls.length === 0) return () => {};

  const plates = plateEls.map((el, i) => {
    const img = el.querySelector('img');
    const aperture = el.querySelector('.sm-op13-aperture');
    return {
      el,
      aperture,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op13-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      cap: el.querySelector('.sm-op13-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-op13-exif')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  blk.classList.add('is-enhanced');

  const nav = stamp(doc.createElement('div'));
  nav.className = 'sm-op13-nav';
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', L.group);

  const pillBtns = [];
  if (plates.length > 1) {
    plates.forEach((p, idx) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op13-pill';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.classList.toggle('is-active', Boolean(idx === 0));
      btn.textContent = p.counter;
      btn.addEventListener('click', () => setActive(idx), { signal });
      nav.append(btn);
      pillBtns.push(btn);
    });
  }

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op13-inspect-btn';
  inspectBtn.textContent = L.inspect;

  if (right) {
    if (plates.length > 1) right.prepend(nav);
    if (actions) actions.prepend(inspectBtn);
    else right.append(inspectBtn);
  } else {
    if (plates.length > 1) blk.prepend(nav);
    blk.append(inspectBtn);
  }

  const dlg = stamp(doc.createElement('dialog'));
  dlg.className = 'sm-op13-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op13-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op13-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op13-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op13-dlg-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op13-dlg-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op13-dlg-btn';
  closeBtn.textContent = L.close;
  if (plates.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op13-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op13-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op13-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-op13-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const syncDialog = () => {
    const p = plates[activeIdx];
    const total = String(plates.length).padStart(2, '0');
    dlgMeta.textContent = `${p.counter} / ${total}`;
    dlgImg.src = p.src;
    dlgImg.alt = p.alt || p.cap;
    dlgCap.textContent = p.cap;
    dlgCap.hidden = p.cap === '';
    dlgExif.textContent = p.exif;
    dlgExif.hidden = p.exif === '';
  };

  const setActive = (next) => {
    const total = plates.length;
    activeIdx = ((next % total) + total) % total;
    plates.forEach((p, i) => p.el.classList.toggle('is-active', i === activeIdx));
    pillBtns.forEach((b, i) => {
      const on = Boolean(i === activeIdx);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.classList.toggle('is-active', on);
    });
    if (dlg.open) syncDialog();
  };

  setActive(0);

  if (reel && plates.length > 1) {
    let wheelLockUntil = 0;
    reel.addEventListener(
      'wheel',
      (ev) => {
        const useX = Math.abs(ev.deltaX) > Math.abs(ev.deltaY);
        const delta = useX ? ev.deltaX : ev.deltaY;
        if (Math.abs(delta) < 8) return;
        const dir = delta > 0 ? 1 : -1;
        if ((dir > 0 && activeIdx >= plates.length - 1) || (dir < 0 && activeIdx <= 0)) return;
        ev.preventDefault();
        const now = Date.now();
        if (now < wheelLockUntil) return;
        wheelLockUntil = now + 260;
        setActive(activeIdx + dir);
      },
      { signal, passive: false },
    );

    let downX = 0;
    let downY = 0;
    let tracking = false;
    reel.addEventListener(
      'pointerdown',
      (ev) => {
        if (ev.button !== 0 && ev.pointerType === 'mouse') return;
        tracking = true;
        downX = ev.clientX;
        downY = ev.clientY;
      },
      { signal },
    );
    reel.addEventListener(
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
    reel.addEventListener(
      'pointercancel',
      () => {
        tracking = false;
      },
      { signal },
    );
  }

  plates.forEach((p) => {
    if (p.aperture) {
      p.aperture.addEventListener(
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
      if (plates.length <= 1) return;
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        if (activeIdx < plates.length - 1 || dlg.open) {
          ev.preventDefault();
          setActive(activeIdx + 1);
        }
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        if (activeIdx > 0 || dlg.open) {
          ev.preventDefault();
          setActive(activeIdx - 1);
        }
      }
    },
    { signal },
  );

  return () => {
    blk.classList.remove('is-enhanced');
    plates.forEach((p) => p.el.classList.remove('is-active'));
    nav.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
