export function init({ root, signal, reducedMotion }) {
  const host = root.querySelector('.se-hero-toc') || root;
  const stage = host.querySelector('.se-toc-stage');
  const plates = [...host.querySelectorAll('.se-toc-plate')];
  const links = [...host.querySelectorAll('.se-toc-link')];
  const rows = [...host.querySelectorAll('.se-toc-row')];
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

  const ctrl = document.createElement('div');
  ctrl.className = 'se-toc-ctrl';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'se-toc-btn';
  prevBtn.setAttribute('aria-label', tr('上一帧', '上一幀', 'Previous frame', '前のフレーム'));
  prevBtn.textContent = '‹';

  const countEl = document.createElement('span');
  countEl.className = 'se-counter se-toc-count';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'se-toc-btn';
  nextBtn.textContent = tr('换一帧 ↻', '換一幀 ↻', 'Next frame ↻', '次のフレーム ↻');

  ctrl.append(prevBtn, countEl, nextBtn);
  stamp(ctrl);
  stage.append(ctrl);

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
    countEl.textContent = `${String(norm + 1).padStart(2, '0')} / ${String(plates.length).padStart(2, '0')}`;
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

  prevBtn.addEventListener('click', () => activate(active - 1), { signal });
  nextBtn.addEventListener('click', () => activate(active + 1), { signal });
}
