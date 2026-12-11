export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-poster-index') || root;
  const stage = host.querySelector('.se-hpi-stage');
  const plates = [...host.querySelectorAll('.se-hpi-plate')];
  const links = [...host.querySelectorAll('.se-hpi-link')];
  const rows = [...host.querySelectorAll('.se-hpi-row')];
  if (!stage || plates.length <= 1) return;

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

  const switcher = document.createElement('div');
  switcher.className = 'se-hpi-switcher';
  switcher.setAttribute('role', 'tablist');
  switcher.setAttribute(
    'aria-label',
    tr('切换海报展画', '切換海報展畫', 'Switch poster plate', 'ポスター作品を切り替え'),
  );

  const tabs = plates.map((plate, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'se-hpi-tab';
    btn.setAttribute('role', 'tab');
    btn.textContent =
      plate.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
    btn.addEventListener('click', () => activate(idx), { signal });
    switcher.append(btn);
    return btn;
  });

  stamp(switcher);
  stage.append(switcher);

  let active = 0;
  const activate = (next) => {
    const norm = ((next % plates.length) + plates.length) % plates.length;
    active = norm;
    plates.forEach((plate, idx) => {
      plate.classList.toggle('is-active', idx === norm);
      plate.setAttribute('aria-hidden', idx === norm ? 'false' : 'true');
    });
    rows.forEach((row, idx) => {
      row.classList.toggle('is-active', idx % plates.length === norm);
    });
    tabs.forEach((tab, idx) => {
      const on = idx === norm;
      tab.setAttribute('aria-selected', on ? 'true' : 'false');
      tab.setAttribute('aria-pressed', on ? 'true' : 'false');
      tab.setAttribute('data-pressed', on ? 'true' : 'false');
    });
  };

  activate(0);

  links.forEach((link, idx) => {
    link.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType !== 'touch') activate(idx);
      },
      { signal },
    );
    link.addEventListener('focus', () => activate(idx), { signal });
  });

  switcher.addEventListener(
    'keydown',
    (e) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const next =
        (((active + (e.key === 'ArrowRight' ? 1 : -1)) % plates.length) + plates.length) %
        plates.length;
      activate(next);
      tabs[next]?.focus({ preventScroll: true });
    },
    { signal },
  );
}
