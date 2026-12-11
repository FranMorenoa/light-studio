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

  const rootEl = root.querySelector('.se-det-curtain-drawer-stage');
  const stage = root.querySelector('.se-dcds-stage');
  const plates = Array.from(root.querySelectorAll('.se-dcds-plate'));
  if (!rootEl || !stage || plates.length === 0) return;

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

  const bar = el('div', 'se-dcds-bar');
  const nav = el('div', 'se-dcds-nav');
  const zoomBtn = el(
    'button',
    'se-dcds-btn',
    tr('2400px 放大', '2400px 放大', '2400px Zoom', '2400px 拡大'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  nav.append(zoomBtn);
  bar.append(nav);

  const syncZoom = () => {
    const plate = plates[activeIdx];
    const img = plate?.querySelector('img');
    if (plate) plate.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大', '2400px 放大', '2400px Zoom', '2400px 拡大');
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  plates.forEach((p, idx) => {
    const img = p.querySelector('img');
    if (!img) return;
    img.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const r = p.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
  });

  zoomBtn.addEventListener(
    'click',
    () => {
      zoomed = !zoomed;
      const img = plates[activeIdx]?.querySelector('img');
      if (img && zoomed) img.style.transformOrigin = '50% 50%';
      syncZoom();
    },
    { signal },
  );

  // Convert <details> curtain drawer into accessible aria-expanded slide-out toggle
  const details = root.querySelector('.se-dcds-curtain');
  const trigger = details?.querySelector('.se-dcds-trigger');
  const panel = details?.querySelector('.se-dcds-panel');
  if (details && panel && (trigger?.textContent.trim() || panel.textContent.trim())) {
    let open = details.hasAttribute('open');
    const drawerBtn = el(
      'button',
      'se-dcds-btn',
      open
        ? tr('收起档案', '收合檔案', 'Close Dossier', 'アーカイブを閉じる')
        : tr('展开档案', '展開檔案', 'Open Dossier', 'アーカイブを開く'),
    );
    drawerBtn.type = 'button';
    setAriaState(drawerBtn, 'expanded', String(open));
    panel.hidden = !open;
    drawerBtn.addEventListener(
      'click',
      () => {
        open = !open;
        panel.hidden = !open;
        setAriaState(drawerBtn, 'expanded', String(open));
        drawerBtn.textContent = open
          ? tr('收起档案', '收合檔案', 'Close Dossier', 'アーカイブを閉じる')
          : tr('展开档案', '展開檔案', 'Open Dossier', 'アーカイブを開く');
      },
      { signal },
    );
    bar.append(drawerBtn);
    details.replaceWith(panel);
  }

  rootEl.prepend(bar);

  if (plates.length > 1) {
    const prevBtn = el('button', 'se-dcds-btn', tr('← 上一幅', '← 上一幅', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dcds-btn', tr('下一幅 →', '下一幅 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(plates.length).padStart(2, '0')}`);
    nav.prepend(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dcds-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute(
      'aria-label',
      tr('同专题缩略图', '同專題縮圖', 'Series thumbnails', 'シリーズサムネイル'),
    );
    const thumbs = plates.map((p, i) => {
      const img = p.querySelector('img');
      const b = el('button', 'se-dcds-thumb');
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

    const selectPlate = (nextIdx) => {
      const len = plates.length;
      activeIdx = ((nextIdx % len) + len) % len;
      zoomed = false;
      plates.forEach((p, i) => {
        p.hidden = i !== activeIdx;
      });
      thumbs.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
      syncZoom();
    };

    prevBtn.addEventListener('click', () => selectPlate(activeIdx - 1), { signal });
    nextBtn.addEventListener('click', () => selectPlate(activeIdx + 1), { signal });
    thumbs.forEach((b, i) => b.addEventListener('click', () => selectPlate(i), { signal }));

    root.addEventListener(
      'keydown',
      (e) => {
        if (!root.contains(document.activeElement)) return;
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectPlate(activeIdx - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectPlate(activeIdx + 1);
        }
      },
      { signal },
    );

    stage.after(strip);
    selectPlate(0);
  }
}
