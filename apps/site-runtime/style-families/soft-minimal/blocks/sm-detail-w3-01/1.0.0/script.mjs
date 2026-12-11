const CFG = {
  mode: 'drawer',
  itemSel: '.sm-dt12-stage',
  mediaSel: '.sm-dt12-media',
  capSel: '.sm-dt12-cap',
  exifSel: '.sm-dt12-exif',
  listSel: '.sm-dt12-list',
  drawerSel: '.sm-dt12-drawer',
  copyBtn: true,
  defaultOpen: true,
  barInsideList: false,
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

export function init({ root, params, signal, reducedMotion }) {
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

  const setVar = (target, name, val) => {
    if (!target) return;
    target.style.setProperty(name, val);
    if (inst && name.startsWith('--')) {
      target.style.setProperty('--' + inst + '-' + name.slice(2), val);
    }
  };

  const setBtnState = (btn, attr, active) => {
    if (!btn) return;
    btn.setAttribute(attr, active ? 'true' : 'false');
    btn.classList.toggle('is-active', Boolean(active));
  };

  const itemEls = [...blk.querySelectorAll(CFG.itemSel)];
  const imgs = itemEls
    .map((item, idx) => {
      const img = item.querySelector('img');
      if (!img) return null;
      const capEl = item.querySelector(CFG.capSel);
      const exifEl = item.querySelector(CFG.exifSel);
      const mediaEl = item.querySelector(CFG.mediaSel) || img.parentElement;
      const drawerEl = CFG.drawerSel ? item.querySelector(CFG.drawerSel) : null;
      return {
        idx,
        item,
        img,
        mediaEl,
        capEl,
        exifEl,
        drawerEl,
        caption: capEl ? capEl.textContent.trim() : img.getAttribute('alt') || '',
        exif: exifEl ? exifEl.textContent.trim() : '',
      };
    })
    .filter(Boolean);

  if (imgs.length === 0) {
    return () => {};
  }

  let activeIdx = 0;
  let activeDialog = null;
  let copyTimer = null;

  const closeDialog = () => {
    if (activeDialog) {
      if (activeDialog.open) activeDialog.close();
      activeDialog.remove();
      activeDialog = null;
    }
  };

  const openLightbox = (startIdx) => {
    closeDialog();
    let lbIdx = ((startIdx % imgs.length) + imgs.length) % imgs.length;
    const dlg = el('dialog', 'sm-lb-dialog');
    dlg.setAttribute('aria-label', L('大图检视', '大圖檢視', 'Plate inspection', '図版プレビュー'));

    const wrap = el('div', 'sm-lb-wrap');
    const head = el('div', 'sm-lb-head');
    const countEl = el('span', 'sm-ui-readout');
    const navGroup = el('div', 'sm-ui-group');
    const prevBtn = el('button', 'sm-ui-btn', '← ' + L('上一幅', '上一幅', 'Prev', '前へ'));
    prevBtn.type = 'button';
    const nextBtn = el('button', 'sm-ui-btn', L('下一幅', '下一幅', 'Next', '次へ') + ' →');
    nextBtn.type = 'button';
    const closeBtn = el('button', 'sm-ui-btn', L('关闭', '關閉', 'Close', '閉じる'));
    closeBtn.type = 'button';

    if (imgs.length <= 1) {
      prevBtn.hidden = true;
      nextBtn.hidden = true;
    }
    navGroup.append(prevBtn, nextBtn, closeBtn);
    head.append(countEl, navGroup);

    const stage = el('div', 'sm-lb-stage');
    const lbImg = el('img');
    stage.append(lbImg);

    const foot = el('div', 'sm-lb-foot');
    const capSpan = el('span', '');
    const exifSpan = el('span', 'sm-ui-readout');
    foot.append(capSpan, exifSpan);

    wrap.append(head, stage, foot);
    dlg.append(wrap);
    blk.append(dlg);
    activeDialog = dlg;

    const renderLb = () => {
      const cur = imgs[lbIdx];
      lbImg.src = pickHiResSrc(cur.img);
      lbImg.alt = cur.img.getAttribute('alt') || '';
      countEl.textContent = pad2(lbIdx + 1) + ' / ' + pad2(imgs.length);
      capSpan.textContent = cur.caption;
      exifSpan.textContent = cur.exif;
      foot.hidden = !cur.caption && !cur.exif;
    };

    const stepLb = (delta) => {
      lbIdx = (((lbIdx + delta) % imgs.length) + imgs.length) % imgs.length;
      renderLb();
    };

    const onKey = (ev) => {
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        stepLb(-1);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        stepLb(1);
      }
    };

    dlg.addEventListener('keydown', onKey);
    dlg.addEventListener('click', (ev) => {
      if (ev.target === dlg) closeDialog();
    });
    dlg.addEventListener('close', () => {
      dlg.removeEventListener('keydown', onKey);
      if (activeDialog === dlg) activeDialog = null;
      dlg.remove();
    });
    prevBtn.addEventListener('click', () => stepLb(-1));
    nextBtn.addEventListener('click', () => stepLb(1));
    closeBtn.addEventListener('click', closeDialog);

    renderLb();
    dlg.showModal();
  };

  const listEl = blk.querySelector(CFG.listSel) || imgs[0].item.parentElement;
  const bar = track(el('div', 'sm-ui-bar'));
  const leftGroup = el('div', 'sm-ui-group');
  const rightGroup = el('div', 'sm-ui-group');
  const counterEl = el('span', 'sm-ui-readout', pad2(1) + ' / ' + pad2(imgs.length));
  leftGroup.append(counterEl);

  let prevFrameBtn = null;
  let nextFrameBtn = null;
  if (imgs.length > 1) {
    prevFrameBtn = el('button', 'sm-ui-btn', '←');
    prevFrameBtn.type = 'button';
    prevFrameBtn.setAttribute('aria-label', L('上一幅', '上一幅', 'Previous plate', '前の図版へ'));
    nextFrameBtn = el('button', 'sm-ui-btn', '→');
    nextFrameBtn.type = 'button';
    nextFrameBtn.setAttribute('aria-label', L('下一幅', '下一幅', 'Next plate', '次の図版へ'));
    leftGroup.append(prevFrameBtn, nextFrameBtn);

    if (imgs.length <= 8) {
      for (let i = 0; i < imgs.length; i += 1) {
        const pill = el('button', 'sm-ui-btn', pad2(i + 1));
        pill.type = 'button';
        setBtnState(pill, 'aria-pressed', i === 0);
        pill.setAttribute('data-sm-jump', String(i));
        leftGroup.append(pill);
      }
    }
  }

  const lbOpenBtn = el(
    'button',
    'sm-ui-btn',
    L('大图检视', '大圖檢視', 'Inspect Plate', '拡大表示'),
  );
  lbOpenBtn.type = 'button';
  rightGroup.append(lbOpenBtn);

  const hasAnyExif = imgs.some((it) => Boolean(it.exifEl && it.exif));
  let exifVisible = params?.showExif !== false;
  let exifToggleBtn = null;
  if (hasAnyExif) {
    exifToggleBtn = el('button', 'sm-ui-btn', L('拍摄参数', '拍攝參數', 'EXIF', '撮影データ'));
    exifToggleBtn.type = 'button';
    setBtnState(exifToggleBtn, 'aria-pressed', exifVisible);
    rightGroup.append(exifToggleBtn);
    on(exifToggleBtn, 'click', () => {
      exifVisible = !exifVisible;
      setBtnState(exifToggleBtn, 'aria-pressed', exifVisible);
      for (const it of imgs) {
        if (it.exifEl) it.exifEl.classList.toggle('sm-ui-hidden', !exifVisible);
      }
    });
    cleanups.push(() => {
      for (const it of imgs) {
        if (it.exifEl) it.exifEl.classList.remove('sm-ui-hidden');
      }
    });
  }

  if (CFG.copyBtn && hasAnyExif) {
    const copyBtn = el(
      'button',
      'sm-ui-btn',
      L('复制参数', '複製參數', 'Copy Specs', '仕様をコピー'),
    );
    copyBtn.type = 'button';
    const copyStatus = el('span', 'sm-ui-status', '');
    copyStatus.setAttribute('role', 'status');
    rightGroup.append(copyBtn, copyStatus);

    on(copyBtn, 'click', async () => {
      const cur = imgs[activeIdx] || imgs[0];
      const text = [cur.caption, cur.exif].filter(Boolean).join(' · ');
      if (!text) return;
      let ok = false;
      try {
        if (win?.navigator?.clipboard?.writeText) {
          await win.navigator.clipboard.writeText(text);
          ok = true;
        }
      } catch {
        ok = false;
      }
      if (!ok) {
        try {
          const ta = el('textarea', 'sm-ui-sr-copy');
          ta.value = text;
          blk.append(ta);
          ta.select();
          ok = Boolean(doc.execCommand && doc.execCommand('copy'));
          ta.remove();
        } catch {
          ok = false;
        }
      }
      copyStatus.textContent = ok
        ? L('已复制', '已複製', 'Copied', 'コピー済')
        : L('请手动复制', '請手動複製', 'Select to copy', '手動でコピー');
      if (copyTimer) clearTimeout(copyTimer);
      copyTimer = setTimeout(() => {
        if (!destroyed) copyStatus.textContent = '';
      }, 2200);
    });
  }

  let loupeActive = false;
  let loupeBtn = null;
  let coordsReadout = null;
  const loupeLenses = [];

  if (CFG.mode === 'loupe-exif') {
    loupeBtn = el(
      'button',
      'sm-ui-btn',
      L('放大镜 2.4×', '放大鏡 2.4×', 'Loupe 2.4×', 'ルーペ 2.4×'),
    );
    loupeBtn.type = 'button';
    setBtnState(loupeBtn, 'aria-pressed', false);
    coordsReadout = el('span', 'sm-ui-readout', 'X 50% · Y 50%');
    rightGroup.append(loupeBtn, coordsReadout);

    for (const it of imgs) {
      if (!it.mediaEl) continue;
      it.mediaEl.classList.add('sm-loupe-host');
      const lens = track(el('div', 'sm-loupe-lens'));
      lens.setAttribute('data-visible', 'false');
      lens.setAttribute('aria-hidden', 'true');
      const lImg = el('img', 'sm-loupe-img');
      lImg.src = pickHiResSrc(it.img);
      lImg.alt = '';
      lens.append(lImg);
      it.mediaEl.append(lens);
      loupeLenses.push({ it, lens, lImg });

      const updateSpot = (clientX, clientY, show) => {
        const rect = it.mediaEl.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = Math.max(
          0,
          Math.min(100, Math.round(((clientX - rect.left) / rect.width) * 100)),
        );
        const y = Math.max(
          0,
          Math.min(100, Math.round(((clientY - rect.top) / rect.height) * 100)),
        );
        setVar(lImg, '--sm-lx', x + '%');
        setVar(lImg, '--sm-ly', y + '%');
        setVar(lImg, '--sm-lz', '2.4');
        coordsReadout.textContent = 'X ' + x + '% · Y ' + y + '%';
        if (show !== undefined) lens.setAttribute('data-visible', show ? 'true' : 'false');
      };

      on(it.mediaEl, 'pointermove', (ev) => {
        if (ev.pointerType === 'touch' && !loupeActive) return;
        updateSpot(ev.clientX, ev.clientY, true);
      });
      on(it.mediaEl, 'pointerleave', () => {
        if (!loupeActive) lens.setAttribute('data-visible', 'false');
      });
      on(it.mediaEl, 'pointerdown', (ev) => {
        if (ev.pointerType === 'touch' && loupeActive) {
          updateSpot(ev.clientX, ev.clientY, true);
        }
      });
    }

    on(loupeBtn, 'click', () => {
      loupeActive = !loupeActive;
      setBtnState(loupeBtn, 'aria-pressed', loupeActive);
      for (let i = 0; i < loupeLenses.length; i += 1) {
        const show = loupeActive && i === activeIdx;
        loupeLenses[i].lens.setAttribute('data-visible', show ? 'true' : 'false');
        if (show) {
          setVar(loupeLenses[i].lImg, '--sm-lx', '50%');
          setVar(loupeLenses[i].lImg, '--sm-ly', '50%');
          setVar(loupeLenses[i].lImg, '--sm-lz', '2.4');
        }
      }
    });
    cleanups.push(() => {
      for (const it of imgs) it.mediaEl?.classList.remove('sm-loupe-host');
    });
  }

  if (CFG.mode === 'drawer') {
    let drawerOpen = CFG.defaultOpen !== false;
    const drawerBtn = el(
      'button',
      'sm-ui-btn',
      L('档案注记', '檔案註記', 'Archive Notes', 'アーカイブノート'),
    );
    drawerBtn.type = 'button';
    setBtnState(drawerBtn, 'aria-expanded', drawerOpen);
    rightGroup.append(drawerBtn);

    const syncDrawer = () => {
      setBtnState(drawerBtn, 'aria-expanded', drawerOpen);
      for (const it of imgs) {
        if (it.drawerEl) it.drawerEl.classList.toggle('sm-drawer-collapsed', !drawerOpen);
      }
    };
    syncDrawer();
    on(drawerBtn, 'click', () => {
      drawerOpen = !drawerOpen;
      syncDrawer();
    });
    cleanups.push(() => {
      for (const it of imgs) it.drawerEl?.classList.remove('sm-drawer-collapsed');
    });
  }

  if (CFG.mode === 'hotspots') {
    const spots = [
      {
        x: 26,
        y: 38,
        tag: L('高光调', '高光調', 'Highlights', 'ハイライト'),
        note: L(
          '高光层次保留与亮部过渡检视点。',
          '高光層次保留與亮部過渡檢視點。',
          'Highlight roll-off and tonal preservation zone.',
          'ハイライト階調と明部のつながりを確認する領域。',
        ),
      },
      {
        x: 52,
        y: 50,
        tag: L('中心焦平面', '中心焦平面', 'Focal Plane', '焦点面'),
        note: L(
          '主体反差与镜头中心锐度核查点。',
          '主體反差與鏡頭中心銳度核查點。',
          'Primary focal plane and edge micro-contrast.',
          '主題のコントラストとレンズ中心解像を確認する領域。',
        ),
      },
      {
        x: 68,
        y: 54,
        tag: L('暗部层次', '暗部層次', 'Shadows', 'シャドウ'),
        note: L(
          '暗部细节与底片颗粒保留观察区。',
          '暗部細節與底片顆粒保留觀察區。',
          'Shadow density and grain structure zone.',
          '暗部の階調再現と粒状性を確認する領域。',
        ),
      },
    ];
    let markersOn = params?.showMarkers !== false;
    const markerToggle = el(
      'button',
      'sm-ui-btn',
      L('光学热区', '光學熱區', 'Hotspots', '注目エリア'),
    );
    markerToggle.type = 'button';
    setBtnState(markerToggle, 'aria-pressed', markersOn);
    rightGroup.append(markerToggle);

    const passiveDots = CFG.passiveDotsSel ? [...blk.querySelectorAll(CFG.passiveDotsSel)] : [];
    for (const d of passiveDots) d.classList.add('sm-ui-hidden');
    cleanups.push(() => {
      for (const d of passiveDots) d.classList.remove('sm-ui-hidden');
    });

    const layers = [];
    for (const it of imgs) {
      if (!it.mediaEl) continue;
      const layer = track(el('div', 'sm-hotspot-layer'));
      const noteBox = track(el('p', 'sm-hotspot-note', spots[0].tag + ' · ' + spots[0].note));
      const btns = [];
      spots.forEach((sp, sIdx) => {
        const b = el('button', 'sm-hotspot-btn', String(sIdx + 1));
        b.type = 'button';
        setBtnState(b, 'aria-pressed', sIdx === 0);
        b.setAttribute('aria-label', sp.tag);
        b.style.left = sp.x + '%';
        b.style.top = sp.y + '%';
        const selectSpot = () => {
          btns.forEach((x, xi) => setBtnState(x, 'aria-pressed', xi === sIdx));
          noteBox.textContent = sp.tag + ' · ' + sp.note;
        };
        on(b, 'click', (ev) => {
          ev.stopPropagation();
          selectSpot();
        });
        on(b, 'focus', selectSpot);
        btns.push(b);
        layer.append(b);
      });
      layer.hidden = !markersOn;
      noteBox.hidden = !markersOn;
      it.mediaEl.append(layer);
      it.item.append(noteBox);
      layers.push({ layer, noteBox });
    }
    on(markerToggle, 'click', () => {
      markersOn = !markersOn;
      setBtnState(markerToggle, 'aria-pressed', markersOn);
      for (const l of layers) {
        l.layer.hidden = !markersOn;
        l.noteBox.hidden = !markersOn;
      }
    });
  }

  if (CFG.mode === 'guides') {
    const guideCycle = ['none', 'thirds', 'golden'];
    const guideLabels = {
      none: L('构图线: 关', '構圖線: 關', 'Grid: Off', 'ガイド線: オフ'),
      thirds: L('构图线: 三分', '構圖線: 三分', 'Grid: Thirds', 'ガイド線: 三分割'),
      golden: L('构图线: 黄金', '構圖線: 黃金', 'Grid: Golden', 'ガイド線: 黄金比'),
    };
    let gIdx = Math.max(0, guideCycle.indexOf(String(params?.guideGrid || 'none')));
    const guideBtn = el('button', 'sm-ui-btn', guideLabels[guideCycle[gIdx]]);
    guideBtn.type = 'button';
    setBtnState(guideBtn, 'aria-pressed', gIdx > 0);
    rightGroup.append(guideBtn);

    const passiveGuides = CFG.passiveGuideSel ? [...blk.querySelectorAll(CFG.passiveGuideSel)] : [];
    for (const g of passiveGuides) g.classList.add('sm-ui-hidden');
    cleanups.push(() => {
      for (const g of passiveGuides) g.classList.remove('sm-ui-hidden');
    });

    const overlays = [];
    for (const it of imgs) {
      if (!it.mediaEl) continue;
      const ov = track(el('div', 'sm-guide-overlay'));
      ov.setAttribute('data-guide', guideCycle[gIdx]);
      ov.setAttribute('aria-hidden', 'true');
      it.mediaEl.append(ov);
      overlays.push(ov);
    }
    on(guideBtn, 'click', () => {
      gIdx = (gIdx + 1) % guideCycle.length;
      const mode = guideCycle[gIdx];
      guideBtn.textContent = guideLabels[mode];
      setBtnState(guideBtn, 'aria-pressed', gIdx > 0);
      for (const ov of overlays) ov.setAttribute('data-guide', mode);
    });
  }

  if (CFG.mode === 'pan-zoom') {
    const zooms = [1, 1.8, 2.5];
    let zIdx = 0;
    let panX = 0;
    let panY = 0;
    const zoomBtn = el('button', 'sm-ui-btn', '1.0×');
    zoomBtn.type = 'button';
    const resetBtn = el('button', 'sm-ui-btn', L('复位', '復位', 'Reset', 'リセット'));
    resetBtn.type = 'button';
    resetBtn.disabled = true;
    rightGroup.append(zoomBtn, resetBtn);

    const applyPan = () => {
      const z = zooms[zIdx];
      zoomBtn.textContent = z.toFixed(1) + '×';
      setBtnState(zoomBtn, 'aria-pressed', z > 1);
      resetBtn.disabled = z <= 1 && panX === 0 && panY === 0;
      for (const it of imgs) {
        if (!it.mediaEl) continue;
        it.mediaEl.classList.add('sm-pan-stage');
        it.mediaEl.setAttribute('data-zoomed', z > 1 ? 'true' : 'false');
        setVar(it.mediaEl, '--sm-pz', String(z));
        setVar(it.mediaEl, '--sm-px', Math.round(panX) + 'px');
        setVar(it.mediaEl, '--sm-py', Math.round(panY) + 'px');
      }
    };
    applyPan();

    on(zoomBtn, 'click', () => {
      zIdx = (zIdx + 1) % zooms.length;
      if (zIdx === 0) {
        panX = 0;
        panY = 0;
      }
      applyPan();
    });
    on(resetBtn, 'click', () => {
      zIdx = 0;
      panX = 0;
      panY = 0;
      applyPan();
    });

    for (const it of imgs) {
      if (!it.mediaEl) continue;
      let dragging = false;
      let sx = 0;
      let sy = 0;
      let bx = 0;
      let by = 0;
      on(it.mediaEl, 'pointerdown', (ev) => {
        if (zooms[zIdx] <= 1 || (ev.button && ev.button !== 0)) return;
        dragging = true;
        sx = ev.clientX;
        sy = ev.clientY;
        bx = panX;
        by = panY;
      });
      on(win, 'pointermove', (ev) => {
        if (!dragging) return;
        const limit = 160 * zooms[zIdx];
        panX = Math.max(-limit, Math.min(limit, bx + (ev.clientX - sx)));
        panY = Math.max(-limit, Math.min(limit, by + (ev.clientY - sy)));
        applyPan();
      });
      const stopDrag = () => {
        dragging = false;
      };
      on(win, 'pointerup', stopDrag);
      on(win, 'pointercancel', stopDrag);
    }
    cleanups.push(() => {
      for (const it of imgs) {
        it.mediaEl?.classList.remove('sm-pan-stage');
        it.mediaEl?.removeAttribute('data-zoomed');
      }
    });
  }

  bar.append(leftGroup, rightGroup);
  if (CFG.barInsideList && listEl) {
    listEl.prepend(bar);
  } else if (listEl && listEl.parentElement) {
    listEl.parentElement.insertBefore(bar, listEl);
  } else {
    blk.prepend(bar);
  }

  const syncActive = (nextIdx, scrollIntoView) => {
    activeIdx = ((nextIdx % imgs.length) + imgs.length) % imgs.length;
    counterEl.textContent = pad2(activeIdx + 1) + ' / ' + pad2(imgs.length);
    for (const btn of bar.querySelectorAll('[data-sm-jump]')) {
      setBtnState(btn, 'aria-pressed', Number(btn.getAttribute('data-sm-jump')) === activeIdx);
    }
    for (let i = 0; i < imgs.length; i += 1) {
      imgs[i].item.classList.toggle('sm-ui-active-ring', imgs.length > 1 && i === activeIdx);
    }
    if (CFG.mode === 'loupe-exif' && loupeActive) {
      for (let i = 0; i < loupeLenses.length; i += 1) {
        loupeLenses[i].lens.setAttribute('data-visible', i === activeIdx ? 'true' : 'false');
      }
    }
    if (scrollIntoView && !reducedMotion && imgs[activeIdx]?.item.scrollIntoView) {
      imgs[activeIdx].item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  };
  syncActive(0, false);

  if (prevFrameBtn) on(prevFrameBtn, 'click', () => syncActive(activeIdx - 1, true));
  if (nextFrameBtn) on(nextFrameBtn, 'click', () => syncActive(activeIdx + 1, true));
  for (const jumpBtn of bar.querySelectorAll('[data-sm-jump]')) {
    on(jumpBtn, 'click', () => syncActive(Number(jumpBtn.getAttribute('data-sm-jump')), true));
  }
  on(lbOpenBtn, 'click', () => openLightbox(activeIdx));

  for (const it of imgs) {
    on(it.img, 'click', () => {
      syncActive(it.idx, false);
      if (CFG.mode === 'pan-zoom' && it.mediaEl?.getAttribute('data-zoomed') === 'true') return;
      openLightbox(it.idx);
    });
  }

  if (CFG.mode === 'sidenote' && typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const found = imgs.find((x) => x.item === entry.target);
            if (found) syncActive(found.idx, false);
          }
        }
      },
      { threshold: 0.45 },
    );
    for (const it of imgs) io.observe(it.item);
    cleanups.push(() => io.disconnect());
  }

  if (imgs.length > 1) {
    if (!blk.hasAttribute('tabindex')) {
      blk.setAttribute('tabindex', '0');
      cleanups.push(() => blk.removeAttribute('tabindex'));
    }
    on(blk, 'keydown', (ev) => {
      if (activeDialog && activeDialog.open) return;
      if (ev.key === 'ArrowLeft') {
        ev.preventDefault();
        syncActive(activeIdx - 1, true);
      } else if (ev.key === 'ArrowRight') {
        ev.preventDefault();
        syncActive(activeIdx + 1, true);
      }
    });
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
    for (const it of imgs) {
      it.item.classList.remove('sm-ui-active-ring');
    }
  };

  if (signal) {
    if (signal.aborted) cleanup();
    else signal.addEventListener('abort', cleanup, { once: true });
  }

  return cleanup;
}
