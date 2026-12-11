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

  const wrap = root.querySelector('.se-bk-scopes-wrap');
  const scopesGrid = root.querySelector('.se-bk-scopes');
  const scopes = Array.from(root.querySelectorAll('.se-bk-scope')).filter(
    (s) => s.textContent.trim().length > 0,
  );

  let activeIdx = 0; // 0 = all, 1..N = individual
  let timer = null;
  signal.addEventListener('abort', () => {
    if (timer) clearTimeout(timer);
  });

  if (wrap && scopesGrid && scopes.length > 1) {
    const toolbar = el('div', 'se-bk-toolbar');
    const tablist = el('div', 'se-bk-tablist');
    tablist.setAttribute('role', 'tablist');
    tablist.setAttribute(
      'aria-label',
      tr('合作方案筛选', '合作方案篩選', 'Booking scopes', '依頼プラン絞り込み'),
    );

    const tabEntries = [
      { key: 'all', label: tr('全部方案', '全部方案', 'All Scopes', 'すべてのプラン') },
      ...scopes.map((s, i) => {
        const raw = s.textContent
          .trim()
          .split(/[:：·\n]/)[0]
          .trim();
        const short = raw.length > 14 ? `${raw.slice(0, 12)}…` : raw;
        return {
          key: String(i),
          label: short || `${tr('方案', '方案', 'Scope', 'プラン')} 0${i + 1}`,
        };
      }),
    ];

    const tabs = tabEntries.map((entry, idx) => {
      const btn = el('button', 'se-bk-tab-btn', entry.label);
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
        const active = i === activeIdx;
        setAriaState(b, 'selected', active ? 'true' : 'false');
        b.tabIndex = active ? 0 : -1;
      });
      if (activeIdx === 0) {
        scopesGrid.removeAttribute('data-single-view');
        scopes.forEach((s) => {
          s.hidden = false;
        });
      } else {
        scopesGrid.setAttribute('data-single-view', 'true');
        scopes.forEach((s, i) => {
          s.hidden = i !== activeIdx - 1;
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

    const copyLabel = tr('复制预约清单', '複製預約清單', 'Copy Brief', '依頼概要をコピー');
    const copyBtn = el('button', 'se-bk-copy-btn', copyLabel);
    copyBtn.type = 'button';
    const status = el('code', 'se-bk-copy-status');
    status.setAttribute('role', 'status');
    status.tabIndex = 0;
    status.hidden = true;

    copyBtn.addEventListener(
      'click',
      async () => {
        const visibleText =
          activeIdx === 0
            ? scopes.map((s) => s.textContent.trim()).join('\n')
            : scopes[activeIdx - 1]?.textContent.trim() || '';
        const heading = root.querySelector('.se-bk-title')?.textContent?.trim() || '';
        const payload = [heading, visibleText].filter(Boolean).join('\n\n');
        if (!payload) return;
        let copied = false;
        try {
          if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(payload);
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
            copyBtn.textContent = copyLabel;
          }, 1800);
        } else {
          status.textContent = tr(
            `请手动复制：${payload}`,
            `請手動複製：${payload}`,
            `Copy manually: ${payload}`,
            `手動でコピー：${payload}`,
          );
          status.hidden = false;
        }
      },
      { signal },
    );

    toolbar.append(tablist, copyBtn);
    wrap.prepend(toolbar);
    wrap.append(status);
    selectTab(0);
  }
}
