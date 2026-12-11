const CFG = {
  mode: 'drawer',
  proseSel: '.sm-ab08-prose',
  notesSel: '.sm-ab08-details',
  actionsSel: '.sm-ab08-actions',
  bodySel: '.sm-ab08-drawer',
  tileSel: '.sm-ab08-tile',
  defaultOpen: true,
  copy: false,
};

function pickHiResSrc(img) {
  const srcset = img.getAttribute('srcset') || '';
  let bestUrl = '';
  let bestW = -1;
  for (const part of srcset.split(',')) {
    const tokens = part.trim().split(/\s+/);
    if (!tokens[0]) continue;
    const wMatch = tokens[1] && /^(\d+)w$/i.exec(tokens[1]);
    const w = wMatch ? Number(wMatch[1]) : 0;
    if (w >= bestW) {
      bestW = w;
      bestUrl = tokens[0];
    }
  }
  return bestUrl || img.currentSrc || img.getAttribute('src') || '';
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

export function init({ root, signal }) {
  const doc = root.ownerDocument;
  const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
  const blk = root.querySelector('[data-psb-root]') || root;
  const inst = blk.getAttribute('data-psb-root') || blk.getAttribute('data-psb-instance') || '';
  const cleanups = [];
  const created = [];
  let destroyed = false;

  const _lang = (
    doc?.documentElement?.getAttribute?.('lang') ||
    doc?.documentElement?.lang ||
    ''
  ).toLowerCase();
  const _loc =
    _lang.startsWith('zh-tw') ||
    _lang.startsWith('zh-hant') ||
    _lang.startsWith('zh-hk') ||
    _lang.startsWith('zh-mo')
      ? 1
      : _lang.startsWith('ja')
        ? 3
        : _lang.startsWith('en')
          ? 2
          : 0;
  const L = (zh, tw, en, ja) => [zh, tw, en, ja][_loc];

  const el = (tag, cls, text) => {
    const n = doc.createElement(tag);
    if (inst) n.setAttribute('data-psb-instance', inst);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const track = (n) => {
    created.push(n);
    return n;
  };
  const on = (target, type, fn, opts) => {
    if (!target) return;
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  };
  const setBtnState = (btn, attr, active) => {
    if (!btn) return;
    btn.setAttribute(attr, active ? 'true' : 'false');
    btn.classList.toggle('is-active', Boolean(active));
  };

  let activeDialog = null;
  let copyTimer = null;

  const closeDialog = () => {
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
  };

  const allImgs = [...blk.querySelectorAll('img')].map((img, idx) => {
    const fig = img.closest('figure') || img.parentElement;
    const cap =
      fig?.querySelector('figcaption')?.textContent?.trim() || img.getAttribute('alt') || '';
    return { idx, img, cap };
  });

  const openLightbox = (startIdx) => {
    if (allImgs.length === 0) return;
    closeDialog();
    let lbIdx = ((startIdx % allImgs.length) + allImgs.length) % allImgs.length;
    const dlg = el('dialog', 'sm-lb-dialog');
    dlg.setAttribute('aria-label', L('图片检视', '圖片檢視', 'Image view', '画像ビューア'));

    const wrap = el('div', 'sm-lb-wrap');
    const head = el('div', 'sm-lb-head');
    const countEl = el('span', 'sm-ui-status', pad2(lbIdx + 1) + ' / ' + pad2(allImgs.length));
    const nav = el('div', 'sm-ui-bar');
    const prevBtn = el('button', 'sm-ui-btn', '←');
    prevBtn.type = 'button';
    const nextBtn = el('button', 'sm-ui-btn', '→');
    nextBtn.type = 'button';
    const closeBtn = el('button', 'sm-ui-btn', L('关闭', '關閉', 'Close', '閉じる'));
    closeBtn.type = 'button';
    if (allImgs.length <= 1) {
      prevBtn.hidden = true;
      nextBtn.hidden = true;
    }
    nav.append(prevBtn, nextBtn, closeBtn);
    head.append(countEl, nav);

    const stage = el('div', 'sm-lb-stage');
    const lbImg = el('img');
    stage.append(lbImg);

    const foot = el('div', 'sm-lb-foot');
    wrap.append(head, stage, foot);
    dlg.append(wrap);
    blk.append(dlg);
    activeDialog = dlg;

    const renderLb = () => {
      const cur = allImgs[lbIdx];
      lbImg.src = pickHiResSrc(cur.img);
      lbImg.alt = cur.img.getAttribute('alt') || '';
      countEl.textContent = pad2(lbIdx + 1) + ' / ' + pad2(allImgs.length);
      foot.textContent = cur.cap;
      foot.hidden = !cur.cap;
    };
    const step = (d) => {
      lbIdx = (((lbIdx + d) % allImgs.length) + allImgs.length) % allImgs.length;
      renderLb();
    };
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) closeDialog();
    });
    dlg.addEventListener('close', () => {
      if (activeDialog === dlg) activeDialog = null;
      dlg.remove();
    });
    prevBtn.addEventListener('click', () => step(-1));
    nextBtn.addEventListener('click', () => step(1));
    closeBtn.addEventListener('click', closeDialog);
    renderLb();
    dlg.showModal();
  };

  for (const entry of allImgs) {
    on(entry.img, 'click', () => openLightbox(entry.idx));
  }

  const proseEl = blk.querySelector(CFG.proseSel);
  const notesEl = blk.querySelector(CFG.notesSel);
  const bodyEl = blk.querySelector(CFG.bodySel) || blk;
  const actionsEl = blk.querySelector(CFG.actionsSel);

  const bar = track(el('div', 'sm-ui-bar'));

  // 1. Tabs mode (when both prose and notes exist)
  if (CFG.mode === 'tabs' && proseEl && notesEl) {
    const tabBar = track(el('div', 'sm-ui-tabs'));
    tabBar.setAttribute('role', 'tablist');
    const t1 = el('button', 'sm-ui-btn', L('创作自述', '創作自述', 'Statement', 'ステートメント'));
    t1.type = 'button';
    t1.setAttribute('role', 'tab');
    const t2 = el(
      'button',
      'sm-ui-btn',
      L('履历与笔记', '履歷與筆記', 'Notes & CV', '経歴・ノート'),
    );
    t2.type = 'button';
    t2.setAttribute('role', 'tab');
    tabBar.append(t1, t2);
    proseEl.parentElement.insertBefore(tabBar, proseEl);

    const setTab = (idx) => {
      setBtnState(t1, 'aria-selected', idx === 0);
      setBtnState(t2, 'aria-selected', idx === 1);
      proseEl.classList.toggle('sm-ui-hidden', idx !== 0);
      notesEl.classList.toggle('sm-ui-hidden', idx !== 1);
    };
    setTab(0);
    on(t1, 'click', () => setTab(0));
    on(t2, 'click', () => setTab(1));
    cleanups.push(() => {
      proseEl.classList.remove('sm-ui-hidden');
      notesEl.classList.remove('sm-ui-hidden');
    });
  }

  // 2. Drawer mode (expandable CV/notes/manifesto drawer)
  if ((CFG.mode === 'drawer' || (CFG.mode === 'tabs' && !proseEl && notesEl)) && notesEl) {
    let open = CFG.defaultOpen !== false;
    const toggleBtn = el(
      'button',
      'sm-ui-btn',
      open
        ? L('收起履历笔记', '收起履歷筆記', 'Hide Notes', '履歴を畳む')
        : L('展开履历笔记', '展開履歷筆記', 'Show Notes', '履歴を開く'),
    );
    toggleBtn.type = 'button';
    setBtnState(toggleBtn, 'aria-expanded', open);
    bar.append(toggleBtn);
    const sync = () => {
      setBtnState(toggleBtn, 'aria-expanded', open);
      toggleBtn.textContent = open
        ? L('收起履历笔记', '收起履歷筆記', 'Hide Notes', '履歴を畳む')
        : L('展开履历笔记', '展開履歷筆記', 'Show Notes', '履歴を開く');
      notesEl.classList.toggle('sm-ui-hidden', !open);
    };
    sync();
    on(toggleBtn, 'click', () => {
      open = !open;
      sync();
    });
    cleanups.push(() => notesEl.classList.remove('sm-ui-hidden'));
  }

  // 3. Q&A accordion mode (sm-flat-32)
  if (CFG.mode === 'qa' && notesEl) {
    const paras = [...notesEl.querySelectorAll('p')];
    if (paras.length > 0) {
      const qaBtns = [];
      paras.forEach((p, idx) => {
        const text = p.textContent.trim();
        if (!text) return;
        const splitIdx = text.search(/[？?：:。]/);
        const label =
          splitIdx > 2 && splitIdx < 42
            ? text.slice(0, splitIdx + 1)
            : L('条目 ', '條目 ', 'Item ', '項目 ') + pad2(idx + 1);
        const btn = track(el('button', 'sm-ab-qa-btn', label + ' ' + (idx === 0 ? '−' : '+')));
        btn.type = 'button';
        btn.setAttribute('aria-expanded', idx === 0 ? 'true' : 'false');
        p.parentElement.insertBefore(btn, p);
        p.classList.toggle('sm-ui-hidden', idx !== 0);
        qaBtns.push({ btn, p, label });
        on(btn, 'click', () => {
          const isOpen = btn.getAttribute('aria-expanded') === 'true';
          const next = !isOpen;
          btn.setAttribute('aria-expanded', next ? 'true' : 'false');
          btn.textContent = label + ' ' + (next ? '−' : '+');
          p.classList.toggle('sm-ui-hidden', !next);
        });
      });
      cleanups.push(() => {
        for (const q of qaBtns) q.p.classList.remove('sm-ui-hidden');
      });
    }
  }

  // 4. Steps / index / switcher mode for tiles & step paragraphs
  const tiles = CFG.tileSel ? [...blk.querySelectorAll(CFG.tileSel)] : [];
  if (
    tiles.length > 1 &&
    (CFG.mode === 'switcher' || CFG.mode === 'steps' || CFG.mode === 'gear')
  ) {
    let curTile = 0;
    const prevBtn = el('button', 'sm-ui-btn', '←');
    prevBtn.type = 'button';
    const nextBtn = el('button', 'sm-ui-btn', '→');
    nextBtn.type = 'button';
    const cnt = el('span', 'sm-ui-status', pad2(1) + ' / ' + pad2(tiles.length));
    bar.append(prevBtn, cnt, nextBtn);

    const syncTile = (idx) => {
      curTile = ((idx % tiles.length) + tiles.length) % tiles.length;
      cnt.textContent = pad2(curTile + 1) + ' / ' + pad2(tiles.length);
      tiles.forEach((t, i) => {
        t.classList.toggle('sm-ui-active-ring', i === curTile);
        t.setAttribute('aria-current', i === curTile ? 'true' : 'false');
      });
    };
    syncTile(0);
    on(prevBtn, 'click', () => syncTile(curTile - 1));
    on(nextBtn, 'click', () => syncTile(curTile + 1));
    tiles.forEach((t, i) => on(t, 'click', () => syncTile(i)));
    cleanups.push(() => {
      for (const t of tiles) {
        t.classList.remove('sm-ui-active-ring');
        t.removeAttribute('aria-current');
      }
    });
  }

  if (CFG.mode === 'gear' && tiles.length > 0) {
    const note = track(
      el(
        'p',
        'sm-ab-pin-note',
        L(
          '点击画面或切换按钮核查器材配置与手记。',
          '點選畫面或切換按鈕核查器材配置與手記。',
          'Select plate or controls to inspect gear notes.',
          '写真または上部ボタンで機材構成とノートを確認できます。',
        ),
      ),
    );
    bodyEl.append(note);
  }

  if (CFG.mode === 'index') {
    let compact = false;
    const densityBtn = el(
      'button',
      'sm-ui-btn',
      L('紧凑视图', '緊湊檢視', 'Compact Rows', 'コンパクト表示'),
    );
    densityBtn.type = 'button';
    setBtnState(densityBtn, 'aria-pressed', false);
    bar.append(densityBtn);
    on(densityBtn, 'click', () => {
      compact = !compact;
      setBtnState(densityBtn, 'aria-pressed', compact);
      blk.classList.toggle('sm-ui-compact', compact);
    });
    cleanups.push(() => blk.classList.remove('sm-ui-compact'));
  }

  // 5. One-click copy contact with navigator.clipboard.writeText + execCommand fallback + inline status
  const mailLink = [...blk.querySelectorAll('a[href]')].find((a) =>
    /^(mailto:|tel:)/i.test(a.getAttribute('href') || ''),
  );
  const copySource = mailLink
    ? (mailLink.getAttribute('href') || '').replace(/^(mailto:|tel:)/i, '').trim()
    : notesEl?.textContent?.trim() || proseEl?.textContent?.trim() || '';

  if (CFG.copy && copySource) {
    const copyBtn = el(
      'button',
      'sm-ui-btn',
      mailLink
        ? L('复制联络方式', '複製聯絡方式', 'Copy Contact', '連絡先をコピー')
        : L('复制简介摘要', '複製簡介摘要', 'Copy Info', '概要をコピー'),
    );
    copyBtn.type = 'button';
    const copyStatus = el('span', 'sm-ui-status', '');
    copyStatus.setAttribute('role', 'status');
    bar.append(copyBtn, copyStatus);

    on(copyBtn, 'click', async () => {
      let ok = false;
      try {
        if (win?.navigator?.clipboard?.writeText) {
          await win.navigator.clipboard.writeText(copySource);
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (!ok) {
        try {
          const ta = el('textarea', 'sm-ui-sr-copy');
          ta.value = copySource;
          blk.append(ta);
          ta.select();
          ok = Boolean(doc.execCommand && doc.execCommand('copy'));
          ta.remove();
        } catch {
          ok = false;
        }
      }
      copyStatus.textContent = ok
        ? L('已复制: ', '已複製: ', 'Copied: ', 'コピー済: ') + copySource.slice(0, 32)
        : L('请手动复制: ', '請手動複製: ', 'Copy manually: ', '手動でコピー: ') +
          copySource.slice(0, 32);
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        if (!destroyed) copyStatus.textContent = '';
      }, 2600);
    });
  }

  if (bar.childNodes.length > 0) {
    if (actionsEl && actionsEl.parentElement) {
      actionsEl.parentElement.insertBefore(bar, actionsEl.nextSibling);
    } else {
      bodyEl.append(bar);
    }
  } else {
    bar.remove();
  }

  const cleanup = () => {
    if (destroyed) return;
    destroyed = true;
    if (copyTimer) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
    closeDialog();
    while (cleanups.length) {
      const fn = cleanups.pop();
      try {
        fn();
      } catch {
        /* ignore */
      }
    }
    for (const n of created) {
      try {
        n.remove();
      } catch {
        /* ignore */
      }
    }
  };

  if (signal) {
    if (signal.aborted) cleanup();
    else signal.addEventListener('abort', cleanup, { once: true });
  }

  return cleanup;
}
