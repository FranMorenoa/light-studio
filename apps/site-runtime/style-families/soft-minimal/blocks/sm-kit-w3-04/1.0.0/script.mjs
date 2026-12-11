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

export function init({ root, signal }) {
  const h = createHelpers(root, signal);
  const frames = h.collectPlates('.sm-kw34-frame');
  if (!frames.length) return () => {};

  const pillsWrap = root.querySelector('[data-kw34-pills]');
  const capEl = root.querySelector('[data-kw34-cap]');
  const paramsEl = root.querySelector('[data-kw34-params]');
  const zoomBtn = root.querySelector('[data-kw34-zoom]');
  if (zoomBtn) zoomBtn.textContent = h.t('灯箱', 'Lightbox', '燈箱', '拡大');
  if (pillsWrap)
    pillsWrap.setAttribute(
      'aria-label',
      h.t('光影场景切换', 'Scene pill switcher', '光影場景切換', 'シーン切替'),
    );

  let activeIdx = 0;
  const pillBtns = frames.map((f, i) => {
    const label =
      f.title && f.title.length <= 14
        ? f.title
        : h.pad2(i + 1) + ' · ' + h.t('场景', 'Scene', '場景', 'シーン');
    const btn = h.mk('button', 'sm-kw34-pill', label);
    btn.type = 'button';
    ((__e, __v) => {
      __e.setAttribute('aria-pressed', __v);
      __e.classList.toggle('is-on', __v === 'true');
    })(btn, String(i === 0));
    btn.addEventListener('click', () => setMode(i), { signal });
    return btn;
  });
  if (pillsWrap) pillsWrap.replaceChildren(...pillBtns);

  function setMode(idx) {
    activeIdx = ((idx % frames.length) + frames.length) % frames.length;
    frames.forEach((f, i) => f.el.classList.toggle('is-active', i === activeIdx));
    pillBtns.forEach((b, i) =>
      ((__e, __v) => {
        __e.setAttribute('aria-pressed', __v);
        __e.classList.toggle('is-on', __v === 'true');
      })(b, String(i === activeIdx)),
    );
    const cur = frames[activeIdx];
    if (capEl) capEl.textContent = cur.caption || '';
    if (paramsEl) {
      const dims = cur.width && cur.height ? cur.width + '×' + cur.height : '';
      paramsEl.textContent = [dims, h.aspectText(cur.width, cur.height), cur.exif]
        .filter(Boolean)
        .join(' · ');
    }
  }

  zoomBtn?.addEventListener('click', () => h.openLightbox(frames, activeIdx), { signal });
  setMode(0);

  return () => {
    h.closeDialog();
  };
}
