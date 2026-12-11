export function init({ root, params, signal }) {
  const host = root.querySelector('.se-single-loupestrip');
  const fig = root.querySelector('.se-sls-fig');
  const stage = root.querySelector('.se-sls-stage');
  const reticle = root.querySelector('.se-sls-reticle');
  const cropbox = root.querySelector('.se-sls-cropbox');
  const cropImg = cropbox?.querySelector('img');
  const mainImg = stage?.querySelector('img');
  if (!host || !fig || !stage || !reticle || !cropbox || !cropImg || !mainImg) return;

  const doc = root.ownerDocument;
  const win = doc?.defaultView;
  if (!win) return;

  const loc = (() => {
    const docLang = (doc?.documentElement?.lang || '').toLowerCase();
    if (docLang.startsWith('ja')) return 'ja';
    if (docLang.startsWith('zh')) {
      return docLang.includes('tw') ||
        docLang.includes('hant') ||
        docLang.includes('hk') ||
        docLang.includes('mo')
        ? 'zh-TW'
        : 'zh-CN';
    }
    if (docLang.startsWith('en')) return 'en';
    return 'zh-CN';
  })();
  const tr = (cn, tw, en, ja) =>
    loc === 'zh-TW' ? tw : loc === 'ja' ? ja : loc === 'en' ? en : cn;
  const inst =
    host.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    (root.id.startsWith('block-') ? root.id.slice(6) : '');

  const mk = (tag, cls, text) => {
    const el =
      tag === 'button'
        ? doc.createElement('button')
        : tag === 'span'
          ? doc.createElement('span')
          : tag === 'input'
            ? doc.createElement('input')
            : tag === 'strong'
              ? doc.createElement('strong')
              : tag === 'code'
                ? doc.createElement('code')
                : doc.createElement('div');
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    if (inst) el.dataset.psbInstance = inst;
    return el;
  };

  const scaleNum = params?.zoomLevel === '3x' ? 3 : 2.4;
  let fx = 0.5;
  let fy = 0.48;

  stage.setAttribute('tabindex', '0');
  stage.setAttribute('role', 'application');
  stage.setAttribute(
    'aria-label',
    tr(
      '点击或拖拽画面移动放大检视位置，方向键微调',
      '點擊或拖曳畫面移動放大檢視位置，方向鍵微調',
      'Click or drag across frame to move detail strip focus; arrow keys nudge',
      'クリック・ドラッグで拡大領域を移動、矢印キーで微調整',
    ),
  );

  const dot = mk('span', 'se-sls-reticle-dot');
  reticle.append(dot);

  const bar = mk('div', 'se-sls-bar');
  const coordsEl = mk(
    'span',
    'se-sls-coords',
    `${Math.round(fx * 100)}% · ${Math.round(fy * 100)}% · ${scaleNum}×`,
  );
  const hintEl = mk(
    'span',
    'se-sls-hint',
    tr(
      '点击 / 拖拽主图移动放大视窗',
      '點擊／拖曳主圖移動放大視窗',
      'Click or drag plate to pan detail strip',
      'メイン画像をクリック・ドラッグして拡大枠を移動',
    ),
  );

  const presets = [
    { label: tr('中心焦点', '中心焦點', 'Center', '中央'), x: 0.5, y: 0.48 },
    { label: tr('左上构图', '左上構圖', 'Upper Left', '左上'), x: 0.32, y: 0.36 },
    { label: tr('右下细节', '右下細節', 'Lower Right', '右下'), x: 0.68, y: 0.62 },
  ];
  const chips = mk('div', 'se-sls-chips');
  const chipBtns = presets.map((p) => {
    const btn = mk('button', 'se-sls-chip', p.label);
    btn.type = 'button';
    btn.dataset.fx = String(p.x);
    btn.dataset.fy = String(p.y);
    chips.append(btn);
    return btn;
  });

  bar.append(hintEl, coordsEl, chips);
  const stripEl = root.querySelector('.se-sls-strip');
  if (stripEl) {
    fig.insertBefore(bar, stripEl);
  } else {
    fig.append(bar);
  }

  host.dataset.loupeEnhanced = 'true';

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const getAspect = () => {
    const nw = mainImg.naturalWidth || Number(mainImg.getAttribute('width')) || 0;
    const nh = mainImg.naturalHeight || Number(mainImg.getAttribute('height')) || 0;
    if (nw > 0 && nh > 0) return nw / nh;
    const rect = mainImg.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) return rect.width / rect.height;
    return 1.5;
  };

  const applyFocus = (nx, ny) => {
    fx = clamp(nx, 0.08, 0.92);
    fy = clamp(ny, 0.08, 0.92);

    const fxPct = `${(fx * 100).toFixed(2)}%`;
    const fyPct = `${(fy * 100).toFixed(2)}%`;
    reticle.style.setProperty('--se-fx', fxPct);
    reticle.style.setProperty('--se-fy', fyPct);
    if (inst) {
      reticle.style.setProperty(`--${inst}-se-fx`, fxPct);
      reticle.style.setProperty(`--${inst}-se-fy`, fyPct);
    }

    coordsEl.textContent = `${Math.round(fx * 100)}% · ${Math.round(fy * 100)}% · ${scaleNum}×`;

    const sw = cropbox.clientWidth || 720;
    const sh = cropbox.clientHeight || 180;
    const ratio = getAspect();
    const imgW = sw * scaleNum;
    const imgH = imgW / ratio;
    const minTx = Math.min(0, sw - imgW);
    const minTy = Math.min(0, sh - imgH);
    const tx = clamp(sw * 0.5 - fx * imgW, minTx, 0);
    const ty = clamp(sh * 0.5 - fy * imgH, minTy, 0);
    cropImg.style.inlineSize = `${imgW.toFixed(1)}px`;
    cropImg.style.transform = `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, 0)`;
  };

  let dragging = false;
  const updateFromEvent = (e) => {
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    applyFocus((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
  };

  stage.addEventListener(
    'pointerdown',
    (e) => {
      updateFromEvent(e);
      if (e.pointerType === 'mouse') {
        dragging = true;
        stage.setPointerCapture?.(e.pointerId);
      }
    },
    { signal },
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      if (!dragging) return;
      updateFromEvent(e);
    },
    { signal },
  );
  const stopDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    stage.releasePointerCapture?.(e.pointerId);
  };
  stage.addEventListener('pointerup', stopDrag, { signal });
  stage.addEventListener('pointercancel', stopDrag, { signal });

  stage.addEventListener(
    'keydown',
    (e) => {
      const step = 0.05;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        applyFocus(fx - step, fy);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        applyFocus(fx + step, fy);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        applyFocus(fx, fy - step);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        applyFocus(fx, fy + step);
      }
    },
    { signal },
  );

  for (let i = 0; i < chipBtns.length; i += 1) {
    chipBtns[i].addEventListener(
      'click',
      (e) => {
        const nx = Number(e.currentTarget.dataset.fx);
        const ny = Number(e.currentTarget.dataset.fy);
        if (Number.isFinite(nx) && Number.isFinite(ny)) applyFocus(nx, ny);
      },
      { signal },
    );
  }

  mainImg.addEventListener('load', () => applyFocus(fx, fy), { once: true, signal });

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => applyFocus(fx, fy));
    ro.observe(cropbox);
  }

  applyFocus(fx, fy);

  const cleanup = () => {
    ro?.disconnect();
    delete host.dataset.loupeEnhanced;
    stage.removeAttribute('tabindex');
    stage.removeAttribute('role');
    stage.removeAttribute('aria-label');
    reticle.style.removeProperty('--se-fx');
    reticle.style.removeProperty('--se-fy');
    if (inst) {
      reticle.style.removeProperty(`--${inst}-se-fx`);
      reticle.style.removeProperty(`--${inst}-se-fy`);
    }
    cropImg.style.removeProperty('inline-size');
    cropImg.style.removeProperty('transform');
    dot.remove();
    bar.remove();
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
