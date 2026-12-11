export function init({ root, signal, reducedMotion }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-open-w3-03');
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
    inspect: pick4('打开灯箱', '開啟燈箱', 'Lightbox', '拡大表示'),
    prev: pick4('上一帧', '上一幀', 'Prev', '前へ'),
    next: pick4('下一帧', '下一幀', 'Next', '次へ'),
    close: pick4('关闭', '關閉', 'Close', '閉じる'),
    group: pick4('取景器画幅切换', '觀景窗畫幅切換', 'Finder frame switcher', 'ファインダー切替'),
  };

  const right = blk.querySelector('.sm-op09-right');
  const actions = blk.querySelector('.sm-op09-actions');
  const plateEls = Array.from(blk.querySelectorAll('.sm-op09-plate'));
  if (plateEls.length === 0) return () => {};

  const plates = plateEls.map((el, i) => {
    const img = el.querySelector('img');
    const stage = el.querySelector('.sm-op09-stage');
    return {
      el,
      stage,
      src: img?.currentSrc || img?.getAttribute('src') || '',
      alt: img?.getAttribute('alt') || '',
      counter:
        el.querySelector('.sm-op09-idx')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      work: el.querySelector('.sm-op09-work')?.textContent?.trim() || '',
      cap: el.querySelector('.sm-op09-cap')?.textContent?.trim() || '',
      exif: el.querySelector('.sm-op09-exif')?.textContent?.trim() || '',
    };
  });

  let activeIdx = 0;
  let normX = 0.5;
  let normY = 0.5;

  blk.classList.add('is-enhanced');
  if (reducedMotion) blk.classList.add('is-reduced-motion');

  const setReticleVars = (xPct, yPct) => {
    blk.style.setProperty('--rx', `${xPct}%`);
    blk.style.setProperty('--ry', `${yPct}%`);
    if (inst) {
      blk.style.setProperty(`--${inst}-rx`, `${xPct}%`);
      blk.style.setProperty(`--${inst}-ry`, `${yPct}%`);
    }
  };
  setReticleVars('50', '50');

  const huds = plates.map((p) => {
    const hud = stamp(doc.createElement('span'));
    hud.className = 'sm-op09-hud';
    if (p.stage) p.stage.append(hud);
    return hud;
  });

  const nav = stamp(doc.createElement('div'));
  nav.className = 'sm-op09-nav';
  nav.setAttribute('role', 'group');
  nav.setAttribute('aria-label', L.group);

  const prevMain = stamp(doc.createElement('button'));
  prevMain.type = 'button';
  prevMain.className = 'sm-op09-btn';
  prevMain.textContent = L.prev;
  prevMain.addEventListener('click', () => setActive(activeIdx - 1), { signal });

  const nextMain = stamp(doc.createElement('button'));
  nextMain.type = 'button';
  nextMain.className = 'sm-op09-btn';
  nextMain.textContent = L.next;
  nextMain.addEventListener('click', () => setActive(activeIdx + 1), { signal });

  const pillBtns = [];
  if (plates.length > 1) {
    nav.append(prevMain);
    plates.forEach((p, idx) => {
      const btn = stamp(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-op09-btn';
      btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
      btn.classList.toggle('is-active', Boolean(idx === 0));
      btn.textContent = p.counter;
      btn.addEventListener('click', () => setActive(idx), { signal });
      nav.append(btn);
      pillBtns.push(btn);
    });
    nav.append(nextMain);
  }

  const inspectBtn = stamp(doc.createElement('button'));
  inspectBtn.type = 'button';
  inspectBtn.className = 'sm-op09-btn';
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
  dlg.className = 'sm-op09-dialog';
  const dlgBar = stamp(doc.createElement('div'));
  dlgBar.className = 'sm-op09-dlg-bar';
  const dlgMeta = stamp(doc.createElement('span'));
  dlgMeta.className = 'sm-op09-dlg-meta';
  const dlgNav = stamp(doc.createElement('div'));
  dlgNav.className = 'sm-op09-dlg-nav';
  const prevBtn = stamp(doc.createElement('button'));
  prevBtn.type = 'button';
  prevBtn.className = 'sm-op09-btn';
  prevBtn.textContent = L.prev;
  const nextBtn = stamp(doc.createElement('button'));
  nextBtn.type = 'button';
  nextBtn.className = 'sm-op09-btn';
  nextBtn.textContent = L.next;
  const closeBtn = stamp(doc.createElement('button'));
  closeBtn.type = 'button';
  closeBtn.className = 'sm-op09-btn';
  closeBtn.textContent = L.close;
  if (plates.length > 1) dlgNav.append(prevBtn, nextBtn);
  dlgNav.append(closeBtn);
  dlgBar.append(dlgMeta, dlgNav);

  const dlgStage = stamp(doc.createElement('div'));
  dlgStage.className = 'sm-op09-dlg-stage';
  const dlgImg = stamp(doc.createElement('img'));
  dlgStage.append(dlgImg);

  const dlgFoot = stamp(doc.createElement('div'));
  dlgFoot.className = 'sm-op09-dlg-foot';
  const dlgCap = stamp(doc.createElement('p'));
  dlgCap.className = 'sm-op09-dlg-cap';
  const dlgExif = stamp(doc.createElement('span'));
  dlgExif.className = 'sm-op09-dlg-exif';
  dlgFoot.append(dlgCap, dlgExif);
  dlg.append(dlgBar, dlgStage, dlgFoot);
  blk.append(dlg);

  const refreshHud = () => {
    const p = plates[activeIdx];
    const hud = huds[activeIdx];
    if (!hud) return;
    const coords = `X ${normX.toFixed(2)} · Y ${normY.toFixed(2)}`;
    hud.textContent = p.exif ? `${coords} · ${p.exif}` : coords;
  };

  const syncDialog = () => {
    const p = plates[activeIdx];
    const total = String(plates.length).padStart(2, '0');
    dlgMeta.textContent = `${p.counter} / ${total}${p.work ? ' · ' + p.work : ''}`;
    dlgImg.src = p.src;
    dlgImg.alt = p.alt || p.cap || p.work;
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
    refreshHud();
    if (dlg.open) syncDialog();
  };

  setActive(0);

  plates.forEach((p, idx) => {
    if (!p.stage) return;
    if (!reducedMotion) {
      p.stage.addEventListener(
        'pointermove',
        (ev) => {
          if (ev.pointerType && ev.pointerType !== 'mouse') return;
          const rect = p.stage.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          normX = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
          normY = Math.max(0, Math.min(1, (ev.clientY - rect.top) / rect.height));
          const rx = Math.max(14, Math.min(86, normX * 100)).toFixed(1);
          const ry = Math.max(18, Math.min(82, normY * 100)).toFixed(1);
          setReticleVars(rx, ry);
          if (idx === activeIdx) refreshHud();
        },
        { signal },
      );
    }
    p.stage.addEventListener(
      'click',
      () => {
        syncDialog();
        if (typeof dlg.showModal === 'function') dlg.showModal();
      },
      { signal },
    );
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

  return () => {
    blk.classList.remove('is-enhanced');
    blk.classList.remove('is-reduced-motion');
    blk.style.removeProperty('--rx');
    blk.style.removeProperty('--ry');
    if (inst) {
      blk.style.removeProperty(`--${inst}-rx`);
      blk.style.removeProperty(`--${inst}-ry`);
    }
    plates.forEach((p) => p.el.classList.remove('is-active'));
    huds.forEach((h) => h.remove());
    nav.remove();
    inspectBtn.remove();
    if (dlg.open) dlg.close();
    dlg.remove();
  };
}
