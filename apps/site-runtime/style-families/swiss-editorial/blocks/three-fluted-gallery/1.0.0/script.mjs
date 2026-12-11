function parseHighestSrc(img) {
  const rawSet = img.getAttribute('srcset') || '';
  let bestUrl = '';
  let bestW = -1;
  for (const part of rawSet.split(',')) {
    const tokens = part.trim().split(/\s+/);
    const url = tokens[0];
    if (!url) continue;
    const match = (tokens[1] || '').match(/^(\d+)w$/);
    const w = match ? Number(match[1]) : 0;
    if (w >= bestW) {
      bestW = w;
      bestUrl = url;
    }
  }
  return bestUrl || img.currentSrc || img.getAttribute('src') || '';
}

function getLinearPalette() {
  const isLight = document.body?.dataset?.psbLight === 'true';
  return isLight ? { emptyRgb: [0.87, 0.86, 0.83] } : { emptyRgb: [0.06, 0.065, 0.08] };
}

export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const THREE = globalThis.THREE;
  if (!THREE) return;

  const blockRoot = root.querySelector('.se-tfl');
  const ssrPassage = root.querySelector('.se-tfl-passage');
  if (!blockRoot || !ssrPassage) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };

  const items = [...ssrPassage.querySelectorAll('.se-tfl-card')]
    .map((node, idx) => {
      const img = node.querySelector('img');
      const src = img?.currentSrc || img?.getAttribute('src') || '';
      if (!img || !src) return null;
      const w = Number(img.getAttribute('width')) || img.naturalWidth || 1440;
      const h = Number(img.getAttribute('height')) || img.naturalHeight || 960;
      const counter =
        node.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
      const caption = node.querySelector('.se-caption')?.textContent?.trim() || '';
      const exifLine = node.querySelector('.se-exif')?.textContent?.trim() || '';
      return {
        src,
        highSrc: parseHighestSrc(img),
        alt: img.getAttribute('alt') || caption || '',
        w,
        h,
        counter,
        caption,
        exifLine,
      };
    })
    .filter(Boolean);

  if (items.length === 0) return;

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
  let ribBroad = params?.ribPitch === 'broad';
  let apertureMode = params?.apertureWidth === 'wide' ? 'wide' : 'center';
  let activeIdx = items.length > 2 ? 1 : 0;

  const shell = mk('div', 'se-3d-shell');
  const stageEl = mk('div', 'se-3d-passage-stage');
  stageEl.tabIndex = 0;
  stageEl.setAttribute(
    'aria-label',
    tr(
      '多图长虹玻璃动态画廊，左右拖拽滑动画卷穿过玻璃展窗',
      '多圖長虹玻璃動態畫廊，左右拖曳滑動畫卷穿過玻璃展窗',
      'Kinetic fluted glass reel; drag horizontally to glide frames across clear viewing window',
      'リブガラス動的ギャラリー・左右ドラッグで作品を覗き窓へ送る',
    ),
  );
  const canvasEl = mk('canvas', 'se-3d-canvas');
  stageEl.append(canvasEl);

  const probe = document.createElement('canvas');
  const probeGl =
    probe.getContext('webgl2') ||
    probe.getContext('webgl') ||
    probe.getContext('experimental-webgl');
  if (!probeGl) return;
  probeGl.getExtension?.('WEBGL_lose_context')?.loseContext?.();

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  } catch {
    return;
  }

  const bar = mk('div', 'se-3d-bar');
  const copyBox = mk('div', 'se-3d-copy');
  const counterEl = mk('span', 'se-counter');
  const captionEl = mk('span', 'se-caption');
  const exifEl = mk('span', 'se-exif');
  copyBox.append(counterEl, captionEl, exifEl);

  const ctrls = mk('div', 'se-3d-ctrls');
  const tabsWrap = mk('div', 'se-3d-tabs');
  tabsWrap.setAttribute('role', 'group');
  tabsWrap.setAttribute('aria-label', tr('切换画幅', '切換畫幅', 'Select frame', '作品を切替'));

  const tabBtns = items.map((it, idx) => {
    const btn = mk('button', 'psb-mini-btn');
    btn.type = 'button';
    btn.textContent = String(idx + 1).padStart(2, '0');
    btn.setAttribute('aria-pressed', String(idx === activeIdx));
    btn.classList.toggle('is-active', idx === activeIdx);
    btn.setAttribute('aria-label', it.caption || `${tr('第', '第', 'Plate ', '作品 ')}${idx + 1}`);
    tabsWrap.append(btn);
    return btn;
  });

  const actsWrap = mk('div', 'se-3d-acts');
  const prevBtn = mk('button', 'psb-mini-btn');
  prevBtn.type = 'button';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', tr('上一幅', '上一幅', 'Previous', '前へ'));

  const nextBtn = mk('button', 'psb-mini-btn');
  nextBtn.type = 'button';
  nextBtn.textContent = '→';
  nextBtn.setAttribute('aria-label', tr('下一幅', '下一幅', 'Next', '次へ'));

  const apBtn = mk('button', 'psb-mini-btn');
  apBtn.type = 'button';
  apBtn.setAttribute('aria-pressed', String(apertureMode === 'wide'));
  apBtn.classList.toggle('is-active', apertureMode === 'wide');
  apBtn.textContent = tr('宽幅展窗', '寬幅展窗', 'Wide Window', 'ワイド窓');

  actsWrap.append(apBtn);
  if (items.length > 1) {
    actsWrap.append(prevBtn, nextBtn);
    ctrls.append(tabsWrap);
  }
  ctrls.append(actsWrap);
  bar.append(copyBox, ctrls);
  shell.append(stageEl, bar);

  ssrPassage.replaceWith(shell);

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const uniforms = {
    uTexPrev: { value: null },
    uTexCurr: { value: null },
    uTexNext: { value: null },
    uHasPrev: { value: 0 },
    uHasCurr: { value: 0 },
    uHasNext: { value: 0 },
    uSizePrev: { value: new THREE.Vector2(1440, 960) },
    uSizeCurr: { value: new THREE.Vector2(1440, 960) },
    uSizeNext: { value: new THREE.Vector2(1440, 960) },
    uCanvasSize: { value: new THREE.Vector2(960, 540) },
    uEmptyColor: { value: new THREE.Color(...getLinearPalette().emptyRgb) },
    uFrac: { value: 0 },
    uWinBounds: {
      value:
        apertureMode === 'wide' ? new THREE.Vector2(0.16, 0.84) : new THREE.Vector2(0.24, 0.76),
    },
    uRibs: { value: ribBroad ? 18.0 : 38.0 },
    uAmp: { value: ribBroad ? 0.026 : 0.015 },
    uPointer: { value: new THREE.Vector2(0.5, 0.5) },
  };

  const vert = `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `;

  const frag = `
    precision highp float;
    uniform sampler2D uTexPrev;
    uniform sampler2D uTexCurr;
    uniform sampler2D uTexNext;
    uniform float uHasPrev;
    uniform float uHasCurr;
    uniform float uHasNext;
    uniform vec2 uSizePrev;
    uniform vec2 uSizeCurr;
    uniform vec2 uSizeNext;
    uniform vec2 uCanvasSize;
    uniform vec3 uEmptyColor;
    uniform float uFrac;
    uniform vec2 uWinBounds;
    uniform float uRibs;
    uniform float uAmp;
    uniform vec2 uPointer;
    varying vec2 vUv;

    vec2 coverCardUv(vec2 localUv, vec2 slotPx, vec2 texSize) {
      float slotAsp = slotPx.x / max(1.0, slotPx.y);
      float texAsp = texSize.x / max(1.0, texSize.y);
      vec2 sc = vec2(1.0);
      if (slotAsp > texAsp) sc.y = texAsp / slotAsp;
      else sc.x = slotAsp / texAsp;
      return (localUv - 0.5) * sc + 0.5;
    }

    vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
    vec3 toSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

    vec3 sampleReel(vec2 uv) {
      float slotW = 0.56;
      float gap = 0.025;
      float stepW = slotW + gap;
      float winCenter = (uWinBounds.x + uWinBounds.y) * 0.5;
      float relX = (uv.x - winCenter) + uFrac * stepW;
      vec2 slotPx = vec2(slotW * uCanvasSize.x, uCanvasSize.y);
      if (abs(relX) <= slotW * 0.5) {
        if (uHasCurr < 0.5) return uEmptyColor;
        vec2 luv = vec2(relX / slotW + 0.5, uv.y);
        return toLinear(texture2D(uTexCurr, clamp(coverCardUv(luv, slotPx, uSizeCurr), 0.001, 0.999)).rgb);
      } else if (relX < -slotW * 0.5 - gap && relX >= -slotW * 1.5 - gap) {
        if (uHasPrev < 0.5) return uEmptyColor;
        vec2 luv = vec2((relX + stepW) / slotW + 0.5, uv.y);
        return toLinear(texture2D(uTexPrev, clamp(coverCardUv(luv, slotPx, uSizePrev), 0.001, 0.999)).rgb);
      } else if (relX > slotW * 0.5 + gap && relX <= slotW * 1.5 + gap) {
        if (uHasNext < 0.5) return uEmptyColor;
        vec2 luv = vec2((relX - stepW) / slotW + 0.5, uv.y);
        return toLinear(texture2D(uTexNext, clamp(coverCardUv(luv, slotPx, uSizeNext), 0.001, 0.999)).rgb);
      }
      return uEmptyColor;
    }

    void main() {
      vec3 clearCol = sampleReel(vUv);
      float inClear = step(uWinBounds.x, vUv.x) * step(vUv.x, uWinBounds.y);
      vec3 outCol = clearCol;
      if (inClear < 0.5) {
        float phase = (vUv.x - 0.5) * uRibs * 6.2831853;
        float slope = cos(phase);
        float crest = sin(phase);
        float dispX = -slope * uAmp + crest * uAmp * 0.24;
        float dispY = slope * 0.0022;
        float vBlur = 0.007;
        vec3 cR = sampleReel(vec2(clamp(vUv.x + dispX * 1.035, 0.001, 0.999), vUv.y + dispY));
        vec3 cG = sampleReel(vec2(clamp(vUv.x + dispX, 0.001, 0.999), vUv.y + dispY));
        vec3 cB = sampleReel(vec2(clamp(vUv.x + dispX * 0.965, 0.001, 0.999), vUv.y - dispY));
        vec3 cTop = sampleReel(vec2(clamp(vUv.x + dispX * 0.94, 0.001, 0.999), clamp(vUv.y + vBlur, 0.001, 0.999)));
        vec3 cBot = sampleReel(vec2(clamp(vUv.x + dispX * 0.94, 0.001, 0.999), clamp(vUv.y - vBlur, 0.001, 0.999)));
        vec3 glassCol = mix(vec3(cR.r, cG.g, cB.b), 0.5 * (cTop + cBot), 0.44);
        glassCol *= vec3(0.955, 0.99, 0.975);
        vec3 N = normalize(vec3(slope * 0.62, 0.06 * sin(vUv.y * 10.0), 1.0));
        vec3 L = normalize(vec3((uPointer.x - 0.5) * 1.5 + 0.2, 0.52, 1.0));
        vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
        float spec = pow(max(0.0, dot(N, H)), 24.0) * 0.16 + pow(abs(slope), 6.0) * 0.015;
        outCol = glassCol + vec3(spec);
      }
      if (uWinBounds.x > 0.01) {
        float dLeft = (vUv.x - uWinBounds.x) * uCanvasSize.x;
        if (dLeft <= 0.0 && dLeft > -2.2) outCol += vec3(0.28) * (1.0 - smoothstep(0.0, 2.2, -dLeft));
        else if (dLeft > 0.0 && dLeft < 8.5) outCol *= mix(1.0, 0.74, 1.0 - smoothstep(0.0, 8.5, dLeft));
      }
      if (uWinBounds.y < 0.99) {
        float dRight = (uWinBounds.y - vUv.x) * uCanvasSize.x;
        if (dRight <= 0.0 && dRight > -2.2) outCol += vec3(0.28) * (1.0 - smoothstep(0.0, 2.2, -dRight));
        else if (dRight > 0.0 && dRight < 8.5) outCol *= mix(1.0, 0.74, 1.0 - smoothstep(0.0, 8.5, dRight));
      }
      gl_FragColor = vec4(toSrgb(outCol), 1.0);
    }
  `;

  const geo = new THREE.PlaneGeometry(2, 2);
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vert,
    fragmentShader: frag,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
  scene.add(new THREE.Mesh(geo, mat));

  const slotTextures = new Array(items.length).fill(null);
  const slotSizes = items.map((it) => new THREE.Vector2(it.w, it.h));
  let curPos = activeIdx;
  let targetPos = activeIdx;
  let releaseVel = 0;
  let drag = null;
  let rafId = 0;
  let lastMs = performance.now();
  let isVisible = true;
  let disposed = false;

  const syncMeta = (idx) => {
    activeIdx = Math.max(0, Math.min(items.length - 1, idx));
    const it = items[activeIdx];
    counterEl.textContent = it.counter;
    captionEl.textContent = it.caption;
    exifEl.textContent = it.exifLine;
    tabBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === activeIdx));
      b.classList.toggle('is-active', i === activeIdx);
    });
  };

  const bindTriplet = (baseIdx) => {
    const bindOne = (idx, mapU, hasU, sizeU) => {
      if (idx >= 0 && idx < slotTextures.length && slotTextures[idx]) {
        mapU.value = slotTextures[idx];
        sizeU.value.copy(slotSizes[idx]);
        hasU.value = 1;
      } else {
        hasU.value = 0;
      }
    };
    bindOne(baseIdx - 1, uniforms.uTexPrev, uniforms.uHasPrev, uniforms.uSizePrev);
    bindOne(baseIdx, uniforms.uTexCurr, uniforms.uHasCurr, uniforms.uSizeCurr);
    bindOne(baseIdx + 1, uniforms.uTexNext, uniforms.uHasNext, uniforms.uSizeNext);
  };

  const requestDraw = () => {
    if (disposed || rafId || !isVisible) return;
    rafId = requestAnimationFrame(tick);
  };

  function tick(now) {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt = Math.min(0.05, Math.max(0.004, (now - lastMs) / 1000));
    lastMs = now;
    const maxIdx = Math.max(0, items.length - 1);
    let moving = false;

    if (!drag) {
      if (Math.abs(releaseVel) > 0.02) {
        targetPos = Math.max(0, Math.min(maxIdx, targetPos + releaseVel * dt));
        releaseVel *= 0.9;
        if (Math.abs(releaseVel) < 0.2) {
          releaseVel = 0;
          targetPos = Math.round(targetPos);
          syncMeta(targetPos);
        }
        moving = true;
      }
      const diff = targetPos - curPos;
      if (Math.abs(diff) > 0.0006) {
        curPos += diff * Math.min(1.0, dt * 9.5);
        moving = true;
      } else {
        curPos = targetPos;
      }
    }

    const base = Math.max(0, Math.min(maxIdx, Math.round(curPos)));
    bindTriplet(base);
    uniforms.uFrac.value = curPos - base;
    renderer.render(scene, camera);
    if (moving) requestDraw();
  }

  const stepTo = (idx) => {
    const clamped = Math.max(0, Math.min(items.length - 1, idx));
    targetPos = clamped;
    releaseVel = 0;
    syncMeta(clamped);
    requestDraw();
  };

  items.forEach((it, idx) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.generateMipmaps = true;
      tex.anisotropy = Math.min(4, renderer.capabilities?.getMaxAnisotropy?.() || 1);
      tex.needsUpdate = true;
      slotTextures[idx] = tex;
      slotSizes[idx].set(img.naturalWidth || it.w, img.naturalHeight || it.h);
      requestDraw();
    };
    img.src = it.highSrc;
  });

  const resize = () => {
    if (disposed) return;
    const w = Math.max(240, stageEl.clientWidth || 960);
    const h = Math.max(180, stageEl.clientHeight || 540);
    renderer.setSize(w, h, false);
    uniforms.uCanvasSize.value.set(w, h);
    requestDraw();
  };

  stageEl.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      drag = {
        id: e.pointerId,
        startX: e.clientX,
        lastX: e.clientX,
        lastT: performance.now(),
        startPos: curPos,
        vel: 0,
        moved: false,
      };
      releaseVel = 0;
      stageEl.classList.add('is-dragging');
      try {
        stageEl.setPointerCapture?.(e.pointerId);
      } catch {
        // ignore
      }
    },
    { signal },
  );

  stageEl.addEventListener(
    'pointermove',
    (e) => {
      const rect = stageEl.getBoundingClientRect();
      const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
      const ny = Math.max(0, Math.min(1, 1.0 - (e.clientY - rect.top) / Math.max(1, rect.height)));
      uniforms.uPointer.value.set(nx, ny);
      if (drag && e.pointerId === drag.id) {
        const dxTotal = e.clientX - drag.startX;
        if (Math.abs(dxTotal) > 6) drag.moved = true;
        const slotPx = Math.max(180, rect.width * 0.585);
        const now = performance.now();
        const dt = Math.max(0.008, (now - drag.lastT) / 1000);
        const dPos = -(e.clientX - drag.lastX) / slotPx;
        drag.vel = drag.vel * 0.55 + (dPos / dt) * 0.45;
        drag.lastX = e.clientX;
        drag.lastT = now;
        const maxIdx = Math.max(0, items.length - 1);
        curPos = Math.max(-0.18, Math.min(maxIdx + 0.18, drag.startPos - dxTotal / slotPx));
        targetPos = curPos;
        const nearIdx = Math.max(0, Math.min(maxIdx, Math.round(curPos)));
        if (nearIdx !== activeIdx) syncMeta(nearIdx);
      }
      requestDraw();
    },
    { signal },
  );

  const finishDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dInfo = drag;
    drag = null;
    stageEl.classList.remove('is-dragging');
    if (dInfo.moved) {
      if (Math.abs(dInfo.vel) > 0.35) {
        releaseVel = Math.max(-4.5, Math.min(4.5, dInfo.vel * 0.72));
      } else {
        stepTo(Math.round(curPos));
      }
      requestDraw();
    }
  };
  stageEl.addEventListener('pointerup', finishDrag, { signal });
  stageEl.addEventListener('pointercancel', finishDrag, { signal });

  stageEl.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepTo(activeIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepTo(activeIdx - 1);
      }
    },
    { signal },
  );

  apBtn.addEventListener(
    'click',
    () => {
      apertureMode = apertureMode === 'wide' ? 'center' : 'wide';
      apBtn.setAttribute('aria-pressed', String(apertureMode === 'wide'));
      apBtn.classList.toggle('is-active', apertureMode === 'wide');
      if (apertureMode === 'wide') uniforms.uWinBounds.value.set(0.16, 0.84);
      else uniforms.uWinBounds.value.set(0.24, 0.76);
      requestDraw();
    },
    { signal },
  );

  prevBtn.addEventListener('click', () => stepTo(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => stepTo(activeIdx + 1), { signal });
  tabBtns.forEach((btn, idx) => btn.addEventListener('click', () => stepTo(idx), { signal }));

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(resize);
    ro.observe(stageEl);
  }
  let io = null;
  if (typeof IntersectionObserver !== 'undefined') {
    io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        isVisible = entry ? entry.isIntersecting : true;
        if (isVisible) requestDraw();
      },
      { threshold: 0.02 },
    );
    io.observe(stageEl);
  }
  let mo = null;
  if (typeof MutationObserver !== 'undefined' && document.body) {
    mo = new MutationObserver(() => {
      uniforms.uEmptyColor.value.setRGB(...getLinearPalette().emptyRgb);
      requestDraw();
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-psb-light'] });
  }

  syncMeta(activeIdx);
  resize();
  requestDraw();

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      io?.disconnect();
      mo?.disconnect();
      slotTextures.forEach((t) => {
        try {
          t?.dispose();
        } catch {
          // ignore
        }
      });
      geo.dispose();
      mat.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      shell.replaceWith(ssrPassage);
    },
    { once: true },
  );
}
