function createTlTools(root, inputs, signal, reducedMotion) {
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
  const pad2 = (n) => (n < 10 ? '0' + n : String(n));

  let activeDlg = null;
  const closeDialog = () => {
    if (activeDlg) {
      if (activeDlg.open) activeDlg.close();
      activeDlg.remove();
      activeDlg = null;
    }
  };
  const openLightbox = (items, startIdx) => {
    if (!items.length) return;
    closeDialog();
    let idx = ((startIdx % items.length) + items.length) % items.length;
    const dlg = mk('dialog', 'sm-tl-dlg');
    const shell = mk('div', 'sm-tl-dlg-shell');
    const bar = mk('div', 'sm-tl-dlg-bar');
    const countEl = mk('span', 'sm-tl-readout');
    const closeBtn = mk('button', 'sm-tl-dlg-btn', t('关闭', 'Close', '關閉', '閉じる'));
    closeBtn.type = 'button';
    bar.append(countEl, closeBtn);
    const stage = mk('div', 'sm-tl-dlg-stage');
    const img = mk('img', 'sm-tl-dlg-img');
    img.alt = '';
    stage.append(img);
    const foot = mk('div', 'sm-tl-dlg-foot');
    const capEl = mk('span', 'sm-tl-readout');
    const nav = mk('div', 'sm-tl-grp');
    const prevBtn = mk('button', 'sm-tl-dlg-btn', t('上一张', 'Prev', '上一張', '前へ'));
    prevBtn.type = 'button';
    const nextBtn = mk('button', 'sm-tl-dlg-btn', t('下一张', 'Next', '下一張', '次へ'));
    nextBtn.type = 'button';
    if (items.length > 1) nav.append(prevBtn, nextBtn);
    foot.append(capEl, nav);
    shell.append(bar, stage, foot);
    dlg.append(shell);
    root.append(dlg);
    activeDlg = dlg;
    const render = () => {
      const it = items[idx];
      img.src = it.src;
      img.alt = it.alt || '';
      countEl.textContent = pad2(idx + 1) + ' / ' + pad2(items.length);
      capEl.textContent = [it.loc, it.title, it.exif].filter(Boolean).join(' · ');
    };
    prevBtn.addEventListener(
      'click',
      () => {
        idx = (idx - 1 + items.length) % items.length;
        render();
      },
      { signal },
    );
    nextBtn.addEventListener(
      'click',
      () => {
        idx = (idx + 1) % items.length;
        render();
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
        if (activeDlg === dlg) {
          dlg.remove();
          activeDlg = null;
        }
      },
      { signal },
    );
    render();
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
  };

  // Extract capturedAt dates from structured inputs if available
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

  const collectEntries = (sel) =>
    [...root.querySelectorAll(sel)].map((el, i) => {
      const im = el.querySelector('img');
      const loc = el.querySelector('[class*="-loc"]')?.textContent?.trim() || '';
      const title = el.querySelector('[class*="-title"]')?.textContent?.trim() || '';
      const exif = el.querySelector('[class*="-exif"]')?.textContent?.trim() || '';
      const rawDate = flatDates[i] || '';
      const dt = rawDate ? new Date(rawDate) : null;
      const year = dt && !Number.isNaN(dt.getTime()) ? String(dt.getFullYear()) : '';
      const month = dt && !Number.isNaN(dt.getTime()) ? dt.getMonth() + 1 : 0;
      const season =
        month >= 3 && month <= 5
          ? 'spring'
          : month >= 6 && month <= 8
            ? 'summer'
            : month >= 9 && month <= 11
              ? 'autumn'
              : month > 0
                ? 'winter'
                : ['winter', 'spring', 'summer', 'autumn'][i % 4];
      return {
        el,
        img: im,
        src: im?.currentSrc || im?.getAttribute('src') || '',
        alt: im?.getAttribute('alt') || '',
        loc,
        title,
        exif,
        year,
        season,
      };
    });

  const scrollInto = (el) => {
    if (!el || typeof el.scrollIntoView !== 'function') return;
    el.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'nearest',
      inline: 'center',
    });
  };

  return { t, mk, pad2, openLightbox, closeDialog, collectEntries, scrollInto };
}

export function init({ root, inputs, signal, reducedMotion }) {
  const tl = createTlTools(root, inputs, signal, reducedMotion);
  const blk = root.querySelector('.sm-blk');
  const rail = root.querySelector('.sm-tlw31-rail');
  const entries = tl.collectEntries('.sm-tlw31-frame');
  if (!blk || !entries.length) return () => {};

  const bar = tl.mk('div', 'sm-tl-bar');
  const readout = tl.mk('span', 'sm-tl-readout');
  const grp = tl.mk('div', 'sm-tl-grp');

  const years = [...new Set(entries.map((e) => e.year).filter(Boolean))];
  const pills = (years.length >= 2 ? years : entries.map((_e, i) => tl.pad2(i + 1))).map(
    (lbl, idx) => {
      const b = tl.mk('button', 'sm-tl-pill', lbl);
      b.type = 'button';
      b.addEventListener(
        'click',
        () => {
          const targetIdx = years.length >= 2 ? entries.findIndex((e) => e.year === lbl) : idx;
          if (targetIdx >= 0) {
            setActive(targetIdx);
            tl.scrollInto(entries[targetIdx].el);
          }
        },
        { signal },
      );
      return b;
    },
  );

  const scrubber = tl.mk(
    'button',
    'sm-tl-pill',
    tl.t('时间刻度', 'Scrub', '時間刻度', 'タイムライン'),
  );
  scrubber.type = 'button';
  scrubber.setAttribute('role', 'slider');
  scrubber.setAttribute(
    'aria-label',
    tl.t('时间轴步进滑块', 'Timeline scrubber', '時間軸步進滑塊', 'タイムラインスクラブ'),
  );
  scrubber.setAttribute('aria-valuemin', '0');
  scrubber.setAttribute('aria-valuemax', String(Math.max(0, entries.length - 1)));

  const lbBtn = tl.mk('button', 'sm-tl-pill', tl.t('灯箱看图', 'Lightbox', '燈箱看圖', '拡大'));
  lbBtn.type = 'button';
  lbBtn.addEventListener('click', () => tl.openLightbox(entries, active), { signal });

  grp.append(scrubber, ...pills, lbBtn);
  bar.append(readout, grp);
  blk.prepend(bar);

  let active = 0;
  function setActive(next) {
    active = ((next % entries.length) + entries.length) % entries.length;
    entries.forEach((e, i) => e.el.classList.toggle('sm-tl-item-active', i === active));
    scrubber.setAttribute('aria-valuenow', String(active));
    const cur = entries[active];
    scrubber.setAttribute('aria-valuetext', tl.pad2(active + 1) + ' / ' + tl.pad2(entries.length));
    pills.forEach((b, i) => {
      const match = years.length >= 2 ? cur.year === years[i] : i === active;
      ((__e, __v) => {
        __e.setAttribute('aria-pressed', __v);
        __e.classList.toggle('is-on', __v === 'true');
      })(b, String(match));
    });
    readout.textContent =
      tl.pad2(active + 1) +
      ' / ' +
      tl.pad2(entries.length) +
      (cur.year ? ' · ' + cur.year : '') +
      (cur.loc ? ' · ' + cur.loc : '');
  }

  scrubber.addEventListener(
    'keydown',
    (ev) => {
      if (ev.key === 'ArrowRight' || ev.key === 'ArrowDown') {
        ev.preventDefault();
        setActive(active + 1);
        tl.scrollInto(entries[active].el);
      } else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        setActive(active - 1);
        tl.scrollInto(entries[active].el);
      }
    },
    { signal },
  );
  scrubber.addEventListener(
    'click',
    () => {
      setActive(active + 1);
      tl.scrollInto(entries[active].el);
    },
    { signal },
  );

  entries.forEach((e, i) => {
    e.el.addEventListener(
      'click',
      () => {
        if (active === i) tl.openLightbox(entries, i);
        else setActive(i);
      },
      { signal },
    );
  });

  const onWheel = (ev) => {
    if (!rail || entries.length <= 1) return;
    if (Math.abs(ev.deltaY) > Math.abs(ev.deltaX) && rail.scrollWidth > rail.clientWidth + 4) {
      const atStart = rail.scrollLeft <= 1 && ev.deltaY < 0;
      const atEnd = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 1 && ev.deltaY > 0;
      if (!atStart && !atEnd) {
        ev.preventDefault();
        rail.scrollLeft += ev.deltaY;
      }
    }
  };
  rail?.addEventListener('wheel', onWheel, { passive: false, signal });

  setActive(0);
  return () => {
    bar.remove();
    tl.closeDialog();
  };
}
