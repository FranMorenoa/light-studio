function pad2(n) {
  return String(n).padStart(2, '0');
}

export function init({ root, signal, reducedMotion }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-detail-workbench');
  const workbench = root.querySelector('.sm-dt08b-workbench');
  const listEl = root.querySelector('.sm-dt08b-list');
  if (!blk || !workbench || !listEl) return () => {};

  const inst =
    root.querySelector('[data-psb-root]')?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const lang = (
    doc.documentElement?.getAttribute?.('lang') ||
    doc.documentElement?.lang ||
    'zh-CN'
  ).toLowerCase();
  const isTw =
    lang.startsWith('zh-tw') ||
    lang.startsWith('zh-hant') ||
    lang.startsWith('zh-hk') ||
    lang.startsWith('zh-mo');
  const isZh = lang.startsWith('zh');
  const isJa = lang.startsWith('ja');
  const t = (zh, tw, en, ja) => (isJa ? ja : isZh ? (isTw ? tw : zh) : en);

  const mk = (tag, cls, text) => {
    const el = doc.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  const setVar = (el, name, val) => {
    if (!el) return;
    el.style.setProperty(name, val);
    if (inst && name.startsWith('--')) {
      el.style.setProperty(`--${inst}-${name.slice(2)}`, val);
    }
  };

  const itemEls = [...listEl.querySelectorAll('.sm-dt08b-item')];
  const items = itemEls
    .map((el, idx) => {
      const img = el.querySelector('img');
      if (!img) return null;
      return {
        idx,
        el,
        stage: el.querySelector('.sm-dt08b-stage'),
        img,
        src: img.currentSrc || img.getAttribute('src') || '',
        alt: img.getAttribute('alt') || '',
        counter: el.querySelector('.sm-dt08b-idx')?.textContent?.trim() || pad2(idx + 1),
        caption: el.querySelector('.sm-dt08b-cap')?.textContent?.trim() || '',
        exif: el.querySelector('.sm-dt08b-exif')?.textContent?.trim() || '',
      };
    })
    .filter(Boolean);

  if (items.length === 0) return () => {};

  blk.classList.add('is-enhanced');
  let activeIdx = 0;
  let loupeOn = false;

  const bar = mk('div', 'sm-dt08b-bar');
  const left = mk('div', 'sm-dt08b-group');
  const right = mk('div', 'sm-dt08b-group');
  const readout = mk('span', 'sm-dt08b-readout');
  left.append(readout);

  let prevBtn = null;
  let nextBtn = null;
  if (items.length > 1) {
    prevBtn = mk('button', 'sm-dt08b-btn', '←');
    prevBtn.type = 'button';
    prevBtn.setAttribute('aria-label', t('上一幅', '上一幅', 'Prev', '前へ'));
    nextBtn = mk('button', 'sm-dt08b-btn', '→');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', t('下一幅', '下一幅', 'Next', '次へ'));
    left.append(prevBtn, nextBtn);
  }

  const loupeBtn = mk(
    'button',
    'sm-dt08b-btn',
    t('放大镜 2.4×', '放大鏡 2.4×', 'Loupe 2.4×', 'ルーペ 2.4×'),
  );
  loupeBtn.type = 'button';
  loupeBtn.setAttribute('aria-pressed', 'false');
  const hasAnyExif = items.some((it) => Boolean(it.exif));
  let copyBtn = null;
  let copyTimer = null;
  if (hasAnyExif) {
    copyBtn = mk('button', 'sm-dt08b-btn', t('复制参数', '複製參數', 'Copy Specs', '仕様コピー'));
    copyBtn.type = 'button';
  }
  const lbBtn = mk(
    'button',
    'sm-dt08b-btn',
    t('大图检视', '大圖檢視', 'Inspect Plate', '拡大表示'),
  );
  lbBtn.type = 'button';
  right.append(loupeBtn);
  if (copyBtn) right.append(copyBtn);
  right.append(lbBtn);
  bar.append(left, right);
  workbench.prepend(bar);

  let stripEl = null;
  let thumbBtns = [];
  if (items.length > 1) {
    stripEl = mk('div', 'sm-dt08b-strip');
    stripEl.setAttribute('role', 'tablist');
    stripEl.setAttribute(
      'aria-label',
      t('胶片选片带', '膠片選片帶', 'Filmstrip selector', '選片ストリップ'),
    );
    thumbBtns = items.map((it, idx) => {
      const btn = mk('button', 'sm-dt08b-thumb-btn');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-label', `${it.counter} ${it.alt || it.caption}`);
      const th = mk('img');
      th.src = it.img.getAttribute('src') || it.src;
      th.alt = '';
      const num = mk('span', 'sm-dt08b-readout', it.counter);
      btn.append(th, num);
      btn.addEventListener('click', () => setActive(idx), { signal });
      stripEl.append(btn);
      return btn;
    });
    workbench.append(stripEl);
  }

  const setActive = (next) => {
    activeIdx = ((next % items.length) + items.length) % items.length;
    items.forEach((it, idx) => it.el.classList.toggle('is-active', idx === activeIdx));
    thumbBtns.forEach((btn, idx) => {
      const on = idx === activeIdx;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.classList.toggle('is-active', on);
    });
    readout.textContent = `${pad2(activeIdx + 1)} / ${pad2(items.length)}`;
  };

  prevBtn?.addEventListener('click', () => setActive(activeIdx - 1), { signal });
  nextBtn?.addEventListener('click', () => setActive(activeIdx + 1), { signal });

  loupeBtn.addEventListener(
    'click',
    () => {
      loupeOn = !loupeOn;
      blk.classList.toggle('is-loupe-on', loupeOn);
      loupeBtn.classList.toggle('is-active', loupeOn);
      loupeBtn.setAttribute('aria-pressed', String(loupeOn));
      const curStage = items[activeIdx]?.stage;
      setVar(curStage, '--sm-zoom-scale', loupeOn && !reducedMotion ? '2.4' : '1');
    },
    { signal },
  );

  copyBtn?.addEventListener(
    'click',
    async () => {
      const cur = items[activeIdx] || items[0];
      const text = [cur.caption, cur.exif].filter(Boolean).join(' · ');
      if (!text) return;
      try {
        await doc.defaultView?.navigator?.clipboard?.writeText?.(text);
      } catch {
        /* ignore clipboard failure in headless */
      }
      copyBtn.textContent = t('已复制', '已複製', 'Copied', 'コピー済');
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        copyBtn.textContent = t('复制参数', '複製參數', 'Copy Specs', '仕様コピー');
      }, 1800);
    },
    { signal },
  );

  items.forEach((it) => {
    it.stage?.addEventListener(
      'pointermove',
      (ev) => {
        if (!loupeOn || reducedMotion) return;
        const rect = it.stage.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = Math.max(0, Math.min(100, ((ev.clientX - rect.left) / rect.width) * 100));
        const y = Math.max(0, Math.min(100, ((ev.clientY - rect.top) / rect.height) * 100));
        setVar(it.stage, '--sm-zoom-x', `${x.toFixed(1)}%`);
        setVar(it.stage, '--sm-zoom-y', `${y.toFixed(1)}%`);
        setVar(it.stage, '--sm-zoom-scale', '2.4');
      },
      { signal },
    );
    it.stage?.addEventListener(
      'pointerleave',
      () => {
        setVar(it.stage, '--sm-zoom-scale', '1');
      },
      { signal },
    );
  });

  let activeDlg = null;
  const closeDialog = () => {
    if (activeDlg) {
      if (activeDlg.open) activeDlg.close();
      activeDlg.remove();
      activeDlg = null;
    }
  };
  const openLightbox = (startIdx) => {
    closeDialog();
    let lbIdx = ((startIdx % items.length) + items.length) % items.length;
    const dlg = mk('dialog', 'sm-dt08b-dlg');
    const dlgBar = mk('div', 'sm-dt08b-dlg-bar');
    const cnt = mk('span', 'sm-dt08b-readout');
    const cls = mk('button', 'sm-dt08b-btn', t('关闭', '關閉', 'Close', '閉じる'));
    cls.type = 'button';
    dlgBar.append(cnt, cls);

    const dlgStage = mk('div', 'sm-dt08b-dlg-stage');
    const dlgImg = mk('img');
    dlgStage.append(dlgImg);

    const foot = mk('div', 'sm-dt08b-dlg-foot');
    const cap = mk('span', 'sm-dt08b-readout');
    const nav = mk('div', 'sm-dt08b-group');
    const pBtn = mk('button', 'sm-dt08b-btn', t('上一幅', '上一幅', 'Prev', '前へ'));
    pBtn.type = 'button';
    const nBtn = mk('button', 'sm-dt08b-btn', t('下一幅', '下一幅', 'Next', '次へ'));
    nBtn.type = 'button';
    if (items.length > 1) nav.append(pBtn, nBtn);
    foot.append(cap, nav);

    dlg.append(dlgBar, dlgStage, foot);
    blk.append(dlg);
    activeDlg = dlg;

    const renderLb = () => {
      const it = items[lbIdx];
      dlgImg.src = it.img.currentSrc || it.src;
      dlgImg.alt = it.alt || '';
      cnt.textContent = `${pad2(lbIdx + 1)} / ${pad2(items.length)}`;
      cap.textContent = [it.caption, it.exif].filter(Boolean).join(' · ');
    };
    pBtn.addEventListener(
      'click',
      () => {
        lbIdx = (lbIdx - 1 + items.length) % items.length;
        renderLb();
      },
      { signal },
    );
    nBtn.addEventListener(
      'click',
      () => {
        lbIdx = (lbIdx + 1) % items.length;
        renderLb();
      },
      { signal },
    );
    cls.addEventListener('click', closeDialog, { signal });
    dlg.addEventListener(
      'click',
      (ev) => {
        if (ev.target === dlg) closeDialog();
      },
      { signal },
    );
    renderLb();
    if (typeof dlg.showModal === 'function') dlg.showModal();
  };

  lbBtn.addEventListener('click', () => openLightbox(activeIdx), { signal });
  items.forEach((it, idx) => {
    it.img.addEventListener('click', () => openLightbox(idx), { signal });
  });

  setActive(0);

  return () => {
    if (copyTimer) clearTimeout(copyTimer);
    blk.classList.remove('is-enhanced', 'is-loupe-on');
    items.forEach((it) => {
      it.el.classList.remove('is-active');
      it.stage?.style.removeProperty('--sm-zoom-scale');
    });
    bar.remove();
    stripEl?.remove();
    closeDialog();
  };
}
