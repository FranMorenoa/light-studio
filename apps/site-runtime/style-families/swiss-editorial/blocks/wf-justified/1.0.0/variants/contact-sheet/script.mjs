const LABELS = {
  'zh-CN': { viewer: '印样灯箱检视', prev: '上一幅', next: '下一幅', close: '关闭' },
  'zh-TW': { viewer: '印樣燈箱檢視', prev: '上一幅', next: '下一幅', close: '關閉' },
  en: { viewer: 'Contact sheet viewer', prev: 'Previous', next: 'Next', close: 'Close' },
  ja: { viewer: 'コンタクトシート拡大表示', prev: '前へ', next: '次へ', close: '閉じる' },
};

function pickLocale() {
  const lang = (document.documentElement?.lang || 'zh-CN').toLowerCase();
  if (lang.startsWith('ja')) return 'ja';
  if (lang.includes('tw') || lang.includes('hant') || lang.includes('hk')) return 'zh-TW';
  if (lang.startsWith('zh')) return 'zh-CN';
  return 'en';
}

function bestImageUrl(img) {
  const srcset = img?.getAttribute('srcset') || '';
  let best = img?.currentSrc || img?.getAttribute('src') || '';
  let bestW = 0;
  for (const part of srcset.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    const width = parseInt(tokens[1] || '0', 10);
    if (url && width > bestW) {
      bestW = width;
      best = url;
    }
  }
  return best;
}

export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-wf-contact') || root;
  const cards = [...host.querySelectorAll('.se-cs-card')];
  if (cards.length === 0) return;

  const t = LABELS[pickLocale()];
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };

  host.setAttribute('data-enhanced', 'true');
  if (reducedMotion) host.setAttribute('data-reduced-motion', 'true');

  const items = cards.map((card, idx) => {
    const img = card.querySelector('img');
    return {
      src: img?.getAttribute('src') || '',
      hiSrc: () => bestImageUrl(img),
      alt: img?.getAttribute('alt') || '',
      counter:
        card.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0'),
      caption: card.querySelector('.se-caption')?.textContent?.trim() || '',
      exif: card.querySelector('.se-exif')?.textContent?.trim() || '',
      trigger: card.querySelector('.se-cs-trigger'),
    };
  });

  let dlg = null;
  let lbImg = null;
  let lbCount = null;
  let lbCap = null;
  let lbExif = null;
  let cur = 0;

  const renderDialog = (rawIdx) => {
    if (!dlg || items.length === 0) return;
    cur = ((rawIdx % items.length) + items.length) % items.length;
    const item = items[cur];
    if (lbImg) {
      lbImg.setAttribute('src', item.hiSrc() || item.src);
      lbImg.setAttribute('alt', item.alt);
    }
    if (lbCount) {
      lbCount.textContent = `${String(cur + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    }
    if (lbCap) {
      lbCap.textContent = item.caption;
      lbCap.hidden = !item.caption;
    }
    if (lbExif) {
      lbExif.textContent = item.exif;
      lbExif.hidden = !item.exif;
    }
  };

  const closeDialog = () => {
    if (!dlg) return;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
  };

  const ensureDialog = () => {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.className = 'se-lb-dialog';
    dlg.setAttribute('aria-label', t.viewer);

    const head = document.createElement('div');
    head.className = 'se-lb-head';
    lbCount = document.createElement('span');
    lbCount.className = 'se-meta';

    const actions = document.createElement('div');
    actions.className = 'se-lb-actions';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'se-lb-btn';
    prevBtn.textContent = '←';
    prevBtn.setAttribute('aria-label', t.prev);

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'se-lb-btn';
    nextBtn.textContent = '→';
    nextBtn.setAttribute('aria-label', t.next);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'se-lb-btn';
    closeBtn.textContent = '×';
    closeBtn.setAttribute('aria-label', t.close);

    actions.append(prevBtn, nextBtn, closeBtn);
    head.append(lbCount, actions);

    const stage = document.createElement('div');
    stage.className = 'se-lb-stage';
    lbImg = document.createElement('img');
    lbImg.className = 'se-lb-img';
    lbImg.decoding = 'async';
    stage.append(lbImg);

    const foot = document.createElement('div');
    foot.className = 'se-lb-foot';
    lbCap = document.createElement('span');
    lbCap.className = 'se-caption';
    lbExif = document.createElement('span');
    lbExif.className = 'se-exif';
    foot.append(lbCap, lbExif);

    dlg.append(head, stage, foot);
    stamp(dlg);
    host.append(dlg);

    prevBtn.addEventListener('click', () => renderDialog(cur - 1), { signal });
    nextBtn.addEventListener('click', () => renderDialog(cur + 1), { signal });
    closeBtn.addEventListener('click', closeDialog, { signal });
    dlg.addEventListener(
      'click',
      (e) => {
        if (e.target === dlg) closeDialog();
      },
      { signal },
    );
    dlg.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          renderDialog(cur - 1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          renderDialog(cur + 1);
        }
      },
      { signal },
    );

    return dlg;
  };

  items.forEach((item, idx) => {
    item.trigger?.addEventListener(
      'click',
      () => {
        ensureDialog();
        renderDialog(idx);
        if (typeof dlg.showModal === 'function') {
          if (!dlg.open) dlg.showModal();
        } else {
          dlg.setAttribute('open', '');
        }
      },
      { signal },
    );
  });

  signal.addEventListener(
    'abort',
    () => {
      closeDialog();
      if (dlg && dlg.parentNode) dlg.parentNode.removeChild(dlg);
      dlg = null;
    },
    { once: true },
  );
}
