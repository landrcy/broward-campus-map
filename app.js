import * as THREE from 'three';

/* ==========================================================================
   Isometric Broward — Bright, Razor-Sharp Orthographic 3D Campus Engine
   - 4096px crisp Isometric-SF-palette vector ground from 100% real OSM roads,
     sidewalks, parking lots, lakes, tennis courts, and baseball fields
   - 275 exact real OSM building footprints with accurate heights & roofs
   - Detailed multi-clustered Isometric SF 3D live oaks & arching multi-frond
     royal palms with crisp ink outlines
   - Background-free minimal text labels & zero AI-hallucinated holograms
   ========================================================================== */

const canvas = document.getElementById('scene-canvas');
const markersLayer = document.getElementById('markers-layer');
const loaderEl = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');

const state = {
  target: new THREE.Vector3(-42, 0, -20),
  azimuth: 45,
  elevation: 36,
  zoom: 1.2,
  outlineStrength: 75,
  sunAngle: 135,
  showTrees: true,
  showPins: true,
  useSatellite: false,
  uiHidden: false
};

const anim = {
  target: state.target.clone(),
  azimuth: state.azimuth,
  elevation: state.elevation,
  zoom: state.zoom
};

let renderer, scene, camera, sunLight;
let groundMesh = null;
let isoGroundTex = null;
let satGroundTex = null;
let sceneData = null;
const frustumSize = 620;

const buildingMeshes = [];
const outlineMaterials = [];
let treesGroup = null;
let labelItems = [];
let selectedMesh = null;
let selectedOrigEmissive = null;

/* --------------------------------------------------------------------------
   Bright Isometric-SF-Palette Architectural Facade Textures
   -------------------------------------------------------------------------- */
function makeFacadeTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  if (kind === 'campus_modern') {
    // Bright sunlit Florida limestone & crisp blue-gray glass ribbons
    ctx.fillStyle = '#ece6da';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#d3ccbe';
      ctx.fillRect(0, y, 256, 4);
      const grad = ctx.createLinearGradient(0, y + 14, 0, y + 52);
      grad.addColorStop(0, '#5a788f');
      grad.addColorStop(0.45, '#7294ad');
      grad.addColorStop(1, '#476277');
      ctx.fillStyle = grad;
      ctx.fillRect(6, y + 14, 244, 38);
      // Crisp vertical piers & mullions
      ctx.fillStyle = '#e7e1d5';
      for (let x = 0; x < 256; x += 64) ctx.fillRect(x, y, 10, 64);
      ctx.fillStyle = '#334857';
      for (let x = 32; x < 256; x += 32) ctx.fillRect(x, y + 14, 2, 38);
    }
  } else if (kind === 'fau_brick') {
    // Warm sunlit FAU terracotta brick + cream spandrel bands
    ctx.fillStyle = '#cc8467';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(110, 52, 34, 0.12)';
    for (let y = 0; y < 256; y += 8) ctx.fillRect(0, y, 256, 2);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#ede6d8';
      ctx.fillRect(0, y, 256, 8);
      for (let x = 14; x < 248; x += 52) {
        ctx.fillStyle = '#40586b';
        ctx.fillRect(x, y + 15, 36, 38);
        ctx.fillStyle = '#6989a1';
        ctx.fillRect(x + 2, y + 17, 15, 34);
      }
    }
  } else if (kind === 'campus_warm') {
    // Bright South Florida cream stucco + neat recessed windows
    ctx.fillStyle = '#f0e7d6';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#dad0bc';
      ctx.fillRect(0, y, 256, 4);
      for (let x = 14; x < 248; x += 44) {
        ctx.fillStyle = '#506a7d';
        ctx.fillRect(x, y + 16, 28, 36);
        ctx.fillStyle = '#7999b0';
        ctx.fillRect(x + 2, y + 18, 12, 32);
      }
    }
  } else if (kind === 'garage') {
    // Clean sunlit multi-deck concrete parking garage
    ctx.fillStyle = '#e5e2da';
    ctx.fillRect(0, 0, 256, 256);
    const dh = 256 / 5;
    for (let d = 0; d < 5; d++) {
      const y = d * dh;
      ctx.fillStyle = '#576069';
      ctx.fillRect(0, y + 16, 256, dh - 20);
      ctx.fillStyle = '#ece9e1';
      ctx.fillRect(0, y, 256, 17);
      ctx.fillStyle = '#c8c4ba';
      ctx.fillRect(0, y + 15, 256, 2);
      ctx.fillStyle = '#dcd8cf';
      for (let x = 0; x < 256; x += 64) ctx.fillRect(x, y, 11, dh);
    }
  } else if (kind === 'residential') {
    // Sunlit Florida residential stucco
    ctx.fillStyle = '#f3ead9';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 2; f++) {
      const y = f * 128;
      for (let x = 24; x < 240; x += 68) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 3, y + 32, 34, 46);
        ctx.fillStyle = '#5a7487';
        ctx.fillRect(x, y + 35, 28, 40);
        ctx.fillStyle = '#ece6da';
        ctx.fillRect(x + 13, y + 35, 2, 40);
        ctx.fillRect(x, y + 54, 28, 2);
      }
    }
  } else {
    // Clean commercial / apartment concrete
    ctx.fillStyle = '#ebe6dc';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#d6d0c4';
      ctx.fillRect(0, y, 256, 4);
      for (let x = 16; x < 244; x += 56) {
        ctx.fillStyle = '#556e80';
        ctx.fillRect(x, y + 15, 34, 37);
        ctx.fillStyle = '#7c9ab0';
        ctx.fillRect(x + 2, y + 17, 14, 33);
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

/* --------------------------------------------------------------------------
   Build 275 Real OSM 3D Buildings with Crisp Ink Outlines
   -------------------------------------------------------------------------- */
function buildBuildings(buildings) {
  const wallMaterials = {
    campus_modern: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('campus_modern') }),
    campus_warm: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('campus_warm') }),
    fau_brick: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('fau_brick') }),
    garage: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('garage') }),
    residential: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('residential') }),
    apartment: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('commercial') }),
    commercial: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('commercial') })
  };

  const roofs = {
    flat_light: new THREE.MeshLambertMaterial({ color: 0xe6e3dc }),
    flat_warm: new THREE.MeshLambertMaterial({ color: 0xdfd8cb }),
    flat_cool: new THREE.MeshLambertMaterial({ color: 0xd9dee2 }),
    garage_deck: new THREE.MeshLambertMaterial({ color: 0xd8d5ce }),
    res: [
      new THREE.MeshLambertMaterial({ color: 0xc97b59 }),
      new THREE.MeshLambertMaterial({ color: 0xb86d4f }),
      new THREE.MeshLambertMaterial({ color: 0x9b7c64 }),
      new THREE.MeshLambertMaterial({ color: 0x7c868e })
    ],
    dome_white: new THREE.MeshLambertMaterial({ color: 0xf7f5ef }),
    hvac: new THREE.MeshLambertMaterial({ color: 0xd0cdc5 })
  };

  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x20272e,
    transparent: true,
    opacity: 0.72
  });
  outlineMaterials.push(edgeMat);

  const subEdgeMat = new THREE.LineBasicMaterial({
    color: 0x303942,
    transparent: true,
    opacity: 0.55
  });
  outlineMaterials.push(subEdgeMat);

  const group = new THREE.Group();
  const hvacGeom = new THREE.BoxGeometry(1, 1, 1);

  buildings.forEach((b, idx) => {
    const pts = b.p;
    if (!pts || pts.length < 3) return;

    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
    shape.closePath();

    const h = b.h;
    const isHipped = b.r === 'hipped';
    const wallH = isHipped ? Math.max(h - 1.8, 3.0) : h;

    const extrudeGeom = new THREE.ExtrudeGeometry(shape, {
      depth: wallH,
      bevelEnabled: false,
      curveSegments: 2
    });

    const wallMat = (wallMaterials[b.s] || wallMaterials.campus_warm).clone();
    let topMat = roofs.flat_light;
    if (b.s === 'garage') topMat = roofs.garage_deck;
    else if (b.s === 'fau_brick') topMat = roofs.flat_warm;
    else if (b.s === 'campus_modern') topMat = roofs.flat_cool;
    else if (isHipped) topMat = roofs.res[idx % roofs.res.length];

    const mesh = new THREE.Mesh(extrudeGeom, [topMat, wallMat]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { name: b.n, height: b.h, area: b.a, center: b.c };

    // Razor-sharp native WebGL outline on every building edge
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(extrudeGeom, 24), edgeMat));
    group.add(mesh);
    buildingMeshes.push(mesh);

    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of pts) {
      if (px < minX) minX = px; if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz; if (pz > maxZ) maxZ = pz;
    }
    const bw = maxX - minX, bd = maxZ - minZ;
    const cx = b.c[0], cz = b.c[1];

    if (isHipped && bw < 55 && bd < 55) {
      const roofH = Math.min(2.6, Math.max(1.4, Math.min(bw, bd) * 0.17));
      const hipGeom = new THREE.ExtrudeGeometry(shape, {
        depth: 0.22,
        bevelEnabled: true,
        bevelThickness: roofH,
        bevelSize: -Math.min(bw, bd) * 0.28,
        bevelSegments: 1
      });
      const hip = new THREE.Mesh(hipGeom, roofs.res[idx % roofs.res.length]);
      hip.rotation.x = -Math.PI / 2;
      hip.position.y = wallH;
      hip.castShadow = true;
      hip.receiveShadow = true;
      hip.add(new THREE.LineSegments(new THREE.EdgesGeometry(hipGeom, 22), edgeMat));
      group.add(hip);
    } else if (b.r === 'dome') {
      const r = Math.min(bw, bd) * 0.36;
      const domeGeom = new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const dome = new THREE.Mesh(domeGeom, roofs.dome_white);
      dome.position.set(cx, wallH, cz);
      dome.castShadow = true;
      dome.receiveShadow = true;
      dome.add(new THREE.LineSegments(new THREE.EdgesGeometry(domeGeom, 28), subEdgeMat));
      group.add(dome);
    } else if (b.r === 'theater') {
      const fly = new THREE.Mesh(hvacGeom, roofs.flat_warm);
      fly.scale.set(bw * 0.36, 5.2, bd * 0.38);
      fly.position.set(cx, wallH + 2.6, cz);
      fly.castShadow = true;
      fly.receiveShadow = true;
      fly.add(new THREE.LineSegments(new THREE.EdgesGeometry(hvacGeom), edgeMat));
      group.add(fly);
    } else if (b.a > 500 && b.s !== 'garage') {
      const unitCount = b.a > 2400 ? 3 : 2;
      for (let u = 0; u < unitCount; u++) {
        const uw = Math.min(bw * 0.21, 7.2);
        const ud = Math.min(bd * 0.17, 5.2);
        const uh = u === 0 ? 2.0 : 1.3;
        const ox = (u - (unitCount - 1) * 0.5) * Math.min(bw * 0.24, 11);
        const oz = (u % 2 === 0 ? -1 : 1) * Math.min(bd * 0.12, 4);
        const unit = new THREE.Mesh(hvacGeom, roofs.hvac);
        unit.scale.set(uw, uh, ud);
        unit.position.set(cx + ox, wallH + uh * 0.5, cz + oz);
        unit.castShadow = true;
        unit.receiveShadow = true;
        unit.add(new THREE.LineSegments(new THREE.EdgesGeometry(hvacGeom), subEdgeMat));
        group.add(unit);
      }
    }
  });

  scene.add(group);
}

/* --------------------------------------------------------------------------
   Detailed Isometric-SF-Style 3D Trees (Multi-Clustered Oaks & Frond Palms)
   -------------------------------------------------------------------------- */
function buildDetailedTrees(trees) {
  treesGroup = new THREE.Group();

  const oaks = trees.filter((t) => t[2] === 0);
  const palms = trees.filter((t) => t[2] === 1);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // Subtle dark-green ink silhouette outline material for lush Isometric SF trees
  const treeOutlineMat = new THREE.MeshBasicMaterial({
    color: 0x26381e,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.72
  });
  outlineMaterials.push(treeOutlineMat);

  // 1. Lush Multi-Clustered South Florida Live Oaks (4 sculpted organic foliage puffs!)
  if (oaks.length > 0) {
    const trunkGeom = new THREE.CylinderGeometry(0.38, 0.65, 3.0, 6);
    trunkGeom.translate(0, 1.5, 0);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x725943 });
    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, oaks.length);
    trunkInst.castShadow = true;

    // 4 overlapping sculpted puffs per oak: base-left, base-right, mid-back, bright crown
    const puffSpecs = [
      { r: 2.35, sx: 1.15, sy: 0.82, sz: 1.1,  x: -1.1, y: 3.9, z:  0.6, palette: [0x588a3e, 0x629644, 0x4f7f38] },
      { r: 2.25, sx: 1.12, sy: 0.84, sz: 1.12, x:  1.2, y: 4.1, z: -0.5, palette: [0x659947, 0x70a64e, 0x5c8e40] },
      { r: 2.1,  sx: 1.08, sy: 0.85, sz: 1.08, x:  0.2, y: 4.0, z: -1.2, palette: [0x54833b, 0x5f9142, 0x4b7834] },
      { r: 2.25, sx: 1.1,  sy: 0.78, sz: 1.1,  x:  0.0, y: 5.3, z:  0.15, palette: [0x7eb355, 0x89be5e, 0x72a84c] }
    ];

    puffSpecs.forEach((spec, pIdx) => {
      const g = new THREE.IcosahedronGeometry(spec.r, 1);
      g.scale(spec.sx, spec.sy, spec.sz);
      g.translate(spec.x, spec.y, spec.z);

      const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
      const inst = new THREE.InstancedMesh(g, mat, oaks.length);
      inst.castShadow = true;
      inst.receiveShadow = true;

      // Crisp inverted-hull ink outline around each foliage puff
      const outG = new THREE.IcosahedronGeometry(spec.r * 1.08, 1);
      outG.scale(spec.sx, spec.sy, spec.sz);
      outG.translate(spec.x, spec.y, spec.z);
      const outInst = new THREE.InstancedMesh(outG, treeOutlineMat, oaks.length);

      oaks.forEach(([x, z, , s], i) => {
        dummy.position.set(x, 0, z);
        dummy.rotation.set(0, (i * 1.618 + pIdx * 0.4) % (Math.PI * 2), 0);
        dummy.scale.set(s, s * (0.92 + (i % 3) * 0.08), s);
        dummy.updateMatrix();
        if (pIdx === 0) trunkInst.setMatrixAt(i, dummy.matrix);
        inst.setMatrixAt(i, dummy.matrix);
        outInst.setMatrixAt(i, dummy.matrix);

        color.setHex(spec.palette[(i + pIdx) % spec.palette.length]);
        inst.setColorAt(i, color);
      });

      inst.instanceMatrix.needsUpdate = true;
      inst.instanceColor.needsUpdate = true;
      outInst.instanceMatrix.needsUpdate = true;
      treesGroup.add(inst, outInst);
    });

    trunkInst.instanceMatrix.needsUpdate = true;
    treesGroup.add(trunkInst);
  }

  // 2. Detailed South Florida Royal Palms (Curved trunk + 7 arching frond blades!)
  if (palms.length > 0) {
    const pTrunkGeom = new THREE.CylinderGeometry(0.22, 0.42, 7.8, 6);
    pTrunkGeom.translate(0, 3.9, 0);
    const pTrunkMat = new THREE.MeshLambertMaterial({ color: 0x9b8e7a });
    const pTrunkInst = new THREE.InstancedMesh(pTrunkGeom, pTrunkMat, palms.length);
    pTrunkInst.castShadow = true;

    // Build a single merged 7-frond arching palm crown geometry
    const frondCount = 7;
    const frondMeshes = [];
    const frondShape = new THREE.Shape();
    frondShape.moveTo(0, 0);
    frondShape.quadraticCurveTo(0.42, 1.4, 0.14, 3.2);
    frondShape.lineTo(0, 3.55);
    frondShape.lineTo(-0.14, 3.2);
    frondShape.quadraticCurveTo(-0.42, 1.4, 0, 0);

    const singleFrond = new THREE.ShapeGeometry(frondShape, 5);
    // Curve the frond gracefully downward along its length
    const pos = singleFrond.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const fy = pos.getY(k);
      const bendZ = -0.18 * fy * fy;
      pos.setZ(k, bendZ);
    }
    singleFrond.rotateX(-Math.PI / 2 + 0.35);
    singleFrond.computeVertexNormals();

    const frondMat = new THREE.MeshLambertMaterial({
      color: 0x6ea347,
      side: THREE.DoubleSide
    });

    for (let f = 0; f < frondCount; f++) {
      const fg = singleFrond.clone();
      fg.rotateY((f / frondCount) * Math.PI * 2);
      fg.translate(0, 7.85, 0);
      const fInst = new THREE.InstancedMesh(fg, frondMat, palms.length);
      fInst.castShadow = true;
      frondMeshes.push(fInst);
    }

    // Center palm heart cluster
    const heartGeom = new THREE.DodecahedronGeometry(0.75, 0);
    heartGeom.translate(0, 7.8, 0);
    const heartInst = new THREE.InstancedMesh(
      heartGeom,
      new THREE.MeshLambertMaterial({ color: 0x82b856 }),
      palms.length
    );

    palms.forEach(([x, z, , s], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, (i * 2.13) % (Math.PI * 2), 0);
      dummy.scale.set(s, s * 1.04, s);
      dummy.updateMatrix();
      pTrunkInst.setMatrixAt(i, dummy.matrix);
      heartInst.setMatrixAt(i, dummy.matrix);
      for (const fm of frondMeshes) fm.setMatrixAt(i, dummy.matrix);
    });

    pTrunkInst.instanceMatrix.needsUpdate = true;
    heartInst.instanceMatrix.needsUpdate = true;
    for (const fm of frondMeshes) fm.instanceMatrix.needsUpdate = true;

    treesGroup.add(pTrunkInst, heartInst, ...frondMeshes);
  }

  scene.add(treesGroup);
}

/* --------------------------------------------------------------------------
   Minimal Clean Text-Only Landmark Labels (No Background Box)
   -------------------------------------------------------------------------- */
function setupLandmarks(landmarks) {
  const select = document.getElementById('landmark-select');
  markersLayer.innerHTML = '';
  labelItems = [];

  landmarks.forEach((lm, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${lm.id} · ${lm.name}`;
    select.appendChild(opt);

    const el = document.createElement('div');
    el.className = `campus-label${lm.type === 'bc' ? '' : ` ${lm.type}`}`;
    el.textContent = lm.type === 'water' ? lm.name : `${lm.id} ${lm.name}`;

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      focusLandmark(lm);
    });

    markersLayer.appendChild(el);
    labelItems.push({
      el,
      pos: new THREE.Vector3(lm.x, lm.type === 'water' ? 2 : 21, lm.z)
    });
  });

  select.addEventListener('change', (e) => {
    if (e.target.value === '') return;
    const lm = landmarks[Number(e.target.value)];
    if (lm) focusLandmark(lm);
  });

  document.getElementById('btn-random').addEventListener('click', () => {
    const lm = landmarks[Math.floor(Math.random() * landmarks.length)];
    focusLandmark(lm);
  });
}

function focusLandmark(lm) {
  anim.target.set(lm.x, 0, lm.z);
  anim.zoom = 2.25;
  document.getElementById('zoom-slider').value = 225;
  document.getElementById('zoom-val').textContent = '2.3×';
  showInspector(lm.name, lm.desc);
}

function updateLabels() {
  if (!state.showPins || !camera) {
    markersLayer.style.display = 'none';
    return;
  }
  markersLayer.style.display = 'block';

  const w = window.innerWidth;
  const h = window.innerHeight;
  const v = new THREE.Vector3();

  for (const item of labelItems) {
    v.copy(item.pos).project(camera);
    const sx = (v.x * 0.5 + 0.5) * w;
    const sy = (-v.y * 0.5 + 0.5) * h;

    if (v.z > 1 || sx < -80 || sx > w + 80 || sy < -30 || sy > h + 30) {
      item.el.style.display = 'none';
    } else {
      item.el.style.display = 'block';
      item.el.style.left = `${sx}px`;
      item.el.style.top = `${sy}px`;
    }
  }
}

/* --------------------------------------------------------------------------
   Camera, Lighting & Outlines
   -------------------------------------------------------------------------- */
function updateCamera() {
  const aspect = window.innerWidth / window.innerHeight;
  camera.left = (-frustumSize * aspect) / 2;
  camera.right = (frustumSize * aspect) / 2;
  camera.top = frustumSize / 2;
  camera.bottom = -frustumSize / 2;
  camera.zoom = state.zoom;
  camera.updateProjectionMatrix();

  const dist = 900;
  const az = THREE.MathUtils.degToRad(state.azimuth);
  const el = THREE.MathUtils.degToRad(state.elevation);
  camera.position.set(
    state.target.x + dist * Math.cos(el) * Math.sin(az),
    dist * Math.sin(el),
    state.target.z + dist * Math.cos(el) * Math.cos(az)
  );
  camera.lookAt(state.target);
}

function updateSunLight(angleDeg) {
  state.sunAngle = angleDeg;
  const rad = THREE.MathUtils.degToRad(angleDeg);
  sunLight.position.set(Math.cos(rad) * 680, 560, Math.sin(rad) * 680);
  document.getElementById('sun-val').textContent = `${Math.round(angleDeg)}°`;
}

function updateOutline(strength) {
  state.outlineStrength = strength;
  document.getElementById('outline-val').textContent = `${strength}%`;
  const op = (strength / 100) * 0.92;
  outlineMaterials.forEach((m) => {
    m.opacity = op;
    m.visible = strength > 0;
  });
}

/* --------------------------------------------------------------------------
   Building Inspector & Raycasting
   -------------------------------------------------------------------------- */
function showInspector(title, htmlMeta) {
  document.getElementById('insp-name').textContent = title;
  document.getElementById('insp-meta').innerHTML = htmlMeta;
  document.getElementById('inspector-card').classList.remove('hidden');
}

function clearSelection() {
  if (selectedMesh && selectedOrigEmissive) {
    selectedMesh.material[1].emissive.copy(selectedOrigEmissive);
  }
  selectedMesh = null;
  selectedOrigEmissive = null;
  document.getElementById('inspector-card').classList.add('hidden');
}

function pickBuilding(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -((clientY - rect.top) / rect.height) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(buildingMeshes, false);

  if (!hits.length) {
    clearSelection();
    return;
  }

  clearSelection();
  selectedMesh = hits[0].object;
  selectedOrigEmissive = selectedMesh.material[1].emissive.clone();
  selectedMesh.material[1].emissive.setHex(0x284b7a);

  const d = selectedMesh.userData;
  const stories = Math.max(1, Math.round(d.height / 3.7));
  showInspector(
    d.name,
    `Height: <strong>${d.height} m</strong> (~${stories} ${stories === 1 ? 'story' : 'stories'})<br/>Footprint: ${d.area.toLocaleString()} m²`
  );
}

/* --------------------------------------------------------------------------
   Pointer Interaction & HUD Controls
   -------------------------------------------------------------------------- */
function bindInteractions() {
  let dragging = false, mode = 'pan', sx = 0, sy = 0, moved = 0;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    mode = (e.button === 2 || e.shiftKey) ? 'rotate' : 'pan';
    sx = e.clientX; sy = e.clientY; moved = 0;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    sx = e.clientX; sy = e.clientY;
    moved += Math.hypot(dx, dy);

    if (mode === 'rotate') {
      anim.azimuth -= dx * 0.35;
      anim.elevation = THREE.MathUtils.clamp(anim.elevation + dy * 0.22, 22, 68);
      document.getElementById('tilt-slider').value = Math.round(anim.elevation);
      document.getElementById('tilt-val').textContent = `${Math.round(anim.elevation)}°`;
      syncAngleButtons(anim.azimuth);
    } else {
      const upp = frustumSize / (window.innerHeight * state.zoom);
      const az = THREE.MathUtils.degToRad(state.azimuth);
      const sinEl = Math.max(0.35, Math.sin(THREE.MathUtils.degToRad(state.elevation)));
      anim.target.x -= (dx * Math.cos(az) + (dy / sinEl) * Math.sin(az)) * upp;
      anim.target.z -= (-dx * Math.sin(az) + (dy / sinEl) * Math.cos(az)) * upp;

      const maxX = (sceneData?.meta.widthMeters || 1400) * 0.42;
      const maxZ = (sceneData?.meta.depthMeters || 1300) * 0.42;
      anim.target.x = THREE.MathUtils.clamp(anim.target.x, -maxX, maxX);
      anim.target.z = THREE.MathUtils.clamp(anim.target.z, -maxZ, maxZ);
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (dragging && moved < 5 && e.button === 0) {
      pickBuilding(e.clientX, e.clientY);
    }
    dragging = false;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    anim.zoom = THREE.MathUtils.clamp(anim.zoom * (e.deltaY > 0 ? 0.9 : 1.12), 0.55, 4.2);
    document.getElementById('zoom-slider').value = Math.round(anim.zoom * 100);
    document.getElementById('zoom-val').textContent = `${anim.zoom.toFixed(1)}×`;
  }, { passive: false });

  document.getElementById('outline-slider').addEventListener('input', (e) => updateOutline(Number(e.target.value)));
  document.getElementById('sun-slider').addEventListener('input', (e) => updateSunLight(Number(e.target.value)));
  document.getElementById('tilt-slider').addEventListener('input', (e) => {
    anim.elevation = Number(e.target.value);
    document.getElementById('tilt-val').textContent = `${anim.elevation}°`;
  });
  document.getElementById('zoom-slider').addEventListener('input', (e) => {
    anim.zoom = Number(e.target.value) / 100;
    document.getElementById('zoom-val').textContent = `${anim.zoom.toFixed(1)}×`;
  });

  document.getElementById('toggle-trees').addEventListener('change', (e) => {
    state.showTrees = e.target.checked;
    if (treesGroup) treesGroup.visible = state.showTrees;
  });

  document.getElementById('toggle-pins').addEventListener('change', (e) => {
    state.showPins = e.target.checked;
  });

  document.getElementById('toggle-sat').addEventListener('change', async (e) => {
    state.useSatellite = e.target.checked;
    if (state.useSatellite && !satGroundTex) {
      satGroundTex = await new THREE.TextureLoader().loadAsync('./assets/satellite_ground.jpg');
      satGroundTex.colorSpace = THREE.SRGBColorSpace;
      satGroundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
    }
    if (groundMesh) {
      groundMesh.material.map = state.useSatellite ? satGroundTex : isoGroundTex;
      groundMesh.material.needsUpdate = true;
    }
  });

  document.querySelectorAll('[data-az]').forEach((btn) => {
    btn.addEventListener('click', () => {
      anim.azimuth = Number(btn.dataset.az);
      syncAngleButtons(anim.azimuth);
    });
  });

  const resetHome = () => {
    anim.target.set(-42, 0, -20);
    anim.azimuth = 45;
    anim.elevation = 36;
    anim.zoom = 1.2;
    document.getElementById('tilt-slider').value = 36;
    document.getElementById('tilt-val').textContent = '36°';
    document.getElementById('zoom-slider').value = 120;
    document.getElementById('zoom-val').textContent = '1.2×';
    syncAngleButtons(45);
    clearSelection();
  };

  document.getElementById('btn-reset').addEventListener('click', resetHome);
  document.getElementById('insp-close').addEventListener('click', clearSelection);

  document.getElementById('btn-export').addEventListener('click', () => {
    renderer.render(scene, camera);
    const a = document.createElement('a');
    a.download = 'broward-college-isometric.png';
    a.href = canvas.toDataURL('image/png');
    a.click();
  });

  const toggleUI = () => {
    state.uiHidden = !state.uiHidden;
    document.getElementById('hud-header').classList.toggle('hud-hidden', state.uiHidden);
    document.getElementById('hud-controls').classList.toggle('hud-hidden', state.uiHidden);
    document.getElementById('btn-restore-ui').classList.toggle('hidden', !state.uiHidden);
  };
  document.getElementById('btn-toggle-ui').addEventListener('click', toggleUI);
  document.getElementById('btn-restore-ui').addEventListener('click', toggleUI);

  window.addEventListener('keydown', (e) => {
    if (document.activeElement.tagName === 'SELECT') return;
    const k = e.key.toLowerCase();
    if (k === 'h') resetHome();
    else if (k === 'u') toggleUI();
  });
}

function syncAngleButtons(az) {
  const norm = ((az % 360) + 360) % 360;
  document.querySelectorAll('[data-az]').forEach((btn) => {
    btn.classList.toggle('active', Math.abs(norm - Number(btn.dataset.az)) < 12);
  });
}

/* --------------------------------------------------------------------------
   Main Initialization
   -------------------------------------------------------------------------- */
async function init() {
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.LinearToneMapping;
    renderer.toneMappingExposure = 1.1;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x92b86c);

    const aspect = window.innerWidth / window.innerHeight;
    camera = new THREE.OrthographicCamera(
      (-frustumSize * aspect) / 2,
      (frustumSize * aspect) / 2,
      frustumSize / 2,
      -frustumSize / 2,
      -1200,
      3000
    );

    // Bright, airy Isometric SF daylight (zero muddy darkness!)
    const hemi = new THREE.HemisphereLight(0xf6fbff, 0x9ab57c, 1.55);
    scene.add(hemi);

    sunLight = new THREE.DirectionalLight(0xfff9eb, 1.35);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.set(2048, 2048);
    const sc = 780;
    Object.assign(sunLight.shadow.camera, {
      left: -sc, right: sc, top: sc, bottom: -sc, near: 50, far: 2000
    });
    sunLight.shadow.bias = -0.0004;
    scene.add(sunLight);
    updateSunLight(state.sunAngle);

    loaderText.textContent = 'Loading 4096px Isometric SF ground & 275 real buildings…';
    const [dataRes, groundTex] = await Promise.all([
      fetch('./data/campus_data.json').then((r) => r.json()),
      new THREE.TextureLoader().loadAsync('./assets/iso_sf_ground.jpg')
    ]);
    sceneData = dataRes;
    isoGroundTex = groundTex;
    isoGroundTex.colorSpace = THREE.SRGBColorSpace;
    isoGroundTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    groundMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(sceneData.meta.widthMeters, sceneData.meta.depthMeters),
      new THREE.MeshLambertMaterial({ map: isoGroundTex })
    );
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    buildBuildings(sceneData.buildings);
    buildDetailedTrees(sceneData.trees);
    setupLandmarks(sceneData.landmarks);

    updateOutline(state.outlineStrength);
    bindInteractions();

    window.addEventListener('resize', () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
      updateCamera();
    });

    loaderEl.classList.add('hidden');

    function animate() {
      requestAnimationFrame(animate);
      state.target.lerp(anim.target, 0.14);
      state.azimuth += (anim.azimuth - state.azimuth) * 0.14;
      state.elevation += (anim.elevation - state.elevation) * 0.14;
      state.zoom += (anim.zoom - state.zoom) * 0.16;

      updateCamera();
      updateLabels();
      renderer.render(scene, camera);
    }
    animate();
  } catch (err) {
    console.error(err);
    loaderText.textContent = `Error loading 3D campus: ${err.message}`;
  }
}

init();
