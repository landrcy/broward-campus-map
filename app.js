/* ==========================================================================
   Broward College — Real Aerial Scan Isometric 3D Campus Map
   Uses real Esri World Imagery + OpenFreeMap (OpenStreetMap) 3D buildings
   with orthographic-style isometric projection & real-time ink outline filter
   ========================================================================== */

const CAMPUSES = {
  central: {
    name: 'A. Hugh Adams Central Campus',
    address: '3501 SW Davie Rd, Davie, FL 33314',
    center: [-80.2350, 26.0806],
    zoom: 16.45,
    pitch: 56,
    bearing: -45,
    landmarks: [
      { id: '17', name: 'University / College Library', coords: [-80.23546, 26.07980], type: 'bc', desc: 'Building 17 · Joint Broward College & FAU Library' },
      { id: '16', name: 'Buehler Planetarium', coords: [-80.23450, 26.07978], type: 'bc', desc: 'Building 16 · Observatory & Planetarium Dome' },
      { id: '15', name: 'Science Rotunda', coords: [-80.23482, 26.08045], type: 'bc', desc: 'Building 15 · Circular Science Lecture Hall' },
      { id: '4', name: 'Bailey Hall', coords: [-80.23640, 26.07849], type: 'bc', desc: 'Building 4 · Performing Arts & Concert Hall' },
      { id: '8', name: 'Health Science Simulation', coords: [-80.23675, 26.08068], type: 'bc', desc: 'Building 8 · Nursing & Health Sciences' },
      { id: '19', name: 'Student Affairs Center', coords: [-80.23355, 26.07932], type: 'bc', desc: 'Building 19 · Admissions, Bookstore & Student Life' },
      { id: '108', name: 'Parking Garage', coords: [-80.23785, 26.07935], type: 'bc', desc: 'Building 108 · Multi-Level Parking along College Ave' },
      { id: '49', name: 'FAU Liberal Arts', coords: [-80.23537, 26.08165], type: 'fau', desc: 'Building 49 · Florida Atlantic University Davie' },
      { id: '52', name: 'FAU Education & Science', coords: [-80.23409, 26.08198], type: 'fau', desc: 'Building 52 · FAU Davie Science & Classrooms' },
      { id: '54', name: 'FAU Student Union', coords: [-80.23576, 26.08257], type: 'fau', desc: 'Building 54 · Student Union & Dining' },
      { id: '21', name: 'Institute for Public Safety', coords: [-80.23145, 26.08150], type: 'bc', desc: 'Buildings 21 & 22 · Law Enforcement & Driving Track' },
      { id: 'ML', name: 'Memorial Lake', coords: [-80.23110, 26.08015], type: 'water', desc: 'Scenic Campus Lake along Seahawk Lane' },
      { id: 'RP', name: 'Reflection Pond', coords: [-80.23830, 26.07775], type: 'water', desc: 'Southwest Campus Pond along College Ave' },
      { id: 'WH', name: 'Wetlands Habitat', coords: [-80.23360, 26.08420], type: 'water', desc: 'Northern Natural Wetlands Lake & Island' },
      { id: 'AT', name: 'Baseball & Tennis', coords: [-80.23730, 26.08415], type: 'rec', desc: 'Intramural Baseball Field & Tennis Courts' }
    ]
  },
  north: {
    name: 'North Campus',
    address: '1000 Coconut Creek Blvd, Coconut Creek, FL 33066',
    center: [-80.1736, 26.2410],
    zoom: 16.3,
    pitch: 56,
    bearing: -45,
    landmarks: [
      { id: '62', name: 'North Regional Library', coords: [-80.1730, 26.2403], type: 'bc', desc: 'Building 62 · Broward County / BC Library' },
      { id: '46', name: 'Student Services', coords: [-80.1743, 26.2412], type: 'bc', desc: 'Building 46 · Admissions & Advising' },
      { id: '60', name: 'Omni Auditorium', coords: [-80.1726, 26.2418], type: 'bc', desc: 'Building 60 · Performing Arts Auditorium' }
    ]
  },
  south: {
    name: 'Judson A. Samuels South Campus',
    address: '7200 Pines Blvd, Pembroke Pines, FL 33024',
    center: [-80.2352, 26.0069],
    zoom: 16.4,
    pitch: 56,
    bearing: -45,
    landmarks: [
      { id: '68', name: 'Student Services', coords: [-80.2348, 26.0074], type: 'bc', desc: 'Building 68 · Admissions & Advising' },
      { id: '81', name: 'South Regional Library', coords: [-80.2357, 26.0063], type: 'bc', desc: 'Building 81 · Joint Regional Library' },
      { id: '66', name: 'Science & Aviation', coords: [-80.2341, 26.0066], type: 'bc', desc: 'Building 66 · Academic & Science Labs' }
    ]
  }
};

const state = {
  campus: 'central',
  mode: 'iso-outline',
  outlineStrength: 42,
  show3D: true,
  showPins: true,
  trueIso: true,
  uiHidden: false
};

let map;
let activeMarkers = [];
let activePopup = null;

/* --------------------------------------------------------------------------
   Build MapLibre Style combining OpenFreeMap Vector Tiles + Esri Satellite
   -------------------------------------------------------------------------- */
async function buildStyle() {
  const res = await fetch('https://tiles.openfreemap.org/styles/liberty');
  if (!res.ok) throw new Error('Failed to load OpenFreeMap base style');
  const style = await res.json();

  // Add real ultra-high-res Esri World Imagery satellite source
  style.sources['esri-satellite'] = {
    type: 'raster',
    tiles: [
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
    ],
    tileSize: 256,
    maxzoom: 19,
    attribution: 'Esri, Maxar, Earthstar Geographics'
  };

  // Remove default generic 3D building layer so we can replace it with our
  // realistic architectural isometric extrusion + crisp ink outline layers
  style.layers = style.layers.filter(
    (l) => l.id !== 'building-3d' && l.id !== 'building'
  );

  // Find first symbol/label layer so satellite sits underneath labels & 3D buildings
  const firstSymbolIndex = style.layers.findIndex((l) => l.type === 'symbol');
  const insertAt = firstSymbolIndex === -1 ? style.layers.length : firstSymbolIndex;

  // Real satellite aerial scan layer
  const satelliteLayer = {
    id: 'real-satellite-scan',
    type: 'raster',
    source: 'esri-satellite',
    paint: {
      'raster-opacity': 1,
      'raster-saturation': 0.08,
      'raster-contrast': 0.06,
      'raster-brightness-min': 0.02,
      'raster-fade-duration': 200
    }
  };

  // Subtle dark shoreline outline on water bodies for crisp map readability
  const waterOutlineLayer = {
    id: 'iso-water-outline',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'water',
    minzoom: 13,
    paint: {
      'line-color': '#1b3142',
      'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.8, 17, 1.5],
      'line-opacity': 0.45
    }
  };

  // Crisp subtle building footprint outline (grounds every 3D building!)
  const buildingOutlineLayer = {
    id: 'iso-building-outline',
    type: 'line',
    source: 'openmaptiles',
    'source-layer': 'building',
    minzoom: 13,
    paint: {
      'line-color': '#181f26',
      'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.8, 17, 1.6],
      'line-opacity': 0.65
    }
  };

  // Realistic 3D extruded buildings from real OpenStreetMap footprints
  const building3DLayer = {
    id: 'iso-buildings-3d',
    type: 'fill-extrusion',
    source: 'openmaptiles',
    'source-layer': 'building',
    minzoom: 13.5,
    filter: ['!', ['has', 'hide_3d']],
    paint: {
      'fill-extrusion-color': [
        'interpolate',
        ['linear'],
        ['coalesce', ['get', 'render_height'], 8],
        0, '#dcd5c7',
        6, '#d6cfc1',
        12, '#cfc9be',
        20, '#c8ccd0',
        35, '#bcc4cc'
      ],
      'fill-extrusion-height': [
        'interpolate',
        ['linear'],
        ['zoom'],
        13.5, 0,
        14.2, ['max', ['coalesce', ['get', 'render_height'], 7], 5.5]
      ],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.78,
      'fill-extrusion-vertical-gradient': true
    }
  };

  // Subtle top-rim highlight/roofline layer for realistic architectural depth
  const buildingRoofCapLayer = {
    id: 'iso-buildings-roof-edge',
    type: 'fill-extrusion',
    source: 'openmaptiles',
    'source-layer': 'building',
    minzoom: 14.5,
    filter: ['!', ['has', 'hide_3d']],
    paint: {
      'fill-extrusion-color': '#2b333b',
      'fill-extrusion-height': ['+', ['max', ['coalesce', ['get', 'render_height'], 7], 5.5], 0.35],
      'fill-extrusion-base': ['max', ['coalesce', ['get', 'render_height'], 7], 5.5],
      'fill-extrusion-opacity': 0.55
    }
  };

  style.layers.splice(
    insertAt,
    0,
    satelliteLayer,
    waterOutlineLayer,
    buildingOutlineLayer,
    building3DLayer,
    buildingRoofCapLayer
  );

  // Soften noisy POI icons over satellite so the campus looks clean
  style.layers.forEach((layer) => {
    if (layer.type === 'symbol' && layer.id.includes('poi')) {
      layer.layout = layer.layout || {};
      layer.layout.visibility = 'none';
    }
  });

  return style;
}

/* --------------------------------------------------------------------------
   SVG Real-Time Slight Outline Filter Control
   -------------------------------------------------------------------------- */
function updateOutlineFilter(strength) {
  state.outlineStrength = strength;
  const mapEl = document.getElementById('map');
  const mixAlpha = document.getElementById('outline-mix-alpha');
  const edgeMatrix = document.getElementById('edge-strength-matrix');
  const valLabel = document.getElementById('outline-val');

  valLabel.textContent = `${strength}%`;

  if (strength <= 0) {
    mapEl.classList.remove('has-outline');
    return;
  }

  mapEl.classList.add('has-outline');

  // Map 0..100 slider to a tasteful realistic slight-outline range
  const alpha = (strength / 100) * 0.85;
  const gain = -(0.8 + (strength / 100) * 1.45);
  mixAlpha.setAttribute('slope', alpha.toFixed(2));
  edgeMatrix.setAttribute(
    'values',
    `${gain.toFixed(2)} 0 0 0 1  0 ${gain.toFixed(2)} 0 0 1  0 0 ${gain.toFixed(2)} 0 1  0 0 0 1 0`
  );
}

/* --------------------------------------------------------------------------
   Render Mode Switcher
   -------------------------------------------------------------------------- */
function applyRenderMode(mode) {
  state.mode = mode;
  if (!map || !map.isStyleLoaded()) return;

  const setVis = (id, visible) => {
    if (map.getLayer(id)) {
      map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    }
  };

  if (mode === 'iso-outline') {
    setVis('real-satellite-scan', true);
    setVis('iso-water-outline', true);
    setVis('iso-building-outline', true);
    setVis('iso-buildings-3d', state.show3D);
    setVis('iso-buildings-roof-edge', state.show3D);
    if (map.getLayer('iso-buildings-3d')) {
      map.setPaintProperty('iso-buildings-3d', 'fill-extrusion-opacity', 0.78);
    }
    if (state.outlineStrength === 0) {
      document.getElementById('outline-slider').value = 42;
      updateOutlineFilter(42);
    }
  } else if (mode === 'satellite') {
    setVis('real-satellite-scan', true);
    setVis('iso-water-outline', false);
    setVis('iso-building-outline', true);
    setVis('iso-buildings-3d', state.show3D);
    setVis('iso-buildings-roof-edge', false);
    if (map.getLayer('iso-buildings-3d')) {
      // Subtle translucent massing so real satellite roof imagery shines through
      map.setPaintProperty('iso-buildings-3d', 'fill-extrusion-opacity', 0.24);
    }
  } else if (mode === 'architectural') {
    setVis('real-satellite-scan', false);
    setVis('iso-water-outline', true);
    setVis('iso-building-outline', true);
    setVis('iso-buildings-3d', state.show3D);
    setVis('iso-buildings-roof-edge', state.show3D);
    if (map.getLayer('iso-buildings-3d')) {
      map.setPaintProperty('iso-buildings-3d', 'fill-extrusion-opacity', 0.94);
    }
  }
}

/* --------------------------------------------------------------------------
   Campus Landmarks & Markers
   -------------------------------------------------------------------------- */
function renderCampusMarkers(campusKey) {
  activeMarkers.forEach((m) => m.remove());
  activeMarkers = [];

  const campus = CAMPUSES[campusKey];
  const select = document.getElementById('landmark-select');
  select.innerHTML = `<option value="">Jump to ${campus.name.split(' ')[0]} landmark…</option>`;

  campus.landmarks.forEach((lm, idx) => {
    // Populate dropdown
    const opt = document.createElement('option');
    opt.value = String(idx);
    opt.textContent = `${lm.id} · ${lm.name}`;
    select.appendChild(opt);

    // Create crisp pill marker
    const el = document.createElement('div');
    el.className = 'campus-marker';
    const badgeClass = lm.type === 'bc' ? '' : ` ${lm.type}`;
    el.innerHTML = `<span class="marker-badge${badgeClass}">${lm.id}</span><span>${lm.name}</span>`;

    el.addEventListener('click', (e) => {
      e.stopPropagation();
      flyToLandmark(lm);
    });

    const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
      .setLngLat(lm.coords);

    if (state.showPins) {
      marker.addTo(map);
    }
    activeMarkers.push(marker);
  });
}

function flyToLandmark(lm) {
  map.flyTo({
    center: lm.coords,
    zoom: 17.6,
    pitch: 58,
    duration: 900,
    essential: true
  });

  if (activePopup) activePopup.remove();
  activePopup = new maplibregl.Popup({ offset: 24, closeButton: true })
    .setLngLat(lm.coords)
    .setHTML(
      `<div class="popup-title">${lm.name}</div>
       <div class="popup-meta">${lm.desc}<br/>${lm.coords[1].toFixed(5)}° N, ${Math.abs(lm.coords[0]).toFixed(5)}° W</div>`
    )
    .addTo(map);
}

function switchCampus(campusKey) {
  state.campus = campusKey;
  const campus = CAMPUSES[campusKey];

  document.querySelectorAll('[data-campus]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.campus === campusKey);
  });

  if (activePopup) {
    activePopup.remove();
    activePopup = null;
  }

  renderCampusMarkers(campusKey);
  map.flyTo({
    center: campus.center,
    zoom: campus.zoom,
    pitch: campus.pitch,
    bearing: campus.bearing,
    duration: 1200,
    essential: true
  });
  syncAngleButtons(campus.bearing);
}

function syncAngleButtons(bearing) {
  const norm = ((((bearing % 360) + 540) % 360) - 180);
  document.querySelectorAll('.angle-btn').forEach((btn) => {
    const target = Number(btn.dataset.bearing);
    btn.classList.toggle('active', Math.abs(norm - target) < 12);
  });
}

/* --------------------------------------------------------------------------
   High-Res PNG Snapshot Export (with subtle outline filter applied)
   -------------------------------------------------------------------------- */
function exportSnapshot() {
  const srcCanvas = map.getCanvas();
  const outCanvas = document.createElement('canvas');
  outCanvas.width = srcCanvas.width;
  outCanvas.height = srcCanvas.height;
  const ctx = outCanvas.getContext('2d');

  if (state.outlineStrength > 0) {
    ctx.filter = 'url(#iso-outline-filter)';
  }
  ctx.drawImage(srcCanvas, 0, 0);

  const link = document.createElement('a');
  link.download = `broward-college-${state.campus}-isometric.png`;
  link.href = outCanvas.toDataURL('image/png');
  link.click();
}

/* --------------------------------------------------------------------------
   Initialize Map & Bind UI
   -------------------------------------------------------------------------- */
async function init() {
  try {
    const style = await buildStyle();
    const initial = CAMPUSES[state.campus];

    map = new maplibregl.Map({
      container: 'map',
      style,
      center: initial.center,
      zoom: initial.zoom,
      pitch: initial.pitch,
      bearing: initial.bearing,
      maxPitch: 75,
      antialias: true,
      preserveDrawingBuffer: true
    });

    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

    map.on('load', () => {
      // Orthographic-feel isometric projection via low vertical FOV
      if (typeof map.setVerticalFieldOfView === 'function') {
        map.setVerticalFieldOfView(16);
      }

      // Warm sunlit South Florida daylight lighting
      map.setLight({
        anchor: 'viewport',
        color: '#fff9ed',
        intensity: 0.45,
        position: [1.4, 130, 38]
      });

      updateOutlineFilter(state.outlineStrength);
      applyRenderMode(state.mode);
      renderCampusMarkers(state.campus);

      document.getElementById('loader').classList.add('hidden');
    });

    // Click any real OSM 3D building to inspect it
    map.on('click', 'iso-buildings-3d', (e) => {
      const feature = e.features && e.features[0];
      if (!feature) return;
      const props = feature.properties || {};
      const height = props.render_height ? `${Math.round(props.render_height)} m` : 'Standard';
      const title = props.name || 'Campus Structure';

      if (activePopup) activePopup.remove();
      activePopup = new maplibregl.Popup({ offset: 12 })
        .setLngLat(e.lngLat)
        .setHTML(
          `<div class="popup-title">${title}</div>
           <div class="popup-meta">Est. height: ${height}<br/>${e.lngLat.lat.toFixed(5)}° N, ${Math.abs(e.lngLat.lng).toFixed(5)}° W</div>`
        )
        .addTo(map);
    });

    map.on('mouseenter', 'iso-buildings-3d', () => {
      map.getCanvas().style.cursor = 'pointer';
    });
    map.on('mouseleave', 'iso-buildings-3d', () => {
      map.getCanvas().style.cursor = '';
    });

    // Keep HUD synced with user gestures
    map.on('move', () => {
      const c = map.getCenter();
      document.getElementById('coords-readout').textContent =
        `${c.lat.toFixed(4)}° N, ${Math.abs(c.lng).toFixed(4)}° W`;
      const p = Math.round(map.getPitch());
      document.getElementById('pitch-slider').value = p;
      document.getElementById('pitch-val').textContent = `${p}°`;
      syncAngleButtons(map.getBearing());
    });

    bindControls();
  } catch (err) {
    console.error(err);
    document.querySelector('.loader-card p').textContent =
      'Unable to load map tiles. Please refresh to retry.';
  }
}

function bindControls() {
  // Campus switcher
  document.querySelectorAll('[data-campus]').forEach((btn) => {
    btn.addEventListener('click', () => switchCampus(btn.dataset.campus));
  });

  // Landmark dropdown
  document.getElementById('landmark-select').addEventListener('change', (e) => {
    const idx = e.target.value;
    if (idx === '') return;
    const lm = CAMPUSES[state.campus].landmarks[Number(idx)];
    if (lm) flyToLandmark(lm);
  });

  // Render mode switcher
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mode]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      applyRenderMode(btn.dataset.mode);
    });
  });

  // Outline strength slider
  document.getElementById('outline-slider').addEventListener('input', (e) => {
    updateOutlineFilter(Number(e.target.value));
  });

  // Pitch slider
  document.getElementById('pitch-slider').addEventListener('input', (e) => {
    const p = Number(e.target.value);
    document.getElementById('pitch-val').textContent = `${p}°`;
    map.easeTo({ pitch: p, duration: 120 });
  });

  // 3D buildings toggle
  document.getElementById('toggle-3d').addEventListener('change', (e) => {
    state.show3D = e.target.checked;
    applyRenderMode(state.mode);
  });

  // Landmark pins toggle
  document.getElementById('toggle-pins').addEventListener('change', (e) => {
    state.showPins = e.target.checked;
    activeMarkers.forEach((m) => {
      if (state.showPins) m.addTo(map);
      else m.remove();
    });
  });

  // True Isometric (low FOV) vs Perspective toggle
  document.getElementById('toggle-ortho').addEventListener('change', (e) => {
    state.trueIso = e.target.checked;
    if (typeof map.setVerticalFieldOfView === 'function') {
      map.setVerticalFieldOfView(state.trueIso ? 16 : 36.87);
    }
  });

  // Diagonal isometric angle buttons
  document.querySelectorAll('.angle-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const b = Number(btn.dataset.bearing);
      map.easeTo({ bearing: b, pitch: Math.max(map.getPitch(), 52), duration: 650 });
      syncAngleButtons(b);
    });
  });

  // Reset camera
  document.getElementById('btn-reset').addEventListener('click', () => {
    const c = CAMPUSES[state.campus];
    map.flyTo({
      center: c.center,
      zoom: c.zoom,
      pitch: c.pitch,
      bearing: c.bearing,
      duration: 850
    });
  });

  // Export PNG
  document.getElementById('btn-export').addEventListener('click', exportSnapshot);

  // Hide / Restore HUD for full-bleed map view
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

init();
