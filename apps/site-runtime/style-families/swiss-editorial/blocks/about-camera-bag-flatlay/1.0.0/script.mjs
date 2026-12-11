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

  const wrap = root.querySelector('.se-ab-wrap');
  const cols = Array.from(root.querySelectorAll('.se-ab-col')).filter(
    (c) => c.textContent.trim().length > 0,
  );
  const plates = Array.from(root.querySelectorAll('.se-ab-plate'));
  const platesGrid = root.querySelector('.se-ab-plates');
  if (!wrap || (cols.length === 0 && plates.length === 0)) return;

  const controls = el('div', 'se-ab-controls');
  const tablist = el('div', 'se-ab-tablist');
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute(
    'aria-label',
    tr('器材分组切换', '器材分組切換', 'Equipment groups', '機材グループ切替'),
  );

  const groupTabs = [
    { id: 'all', label: tr('全部器材', '全部器材', 'All Gear', 'すべての機材') },
    ...(cols[0]
      ? [{ id: 'bodies', label: tr('相机机身', '相機機身', 'Bodies', 'カメラボディ') }]
      : []),
    ...(cols[1] ? [{ id: 'lenses', label: tr('镜头焦段', '鏡頭焦段', 'Lenses', 'レンズ') }] : []),
  ];

  let activeGroup = 'all';
  const tabs = groupTabs.map((g, idx) => {
    const btn = el('button', 'se-ab-tab', g.label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
    btn.tabIndex = idx === 0 ? 0 : -1;
    tablist.append(btn);
    return btn;
  });

  const optlist = el('div', 'se-ab-optlist');
  optlist.setAttribute('role', 'listbox');
  optlist.setAttribute(
    'aria-label',
    tr('焦段与器材匹配', '焦段與器材配對', 'Gear focal filter', '焦点距離・機材フィルタ'),
  );

  const tokens = [
    ...new Set(
      cols
        .flatMap((c) => c.textContent.split(/[\n·/]+/))
        .map((s) => s.trim())
        .filter((s) => s.length >= 2 && s.length <= 24),
    ),
  ].slice(0, 6);

  let activeToken = 'all';
  const applyTokenFilter = (tok) => {
    activeToken = tok;
    Array.from(optlist.querySelectorAll('.se-ab-opt')).forEach((b) => {
      setAriaState(b, 'selected', String(b.dataset.tok === activeToken));
    });
    if (activeToken === 'all') {
      plates.forEach((p) => p.removeAttribute('data-dimmed'));
      return;
    }
    const q = activeToken.toLowerCase();
    const hits = plates.map((p) => p.textContent.toLowerCase().includes(q));
    const anyHit = hits.some(Boolean);
    plates.forEach((p, idx) => {
      const ok = anyHit
        ? hits[idx]
        : idx % Math.max(1, tokens.length) === tokens.indexOf(activeToken);
      p.setAttribute('data-dimmed', ok ? 'false' : 'true');
    });
  };

  if (tokens.length > 0 && plates.length > 0) {
    const allOpt = el(
      'button',
      'se-ab-opt',
      tr('全部样片', '全部樣片', 'All Plates', 'すべての作品'),
    );
    allOpt.type = 'button';
    allOpt.setAttribute('role', 'option');
    allOpt.dataset.tok = 'all';
    setAriaState(allOpt, 'selected', 'true');
    allOpt.addEventListener('click', () => applyTokenFilter('all'), { signal });
    optlist.append(allOpt);

    tokens.forEach((tok) => {
      const opt = el('button', 'se-ab-opt', tok);
      opt.type = 'button';
      opt.setAttribute('role', 'option');
      opt.dataset.tok = tok;
      setAriaState(opt, 'selected', 'false');
      opt.addEventListener('click', () => applyTokenFilter(tok), { signal });
      optlist.append(opt);
    });
  }

  const selectGroup = (idx, moveFocus = false) => {
    const len = groupTabs.length;
    const safeIdx = ((idx % len) + len) % len;
    activeGroup = groupTabs[safeIdx].id;
    tabs.forEach((b, i) => {
      const act = i === safeIdx;
      setAriaState(b, 'selected', String(act));
      b.tabIndex = act ? 0 : -1;
    });
    cols.forEach((c, i) => {
      const show =
        activeGroup === 'all' ||
        (activeGroup === 'bodies' && i === 0) ||
        (activeGroup === 'lenses' && i === 1);
      c.hidden = !show;
      c.setAttribute('data-active', show && activeGroup !== 'all' ? 'true' : 'false');
    });
    if (moveFocus) tabs[safeIdx].focus();
  };

  tabs.forEach((b, i) => b.addEventListener('click', () => selectGroup(i), { signal }));
  tablist.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = groupTabs.findIndex((g) => g.id === activeGroup);
        const dir = e.key === 'ArrowRight' ? 1 : -1;
        selectGroup(cur + dir, true);
      }
    },
    { signal },
  );

  controls.append(tablist);
  if (optlist.childNodes.length > 0) controls.append(optlist);
  if (platesGrid) wrap.insertBefore(controls, platesGrid);
  else wrap.append(controls);
}
