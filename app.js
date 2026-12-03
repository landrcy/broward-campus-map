import * as THREE from 'three';

/* ==========================================================================
   Broward College — True Orthographic 3D Isometric Campus Engine (Three.js)
   - Real Esri World Imagery stitched aerial ground (pixel-aligned in Mercator)
   - Exact OpenStreetMap building footprints with accurate per-building heights
   - Procedural architectural window/brick/garage facades + rooftop HVAC/domes
   - Real-location 3D live oaks & royal palms sampled from satellite canopy
   - Crisp geometry ink outlines + optional subtle SVG edge-outline filter
   ========================================================================== */

const canvas = document.getElementById('scene-canvas');
const markersLayer = document.getElementById('markers-layer');
const loaderEl = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');

const state = {
  target: new THREE.Vector3(-45, 0, -25), // Campus core center offset
  azimuth: 45,       // Classic diagonal isometric angle (degrees)
  elevation: 36,     // Classic isometric tilt (degrees)
  zoom: 1.15,        // Orthographic zoom factor
  outlineStrength: 45,
  sunAngle: 135,
  showTrees: true,
  showPins: true,
  shadows: true,
  uiHidden: false
};

// Smooth animation targets
const anim = {
  target: state.target.clone(),
  azimuth: state.azimuth,
  elevation: state.elevation,
  zoom: state.zoom
};

let renderer, scene, camera, sunLight;
let sceneData = null;
let frustumSize = 620;

const buildingMeshes = [];
const outlineMaterials = [];
let treesGroup = null;
let markerItems = [];
let selectedMesh = null;
let selectedOrigEmissive = null;

/* --------------------------------------------------------------------------
   Procedural Realistic Architectural Facade Textures
   -------------------------------------------------------------------------- */
function makeFacadeTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  if (kind === 'campus_modern') {
    // Pale limestone concrete + reflective dark blue-slate window ribbons
    ctx.fillStyle = '#ddd7cb';
    ctx.fillRect(0, 0, 256, 256);
    const floors = 4;
    const fh = 256 / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      // Floor slab shadow line
      ctx.fillStyle = '#c4bdb0';
      ctx.fillRect(0, y, 256, 5);
      // Window ribbon
      const grad = ctx.createLinearGradient(0, y + 14, 0, y + fh - 12);
      grad.addColorStop(0, '#465e73');
      grad.addColorStop(0.55, '#5a768d');
      grad.addColorStop(1, '#374c5e');
      ctx.fillStyle = grad;
      ctx.fillRect(6, y + 14, 244, fh - 24);
      // Vertical concrete piers & mullions
      ctx.fillStyle = '#d7d1c4';
      for (let x = 0; x < 256; x += 64) {
        ctx.fillRect(x, y, 10, fh);
      }
      ctx.fillStyle = '#2d3d4a';
      for (let x = 32; x < 256; x += 32) {
        ctx.fillRect(x, y + 14, 2, fh - 24);
      }
    }
  } else if (kind === 'fau_brick') {
    // Warm FAU terracotta brick + cream spandrels + dark architectural glass
    ctx.fillStyle = '#b9785d';
    ctx.fillRect(0, 0, 256, 256);
    // Subtle brick texture bands
    ctx.fillStyle = 'rgba(90, 42, 26, 0.14)';
    for (let y = 0; y < 256; y += 8) {
      ctx.fillRect(0, y, 256, 2);
    }
    const floors = 4;
    const fh = 256 / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      ctx.fillStyle = '#dfd8ca';
      ctx.fillRect(0, y, 256, 8);
      for (let x = 14; x < 248; x += 52) {
        ctx.fillStyle = '#334756';
        ctx.fillRect(x, y + 15, 36, fh - 25);
        ctx.fillStyle = '#536e82';
        ctx.fillRect(x + 2, y + 17, 15, fh - 29);
      }
    }
  } else if (kind === 'campus_warm') {
    // South Florida warm sand/cream stucco + neat recessed windows
    ctx.fillStyle = '#e3dac8';
    ctx.fillRect(0, 0, 256, 256);
    const floors = 4;
    const fh = 256 / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      ctx.fillStyle = '#cfc5b2';
      ctx.fillRect(0, y, 256, 4);
      for (let x = 14; x < 248; x += 44) {
        ctx.fillStyle = '#475c6c';
        ctx.fillRect(x, y + 16, 28, fh - 28);
        ctx.fillStyle = '#688296';
        ctx.fillRect(x + 2, y + 18, 12, fh - 32);
      }
    }
  } else if (kind === 'garage') {
    // Multi-level open concrete parking garage decks
    ctx.fillStyle = '#d4d1c9';
    ctx.fillRect(0, 0, 256, 256);
    const decks = 5;
    const dh = 256 / decks;
    for (let d = 0; d < decks; d++) {
      const y = d * dh;
      // Shadowed open parking bay
      ctx.fillStyle = '#434a52';
      ctx.fillRect(0, y + 16, 256, dh - 20);
      // Bright concrete parapet wall
      ctx.fillStyle = '#dcd9d1';
      ctx.fillRect(0, y, 256, 17);
      ctx.fillStyle = '#b7b3aa';
      ctx.fillRect(0, y + 15, 256, 3);
      // Vertical concrete columns
      ctx.fillStyle = '#cbc7be';
      for (let x = 0; x < 256; x += 64) {
        ctx.fillRect(x, y, 11, dh);
      }
    }
  } else if (kind === 'residential') {
    // Warm Florida residential cream/peach stucco with small windows
    ctx.fillStyle = '#eae1d0';
    ctx.fillRect(0, 0, 256, 256);
    const floors = 2;
    const fh = 256 / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      for (let x = 24; x < 240; x += 68) {
        ctx.fillStyle = '#f8f5ee';
        ctx.fillRect(x - 3, y + 32, 34, 46);
        ctx.fillStyle = '#4d6170';
        ctx.fillRect(x, y + 35, 28, 40);
        ctx.fillStyle = '#e6dfd2';
        ctx.fillRect(x + 13, y + 35, 2, 40);
        ctx.fillRect(x, y + 54, 28, 2);
      }
    }
  } else if (kind === 'apartment') {
    // Modern Florida multi-family stucco & balconies
    ctx.fillStyle = '#e5dccb';
    ctx.fillRect(0, 0, 256, 256);
    const floors = 4;
    const fh = 256 / floors;
    for (let f = 0; f < floors; f++) {
      const y = f * fh;
      ctx.fillStyle = '#d1c7b6';
      ctx.fillRect(0, y, 256, 5);
      for (let x = 16; x < 244; x += 60) {
        ctx.fillStyle = '#4e6170';
        ctx.fillRect(x, y + 14, 38, fh - 22);
        ctx.fillStyle = '#c4bab0';
        ctx.fillRect(x - 2, y + fh - 16, 42, 6);
      }
    }
  } else {
    // Commercial / retail concrete
    ctx.fillStyle = '#dedad0';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#445868';
    ctx.fillRect(14, 150, 228, 86);
    ctx.fillStyle = '#c9c4b8';
    for (let x = 14; x < 242; x += 46) {
      ctx.fillRect(x, 150, 6, 86);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;

  // Physical scale: ~14m horizontally, ~14m vertically per 256px repeat
  if (kind === 'residential') {
    tex.repeat.set(1 / 12, 1 / 7.5);
  } else if (kind === 'garage') {
    tex.repeat.set(1 / 16, 1 / 16.5);
  } else {
    tex.repeat.set(1 / 14, 1 / 14.5);
  }
  return tex;
}

/* --------------------------------------------------------------------------
   Build 3D Buildings with Accurate Heights, Roofs, HVAC Units & Ink Outlines
   -------------------------------------------------------------------------- */
function buildBuildings(buildings) {
  const wallMaterials = {
    campus_modern: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('campus_modern') }),
    campus_warm: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('campus_warm') }),
    fau_brick: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('fau_brick') }),
    garage: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('garage') }),
    residential: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('residential') }),
    apartment: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('apartment') }),
    commercial: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('commercial') })
  };

  const roofPalette = {
    flat_light: new THREE.MeshLambertMaterial({ color: 0xd5d2c9 }),
    flat_warm: new THREE.MeshLambertMaterial({ color: 0xcdc6b9 }),
    flat_cool: new THREE.MeshLambertMaterial({ color: 0xc4c9cc }),
    garage_deck: new THREE.MeshLambertMaterial({ color: 0xc2c0b9 }),
    terracotta_1: new THREE.MeshLambertMaterial({ color: 0xb96c4d }),
    terracotta_2: new THREE.MeshLambertMaterial({ color: 0xa86047 }),
    shingle_brown: new THREE.MeshLambertMaterial({ color: 0x8b6e5a }),
    shingle_slate: new THREE.MeshLambertMaterial({ color: 0x6f767c }),
    dome_white: new THREE.MeshLambertMaterial({ color: 0xefede7 }),
    hvac: new THREE.MeshLambertMaterial({ color: 0xbab7ae })
  };

  const edgeMat = new THREE.LineBasicMaterial({
    color: 0x1b2228,
    transparent: true,
    opacity: 0.62
  });
  outlineMaterials.push(edgeMat);

  const hvacEdgeMat = new THREE.LineBasicMaterial({
    color: 0x2a323a,
    transparent: true,
    opacity: 0.45
  });
  outlineMaterials.push(hvacEdgeMat);

  const buildingsGroup = new THREE.Group();
  const resRoofs = [
    roofPalette.terracotta_1,
    roofPalette.terracotta_2,
    roofPalette.shingle_brown,
    roofPalette.shingle_slate
  ];

  // Shared geometries for rooftop mechanical details
  const hvacGeom = new THREE.BoxGeometry(1, 1, 1);

  buildings.forEach((b, idx) => {
    const pts = b.p;
    if (!pts || pts.length < 3) return;

    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], -pts[i][1]);
    }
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
    let topMat = roofPalette.flat_light;
    if (b.s === 'garage') topMat = roofPalette.garage_deck;
    else if (b.s === 'fau_brick') topMat = roofPalette.flat_warm;
    else if (b.s === 'campus_modern') topMat = roofPalette.flat_cool;
    else if (isHipped) topMat = resRoofs[idx % resRoofs.length];

    const mesh = new THREE.Mesh(extrudeGeom, [topMat, wallMat]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = {
      name: b.n,
      height: b.h,
      area: b.a,
      style: b.s,
      center: b.c
    };

    // Crisp subtle dark architectural outline on every building
    const edges = new THREE.EdgesGeometry(extrudeGeom, 24);
    const line = new THREE.LineSegments(edges, edgeMat);
    mesh.add(line);

    buildingsGroup.add(mesh);
    buildingMeshes.push(mesh);

    // Compute footprint extents for roof caps, domes, and HVAC units
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const [px, pz] of pts) {
      if (px < minX) minX = px;
      if (px > maxX) maxX = px;
      if (pz < minZ) minZ = pz;
      if (pz > maxZ) maxZ = pz;
    }
    const bw = maxX - minX;
    const bd = maxZ - minZ;
    const cx = b.c[0];
    const cz = b.c[1];

    if (isHipped && bw < 55 && bd < 55) {
      // 3D hipped terracotta/shingle roof cap for Davie residential houses
      const roofH = Math.min(2.6, Math.max(1.4, Math.min(bw, bd) * 0.17));
      const hipGeom = new THREE.ExtrudeGeometry(shape, {
        depth: 0.25,
        bevelEnabled: true,
        bevelThickness: roofH,
        bevelSize: -Math.min(bw, bd) * 0.28,
        bevelSegments: 1
      });
      const hipMat = resRoofs[idx % resRoofs.length];
      const hipMesh = new THREE.Mesh(hipGeom, hipMat);
      hipMesh.rotation.x = -Math.PI / 2;
      hipMesh.position.y = wallH;
      hipMesh.castShadow = true;
      hipMesh.receiveShadow = true;

      const hipEdges = new THREE.EdgesGeometry(hipGeom, 22);
      hipMesh.add(new THREE.LineSegments(hipEdges, edgeMat));
      buildingsGroup.add(hipMesh);
    } else if (b.r === 'dome') {
      // Buehler Planetarium iconic white observatory dome!
      const radius = Math.min(bw, bd) * 0.36;
      const domeGeom = new THREE.SphereGeometry(radius, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const domeMesh = new THREE.Mesh(domeGeom, roofPalette.dome_white);
      domeMesh.position.set(cx, wallH, cz);
      domeMesh.castShadow = true;
      domeMesh.receiveShadow = true;
      domeMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(domeGeom, 28), hvacEdgeMat));
      buildingsGroup.add(domeMesh);
    } else if (b.r === 'theater') {
      // Bailey Hall stagehouse fly-tower
      const flyW = bw * 0.36;
      const flyD = bd * 0.38;
      const flyH = 5.5;
      const flyMesh = new THREE.Mesh(hvacGeom, roofPalette.flat_warm);
      flyMesh.scale.set(flyW, flyH, flyD);
      flyMesh.position.set(cx, wallH + flyH * 0.5, cz);
      flyMesh.castShadow = true;
      flyMesh.receiveShadow = true;
      flyMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(hvacGeom), edgeMat));
      buildingsGroup.add(flyMesh);
    } else if (b.a > 500 && b.s !== 'garage') {
      // Realistic rooftop HVAC units & mechanical penthouses on larger campus/commercial roofs
      const unitCount = b.a > 2400 ? 3 : 2;
      for (let u = 0; u < unitCount; u++) {
        const uw = Math.min(bw * 0.22, 7.5);
        const ud = Math.min(bd * 0.18, 5.5);
        const uh = u === 0 ? 2.1 : 1.3;
        const offsetX = (u - (unitCount - 1) * 0.5) * Math.min(bw * 0.24, 11);
        const offsetZ = (u % 2 === 0 ? -1 : 1) * Math.min(bd * 0.12, 4);
        const unit = new THREE.Mesh(hvacGeom, roofPalette.hvac);
        unit.scale.set(uw, uh, ud);
        unit.position.set(cx + offsetX, wallH + uh * 0.5, cz + offsetZ);
        unit.castShadow = true;
        unit.receiveShadow = true;
        unit.add(new THREE.LineSegments(new THREE.EdgesGeometry(hvacGeom), hvacEdgeMat));
        buildingsGroup.add(unit);
      }
    }
  });

  scene.add(buildingsGroup);
}

/* --------------------------------------------------------------------------
   Build Real Water Polygons (Subtle Specular Sheen + Crisp Shoreline)
   -------------------------------------------------------------------------- */
function buildWater(waters) {
  const waterMat = new THREE.MeshPhongMaterial({
    color: 0x3b7ea1,
    specular: 0x9bd2ea,
    shininess: 35,
    transparent: true,
    opacity: 0.36
  });

  const shoreMat = new THREE.LineBasicMaterial({
    color: 0x1b3446,
    transparent: true,
    opacity: 0.5
  });
  outlineMaterials.push(shoreMat);

  const group = new THREE.Group();

  waters.forEach((pts) => {
    if (pts.length < 3) return;
    const shape = new THREE.Shape();
    shape.moveTo(pts[0][0], -pts[0][1]);
    for (let i = 1; i < pts.length; i++) {
      shape.lineTo(pts[i][0], -pts[i][1]);
    }
    shape.closePath();

    const geom = new THREE.ShapeGeometry(shape);
    const mesh = new THREE.Mesh(geom, waterMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = 0.18;
    group.add(mesh);

    const linePts = pts.map(([x, z]) => new THREE.Vector3(x, 0.24, z));
    linePts.push(linePts[0].clone());
    const lineGeom = new THREE.BufferGeometry().setFromPoints(linePts);
    group.add(new THREE.Line(lineGeom, shoreMat));
  });

  scene.add(group);
}

/* --------------------------------------------------------------------------
   Build Real-Location 3D Live Oaks & South Florida Royal Palms (Instanced)
   -------------------------------------------------------------------------- */
function buildTrees(trees) {
  treesGroup = new THREE.Group();

  const oaks = trees.filter((t) => t[2] === 0);
  const palms = trees.filter((t) => t[2] === 1);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  // 1. Broadleaf South Florida Live Oaks
  if (oaks.length > 0) {
    const trunkGeom = new THREE.CylinderGeometry(0.42, 0.62, 3.2, 5);
    trunkGeom.translate(0, 1.6, 0);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x624d3b });
    const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, oaks.length);

    const canopyGeom = new THREE.DodecahedronGeometry(3.2, 1);
    canopyGeom.scale(1.12, 0.72, 1.12);
    canopyGeom.translate(0, 4.4, 0);
    const canopyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const canopyInst = new THREE.InstancedMesh(canopyGeom, canopyMat, oaks.length);
    canopyInst.castShadow = true;
    canopyInst.receiveShadow = true;

    const greens = [0x4c7a3e, 0x568443, 0x3f6b35, 0x628c47, 0x48723a];

    oaks.forEach(([x, z, , s], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, (i * 1.618) % (Math.PI * 2), 0);
      dummy.scale.set(s, s * (0.9 + (i % 3) * 0.1), s);
      dummy.updateMatrix();
      trunkInst.setMatrixAt(i, dummy.matrix);
      canopyInst.setMatrixAt(i, dummy.matrix);

      color.setHex(greens[i % greens.length]);
      canopyInst.setColorAt(i, color);
    });

    trunkInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceColor.needsUpdate = true;
    treesGroup.add(trunkInst, canopyInst);
  }

  // 2. Tropical South Florida Royal Palms
  if (palms.length > 0) {
    const palmTrunkGeom = new THREE.CylinderGeometry(0.24, 0.42, 7.6, 5);
    palmTrunkGeom.translate(0, 3.8, 0);
    const palmTrunkMat = new THREE.MeshLambertMaterial({ color: 0x8f8270 });
    const palmTrunkInst = new THREE.InstancedMesh(palmTrunkGeom, palmTrunkMat, palms.length);
    palmTrunkInst.castShadow = true;

    const crownGeom = new THREE.ConeGeometry(2.6, 2.2, 7);
    crownGeom.rotateX(Math.PI);
    crownGeom.translate(0, 7.8, 0);
    const crownMat = new THREE.MeshLambertMaterial({ color: 0x5c8b42 });
    const crownInst = new THREE.InstancedMesh(crownGeom, crownMat, palms.length);
    crownInst.castShadow = true;

    palms.forEach(([x, z, , s], i) => {
      dummy.position.set(x, 0, z);
      dummy.rotation.set(0, (i * 2.1) % (Math.PI * 2), 0);
      dummy.scale.set(s, s * 1.05, s);
      dummy.updateMatrix();
      palmTrunkInst.setMatrixAt(i, dummy.matrix);
      crownInst.setMatrixAt(i, dummy.matrix);
    });

    palmTrunkInst.instanceMatrix.needsUpdate = true;
    crownInst.instanceMatrix.needsUpdate = true;
    treesGroup.add(palmTrunkInst, crownInst);
  }

  scene.add(treesGroup);
}

/* --------------------------------------------------------------------------
   3D-Projected Landmark Pins
   -------------------------------------------------------------------------- */
function setupLandmarks(landmarks) {
  const select = document.getElementById('landmark-select');
  markersLayer.innerHTML = '';
  markerItems = [];

  landmarks.forEach((lm, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${lm.id} · ${lm.name}`;
    select.appendChild(opt);

    const el = document.createElement('div');
    el.className = 'campus-marker';
    const badgeClass = lm.type === 'bc' ? '' : ` ${lm.type}`;
    el.innerHTML = `<span class="marker-badge${badgeClass}">${lm.id}</span><span>${lm.name}</span>`;

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      focusLandmark(lm);
    });

    markersLayer.appendChild(el);
    markerItems.push({
      el,
      pos: new THREE.Vector3(lm.x, lm.type === 'water' ? 3 : 20, lm.z)
    });
  });

  select.addEventListener('change', (e) => {
    if (e.target.value === '') return;
    const lm = landmarks[Number(e.target.value)];
    if (lm) focusLandmark(lm);
  });
}

function focusLandmark(lm) {
  anim.target.set(lm.x, 0, lm.z);
  anim.zoom = 2.1;
  showInspector(lm.name, lm.desc);
}

function updateMarkerPositions() {
  if (!state.showPins || !camera) {
    markersLayer.style.display = 'none';
    return;
  }
  markersLayer.style.display = 'block';

  const w = window.innerWidth;
  const h = window.innerHeight;
  const v = new THREE.Vector3();

  for (const item of markerItems) {
    v.copy(item.pos).project(camera);
    const sx = (v.x * 0.5 + 0.5) * w;
    const sy = (-v.y * 0.5 + 0.5) * h;

    if (v.z > 1 || sx < -80 || sx > w + 80 || sy < -40 || sy > h + 40) {
      item.el.style.display = 'none';
    } else {
      item.el.style.display = 'flex';
      item.el.style.left = `${sx}px`;
      item.el.style.top = `${sy}px`;
    }
  }
}

/* --------------------------------------------------------------------------
   Camera Positioning (True Orthographic Isometric Projection)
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
  const azRad = THREE.MathUtils.degToRad(state.azimuth);
  const elRad = THREE.MathUtils.degToRad(state.elevation);

  const cx = state.target.x + dist * Math.cos(elRad) * Math.sin(azRad);
  const cy = dist * Math.sin(elRad);
  const cz = state.target.z + dist * Math.cos(elRad) * Math.cos(azRad);

  camera.position.set(cx, cy, cz);
  camera.lookAt(state.target);
}

function updateSunLight(angleDeg) {
  state.sunAngle = angleDeg;
  const rad = THREE.MathUtils.degToRad(angleDeg);
  const r = 680;
  sunLight.position.set(Math.cos(rad) * r, 520, Math.sin(rad) * r);
  document.getElementById('sun-val').textContent = `${Math.round(angleDeg)}°`;
}

function updateOutline(strength) {
  state.outlineStrength = strength;
  document.getElementById('outline-val').textContent = `${strength}%`;

  // 1. Scale 3D geometry edge ink opacity
  const edgeOp = (strength / 100) * 0.88;
  outlineMaterials.forEach((m) => {
    m.opacity = edgeOp;
  });

  // 2. Scale subtle SVG ground/scene edge-ink filter
  const mixAlpha = document.getElementById('outline-mix-alpha');
  const edgeMatrix = document.getElementById('edge-strength-matrix');
  if (strength <= 0) {
    canvas.classList.remove('has-outline');
  } else {
    canvas.classList.add('has-outline');
    const alpha = (strength / 100) * 0.52;
    const gain = -(0.75 + (strength / 100) * 1.1);
    mixAlpha.setAttribute('slope', alpha.toFixed(2));
    edgeMatrix.setAttribute(
      'values',
      `${gain.toFixed(2)} 0 0 0 1  0 ${gain.toFixed(2)} 0 0 1  0 0 ${gain.toFixed(2)} 0 1  0 0 0 1 0`
    );
  }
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

  const raycaster = new THREE.Raycaster();
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(buildingMeshes, false);

  if (hits.length === 0) {
    clearSelection();
    return;
  }

  const hit = hits[0].object;
  if (selectedMesh && selectedOrigEmissive) {
    selectedMesh.material[1].emissive.copy(selectedOrigEmissive);
  }

  selectedMesh = hit;
  selectedOrigEmissive = hit.material[1].emissive.clone();
  hit.material[1].emissive.setHex(0x284b7a);

  const d = hit.userData;
  const stories = Math.max(1, Math.round(d.height / 3.7));
  showInspector(
    d.name,
    `Height: <strong>${d.height} m</strong> (~${stories} ${stories === 1 ? 'story' : 'stories'})<br/>Footprint: ${d.area.toLocaleString()} m²`
  );
}

/* --------------------------------------------------------------------------
   Pointer / Touch Pan, Zoom & Rotate Controls
   -------------------------------------------------------------------------- */
function bindCanvasInteraction() {
  let isDragging = false;
  let dragMode = 'pan';
  let startX = 0;
  let startY = 0;
  let moved = 0;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    isDragging = true;
    dragMode = (e.button === 2 || e.shiftKey) ? 'rotate' : 'pan';
    startX = e.clientX;
    startY = e.clientY;
    moved = 0;
    canvas.setPointerCapture(e.pointerId);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    startX = e.clientX;
    startY = e.clientY;
    moved += Math.hypot(dx, dy);

    if (dragMode === 'rotate') {
      anim.azimuth -= dx * 0.35;
      anim.elevation = THREE.MathUtils.clamp(anim.elevation + dy * 0.22, 22, 68);
      document.getElementById('tilt-slider').value = Math.round(anim.elevation);
      document.getElementById('tilt-val').textContent = `${Math.round(anim.elevation)}°`;
      syncAngleButtons(anim.azimuth);
    } else {
      // Exact screen-to-ground orthographic pan
      const unitsPerPx = frustumSize / (window.innerHeight * state.zoom);
      const az = THREE.MathUtils.degToRad(state.azimuth);
      const rightX = Math.cos(az);
      const rightZ = -Math.sin(az);
      const fwdX = -Math.sin(az);
      const fwdZ = -Math.cos(az);
      const sinEl = Math.max(0.35, Math.sin(THREE.MathUtils.degToRad(state.elevation)));

      anim.target.x -= (dx * rightX - (dy / sinEl) * fwdX) * unitsPerPx;
      anim.target.z -= (dx * rightZ - (dy / sinEl) * fwdZ) * unitsPerPx;

      // Clamp smoothly within scene bounds
      const maxX = (sceneData?.meta.widthMeters || 1400) * 0.42;
      const maxZ = (sceneData?.meta.depthMeters || 1300) * 0.42;
      anim.target.x = THREE.MathUtils.clamp(anim.target.x, -maxX, maxX);
      anim.target.z = THREE.MathUtils.clamp(anim.target.z, -maxZ, maxZ);
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    if (isDragging && moved < 5 && e.button === 0) {
      pickBuilding(e.clientX, e.clientY);
    }
    isDragging = false;
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const factor = e.deltaY > 0 ? 0.9 : 1.11;
    anim.zoom = THREE.MathUtils.clamp(anim.zoom * factor, 0.55, 3.6);
    document.getElementById('zoom-slider').value = Math.round(anim.zoom * 100);
    document.getElementById('zoom-val').textContent = `${anim.zoom.toFixed(1)}×`;
  }, { passive: false });
}

function syncAngleButtons(az) {
  const norm = ((az % 360) + 360) % 360;
  document.querySelectorAll('.angle-btn').forEach((btn) => {
    const target = Number(btn.dataset.az);
    btn.classList.toggle('active', Math.abs(norm - target) < 12);
  });
}

/* --------------------------------------------------------------------------
   Bind HUD Controls
   -------------------------------------------------------------------------- */
function bindUI() {
  document.getElementById('outline-slider').addEventListener('input', (e) => {
    updateOutline(Number(e.target.value));
  });

  document.getElementById('sun-slider').addEventListener('input', (e) => {
    updateSunLight(Number(e.target.value));
  });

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

  document.getElementById('toggle-shadows').addEventListener('change', (e) => {
    state.shadows = e.target.checked;
    sunLight.castShadow = state.shadows;
  });

  document.querySelectorAll('.angle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      anim.azimuth = Number(btn.dataset.az);
      syncAngleButtons(anim.azimuth);
    });
  });

  document.getElementById('btn-reset').addEventListener('click', () => {
    anim.target.set(-45, 0, -25);
    anim.azimuth = 45;
    anim.elevation = 36;
    anim.zoom = 1.15;
    document.getElementById('tilt-slider').value = 36;
    document.getElementById('tilt-val').textContent = '36°';
    document.getElementById('zoom-slider').value = 115;
    document.getElementById('zoom-val').textContent = '1.2×';
    syncAngleButtons(45);
    clearSelection();
  });

  document.getElementById('insp-close').addEventListener('click', clearSelection);

  // High-res PNG Snapshot Export
  document.getElementById('btn-export').addEventListener('click', () => {
    renderer.render(scene, camera);
    const out = document.createElement('canvas');
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext('2d');
    if (state.outlineStrength > 0) {
      ctx.filter = 'url(#iso-outline-filter)';
    }
    ctx.drawImage(canvas, 0, 0);
    const a = document.createElement('a');
    a.download = 'broward-college-central-isometric-3d.png';
    a.href = out.toDataURL('image/png');
    a.click();
  });

  // Hide / Show HUD
  const toggleUI = () => {
    state.uiHidden = !state.uiHidden;
    document.getElementById('hud-header').classList.toggle('hud-hidden', state.uiHidden);
    document.getElementById('hud-controls').classList.toggle('hud-hidden', state.uiHidden);
    document.getElementById('btn-restore-ui').classList.toggle('hidden', !state.uiHidden);
  };
  document.getElementById('btn-toggle-ui').addEventListener('click', toggleUI);
  document.getElementById('btn-restore-ui').addEventListener('click', toggleUI);
  window.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() === 'h' && document.activeElement.tagName !== 'SELECT') {
      toggleUI();
    }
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

    // Warm South Florida daylight + cool sky bounce
    const hemi = new THREE.HemisphereLight(0xeef6ff, 0x7c8a6e, 1.05);
    scene.add(hemi);

    sunLight = new THREE.DirectionalLight(0xfff5e0, 1.65);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 2048;
    sunLight.shadow.mapSize.height = 2048;
    const sc = 780;
    sunLight.shadow.camera.left = -sc;
    sunLight.shadow.camera.right = sc;
    sunLight.shadow.camera.top = sc;
    sunLight.shadow.camera.bottom = -sc;
    sunLight.shadow.camera.near = 50;
    sunLight.shadow.camera.far = 2000;
    sunLight.shadow.bias = -0.0005;
    scene.add(sunLight);
    updateSunLight(state.sunAngle);

    // Load real campus JSON + stitched satellite ground in parallel
    loaderText.textContent = 'Loading real Esri aerial scan & 306 OSM building footprints…';
    const [dataRes, satTex] = await Promise.all([
      fetch('./data/campus_data.json').then((r) => r.json()),
      new THREE.TextureLoader().loadAsync('./assets/satellite_ground.jpg')
    ]);
    sceneData = dataRes;

    satTex.colorSpace = THREE.SRGBColorSpace;
    satTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    // Real satellite ground plane
    const groundGeom = new THREE.PlaneGeometry(
      sceneData.meta.widthMeters,
      sceneData.meta.depthMeters
    );
    const groundMat = new THREE.MeshLambertMaterial({ map: satTex });
    const groundMesh = new THREE.Mesh(groundGeom, groundMat);
    groundMesh.rotation.x = -Math.PI / 2;
    groundMesh.receiveShadow = true;
    scene.add(groundMesh);

    // Build real-world 3D layers
    buildWater(sceneData.waters);
    buildBuildings(sceneData.buildings);
    buildTrees(sceneData.trees);
    setupLandmarks(sceneData.landmarks);

    updateOutline(state.outlineStrength);
    bindCanvasInteraction();
    bindUI();

    window.addEventListener('resize', () => {
      renderer.setSize(window.innerWidth, window.innerHeight);
      updateCamera();
    });

    loaderEl.classList.add('hidden');

    // Render loop with smooth damping
    function animate() {
      requestAnimationFrame(animate);
      state.target.lerp(anim.target, 0.14);
      state.azimuth += (anim.azimuth - state.azimuth) * 0.14;
      state.elevation += (anim.elevation - state.elevation) * 0.14;
      state.zoom += (anim.zoom - state.zoom) * 0.16;

      updateCamera();
      updateMarkerPositions();
      renderer.render(scene, camera);
    }
    animate();
  } catch (err) {
    console.error(err);
    loaderText.textContent = `Error loading 3D campus scene: ${err.message}`;
  }
}

init();
