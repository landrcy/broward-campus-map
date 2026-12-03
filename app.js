import * as THREE from 'three';

/* ==========================================================================
   Isometric Broward — Bright, Color-Accurate Orthographic 3D Campus Engine
   - 4096px crisp Isometric-SF-palette OSM vector ground with true-angle
     parking lots, tennis courts, baseball fields, walkways & lakes
   - 275 exact real OSM buildings with satellite-matched roof colors, true
     Broward College / FAU exterior palettes, skylights, HVAC & crisp outlines
   - 520 neatly aligned 3D parked cars + 1,500 multi-clustered outlined oaks
     & 7-frond arching royal palms
   - Complete 26 clean background-free labels + highlighted student spots
     (Honors Lounge, Library Study Commons, Seahawk Cafe, FAU Oasis Lounge)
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
   Color-Accurate Broward College & FAU Davie Facade Textures
   -------------------------------------------------------------------------- */
function makeFacadeTexture(kind) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  if (kind === 'bc_glass') {
    // Library (17), Student Services (19), Health Sim (1008): crisp off-white limestone & reflective blue glass
    ctx.fillStyle = '#ecebe6';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#d4d3cd';
      ctx.fillRect(0, y, 256, 4);
      const grad = ctx.createLinearGradient(0, y + 12, 0, y + 54);
      grad.addColorStop(0, '#4f7696');
      grad.addColorStop(0.45, '#729ec0');
      grad.addColorStop(1, '#3f627e');
      ctx.fillStyle = grad;
      ctx.fillRect(6, y + 12, 244, 42);
      ctx.fillStyle = '#e7e6e0';
      for (let x = 0; x < 256; x += 64) ctx.fillRect(x, y, 9, 64);
      ctx.fillStyle = '#2c465c';
      for (let x = 32; x < 256; x += 32) ctx.fillRect(x, y + 12, 2, 42);
    }
  } else if (kind === 'bc_honors') {
    // Building 3 Honors College & Honors Lounge: warm sunlit cream limestone, gold-bronze trim & tall windows
    ctx.fillStyle = '#f0e6d2';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#d6c6a8';
      ctx.fillRect(0, y, 256, 6);
      for (let x = 14; x < 248; x += 48) {
        ctx.fillStyle = '#3f5f78';
        ctx.fillRect(x, y + 14, 32, 40);
        ctx.fillStyle = '#6b92b0';
        ctx.fillRect(x + 2, y + 16, 14, 36);
        ctx.fillStyle = '#b99762';
        ctx.fillRect(x - 1, y + 12, 34, 3);
      }
    }
  } else if (kind === 'fau_brick') {
    // FAU Davie (49, 52, 54): authentic warm terracotta brick & cream spandrels with dark glass
    ctx.fillStyle = '#cc8162';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = 'rgba(115, 50, 32, 0.14)';
    for (let y = 0; y < 256; y += 8) ctx.fillRect(0, y, 256, 2);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#efe8da';
      ctx.fillRect(0, y, 256, 8);
      for (let x = 14; x < 248; x += 52) {
        ctx.fillStyle = '#3c5569';
        ctx.fillRect(x, y + 15, 36, 38);
        ctx.fillStyle = '#6888a1';
        ctx.fillRect(x + 2, y + 17, 15, 34);
      }
    }
  } else if (kind === 'bc_stucco') {
    // Core Broward College halls (4, 5, 6, 7, 8, 9, 10, 13, 15): warm beige/buff concrete & teal-slate glass
    ctx.fillStyle = '#e7dcc8';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#cfc2ab';
      ctx.fillRect(0, y, 256, 5);
      for (let x = 14; x < 248; x += 44) {
        ctx.fillStyle = '#4a6475';
        ctx.fillRect(x, y + 16, 28, 36);
        ctx.fillStyle = '#7393a8';
        ctx.fillRect(x + 2, y + 18, 12, 32);
      }
    }
  } else if (kind === 'bc_modern') {
    // Institute of Public Safety (21/22), Planetarium (16): clean pale concrete-gray & horizontal glazing
    ctx.fillStyle = '#e4e2dc';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#cbc8c0';
      ctx.fillRect(0, y, 256, 4);
      ctx.fillStyle = '#526d82';
      ctx.fillRect(10, y + 16, 236, 34);
      ctx.fillStyle = '#e0ded8';
      for (let x = 10; x < 246; x += 58) ctx.fillRect(x, y + 16, 8, 34);
    }
  } else if (kind === 'garage') {
    // Parking Garage (108): sunlit architectural concrete decks & open shadowed bays
    ctx.fillStyle = '#e3e0d8';
    ctx.fillRect(0, 0, 256, 256);
    const dh = 256 / 5;
    for (let d = 0; d < 5; d++) {
      const y = d * dh;
      ctx.fillStyle = '#555e67';
      ctx.fillRect(0, y + 16, 256, dh - 20);
      ctx.fillStyle = '#eae7df';
      ctx.fillRect(0, y, 256, 17);
      ctx.fillStyle = '#c6c2b8';
      ctx.fillRect(0, y + 15, 256, 2);
      ctx.fillStyle = '#dad6cd';
      for (let x = 0; x < 256; x += 64) ctx.fillRect(x, y, 11, dh);
    }
  } else if (kind === 'residential') {
    ctx.fillStyle = '#f3ead9';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 2; f++) {
      const y = f * 128;
      for (let x = 24; x < 240; x += 68) {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(x - 3, y + 32, 34, 46);
        ctx.fillStyle = '#587285';
        ctx.fillRect(x, y + 35, 28, 40);
        ctx.fillStyle = '#ece6da';
        ctx.fillRect(x + 13, y + 35, 2, 40);
        ctx.fillRect(x, y + 54, 28, 2);
      }
    }
  } else {
    ctx.fillStyle = '#eae4d8';
    ctx.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) {
      const y = f * 64;
      ctx.fillStyle = '#d3ccbe';
      ctx.fillRect(0, y, 256, 4);
      for (let x = 16; x < 244; x += 56) {
        ctx.fillStyle = '#536c7e';
        ctx.fillRect(x, y + 15, 34, 37);
        ctx.fillStyle = '#7a98ae';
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
   Build 275 Color-Accurate OSM Buildings with Skylights, HVAC & Outlines
   -------------------------------------------------------------------------- */
function buildBuildings(buildings) {
  const wallMaterials = {
    bc_glass: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('bc_glass') }),
    bc_honors: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('bc_honors') }),
    bc_stucco: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('bc_stucco') }),
    bc_modern: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('bc_modern') }),
    fau_brick: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('fau_brick') }),
    garage: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('garage') }),
    residential: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('residential') }),
    apartment: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('commercial') }),
    commercial: new THREE.MeshLambertMaterial({ map: makeFacadeTexture('commercial') })
  };

  const resRoofs = [
    new THREE.MeshLambertMaterial({ color: 0xc97b59 }),
    new THREE.MeshLambertMaterial({ color: 0xb86d4f }),
    new THREE.MeshLambertMaterial({ color: 0x9b7c64 }),
    new THREE.MeshLambertMaterial({ color: 0x7c868e })
  ];
  const domeMat = new THREE.MeshLambertMaterial({ color: 0xf8f6f0 });
  const hvacMat = new THREE.MeshLambertMaterial({ color: 0xd0cdc5 });
  const skylightMat = new THREE.MeshLambertMaterial({ color: 0x8bb6d1 });

  const edgeMat = new THREE.LineBasicMaterial({ color: 0x20272e, transparent: true, opacity: 0.72 });
  const subEdgeMat = new THREE.LineBasicMaterial({ color: 0x303942, transparent: true, opacity: 0.52 });
  outlineMaterials.push(edgeMat, subEdgeMat);

  const group = new THREE.Group();
  const boxGeom = new THREE.BoxGeometry(1, 1, 1);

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

    const wallMat = (wallMaterials[b.s] || wallMaterials.bc_stucco).clone();
    // Use real satellite-sampled roof color for flat roofs so every building is color-accurate!
    const topMat = isHipped
      ? resRoofs[idx % resRoofs.length]
      : new THREE.MeshLambertMaterial({ color: b.rc || '#e4e0d8' });

    const mesh = new THREE.Mesh(extrudeGeom, [topMat, wallMat]);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { name: b.n, height: b.h, area: b.a, center: b.c };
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
      const hip = new THREE.Mesh(hipGeom, resRoofs[idx % resRoofs.length]);
      hip.rotation.x = -Math.PI / 2;
      hip.position.y = wallH;
      hip.castShadow = true;
      hip.receiveShadow = true;
      hip.add(new THREE.LineSegments(new THREE.EdgesGeometry(hipGeom, 22), edgeMat));
      group.add(hip);
    } else if (b.r === 'dome') {
      const r = Math.min(bw, bd) * 0.36;
      const domeGeom = new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      const dome = new THREE.Mesh(domeGeom, domeMat);
      dome.position.set(cx, wallH, cz);
      dome.castShadow = true;
      dome.receiveShadow = true;
      dome.add(new THREE.LineSegments(new THREE.EdgesGeometry(domeGeom, 28), subEdgeMat));
      group.add(dome);
    } else if (b.r === 'theater') {
      const fly = new THREE.Mesh(boxGeom, new THREE.MeshLambertMaterial({ color: b.rc || '#dfd8cb' }));
      fly.scale.set(bw * 0.36, 5.2, bd * 0.38);
      fly.position.set(cx, wallH + 2.6, cz);
      fly.castShadow = true;
      fly.receiveShadow = true;
      fly.add(new THREE.LineSegments(new THREE.EdgesGeometry(boxGeom), edgeMat));
      group.add(fly);
    } else if (b.a > 450 && b.s !== 'garage') {
      // Rooftop mechanical units + architectural glass skylight on flagship halls
      if (b.s === 'bc_glass' || b.s === 'bc_honors' || b.s === 'fau_brick') {
        const sky = new THREE.Mesh(boxGeom, skylightMat);
        sky.scale.set(Math.min(bw * 0.28, 12), 0.7, Math.min(bd * 0.16, 6));
        sky.position.set(cx, wallH + 0.35, cz);
        sky.add(new THREE.LineSegments(new THREE.EdgesGeometry(boxGeom), subEdgeMat));
        group.add(sky);
      }
      const unitCount = b.a > 2400 ? 3 : 2;
      for (let u = 0; u < unitCount; u++) {
        const uw = Math.min(bw * 0.18, 6.5);
        const ud = Math.min(bd * 0.14, 4.6);
        const uh = u === 0 ? 1.9 : 1.2;
        const ox = (u - (unitCount - 1) * 0.5) * Math.min(bw * 0.26, 12);
        const oz = (u % 2 === 0 ? -1 : 1) * Math.min(bd * 0.15, 5);
        const unit = new THREE.Mesh(boxGeom, hvacMat);
        unit.scale.set(uw, uh, ud);
        unit.position.set(cx + ox, wallH + uh * 0.5, cz + oz);
        unit.castShadow = true;
        unit.receiveShadow = true;
        unit.add(new THREE.LineSegments(new THREE.EdgesGeometry(boxGeom), subEdgeMat));
        group.add(unit);
      }
    }
  });

  scene.add(group);
}

/* --------------------------------------------------------------------------
   520 Realistic Tiny 3D Parked Cars in Real Parking Lots (InstancedMesh)
   -------------------------------------------------------------------------- */
function buildParkedCars(cars) {
  if (!cars || !cars.length) return;
  const group = new THREE.Group();

  const bodyGeom = new THREE.BoxGeometry(1.85, 0.72, 4.1);
  bodyGeom.translate(0, 0.42, 0);
  const bodyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const bodyInst = new THREE.InstancedMesh(bodyGeom, bodyMat, cars.length);
  bodyInst.castShadow = true;
  bodyInst.receiveShadow = true;

  const cabinGeom = new THREE.BoxGeometry(1.58, 0.58, 2.1);
  cabinGeom.translate(0, 1.0, -0.15);
  const cabinMat = new THREE.MeshLambertMaterial({ color: 0x3b4d5c });
  const cabinInst = new THREE.InstancedMesh(cabinGeom, cabinMat, cars.length);

  // Realistic South Florida commuter car palette
  const carColors = [0xf2f2ef, 0xd8dce0, 0x9aa4ae, 0x455260, 0x3a6490, 0xb84a42, 0xcab898];
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();

  cars.forEach(([x, z, rot, cIdx], i) => {
    dummy.position.set(x, 0.05, z);
    dummy.rotation.set(0, rot, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bodyInst.setMatrixAt(i, dummy.matrix);
    cabinInst.setMatrixAt(i, dummy.matrix);
    col.setHex(carColors[cIdx % carColors.length]);
    bodyInst.setColorAt(i, col);
  });

  bodyInst.instanceMatrix.needsUpdate = true;
  bodyInst.instanceColor.needsUpdate = true;
  cabinInst.instanceMatrix.needsUpdate = true;

  group.add(bodyInst, cabinInst);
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

  const treeOutlineMat = new THREE.MeshBasicMaterial({
    color: 0x26381e,
    side: THREE.BackSide,
    transparent: true,
    opacity: 0.72
  });
  outlineMaterials.push(treeOutlineMat);

  if (oaks.length > 0) {
    const trunkGeom = new THREE.CylinderGeometry(0.38, 0.65, 3.0, 6);
    trunkGeom.translate(0, 1.5, 0);
    const trunkInst = new THREE.InstancedMesh(
      trunkGeom,
      new THREE.MeshLambertMaterial({ color: 0x725943 }),
      oaks.length
    );
    trunkInst.castShadow = true;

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
      const inst = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: 0xffffff }), oaks.length);
      inst.castShadow = true;
      inst.receiveShadow = true;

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

  if (palms.length > 0) {
    const pTrunkGeom = new THREE.CylinderGeometry(0.22, 0.42, 7.8, 6);
    pTrunkGeom.translate(0, 3.9, 0);
    const pTrunkInst = new THREE.InstancedMesh(
      pTrunkGeom,
      new THREE.MeshLambertMaterial({ color: 0x9b8e7a }),
      palms.length
    );
    pTrunkInst.castShadow = true;

    const frondCount = 7;
    const frondMeshes = [];
    const frondShape = new THREE.Shape();
    frondShape.moveTo(0, 0);
    frondShape.quadraticCurveTo(0.42, 1.4, 0.14, 3.2);
    frondShape.lineTo(0, 3.55);
    frondShape.lineTo(-0.14, 3.2);
    frondShape.quadraticCurveTo(-0.42, 1.4, 0, 0);

    const singleFrond = new THREE.ShapeGeometry(frondShape, 5);
    const pos = singleFrond.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const fy = pos.getY(k);
      pos.setZ(k, -0.18 * fy * fy);
    }
    singleFrond.rotateX(-Math.PI / 2 + 0.35);
    singleFrond.computeVertexNormals();

    const frondMat = new THREE.MeshLambertMaterial({ color: 0x6ea347, side: THREE.DoubleSide });
    for (let f = 0; f < frondCount; f++) {
      const fg = singleFrond.clone();
      fg.rotateY((f / frondCount) * Math.PI * 2);
      fg.translate(0, 7.85, 0);
      const fInst = new THREE.InstancedMesh(fg, frondMat, palms.length);
      fInst.castShadow = true;
      frondMeshes.push(fInst);
    }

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
   Complete 26 Clean Text-Only Labels + Highlighted Student Spots
   -------------------------------------------------------------------------- */
function setupLandmarks(landmarks) {
  const select = document.getElementById('landmark-select');
  select.innerHTML = '<option value="">Fly to building or highlight…</option>';
  markersLayer.innerHTML = '';
  labelItems = [];

  const hiGroup = document.createElement('optgroup');
  hiGroup.label = '★ Student Highlights & Lounges';
  const allGroup = document.createElement('optgroup');
  allGroup.label = 'Campus Buildings & Lakes';

  landmarks.forEach((lm, idx) => {
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = lm.type === 'highlight' ? `★ ${lm.id} · ${lm.name}` : `${lm.id} · ${lm.name}`;
    if (lm.type === 'highlight') hiGroup.appendChild(opt);
    else allGroup.appendChild(opt);

    const el = document.createElement('div');
    el.className = `campus-label${lm.type === 'bc' ? '' : ` ${lm.type}`}`;
    if (lm.type === 'highlight') {
      el.textContent = `★ ${lm.id === 'Q' ? '' : lm.id + ' '}${lm.name}`;
    } else if (lm.type === 'water' || lm.type === 'rec') {
      el.textContent = lm.name;
    } else {
      el.textContent = `${lm.id} ${lm.name}`;
    }

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      focusLandmark(lm);
    });

    markersLayer.appendChild(el);
    labelItems.push({
      el,
      pos: new THREE.Vector3(lm.x, (lm.type === 'water' || lm.type === 'rec') ? 2 : 20, lm.z)
    });
  });

  select.appendChild(hiGroup);
  select.appendChild(allGroup);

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
  anim.zoom = 2.3;
  document.getElementById('zoom-slider').value = 230;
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
function clampTarget() {
  const maxX = (sceneData?.meta.widthMeters || 1400) * 0.42;
  const maxZ = (sceneData?.meta.depthMeters || 1300) * 0.42;
  anim.target.x = THREE.MathUtils.clamp(anim.target.x, -maxX, maxX);
  anim.target.z = THREE.MathUtils.clamp(anim.target.z, -maxZ, maxZ);
}

function screenDeltaToGround(dx, dy, zoomVal) {
  const upp = frustumSize / (window.innerHeight * zoomVal);
  const az = THREE.MathUtils.degToRad(state.azimuth);
  const sinEl = Math.max(0.35, Math.sin(THREE.MathUtils.degToRad(state.elevation)));
  return {
    gx: (dx * Math.cos(az) + (dy / sinEl) * Math.sin(az)) * upp,
    gz: (-dx * Math.sin(az) + (dy / sinEl) * Math.cos(az)) * upp
  };
}

function zoomTowardScreenPoint(clientX, clientY, zoomFactor) {
  const oldZoom = anim.zoom;
  const newZoom = THREE.MathUtils.clamp(oldZoom * zoomFactor, 0.5, 5.0);
  if (Math.abs(newZoom - oldZoom) < 1e-5) return;

  // Keep the world point under (clientX, clientY) anchored while zooming
  const offsetX = clientX - window.innerWidth * 0.5;
  const offsetY = clientY - window.innerHeight * 0.5;
  const before = screenDeltaToGround(offsetX, offsetY, oldZoom);
  const after = screenDeltaToGround(offsetX, offsetY, newZoom);

  anim.zoom = newZoom;
  anim.target.x += before.gx - after.gx;
  anim.target.z += before.gz - after.gz;
  clampTarget();

  document.getElementById('zoom-slider').value = Math.round(anim.zoom * 100);
  document.getElementById('zoom-val').textContent = `${anim.zoom.toFixed(1)}×`;
}

function bindInteractions() {
  const activePointers = new Map(); // pointerId -> { x, y }
  let dragMode = 'pan';
  let moved = 0;
  let wasPinching = false;
  let prevPinchDist = 0;
  let prevPinchMid = null;

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointers.size === 1) {
      dragMode = (e.button === 2 || e.shiftKey) ? 'rotate' : 'pan';
      moved = 0;
      wasPinching = false;
    } else if (activePointers.size === 2) {
      wasPinching = true;
      const pts = Array.from(activePointers.values());
      prevPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      prevPinchMid = {
        x: (pts[0].x + pts[1].x) * 0.5,
        y: (pts[0].y + pts[1].y) * 0.5
      };
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!activePointers.has(e.pointerId)) return;
    const prev = activePointers.get(e.pointerId);
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved += Math.hypot(dx, dy);

    if (activePointers.size === 2) {
      // Silky-smooth two-finger pinch-to-zoom + simultaneous pan
      const pts = Array.from(activePointers.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const mid = {
        x: (pts[0].x + pts[1].x) * 0.5,
        y: (pts[0].y + pts[1].y) * 0.5
      };

      if (prevPinchMid) {
        const mdx = mid.x - prevPinchMid.x;
        const mdy = mid.y - prevPinchMid.y;
        const g = screenDeltaToGround(mdx, mdy, state.zoom);
        anim.target.x -= g.gx;
        anim.target.z -= g.gz;
        clampTarget();
      }

      if (prevPinchDist > 8 && dist > 8) {
        zoomTowardScreenPoint(mid.x, mid.y, dist / prevPinchDist);
      }

      prevPinchDist = dist;
      prevPinchMid = mid;
      return;
    }

    if (activePointers.size === 1 && !wasPinching) {
      if (dragMode === 'rotate') {
        anim.azimuth -= dx * 0.35;
        anim.elevation = THREE.MathUtils.clamp(anim.elevation + dy * 0.22, 22, 68);
        document.getElementById('tilt-slider').value = Math.round(anim.elevation);
        document.getElementById('tilt-val').textContent = `${Math.round(anim.elevation)}°`;
        syncAngleButtons(anim.azimuth);
      } else {
        const g = screenDeltaToGround(dx, dy, state.zoom);
        anim.target.x -= g.gx;
        anim.target.z -= g.gz;
        clampTarget();
      }
    }
  });

  const endPointer = (e) => {
    if (activePointers.size === 1 && !wasPinching && moved < 6 && e.button === 0) {
      pickBuilding(e.clientX, e.clientY);
    }
    activePointers.delete(e.pointerId);
    if (activePointers.size < 2) {
      prevPinchDist = 0;
      prevPinchMid = null;
    }
    if (activePointers.size === 0) {
      wasPinching = false;
    }
  };

  canvas.addEventListener('pointerup', endPointer);
  canvas.addEventListener('pointercancel', endPointer);

  // Proportional, cursor-anchored wheel & trackpad pinch zoom
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    let delta = e.deltaY;
    if (e.deltaMode === 1) delta *= 24;      // line mode
    else if (e.deltaMode === 2) delta *= 300; // page mode
    delta = THREE.MathUtils.clamp(delta, -140, 140);
    const sensitivity = e.ctrlKey ? 0.008 : 0.0022;
    zoomTowardScreenPoint(e.clientX, e.clientY, Math.exp(-delta * sensitivity));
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

    loaderText.textContent = 'Loading color-accurate buildings, parked cars & 3D trees…';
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
    buildParkedCars(sceneData.cars);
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
      state.target.lerp(anim.target, 0.2);
      state.azimuth += (anim.azimuth - state.azimuth) * 0.16;
      state.elevation += (anim.elevation - state.elevation) * 0.16;
      state.zoom = Math.exp(
        Math.log(state.zoom) + (Math.log(anim.zoom) - Math.log(state.zoom)) * 0.24
      );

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
