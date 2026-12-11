export function init({ root, params, signal }) {
  const host = root.querySelector('.se-wf-nebula-scatter');
  const field = root.querySelector('.se-wns-field');
  if (!host || !field) return;

  const nodes = field.querySelectorAll('.se-wns-node');
  if (!nodes.length) return;

  const doc = root.ownerDocument;
  const loc = (() => {
    const docLang = (doc?.documentElement?.lang || '').toLowerCase();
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
  const label = mk('span', 'se-wns-bar-lbl', tr('视野松紧', '視野鬆緊', 'Spacing', '間隔'));
  const group = mk('div', 'se-wns-switch');
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', tr('视野松紧', '視野鬆緊', 'Spacing', '間隔'));

  const btnAiry = mk(
    'button',
    `se-wns-btn${mode === 'airy' ? ' is-active' : ''}`,
    tr('疏朗呼吸', '疏朗呼吸', 'Airy Nebula', '余白広め'),
  );
  btnAiry.type = 'button';
  btnAiry.dataset.wnsMode = 'airy';
  btnAiry.setAttribute('aria-pressed', mode === 'airy' ? 'true' : 'false');

  const btnCompact = mk(
    'button',
    `se-wns-btn${mode === 'compact' ? ' is-active' : ''}`,
    tr('紧凑星图', '緊湊星圖', 'Compact Map', 'コンパクト配置'),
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
