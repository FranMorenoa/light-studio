export function init({ root, signal }) {
  const host = root.querySelector('.se-single-swatches');
  const stage = root.querySelector('.se-ssw-stage');
  const fig = root.querySelector('.se-ssw-fig');
  const img = root.querySelector('.se-ssw-frame img');
  const zonesBar = root.querySelector('.se-ssw-zones');
  if (!host || !stage || !fig) return;

  const doc = root.ownerDocument;
  const isZh = !(doc.documentElement?.lang || 'zh').toLowerCase().startsWith('en');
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
    { nameZh: '深影基底', nameEn: 'Deep Shadow', hex: '#26292E' },
    { nameZh: '暗调过渡', nameEn: 'Low Midtone', hex: '#4B525C' },
    { nameZh: '中性灰域', nameEn: 'Midtone Field', hex: '#7C7A72' },
    { nameZh: '暖调亮部', nameEn: 'High Midtone', hex: '#B3A28B' },
    { nameZh: '高光微芒', nameEn: 'Highlight', hex: '#DFD8CC' },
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
        { nameZh: 'Zone I · 极暗', nameEn: 'Zone I · Deep' },
        { nameZh: 'Zone II · 暗部', nameEn: 'Zone II · Shadow' },
        { nameZh: 'Zone III · 中灰', nameEn: 'Zone III · Mid' },
        { nameZh: 'Zone IV · 亮部', nameEn: 'Zone IV · Light' },
        { nameZh: 'Zone V · 高光', nameEn: 'Zone V · Peak' },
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
    isZh ? '五阶影调色票（点选浸染舞台微光）' : '5 TONAL SWATCHES (CLICK TO TINT STAGE)',
  );
  const resetBtn = mk('button', 'se-ssw-reset is-active', isZh ? '恢复中性' : 'Neutral');
  resetBtn.type = 'button';
  resetBtn.setAttribute('aria-pressed', 'true');
  deckHead.append(deckKicker, resetBtn);

  const row = mk('div', 'se-ssw-row');
  row.setAttribute('role', 'group');
  row.setAttribute('aria-label', isZh ? '影调色票选择器' : 'Tonal color swatches');

  const cardEls = swatches.map((sw, idx) => {
    const btn = mk('button', 'se-ssw-card');
    btn.type = 'button';
    btn.dataset.sswIdx = String(idx);
    btn.setAttribute('aria-pressed', 'false');

    const chip = mk('span', 'se-ssw-chip');
    chip.setAttribute('aria-hidden', 'true');
    chip.style.backgroundColor = sw.hex;

    const meta = mk('span', 'se-ssw-meta');
    const title = mk('strong', 'se-ssw-name', isZh ? sw.nameZh : sw.nameEn);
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
        cardEls[i].title.textContent = isZh ? sw.nameZh : sw.nameEn;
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
