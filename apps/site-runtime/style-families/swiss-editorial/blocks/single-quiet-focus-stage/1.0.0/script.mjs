export function init({ root, params, signal }) {
  const host = root.querySelector('.se-single-quiet');
  const stage = root.querySelector('.se-sqf-stage');
  const fig = root.querySelector('.se-sqf-fig');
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

  let mode =
    (params?.focusMode || host.dataset.psbParamFocusmode) === 'spotlight' ? 'spotlight' : 'gallery';

  const vignette = mk('div', 'se-sqf-vignette');
  vignette.setAttribute('aria-hidden', 'true');
  stage.insertBefore(vignette, stage.firstChild);

  const bar = mk('div', 'se-sqf-bar');
  const kicker = mk('span', 'se-kicker se-sqf-kicker', 'QUIET STAGE');
  const toggle = mk('div', 'se-sqf-toggle');
  toggle.setAttribute('role', 'group');
  toggle.setAttribute('aria-label', isZh ? '切换观展光场' : 'Toggle viewing lighting');

  const btnGallery = mk('button', 'se-sqf-btn', isZh ? '展厅漫观' : 'Gallery View');
  btnGallery.type = 'button';
  btnGallery.dataset.sqfMode = 'gallery';

  const btnSpot = mk('button', 'se-sqf-btn', isZh ? '暗房聚光' : 'Darkroom Focus');
  btnSpot.type = 'button';
  btnSpot.dataset.sqfMode = 'spotlight';

  toggle.append(btnGallery, btnSpot);
  bar.append(kicker, toggle);
  stage.insertBefore(bar, fig);

  const applyMode = (next) => {
    mode = next === 'spotlight' ? 'spotlight' : 'gallery';
    host.dataset.psbParamFocusmode = mode;
    btnGallery.classList.toggle('is-active', mode === 'gallery');
    btnGallery.setAttribute('aria-pressed', mode === 'gallery' ? 'true' : 'false');
    btnSpot.classList.toggle('is-active', mode === 'spotlight');
    btnSpot.setAttribute('aria-pressed', mode === 'spotlight' ? 'true' : 'false');
  };

  btnGallery.addEventListener('click', () => applyMode('gallery'), { signal });
  btnSpot.addEventListener('click', () => applyMode('spotlight'), { signal });
  applyMode(mode);

  const cleanup = () => {
    vignette.remove();
    bar.remove();
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
