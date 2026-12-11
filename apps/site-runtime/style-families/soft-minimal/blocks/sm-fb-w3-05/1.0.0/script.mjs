export function init({ root, signal, reducedMotion }) {
  const blockRoot = root.querySelector('[data-psb-root]');
  const inst =
    blockRoot?.getAttribute('data-psb-root') ||
    root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') ||
    '';
  const tag = (el) => {
    if (inst && el && el.setAttribute) el.setAttribute('data-psb-instance', inst);
    return el;
  };
  const reading = root.querySelector('.sm-fb35-reading');
  const figs = [...root.querySelectorAll('.sm-fb35-fig')];
  if (!blockRoot || !reading) return () => {};

  const doc = root.ownerDocument;
  const pad2 = (n) => String(n).padStart(2, '0');
  const controls = tag(doc.createElement('div'));
  controls.className = 'sm-fb35-controls';

  let clearMist = false;
  const mistBtn = tag(doc.createElement('button'));
  mistBtn.type = 'button';
  mistBtn.className = 'sm-fb35-btn';
  mistBtn.setAttribute('aria-pressed', 'false');
  mistBtn.textContent = 'Clear Mist';
  mistBtn.addEventListener(
    'click',
    () => {
      clearMist = !clearMist;
      blockRoot.classList.toggle('is-clear-mist', clearMist);
      mistBtn.classList.toggle('is-active', clearMist);
      mistBtn.setAttribute('aria-pressed', clearMist ? 'true' : 'false');
      mistBtn.textContent = clearMist ? 'Restore Mist' : 'Clear Mist';
    },
    { signal },
  );
  controls.appendChild(mistBtn);

  const pills = [];
  if (figs.length > 1) {
    figs.forEach((fig, i) => {
      const btn = tag(doc.createElement('button'));
      btn.type = 'button';
      btn.className = 'sm-fb35-btn';
      btn.textContent = pad2(i + 1);
      if (i === 0) btn.classList.add('is-active');
      btn.addEventListener(
        'click',
        () => {
          figs.forEach((f, j) => f.classList.toggle('is-active', j === i));
          pills.forEach((p, j) => p.classList.toggle('is-active', j === i));
          fig.scrollIntoView({
            behavior: reducedMotion ? 'auto' : 'smooth',
            block: 'center',
          });
        },
        { signal },
      );
      controls.appendChild(btn);
      pills.push(btn);
    });
  }

  reading.appendChild(controls);

  return () => {
    controls.remove();
    blockRoot.classList.remove('is-clear-mist');
    figs.forEach((f) => f.classList.remove('is-active'));
  };
}
