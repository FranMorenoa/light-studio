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

  const wrap = root.querySelector('.se-am-wrap');
  const motifsBox = root.querySelector('.se-am-motifs');
  const cards = Array.from(root.querySelectorAll('.se-am-card'));
  const grid = root.querySelector('.se-am-grid');
  if (!wrap) return;

  const motifLines = (motifsBox?.textContent || '')
    .split(/[\n·；;]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2);

  if (motifLines.length < 2 && cards.length < 2) return;

  const tabItems = [
    { label: tr('全部母题', '全部母題', 'All Motifs', 'すべてのモチーフ'), key: 'all' },
    ...(motifLines.length >= 2
      ? motifLines.slice(0, 5).map((txt, idx) => ({
          label: txt.length > 16 ? `${txt.slice(0, 14)}…` : txt,
          key: `m-${idx}`,
          query: txt,
        }))
      : cards.slice(0, 4).map((c, idx) => ({
          label: c.querySelector('.se-caption')?.textContent?.trim()?.slice(0, 12) || `0${idx + 1}`,
          key: `c-${idx}`,
          cardIdx: idx,
        }))),
  ];

  const tablist = el('div', 'se-am-tablist');
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute(
    'aria-label',
    tr('创作母题筛选', '創作母題篩選', 'Creative motifs', '制作モチーフ絞込'),
  );

  let activeIdx = 0;
  const tabs = tabItems.map((item, idx) => {
    const btn = el('button', 'se-am-tab', item.label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
    btn.tabIndex = idx === 0 ? 0 : -1;
    tablist.append(btn);
    return btn;
  });

  const selectTab = (nextIdx, moveFocus = false) => {
    const len = tabs.length;
    activeIdx = ((nextIdx % len) + len) % len;
    tabs.forEach((b, i) => {
      const act = i === activeIdx;
      setAriaState(b, 'selected', act ? 'true' : 'false');
      b.tabIndex = act ? 0 : -1;
    });
    const activeItem = tabItems[activeIdx];
    if (activeIdx === 0) {
      cards.forEach((c) => c.removeAttribute('data-dimmed'));
    } else if (activeItem.cardIdx !== undefined) {
      cards.forEach((c, i) =>
        c.setAttribute('data-dimmed', i === activeItem.cardIdx ? 'false' : 'true'),
      );
    } else {
      const q = (activeItem.query || '').toLowerCase();
      const matched = cards.map((c) => c.textContent.toLowerCase().includes(q));
      const anyMatched = matched.some(Boolean);
      cards.forEach((c, i) => {
        const hit = anyMatched ? matched[i] : i % Math.max(1, tabs.length - 1) === activeIdx - 1;
        c.setAttribute('data-dimmed', hit ? 'false' : 'true');
      });
    }
    if (moveFocus) tabs[activeIdx].focus();
  };

  tabs.forEach((b, i) => b.addEventListener('click', () => selectTab(i), { signal }));
  tablist.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        selectTab(activeIdx + 1, true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectTab(activeIdx - 1, true);
      }
    },
    { signal },
  );

  if (grid) wrap.insertBefore(tablist, grid);
  else wrap.append(tablist);
}
