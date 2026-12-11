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

  host.classList.add('se-js-active');
  if (reducedMotion) host.dataset.reducedMotion = 'true';

  const ctrl = document.createElement('div');
  ctrl.className = 'se-toc-ctrl';

  const prevBtn = document.createElement('button');
  prevBtn.type = 'button';
  prevBtn.className = 'se-toc-btn';
  prevBtn.setAttribute('aria-label', '上一帧');
  prevBtn.textContent = '‹';

  const countEl = document.createElement('span');
  countEl.className = 'se-counter se-toc-count';

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'se-toc-btn';
  nextBtn.textContent = '换一帧 ↻';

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
