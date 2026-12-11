export function init({ root, signal }) {
  const host = root.querySelector('.se-wf-accordion-strip');
  const origBand = root.querySelector('.se-was-band');
  if (!host || !origBand) return;

  const blades = Array.from(origBand.querySelectorAll('.se-was-blade'));
  if (!blades.length) return;

  const doc = root.ownerDocument;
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

  const pad2 = (n) => String(n).padStart(2, '0');
  const CHUNK_SIZE = 6;
  const bandsList = mk('div', 'se-was-list');
  const totalBands = Math.ceil(blades.length / CHUNK_SIZE);
  const createdBands = [];

  for (let b = 0; b < totalBands; b += 1) {
    const start = b * CHUNK_SIZE;
    const slice = blades.slice(start, start + CHUNK_SIZE);
    const wrap = mk('div', 'se-was-band-wrap');
    if (totalBands > 1) {
      const head = mk('div', 'se-was-band-head');
      head.append(
        mk('span', 'se-was-band-no', `${pad2(b + 1)} / ${pad2(totalBands)}`),
        mk('span', 'se-was-band-range', `${pad2(start + 1)}–${pad2(start + slice.length)}`),
      );
      wrap.append(head);
    }
    const strip = mk('div', 'se-was-band');
    for (let i = 0; i < slice.length; i += 1) {
      strip.append(slice[i]);
    }
    wrap.append(strip);
    bandsList.append(wrap);
    createdBands.push(strip);
  }

  host.replaceChild(bandsList, origBand);
  host.dataset.wasEnhanced = 'true';

  const setActiveInBand = (strip, targetBlade) => {
    const siblings = strip.querySelectorAll('.se-was-blade');
    const wasActive = targetBlade.classList.contains('is-active');
    for (let i = 0; i < siblings.length; i += 1) {
      siblings[i].classList.remove('is-active');
      siblings[i].removeAttribute('aria-current');
    }
    if (!wasActive) {
      targetBlade.classList.add('is-active');
      targetBlade.setAttribute('aria-current', 'true');
    }
  };

  for (let b = 0; b < createdBands.length; b += 1) {
    const strip = createdBands[b];
    const items = Array.from(strip.querySelectorAll('.se-was-blade'));

    strip.addEventListener(
      'click',
      (e) => {
        const blade = e.target?.closest?.('.se-was-blade');
        if (!blade) return;
        setActiveInBand(strip, blade);
      },
      { signal },
    );

    strip.addEventListener(
      'keydown',
      (e) => {
        const blade = e.target?.closest?.('.se-was-blade');
        if (!blade) return;
        const idx = items.indexOf(blade);
        if (idx < 0) return;
        if (e.key === 'ArrowRight' && idx + 1 < items.length) {
          e.preventDefault();
          items[idx + 1].focus();
          setActiveInBand(strip, items[idx + 1]);
        } else if (e.key === 'ArrowLeft' && idx - 1 >= 0) {
          e.preventDefault();
          items[idx - 1].focus();
          setActiveInBand(strip, items[idx - 1]);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setActiveInBand(strip, blade);
        }
      },
      { signal },
    );
  }

  const cleanup = () => {
    const frag = doc.createDocumentFragment();
    for (let i = 0; i < blades.length; i += 1) {
      blades[i].classList.remove('is-active');
      blades[i].removeAttribute('aria-current');
      frag.append(blades[i]);
    }
    origBand.replaceChildren(frag);
    delete host.dataset.wasEnhanced;
    if (bandsList.parentNode === host) {
      host.replaceChild(origBand, bandsList);
    }
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
