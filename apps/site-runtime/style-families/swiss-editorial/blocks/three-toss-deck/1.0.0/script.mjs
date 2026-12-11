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

  const blockRoot = root.querySelector('.se-ttd');
  const ssrTable = root.querySelector('.se-ttd-table');
  if (!blockRoot || !ssrTable) return;

  const inst = root.querySelector('[data-psb-instance]')?.getAttribute('data-psb-instance') || '';
  const mk = (tag, cls) => {
    const el = document.createElement(tag);
    if (inst) el.setAttribute('data-psb-instance', inst);
    if (cls) el.className = cls;
    return el;
  };

  const items = [...ssrTable.querySelectorAll('.se-ttd-card')]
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
  let spread = params?.deckSpread === 'spread';
  const borderless = params?.matStyle === 'borderless';

  const shell = mk('div', 'se-3d-shell');
  const stageEl = mk('div', 'se-3d-deck-stage');
  stageEl.tabIndex = 0;
  stageEl.setAttribute(
    'aria-label',
    tr(
      '桌面可抛掷相片叠，抓起最上层照片拖拽甩出可切下一张',
      '桌面可拋擲相片疊，抓起最上層照片拖曳甩出可切下一張',
      'Tactile print stack; drag and toss top print to cycle',
      '投げられる写真スタック・最上段の写真をドラッグして次へ送る',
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

  const actsWrap = mk('div', 'se-3d-acts');
  const tossBtn = mk('button', 'psb-btn');
  tossBtn.type = 'button';
  tossBtn.textContent = tr('甩出下一张 →', '甩出下一張 →', 'Toss to Next →', '次の1枚へ →');

  const spreadBtn = mk('button', 'psb-mini-btn');
  spreadBtn.type = 'button';
  spreadBtn.setAttribute('aria-pressed', String(spread));

  if (items.length > 1) {
    actsWrap.append(tossBtn, spreadBtn);
  }
  bar.append(copyBox, actsWrap);
  shell.append(stageEl, bar);

  ssrTable.replaceWith(shell);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 2.0, 0.1, 20);
  camera.position.set(0, 0, 2.55);

  const dkVert = `
    uniform vec2 uSize;
    uniform float uLift;
    uniform vec2 uGrab;
    uniform vec2 uDragVel;
    varying vec2 vUv;
    varying vec3 vNormalDir;
    varying float vFlex;

    vec3 deform(vec2 uv) {
      vec2 p = (uv - 0.5) * uSize;
      vec2 dVec = (uv - uGrab) * uSize;
      float d2 = dot(dVec, dVec);
      float pinch = exp(-d2 * 5.8) * uLift * 0.11;
      float trail = dot(uv - 0.5, -uDragVel) * 0.085;
      float z = pinch + trail + uLift * 0.04;
      return vec3(p.x, p.y, z);
    }

    void main() {
      vUv = uv;
      vec3 p0 = deform(uv);
      float e = 0.018;
      vec3 px = deform(uv + vec2(e, 0.0));
      vec3 py = deform(uv + vec2(0.0, e));
      vNormalDir = normalize(cross(px - p0, py - p0));
      vFlex = uLift;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(p0, 1.0);
    }
  `;

  const dkFrag = `
    precision highp float;
    uniform sampler2D uMap;
    uniform float uHasTex;
    uniform vec4 uInnerRect;
    uniform vec2 uSize;
    uniform vec3 uMatColor;
    uniform vec3 uBevelColor;
    uniform vec3 uCreaseColor;
    uniform vec3 uEmptyColor;
    varying vec2 vUv;
    varying vec3 vNormalDir;
    varying float vFlex;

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
      } else if (uInnerRect.x > 0.004) {
        float dEdge = min(
          min(abs(vUv.x - uInnerRect.x) * uSize.x, abs(vUv.x - uInnerRect.z) * uSize.x),
          min(abs(vUv.y - uInnerRect.y) * uSize.y, abs(vUv.y - uInnerRect.w) * uSize.y)
        );
        bool nearBand = vUv.x >= uInnerRect.x - 0.008 && vUv.x <= uInnerRect.z + 0.008 && vUv.y >= uInnerRect.y - 0.008 && vUv.y <= uInnerRect.w + 0.008;
        if (nearBand) colLin = mix(colLin, uCreaseColor, (1.0 - smoothstep(0.0, 0.0026, dEdge)) * 0.72);
        float oTop = 1.0 - smoothstep(0.0, 0.0022, (1.0 - vUv.y) * uSize.y);
        float oLeft = 1.0 - smoothstep(0.0, 0.0022, vUv.x * uSize.x);
        colLin = mix(colLin, uBevelColor, clamp(oTop + oLeft, 0.0, 1.0) * 0.32);
      }
      vec3 N = normalize(vNormalDir);
      vec3 L = normalize(vec3(-0.22, 0.52, 1.15));
      float ndotl = max(0.0, dot(N, L));
      float bend = clamp(vFlex, 0.0, 1.0);
      float liftShade = mix(1.0, mix(0.86, 1.07, ndotl), bend * 0.85);
      vec3 finalLin = colLin * liftShade;
      float aaX = min(smoothstep(0.0, 0.003, vUv.x), smoothstep(0.0, 0.003, 1.0 - vUv.x));
      float aaY = min(smoothstep(0.0, 0.003, vUv.y), smoothstep(0.0, 0.003, 1.0 - vUv.y));
      float alpha = min(aaX, aaY);
      gl_FragColor = vec4(toSrgb(finalLin) * alpha, alpha);
    }
  `;

  const dkShadowVert = `
    uniform vec2 uShadowSize;
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4((uv - 0.5) * uShadowSize, -0.006, 1.0);
    }
  `;

  const dkShadowFrag = `
    precision highp float;
    uniform vec2 uShadowSize;
    uniform vec2 uSize;
    uniform vec3 uShadowColor;
    uniform float uShadowOpacity;
    uniform float uLift;
    varying vec2 vUv;

    float rBox(vec2 p, vec2 b, float r) {
      vec2 q = abs(p) - b + r;
      return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
    }

    void main() {
      vec2 wp = (vUv - 0.5) * uShadowSize;
      vec2 off = vec2(-0.01 - uLift * 0.025, 0.012 + uLift * 0.028);
      float d = rBox(wp + off, uSize * 0.492, 0.005);
      float blur = mix(0.02, 0.082, clamp(uLift, 0.0, 1.0));
      float mask = 1.0 - smoothstep(-0.005, blur, d);
      float alpha = clamp(mask * uShadowOpacity * mix(1.0, 0.68, uLift), 0.0, 0.8);
      gl_FragColor = vec4(uShadowColor * alpha, alpha);
    }
  `;

  const REST_FAN = [
    { x: 0.0, y: 0.0, rot: 0.0 },
    { x: -0.028, y: 0.012, rot: -0.048 },
    { x: 0.032, y: -0.014, rot: 0.056 },
    { x: -0.018, y: -0.022, rot: -0.032 },
    { x: 0.024, y: 0.02, rot: 0.044 },
    { x: -0.035, y: 0.008, rot: -0.062 },
  ];

  const geoCard = new THREE.PlaneGeometry(1, 1, 32, 24);
  const geoShadow = new THREE.PlaneGeometry(1, 1, 1, 1);
  const texList = [];
  const pal = getLinearPalette();

  let order = items.map((_, i) => i);
  let drag = null;
  let tossing = null;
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
      uLift: { value: 0 },
      uGrab: { value: new THREE.Vector2(0.5, 0.5) },
      uDragVel: { value: new THREE.Vector2(0, 0) },
    };
    const su = {
      uShadowSize: { value: new THREE.Vector2(1.3, 1.0) },
      uSize: { value: new THREE.Vector2(1.0, 0.7) },
      uShadowColor: { value: new THREE.Color().setRGB(...pal.shadowRgb) },
      uShadowOpacity: { value: pal.shadowOpacity },
      uLift: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: dkVert,
      fragmentShader: dkFrag,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const smat = new THREE.ShaderMaterial({
      uniforms: su,
      vertexShader: dkShadowVert,
      fragmentShader: dkShadowFrag,
      transparent: true,
      depthWrite: false,
      toneMapped: false,
    });
    const smesh = new THREE.Mesh(geoShadow, smat);
    const mesh = new THREE.Mesh(geoCard, mat);
    smesh.frustumCulled = false;
    mesh.frustumCulled = false;
    scene.add(smesh);
    scene.add(mesh);

    const card = {
      idx,
      item: it,
      w: 1,
      h: 0.7,
      x: 0,
      y: 0,
      z: 0,
      rot: 0,
      lift: 0,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      targetRot: 0,
      targetLift: 0,
      velX: 0,
      velY: 0,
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
      computeTargets();
      requestDraw();
    };
    img.src = it.highSrc;
    return card;
  });

  function syncMeta(topCardIdx) {
    const it = items[topCardIdx] || items[0];
    counterEl.textContent = it.counter;
    captionEl.textContent = it.caption;
    spreadBtn.setAttribute('aria-pressed', String(spread));
    spreadBtn.classList.toggle('is-active', spread);
    spreadBtn.textContent = spread
      ? tr('叠齐收拢', '疊齊收攏', 'Gather Stack', '重ねて整列')
      : tr('摊开平铺', '攤開平鋪', 'Spread Flat', '広げて並べる');
  }

  function applyRenderOrders() {
    const len = order.length;
    order.forEach((cardIdx, slot) => {
      const c0 = cards[cardIdx];
      if (!c0) return;
      const zRank = (len - 1 - slot) * 2;
      c0.shadowMesh.renderOrder = zRank;
      c0.mesh.renderOrder = zRank + 1;
    });
  }

  function computeTargets() {
    if (disposed) return;
    const w = Math.max(240, stageEl.clientWidth || 960);
    const h = Math.max(180, stageEl.clientHeight || 460);
    const aspect = w / h;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);

    const halfH = camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    const halfW = halfH * aspect;
    const border = borderless ? 0.0 : 0.024;

    if (spread && items.length > 1) {
      const cols = Math.min(items.length, w < 620 ? 2 : 3);
      const rows = Math.ceil(items.length / cols);
      const cellW = (halfW * 2 * 0.88) / cols;
      const cellH = (halfH * 2 * 0.88) / rows;
      const slotW = cellW * 0.84;
      const slotH = cellH * 0.84;
      order.forEach((cardIdx, slot) => {
        const c0 = cards[cardIdx];
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        const r = c0.item.ratio;
        let iw, ih;
        if ((slotW - border * 2) / (slotH - border * 2) > r) {
          ih = slotH - border * 2;
          iw = ih * r;
        } else {
          iw = slotW - border * 2;
          ih = iw / r;
        }
        c0.w = iw + border * 2;
        c0.h = ih + border * 2;
        c0.targetX = (col - (cols - 1) / 2) * cellW;
        c0.targetY = ((rows - 1) / 2 - row) * cellH;
        c0.targetZ = 0.015 + (slot === 0 ? 0.015 : 0);
        c0.targetRot = ((slot % 3) - 1) * 0.018;
        c0.targetLift = 0;
      });
    } else {
      const maxImgH = halfH * 2 * 0.72 - border * 2;
      const maxImgW = halfW * 2 * 0.56 - border * 2;
      order.forEach((cardIdx, slot) => {
        const c0 = cards[cardIdx];
        const r = c0.item.ratio;
        let ih = maxImgH;
        let iw = ih * r;
        if (iw > maxImgW) {
          iw = maxImgW;
          ih = iw / r;
        }
        c0.w = iw + border * 2;
        c0.h = ih + border * 2;
        const fan = REST_FAN[slot % REST_FAN.length];
        c0.targetX = fan.x;
        c0.targetY = fan.y;
        c0.targetZ = Math.max(0, (order.length - 1 - slot) * 0.008);
        c0.targetRot = fan.rot;
        c0.targetLift = 0;
      });
    }

    cards.forEach((c0) => {
      const mx = border / c0.w;
      const my = border / c0.h;
      c0.uniforms.uSize.value.set(c0.w, c0.h);
      c0.uniforms.uInnerRect.value.set(mx, my, 1 - mx, 1 - my);
      c0.shadowUniforms.uSize.value.set(c0.w, c0.h);
      c0.shadowUniforms.uShadowSize.value.set(c0.w + 0.32, c0.h + 0.32);
    });
  }

  function startToss(dirX, dirY) {
    if (items.length < 2) return;
    if (spread) {
      spread = false;
      computeTargets();
    }
    const topIdx = order[0];
    const topCard = cards[topIdx];
    tossing = {
      cardIdx: topIdx,
      phase: 'fling',
      t: 0,
      startX: topCard.x,
      startY: topCard.y,
      startZ: topCard.z,
      startRot: topCard.rot,
      dirX: dirX === 0 && dirY === 0 ? 1 : dirX,
      dirY,
    };
    requestDraw();
  }

  function tick(now) {
    rafId = 0;
    if (disposed || !isVisible) return;
    const dt = Math.min(0.05, Math.max(0.004, (now - lastMs) / 1000));
    lastMs = now;
    let moving = false;

    if (tossing) {
      const tc = cards[tossing.cardIdx];
      if (tossing.phase === 'fling') {
        tossing.t = Math.min(1.0, tossing.t + dt / 0.24);
        const e = 1.0 - Math.pow(1.0 - tossing.t, 2.0);
        const flingSpanX =
          (tossing.dirX >= 0 ? 1 : -1) * Math.max(0.55, Math.abs(tossing.dirX) * 0.62);
        tc.x = tossing.startX + flingSpanX * e;
        tc.y = tossing.startY + tossing.dirY * 0.22 * e + Math.sin(e * Math.PI) * 0.08;
        tc.z = tossing.startZ + Math.sin(e * Math.PI) * 0.14;
        tc.rot = tossing.startRot + flingSpanX * 0.28 * e;
        tc.lift = 1.0;
        tc.uniforms.uDragVel.value.set(flingSpanX * 0.85, tossing.dirY * 0.45);
        if (tossing.t >= 1.0) {
          order.push(order.shift());
          computeTargets();
          applyRenderOrders();
          syncMeta(order[0]);
          tossing = null;
        }
        moving = true;
      }
    }

    const speed = Math.min(1.0, dt * 11.5);
    cards.forEach((c0) => {
      const isDragged = drag && drag.cardIdx === c0.idx;
      const isTossed = tossing && tossing.cardIdx === c0.idx;
      if (!isDragged && !isTossed) {
        const dx = c0.targetX - c0.x;
        const dy = c0.targetY - c0.y;
        const dz = c0.targetZ - c0.z;
        const dr = c0.targetRot - c0.rot;
        const dl = c0.targetLift - c0.lift;
        if (
          Math.abs(dx) > 0.0008 ||
          Math.abs(dy) > 0.0008 ||
          Math.abs(dz) > 0.0008 ||
          Math.abs(dr) > 0.0008 ||
          Math.abs(dl) > 0.001
        ) {
          c0.x += dx * speed;
          c0.y += dy * speed;
          c0.z += dz * speed;
          c0.rot += dr * speed;
          c0.lift += dl * speed;
          moving = true;
        } else {
          c0.x = c0.targetX;
          c0.y = c0.targetY;
          c0.z = c0.targetZ;
          c0.rot = c0.targetRot;
          c0.lift = c0.targetLift;
        }
        c0.velX *= 0.82;
        c0.velY *= 0.82;
        c0.uniforms.uDragVel.value.set(c0.velX, c0.velY);
        if (Math.abs(c0.velX) > 0.01 || Math.abs(c0.velY) > 0.01) moving = true;
      }
      c0.mesh.position.set(c0.x, c0.y, c0.z);
      c0.mesh.rotation.z = c0.rot;
      c0.shadowMesh.position.set(c0.x, c0.y, c0.z);
      c0.shadowMesh.rotation.z = c0.rot;
      c0.uniforms.uLift.value = c0.lift;
      c0.shadowUniforms.uLift.value = c0.lift + (c0.z > 0.03 ? 0.25 : 0);
    });

    renderer.render(scene, camera);
    if (moving || drag) requestDraw();
  }

  const worldScalePerPx = () => {
    const h = Math.max(180, stageEl.clientHeight || 460);
    const halfH = camera.position.z * Math.tan((camera.fov * Math.PI) / 360);
    return (halfH * 2) / h;
  };

  const screenToWorld = (clientX, clientY) => {
    const rect = stageEl.getBoundingClientRect();
    const s = worldScalePerPx();
    return {
      wx: (clientX - (rect.left + rect.width / 2)) * s,
      wy: -(clientY - (rect.top + rect.height / 2)) * s,
    };
  };

  stageEl.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      let pickedIdx = order[0];
      if (spread) {
        const hitSlot = order.find((idx) => {
          const c0 = cards[idx];
          return Math.abs(wx - c0.x) <= c0.w * 0.55 && Math.abs(wy - c0.y) <= c0.h * 0.55;
        });
        if (hitSlot === undefined) return;
        pickedIdx = hitSlot;
      }
      const card = cards[pickedIdx];
      if (!card) return;
      const lx = Math.max(0, Math.min(1, (wx - card.x) / Math.max(0.1, card.w) + 0.5));
      const ly = Math.max(0, Math.min(1, (wy - card.y) / Math.max(0.1, card.h) + 0.5));
      card.uniforms.uGrab.value.set(lx, ly);
      card.lift = 0.85;
      card.targetLift = 0.85;
      drag = {
        id: e.pointerId,
        cardIdx: pickedIdx,
        startX: e.clientX,
        startY: e.clientY,
        lastX: e.clientX,
        lastY: e.clientY,
        lastT: performance.now(),
        cardStartX: card.x,
        cardStartY: card.y,
        vx: 0,
        vy: 0,
        moved: false,
      };
      stageEl.classList.add('is-dragging');
      requestDraw();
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
      const dyTotal = e.clientY - drag.startY;
      if (Math.hypot(dxTotal, dyTotal) > 6) drag.moved = true;
      const s = worldScalePerPx();
      const card = cards[drag.cardIdx];
      if (!card) return;
      const now = performance.now();
      const dt = Math.max(0.008, (now - drag.lastT) / 1000);
      const instVx = ((e.clientX - drag.lastX) * s) / dt;
      const instVy = (-(e.clientY - drag.lastY) * s) / dt;
      drag.vx = drag.vx * 0.55 + instVx * 0.45;
      drag.vy = drag.vy * 0.55 + instVy * 0.45;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;
      drag.lastT = now;
      card.x = drag.cardStartX + dxTotal * s;
      card.y = drag.cardStartY - dyTotal * s;
      card.z = 0.085;
      card.rot = card.targetRot - dxTotal * s * 0.24;
      card.velX = Math.max(-1.2, Math.min(1.2, drag.vx * 0.35));
      card.velY = Math.max(-1.2, Math.min(1.2, drag.vy * 0.35));
      card.uniforms.uDragVel.value.set(card.velX, card.velY);
      requestDraw();
    },
    { signal },
  );

  const finishDrag = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dInfo = drag;
    drag = null;
    stageEl.classList.remove('is-dragging');
    const card = cards[dInfo.cardIdx];
    if (!card) return;
    if (!dInfo.moved) {
      card.targetLift = 0;
      syncMeta(card.idx);
      requestDraw();
      return;
    }
    if (
      !spread &&
      items.length > 1 &&
      (Math.hypot(card.x, card.y) > 0.22 || Math.hypot(dInfo.vx, dInfo.vy) > 1.1)
    ) {
      startToss(card.x + dInfo.vx * 0.12, card.y + dInfo.vy * 0.12);
    } else {
      card.targetLift = 0;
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
        startToss(1.0, 0.1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        startToss(-1.0, 0.1);
      }
    },
    { signal },
  );

  tossBtn.addEventListener('click', () => startToss(1.0, 0.14), { signal });
  spreadBtn.addEventListener(
    'click',
    () => {
      spread = !spread;
      computeTargets();
      syncMeta(order[0]);
      requestDraw();
    },
    { signal },
  );

  let ro = null;
  if (typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => {
      computeTargets();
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
      cards.forEach((c0) => {
        c0.uniforms.uMatColor.value.setRGB(...p.matRgb);
        c0.uniforms.uBevelColor.value.setRGB(...p.bevelRgb);
        c0.uniforms.uCreaseColor.value.setRGB(...p.creaseRgb);
        c0.uniforms.uEmptyColor.value.setRGB(...p.emptyRgb);
        c0.shadowUniforms.uShadowColor.value.setRGB(...p.shadowRgb);
        c0.shadowUniforms.uShadowOpacity.value = p.shadowOpacity;
      });
      requestDraw();
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-psb-light'] });
  }

  computeTargets();
  cards.forEach((c0) => {
    c0.x = c0.targetX;
    c0.y = c0.targetY;
    c0.z = c0.targetZ;
    c0.rot = c0.targetRot;
  });
  applyRenderOrders();
  syncMeta(order[0]);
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
      cards.forEach((c0) => {
        scene.remove(c0.shadowMesh);
        scene.remove(c0.mesh);
        c0.mat.dispose();
        c0.shadowMat.dispose();
      });
      geoCard.dispose();
      geoShadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss?.();
      shell.replaceWith(ssrTable);
    },
    { once: true },
  );
}
