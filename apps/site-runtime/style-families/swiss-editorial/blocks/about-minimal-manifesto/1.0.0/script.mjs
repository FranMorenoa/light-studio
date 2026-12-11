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
  const isZh = (document.documentElement.lang || '').toLowerCase().startsWith('zh');

  const head = root.querySelector('.se-mf-head');
  const tiles = Array.from(root.querySelectorAll('.se-mf-tile'));
  if (head && tiles.length > 1) {
    const swRow = el('div', 'se-mf-swatches');
    swRow.setAttribute('role', 'group');
    swRow.setAttribute('aria-label', isZh ? '样片色温焦点' : 'Plate focus');
    const allBtn = el('button', 'se-mf-swatch', isZh ? '全览' : 'All');
    allBtn.type = 'button';
    setAriaState(allBtn, 'pressed', 'true');
    const swBtns = [allBtn];
    tiles.slice(0, 4).forEach((_, i) => {
      const b = el('button', 'se-mf-swatch', `0${i + 1}`);
      b.type = 'button';
      setAriaState(b, 'pressed', 'false');
      swBtns.push(b);
    });
    swBtns.forEach((b, idx) => {
      b.addEventListener(
        'click',
        () => {
          swBtns.forEach((x, j) => setAriaState(x, 'pressed', String(j === idx)));
          tiles.forEach((t, ti) => {
            if (idx === 0) t.removeAttribute('data-dimmed');
            else t.setAttribute('data-dimmed', ti === idx - 1 ? 'false' : 'true');
          });
        },
        { signal },
      );
      swRow.append(b);
    });
    head.append(swRow);
  }

  const actionsWrap = root.querySelector('.se-actions');
  const link = actionsWrap?.querySelector('a[href]');
  if (actionsWrap && link) {
    const rawHref = link.getAttribute('href') || '';
    const copyVal = /^(mailto:|tel:)/i.test(rawHref)
      ? rawHref.replace(/^(mailto:|tel:)/i, '').trim()
      : `${link.textContent?.trim() || ''} ${link.href}`.trim();
    if (copyVal) {
      const idle = isZh ? '复制联络' : 'Copy Contact';
      const copyBtn = el('button', 'se-mf-copy', idle);
      copyBtn.type = 'button';
      const status = el('code', 'se-mf-copy-status');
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
            copyBtn.textContent = isZh ? '已复制 ✓' : 'Copied ✓';
            status.hidden = true;
            timer = setTimeout(() => {
              copyBtn.textContent = idle;
            }, 1800);
          } else {
            status.textContent = isZh ? `请手动复制：${copyVal}` : `Copy manually: ${copyVal}`;
            status.hidden = false;
          }
        },
        { signal },
      );
      actionsWrap.append(copyBtn, status);
    }
  }
}
