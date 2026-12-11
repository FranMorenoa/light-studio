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

function linRgb(rgb) {
  return [Math.pow(rgb[0], 2.2), Math.pow(rgb[1], 2.2), Math.pow(rgb[2], 2.2)];
}

function getLinearPalette() {
  const isLight = document.body?.dataset?.psbLight === 'true';
  return isLight
    ? {
        emptyRgb: linRgb([0.89, 0.87, 0.82]),
        matRgb: linRgb([0.96, 0.946, 0.915]),
        bevelRgb: linRgb([1.0, 0.996, 0.98]),
        creaseRgb: linRgb([0.8, 0.77, 0.71]),
        shadowRgb: [0.09, 0.075, 0.05],
        shadowOpacity: 0.22,
      }
    : {
        emptyRgb: linRgb([0.09, 0.1, 0.12]),
        matRgb: linRgb([0.105, 0.108, 0.116]),
        bevelRgb: linRgb([0.22, 0.225, 0.24]),
        creaseRgb: linRgb([0.045, 0.048, 0.055]),
        shadowRgb: [0.0, 0.0, 0.0],
        shadowOpacity: 0.56,
      };
}

export function init({ root, params, signal, reducedMotion }) {
  if (reducedMotion) return;
  const THREE = globalThis.THREE;
  if (!THREE) return;

  const blockRoot = root.querySelector('.se-tkr');
  const ssrStage = root.querySelector('.se-tkr-stage');
  if (!blockRoot || !ssrStage) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };

  const items = [...ssrStage.querySelectorAll('.se-tkr-leaf')]
    .map((node, idx) => {
      const img = node.querySelector('img');
      const src = img?.currentSrc || img?.getAttribute('src') || '';
      if (!img || !src) return null;
      const w = Number(img.getAttribute('width')) || img.naturalWidth || 1440;
      const h = Number(img.getAttribute('height')) || img.naturalHeight || 960;
      const counter =
        node.querySelector('.se-counter')?.textContent?.trim() || String(idx + 1).padStart(2, '0');
      const caption = node.querySelector('.se-caption')?.textContent?.trim() || '';
      return {
        src,
        highSrc: parseHighestSrc(img),
        alt: img.getAttribute('alt') || caption || '',
        w,
        h,
        ratio: Math.max(0.5, Math.min(2.4, w / Math.max(1, h))),
        counter,
        caption,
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
  let flexMode = params?.ribbonFlex === 'curved' ? 'curved' : 'subtle';
  let activeIdx = items.length > 2 ? Math.min(items.length - 1, 1) : 0;

  const shell = mk('div', 'se-3d-shell');
  const stageEl = mk('div', 'se-3d-ribbon-stage');
  stageEl.tabIndex = 0;
  stageEl.setAttribute(
    'aria-label',
    tr(
      '惯性弯曲照片长卷，按住左右拖拽看画面随速度物理弓弯',
      '慣性彎曲照片長捲，按住左右拖曳看畫面隨速度物理弓彎',
      'Kinetic curved photo ribbon; drag horizontally to bow frames under momentum',
      '慣性湾曲フォトリボン・左右ドラッグの速度に応じて物理的にしなる',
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
      alpha: true,
      premultipliedAlpha: true,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2));
  } catch {
    return;
  }

  const bar = mk('div', 'se-3d-bar');
  const copyBox = mk('div', 'se-3d-copy');
  const counterEl = mk('span', 'se-counter');
  const captionEl = mk('span', 'se-caption');
  copyBox.append(counterEl, captionEl);

  const ctrls = mk('div', 'se-3d-ctrls');
  const tabsWrap = mk('div', 'se-3d-tabs');
  tabsWrap.setAttribute('role', 'group');
  tabsWrap.setAttribute(
    'aria-label',
    tr('定位长卷印片', '定位長捲印片', 'Jump to print', 'プリントへ移動'),
  );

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
  const flexBtn = mk('button', 'psb-mini-btn');
  flexBtn.type = 'button';
  flexBtn.setAttribute('aria-pressed', String(flexMode === 'curved'));
  flexBtn.classList.toggle('is-active', flexMode === 'curved');
  flexBtn.textContent = tr('强弹性弓弯', '強彈性弓彎', 'Elastic Bow', '強い弾性湾曲');

  const prevBtn = mk('button', 'psb-mini-btn');
  prevBtn.type = 'button';
  prevBtn.textContent = '←';
  prevBtn.setAttribute('aria-label', tr('上一张', '上一張', 'Previous', '前へ'));

  const nextBtn = mk('button', 'psb-mini-btn');
  nextBtn.type = 'button';
  nextBtn.textContent = '→';
  nextBtn.setAttribute('aria-label', tr('下一张', '下一張', 'Next', '次へ'));

  actsWrap.append(flexBtn);
  if (items.length > 1) {
    actsWrap.append(prevBtn, nextBtn);
    ctrls.append(tabsWrap);
  }
  ctrls.append(actsWrap);
  bar.append(copyBox, ctrls);
  shell.append(stageEl, bar);

  ssrStage.replaceWith(shell);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(28, 2.2, 0.1, 20);
  camera.position.set(0, 0, 2.65);

  const rbVert = `
    uniform vec2 uSize;
    uniform float uVel;
    uniform float uFlexScale;
    uniform float uFocusWeight;
    varying vec2 vUv;
    varying vec3 vNormalDir;
    varying float vBow;

    vec3 deform(vec2 uv) {
      vec2 p = (uv - 0.5) * uSize;
      float vClamped = clamp(uVel * uFlexScale, -0.46, 0.46);
      float bow = sin(uv.x * 3.14159265) * abs(vClamped) * 0.42;
      float sway = (uv.x - 0.5) * vClamped * 0.34;
      float restFloat = mix(0.0, 0.018, uFocusWeight);
      return vec3(p.x, p.y, bow + sway + restFloat);
    }

    void main() {
      vUv = uv;
      vec3 p0 = deform(uv);
      float e = 0.018;
      vec3 px = deform(uv + vec2(e, 0.0));
      vec3 py = deform(uv + vec2(0.0, e));
      vNormalDir = normalize(cross(px - p0, py - p0));
      vBow = sin(uv.x * 3.14159265) * abs(clamp(uVel * uFlexScale, -0.46, 0.46));
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p0, 1.0);
    }
  `;

  const rbFrag = `
    precision highp float;
    uniform sampler2D uMap;
    uniform float uHasTex;
    uniform vec4 uInnerRect;
    uniform vec2 uSize;
    uniform vec3 uMatColor;
    uniform vec3 uBevelColor;
    uniform vec3 uCreaseColor;
    uniform vec3 uEmptyColor;
    uniform float uDim;
    varying vec2 vUv;
    varying vec3 vNormalDir;
    varying float vBow;

    vec3 toLinear(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
    vec3 toSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }

    void main() {
      bool insidePhoto = vUv.x >= uInnerRect.x && vUv.x <= uInnerRect.z && vUv.y >= uInnerRect.y && vUv.y <= uInnerRect.w;
      vec3 colLin = uMatColor;
      if (insidePhoto) {
        if (uHasTex > 0.5) {
          vec2 pUv = (vUv - uInnerRect.xy) / max(vec2(0.0001), uInnerRect.zw - uInnerRect.xy);
          colLin = toLinear(texture2D(uMap, clamp(pUv, 0.001, 0.999)).rgb);
        } else {
          colLin = uEmptyColor;
        }
      } else {
        float dEdge = min(
          min(abs(vUv.x - uInnerRect.x) * uSize.x, abs(vUv.x - uInnerRect.z) * uSize.x),
          min(abs(vUv.y - uInnerRect.y) * uSize.y, abs(vUv.y - uInnerRect.w) * uSize.y)
        );
        bool nearBand = vUv.x >= uInnerRect.x - 0.008 && vUv.x <= uInnerRect.z + 0.008 && vUv.y >= uInnerRect.y - 0.008 && vUv.y <= uInnerRect.w + 0.008;
        if (nearBand) colLin = mix(colLin, uCreaseColor, (1.0 - smoothstep(0.0, 0.0026, dEdge)) * 0.72);
        float oTop = 1.0 - smoothstep(0.0, 0.0025, (1.0 - vUv.y) * uSize.y);
        float oLeft = 1.0 - smoothstep(0.0, 0.0025, vUv.x * uSize.x);
        colLin = mix(colLin, uBevelColor, clamp(oTop + oLeft, 0.0, 1.0) * 0.34);
      }
      vec3 N = normalize(vNormalDir);
      vec3 L = normalize(vec3(-0.22, 0.56, 1.12));
      float ndotl = max(0.0, dot(N, L));
      float bend = clamp(vBow * 4.5, 0.0, 1.0);
      float bendShade = mix(1.0, mix(0.84, 1.08, ndotl), bend);
      vec3 finalLin = colLin * bendShade * mix(0.82, 1.0, uDim);
      float aaX = min(smoothstep(0.0, 0.003, vUv.x), smoothstep(0.0, 0.003, 1.0 - vUv.x));
      float aaY = min(smoothstep(0.0, 0.003, vUv.y), smoothstep(0.0, 0.003, 1.0 - vUv.y));
      float alpha = min(aaX, aaY);
      gl_FragColor = vec4(toSrgb(finalLin) * alpha, alpha);
    }
  `;

  const rbShadowVert = `
    uniform vec2 uShadowSize;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4((uv - 0.5) * uShadowSize, -0.028, 1.0);
    }
  `;

  const rbShadowFrag = `
    precision highp float;
    uniform vec2 uShadowSize;
    uniform vec2 uSize;
    uniform vec3 uShadowColor;
    uniform float uShadowOpacity;
    uniform float uVel;
    varying vec2 vUv;

    float rBox(vec2 p, vec2 b, float r) {
      vec2 q = abs(p) - b + r;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }

    void main() {
      vec2 wp = (vUv - 0.5) * uShadowSize;
      float speed = min(1.0, abs(uVel) * 1.4);
      vec2 off = vec2(-0.012 - clamp(uVel * 0.04, -0.035, 0.035), 0.016 + speed * 0.014);
      float d = rBox(wp + off, uSize * 0.49, 0.006);
      float blur = mix(0.024, 0.075, speed);
      float mask = 1.0 - smoothstep(-0.006, blur, d);
      float alpha = clamp(mask * uShadowOpacity * mix(1.0, 0.78, speed * 0.5), 0.0, 0.8);
      gl_FragColor = vec4(uShadowColor * alpha, alpha);
    }
  `;

  const geoCard = new THREE.PlaneGeometry(1, 1, 28, 18);
  const geoShadow = new THREE.PlaneGeometry(1, 1, 1, 1);
  const texList = [];
  const pal = getLinearPalette();

  let scrollX = 0;
  let targetScrollX = 0;
  let vel = 0;
  let springVel = 0;
  let drag = null;
  let rafId = 0;
  let lastMs = performance.now();
  let isVisible = true;
  let disposed = false;

  const requestDraw = () => {
    if (disposed || rafId || !isVisible) return;
    rafId = requestAnimationFrame(tick);
  };

  const cards = items.map((it, idx) => {
    const u = {
      uMap: { value: null },
      uHasTex: { value: 0 },
      uInnerRect: { value: new THREE.Vector4(0.03, 0.03, 0.97, 0.97) },
      uSize: { value: new THREE.Vector2(1.0, 0.7) },
      uMatColor: { value: new THREE.Color().setRGB(...pal.matRgb) },
      uBevelColor: { value: new THREE.Color().setRGB(...pal.bevelRgb) },
      uCreaseColor: { value: new THREE.Color().setRGB(...pal.creaseRgb) },
      uEmptyColor: { value: new THREE.Color().setRGB(...pal.emptyRgb) },
      uVel: { value: 0 },
      uFlexScale: { value: flexMode === 'curved' ? 1.55 : 0.95 },
      uFocusWeight: { value: idx === activeIdx ? 1.0 : 0.0 },
      uDim: { value: idx === activeIdx ? 1.0 : 0.7 },
    };
    const su = {
      uShadowSize: { value: new THREE.Vector2(1.3, 1.0) },
      uSize: { value: new THREE.Vector2(1.0, 0.7) },
      uShadowColor: { value: new THREE.Color().setRGB(...pal.shadowRgb) },
      uShadowOpacity: { value: pal.shadowOpacity },
      uVel: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: rbVert,
      fragmentShader: rbFrag,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const smat = new THREE.ShaderMaterial({
      uniforms: su,
      vertexShader: rbShadowVert,
      fragmentShader: rbShadowFrag,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const smesh = new THREE.Mesh(geoShadow, smat);
    const mesh = new THREE.Mesh(geoCard, mat);
    smesh.frustumCulled = false;
    mesh.frustumCulled = false;
    smesh.renderOrder = idx * 2;
    mesh.renderOrder = idx * 2 + 1;
    scene.add(smesh);
    scene.add(mesh);

    const card = {
      idx,
      item: it,
      w: 1,
      h: 0.7,
      x: 0,
      mesh,
      shadowMesh: smesh,
      mat,
      shadowMat: smat,
      uniforms: u,
      shadowUniforms: su,
    };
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
      texList.push(tex);
      card.item.ratio = Math.max(
        0.5,
        Math.min(2.4, (img.naturalWidth || it.w) / Math.max(1, img.naturalHeight || it.h)),
      );
      card.uniforms.uMap.value = tex;
      card.uniforms.uHasTex.value = 1;
      layoutCards();
      requestDraw();
    };
    img.src = it.highSrc;
    return card;
  });

  function syncMeta(idx) {
    activeIdx = Math.max(0, Math.min(items.length - 1, idx));
    const it = items[activeIdx];
    counterEl.textContent = it.counter;
    captionEl.textContent = it.caption;
    tabBtns.forEach((b, i) => {
      b.setAttribute('aria-pressed', String(i === activeIdx));
      b.classList.toggle('is-active', i === activeIdx);
    });
  }

  function layoutCards() {
    if (disposed) return;
    const w = Math.max(240, stageEl.clientWidth || 960);
    const h = Math.max(180, stageEl.clientHeight || 420);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    const halfH = camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const maxCardH = halfH * 2 * 0.78;
    const maxCardW = Math.min(halfH * 2 * aspect * 0.72, 1.38);
    const border = 0.026;
    const gap = 0.14;

    let cursorX = 0;
    cards.forEach((card, i) => {
      const r = card.item.ratio;
      let imgH = maxCardH - border * 2;
      let imgW = imgH * r;
      if (imgW > maxCardW - border * 2) {
        imgW = maxCardW - border * 2;
        imgH = imgW / r;
      }
      card.w = imgW + border * 2;
      card.h = imgH + border * 2;
      const mx = border / card.w;
      const my = border / card.h;
      card.uniforms.uSize.value.set(card.w, card.h);
      card.uniforms.uInnerRect.value.set(mx, my, 1 - mx, 1 - my);
      card.shadowUniforms.uSize.value.set(card.w, card.h);
      card.shadowUniforms.uShadowSize.value.set(card.w + 0.3, card.h + 0.3);
      if (i === 0) {
        card.x = 0;
        cursorX = card.w * 0.5 + gap;
      } else {
        card.x = cursorX + card.w * 0.5;
        cursorX += card.w + gap;
      }
    });

    const curCard = cards[activeIdx];
    if (curCard && !drag) {
      scrollX = curCard.x;
      targetScrollX = curCard.x;
    }
  }

  const nearestCardIdx = (sx) => {
    let best = 0;
    let bestD = Infinity;
    cards.forEach((c0, idx) => {
      const d = Math.abs(c0.x - sx);
      if (d < bestD) {
        bestD = d;
        best = idx;
      }
    });
    return best;
  };

  const selectCard = (idx) => {
    const safe = Math.max(0, Math.min(cards.length - 1, idx));
    targetScrollX = cards[safe].x;
    syncMeta(safe);
    requestDraw();
  };

  function tick(now) {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt = Math.min(0.05, Math.max(0.004, (now - lastMs) / 1000));
    lastMs = now;
    let moving = false;
    const minX = cards[0]?.x || 0;
    const maxX = cards[cards.length - 1]?.x || 0;

    if (drag) {
      vel = Math.max(-2.2, Math.min(2.2, vel * 0.72));
      moving = true;
    } else {
      if (Math.abs(springVel) > 0.002) {
        targetScrollX = Math.max(minX, Math.min(maxX, targetScrollX + springVel * dt));
        springVel *= 0.91;
        const nearest = nearestCardIdx(targetScrollX);
        if (Math.abs(springVel) < 0.25) {
          targetScrollX = cards[nearest].x;
          springVel = 0;
          if (nearest !== activeIdx) syncMeta(nearest);
        }
        moving = true;
      }
      const diff = targetScrollX - scrollX;
      const prevX = scrollX;
      scrollX += diff * Math.min(1.0, dt * 9.5);
      const instantVel = (scrollX - prevX) / dt;
      vel += (instantVel - vel) * 0.35;
      if (Math.abs(diff) > 0.0008 || Math.abs(vel) > 0.008) {
        moving = true;
      } else {
        scrollX = targetScrollX;
        vel = 0;
      }
    }

    const nearNow = nearestCardIdx(scrollX);
    if (nearNow !== activeIdx && !drag) syncMeta(nearNow);

    const flexVal = flexMode === 'curved' ? 1.55 : 0.95;
    cards.forEach((card) => {
      const dx = card.x - scrollX;
      card.mesh.position.set(dx, 0, 0);
      card.shadowMesh.position.set(dx, 0, 0);
      const focusW = Math.max(0, 1.0 - Math.abs(dx) / Math.max(0.4, card.w));
      card.uniforms.uVel.value = vel * 0.14;
      card.shadowUniforms.uVel.value = vel * 0.14;
      card.uniforms.uFlexScale.value = flexVal;
      card.uniforms.uFocusWeight.value = focusW;
      card.uniforms.uDim.value = 0.55 + focusW * 0.45;
    });

    renderer.render(scene, camera);
    if (moving) requestDraw();
  }

  const worldScalePerPx = () => {
    const h = Math.max(180, stageEl.clientHeight || 420);
    const halfH = camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    return (halfH * 2) / h;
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
        moved: false,
      };
      springVel = 0;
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
      if (!drag || e.pointerId !== drag.id) return;
      const dxTotal = e.clientX - drag.startX;
      if (Math.abs(dxTotal) > 6) drag.moved = true;
      const dxStep = e.clientX - drag.lastX;
      const now = performance.now();
      const dt = Math.max(0.008, (now - drag.lastT) / 1000);
      const scale = worldScalePerPx();
      const worldDelta = -dxStep * scale * 1.15;
      const minX = cards[0]?.x || 0;
      const maxX = cards[cards.length - 1]?.x || 0;
      scrollX = Math.max(minX - 0.18, Math.min(maxX + 0.18, scrollX + worldDelta));
      targetScrollX = scrollX;
      vel = worldDelta / dt;
      drag.lastX = e.clientX;
      drag.lastT = now;
      const nearIdx = nearestCardIdx(scrollX);
      if (nearIdx !== activeIdx) syncMeta(nearIdx);
      requestDraw();
    },
    { signal },
  );

  const finishDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const moved = drag.moved;
    drag = null;
    stageEl.classList.remove('is-dragging');
    if (moved) {
      if (Math.abs(vel) > 0.35) springVel = Math.max(-3.6, Math.min(3.6, vel * 0.72));
      else selectCard(nearestCardIdx(scrollX));
      requestDraw();
      return;
    }
    const rect = stageEl.getBoundingClientRect();
    const scale = worldScalePerPx();
    const clickWorldX = (e.clientX - (rect.left + rect.width / 2)) * scale + scrollX;
    const hit = cards.find((card) => Math.abs(clickWorldX - card.x) <= card.w * 0.5);
    if (hit) selectCard(hit.idx);
  };
  stageEl.addEventListener('pointerup', finishDrag, { signal });
  stageEl.addEventListener('pointercancel', finishDrag, { signal });

  stageEl.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        selectCard(activeIdx + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        selectCard(activeIdx - 1);
      }
    },
    { signal },
  );

  flexBtn.addEventListener(
    'click',
    () => {
      flexMode = flexMode === 'curved' ? 'subtle' : 'curved';
      flexBtn.setAttribute('aria-pressed', String(flexMode === 'curved'));
      flexBtn.classList.toggle('is-active', flexMode === 'curved');
      requestDraw();
    },
    { signal },
  );
  prevBtn.addEventListener('click', () => selectCard(activeIdx - 1), { signal });
  nextBtn.addEventListener('click', () => selectCard(activeIdx + 1), { signal });
  tabBtns.forEach((btn, idx) => btn.addEventListener('click', () => selectCard(idx), { signal }));

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      layoutCards();
      requestDraw();
    });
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
      const p = getLinearPalette();
      cards.forEach((card) => {
        card.uniforms.uMatColor.value.setRGB(...p.matRgb);
        card.uniforms.uBevelColor.value.setRGB(...p.bevelRgb);
        card.uniforms.uCreaseColor.value.setRGB(...p.creaseRgb);
        card.uniforms.uEmptyColor.value.setRGB(...p.emptyRgb);
        card.shadowUniforms.uShadowColor.value.setRGB(...p.shadowRgb);
        card.shadowUniforms.uShadowOpacity.value = p.shadowOpacity;
      });
      requestDraw();
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-psb-light'] });
  }

  layoutCards();
  syncMeta(activeIdx);
  requestDraw();

  signal.addEventListener(
    'abort',
    () => {
      disposed = true;
      if (rafId) cancelAnimationFrame(rafId);
      ro?.disconnect();
      io?.disconnect();
      mo?.disconnect();
      texList.forEach((t) => {
        try {
          t.dispose();
        } catch {
          // ignore
        }
      });
      cards.forEach((c) => {
        scene.remove(c.shadowMesh);
        scene.remove(c.mesh);
        c.mat.dispose();
        c.shadowMat.dispose();
      });
      geoCard.dispose();
      geoShadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      shell.replaceWith(ssrStage);
    },
    { once: true },
  );
}
