import * as THREE from 'three';

/* ==========================================================================
   Isometric Broward — Dual-Mode Campus Map
   1. Isometric SF Mode (Default): Silky-smooth pan & deep-zoom viewer over our
      stitched 2400x1350 Isometric-SF-style pixel-art map grounded 1:1 in real
      Esri satellite imagery + exact OSM 3D building footprints.
   2. Live 3D Engine Mode: True orthographic Three.js 3D scene with rotatable
      isometric angles, real-time sun shadows, 1500 real-canopy 3D trees, and
      clickable building height inspector.
   ========================================================================== */

// Exact projection constants matching scripts/render_iso_base.py
const ISO_CW = 2400;
const ISO_CH = 1350;
const ISO_CX_W = -30.0;
const ISO_CZ_W = -15.0;
const ISO_SCALE = 2.42;
const ISO_SQUASH = 0.56;
const ISO_COS45 = Math.SQRT1_2;
const ISO_SIN45 = Math.SQRT1_2;
const ISO_Z_SCALE = ISO_SCALE * 0.92;

function worldToIsoPx(x, z, y = 0) {
  const dx = x - ISO_CX_W;
  const dz = z - ISO_CZ_W;
  const rx = dx * ISO_COS45 - dz * ISO_SIN45;
  const rz = dx * ISO_SIN45 + dz * ISO_COS45;
  return {
    x: ISO_CW * 0.5 + rx * ISO_SCALE,
    y: ISO_CH * 0.5 + rz * ISO_SCALE * ISO_SQUASH - y * ISO_Z_SCALE
  };
}

let activeView = 'sf'; // 'sf' | 'three'
let sceneData = null;
let uiHidden = false;

const loaderEl = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');

/* ==========================================================================
   Shared Inspector & Landmark Dropdown
   ========================================================================== */
function showInspector(title, htmlMeta) {
  document.getElementById('insp-name').textContent = title;
  document.getElementById('insp-meta').innerHTML = htmlMeta;
  document.getElementById('inspector-card').classList.remove('hidden');
}

function hideInspector() {
  document.getElementById('inspector-card').classList.add('hidden');
  clearThreeSelection();
}

function populateLandmarksDropdown(landmarks) {
  const select = document.getElementById('landmark-select');
  select.innerHTML = '<option value="">Fly to campus landmark…</option>';
  landmarks.forEach((lm, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${lm.id} · ${lm.name}`;
    select.appendChild(opt);
  });

  select.addEventListener('change', (e) => {
    if (e.target.value === '') return;
    const lm = landmarks[Number(e.target.value)];
    if (lm) flyToLandmark(lm);
  });

  document.getElementById('btn-random').addEventListener('click', () => {
    const lm = landmarks[Math.floor(Math.random() * landmarks.length)];
    flyToLandmark(lm);
  });
}

function flyToLandmark(lm) {
  showInspector(lm.name, lm.desc);
  if (activeView === 'sf') {
    sfFocusLandmark(lm);
  } else {
    threeFocusLandmark(lm);
  }
}

/* ==========================================================================
   MODE 1: ISOMETRIC SF DEEP-ZOOM VIEWER
   ========================================================================== */
const sfCanvas = document.getElementById('iso-sf-canvas');
const sfCtx = sfCanvas.getContext('2d');
const sfMarkersLayer = document.getElementById('sf-markers-layer');

const sf = {
  img: null,
  // Image-space center & scale (screen pixels per image pixel)
  x: ISO_CW * 0.5,
  y: ISO_CH * 0.5,
  scale: 1.0,
  targetX: ISO_CW * 0.5,
  targetY: ISO_CH * 0.5,
  targetScale: 1.0,
  showPins: true,
  crisp: false,
  markers: []
};

function sfFitScale() {
  const sx = window.innerWidth / ISO_CW;
  const sy = window.innerHeight / ISO_CH;
  return Math.max(sx, sy);
}

function sfResetHome() {
  sf.targetX = ISO_CW * 0.5;
  sf.targetY = ISO_CH * 0.5;
  sf.targetScale = sfFitScale();
}

function sfFocusLandmark(lm) {
  const pt = worldToIsoPx(lm.x, lm.z, lm.type === 'water' ? 0 : 12);
  sf.targetX = pt.x;
  sf.targetY = pt.y;
  sf.targetScale = Math.max(sfFitScale() * 2.35, 1.85);
}

function sfClampTargets() {
  const minS = sfFitScale() * 0.92;
  const maxS = Math.max(4.8, sfFitScale() * 5.2);
  sf.targetScale = Math.max(minS, Math.min(maxS, sf.targetScale));

  const halfW = (window.innerWidth / sf.targetScale) * 0.5;
  const halfH = (window.innerHeight / sf.targetScale) * 0.5;
  const padX = Math.max(0, ISO_CW * 0.5 - halfW);
  const padY = Math.max(0, ISO_CH * 0.5 - halfH);

  sf.targetX = Math.max(ISO_CW * 0.5 - padX, Math.min(ISO_CW * 0.5 + padX, sf.targetX));
  sf.targetY = Math.max(ISO_CH * 0.5 - padY, Math.min(ISO_CH * 0.5 + padY, sf.targetY));
}

function initSfViewer(img, landmarks) {
  sf.img = img;
  resizeSfCanvas();

  // Check URL hash for shared view (#x=1200&y=675&z=2.1)
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  if (params.has('x') && params.has('y') && params.has('z')) {
    sf.targetX = Number(params.get('x')) || ISO_CW * 0.5;
    sf.targetY = Number(params.get('y')) || ISO_CH * 0.5;
    sf.targetScale = Number(params.get('z')) || sfFitScale();
  } else {
    sfResetHome();
  }
  sfClampTargets();
  sf.x = sf.targetX;
  sf.y = sf.targetY;
  sf.scale = sf.targetScale;

  // Build exact-aligned landmark markers
  sfMarkersLayer.innerHTML = '';
  sf.markers = landmarks.map((lm) => {
    const pt = worldToIsoPx(lm.x, lm.z, lm.type === 'water' ? 0 : 14);
    const el = document.createElement('div');
    el.className = 'campus-marker';
    const badgeClass = lm.type === 'bc' ? '' : ` ${lm.type}`;
    el.innerHTML = `<span class="marker-badge${badgeClass}">${lm.id}</span><span>${lm.name}</span>`;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      flyToLandmark(lm);
    });
    sfMarkersLayer.appendChild(el);
    return { el, ix: pt.x, iy: pt.y };
  });

  // Pointer drag-to-pan & wheel zoom
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  sfCanvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    sfCanvas.setPointerCapture(e.pointerId);
  });

  sfCanvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    sf.targetX -= dx / sf.scale;
    sf.targetY -= dy / sf.scale;
    sfClampTargets();
  });

  sfCanvas.addEventListener('pointerup', () => {
    dragging = false;
  });

  sfCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.86 : 1.16;
    const rect = sfCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    // Zoom toward cursor
    const worldX = sf.x + (mx - window.innerWidth * 0.5) / sf.scale;
    const worldY = sf.y + (my - window.innerHeight * 0.5) / sf.scale;
    sf.targetScale *= factor;
    sfClampTargets();
    sf.targetX = worldX - (mx - window.innerWidth * 0.5) / sf.targetScale;
    sf.targetY = worldY - (my - window.innerHeight * 0.5) / sf.targetScale;
    sfClampTargets();
  }, { passive: false });

  // Double-click to zoom in cleanly
  sfCanvas.addEventListener('dblclick', (e) => {
    const mx = e.clientX;
    const my = e.clientY;
    const worldX = sf.x + (mx - window.innerWidth * 0.5) / sf.scale;
    const worldY = sf.y + (my - window.innerHeight * 0.5) / sf.scale;
    sf.targetX = worldX;
    sf.targetY = worldY;
    sf.targetScale = Math.min(sf.targetScale * 1.8, 4.5);
    sfClampTargets();
  });

  // SF HUD Controls
  document.getElementById('sf-toggle-pins').addEventListener('change', (e) => {
    sf.showPins = e.target.checked;
  });

  document.getElementById('sf-toggle-crisp').addEventListener('change', (e) => {
    sf.crisp = e.target.checked;
    sfCanvas.classList.toggle('crisp', sf.crisp);
  });

  document.getElementById('sf-zoom-in').addEventListener('click', () => {
    sf.targetScale *= 1.35;
    sfClampTargets();
  });

  document.getElementById('sf-zoom-out').addEventListener('click', () => {
    sf.targetScale *= 0.74;
    sfClampTargets();
  });

  document.getElementById('sf-home').addEventListener('click', () => {
    sfResetHome();
    sfClampTargets();
    hideInspector();
  });

  document.getElementById('sf-share').addEventListener('click', async () => {
    const hash = `#x=${Math.round(sf.x)}&y=${Math.round(sf.y)}&z=${sf.scale.toFixed(2)}`;
    window.history.replaceState(null, '', hash);
    try {
      await navigator.clipboard.writeText(window.location.href);
      const btn = document.getElementById('sf-share');
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = 'Share'; }, 1600);
    } catch {
      // Fallback if clipboard blocked
    }
  });

  document.getElementById('sf-download').addEventListener('click', () => {
    const a = document.createElement('a');
    a.download = 'broward-college-isometric-sf.jpg';
    a.href = './assets/broward_isometric_sf.jpg';
    a.click();
  });
}

function resizeSfCanvas() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  sfCanvas.width = Math.floor(window.innerWidth * dpr);
  sfCanvas.height = Math.floor(window.innerHeight * dpr);
  sfCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function renderSfFrame() {
  if (!sf.img) return;
  sf.x += (sf.targetX - sf.x) * 0.16;
  sf.y += (sf.targetY - sf.y) * 0.16;
  sf.scale += (sf.targetScale - sf.scale) * 0.16;

  const w = window.innerWidth;
  const h = window.innerHeight;

  sfCtx.fillStyle = '#2b342b';
  sfCtx.fillRect(0, 0, w, h);

  sfCtx.imageSmoothingEnabled = !sf.crisp;
  sfCtx.imageSmoothingQuality = 'high';

  const drawX = w * 0.5 - sf.x * sf.scale;
  const drawY = h * 0.5 - sf.y * sf.scale;
  sfCtx.drawImage(sf.img, drawX, drawY, ISO_CW * sf.scale, ISO_CH * sf.scale);

  // Position landmark markers
  if (!sf.showPins) {
    sfMarkersLayer.style.display = 'none';
  } else {
    sfMarkersLayer.style.display = 'block';
    for (const m of sf.markers) {
      const sx = drawX + m.ix * sf.scale;
      const sy = drawY + m.iy * sf.scale;
      if (sx < -90 || sx > w + 90 || sy < -40 || sy > h + 40) {
        m.el.style.display = 'none';
      } else {
        m.el.style.display = 'flex';
        m.el.style.left = `${sx}px`;
        m.el.style.top = `${sy}px`;
      }
    }
  }
}

/* ==========================================================================
   MODE 2: LIVE THREE.JS ORTHOGRAPHIC 3D ENGINE (Lazy-initialized on toggle)
   ========================================================================== */
const threeCanvas = document.getElementById('scene-canvas');
const threeMarkersLayer = document.getElementById('markers-layer');

const tState = {
  initialized: false,
  target: new THREE.Vector3(-45, 0, -25),
  azimuth: 45,
  elevation: 36,
  zoom: 1.15,
  outlineStrength: 45,
  sunAngle: 135,
  showTrees: true,
  showPins: true,
  shadows: true
};

const tAnim = {
  target: tState.target.clone(),
  azimuth: tState.azimuth,
  elevation: tState.elevation,
  zoom: tState.zoom
};

let renderer, scene, camera, sunLight;
const frustumSize = 620;
const buildingMeshes = [];
const outlineMaterials = [];
let treesGroup = null;
let threeMarkers = [];
let selectedMesh = null;
let selectedOrigEmissive = null;

function makeFacadeTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  if (kind === 'campus_modern') {
    ctx.fillStyle = '#ddd7cb';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#c4bdb0';
      ctx.fillRect(0, y, 256, 5);
      const grad = ctx.createLinearGradient(0, y + 14, 0, y + 52);
      grad.addColorStop(0, '#465e73');
      grad.addColorStop(0.55, '#5a768d');
      grad.addColorStop(1, '#374c5e');
      ctx.fillStyle = grad;
      ctx.fillRect(6, y + 14, 244, 40);
      ctx.fillStyle = '#d7d1c4';
      for (let x = 0; x < 256; x += 64) ctx.fillRect(x, y, 10, 64);
      ctx.fillStyle = '#2d3d4a';
      for (let x = 32; x < 256; x += 32) ctx.fillRect(x, y + 14, 2, 40);
    }
  } else if (kind === 'fau_brick') {
    ctx.fillStyle = '#b9785d';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(90, 42, 26, 0.14)';
    for (let y = 0; y < 256; y += 8) ctx.fillRect(0, y, 256, 2);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#dfd8ca';
      ctx.fillRect(0, y, 256, 8);
      for (let x = 14; x < 248; x += 52) {
        ctx.fillStyle = '#334756';
        ctx.fillRect(x, y + 15, 36, 39);
        ctx.fillStyle = '#536e82';
        ctx.fillRect(x + 2, y + 17, 15, 35);
      }
    }
  } else if (kind === 'garage') {
    ctx.fillStyle = '#d4d1c9';
    ctx.fillRect(0, 0, 256, 256);
    const dh = 256 / 5;
    for (let d = 0; d < 5; d++) {
      const y = d * dh;
      ctx.fillStyle = '#434a52';
      ctx.fillRect(0, y + 16, 256, dh - 20);
      ctx.fillStyle = '#dcd9d1';
      ctx.fillRect(0, y, 256, 17);
      ctx.fillStyle = '#cbc7be';
      for (let x = 0; x < 256; x += 64) ctx.fillRect(x, y, 11, dh);
    }
  } else if (kind === 'residential') {
    ctx.fillStyle = '#eae1d0';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 2; f++) {
      const y = f * 128;
      for (let x = 24; x < 240; x += 68) {
        ctx.fillStyle = '#f8f5ee';
        ctx.fillRect(x - 3, y + 32, 34, 46);
        ctx.fillStyle = '#4d6170';
        ctx.fillRect(x, y + 35, 28, 40);
      }
    }
  } else {
    ctx.fillStyle = '#e3dac8';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#cfc5b2';
      ctx.fillRect(0, y, 256, 4);
      for (let x = 14; x < 248; x += 44) {
        ctx.fillStyle = '#475c6c';
        ctx.fillRect(x, y + 16, 28, 36);
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.repeat.set(1 / 14, kind === 'residential' ? 1 / 7.5 : 1 / 14.5);
  return tex;
}

function clearThreeSelection() {
  if (selectedMesh && selectedOrigEmissive) {
    selectedMesh.material[1].emissive.copy(selectedOrigEmissive);
  }
  selectedMesh = null;
  selectedOrigEmissive = null;
}

function threeFocusLandmark(lm) {
  tAnim.target.set(lm.x, 0, lm.z);
  tAnim.zoom = 2.1;
}

async function initThreeEngine() {
  if (tState.initialized) return;
  tState.initialized = true;

  loaderText.textContent = 'Building live 3D isometric campus engine…';
  loaderEl.classList.remove('hidden');

  renderer = new THREE.WebGLRenderer({
    canvas: threeCanvas,
    antialias: true,
    preserveDrawingBuffer: true
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0xcbd6c5);

  const aspect = window.innerWidth / window.innerHeight;
  camera = new THREE.OrthographicCamera(
    (-frustumSize * aspect) / 2,
    (frustumSize * aspect) / 2,
    frustumSize / 2,
    -frustumSize / 2,
    -1200,
    3000
  );

  scene.add(new THREE.HemisphereLight(0xeef6ff, 0x7c8a6e, 1.05));
  sunLight = new THREE.DirectionalLight(0xfff5e0, 1.65);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const sc = 780;
  Object.assign(sunLight.shadow.camera, { left: -sc, right: sc, top: sc, bottom: -sc, near: 50, far: 2000 });
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);
  updateThreeSun(tState.sunAngle);

  const satTex = await new THREE.TextureLoader().loadAsync('./assets/satellite_ground.jpg');
  satTex.colorSpace = THREE.SRGBColorSpace;
  satTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(sceneData.meta.widthMeters, sceneData.meta.depthMeters),
    new THREE.MeshLambertMaterial({ map: satTex })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // Buildings
  const wallMats = {
    campus_modern: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('campus_modern') }),
    campus_warm: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('campus_warm') }),
    fau_brick: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('fau_brick') }),
    garage: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('garage') }),
    residential: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('residential') }),
    apartment: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('campus_warm') }),
    commercial: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('campus_modern') })
  };

  const roofs = {
    flat: new THREE.MeshLambertMaterial({ color: 0xd5d2c9 }),
    warm: new THREE.MeshLambertMaterial({ color: 0xcdc6b9 }),
    cool: new THREE.MeshLambertMaterial({ color: 0xc4c9cc }),
    garage: new THREE.MeshLambertMaterial({ color: 0xc2c0b9 }),
    res: [
      new THREE.MeshLambertMaterial({ color: 0xb96c4d }),
      new THREE.MeshLambertMaterial({ color: 0xa86047 }),
      new THREE.MeshLambertMaterial({ color: 0x8b6e5a }),
      new THREE.MeshLambertMaterial({ color: 0x6f767c })
    ],
    dome: new THREE.MeshLambertMaterial({ color: 0xefede7 }),
    hvac: new THREE.MeshLambertMaterial({ color: 0xbab7ae })
  };

  const edgeMat = new THREE.LineBasicMaterial({ color: 0x1b2228, transparent: true, opacity: 0.62 });
  outlineMaterials.push(edgeMat);

  const bGroup = new THREE.Group();
  const boxGeom = new THREE.BoxGeometry(1, 1, 1);

  sceneData.buildings.forEach((b, idx) => {
    const pts = b.p;
    if (!pts || pts.length < 3) return;
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();

    const isHipped = b.r === 'hipped';
    const wallH = isHipped ? Math.max(b.h - 1.8, 3.0) : b.h;
    const geom = new THREE.ExtrudeGeometry(shape, { depth: wallH, bevelEnabled: false, curveSegments: 2 });
    const wMat = (wallMats[b.s] || wallMats.campus_warm).clone();
    const tMat = isHipped ? roofs.res[idx % roofs.res.length] : (b.s === 'garage' ? roofs.garage : roofs.flat);

    const mesh = new THREE.Mesh(geom, [tMat, wMat]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { name: b.n, height: b.h, area: b.a };
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geom, 24), edgeMat));
    bGroup.add(mesh);
    buildingMeshes.push(mesh);

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of pts) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    }
    const bw = maxX - minX, bd = maxZ - minZ;

    if (b.r === 'dome') {
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(Math.min(bw, bd) * 0.36, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        roofs.dome
      );
      dome.position.set(b.c[0], wallH, b.c[1]);
      dome.castShadow = true;
      bGroup.add(dome);
    } else if (isHipped && bw < 55 && bd < 55) {
      const roofH = Math.min(2.6, Math.max(1.4, Math.min(bw, bd) * 0.17));
      const hipGeom = new THREE.ExtrudeGeometry(shape, {
        depth: 0.2,
        bevelEnabled: true,
        bevelThickness: roofH,
        bevelSize: -Math.min(bw, bd) * 0.28,
        bevelSegments: 1
      });
      const hip = new THREE.Mesh(hipGeom, roofs.res[idx % roofs.res.length]);
      hip.rotation.x = -Math.PI / 2;
      hip.position.y = wallH;
      hip.castShadow = true;
      hip.add(new THREE.LineSegments(new THREE.EdgesGeometry(hipGeom, 22), edgeMat));
      bGroup.add(hip);
    } else if (b.a > 600 && b.s !== 'garage') {
      const unit = new THREE.Mesh(boxGeom, roofs.hvac);
      unit.scale.set(Math.min(bw * 0.22, 7.5), 2.0, Math.min(bd * 0.18, 5.5));
      unit.position.set(b.c[0], wallH + 1.0, b.c[1]);
      unit.castShadow = true;
      bGroup.add(unit);
    }
  });
  scene.add(bGroup);

  // Real-location 3D Trees
  treesGroup = new THREE.Group();
  const oaks = sceneData.trees.filter((t) => t[2] === 0);
  const palms = sceneData.trees.filter((t) => t[2] === 1);
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  if (oaks.length) {
    const trunkG = new THREE.CylinderGeometry(0.42, 0.62, 3.2, 5);
    trunkG.translate(0, 1.6, 0);
    const trunkI = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ color: 0x624d3b }), oaks.length);
    const canG = new THREE.DodecahedronGeometry(3.2, 1);
    canG.scale(1.12, 0.72, 1.12);
    canG.translate(0, 4.4, 0);
    const canI = new THREE.InstancedMesh(canG, new THREE.MeshLambertMaterial({ color: 0xffffff }), oaks.length);
    canI.castShadow = true;
    const greens = [0x4c7a3e, 0x568443, 0x3f6b35, 0x628c47];
    oaks.forEach(([x, z, , s], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, i * 1.6, 0);
      dummy.scale.set(s, s, s);
      dummy.updateMatrix();
      trunkI.setMatrixAt(i, dummy.matrix);
      canI.setMatrixAt(i, dummy.matrix);
      col.setHex(greens[i % greens.length]);
      canI.setColorAt(i, col);
    });
    trunkI.instanceMatrix.needsUpdate = true;
    canI.instanceMatrix.needsUpdate = true;
    canI.instanceColor.needsUpdate = true;
    treesGroup.add(trunkI, canI);
  }

  if (palms.length) {
    const ptG = new THREE.CylinderGeometry(0.24, 0.42, 7.6, 5);
    ptG.translate(0, 3.8, 0);
    const ptI = new THREE.InstancedMesh(ptG, new THREE.MeshLambertMaterial({ color: 0x8f8270 }), palms.length);
    const crG = new THREE.ConeGeometry(2.6, 2.2, 7);
    crG.rotateX(Math.PI);
    crG.translate(0, 7.8, 0);
    const crI = new THREE.InstancedMesh(crG, new THREE.MeshLambertMaterial({ color: 0x5c8b42 }), palms.length);
    crI.castShadow = true;
    palms.forEach(([x, z, , s], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, i * 2.1, 0);
      dummy.scale.set(s, s * 1.05, s);
      dummy.updateMatrix();
      ptI.setMatrixAt(i, dummy.matrix);
      crI.setMatrixAt(i, dummy.matrix);
    });
    ptI.instanceMatrix.needsUpdate = true;
    crI.instanceMatrix.needsUpdate = true;
    treesGroup.add(ptI, crI);
  }
  scene.add(treesGroup);

  // 3D Landmark Markers
  threeMarkersLayer.innerHTML = '';
  threeMarkers = sceneData.landmarks.map((lm) => {
    const el = document.createElement('div');
    el.className = 'campus-marker';
    const badgeClass = lm.type === 'bc' ? '' : ` ${lm.type}`;
    el.innerHTML = `<span class="marker-badge${badgeClass}">${lm.id}</span><span>${lm.name}</span>`;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      flyToLandmark(lm);
    });
    threeMarkersLayer.appendChild(el);
    return { el, pos: new THREE.Vector3(lm.x, lm.type === 'water' ? 3 : 20, lm.z) };
  });

  bindThreeInteractions();
  updateThreeOutline(tState.outlineStrength);
  loaderEl.classList.add('hidden');
}

function updateThreeSun(angleDeg) {
  tState.sunAngle = angleDeg;
  const rad = THREE.MathUtils.degToRad(angleDeg);
  sunLight.position.set(Math.cos(rad) * 680, 520, Math.sin(rad) * 680);
  document.getElementById('sun-val').textContent = `${Math.round(angleDeg)}°`;
}

function updateThreeOutline(strength) {
  tState.outlineStrength = strength;
  document.getElementById('outline-val').textContent = `${strength}%`;
  outlineMaterials.forEach((m) => { m.opacity = (strength / 100) * 0.88; });
  const mixAlpha = document.getElementById('outline-mix-alpha');
  const edgeMatrix = document.getElementById('edge-strength-matrix');
  if (strength <= 0) {
    threeCanvas.classList.remove('has-outline');
  } else {
    threeCanvas.classList.add('has-outline');
    mixAlpha.setAttribute('slope', ((strength / 100) * 0.52).toFixed(2));
    const gain = -(0.75 + (strength / 100) * 1.1);
    edgeMatrix.setAttribute('values', `${gain.toFixed(2)} 0 0 0 1  0 ${gain.toFixed(2)} 0 0 1  0 0 ${gain.toFixed(2)} 0 1  0 0 0 1 0`);
  }
}

function bindThreeInteractions() {
  let dragging = false, mode = 'pan', sx = 0, sy = 0, moved = 0;

  threeCanvas.addEventListener('contextmenu', (e) => e.preventDefault());
  threeCanvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    mode = (e.button === 2 || e.shiftKey) ? 'rotate' : 'pan';
    sx = e.clientX; sy = e.clientY; moved = 0;
    threeCanvas.setPointerCapture(e.pointerId);
  });

  threeCanvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = e.clientX; sy = e.clientY;
    moved += Math.hypot(dx, dy);

    if (mode === 'rotate') {
      tAnim.azimuth -= dx * 0.35;
      tAnim.elevation = THREE.MathUtils.clamp(tAnim.elevation + dy * 0.22, 22, 68);
      document.getElementById('tilt-slider').value = Math.round(tAnim.elevation);
      document.getElementById('tilt-val').textContent = `${Math.round(tAnim.elevation)}°`;
    } else {
      const upp = frustumSize / (window.innerHeight * tState.zoom);
      const az = THREE.MathUtils.degToRad(tState.azimuth);
      const sinEl = Math.max(0.35, Math.sin(THREE.MathUtils.degToRad(tState.elevation)));
      tAnim.target.x -= (dx * Math.cos(az) + (dy / sinEl) * Math.sin(az)) * upp;
      tAnim.target.z -= (-dx * Math.sin(az) + (dy / sinEl) * Math.cos(az)) * upp;
    }
  });

  threeCanvas.addEventListener('pointerup', (e) => {
    if (dragging && moved < 5 && e.button === 0) {
      const rect = threeCanvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1
      );
      const ray = new THREE.Raycaster();
      ray.setFromCamera(ndc, camera);
      const hits = ray.intersectObjects(buildingMeshes, false);
      if (hits.length) {
        clearThreeSelection();
        selectedMesh = hits[0].object;
        selectedOrigEmissive = selectedMesh.material[1].emissive.clone();
        selectedMesh.material[1].emissive.setHex(0x284b7a);
        const d = selectedMesh.userData;
        const stories = Math.max(1, Math.round(d.height / 3.7));
        showInspector(d.name, `Height: <strong>${d.height} m</strong> (~${stories} stories)<br/>Footprint: ${d.area.toLocaleString()} m²`);
      } else {
        hideInspector();
      }
    }
    dragging = false;
  });

  threeCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    tAnim.zoom = THREE.MathUtils.clamp(tAnim.zoom * (e.deltaY > 0 ? 0.9 : 1.11), 0.55, 3.6);
    document.getElementById('zoom-slider').value = Math.round(tAnim.zoom * 100);
    document.getElementById('zoom-val').textContent = `${tAnim.zoom.toFixed(1)}×`;
  }, { passive: false });

  document.getElementById('outline-slider').addEventListener('input', (e) => updateThreeOutline(Number(e.target.value)));
  document.getElementById('sun-slider').addEventListener('input', (e) => updateThreeSun(Number(e.target.value)));
  document.getElementById('tilt-slider').addEventListener('input', (e) => {
    tAnim.elevation = Number(e.target.value);
    document.getElementById('tilt-val').textContent = `${tAnim.elevation}°`;
  });
  document.getElementById('zoom-slider').addEventListener('input', (e) => {
    tAnim.zoom = Number(e.target.value) / 100;
    document.getElementById('zoom-val').textContent = `${tAnim.zoom.toFixed(1)}×`;
  });
  document.getElementById('toggle-trees').addEventListener('change', (e) => {
    tState.showTrees = e.target.checked;
    if (treesGroup) treesGroup.visible = tState.showTrees;
  });
  document.getElementById('toggle-pins').addEventListener('change', (e) => {
    tState.showPins = e.target.checked;
  });
  document.getElementById('toggle-shadows').addEventListener('change', (e) => {
    tState.shadows = e.target.checked;
    sunLight.castShadow = tState.shadows;
  });
  document.querySelectorAll('[data-az]').forEach((btn) => {
    btn.addEventListener('click', () => {
      tAnim.azimuth = Number(btn.dataset.az);
      document.querySelectorAll('[data-az]').forEach((b) => b.classList.toggle('active', b === btn));
    });
  });
  document.getElementById('btn-reset').addEventListener('click', () => {
    tAnim.target.set(-45, 0, -25);
    tAnim.azimuth = 45; tAnim.elevation = 36; tAnim.zoom = 1.15;
    hideInspector();
  });
  document.getElementById('btn-export').addEventListener('click', () => {
    renderer.render(scene, camera);
    const a = document.createElement('a');
    a.download = 'broward-college-3d-engine.png';
    a.href = threeCanvas.toDataURL('image/png');
    a.click();
  });
}

function renderThreeFrame() {
  if (!tState.initialized || !renderer) return;
  tState.target.lerp(tAnim.target, 0.14);
  tState.azimuth += (tAnim.azimuth - tState.azimuth) * 0.14;
  tState.elevation += (tAnim.elevation - tState.elevation) * 0.14;
  tState.zoom += (tAnim.zoom - tState.zoom) * 0.16;

  const aspect = window.innerWidth / window.innerHeight;
  camera.left = (-frustumSize * aspect) / 2;
  camera.right = (frustumSize * aspect) / 2;
  camera.top = frustumSize / 2;
  camera.bottom = -frustumSize / 2;
  camera.zoom = tState.zoom;
  camera.updateProjectionMatrix();

  const dist = 900;
  const az = THREE.MathUtils.degToRad(tState.azimuth);
  const el = THREE.MathUtils.degToRad(tState.elevation);
  camera.position.set(
    tState.target.x + dist * Math.cos(el) * Math.sin(az),
    dist * Math.sin(el),
    tState.target.z + dist * Math.cos(el) * Math.cos(az)
  );
  camera.lookAt(tState.target);
  renderer.render(scene, camera);

  if (!tState.showPins) {
    threeMarkersLayer.style.display = 'none';
  } else {
    threeMarkersLayer.style.display = 'block';
    const w = window.innerWidth, h = window.innerHeight;
    const v = new THREE.Vector3();
    for (const m of threeMarkers) {
      v.copy(m.pos).project(camera);
      const sx = (v.x * 0.5 + 0.5) * w;
      const sy = (-v.y * 0.5 + 0.5) * h;
      if (v.z > 1 || sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) {
        m.el.style.display = 'none';
      } else {
        m.el.style.display = 'flex';
        m.el.style.left = `${sx}px`;
        m.el.style.top = `${sy}px`;
      }
    }
  }
}

/* ==========================================================================
   View Switching & Global Boot
   ========================================================================== */
async function switchView(view) {
  activeView = view;
  document.querySelectorAll('[data-view]').forEach((b) => {
    b.classList.toggle('active', b.dataset.view === view);
  });

  document.getElementById('iso-sf-viewport').classList.toggle('active', view === 'sf');
  document.getElementById('three-viewport').classList.toggle('active', view === 'three');
  document.getElementById('hud-sf-controls').classList.toggle('hidden', view !== 'sf');
  document.getElementById('hud-three-controls').classList.toggle('hidden', view !== 'three');

  document.getElementById('meta-hint').textContent =
    view === 'sf'
      ? 'Drag: Pan · Scroll: Zoom · Press H: Full Campus'
      : 'Drag: Pan · Scroll: Zoom · Right-Drag: Rotate';

  if (view === 'three' && !tState.initialized) {
    await initThreeEngine();
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function boot() {
  try {
    const [dataRes, sfImg] = await Promise.all([
      fetch('./data/campus_data.json').then((r) => r.json()),
      loadImage('./assets/broward_isometric_sf.jpg')
    ]);
    sceneData = dataRes;

    populateLandmarksDropdown(sceneData.landmarks);
    initSfViewer(sfImg, sceneData.landmarks);

    // Bind global UI
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.dataset.view));
    });
    document.getElementById('insp-close').addEventListener('click', hideInspector);

    const toggleUI = () => {
      uiHidden = !uiHidden;
      document.getElementById('hud-header').classList.toggle('hud-hidden', uiHidden);
      document.getElementById('hud-sf-controls').classList.toggle('hud-hidden', uiHidden);
      document.getElementById('hud-three-controls').classList.toggle('hud-hidden', uiHidden);
      document.getElementById('btn-restore-ui').classList.toggle('hidden', !uiHidden);
    };
    document.getElementById('btn-toggle-ui').addEventListener('click', toggleUI);
    document.getElementById('btn-restore-ui').addEventListener('click', toggleUI);

    window.addEventListener('keydown', (e) => {
      if (document.activeElement.tagName === 'SELECT') return;
      const k = e.key.toLowerCase();
      if (k === 'h' && activeView === 'sf') {
        sfResetHome();
        sfClampTargets();
        hideInspector();
      } else if (k === 'u') {
        toggleUI();
      }
    });

    window.addEventListener('resize', () => {
      resizeSfCanvas();
      sfClampTargets();
      if (renderer) renderer.setSize(window.innerWidth, window.innerHeight);
    });

    loaderEl.classList.add('hidden');

    function loop() {
      requestAnimationFrame(loop);
      if (activeView === 'sf') renderSfFrame();
      else renderThreeFrame();
    }
    loop();
  } catch (err) {
    console.error(err);
    loaderText.textContent = `Failed to load map: ${err.message}`;
  }
}

boot();
