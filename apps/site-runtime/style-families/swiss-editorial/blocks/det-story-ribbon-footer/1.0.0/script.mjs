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

  const gallery = root.querySelector('.se-dsrf-gallery');
  const items = Array.from(root.querySelectorAll('.se-dsrf-item'));
  if (!gallery || items.length === 0) return;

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

  const controls = el('div', 'se-dsrf-controls');
  const nav = el('div', 'se-dsrf-nav');
  const zoomBtn = el(
    'button',
    'se-dsrf-btn',
    tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  nav.append(zoomBtn);
  controls.append(nav);
  gallery.before(controls);

  if (items.length === 1) {
    const media = items[0].querySelector('.se-dsrf-media');
    const img = media?.querySelector('img');
    const syncSingle = () => {
      if (media) media.setAttribute('data-zoom', String(zoomed));
      setAriaState(zoomBtn, 'pressed', String(zoomed));
      zoomBtn.textContent = zoomed
        ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
        : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
      if (img && zoomed) {
        const hi = bestSrc(img);
        if (hi) img.src = hi;
      }
    };
    if (media && img) {
      media.addEventListener(
        'click',
        (e) => {
          const r = media.getBoundingClientRect();
          if (r.width && r.height) {
            img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
          }
          zoomed = !zoomed;
          syncSingle();
        },
        { signal },
      );
      media.addEventListener(
        'pointermove',
        (e) => {
          if (!zoomed || e.pointerType === 'touch') return;
          const r = media.getBoundingClientRect();
          if (r.width && r.height) {
            img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
          }
        },
        { signal },
      );
    }
    zoomBtn.addEventListener(
      'click',
      () => {
        zoomed = !zoomed;
        if (img && zoomed) img.style.transformOrigin = '50% 50%';
        syncSingle();
      },
      { signal },
    );
    return;
  }

  gallery.setAttribute('data-ribbon-active', 'true');
  gallery.setAttribute('role', 'tablist');
  gallery.setAttribute(
    'aria-label',
    tr('同卷微缩画廊条', '同捲微縮畫廊條', 'Series Filmstrip Ribbon', 'フィルムストリップ'),
  );

  const lead = el('figure', 'se-dsrf-lead');
  const leadMedia = el('div', 'se-dsrf-leadmedia');
  const leadImg = el('img');
  leadMedia.append(leadImg);
  const leadCap = el('figcaption', 'se-dsrf-cap');
  const leadCounter = el('span', 'se-counter');
  const leadCaption = el('span', 'se-caption');
  const leadExif = el('span', 'se-exif');
  leadCap.append(leadCounter, leadCaption, leadExif);
  lead.append(leadMedia, leadCap);
  gallery.before(lead);

  const prevBtn = el('button', 'se-dsrf-btn', tr('← 上一帧', '← 上一幀', '← Prev', '← 前へ'));
  prevBtn.type = 'button';
  const nextBtn = el('button', 'se-dsrf-btn', tr('下一帧 →', '下一幀 →', 'Next →', '次へ →'));
  nextBtn.type = 'button';
  const counter = el('span', 'se-meta', `01 / ${String(items.length).padStart(2, '0')}`);
  nav.prepend(prevBtn, counter, nextBtn);

  const thumbBtns = items.map((item, idx) => {
    const media = item.querySelector('.se-dsrf-media');
    const cap = item.querySelector('.se-dsrf-cap');
    const img = item.querySelector('img');
    const btn = el('button', 'se-dsrf-thumbbtn');
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
    btn.setAttribute('aria-label', `${String(idx + 1).padStart(2, '0')} · ${img?.alt || ''}`);
    if (media) btn.append(media);
    if (cap) btn.append(cap);
    item.append(btn);
    return btn;
  });

  const syncZoom = () => {
    leadMedia.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
    if (zoomed) {
      const hi = bestSrc(leadImg);
      if (hi) leadImg.src = hi;
    }
  };

  const selectFrame = (nextIdx) => {
    const len = items.length;
    activeIdx = ((nextIdx % len) + len) % len;
    zoomed = false;
    const srcItem = items[activeIdx];
    const srcImg = srcItem?.querySelector('img');
    if (srcImg) {
      const ss = srcImg.getAttribute('srcset') || '';
      if (ss) leadImg.setAttribute('srcset', ss);
      else leadImg.removeAttribute('srcset');
      leadImg.src = srcImg.currentSrc || srcImg.getAttribute('src') || '';
      leadImg.alt = srcImg.alt || '';
    }
    const cText = srcItem?.querySelector('.se-counter')?.textContent || '';
    const capText = srcItem?.querySelector('.se-caption')?.textContent || '';
    const exifText = srcItem?.querySelector('.se-exif')?.textContent || '';
    leadCounter.textContent =
      cText || `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
    leadCaption.textContent = capText;
    leadExif.textContent = exifText;
    thumbBtns.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
    counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
    syncZoom();
  };

  leadMedia.addEventListener(
    'click',
    (e) => {
      const r = leadMedia.getBoundingClientRect();
      if (r.width && r.height) {
        leadImg.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
      }
      zoomed = !zoomed;
      syncZoom();
    },
    { signal },
  );
  leadMedia.addEventListener(
    'pointermove',
    (e) => {
      if (!zoomed || e.pointerType === 'touch') return;
      const r = leadMedia.getBoundingClientRect();
      if (r.width && r.height) {
        leadImg.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
      }
    },
    { signal },
  );
  zoomBtn.addEventListener(
    'click',
    () => {
      zoomed = !zoomed;
      if (zoomed) leadImg.style.transformOrigin = '50% 50%';
      syncZoom();
    },
    { signal },
  );

  prevBtn.addEventListener('click', () => selectFrame(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => selectFrame(activeIdx + 1), { signal });
  thumbBtns.forEach((b, i) => b.addEventListener('click', () => selectFrame(i), { signal }));

  root.addEventListener(
    'keydown',
    (e) => {
      if (!root.contains(document.activeElement)) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectFrame(activeIdx - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        selectFrame(activeIdx + 1);
      }
    },
    { signal },
  );

  selectFrame(0);
}
