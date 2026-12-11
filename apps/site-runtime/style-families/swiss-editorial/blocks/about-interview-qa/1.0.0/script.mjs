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

  const dialogue = root.querySelector('.se-qa-dialogue');
  const rail = root.querySelector('.se-qa-rail');
  const mainCol = root.querySelector('.se-qa-main');
  if (!dialogue || !mainCol) return;

  const paragraphs = Array.from(dialogue.querySelectorAll('p')).filter(
    (p) => p.textContent.trim().length > 0,
  );
  if (paragraphs.length === 0) return;

  // Group Q&A pairs when even or labeled, otherwise each paragraph is an expandable note item
  const items = [];
  if (paragraphs.length >= 2 && paragraphs.length % 2 === 0) {
    for (let i = 0; i < paragraphs.length; i += 2) {
      items.push({ q: paragraphs[i].textContent.trim(), aNodes: [paragraphs[i + 1]] });
    }
  } else {
    paragraphs.forEach((p, i) => {
      const txt = p.textContent.trim();
      const split = txt.split(/[？?]\s*/);
      if (split.length >= 2 && split[0].length <= 42) {
        const ans = el('p', '', split.slice(1).join('? ').trim());
        items.push({ q: `${split[0]}?`, aNodes: [ans] });
      } else {
        const preview = txt.length > 26 ? `${txt.slice(0, 24)}…` : txt;
        items.push({
          q: `${tr('问答段落', '問答段落', 'Note', '項目')} ${String(i + 1).padStart(2, '0')} · ${preview}`,
          aNodes: [p],
        });
      }
    });
  }

  const controls = el('div', 'se-qa-controls');
  const toggleAllBtn = el(
    'button',
    'se-qa-toggle-all',
    tr('全部展开', '全部展開', 'Expand All', 'すべて開く'),
  );
  toggleAllBtn.type = 'button';
  setAriaState(toggleAllBtn, 'pressed', 'false');
  controls.append(
    el(
      'span',
      'se-meta',
      `${String(items.length).padStart(2, '0')} ${tr('则访谈条目', '則訪談條目', 'ITEMS', '件の対話')}`,
    ),
    toggleAllBtn,
  );
  mainCol.prepend(controls);

  const navWrap = rail ? el('nav', 'se-qa-nav') : null;
  if (navWrap) {
    navWrap.setAttribute('aria-label', tr('问答索引', '問答索引', 'Question index', '質問目次'));
    rail.append(navWrap);
  }

  const cards = [];
  const jumpBtns = [];
  let expandAll = false;

  const syncExpandAllBtn = () => {
    const allOpen = cards.every((c) => c.open);
    expandAll = allOpen;
    setAriaState(toggleAllBtn, 'pressed', String(allOpen));
    toggleAllBtn.textContent = allOpen
      ? tr('全部收起', '全部收合', 'Collapse All', 'すべて閉じる')
      : tr('全部展开', '全部展開', 'Expand All', 'すべて開く');
  };

  dialogue.replaceChildren();
  items.forEach((item, idx) => {
    const card = el('article', 'se-qa-item');
    const trigger = el('button', 'se-qa-trigger');
    trigger.type = 'button';
    const openInit = idx === 0;
    setAriaState(trigger, 'expanded', String(openInit));

    const left = el('span', '');
    left.append(
      el('span', 'se-qa-trigger-idx', `Q${String(idx + 1).padStart(2, '0')}`),
      document.createTextNode(item.q),
    );
    const icon = el('span', 'se-qa-trigger-icon', openInit ? '−' : '+');
    icon.setAttribute('aria-hidden', 'true');
    trigger.append(left, icon);

    const answer = el('div', 'se-qa-answer');
    item.aNodes.forEach((n) => {
      if (inst) n.setAttribute('data-psb-instance', inst);
      answer.append(n);
    });
    answer.hidden = !openInit;

    const entry = { card, trigger, answer, icon, open: openInit };
    cards.push(entry);

    const setOpen = (open) => {
      entry.open = open;
      setAriaState(trigger, 'expanded', String(open));
      answer.hidden = !open;
      icon.textContent = open ? '−' : '+';
      syncExpandAllBtn();
    };

    trigger.addEventListener('click', () => setOpen(!entry.open), { signal });
    card.append(trigger, answer);
    dialogue.append(card);

    if (navWrap && items.length > 1) {
      const jump = el(
        'button',
        'se-qa-jump',
        `Q${String(idx + 1).padStart(2, '0')} · ${item.q.slice(0, 22)}`,
      );
      jump.type = 'button';
      setAriaState(jump, 'current', idx === 0 ? 'true' : 'false');
      jump.addEventListener(
        'click',
        () => {
          setOpen(true);
          jumpBtns.forEach((b, j) => setAriaState(b, 'current', String(j === idx)));
          card.scrollIntoView({ block: 'nearest' });
          trigger.focus();
        },
        { signal },
      );
      jumpBtns.push(jump);
      navWrap.append(jump);
    }
  });

  toggleAllBtn.addEventListener(
    'click',
    () => {
      const next = !expandAll;
      cards.forEach((c) => {
        c.open = next;
        setAriaState(c.trigger, 'expanded', String(next));
        c.answer.hidden = !next;
        c.icon.textContent = next ? '−' : '+';
      });
      syncExpandAllBtn();
    },
    { signal },
  );

  syncExpandAllBtn();
}
