export function init({ root, params, signal, reducedMotion }) {
  const wrap = root.querySelector('.se-ict-wrap');
  const board = root.querySelector('.se-ict-board');
  if (!wrap || !board) return;

  const prints = [...board.querySelectorAll('.se-ict-print')];
  if (prints.length === 0) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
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
  let mode = params?.tableMode === 'grid' ? 'grid' : 'scattered';
  let topZ = prints.length + 2;
  let selectedIdx = 0;

  const toolbar = mk('div', 'se-ict-toolbar');
  const modes = mk('div', 'se-ict-modes');
  modes.setAttribute('role', 'group');
  modes.setAttribute(
    'aria-label',
    tr('样片排列方式', '樣片排列方式', 'Contact table layout', 'コンタクト台配置'),
  );

  const scatterBtn = mk('button', 'psb-mini-btn');
  scatterBtn.type = 'button';
  scatterBtn.textContent = tr('散落看片台', '散落看片台', 'Scatter Table', 'テーブル散布');

  const gridBtn = mk('button', 'psb-mini-btn');
  gridBtn.type = 'button';
  gridBtn.textContent = tr('网格对齐', '網格對齊', 'Align Grid', 'グリッド整列');

  const reshuffleBtn = mk('button', 'psb-mini-btn');
  reshuffleBtn.type = 'button';
  reshuffleBtn.textContent = tr('重新摊开', '重新攤開', 'Reshuffle', '並べ直す');

  modes.append(scatterBtn, gridBtn);
  toolbar.append(modes, reshuffleBtn);

  const statusBar = mk('div', 'se-ict-status');
  const statusCounter = mk('span', 'se-counter');
  const statusCaption = mk('span', 'se-caption');
  statusBar.append(statusCounter, statusCaption);

  wrap.insertBefore(toolbar, board);
  wrap.append(statusBar);

  const slots = prints.map((el, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const seedRot = ((i * 7) % 11) - 5;
    return {
      el,
      nx: Math.min(0.88, Math.max(0.04, 0.08 + col * 0.34 + (row % 2) * 0.06)),
      ny: Math.min(0.86, Math.max(0.05, 0.08 + row * 0.36 + (col % 2) * 0.05)),
      rot: seedRot,
      z: i + 1,
      counter:
        el.querySelector('.se-counter')?.textContent?.trim() || String(i + 1).padStart(2, '0'),
      caption: el.querySelector('.se-caption')?.textContent?.trim() || '',
    };
  });

  const applyPositions = () => {
    if (mode !== 'scattered') {
      board.classList.remove('is-scatter');
      prints.forEach((el) => {
        el.style.transform = '';
        el.style.zIndex = '';
      });
      return;
    }
    board.classList.add('is-scatter');
    const bw = board.clientWidth || 720;
    const bh = board.clientHeight || 480;
    slots.forEach((slot) => {
      const pw = slot.el.offsetWidth || 180;
      const ph = slot.el.offsetHeight || 150;
      const maxX = Math.max(8, bw - pw - 8);
      const maxY = Math.max(8, bh - ph - 8);
      const px = Math.round(Math.max(8, Math.min(maxX, slot.nx * maxX)));
      const py = Math.round(Math.max(8, Math.min(maxY, slot.ny * maxY)));
      slot.px = px;
      slot.py = py;
      slot.el.style.transform = `translate3d(${px}px, ${py}px, 0) rotate(${slot.rot}deg)`;
      slot.el.style.zIndex = String(slot.z);
    });
  };

  const selectSlot = (idx) => {
    selectedIdx = idx;
    topZ += 1;
    slots[idx].z = topZ;
    slots.forEach((slot, i) => {
      const isSel = i === idx;
      slot.el.setAttribute('data-selected', String(isSel));
      if (mode === 'scattered' && isSel) {
        slot.el.style.zIndex = String(slot.z);
      }
    });
    statusCounter.textContent = slots[idx].counter;
    statusCaption.textContent = slots[idx].caption;
  };

  const syncModeUI = () => {
    scatterBtn.setAttribute('aria-pressed', String(mode === 'scattered'));
    scatterBtn.classList.toggle('is-active', mode === 'scattered');
    gridBtn.setAttribute('aria-pressed', String(mode === 'grid'));
    gridBtn.classList.toggle('is-active', mode === 'grid');
    reshuffleBtn.hidden = mode !== 'scattered';
    applyPositions();
  };

  slots.forEach((slot, idx) => {
    let drag = null;
    slot.el.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        selectSlot(idx);
        if (mode !== 'scattered') return;
        const bw = board.clientWidth || 720;
        const bh = board.clientHeight || 480;
        const pw = slot.el.offsetWidth || 180;
        const ph = slot.el.offsetHeight || 150;
        drag = {
          id: e.pointerId,
          startX: e.clientX,
          startY: e.clientY,
          origX: slot.px ?? 0,
          origY: slot.py ?? 0,
          maxX: Math.max(8, bw - pw - 8),
          maxY: Math.max(8, bh - ph - 8),
          moved: false,
        };
      },
      { signal },
    );

    slot.el.addEventListener(
      'pointermove',
      (e) => {
        if (!drag || e.pointerId !== drag.id) return;
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (!drag.moved && Math.hypot(dx, dy) > 4) {
          drag.moved = true;
          slot.el.classList.add('is-dragging');
          try {
            slot.el.setPointerCapture?.(e.pointerId);
          } catch {
            // ignore
          }
        }
        if (!drag.moved) return;
        const nxPx = Math.max(8, Math.min(drag.maxX, drag.origX + dx));
        const nyPx = Math.max(8, Math.min(drag.maxY, drag.origY + dy));
        slot.px = nxPx;
        slot.py = nyPx;
        slot.nx = drag.maxX > 0 ? nxPx / drag.maxX : 0;
        slot.ny = drag.maxY > 0 ? nyPx / drag.maxY : 0;
        slot.el.style.transform = `translate3d(${Math.round(nxPx)}px, ${Math.round(nyPx)}px, 0) rotate(${slot.rot}deg)`;
      },
      { signal },
    );

    const endDrag = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      slot.el.classList.remove('is-dragging');
      drag = null;
    };
    slot.el.addEventListener('pointerup', endDrag, { signal });
    slot.el.addEventListener('pointercancel', endDrag, { signal });

    slot.el.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          selectSlot(idx);
        } else if (
          mode === 'scattered' &&
          ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)
        ) {
          e.preventDefault();
          const step = 0.05;
          if (e.key === 'ArrowLeft') slot.nx = Math.max(0.02, slot.nx - step);
          if (e.key === 'ArrowRight') slot.nx = Math.min(0.95, slot.nx + step);
          if (e.key === 'ArrowUp') slot.ny = Math.max(0.02, slot.ny - step);
          if (e.key === 'ArrowDown') slot.ny = Math.min(0.95, slot.ny + step);
          applyPositions();
        }
      },
      { signal },
    );
  });

  scatterBtn.addEventListener(
    'click',
    () => {
      mode = 'scattered';
      syncModeUI();
    },
    { signal },
  );

  gridBtn.addEventListener(
    'click',
    () => {
      mode = 'grid';
      syncModeUI();
    },
    { signal },
  );

  reshuffleBtn.addEventListener(
    'click',
    () => {
      mode = 'scattered';
      slots.forEach((slot, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const jx = (Math.random() - 0.5) * 0.2;
        const jy = (Math.random() - 0.5) * 0.22;
        slot.nx = Math.max(0.03, Math.min(0.92, 0.08 + col * 0.34 + jx));
        slot.ny = Math.max(0.04, Math.min(0.9, 0.08 + row * 0.34 + jy));
        slot.rot = Number(((Math.random() - 0.5) * 11).toFixed(1));
        slot.z = 1 + ((i + Math.floor(Math.random() * slots.length)) % slots.length);
      });
      topZ = slots.length + 3;
      syncModeUI();
      selectSlot(selectedIdx);
    },
    { signal },
  );

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      if (mode === 'scattered') applyPositions();
    });
    ro.observe(board);
  }
  if (reducedMotion) {
    prints.forEach((el) => {
      el.style.transition = 'none';
    });
  }

  selectSlot(0);
  syncModeUI();

  signal.addEventListener(
    'abort',
    () => {
      ro?.disconnect();
      toolbar.remove();
      statusBar.remove();
      board.classList.remove('is-scatter');
      prints.forEach((el) => {
        el.removeAttribute('data-selected');
        el.classList.remove('is-dragging');
        el.style.transform = '';
        el.style.zIndex = '';
        el.style.transition = '';
      });
    },
    { once: true },
  );
}
