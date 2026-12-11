export function init({ root, reducedMotion }) {
  const rootEl = root.querySelector('[data-psb-root]') || root;
  const inst = rootEl.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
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
  const boards = [...root.querySelectorAll('.sm-tcw44-board')];
  const presetBtns = [...root.querySelectorAll('[data-tcw44-preset]')];
  const readout = root.querySelector('[data-tcw44-readout]');

  const presetMap = {
    left: { rx: 1.5, ry: -4.2, pos: 30, deg: 108, label: t('左倾', '左傾', 'Tilt Left', '左傾き') },
    flat: { rx: 0, ry: 0, pos: 46, deg: 118, label: t('水平', '水平', 'Level', '水平') },
    right: {
      rx: 1.5,
      ry: 4.2,
      pos: 64,
      deg: 128,
      label: t('右倾', '右傾', 'Tilt Right', '右傾き'),
    },
  };

  const applyAngles = (rx, ry, pos, deg) => {
    boards.forEach((b) => {
      setVar(b, '--sm-rx', rx.toFixed(2) + 'deg');
      setVar(b, '--sm-ry', ry.toFixed(2) + 'deg');
      setVar(b, '--sm-sh-pos', pos.toFixed(1) + '%');
      setVar(b, '--sm-sh-deg', deg.toFixed(1) + 'deg');
    });
    if (readout) readout.textContent = `${rx.toFixed(1)}° / ${ry.toFixed(1)}°`;
  };

  for (const btn of presetBtns) {
    const key = btn.getAttribute('data-tcw44-preset') || 'flat';
    btn.textContent = presetMap[key].label;
    on(btn, 'click', () => {
      for (const b of presetBtns) setPressed(b, b === btn);
      const cfg = presetMap[key];
      applyAngles(cfg.rx, cfg.ry, cfg.pos, cfg.deg);
    });
  }

  boards.forEach((board, idx) => {
    const btn = board.querySelector('.sm-tcw44-btn');
    let rafId = 0;
    let rx = 0;
    let ry = 0;
    let shPos = 46;
    let shDeg = 118;

    on(board, 'pointermove', (ev) => {
      if (reducedMotion || ev.pointerType === 'touch') return;
      const r = board.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) return;
      const nx = ((ev.clientX - r.left) / r.width - 0.5) * 2;
      const ny = ((ev.clientY - r.top) / r.height - 0.5) * 2;
      ry = clamp(nx * 5.2, -5.5, 5.5);
      rx = clamp(-ny * 4.2, -4.5, 4.5);
      shPos = clamp(50 + nx * 30, 18, 82);
      shDeg = 116 + nx * 16;
      if (!rafId) {
        rafId = requestAnimationFrame(() => {
          rafs.delete(rafId);
          rafId = 0;
          setVar(board, '--sm-rx', rx.toFixed(2) + 'deg');
          setVar(board, '--sm-ry', ry.toFixed(2) + 'deg');
          setVar(board, '--sm-sh-pos', shPos.toFixed(1) + '%');
          setVar(board, '--sm-sh-deg', shDeg.toFixed(1) + 'deg');
          if (readout) readout.textContent = `${rx.toFixed(1)}° / ${ry.toFixed(1)}°`;
        });
        rafs.add(rafId);
      }
    });
    on(board, 'pointerleave', () => {
      setVar(board, '--sm-rx', '0deg');
      setVar(board, '--sm-ry', '0deg');
      setVar(board, '--sm-sh-pos', '46%');
      setVar(board, '--sm-sh-deg', '118deg');
      if (readout) readout.textContent = '0.0° / 0.0°';
    });
    on(btn, 'click', () => openLightbox(items, idx));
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
