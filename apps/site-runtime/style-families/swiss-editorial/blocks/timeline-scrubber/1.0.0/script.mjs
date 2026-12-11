function parseHighestSrc(img) {
  const rawSet = img.getAttribute('srcset') || '';
  let bestUrl = '';
  let bestW = -1;
  for (const part of rawSet.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    if (!url) continue;
    const match = (tokens[1] || '').match(/^(\d+)w$/);
    const w = match ? Number(match[1]) : 0;
    if (w >= bestW) {
      bestW = w;
      bestUrl = url;
    }
  }
  return bestUrl || img.currentSrc || img.getAttribute('src') || '';
}

export function init({ root, signal, reducedMotion }) {
  const wrap = root.querySelector('.se-its-wrap');
  const ssrRail = root.querySelector('.se-its-rail');
  const ssrRuler = root.querySelector('.se-its-ruler');
  if (!wrap || !ssrRail) return;

  const items = [...ssrRail.querySelectorAll('.se-its-frame')]
    .map((node, idx) => {
      const img = node.querySelector('img');
      const src = img?.currentSrc || img?.getAttribute('src') || '';
      if (!img || !src) return null;
      return {
        idx,
        counter:
          node.querySelector('.se-counter')?.textContent?.trim() ||
          String(idx + 1).padStart(2, '0'),
        loc: node.querySelector('.se-its-loc')?.textContent?.trim() || '',
        caption: node.querySelector('.se-caption')?.textContent?.trim() || '',
        exifLine: node.querySelector('.se-exif')?.textContent?.trim() || '',
        src,
        highSrc: parseHighestSrc(img),
        alt: img.getAttribute('alt') || '',
      };
    })
    .filter(Boolean);

  if (items.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };

  const loc = (() => {
    const docLang = (document?.documentElement?.lang || '').toLowerCase();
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
  let activeIdx = 0;

  const enh = mk('div', 'se-its-enh');
  const stage = mk('div', 'se-its-stage');
  const view = mk('div', 'se-its-view');
  const mainImg = mk('img');
  mainImg.loading = 'eager';
  view.append(mainImg);

  const info = mk('div', 'se-its-info');
  const headRow = mk('div', 'se-its-head');
  const counterEl = mk('span', 'se-counter');
  const locEl = mk('span', 'se-its-loc');
  headRow.append(counterEl, locEl);

  const capEl = mk('p', 'se-caption');
  const exifEl = mk('span', 'se-exif');

  const nav = mk('div', 'se-its-nav');
  const prevBtn = mk('button', 'psb-mini-btn');
  prevBtn.type = 'button';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', tr('上一帧', '上一幀', 'Previous frame', '前のフレーム'));

  const nextBtn = mk('button', 'psb-mini-btn');
  nextBtn.type = 'button';
  nextBtn.textContent = '→';
  nextBtn.setAttribute('aria-label', tr('下一帧', '下一幀', 'Next frame', '次のフレーム'));

  if (items.length > 1) nav.append(prevBtn, nextBtn);
  info.append(headRow, capEl, exifEl, nav);
  stage.append(view, info);

  const scrubber = mk('div', 'se-its-scrubber');
  const range = mk('input', 'se-its-range');
  range.type = 'range';
  range.min = '0';
  range.max = String(Math.max(0, items.length - 1));
  range.value = '0';
  range.setAttribute(
    'aria-label',
    tr('时间轴过片滑块', '時間軸過片滑桿', 'Timeline frame scrubber', 'タイムラインスライダー'),
  );

  const strip = mk('div', 'se-its-strip');
  strip.setAttribute('role', 'group');
  strip.setAttribute(
    'aria-label',
    tr(
      '时间轴缩略图胶片条',
      '時間軸縮圖底片條',
      'Timeline filmstrip',
      'タイムラインフィルムストリップ',
    ),
  );

  const thumbBtns = items.map((it, idx) => {
    const btn = mk('button', 'se-its-thumb');
    btn.type = 'button';
    btn.setAttribute('aria-pressed', String(idx === 0));
    btn.classList.toggle('is-active', idx === 0);
    btn.setAttribute('aria-label', it.caption || it.counter);
    const im = mk('img');
    im.src = it.src;
    im.alt = '';
    im.loading = 'lazy';
    btn.append(im);
    strip.append(btn);
    return btn;
  });

  if (items.length > 1) {
    scrubber.append(range, strip);
    enh.append(stage, scrubber);
  } else {
    enh.append(stage);
  }

  ssrRail.replaceWith(enh);
  if (ssrRuler) ssrRuler.remove();

  const setActive = (rawIdx, scrollStrip = true) => {
    activeIdx = ((rawIdx % items.length) + items.length) % items.length;
    const it = items[activeIdx];
    mainImg.src = it.highSrc;
    mainImg.alt = it.alt;
    counterEl.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')} · ${it.counter}`;
    locEl.textContent = it.loc;
    capEl.textContent = it.caption;
    exifEl.textContent = it.exifLine;
    range.value = String(activeIdx);

    let activeThumb = null;
    thumbBtns.forEach((b, i) => {
      const isAct = i === activeIdx;
      b.setAttribute('aria-pressed', String(isAct));
      b.classList.toggle('is-active', isAct);
      if (isAct) activeThumb = b;
    });
    if (scrollStrip && activeThumb && strip.clientWidth > 0) {
      const targetLeft =
        activeThumb.offsetLeft - strip.clientWidth / 2 + activeThumb.clientWidth / 2;
      strip.scrollTo({
        left: Math.max(0, targetLeft),
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    }
  };

  range.addEventListener('input', () => setActive(Number(range.value), true), { signal });
  prevBtn.addEventListener('click', () => setActive(activeIdx - 1, true), { signal });
  nextBtn.addEventListener('click', () => setActive(activeIdx + 1, true), { signal });
  thumbBtns.forEach((btn, idx) => {
    btn.addEventListener('click', () => setActive(idx, true), { signal });
  });

  enh.addEventListener(
    'keydown',
    (e) => {
      if (items.length <= 1 || e.target === range) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setActive(activeIdx + 1, true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActive(activeIdx - 1, true);
      }
    },
    { signal },
  );

  setActive(0, false);

  signal.addEventListener(
    'abort',
    () => {
      if (ssrRuler) wrap.insertBefore(ssrRuler, enh);
      enh.replaceWith(ssrRail);
    },
    { once: true },
  );
}
