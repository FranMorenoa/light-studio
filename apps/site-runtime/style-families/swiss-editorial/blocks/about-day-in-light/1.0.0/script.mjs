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

  const wrap = root.querySelector('.se-adl-wrap');
  const dial = root.querySelector('.se-adl-dial');
  const schedRows = Array.from(root.querySelectorAll('.se-adl-schedule p'));
  const figs = Array.from(root.querySelectorAll('.se-adl-fig'));
  if (!wrap || !dial) return;

  const phaseLabels = Array.from(dial.querySelectorAll('span')).map(
    (s) => s.textContent?.trim() || '',
  );
  if (phaseLabels.length === 0) return;

  dial.setAttribute('data-enhanced', 'true');
  const tablist = el('div', 'se-adl-tablist');
  tablist.setAttribute('role', 'tablist');
  tablist.setAttribute(
    'aria-label',
    tr('光线时段切换', '光線時段切換', 'Daylight phases', '時間帯切替'),
  );

  const entries = [
    { id: 'all', label: tr('全天节奏', '全天節奏', 'FULL DAY', '終日') },
    ...phaseLabels.map((lbl, idx) => ({ id: String(idx), label: lbl })),
  ];

  let activeIdx = 0;
  const tabs = entries.map((entry, idx) => {
    const btn = el('button', 'se-adl-tab', entry.label);
    btn.type = 'button';
    btn.setAttribute('role', 'tab');
    setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
    btn.tabIndex = idx === 0 ? 0 : -1;
    tablist.append(btn);
    return btn;
  });

  const selectPhase = (nextIdx, moveFocus = false) => {
    const len = tabs.length;
    activeIdx = ((nextIdx % len) + len) % len;
    tabs.forEach((b, i) => {
      const act = i === activeIdx;
      setAriaState(b, 'selected', String(act));
      b.tabIndex = act ? 0 : -1;
    });
    if (activeIdx === 0) {
      schedRows.forEach((p) => p.removeAttribute('data-active'));
      figs.forEach((f) => f.removeAttribute('data-dimmed'));
    } else {
      const phaseIdx = activeIdx - 1;
      schedRows.forEach((p, i) => {
        p.setAttribute(
          'data-active',
          String(i % Math.max(1, schedRows.length) === phaseIdx % Math.max(1, schedRows.length)),
        );
      });
      figs.forEach((f, i) => {
        f.setAttribute('data-dimmed', i % phaseLabels.length === phaseIdx ? 'false' : 'true');
      });
    }
    if (moveFocus) tabs[activeIdx].focus();
  };

  tabs.forEach((b, i) => b.addEventListener('click', () => selectPhase(i), { signal }));
  tablist.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        selectPhase(activeIdx + 1, true);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectPhase(activeIdx - 1, true);
      }
    },
    { signal },
  );

  dial.after(tablist);
}
