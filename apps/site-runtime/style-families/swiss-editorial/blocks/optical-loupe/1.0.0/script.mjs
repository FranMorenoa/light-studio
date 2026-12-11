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

export function init({ root, params, signal, reducedMotion }) {
  const wrap = root.querySelector('.se-ol-wrap');
  const ssrFigs = [...root.querySelectorAll('.se-ol-fig')];
  if (!wrap || ssrFigs.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };

  const items = ssrFigs
    .map((fig, idx) => {
      const img = fig.querySelector('img');
      const src = img?.currentSrc || img?.getAttribute('src') || '';
      if (!img || !src) return null;
      const w =
        fig.querySelector('.se-ol-w')?.textContent?.trim() || img.getAttribute('width') || '';
      const h =
        fig.querySelector('.se-ol-h')?.textContent?.trim() || img.getAttribute('height') || '';
      const caption = fig.querySelector('.se-caption')?.textContent?.trim() || '';
      const exifLine = fig.querySelector('.se-exif')?.textContent?.trim() || '';
      const loc =
        fig.querySelector('.se-ol-specs .se-meta:not(.se-ol-dims)')?.textContent?.trim() || '';
      return {
        idx,
        src,
        highSrc: parseHighestSrc(img),
        alt: img.getAttribute('alt') || caption || '',
        w,
        h,
        caption,
        exifLine,
        loc,
      };
    })
    .filter(Boolean);

  if (items.length === 0) return;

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
  const zoomChoices = [2.0, 3.0, 4.5];
  let zoom = params?.zoomScale === 'gentle' ? 2.0 : 3.0;
  let activeIdx = 0;
  let pinned = false;
  let mx = 50;
  let my = 46;

  const enh = mk('div', 'se-ol-enh');
  const toolbar = mk('div', 'se-ol-toolbar');
  const itemGroup = mk('div', 'se-ol-group');
  itemGroup.setAttribute('role', 'group');
  itemGroup.setAttribute(
    'aria-label',
    tr('选择检片样张', '選擇檢片樣張', 'Select frame', '作品を選択'),
  );

  const itemBtns = items.map((it, i) => {
    const btn = mk('button', 'psb-mini-btn');
    btn.type = 'button';
    btn.textContent = String(i + 1).padStart(2, '0');
    btn.setAttribute('aria-pressed', String(i === 0));
    btn.classList.toggle('is-active', i === 0);
    btn.setAttribute(
      'aria-label',
      it.caption || `${tr('样张 ', '樣張 ', 'Frame ', '作品 ')} ${i + 1}`,
    );
    itemGroup.append(btn);
    return btn;
  });

  const zoomGroup = mk('div', 'se-ol-group');
  zoomGroup.setAttribute('role', 'group');
  zoomGroup.setAttribute('aria-label', tr('放大倍率', '放大倍率', 'Zoom scale', '拡大倍率'));
  const zoomBtns = zoomChoices.map((z) => {
    const btn = mk('button', 'psb-mini-btn');
    btn.type = 'button';
    btn.textContent = `${z.toFixed(1)}×`;
    btn.setAttribute('aria-pressed', String(z === zoom));
    btn.classList.toggle('is-active', z === zoom);
    zoomGroup.append(btn);
    return btn;
  });

  if (items.length > 1) toolbar.append(itemGroup);
  toolbar.append(zoomGroup);

  const canvas = mk('div', 'se-ol-canvas');
  canvas.tabIndex = 0;
  canvas.setAttribute(
    'aria-label',
    tr(
      '光学放大镜检片台，移动指针或点按锁定以检视高清细节',
      '光學放大鏡檢片台，移動指標或點按鎖定以檢視高畫質細節',
      'Optical loupe inspector; move pointer or toggle lock to inspect high-res detail',
      '光学ルーペ検視台・ポインタ移動またはクリック固定で細部を確認',
    ),
  );

  const baseImg = mk('img', 'se-ol-base');
  baseImg.loading = 'eager';
  const revealWrap = mk('div', 'se-ol-reveal');
  revealWrap.setAttribute('aria-hidden', 'true');
  const highImg = mk('img');
  highImg.loading = 'eager';
  revealWrap.append(highImg);

  const ring = mk('div', 'se-ol-ring');
  ring.setAttribute('aria-hidden', 'true');
  const readout = mk('span', 'se-ol-readout');
  ring.append(readout);

  const reticle = mk('span', 'se-ol-reticle');
  reticle.setAttribute('aria-hidden', 'true');

  canvas.append(baseImg, revealWrap, ring, reticle);

  const foot = mk('div', 'se-ol-foot');
  const metaBox = mk('div', 'se-ol-meta');
  const capEl = mk('span', 'se-caption');
  const exifEl = mk('span', 'se-exif');
  const dimsEl = mk('span', 'se-meta');
  metaBox.append(capEl, exifEl, dimsEl);

  const footActs = mk('div', 'se-ol-foot-acts');
  const pinBtn = mk('button', 'psb-mini-btn');
  pinBtn.type = 'button';
  pinBtn.setAttribute('aria-pressed', 'false');
  footActs.append(pinBtn);

  foot.append(metaBox, footActs);
  enh.append(toolbar, canvas, foot);

  ssrFigs[0].replaceWith(enh);
  ssrFigs.slice(1).forEach((fig) => fig.remove());

  const applyLoupeGeometry = () => {
    const radius = canvas.clientWidth < 520 ? 82 : 108;
    const pos = `${mx.toFixed(1)}% ${my.toFixed(1)}%`;
    revealWrap.style.clipPath = canvas.classList.contains('is-active')
      ? `circle(${radius}px at ${pos})`
      : `circle(0px at ${pos})`;
    highImg.style.transformOrigin = pos;
    highImg.style.transform = `scale(${zoom})`;
    ring.style.insetInlineStart = `${mx.toFixed(1)}%`;
    ring.style.insetBlockStart = `${my.toFixed(1)}%`;
    readout.textContent = `X:${Math.round(mx)}% Y:${Math.round(my)}% · ${zoom.toFixed(1)}×`;
    if (reducedMotion) {
      ring.style.transition = 'none';
    }
  };

  const syncItem = (idx) => {
    activeIdx = ((idx % items.length) + items.length) % items.length;
    const it = items[activeIdx];
    baseImg.src = it.src;
    baseImg.alt = it.alt;
    highImg.src = it.highSrc;
    highImg.alt = '';
    capEl.textContent = it.caption;
    exifEl.textContent = it.exifLine;
    const dimText = it.w && it.h ? `${it.w} × ${it.h} PX` : '';
    dimsEl.textContent = [dimText, it.loc].filter(Boolean).join(' · ');
    itemBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === activeIdx));
      b.classList.toggle('is-active', i === activeIdx);
    });
    applyLoupeGeometry();
  };

  const syncPin = () => {
    canvas.classList.toggle('is-active', pinned);
    pinBtn.setAttribute('aria-pressed', String(pinned));
    pinBtn.classList.toggle('is-active', pinned);
    pinBtn.textContent = pinned
      ? tr('取消锁定放大镜', '取消鎖定放大鏡', 'Unlock Loupe', 'ルーペ固定を解除')
      : tr('锁定放大镜', '鎖定放大鏡', 'Lock Loupe', 'ルーペを固定');
    applyLoupeGeometry();
  };

  const moveToClient = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    mx = Math.max(0, Math.min(100, ((clientX - rect.left) / rect.width) * 100));
    my = Math.max(0, Math.min(100, ((clientY - rect.top) / rect.height) * 100));
    applyLoupeGeometry();
  };

  canvas.addEventListener(
    'pointerenter',
    (e) => {
      canvas.classList.add('is-active');
      moveToClient(e.clientX, e.clientY);
    },
    { signal },
  );

  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!canvas.classList.contains('is-active')) canvas.classList.add('is-active');
      moveToClient(e.clientX, e.clientY);
    },
    { signal },
  );

  canvas.addEventListener(
    'pointerleave',
    () => {
      if (!pinned) {
        canvas.classList.remove('is-active');
        applyLoupeGeometry();
      }
    },
    { signal },
  );

  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.pointerType === 'touch') {
        pinned = true;
        pinBtn.setAttribute('aria-pressed', 'true');
        pinBtn.textContent = tr(
          '取消锁定放大镜',
          '取消鎖定放大鏡',
          'Unlock Loupe',
          'ルーペ固定を解除',
        );
      }
      canvas.classList.add('is-active');
      moveToClient(e.clientX, e.clientY);
    },
    { signal },
  );

  canvas.addEventListener(
    'keydown',
    (e) => {
      const step = 6;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        canvas.classList.add('is-active');
        mx = Math.max(0, mx - step);
        applyLoupeGeometry();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        canvas.classList.add('is-active');
        mx = Math.min(100, mx + step);
        applyLoupeGeometry();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        canvas.classList.add('is-active');
        my = Math.max(0, my - step);
        applyLoupeGeometry();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        canvas.classList.add('is-active');
        my = Math.min(100, my + step);
        applyLoupeGeometry();
      } else if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pinned = !pinned;
        syncPin();
      }
    },
    { signal },
  );

  pinBtn.addEventListener(
    'click',
    () => {
      pinned = !pinned;
      syncPin();
    },
    { signal },
  );

  zoomBtns.forEach((btn, i) => {
    btn.addEventListener(
      'click',
      () => {
        zoom = zoomChoices[i];
        zoomBtns.forEach((b, j) => {
          b.setAttribute('aria-pressed', String(i === j));
          b.classList.toggle('is-active', i === j);
        });
        if (!canvas.classList.contains('is-active')) {
          pinned = true;
          syncPin();
        } else {
          applyLoupeGeometry();
        }
      },
      { signal },
    );
  });

  itemBtns.forEach((btn, i) => {
    btn.addEventListener('click', () => syncItem(i), { signal });
  });

  syncItem(0);
  syncPin();

  signal.addEventListener(
    'abort',
    () => {
      enh.replaceWith(...ssrFigs);
    },
    { once: true },
  );
}
