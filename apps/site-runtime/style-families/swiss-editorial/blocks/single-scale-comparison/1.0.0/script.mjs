export function init({ root, params, signal }) {
  const host = root.querySelector('.se-single-scale');
  const wall = root.querySelector('.se-ssc-wall');
  const fig = root.querySelector('.se-ssc-fig');
  const ruler = root.querySelector('.se-ssc-ruler');
  const img = root.querySelector('.se-ssc-mat img');
  if (!host || !wall || !fig) return;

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

  const SCALES = [
    {
      id: '40x60',
      label: '40 × 60 cm',
      nameZh: '书房案头尺度',
      nameEn: 'Intimate Study',
      landW: 60,
      landH: 40,
      portW: 40,
      portH: 60,
    },
    {
      id: '80x120',
      label: '80 × 120 cm',
      nameZh: '画廊标准展幅',
      nameEn: 'Gallery Standard',
      landW: 120,
      landH: 80,
      portW: 80,
      portH: 120,
    },
    {
      id: '120x180',
      label: '120 × 180 cm',
      nameZh: '美术馆巨幅收藏',
      nameEn: 'Museum Monumental',
      landW: 180,
      landH: 120,
      portW: 120,
      portH: 180,
    },
  ];

  const isPortrait = () => {
    const w = img?.naturalWidth || Number(img?.getAttribute('width')) || 0;
    const h = img?.naturalHeight || Number(img?.getAttribute('height')) || 0;
    return h > w && w > 0;
  };

  let activeId =
    SCALES.find((s) => s.id === (params?.printSize || host.dataset.psbParamPrintsize))?.id ||
    '80x120';

  const datum = mk('div', 'se-ssc-datum');
  datum.setAttribute('aria-hidden', 'true');
  datum.append(mk('span', '', isZh ? '视平线基准 152 cm' : 'EYE-LEVEL DATUM 152 CM'));
  wall.insertBefore(datum, wall.firstChild);

  const bar = mk('div', 'se-ssc-bar');
  const specEl = mk('span', 'se-ssc-spec');
  const group = mk('div', 'se-ssc-btns');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', isZh ? '实体输出尺寸切换' : 'Switch physical print scale');

  const btns = SCALES.map((s) => {
    const btn = mk('button', `se-ssc-btn${s.id === activeId ? ' is-active' : ''}`, s.label);
    btn.type = 'button';
    btn.dataset.sscSize = s.id;
    btn.setAttribute('aria-pressed', s.id === activeId ? 'true' : 'false');
    group.append(btn);
    return btn;
  });

  bar.append(specEl, group);
  wall.insertBefore(bar, fig);

  const applyScale = (nextId) => {
    const scale = SCALES.find((s) => s.id === nextId) || SCALES[1];
    activeId = scale.id;
    host.dataset.psbParamPrintsize = scale.id;
    const port = isPortrait();
    host.dataset.sscOrient = port ? 'portrait' : 'landscape';

    const wCm = port ? scale.portW : scale.landW;
    const hCm = port ? scale.portH : scale.landH;
    const orientText = port ? (isZh ? '竖幅' : 'Vertical') : isZh ? '横幅' : 'Horizontal';
    const scaleName = isZh ? scale.nameZh : scale.nameEn;
    specEl.textContent = `${scaleName} · ${wCm} × ${hCm} cm (${orientText})`;

    for (let i = 0; i < btns.length; i += 1) {
      const on = btns[i].dataset.sscSize === scale.id;
      btns[i].classList.toggle('is-active', on);
      btns[i].setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    if (ruler) {
      const ticks = [0, Math.round(wCm * 0.25), Math.round(wCm * 0.5), Math.round(wCm * 0.75), wCm];
      const spans = ticks.map((v, ti) =>
        mk('span', '', `${v}${ti === ticks.length - 1 ? ' cm' : ''}`),
      );
      ruler.replaceChildren(...spans);
    }
  };

  for (let i = 0; i < btns.length; i += 1) {
    btns[i].addEventListener(
      'click',
      (e) => {
        const nextId = e.currentTarget.dataset.sscSize;
        if (nextId) applyScale(nextId);
      },
      { signal },
    );
  }

  img?.addEventListener('load', () => applyScale(activeId), { once: true, signal });
  applyScale(activeId);

  const cleanup = () => {
    delete host.dataset.sscOrient;
    datum.remove();
    bar.remove();
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
