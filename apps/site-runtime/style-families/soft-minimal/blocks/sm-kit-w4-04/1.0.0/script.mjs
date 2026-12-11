function createHelpers(root, signal) {
  const inst = root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') || '';
  const doc = root.ownerDocument;
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    'zh-CN'
  ).toLowerCase();
  const isEn = lang.startsWith('en');
  const isJa = lang.startsWith('ja');
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const t = (zh, en, tw, ja) => (isEn ? en : isJa ? ja || en : isTw ? tw || zh : zh);

  const stamp = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const mk = (tag, cls, text) => {
    const el = doc.createElement(tag);
    stamp(el);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const setVar = (el, name, val) => {
    if (!el) return;
    el.style.setProperty('--' + name, val);
    if (inst) el.style.setProperty('--' + inst + '-' + name, val);
  };
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));

  let activeDialog = null;
  const closeDialog = () => {
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
  };
  const openLightbox = (items, startIdx) => {
    if (!items.length) return;
    closeDialog();
    let idx = ((startIdx % items.length) + items.length) % items.length;
    const dlg = mk('dialog', 'sm-kit-dlg');
    dlg.setAttribute('aria-label', t('灯箱看图', 'Lightbox viewer', '燈箱看圖', 'ライトボックス'));
    const shell = mk('div', 'sm-kit-dlg-shell');
    const bar = mk('div', 'sm-kit-dlg-bar');
    const countEl = mk('span', 'sm-kit-dlg-count');
    const closeBtn = mk('button', 'sm-kit-dlg-btn', t('关闭', 'Close', '關閉', '閉じる'));
    closeBtn.type = 'button';
    bar.append(countEl, closeBtn);

    const stage = mk('div', 'sm-kit-dlg-stage');
    const img = mk('img', 'sm-kit-dlg-img');
    img.alt = '';
    stage.append(img);

    const foot = mk('div', 'sm-kit-dlg-foot');
    const capEl = mk('p', 'sm-kit-dlg-cap');
    const exifEl = mk('span', 'sm-kit-dlg-exif');
    const nav = mk('div', 'sm-kit-dlg-nav');
    const prevBtn = mk('button', 'sm-kit-dlg-btn', t('上一张', 'Prev', '上一張', '前へ'));
    prevBtn.type = 'button';
    const nextBtn = mk('button', 'sm-kit-dlg-btn', t('下一张', 'Next', '下一張', '次へ'));
    nextBtn.type = 'button';
    if (items.length > 1) nav.append(prevBtn, nextBtn);
    foot.append(capEl, exifEl, nav);
    shell.append(bar, stage, foot);
    dlg.append(shell);
    root.append(dlg);
    activeDialog = dlg;

    const renderFrame = () => {
      const it = items[idx];
      img.src = it.src;
      img.alt = it.alt || '';
      countEl.textContent = pad2(idx + 1) + ' / ' + pad2(items.length);
      capEl.textContent = it.caption || it.title || '';
      exifEl.textContent = it.exif || '';
    };
    prevBtn.addEventListener(
      'click',
      () => {
        idx = (idx - 1 + items.length) % items.length;
        renderFrame();
      },
      { signal },
    );
    nextBtn.addEventListener(
      'click',
      () => {
        idx = (idx + 1) % items.length;
        renderFrame();
      },
      { signal },
    );
    closeBtn.addEventListener('click', closeDialog, { signal });
    dlg.addEventListener(
      'click',
      (ev) => {
        if (ev.target === dlg) closeDialog();
      },
      { signal },
    );
    dlg.addEventListener(
      'close',
      () => {
        if (activeDialog === dlg) {
          dlg.remove();
          activeDialog = null;
        }
      },
      { signal },
    );
    renderFrame();
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  };

  const copyText = async (text) => {
    try {
      if (doc.defaultView?.navigator?.clipboard?.writeText) {
        await doc.defaultView.navigator.clipboard.writeText(text);
        return true;
      }
    } catch {
      /* fallback below */
    }
    try {
      const ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'absolute';
      ta.style.left = '-9999px';
      doc.body.appendChild(ta);
      ta.select();
      const ok = doc.execCommand('copy');
      ta.remove();
      return Boolean(ok);
    } catch {
      return false;
    }
  };

  const collectPlates = (selector) => {
    return [...root.querySelectorAll(selector)].map((el) => {
      const im = el.querySelector('img');
      const cap = el.querySelector('[data-cap]')?.textContent?.trim() || '';
      const exif = el.querySelector('[data-exif]')?.textContent?.trim() || '';
      const title = el.querySelector('[data-title]')?.textContent?.trim() || '';
      const w = im?.getAttribute('width') || '';
      const h = im?.getAttribute('height') || '';
      return {
        el,
        src: im?.currentSrc || im?.getAttribute('src') || '',
        alt: im?.getAttribute('alt') || '',
        width: w,
        height: h,
        title,
        caption: cap || title,
        exif,
      };
    });
  };

  const aspectText = (wStr, hStr) => {
    const w = Number(wStr);
    const h = Number(hStr);
    if (!w || !h) return '';
    const r = w / h;
    if (Math.abs(r - 1.5) < 0.08) return '3:2';
    if (Math.abs(r - 0.667) < 0.06) return '2:3';
    if (Math.abs(r - 1.778) < 0.08) return '16:9';
    if (Math.abs(r - 1) < 0.05) return '1:1';
    if (r > 2.1) return r.toFixed(2) + ':1';
    return w + '×' + h;
  };

  return {
    inst,
    doc,
    t,
    mk,
    stamp,
    setVar,
    pad2,
    openLightbox,
    closeDialog,
    copyText,
    collectPlates,
    aspectText,
  };
}

export function init({ root, params, signal }) {
  const h = createHelpers(root, signal);
  const plates = h.collectPlates('.sm-kw44-plate');
  if (!plates.length) return () => {};

  const stageEl = root.querySelector('[data-kw44-stage]');
  const counterEl = root.querySelector('[data-kw44-counter]');
  const capEl = root.querySelector('[data-kw44-cap]');
  const zoomBtn = root.querySelector('[data-kw44-zoom]');
  const prevBtn = root.querySelector('[data-kw44-prev]');
  const nextBtn = root.querySelector('[data-kw44-next]');
  const copyBtn = root.querySelector('[data-kw44-copy]');

  const showExif = params?.showExif !== false;
  const copyLabel = h.t('复制参数与图注', 'Copy EXIF & Note', '複製參數與圖註', 'コピー');
  if (copyBtn) copyBtn.textContent = copyLabel;

  let cur = 0;
  let timer = null;

  const setPlate = (next) => {
    cur = ((next % plates.length) + plates.length) % plates.length;
    plates.forEach((p, i) => p.el.classList.toggle('is-active', i === cur));
    const p = plates[cur];
    if (counterEl) counterEl.textContent = h.pad2(cur + 1) + ' / ' + h.pad2(plates.length);
    if (capEl)
      capEl.textContent = (showExif ? [p.caption, p.exif] : [p.caption])
        .filter(Boolean)
        .join(' · ');
  };

  prevBtn?.addEventListener('click', () => setPlate(cur - 1), { signal });
  nextBtn?.addEventListener('click', () => setPlate(cur + 1), { signal });
  zoomBtn?.addEventListener('click', () => h.openLightbox(plates, cur), { signal });
  copyBtn?.addEventListener(
    'click',
    async () => {
      const p = plates[cur];
      const text = [p.caption, p.exif].filter(Boolean).join(' — ') || p.alt || 'plate';
      const ok = await h.copyText(text);
      if (copyBtn) {
        copyBtn.classList.toggle('is-copied', ok);
        copyBtn.textContent = ok
          ? h.t('已复制', 'Copied', '已複製', 'コピー済')
          : h.t('复制失败', 'Failed', '複製失敗', '失敗');
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => {
          timer = null;
          copyBtn.classList.remove('is-copied');
          copyBtn.textContent = copyLabel;
        }, 1600);
      }
    },
    { signal },
  );

  let lastWheel = 0;
  stageEl?.addEventListener(
    'wheel',
    (ev) => {
      if (plates.length <= 1) return;
      const absX = Math.abs(ev.deltaX || 0);
      const absY = Math.abs(ev.deltaY || 0);
      const delta = absX > absY ? ev.deltaX : ev.deltaY;
      if (!delta) return;
      const dir = delta > 0 ? 1 : -1;
      const next = cur + dir;
      if (absX <= absY && !ev.shiftKey && (next < 0 || next >= plates.length)) return;
      ev.preventDefault();
      const now = Date.now();
      if (now - lastWheel < 240) return;
      lastWheel = now;
      if (next >= 0 && next < plates.length) setPlate(next);
    },
    { passive: false, signal },
  );

  let pId = null;
  let sx = 0;
  let sy = 0;
  stageEl?.addEventListener(
    'pointerdown',
    (ev) => {
      if (ev.button !== 0 && ev.pointerType === 'mouse') return;
      pId = ev.pointerId;
      sx = ev.clientX;
      sy = ev.clientY;
    },
    { signal },
  );
  stageEl?.addEventListener(
    'pointerup',
    (ev) => {
      if (pId !== ev.pointerId) return;
      pId = null;
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) setPlate(cur + (dx < 0 ? 1 : -1));
    },
    { signal },
  );
  stageEl?.addEventListener(
    'pointercancel',
    () => {
      pId = null;
    },
    { signal },
  );

  setPlate(0);
  return () => {
    if (timer) clearTimeout(timer);
    h.closeDialog();
  };
}
