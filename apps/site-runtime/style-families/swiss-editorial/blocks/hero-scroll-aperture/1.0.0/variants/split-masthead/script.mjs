const LABELS = {
  'zh-CN': { navLabel: '切换代表作展幕', fallbackWork: '代表作' },
  'zh-TW': { navLabel: '切換代表作展幕', fallbackWork: '代表作' },
  en: { navLabel: 'Switch showcase plate', fallbackWork: 'Plate' },
  ja: { navLabel: '代表作ステージを切替', fallbackWork: '作品' },
};

function pickLocale() {
  const lang = (document.documentElement?.lang || 'zh-CN').toLowerCase();
  if (lang.startsWith('ja')) return 'ja';
  if (lang.includes('tw') || lang.includes('hant') || lang.includes('hk')) return 'zh-TW';
  if (lang.startsWith('zh')) return 'zh-CN';
  return 'en';
}

export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-ap-split') || root;
  const navSlot = host.querySelector('.se-ap-navslot');
  const plates = [...host.querySelectorAll('.se-ap-plate')];
  if (plates.length === 0) return;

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

  let activeIdx = 0;
  const buttons = [];

  const activate = (rawIdx) => {
    const count = plates.length;
    activeIdx = ((rawIdx % count) + count) % count;
    plates.forEach((plate, idx) => {
      const on = idx === activeIdx;
      plate.setAttribute('data-active', on ? 'true' : 'false');
      plate.setAttribute('aria-hidden', on ? 'false' : 'true');
    });
    buttons.forEach((btn, idx) => {
      const on = idx === activeIdx;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.setAttribute('data-selected', on ? 'true' : 'false');
    });
  };

  if (navSlot && plates.length > 1) {
    const tablist = document.createElement('div');
    tablist.className = 'se-ap-tablist';
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute('aria-label', t.navLabel);

    plates.forEach((plate, idx) => {
      const counter =
        plate.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
      const title =
        plate.getAttribute('data-title')?.trim() ||
        plate.querySelector('.se-caption')?.textContent?.trim() ||
        `${t.fallbackWork} ${String(idx + 1).padStart(2, '0')}`;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'se-ap-tab';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
      btn.setAttribute('data-selected', idx === 0 ? 'true' : 'false');

      const numSpan = document.createElement('span');
      numSpan.className = 'se-ap-tab-num';
      numSpan.textContent = counter;

      const labelSpan = document.createElement('span');
      labelSpan.className = 'se-ap-tab-label';
      labelSpan.textContent = title;

      btn.append(numSpan, labelSpan);
      btn.addEventListener('click', () => activate(idx), { signal });
      btn.addEventListener(
        'keydown',
        (e) => {
          if (
            e.key !== 'ArrowUp' &&
            e.key !== 'ArrowDown' &&
            e.key !== 'ArrowLeft' &&
            e.key !== 'ArrowRight'
          ) {
            return;
          }
          e.preventDefault();
          const delta = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : -1;
          const next = (((activeIdx + delta) % plates.length) + plates.length) % plates.length;
          activate(next);
          buttons[next]?.focus({ preventScroll: true });
        },
        { signal },
      );

      tablist.append(btn);
      buttons.push(btn);
    });

    stamp(tablist);
    navSlot.append(tablist);
  }

  activate(0);
}
