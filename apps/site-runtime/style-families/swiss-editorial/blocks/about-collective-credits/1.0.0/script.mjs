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

  const wrap = root.querySelector('.se-acl-wrap');
  const creditsBox = root.querySelector('.se-acl-credits');

  if (wrap && creditsBox) {
    const rawParts = (creditsBox.textContent || '')
      .split(/[\n·]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (rawParts.length > 1) {
      creditsBox.replaceChildren();
      const creditEls = rawParts.map((part) => {
        const p = el('p', '', part);
        creditsBox.append(p);
        return p;
      });

      const scopes = el('div', 'se-acl-scopes');
      const scopeDefs = [
        {
          id: 'all',
          label: tr('全部署名席位', '全部署名席位', 'All Credits', 'すべてのクレジット'),
        },
        { id: 'lead', label: tr('主创摄影', '主創攝影', 'Lead Credits', 'メインクレジット') },
        { id: 'collab', label: tr('协作与印制', '協作與印製', 'Collaborators', '協働・プリント') },
      ];
      const btns = scopeDefs.map((def, i) => {
        const btn = el('button', 'se-acl-scope-btn', def.label);
        btn.type = 'button';
        btn.dataset.scope = def.id;
        setAriaState(btn, 'pressed', i === 0 ? 'true' : 'false');
        btn.addEventListener(
          'click',
          () => {
            btns.forEach((b) => setAriaState(b, 'pressed', String(b.dataset.scope === def.id)));
            creditEls.forEach((p, idx) => {
              if (def.id === 'all') p.hidden = false;
              else if (def.id === 'lead') p.hidden = idx !== 0;
              else p.hidden = idx === 0;
            });
          },
          { signal },
        );
        scopes.append(btn);
        return btn;
      });
      wrap.insertBefore(scopes, creditsBox);
    }
  }

  // Contact copy
  const actionsWrap = root.querySelector('.se-actions');
  const link = actionsWrap?.querySelector('a[href]');
  if (actionsWrap && link) {
    const rawHref = link.getAttribute('href') || '';
    const copyVal = /^(mailto:|tel:)/i.test(rawHref)
      ? rawHref.replace(/^(mailto:|tel:)/i, '').trim()
      : `${link.textContent?.trim() || ''} ${link.href}`.trim();
    if (copyVal) {
      const idle = tr('复制联络', '複製聯絡', 'Copy Contact', '連絡先をコピー');
      const copyBtn = el('button', 'se-acl-copy', idle);
      copyBtn.type = 'button';
      const status = el('code', 'se-acl-copy-status');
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
