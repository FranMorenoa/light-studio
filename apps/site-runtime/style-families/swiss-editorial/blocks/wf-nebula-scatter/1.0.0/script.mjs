export function init({ root, params, signal }) {
  const host = root.querySelector('.se-wf-nebula-scatter');
  const field = root.querySelector('.se-wns-field');
  if (!host || !field) return;

  const nodes = field.querySelectorAll('.se-wns-node');
  if (!nodes.length) return;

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

  let mode = params?.scatterAir === 'moderated' ? 'compact' : 'airy';
  host.dataset.nebulaMode = mode;

  const bar = mk('div', 'se-wns-bar');
  const label = mk('span', 'se-wns-bar-lbl', isZh ? '视野松紧' : 'Spacing');
  const group = mk('div', 'se-wns-switch');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', isZh ? '视野松紧' : 'Spacing');

  const btnAiry = mk(
    'button',
    `se-wns-btn${mode === 'airy' ? ' is-active' : ''}`,
    isZh ? '疏朗呼吸' : 'Airy Nebula',
  );
  btnAiry.type = 'button';
  btnAiry.dataset.wnsMode = 'airy';
  btnAiry.setAttribute('aria-pressed', mode === 'airy' ? 'true' : 'false');

  const btnCompact = mk(
    'button',
    `se-wns-btn${mode === 'compact' ? ' is-active' : ''}`,
    isZh ? '紧凑星图' : 'Compact Map',
  );
  btnCompact.type = 'button';
  btnCompact.dataset.wnsMode = 'compact';
  btnCompact.setAttribute('aria-pressed', mode === 'compact' ? 'true' : 'false');

  group.append(btnAiry, btnCompact);
  bar.append(label, group);
  host.insertBefore(bar, field);

  const applyMode = (next) => {
    mode = next === 'compact' ? 'compact' : 'airy';
    host.dataset.nebulaMode = mode;
    btnAiry.classList.toggle('is-active', mode === 'airy');
    btnAiry.setAttribute('aria-pressed', mode === 'airy' ? 'true' : 'false');
    btnCompact.classList.toggle('is-active', mode === 'compact');
    btnCompact.setAttribute('aria-pressed', mode === 'compact' ? 'true' : 'false');
  };

  btnAiry.addEventListener('click', () => applyMode('airy'), { signal });
  btnCompact.addEventListener('click', () => applyMode('compact'), { signal });

  const cleanup = () => {
    delete host.dataset.nebulaMode;
    bar.remove();
  };

  signal?.addEventListener('abort', cleanup, { once: true });
  return cleanup;
}
