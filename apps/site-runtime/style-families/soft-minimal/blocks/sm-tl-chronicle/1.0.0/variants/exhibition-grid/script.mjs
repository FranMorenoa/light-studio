function pad2(n) {
  return String(n).padStart(2, '0');
}

export function init({ root, inputs, params, signal }) {
  const doc = root.ownerDocument;
  const blk = root.querySelector('.sm-tl-exhibition-grid');
  const grid = root.querySelector('.sm-tl1b-grid');
  if (!blk || !grid) return () => {};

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

  const flatDates = [];
  const collectInputDates = (val) => {
    if (!val || typeof val !== 'object') return;
    if (Array.isArray(val)) {
      val.forEach(collectInputDates);
      return;
    }
    if (val.exif && typeof val.exif.capturedAt === 'string') flatDates.push(val.exif.capturedAt);
    if (Array.isArray(val.images)) val.images.forEach(collectInputDates);
    if (Array.isArray(val.members)) val.members.forEach(collectInputDates);
    if (val.cover) collectInputDates(val.cover);
  };
  collectInputDates(inputs?.works);

  const entries = [...grid.querySelectorAll('.sm-tl1b-card')].map((el, i) => {
    const im = el.querySelector('img');
    const loc = el.querySelector('.sm-tl1b-loc')?.textContent?.trim() || '';
    const title = el.querySelector('.sm-tl1b-title')?.textContent?.trim() || '';
    const exif = el.querySelector('.sm-tl1b-exif')?.textContent?.trim() || '';
    const rawDate = flatDates[i] || '';
    const dt = rawDate ? new Date(rawDate) : null;
    const year = dt && !Number.isNaN(dt.getTime()) ? String(dt.getFullYear()) : '';
    return {
      el,
      img: im,
      src: im?.currentSrc || im?.getAttribute('src') || '',
      alt: im?.getAttribute('alt') || '',
      loc,
      title,
      exif,
      year,
    };
  });

  if (entries.length === 0) return () => {};

  const years = [...new Set(entries.map((e) => e.year).filter(Boolean))];
  const filterKeys = years.length >= 2 ? ['all', ...years] : [];
  let curFilter = 'all';
  let active = 0;
  let cols = String(blk.getAttribute('data-psb-param-columns') || params?.columns || '2');
  if (cols !== '2' && cols !== '3') cols = '2';

  const bar = mk('div', 'sm-tl1b-bar');
  const readout = mk('span', 'sm-tl1b-readout');
  const grp = mk('div', 'sm-tl1b-grp');

  const filterBtns = filterKeys.map((k) => {
    const label = k === 'all' ? t('全部年份', '全部年份', 'All Years', 'すべて') : k;
    const b = mk('button', 'sm-tl1b-pill', label);
    b.type = 'button';
    b.addEventListener(
      'click',
      () => {
        curFilter = k;
        entries.forEach((e) =>
          e.el.classList.toggle('sm-tl-item-hidden', k !== 'all' && e.year !== k),
        );
        const firstVis = entries.findIndex((e) => k === 'all' || e.year === k);
        if (firstVis >= 0) active = firstVis;
        sync();
      },
      { signal },
    );
    return b;
  });

  const colBtn = mk(
    'button',
    'sm-tl1b-pill',
    cols === '3'
      ? t('双栏视图', '雙欄檢視', '2-Column', '2列表示')
      : t('三栏视图', '三欄檢視', '3-Column', '3列表示'),
  );
  colBtn.type = 'button';
  colBtn.setAttribute('aria-pressed', String(cols === '3'));
  colBtn.classList.toggle('is-on', cols === '3');
  colBtn.addEventListener(
    'click',
    () => {
      cols = cols === '3' ? '2' : '3';
      blk.setAttribute('data-psb-param-columns', cols);
      colBtn.setAttribute('aria-pressed', String(cols === '3'));
      colBtn.classList.toggle('is-on', cols === '3');
      colBtn.textContent =
        cols === '3'
          ? t('双栏视图', '雙欄檢視', '2-Column', '2列表示')
          : t('三栏视图', '三欄檢視', '3-Column', '3列表示');
    },
    { signal },
  );

  const lbBtn = mk('button', 'sm-tl1b-pill', t('灯箱看图', '燈箱看圖', 'Lightbox', '拡大'));
  lbBtn.type = 'button';
  grp.append(...filterBtns, colBtn, lbBtn);
  bar.append(readout, grp);
  grid.before(bar);

  function sync() {
    entries.forEach((e, i) => e.el.classList.toggle('sm-tl-item-active', i === active));
    filterBtns.forEach((b, i) => {
      const pressed = filterKeys[i] === curFilter;
      b.setAttribute('aria-pressed', String(pressed));
      b.classList.toggle('is-on', pressed);
    });
    const cur = entries[active];
    const visCount = entries.filter((e) => !e.el.classList.contains('sm-tl-item-hidden')).length;
    readout.textContent = `${pad2(active + 1)} / ${pad2(visCount)}${cur?.year ? ' · ' + cur.year : ''}${cur?.loc ? ' · ' + cur.loc : ''}`;
  }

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
    let lbIdx = ((startIdx % entries.length) + entries.length) % entries.length;
    const dlg = mk('dialog', 'sm-tl1b-dlg');
    const shell = mk('div', 'sm-tl1b-dlg-shell');
    const dlgBar = mk('div', 'sm-tl1b-dlg-bar');
    const cnt = mk('span', 'sm-tl1b-readout');
    const cls = mk('button', 'sm-tl1b-dlg-btn', t('关闭', '關閉', 'Close', '閉じる'));
    cls.type = 'button';
    dlgBar.append(cnt, cls);

    const dlgStage = mk('div', 'sm-tl1b-dlg-stage');
    const img = mk('img', 'sm-tl1b-dlg-img');
    img.alt = '';
    dlgStage.append(img);

    const foot = mk('div', 'sm-tl1b-dlg-foot');
    const cap = mk('span', 'sm-tl1b-readout');
    const nav = mk('div', 'sm-tl1b-grp');
    const pBtn = mk('button', 'sm-tl1b-dlg-btn', t('上一张', '上一張', 'Prev', '前へ'));
    pBtn.type = 'button';
    const nBtn = mk('button', 'sm-tl1b-dlg-btn', t('下一张', '下一張', 'Next', '次へ'));
    nBtn.type = 'button';
    if (entries.length > 1) nav.append(pBtn, nBtn);
    foot.append(cap, nav);

    shell.append(dlgBar, dlgStage, foot);
    dlg.append(shell);
    root.append(dlg);
    activeDlg = dlg;

    const renderLb = () => {
      const it = entries[lbIdx];
      img.src = it.img?.currentSrc || it.src;
      img.alt = it.alt || '';
      cnt.textContent = `${pad2(lbIdx + 1)} / ${pad2(entries.length)}`;
      cap.textContent = [it.loc, it.title, it.exif].filter(Boolean).join(' · ');
    };
    pBtn.addEventListener(
      'click',
      () => {
        lbIdx = (lbIdx - 1 + entries.length) % entries.length;
        renderLb();
      },
      { signal },
    );
    nBtn.addEventListener(
      'click',
      () => {
        lbIdx = (lbIdx + 1) % entries.length;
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

  lbBtn.addEventListener('click', () => openLightbox(active), { signal });
  entries.forEach((e, i) => {
    e.el.addEventListener(
      'click',
      () => {
        active = i;
        sync();
        openLightbox(i);
      },
      { signal },
    );
  });

  sync();

  return () => {
    entries.forEach((e) => e.el.classList.remove('sm-tl-item-active', 'sm-tl-item-hidden'));
    bar.remove();
    closeDialog();
  };
}
