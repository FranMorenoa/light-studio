export function init({ root, signal }) {
  const host = root.querySelector('.se-single-swatches');
  const stage = root.querySelector('.se-ssw-stage');
  const fig = root.querySelector('.se-ssw-fig');
  const img = root.querySelector('.se-ssw-frame img');
  const zonesBar = root.querySelector('.se-ssw-zones');
  if (!host || !stage || !fig) return;

  const doc = root.ownerDocument;
  const loc = (() => {
    const docLang = (doc.documentElement?.lang || '').toLowerCase();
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
  const inst =
    host.getAttribute('data-psb-instance') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    (root.id.startsWith('block-') ? root.id.slice(6) : '');

  const mk = (tag, cls, text) => {
    const el =
      tag === 'button'
        ? doc.createElement('button')
        : tag === 'span'
          ? doc.createElement('span')
          : tag === 'input'
            ? doc.createElement('input')
            : tag === 'strong'
              ? doc.createElement('strong')
              : tag === 'code'
                ? doc.createElement('code')
                : doc.createElement('div');
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    if (inst) el.dataset.psbInstance = inst;
    return el;
  };

  const toHex = (r, g, b) =>
    `#${[r, g, b]
      .map((v) =>
        Math.max(0, Math.min(255, Math.round(v)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
      .toUpperCase()}`;

  const FALLBACK_SWATCHES = [
    { label: tr('深影基底', '深影基底', 'Deep Shadow', '最暗部'), hex: '#26292E' },
    { label: tr('暗调过渡', '暗調過渡', 'Low Midtone', '暗部階調'), hex: '#4B525C' },
    { label: tr('中性灰域', '中性灰域', 'Midtone Field', '中間グレー'), hex: '#7C7A72' },
    { label: tr('暖调亮部', '暖調亮部', 'High Midtone', '明部暖色調'), hex: '#B3A28B' },
    { label: tr('高光微芒', '高光微芒', 'Highlight', 'ハイライト'), hex: '#DFD8CC' },
  ];

  const extractSwatches = () => {
    if (!img || !img.complete || !(img.naturalWidth > 0 && img.naturalHeight > 0)) {
      return null;
    }
    try {
      const size = 16;
      const canvas = doc.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(img, 0, 0, size, size);
      const data = ctx.getImageData(0, 0, size, size).data;
      const pixels = [];
      for (let i = 0; i < data.length; i += 4) {
        const a = data[i + 3];
        if (a < 16) continue;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        pixels.push({ r, g, b, lum });
      }
      if (pixels.length < 5) return null;
      pixels.sort((a, b) => a.lum - b.lum);
      const names = [
        { label: tr('Zone I · 极暗', 'Zone I · 極暗', 'Zone I · Deep', 'Zone I · 最暗部') },
        { label: tr('Zone II · 暗部', 'Zone II · 暗部', 'Zone II · Shadow', 'Zone II · シャドウ') },
        { label: tr('Zone III · 中灰', 'Zone III · 中灰', 'Zone III · Mid', 'Zone III · 中間調') },
        { label: tr('Zone IV · 亮部', 'Zone IV · 亮部', 'Zone IV · Light', 'Zone IV · 明部') },
        { label: tr('Zone V · 高光', 'Zone V · 高光', 'Zone V · Peak', 'Zone V · ハイライト') },
      ];
      const out = [];
      for (let k = 0; k < 5; k += 1) {
        const start = Math.floor((k * pixels.length) / 5);
        const end = Math.max(start + 1, Math.floor(((k + 1) * pixels.length) / 5));
        let sr = 0;
        let sg = 0;
        let sb = 0;
        let count = 0;
        for (let p = start; p < end; p += 1) {
          sr += pixels[p].r;
          sg += pixels[p].g;
          sb += pixels[p].b;
          count += 1;
        }
        out.push({
          ...names[k],
          hex: toHex(sr / count, sg / count, sb / count),
        });
      }
      return out;
    } catch {
      return null;
    }
  };

  let swatches = extractSwatches() || FALLBACK_SWATCHES;
  let activeIdx = -1;

  const glow = mk('div', 'se-ssw-glow');
  glow.setAttribute('aria-hidden', 'true');
  stage.insertBefore(glow, stage.firstChild);

  const deck = mk('div', 'se-ssw-deck');
  const deckHead = mk('div', 'se-ssw-deck-head');
  const deckKicker = mk(
    'span',
    'se-ssw-deck-kicker',
    tr(
      '五阶影调色票（点选浸染舞台微光）',
      '五階影調色票（點選浸染舞台微光）',
      '5 TONAL SWATCHES (CLICK TO TINT STAGE)',
      '5階調スウォッチ（クリックでステージ光調整）',
    ),
  );
  const resetBtn = mk(
    'button',
    'se-ssw-reset is-active',
    tr('恢复中性', '恢復中性', 'Neutral', 'ニュートラル'),
  );
  resetBtn.type = 'button';
  resetBtn.setAttribute('aria-pressed', 'true');
  deckHead.append(deckKicker, resetBtn);

  const row = mk('div', 'se-ssw-row');
  row.setAttribute('role', 'group');
  row.setAttribute(
    'aria-label',
    tr('影调色票选择器', '影調色票選擇器', 'Tonal color swatches', '階調スウォッチ選択'),
  );

  const cardEls = swatches.map((sw, idx) => {
    const btn = mk('button', 'se-ssw-card');
    btn.type = 'button';
    btn.dataset.sswIdx = String(idx);
    btn.setAttribute('aria-pressed', 'false');

    const chip = mk('span', 'se-ssw-chip');
    chip.setAttribute('aria-hidden', 'true');
    chip.style.backgroundColor = sw.hex;

    const meta = mk('span', 'se-ssw-meta');
    const title = mk('strong', 'se-ssw-name', sw.label);
    const code = mk('code', 'se-ssw-hex', sw.hex);
    meta.append(title, code);

    btn.append(chip, meta);
    row.append(btn);
    return { btn, chip, title, code };
  });

  deck.append(deckHead, row);

  if (zonesBar && zonesBar.parentNode === fig) {
    fig.insertBefore(deck, zonesBar.nextSibling);
  } else {
    fig.append(deck);
  }

  const applyTint = (idx) => {
    activeIdx = idx;
    const sw = idx >= 0 ? swatches[idx] : null;
    if (sw) {
      stage.style.setProperty('--se-sw-tint', sw.hex);
      if (inst) stage.style.setProperty(`--${inst}-se-sw-tint`, sw.hex);
      stage.classList.add('has-tint');
    } else {
      stage.style.setProperty('--se-sw-tint', 'transparent');
      if (inst) stage.style.setProperty(`--${inst}-se-sw-tint`, 'transparent');
      stage.classList.remove('has-tint');
    }
    for (let i = 0; i < cardEls.length; i += 1) {
      cardEls[i].btn.classList.toggle('is-active', i === idx);
      cardEls[i].btn.setAttribute('aria-pressed', i === idx ? 'true' : 'false');
    }
    resetBtn.classList.toggle('is-active', idx < 0);
    resetBtn.setAttribute('aria-pressed', idx < 0 ? 'true' : 'false');
  };

  for (let i = 0; i < cardEls.length; i += 1) {
    cardEls[i].btn.addEventListener(
      'click',
      (e) => {
        const idx = Number(e.currentTarget.dataset.sswIdx);
        applyTint(activeIdx === idx ? -1 : idx);
      },
      { signal },
    );
  }

  resetBtn.addEventListener('click', () => applyTint(-1), { signal });

  img?.addEventListener(
    'load',
    () => {
      const next = extractSwatches();
      if (!next) return;
      swatches = next;
      for (let i = 0; i < cardEls.length; i += 1) {
        const sw = swatches[i];
        cardEls[i].chip.style.backgroundColor = sw.hex;
        cardEls[i].title.textContent = sw.label;
        cardEls[i].code.textContent = sw.hex;
      }
      if (activeIdx >= 0) applyTint(activeIdx);
    },
    { once: true, signal },
  );

  const cleanup = () => {
    stage.classList.remove('has-tint');
    stage.style.removeProperty('--se-sw-tint');
    if (inst) stage.style.removeProperty(`--${inst}-se-sw-tint`);
    glow.remove();
    deck.remove();
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
