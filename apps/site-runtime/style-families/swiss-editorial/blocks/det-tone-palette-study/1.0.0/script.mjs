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

  const stage = root.querySelector('.se-dtps-stage');
  const plates = Array.from(root.querySelectorAll('.se-dtps-plate'));
  if (!stage || plates.length === 0) return;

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

  const setStageVar = (name, val) => {
    stage.style.setProperty(name, val);
    if (inst) stage.style.setProperty(`--${inst}-${name.slice(2)}`, val);
  };

  const hashSeed = (str) => {
    let h = 2166136261;
    const s = String(str || '');
    for (let i = 0; i < s.length; i += 1) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  };

  const rgbToHex = (r, g, b) => {
    const hex = (n) =>
      Math.max(0, Math.min(255, Math.round(n)))
        .toString(16)
        .padStart(2, '0')
        .toUpperCase();
    return `#${hex(r)}${hex(g)}${hex(b)}`;
  };

  const hexToRgbTuple = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return '128, 128, 128';
    const intVal = parseInt(m[1], 16);
    return `${(intVal >> 16) & 255}, ${(intVal >> 8) & 255}, ${intVal & 255}`;
  };

  const roles = tr(
    ['极暗主锚', '暗部基调', '中性灰调', '柔和过渡', '高光余韵'],
    ['極暗主錨', '暗部基調', '中性灰調', '柔和過渡', '高光餘韻'],
    ['DEEP SHADOW', 'LOW TONE', 'MIDTONE', 'UPPER MID', 'HIGHLIGHT'],
    ['最暗部アンカー', 'シャドウ基調', '中間調', '明部中間調', 'ハイライト'],
  );
  const zoneLabels = ['I', 'II', 'III', 'IV', 'V'];

  const buildFallbackProfile = (seedKey) => {
    const palettes = [
      ['#1D2228', '#485461', '#7F8992', '#B7B2A6', '#E3DDD2'],
      ['#1F1C18', '#5A4A3A', '#8B7157', '#BFA88B', '#E6D8C5'],
      ['#172026', '#2E4756', '#5E7B89', '#9FB4BC', '#D8E1E4'],
      ['#221E21', '#54474B', '#857473', '#B5A39B', '#DFD6CF'],
      ['#1A1D1B', '#3D4740', '#6B786D', '#A5B0A2', '#DCE0D5'],
    ];
    const h = hashSeed(seedKey);
    const base = palettes[h % palettes.length];
    const w0 = 14 + (h % 13);
    const w1 = 20 + ((h >>> 4) % 12);
    const w2 = 24 + ((h >>> 8) % 12);
    const w3 = 18 + ((h >>> 12) % 10);
    const w4 = Math.max(8, 100 - w0 - w1 - w2 - w3);
    return {
      swatches: base.map((hex, i) => ({ hex, role: roles[i] })),
      zones: [w0, w1, w2, w3, w4],
      sampled: false,
    };
  };

  const sampleImageTone = (imgEl) => {
    try {
      if (!imgEl || !imgEl.complete || !imgEl.naturalWidth || !imgEl.naturalHeight) return null;
      const w = 36;
      const h = 36;
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const c2d = canvas.getContext('2d', { willReadFrequently: true });
      if (!c2d) return null;
      c2d.drawImage(imgEl, 0, 0, w, h);
      const { data } = c2d.getImageData(0, 0, w, h);
      const bins = Array.from({ length: 5 }, () => ({ r: 0, g: 0, b: 0, count: 0 }));
      let total = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 24) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        const idx = Math.min(4, Math.floor((lum / 256) * 5));
        bins[idx].r += r;
        bins[idx].g += g;
        bins[idx].b += b;
        bins[idx].count += 1;
        total += 1;
      }
      if (total < 16) return null;
      const defaults = ['#1E2024', '#484D54', '#7C8188', '#B2B5B8', '#E3E4E2'];
      const swatches = bins.map((bin, idx) => ({
        hex: bin.count
          ? rgbToHex(bin.r / bin.count, bin.g / bin.count, bin.b / bin.count)
          : defaults[idx],
        role: roles[idx],
      }));
      const zones = bins.map((bin) => Math.round((bin.count / total) * 100));
      const diff = 100 - zones.reduce((a, b) => a + b, 0);
      zones[2] = Math.max(0, zones[2] + diff);
      return { swatches, zones, sampled: true };
    } catch {
      return null;
    }
  };

  plates.forEach((plate) => {
    const img = plate.querySelector('img');
    if (!img) return;
    const box = el('div', 'se-dtps-imgbox');
    img.before(box);
    box.append(img);
  });

  let activeIdx = 0;
  let zoomed = false;
  let activeHex = '';

  const controls = el('div', 'se-dtps-controls');
  const statusEl = el(
    'span',
    'se-meta',
    tr(
      '中性底台 · 点击色票柔和点亮衬托',
      '中性底台 · 點擊色票柔和點亮襯托',
      'Neutral Stage · Click a swatch to tint backlight',
      'ニュートラル台座 · 色見本で背景光を調整',
    ),
  );
  const nav = el('div', 'se-dtps-nav');
  const resetBtn = el(
    'button',
    'se-dtps-btn',
    tr('恢复中性底', '恢復中性底', 'Neutral', 'ニュートラルに戻す'),
  );
  resetBtn.type = 'button';
  resetBtn.hidden = true;
  const zoomBtn = el(
    'button',
    'se-dtps-btn',
    tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示'),
  );
  zoomBtn.type = 'button';
  setAriaState(zoomBtn, 'pressed', 'false');
  nav.append(resetBtn, zoomBtn);
  controls.append(statusEl, nav);

  const study = el('div', 'se-dtps-study');
  const studyHead = el('div', 'se-dtps-studyhead');
  const sourceBadge = el(
    'span',
    '',
    tr(
      '影调色票（点击衬托底台）',
      '影調色票（點擊襯托底台）',
      'PALETTE SWATCHES (CLICK TO TINT)',
      '階調スウォッチ（クリックで背景調整）',
    ),
  );
  const zoneTitle = el(
    'span',
    '',
    tr(
      '五阶影调分布（暗部 → 高光）',
      '五階影調分布（暗部 → 高光）',
      '5-ZONE LUMINANCE DISTRIBUTION',
      '5段階輝度分布（シャドウ → ハイライト）',
    ),
  );
  studyHead.append(sourceBadge, zoneTitle);

  const swatchesWrap = el('div', 'se-dtps-swatches');
  const swatchRefs = roles.map((role, idx) => {
    const btn = el('button', 'se-dtps-swatch');
    btn.type = 'button';
    setAriaState(btn, 'pressed', 'false');
    btn.dataset.swatchIdx = String(idx);
    const chip = el('span', 'se-dtps-chip');
    chip.setAttribute('aria-hidden', 'true');
    const hexEl = el('strong', 'se-dtps-swhex', '#777777');
    const roleEl = el('small', 'se-dtps-swrole', role);
    btn.append(chip, hexEl, roleEl);
    swatchesWrap.append(btn);
    return { btn, chip, hexEl };
  });

  const zonesWrap = el('div', 'se-dtps-zones');
  const zoneRefs = zoneLabels.map((lbl) => {
    const col = el('div', 'se-dtps-zone');
    const track = el('div', 'se-dtps-ztrack');
    track.setAttribute('aria-hidden', 'true');
    const fill = el('span', 'se-dtps-zfill');
    track.append(fill);
    const num = el('span', '', lbl);
    const pct = el('small', '', '20%');
    col.append(track, num, pct);
    zonesWrap.append(col);
    return { fill, pct };
  });

  study.append(studyHead, swatchesWrap, zonesWrap);

  const applyGlow = (hex) => {
    activeHex = hex || '';
    if (activeHex) {
      setStageVar('--tone-glow-rgb', hexToRgbTuple(activeHex));
      setStageVar('--tone-glow-alpha', '0.32');
      statusEl.textContent = tr(
        `背景衬光 · ${activeHex}`,
        `背景襯光 · ${activeHex}`,
        `STAGE TINT · ${activeHex}`,
        `背景ライト · ${activeHex}`,
      );
      resetBtn.hidden = false;
    } else {
      setStageVar('--tone-glow-rgb', '128, 128, 128');
      setStageVar('--tone-glow-alpha', '0');
      statusEl.textContent = tr(
        '中性底台 · 点击色票柔和点亮衬托',
        '中性底台 · 點擊色票柔和點亮襯托',
        'Neutral Stage · Click a swatch to tint backlight',
        'ニュートラル台座 · 色見本で背景光を調整',
      );
      resetBtn.hidden = true;
    }
    swatchRefs.forEach(({ btn }) => {
      setAriaState(btn, 'pressed', String(Boolean(activeHex) && btn.dataset.hex === activeHex));
    });
  };

  const applyProfile = (profile) => {
    profile.swatches.forEach((sw, idx) => {
      const ref = swatchRefs[idx];
      if (!ref) return;
      ref.btn.dataset.hex = sw.hex;
      ref.chip.style.backgroundColor = sw.hex;
      ref.hexEl.textContent = sw.hex;
      setAriaState(ref.btn, 'pressed', String(Boolean(activeHex) && activeHex === sw.hex));
    });
    profile.zones.forEach((pct, idx) => {
      const ref = zoneRefs[idx];
      if (!ref) return;
      ref.fill.style.blockSize = `${Math.max(8, pct)}%`;
      ref.pct.textContent = `${pct}%`;
    });
    sourceBadge.textContent = profile.sampled
      ? tr(
          '实片像素采样 · 点击色票衬托底台',
          '實片像素取樣 · 點擊色票襯托底台',
          'LIVE PIXEL SAMPLE · CLICK TO TINT',
          'ピクセル抽出 · クリックで背景調整',
        )
      : tr(
          '档案影调 · 点击色票衬托底台',
          '檔案影調 · 點擊色票襯托底台',
          'TONE PROFILE · CLICK TO TINT',
          '階調プロファイル · クリックで背景調整',
        );
  };

  const refreshActiveProfile = () => {
    const img = plates[activeIdx]?.querySelector('img');
    const sampled = sampleImageTone(img);
    if (sampled) {
      applyProfile(sampled);
      return;
    }
    const seed = img?.getAttribute('src') || img?.alt || String(activeIdx);
    applyProfile(buildFallbackProfile(seed));
  };

  swatchRefs.forEach(({ btn }) => {
    btn.addEventListener(
      'click',
      () => {
        const hex = btn.dataset.hex || '';
        applyGlow(activeHex === hex ? '' : hex);
      },
      { signal },
    );
  });

  resetBtn.addEventListener('click', () => applyGlow(''), { signal });

  const syncZoom = () => {
    const box = plates[activeIdx]?.querySelector('.se-dtps-imgbox');
    const img = box?.querySelector('img');
    if (box) box.setAttribute('data-zoom', String(zoomed));
    setAriaState(zoomBtn, 'pressed', String(zoomed));
    zoomBtn.textContent = zoomed
      ? tr('退出放大', '退出放大', 'Exit Zoom', '拡大を閉じる')
      : tr('2400px 放大检视', '2400px 放大檢視', 'Inspect 2400px', '2400px 拡大表示');
    if (img && zoomed) {
      const hi = bestSrc(img);
      if (hi) img.src = hi;
    }
  };

  plates.forEach((p, idx) => {
    const box = p.querySelector('.se-dtps-imgbox');
    const img = box?.querySelector('img');
    if (!box || !img) return;
    box.addEventListener(
      'click',
      (e) => {
        if (idx !== activeIdx) return;
        const r = box.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
        zoomed = !zoomed;
        syncZoom();
      },
      { signal },
    );
    box.addEventListener(
      'pointermove',
      (e) => {
        if (idx !== activeIdx || !zoomed || e.pointerType === 'touch') return;
        const r = box.getBoundingClientRect();
        if (r.width && r.height) {
          img.style.transformOrigin = `${(((e.clientX - r.left) / r.width) * 100).toFixed(1)}% ${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}%`;
        }
      },
      { signal },
    );
    img.addEventListener(
      'load',
      () => {
        if (idx === activeIdx) refreshActiveProfile();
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

  stage.before(controls);
  stage.after(study);

  if (plates.length > 1) {
    const prevBtn = el('button', 'se-dtps-btn', tr('← 上一帧', '← 上一幀', '← Prev', '← 前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'se-dtps-btn', tr('下一帧 →', '下一幀 →', 'Next →', '次へ →'));
    nextBtn.type = 'button';
    const counter = el('span', 'se-meta', `01 / ${String(plates.length).padStart(2, '0')}`);
    nav.prepend(prevBtn, counter, nextBtn);

    const strip = el('div', 'se-dtps-strip');
    strip.setAttribute('role', 'tablist');
    strip.setAttribute(
      'aria-label',
      tr('同专题缩略图', '同專題縮圖', 'Series thumbnails', 'シリーズサムネイル'),
    );

    const thumbBtns = plates.map((p, i) => {
      const img = p.querySelector('img');
      const b = el('button', 'se-dtps-thumb');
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

    const selectFrame = (nextIdx) => {
      const len = plates.length;
      activeIdx = ((nextIdx % len) + len) % len;
      zoomed = false;
      plates.forEach((p, i) => {
        p.hidden = i !== activeIdx;
      });
      thumbBtns.forEach((b, i) => setAriaState(b, 'selected', String(i === activeIdx)));
      counter.textContent = `${String(activeIdx + 1).padStart(2, '0')} / ${String(len).padStart(2, '0')}`;
      syncZoom();
      refreshActiveProfile();
    };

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

    stage.after(strip, study);
    selectFrame(0);
  } else {
    syncZoom();
    refreshActiveProfile();
  }
}
