export function init({ root, reducedMotion }) {
  const rootEl = root.querySelector('[data-psb-root]') || root;
  const inst = rootEl.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
  const win = doc.defaultView;
  const _lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  const _loc =
    _lang.startsWith('zh-tw') ||
    _lang.startsWith('zh-hant') ||
    _lang.startsWith('zh-hk') ||
    _lang.startsWith('zh-mo')
      ? 1
      : _lang.startsWith('ja')
        ? 3
        : _lang.startsWith('en')
          ? 2
          : 0;
  const t = (zh, tw, en, ja) => [zh, tw, en, ja][_loc];
  const cleanups = [];
  const rafs = new Set();
  const timers = new Set();
  let activeDialog = null;

  const setVar = (el, name, value) => {
    if (!el) return;
    el.style.setProperty(name, value);
    if (inst && name.startsWith('--')) {
      el.style.setProperty(`--${inst}-${name.slice(2)}`, value);
    }
  };

  const tag = (el, cls, text) => {
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };

  const on = (el, type, fn, opts) => {
    if (!el) return;
    el.addEventListener(type, fn, opts);
    cleanups.push(() => el.removeEventListener(type, fn, opts));
  };

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const setPressed = (el, pressed) => {
    if (!el) return;
    el.setAttribute('aria-pressed', pressed ? 'true' : 'false');
    el.classList.toggle('is-active', Boolean(pressed));
  };

  const collectItems = (selector) => {
    const nodes = [...root.querySelectorAll(selector)];
    return nodes.map((node, idx) => {
      const img = node.querySelector('img');
      const titleEl = node.querySelector('[data-sm-title]');
      const capEl = node.querySelector('[data-sm-cap]');
      const exifEl = node.querySelector('[data-sm-exif]');
      const idxEl = node.querySelector('[data-sm-idx]');
      return {
        node,
        idx,
        src: img?.currentSrc || img?.getAttribute('src') || '',
        alt: img?.getAttribute('alt') || '',
        width: img?.getAttribute('width') || '',
        height: img?.getAttribute('height') || '',
        counter: idxEl?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
        title: titleEl?.textContent?.trim() || '',
        caption: capEl?.textContent?.trim() || '',
        exif: exifEl?.textContent?.trim() || '',
      };
    });
  };

  const openLightbox = (items, startIdx) => {
    if (!items.length) return;
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
    let cur = clamp(startIdx, 0, items.length - 1);
    const dlg = tag(doc.createElement('dialog'), 'sm-lb-dlg');
    dlg.setAttribute(
      'aria-label',
      t('作品灯箱预览', '作品燈箱預覽', 'Lightbox preview', '作品ライトボックス'),
    );

    const head = tag(doc.createElement('div'), 'sm-lb-head');
    const countEl = tag(doc.createElement('span'), 'sm-lb-count');
    const actions = tag(doc.createElement('div'), 'sm-lb-actions');
    const prevBtn = tag(
      doc.createElement('button'),
      'sm-lb-btn',
      t('上一张', '上一張', 'Prev', '前へ'),
    );
    prevBtn.type = 'button';
    const nextBtn = tag(
      doc.createElement('button'),
      'sm-lb-btn',
      t('下一张', '下一張', 'Next', '次へ'),
    );
    nextBtn.type = 'button';
    const closeBtn = tag(
      doc.createElement('button'),
      'sm-lb-btn',
      t('关闭', '關閉', 'Close', '閉じる'),
    );
    closeBtn.type = 'button';
    if (items.length > 1) actions.append(prevBtn, nextBtn);
    actions.append(closeBtn);
    head.append(countEl, actions);

    const stage = tag(doc.createElement('div'), 'sm-lb-stage');
    const img = tag(doc.createElement('img'), 'sm-lb-img');
    stage.append(img);

    const foot = tag(doc.createElement('div'), 'sm-lb-foot');
    const titleEl = tag(doc.createElement('span'), 'sm-lb-title');
    const capEl = tag(doc.createElement('p'), 'sm-lb-cap');
    const exifEl = tag(doc.createElement('span'), 'sm-lb-exif');
    foot.append(titleEl, capEl, exifEl);

    dlg.append(head, stage, foot);

    const renderFrame = () => {
      const it = items[cur];
      countEl.textContent = `${String(cur + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
      img.src = it.src;
      img.alt = it.alt;
      if (it.width) img.setAttribute('width', it.width);
      if (it.height) img.setAttribute('height', it.height);
      titleEl.textContent = it.title;
      titleEl.hidden = !it.title;
      capEl.textContent = it.caption;
      capEl.hidden = !it.caption;
      exifEl.textContent = it.exif;
      exifEl.hidden = !it.exif;
      prevBtn.disabled = cur <= 0;
      nextBtn.disabled = cur >= items.length - 1;
    };

    const closeDlg = () => {
      if (dlg.open) dlg.close();
      dlg.remove();
      if (activeDialog === dlg) activeDialog = null;
    };

    prevBtn.addEventListener('click', () => {
      if (cur > 0) {
        cur -= 1;
        renderFrame();
      }
    });
    nextBtn.addEventListener('click', () => {
      if (cur < items.length - 1) {
        cur += 1;
        renderFrame();
      }
    });
    closeBtn.addEventListener('click', closeDlg);
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) closeDlg();
    });
    dlg.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft' && cur > 0) {
        ev.preventDefault();
        cur -= 1;
        renderFrame();
      } else if (ev.key === 'ArrowRight' && cur < items.length - 1) {
        ev.preventDefault();
        cur += 1;
        renderFrame();
      }
    });
    dlg.addEventListener('cancel', (ev) => {
      ev.preventDefault();
      closeDlg();
    });

    rootEl.append(dlg);
    activeDialog = dlg;
    renderFrame();
    dlg.showModal();
  };

  const items = collectItems('[data-sm-item]');
  const tray = root.querySelector('.sm-tc04-tray');
  const bays = [...root.querySelectorAll('.sm-tc04-bay')];
  const stateBtns = [...root.querySelectorAll('[data-tc04-state]')];
  const readout = root.querySelector('[data-tc04-readout]');
  let manualOverride = null;
  let rafId = 0;

  const setManual = (mode) => {
    manualOverride = mode;
    for (const b of stateBtns) {
      const m = b.getAttribute('data-tc04-state');
      setPressed(b, m === mode);
      b.textContent =
        m === 'developed'
          ? t('显影完成', '顯影完成', 'Developed', '現像完了')
          : t('初显呼吸', '初顯呼吸', 'Emerging', '立ち上がり');
    }
    if (mode === 'emerging') {
      setVar(tray, '--sm-dev-glow', '0.35');
      bays.forEach((bay, i) => {
        setVar(bay, '--sm-bay-op', Math.max(0.38, 0.72 - i * 0.12).toFixed(2));
        setVar(bay, '--sm-bay-y', 10 + i * 6 + 'px');
      });
      if (readout) readout.textContent = '45%';
    } else {
      setVar(tray, '--sm-dev-glow', '0.95');
      bays.forEach((bay) => {
        setVar(bay, '--sm-bay-op', '1');
        setVar(bay, '--sm-bay-y', '0px');
      });
      if (readout) readout.textContent = '100%';
    }
  };

  for (const b of stateBtns) {
    b.textContent =
      b.getAttribute('data-tc04-state') === 'developed'
        ? t('显影完成', '顯影完成', 'Developed', '現像完了')
        : t('初显呼吸', '初顯呼吸', 'Emerging', '立ち上がり');
    on(b, 'click', () => setManual(b.getAttribute('data-tc04-state') || 'developed'));
  }

  const updateScroll = () => {
    rafId = 0;
    if (!tray || manualOverride === 'emerging') return;
    if (reducedMotion || !win) {
      setVar(tray, '--sm-dev-glow', '0.95');
      bays.forEach((bay) => {
        setVar(bay, '--sm-bay-op', '1');
        setVar(bay, '--sm-bay-y', '0px');
      });
      return;
    }
    const vh = win.innerHeight || 900;
    const rect = tray.getBoundingClientRect();
    const center = rect.top + rect.height * 0.5;
    const dist = Math.abs(center - vh * 0.5);
    const norm = clamp(1 - dist / (vh * 0.78), 0, 1);
    setVar(tray, '--sm-dev-glow', (0.32 + norm * 0.68).toFixed(2));
    bays.forEach((bay, i) => {
      const stagger = clamp(norm * 1.28 - i * 0.12, 0, 1);
      setVar(bay, '--sm-bay-op', (0.48 + stagger * 0.52).toFixed(2));
      setVar(bay, '--sm-bay-y', ((1 - stagger) * 14).toFixed(1) + 'px');
    });
    if (readout) readout.textContent = Math.round(48 + norm * 52) + '%';
  };

  if (win) {
    const schedule = () => {
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafs.delete(rafId);
          updateScroll();
        });
        rafs.add(rafId);
      }
    };
    on(win, 'scroll', schedule, { passive: true });
    on(win, 'resize', schedule, { passive: true });
  }
  updateScroll();

  items.forEach((it) => {
    const btn = it.node.querySelector('.sm-tc04-btn');
    on(btn, 'click', () => openLightbox(items, it.idx));
  });

  return () => {
    for (const id of rafs) cancelAnimationFrame(id);
    rafs.clear();
    for (const id of timers) clearTimeout(id);
    timers.clear();
    for (const fn of cleanups) fn();
    cleanups.length = 0;
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
  };
}
