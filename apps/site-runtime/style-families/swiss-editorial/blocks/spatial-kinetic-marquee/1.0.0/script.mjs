export function init({ root, params, signal, reducedMotion }) {
  const section = root.querySelector('.se-skm');
  if (!section) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const stampTree = (node) => {
    if (!inst || !node) return node;
    if (node.nodeType === 1) {
      node.setAttribute('data-psb-instance', inst);
      node.querySelectorAll('*').forEach((child) => child.setAttribute('data-psb-instance', inst));
    }
    return node;
  };
  const make = (tag, cls, text) => {
    let el;
    if (tag === 'button') el = document.createElement('button');
    else if (tag === 'span') el = document.createElement('span');
    else el = document.createElement('div');
    stampTree(el);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };

  const stage = section.querySelector('.se-skm-stage');
  const track = section.querySelector('.se-skm-track');
  const origCards = Array.from(section.querySelectorAll('.se-skm-card'));
  if (!stage || !track || origCards.length < 3 || reducedMotion) return;

  let clones = [];
  let rafId = 0;
  let lastTs = 0;
  let offset = 0;
  let scrollBoost = 0;
  let lastScrollY = window.scrollY || 0;
  let hovered = false;
  let userPaused = false;
  let activeDesktop = false;

  const bar = make('div', 'se-skm-bar');
  const statusEl = make('span', '', `RIBBON · ${String(origCards.length).padStart(2, '0')} PLATES`);
  const toggleBtn = make('button', 'se-skm-toggle', 'PAUSE');
  toggleBtn.type = 'button';
  toggleBtn.setAttribute('aria-pressed', 'false');
  toggleBtn.setAttribute('data-pressed', 'false');
  toggleBtn.addEventListener(
    'click',
    () => {
      userPaused = !userPaused;
      toggleBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
      toggleBtn.setAttribute('data-pressed', userPaused ? 'true' : 'false');
      toggleBtn.textContent = userPaused ? 'PLAY' : 'PAUSE';
    },
    { signal },
  );
  bar.append(statusEl, toggleBtn);
  section.insertBefore(bar, stage);

  function mountClones() {
    if (clones.length) return;
    clones = origCards.map((card) => {
      const c = card.cloneNode(true);
      c.setAttribute('aria-hidden', 'true');
      c.removeAttribute('tabindex');
      c.querySelectorAll('a, button').forEach((el) => {
        el.setAttribute('tabindex', '-1');
      });
      stampTree(c);
      track.appendChild(c);
      return c;
    });
  }

  function unmountClones() {
    clones.forEach((c) => c.remove());
    clones = [];
    track.style.transform = '';
    offset = 0;
  }

  function evaluateLayout() {
    const isDesktop = window.innerWidth >= 768;
    if (isDesktop && !activeDesktop) {
      activeDesktop = true;
      section.classList.add('se-js-active');
      mountClones();
      bar.hidden = false;
      lastTs = 0;
      if (!rafId) rafId = requestAnimationFrame(tick);
    } else if (!isDesktop && activeDesktop) {
      activeDesktop = false;
      section.classList.remove('se-js-active');
      bar.hidden = true;
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      unmountClones();
    }
  }

  function tick(ts) {
    if (!activeDesktop) {
      rafId = 0;
      return;
    }
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    const brisk = (params?.ribbonTempo || section.dataset.psbParamRibbontempo) === 'brisk';
    const baseSpeed = brisk ? 68 : 34;

    if (!userPaused && !hovered) {
      offset += (baseSpeed + scrollBoost) * dt;
    } else if (scrollBoost > 0.5 && !userPaused) {
      offset += scrollBoost * dt;
    }
    scrollBoost *= 0.9;

    const halfWidth = track.scrollWidth / 2;
    if (halfWidth > 40) {
      offset = offset % halfWidth;
      track.style.transform = `translate3d(${(-offset).toFixed(1)}px, 0, 0)`;
    }

    rafId = requestAnimationFrame(tick);
  }

  stage.addEventListener(
    'pointerenter',
    () => {
      hovered = true;
    },
    { signal },
  );
  stage.addEventListener(
    'pointerleave',
    () => {
      hovered = false;
    },
    { signal },
  );
  stage.addEventListener(
    'focusin',
    () => {
      hovered = true;
    },
    { signal },
  );
  stage.addEventListener(
    'focusout',
    () => {
      hovered = false;
    },
    { signal },
  );

  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY || 0;
      const dy = Math.abs(y - lastScrollY);
      lastScrollY = y;
      scrollBoost = Math.min(260, scrollBoost + dy * 1.4);
    },
    { passive: true, signal },
  );
  window.addEventListener('resize', evaluateLayout, { passive: true, signal });

  evaluateLayout();

  signal.addEventListener(
    'abort',
    () => {
      if (rafId) cancelAnimationFrame(rafId);
      section.classList.remove('se-js-active');
      bar.remove();
      unmountClones();
    },
    { once: true },
  );
}
