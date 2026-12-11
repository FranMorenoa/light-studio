const LABELS = {
  'zh-CN': { prev: '← 上一组', next: '下一组 →', aria: '双联展台翻页' },
  'zh-TW': { prev: '← 上一組', next: '下一組 →', aria: '雙聯展台翻頁' },
  en: { prev: '← Prev', next: 'Next →', aria: 'Diptych pair pagination' },
  ja: { prev: '← 前へ', next: '次へ →', aria: '二連展示ページ切替' },
};

function pickLocale() {
  const lang = (document.documentElement?.lang || 'zh-CN').toLowerCase();
  if (lang.startsWith('ja')) return 'ja';
  if (lang.includes('tw') || lang.includes('hant') || lang.includes('hk')) return 'zh-TW';
  if (lang.startsWith('zh')) return 'zh-CN';
  return 'en';
}

export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-av-diptych') || root;
  const inner = host.querySelector('.se-avd-inner');
  const plinth = host.querySelector('.se-avd-plinth');
  const plates = [...host.querySelectorAll('.se-avd-plate')];
  if (!inner || !plinth || plates.length === 0) return;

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

  const pairs = [];
  for (let i = 0; i < plates.length; i += 2) {
    pairs.push(plates.slice(i, i + 2));
  }

  let pairIdx = 0;
  let readout = null;

  const syncPair = () => {
    const activePair = pairs[pairIdx] || [];
    const activeSet = new Set(activePair);
    plates.forEach((plate) => {
      const visible = activeSet.has(plate);
      plate.hidden = !visible;
      plate.setAttribute('aria-hidden', visible ? 'false' : 'true');
    });
    plinth.setAttribute('data-pair-count', String(activePair.length));
    if (readout) {
      const start = String(pairIdx * 2 + 1).padStart(2, '0');
      const end = String(pairIdx * 2 + activePair.length).padStart(2, '0');
      const total = String(plates.length).padStart(2, '0');
      readout.textContent =
        activePair.length > 1 ? `${start}–${end} / ${total}` : `${start} / ${total}`;
    }
  };

  const go = (delta) => {
    if (pairs.length <= 1) return;
    pairIdx = (((pairIdx + delta) % pairs.length) + pairs.length) % pairs.length;
    syncPair();
  };

  if (pairs.length > 1) {
    const pager = document.createElement('div');
    pager.className = 'se-avd-pager';
    pager.setAttribute('role', 'group');
    pager.setAttribute('aria-label', t.aria);

    readout = document.createElement('span');
    readout.className = 'se-meta';
    readout.setAttribute('aria-live', 'polite');

    const ctrls = document.createElement('div');
    ctrls.className = 'se-avd-ctrls';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'se-avd-btn';
    prevBtn.textContent = t.prev;

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'se-avd-btn';
    nextBtn.textContent = t.next;

    prevBtn.addEventListener('click', () => go(-1), { signal });
    nextBtn.addEventListener('click', () => go(1), { signal });
    pager.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          go(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          go(1);
        }
      },
      { signal },
    );

    ctrls.append(prevBtn, nextBtn);
    pager.append(readout, ctrls);
    stamp(pager);
    inner.append(pager);
  }

  syncPair();
}
