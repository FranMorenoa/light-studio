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

  const stage = root.querySelector('.se-adp-stage');
  const figs = Array.from(root.querySelectorAll('.se-adp-fig'));

  if (stage && figs.length > 1) {
    const bar = el('div', 'se-adp-bar');
    const prevBtn = el('button', 'se-adp-step', '←');
    prevBtn.type = 'button';
    prevBtn.setAttribute(
      'aria-label',
      tr('上一幅作品', '上一幅作品', 'Previous plate', '前の作品'),
    );
    const nextBtn = el('button', 'se-adp-step', '→');
    nextBtn.type = 'button';
    nextBtn.setAttribute('aria-label', tr('下一幅作品', '下一幅作品', 'Next plate', '次の作品'));

    const dots = el('div', 'se-adp-dots');
    dots.setAttribute('role', 'tablist');
    dots.setAttribute('aria-label', tr('画面切换', '畫面切換', 'Frame selector', 'フレーム切替'));

    let cur = 0;
    const dotBtns = figs.map((_, idx) => {
      const b = el('button', 'se-adp-dot', String(idx + 1).padStart(2, '0'));
      b.type = 'button';
      b.setAttribute('role', 'tab');
      setAriaState(b, 'selected', idx === 0 ? 'true' : 'false');
      b.tabIndex = idx === 0 ? 0 : -1;
      dots.append(b);
      return b;
    });

    const selectFrame = (nextIdx, moveFocus = false) => {
      const len = figs.length;
      cur = ((nextIdx % len) + len) % len;
      figs.forEach((f, i) => {
        const act = i === cur;
        f.hidden = !act;
        setAriaState(dotBtns[i], 'selected', String(act));
        dotBtns[i].tabIndex = act ? 0 : -1;
      });
      if (moveFocus) dotBtns[cur].focus();
    };

    prevBtn.addEventListener('click', () => selectFrame(cur - 1), { signal });
    nextBtn.addEventListener('click', () => selectFrame(cur + 1), { signal });
    dotBtns.forEach((b, i) => b.addEventListener('click', () => selectFrame(i), { signal }));
    dots.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          selectFrame(cur + 1, true);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          selectFrame(cur - 1, true);
        }
      },
      { signal },
    );

    const stepGroup = el('div', 'se-adp-dots');
    stepGroup.append(prevBtn, nextBtn);
    bar.append(dots, stepGroup);
    stage.prepend(bar);
    selectFrame(0);
  }

  // Contact copy button when actions exist
  const actionsWrap = root.querySelector('.se-actions');
  const link = actionsWrap?.querySelector('a[href]');
  if (actionsWrap && link) {
    const rawHref = link.getAttribute('href') || '';
    const copyVal = /^(mailto:|tel:)/i.test(rawHref)
      ? rawHref.replace(/^(mailto:|tel:)/i, '').trim()
      : `${link.textContent?.trim() || ''} ${link.href}`.trim();
    if (copyVal) {
      const idle = tr('复制联络', '複製聯絡', 'Copy Contact', '連絡先をコピー');
      const copyBtn = el('button', 'se-adp-copy', idle);
      copyBtn.type = 'button';
      const status = el('code', 'se-adp-copy-status');
      status.setAttribute('role', 'status');
      status.tabIndex = 0;
      status.hidden = true;
      let timer = null;
      signal.addEventListener('abort', () => {
        if (timer) clearTimeout(timer);
      });
      copyBtn.addEventListener(
        'click',
        async () => {
          let copied = false;
          try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
              await navigator.clipboard.writeText(copyVal);
              copied = true;
            }
          } catch {
            copied = false;
          }
          if (timer) clearTimeout(timer);
          if (copied) {
            copyBtn.textContent = tr('已复制 ✓', '已複製 ✓', 'Copied ✓', 'コピー済み ✓');
            status.hidden = true;
            timer = setTimeout(() => {
              copyBtn.textContent = idle;
            }, 1800);
          } else {
            status.textContent = tr(
              `请手动复制：${copyVal}`,
              `請手動複製：${copyVal}`,
              `Copy manually: ${copyVal}`,
              `手動でコピー：${copyVal}`,
            );
            status.hidden = false;
          }
        },
        { signal },
      );
      actionsWrap.append(copyBtn, status);
    }
  }
}
