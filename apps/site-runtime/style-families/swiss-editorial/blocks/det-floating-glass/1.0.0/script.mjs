export function init({ root, signal }) {
  const setAriaState = (n, k, v) => {
    const s = String(v);
    if (k === 'pressed') {
      n.setAttribute('aria-pressed', s);
      n.setAttribute('data-pressed', s);
    } else if (k === 'selected') {
      n.setAttribute('aria-selected', s);
      n.setAttribute('data-selected', s);
    } else if (k === 'expanded') {
      n.setAttribute('aria-expanded', s);
      n.setAttribute('data-expanded', s);
    } else if (k === 'current') {
      n.setAttribute('aria-current', s);
      n.setAttribute('data-current', s);
    }
  };
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const makeTag = (tag) => {
    switch (tag) {
      case 'button':
        return document.createElement('button');
      case 'span':
        return document.createElement('span');
      case 'img':
        return document.createElement('img');
      case 'code':
        return document.createElement('code');
      case 'p':
        return document.createElement('p');
      case 'figure':
        return document.createElement('figure');
      case 'figcaption':
        return document.createElement('figcaption');
      case 'aside':
        return document.createElement('aside');
      case 'nav':
        return document.createElement('nav');
      case 'article':
        return document.createElement('article');
      case 'strong':
        return document.createElement('strong');
      case 'small':
        return document.createElement('small');
      case 'dl':
        return document.createElement('dl');
      case 'dt':
        return document.createElement('dt');
      case 'dd':
        return document.createElement('dd');
      default:
        return document.createElement('div');
    }
  };
  const el = (tag, cls, text) => {
    const node = makeTag(tag);
    if (inst) node.setAttribute('data-psb-instance', inst);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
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

  const wrap = root.querySelector('.se-dg-wrap');
  const placard = root.querySelector('.se-dg-placard');
  const figs = Array.from(root.querySelectorAll('.se-dg-fig'));
  if (!wrap || figs.length === 0) return;

  const bestSrc = (img) => {
    const ss = img?.getAttribute('srcset') || '';
    let url = img?.currentSrc || img?.getAttribute('src') || '';
    let bestW = 0;
    for (const part of ss.split(',')) {
      const tokens = part.trim().split(/\s+/);
      const u = tokens[0];
      const w = parseInt(tokens[1] || '0', 10);
      if (u && w > bestW) {
        bestW = w;
        url = u;
      }
    }
    return url;
  };

  let activeIdx = 0;
  let zoomed = false;

  const targetPlacard = placard || el('div', 'se-dg-placard');
  if (!placard) wrap.append(targetPlacard);

  const ctrls = el('div', 'se-dg-ctrls');
  const nav = el('div', 'se-dg-nav');
  const zoomBtn = el(
    'button',
    'se-dg-btn',
    tr('2400px 放大', '2400px 放大', '2400px Zoom', '2400px 拡大'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  nav.append(zoomBtn);
  ctrls.append(nav);

  const syncZoom = () => {
    const media = figs[activeIdx]?.querySelector('.se-dg-media');
    const img = media?.querySelector('img');
    if (media) media.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大', '2400px 放大', '2400px Zoom', '2400px 拡大');
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  figs.forEach((f, idx) => {
    const media = f.querySelector('.se-dg-media');
    const img = media?.querySelector('img');
    if (!media || !img) return;
    media.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const r = media.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
    media.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx || !zoomed || e.pointerType === 'touch') return;
        const r = media.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
      },
      { signal },
    );
  });

  zoomBtn.addEventListener(
    'click',
    () => {
      zoomed = !zoomed;
      const img = figs[activeIdx]?.querySelector('img');
      if (img && zoomed) img.style.transformOrigin = '50% 50%';
      syncZoom();
    },
    { signal },
  );

  if (figs.length > 1) {
    const prevBtn = el('button', 'se-dg-btn', tr('← 上一幅', '← 上一幅', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dg-btn', tr('下一幅 →', '下一幅 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(figs.length).padStart(2, '0')}`);
    nav.prepend(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dg-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute(
      'aria-label',
      tr('同组缩略图', '同組縮圖', 'Series thumbnails', 'グループサムネイル'),
    );
    const thumbs = figs.map((f, i) => {
      const img = f.querySelector('img');
      const b = el('button', 'se-dg-thumb');
      b.type = 'button';
      b.setAttribute('role', 'tab');
      setAriaState(b, 'selected', i === 0 ? 'true' : 'false');
      b.setAttribute('aria-label', `${String(i + 1).padStart(2, '0')} · ${img?.alt || ''}`);
      const ti = el('img');
      ti.loading = 'eager';
      ti.src = img?.getAttribute('src') || '';
      ti.alt = img?.alt || '';
      b.append(ti);
      strip.append(b);
      return b;
    });

    const selectFig = (nextIdx) => {
      const len = figs.length;
      activeIdx = ((nextIdx % len) + len) % len;
      zoomed = false;
      figs.forEach((f, i) => {
        f.hidden = i !== activeIdx;
      });
      thumbs.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
      syncZoom();
    };

    prevBtn.addEventListener('click', () => selectFig(activeIdx - 1), { signal });
    nextBtn.addEventListener('click', () => selectFig(activeIdx + 1), { signal });
    thumbs.forEach((b, i) => b.addEventListener('click', () => selectFig(i), { signal }));

    root.addEventListener(
      'keydown',
      (e) => {
        if (!root.contains(document.activeElement)) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectFig(activeIdx - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectFig(activeIdx + 1);
        }
      },
      { signal },
    );

    targetPlacard.append(ctrls, strip);
    selectFig(0);
  } else {
    targetPlacard.append(ctrls);
  }

  const details = root.querySelector('.se-dg-more');
  const summary = details?.querySelector('.se-dg-toggle');
  const note = details?.querySelector('.se-dg-note');
  if (details && summary && note && note.textContent.trim().length > 0) {
    const toggleBtn = el(
      'button',
      'se-dg-btn',
      summary.textContent?.trim() || tr('展签详注', '展籤詳註', 'Placard', '作品解説'),
    );
    toggleBtn.type = 'button';
    let open = details.hasAttribute('open');
    setAriaState(toggleBtn, 'expanded', String(open));
    note.hidden = !open;
    toggleBtn.addEventListener(
      'click',
      () => {
        open = !open;
        setAriaState(toggleBtn, 'expanded', String(open));
        note.hidden = !open;
      },
      { signal },
    );
    ctrls.append(toggleBtn);
    details.replaceWith(note);
  }
}
