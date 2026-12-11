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

  const wrap = root.querySelector('.se-af-wrap');
  const grid = root.querySelector('.se-af-grid');
  const cards = Array.from(root.querySelectorAll('.se-af-card'));
  const milestonesEl = root.querySelector('.se-af-milestones');

  const locations = [
    ...new Set(
      cards.map((c) => c.querySelector('.se-af-loc')?.textContent?.trim() || '').filter(Boolean),
    ),
  ];
  const milestoneLines = (milestonesEl?.textContent || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  if (!wrap || (locations.length === 0 && milestoneLines.length < 2)) return;

  const bar = el('div', 'se-af-bar');
  const axes = el('div', 'se-af-axes');
  axes.setAttribute('role', 'tablist');
  axes.setAttribute(
    'aria-label',
    tr('档案标尺维度', '檔案標尺維度', 'Footprint axis', 'アーカイブ軸'),
  );

  const ticks = el('div', 'se-af-ticks');
  let axis = locations.length > 0 ? 'place' : 'year';
  let activeKey = 'all';

  const axisDefs = [
    ...(locations.length > 0
      ? [{ id: 'place', label: tr('按拍摄地标', '依拍攝地點', 'By Location', '撮影地別') }]
      : []),
    ...(milestoneLines.length > 0
      ? [{ id: 'year', label: tr('按年代标尺', '依年代標尺', 'By Timeline', '年代別') }]
      : []),
  ];

  const applyFilter = (key) => {
    activeKey = key;
    Array.from(ticks.querySelectorAll('.se-af-tick')).forEach((b) => {
      setAriaState(b, 'pressed', String(b.dataset.afKey === activeKey));
    });
    if (activeKey === 'all') {
      cards.forEach((c) => c.removeAttribute('data-dimmed'));
      return;
    }
    cards.forEach((c, idx) => {
      if (axis === 'place') {
        const loc = c.querySelector('.se-af-loc')?.textContent?.trim() || '';
        c.setAttribute('data-dimmed', loc === activeKey ? 'false' : 'true');
      } else {
        const yr = activeKey.match(/\d{4}/)?.[0];
        const hit = yr ? c.textContent.includes(yr) : idx === Number(activeKey.replace('m-', ''));
        c.setAttribute('data-dimmed', hit ? 'false' : 'true');
      }
    });
  };

  const renderTicks = () => {
    ticks.replaceChildren();
    const allBtn = el('button', 'se-af-tick', tr('全部', '全部', 'All', 'すべて'));
    allBtn.type = 'button';
    allBtn.dataset.afKey = 'all';
    setAriaState(allBtn, 'pressed', String(activeKey === 'all'));
    allBtn.addEventListener('click', () => applyFilter('all'), { signal });
    ticks.append(allBtn);

    const items =
      axis === 'place'
        ? locations.map((loc) => ({ key: loc, label: loc }))
        : milestoneLines.map((line, idx) => ({
            key: `m-${idx}`,
            label: line.length > 18 ? `${line.slice(0, 16)}…` : line,
          }));

    items.forEach((item) => {
      const btn = el('button', 'se-af-tick', item.label);
      btn.type = 'button';
      btn.dataset.afKey = item.key;
      setAriaState(btn, 'pressed', String(activeKey === item.key));
      btn.addEventListener('click', () => applyFilter(item.key), { signal });
      ticks.append(btn);
    });
  };

  const axisTabs = axisDefs.map((def) => {
    const btn = el('button', 'se-af-axistab', def.label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    setAriaState(btn, 'selected', String(def.id === axis));
    btn.tabIndex = def.id === axis ? 0 : -1;
    btn.addEventListener(
      'click',
      () => {
        axis = def.id;
        activeKey = 'all';
        axisTabs.forEach((b, i) => {
          const act = axisDefs[i].id === axis;
          setAriaState(b, 'selected', String(act));
          b.tabIndex = act ? 0 : -1;
        });
        renderTicks();
        applyFilter('all');
      },
      { signal },
    );
    axes.append(btn);
    return btn;
  });

  axes.addEventListener(
    'keydown',
    (e) => {
      if (axisTabs.length < 2) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const cur = axisTabs.findIndex((b) => b.getAttribute('aria-selected') === 'true');
        const next = (cur + 1) % axisTabs.length;
        axisTabs[next].click();
        axisTabs[next].focus();
      }
    },
    { signal },
  );

  renderTicks();
  bar.append(axes, ticks);
  if (grid) wrap.insertBefore(bar, grid);
  else wrap.append(bar);
}
