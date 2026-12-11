export function init({ root, signal }) {
  const setAriaState = (n, k, v) => {
    const s = String(v);
    if (k === 'pressed') {
      n.setAttribute('aria-pressed', s);
      n.setAttribute('data-pressed', s);
    } else if (k === 'selected') {
      n.setAttribute('aria-selected', s);
      n.setAttribute('data-selected', s);
    } else if (k === 'expanded') {
      n.setAttribute('aria-expanded', s);
      n.setAttribute('data-expanded', s);
    } else if (k === 'current') {
      n.setAttribute('aria-current', s);
      n.setAttribute('data-current', s);
    }
  };
  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const makeTag = (tag) => {
    switch (tag) {
      case 'button':
        return document.createElement('button');
      case 'span':
        return document.createElement('span');
      case 'img':
        return document.createElement('img');
      case 'code':
        return document.createElement('code');
      case 'p':
        return document.createElement('p');
      case 'figure':
        return document.createElement('figure');
      case 'figcaption':
        return document.createElement('figcaption');
      case 'aside':
        return document.createElement('aside');
      case 'nav':
        return document.createElement('nav');
      case 'article':
        return document.createElement('article');
      case 'strong':
        return document.createElement('strong');
      case 'small':
        return document.createElement('small');
      case 'dl':
        return document.createElement('dl');
      case 'dt':
        return document.createElement('dt');
      case 'dd':
        return document.createElement('dd');
      default:
        return document.createElement('div');
    }
  };
  const el = (tag, cls, text) => {
    const node = makeTag(tag);
    if (inst) node.setAttribute('data-psb-instance', inst);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const loc = (() => {
    const docLang = (document?.documentElement?.lang || '').toLowerCase();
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

  const ledger = root.querySelector('.se-aco-ledger');
  const specsBox = root.querySelector('.se-aco-specs');
  const figs = Array.from(root.querySelectorAll('.se-aco-fig'));
  if (!ledger || !specsBox) return;

  const tokens = [
    ...new Set(
      (specsBox.textContent || '')
        .split(/[\n·]+/)
        .map((s) => s.trim())
        .filter((s) => s.length >= 2),
    ),
  ].slice(0, 4);

  if (tokens.length < 2 && figs.length < 2) return;

  const filters = el('div', 'se-aco-filters');
  const entries = [
    { key: 'all', label: tr('全部抽样', '全部抽樣', 'All Samples', 'すべてのサンプル') },
    ...(tokens.length >= 2
      ? tokens.map((tok, i) => ({
          key: `t-${i}`,
          label: tok.length > 16 ? `${tok.slice(0, 14)}…` : tok,
          query: tok,
        }))
      : figs.map((_, i) => ({
          key: `f-${i}`,
          label: `#${String(i + 1).padStart(2, '0')}`,
          idx: i,
        }))),
  ];

  let active = 'all';
  const btns = entries.map((entry) => {
    const btn = el('button', 'se-aco-filter', entry.label);
    btn.type = 'button';
    btn.dataset.acoKey = entry.key;
    setAriaState(btn, 'pressed', entry.key === 'all' ? 'true' : 'false');
    btn.addEventListener(
      'click',
      () => {
        active = entry.key;
        btns.forEach((b) => setAriaState(b, 'pressed', String(b.dataset.acoKey === active)));
        if (active === 'all') {
          figs.forEach((f) => f.removeAttribute('data-dimmed'));
          return;
        }
        if (entry.idx !== undefined) {
          figs.forEach((f, i) => f.setAttribute('data-dimmed', i === entry.idx ? 'false' : 'true'));
          return;
        }
        const q = (entry.query || '').toLowerCase();
        const hits = figs.map((f) => f.textContent.toLowerCase().includes(q));
        const anyHit = hits.some(Boolean);
        const slot = entries.findIndex((x) => x.key === active) - 1;
        figs.forEach((f, i) => {
          const ok = anyHit ? hits[i] : i % Math.max(1, entries.length - 1) === slot;
          f.setAttribute('data-dimmed', ok ? 'false' : 'true');
        });
      },
      { signal },
    );
    filters.append(btn);
    return btn;
  });

  ledger.prepend(filters);
}
