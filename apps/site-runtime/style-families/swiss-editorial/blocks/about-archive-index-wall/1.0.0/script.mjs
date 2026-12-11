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

  const rowsWrap = root.querySelector('.se-aiw-rows');
  const side = root.querySelector('.se-aiw-side');
  const figs = Array.from(root.querySelectorAll('.se-aiw-fig'));
  const mainCol = root.querySelector('.se-aiw-main');

  const lines = (rowsWrap?.textContent || '')
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean);

  if (rowsWrap && lines.length > 0) {
    rowsWrap.setAttribute('role', 'tablist');
    rowsWrap.setAttribute(
      'aria-label',
      tr('档案目录行', '檔案目錄列', 'Archive directory rows', 'アーカイブ一覧行'),
    );
    rowsWrap.replaceChildren();

    const detailBox = el('div', 'se-aiw-detail');
    detailBox.setAttribute('role', 'tabpanel');

    let activeIdx = 0;
    const btns = lines.map((line, idx) => {
      const btn = el('button', 'se-aiw-rowbtn');
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      setAriaState(btn, 'selected', idx === 0 ? 'true' : 'false');
      btn.tabIndex = idx === 0 ? 0 : -1;
      btn.append(
        el('span', '', line),
        el('span', 'se-aiw-row-idx', String(idx + 1).padStart(2, '0')),
      );
      rowsWrap.append(btn);
      return btn;
    });

    const selectRow = (nextIdx, moveFocus = false) => {
      const len = btns.length;
      activeIdx = ((nextIdx % len) + len) % len;
      btns.forEach((b, i) => {
        const act = i === activeIdx;
        setAriaState(b, 'selected', String(act));
        b.tabIndex = act ? 0 : -1;
      });
      detailBox.textContent = `${String(activeIdx + 1).padStart(2, '0')} · ${lines[activeIdx]}`;
      if (figs.length > 1) {
        figs.forEach((f, i) => {
          f.hidden = i !== activeIdx % figs.length;
        });
      }
      if (moveFocus) btns[activeIdx].focus();
    };

    btns.forEach((b, i) => b.addEventListener('click', () => selectRow(i), { signal }));
    rowsWrap.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
          e.preventDefault();
          selectRow(activeIdx + 1, true);
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
          e.preventDefault();
          selectRow(activeIdx - 1, true);
        }
      },
      { signal },
    );

    if (side) side.prepend(detailBox);
    else if (mainCol) rowsWrap.after(detailBox);
    selectRow(0);
  }

  // Copy contact action
  const actionsWrap = root.querySelector('.se-actions');
  const link = actionsWrap?.querySelector('a[href]');
  if (actionsWrap && link) {
    const rawHref = link.getAttribute('href') || '';
    const copyVal = /^(mailto:|tel:)/i.test(rawHref)
      ? rawHref.replace(/^(mailto:|tel:)/i, '').trim()
      : `${link.textContent?.trim() || ''} ${link.href}`.trim();
    if (copyVal) {
      const idle = tr('复制联络', '複製聯絡', 'Copy Contact', '連絡先をコピー');
      const copyBtn = el('button', 'se-aiw-copy', idle);
      copyBtn.type = 'button';
      const status = el('code', 'se-aiw-copy-status');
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
