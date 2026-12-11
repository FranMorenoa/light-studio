export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-atelier') || root;
  const copy = host.querySelector('.se-av-copy');
  const curtain = host.querySelector('.se-av-curtain');
  const plates = [...host.querySelectorAll('.se-av-strip')];
  if (!copy || !curtain || plates.length <= 1) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stamp = (el) => {
    if (!inst || !el) return el;
    el.setAttribute('data-psb-instance', inst);
    for (const child of el.querySelectorAll('*')) {
      child.setAttribute('data-psb-instance', inst);
    }
    return el;
  };
  const loc = (() => {
    const docLang = ((root.ownerDocument || document)?.documentElement?.lang || '').toLowerCase();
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

  host.classList.add('se-js-active');
  if (reducedMotion) host.dataset.reducedMotion = 'true';

  const nav = document.createElement('div');
  nav.className = 'se-av-chapters';
  nav.setAttribute('role', 'tablist');
  nav.setAttribute('aria-label', tr('切换画幅', '切換畫幅', 'Switch plate', '作品を切り替え'));

  const buttons = plates.map((plate, idx) => {
    const counter =
      plate.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
    const caption =
      plate.querySelector('.se-caption')?.textContent?.trim() ||
      tr(`作品 ${idx + 1}`, `作品 ${idx + 1}`, `Plate ${idx + 1}`, `作品 ${idx + 1}`);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'se-av-ch';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', idx === 0 ? 'true' : 'false');
    btn.setAttribute('aria-pressed', idx === 0 ? 'true' : 'false');
    btn.setAttribute('data-pressed', idx === 0 ? 'true' : 'false');

    const numSpan = document.createElement('span');
    numSpan.className = 'se-av-chnum';
    numSpan.textContent = counter;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'se-av-chname';
    nameSpan.textContent = caption;

    btn.append(numSpan, nameSpan);
    nav.append(btn);
    return btn;
  });

  stamp(nav);
  copy.append(nav);

  let active = 0;
  const activate = (next) => {
    const norm = ((next % plates.length) + plates.length) % plates.length;
    active = norm;
    plates.forEach((plate, idx) => {
      plate.classList.toggle('is-active', idx === norm);
      plate.setAttribute('aria-hidden', idx === norm ? 'false' : 'true');
    });
    buttons.forEach((btn, idx) => {
      const on = idx === norm;
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.setAttribute('data-pressed', on ? 'true' : 'false');
    });
  };

  activate(0);

  buttons.forEach((btn, idx) => {
    btn.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType !== 'touch') activate(idx);
      },
      { signal },
    );
    btn.addEventListener('click', () => activate(idx), { signal });
    btn.addEventListener(
      'keydown',
      (e) => {
        if (
          e.key !== 'ArrowLeft' &&
          e.key !== 'ArrowRight' &&
          e.key !== 'ArrowUp' &&
          e.key !== 'ArrowDown'
        )
          return;
        e.preventDefault();
        const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1;
        const target = (((active + delta) % plates.length) + plates.length) % plates.length;
        activate(target);
        buttons[target]?.focus({ preventScroll: true });
      },
      { signal },
    );
  });
}
