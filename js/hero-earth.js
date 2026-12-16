/* =========================================================================
   SPECTER AUTOMATIONS — hero-earth.js
   Photoreal Earth-from-space hero: textured globe, clouds, atmosphere,
   stars and orbiting satellites. Rendered straight to screen (no post pass).

   Requires Three.js r128 UMD (vendor/three.min.js).
   Exposes: window.SPECTER_HERO
     .init()   build scene (safe to call once, after DOM ready)
     .start()  begin/continue the shared rAF render pump
     .stop()   pause rendering (offscreen / hidden tab)
     .setScroll(p)  p = 0..1 hero scroll progress (camera dolly + dim)
     .getLoadProgress() 0..1 texture load progress
     .isReady()  true once first frame can render
     .dispose()  release every GPU resource
   No requestAnimationFrame is created here — app.js owns ONE shared loop
   and calls .render(dt).
   ========================================================================= */
(function () {
  'use strict';

  /* ======================= TUNABLE CONSTANTS ============================ */
  var CFG = {
    // Sun direction (world space). Upper-left, slightly behind camera.
    SUN_DIR: [-0.72, 0.30, 0.42],
    SUN_INTENSITY: 1.0,
    AMBIENT: 0.06,

    // Earth
    EARTH_RADIUS: 1.0,
    AXIAL_TILT_DEG: 23.4,
    // Pitch applied as the globe settles into the manifesto horizon. It turns
    // the polar cap out of frame so mid-latitude land fills the view instead.
    HORIZON_PITCH_DEG: -48,
    ROTATION_SECONDS: 210,        // one full turn (~3.5 min)
    NORMAL_RELIEF: 0.42,          // normal-map bump strength
    OCEAN_SPEC: 0.42,             // ocean glint strength
    CITY_INTENSITY: 1.0,
    TERMINATOR_WARMTH: 0.9,

    // Clouds
    CLOUD_RADIUS: 1.012,
    CLOUD_SPEED: 3.10,            // relative to Earth spin
    CLOUD_OPACITY: 0.92,
    CLOUD_DRIFT: 0.011,           // UV drift per second (layer 1)
    CLOUD_LAYER2_RADIUS: 1.028,
    CLOUD_LAYER2_SPEED: 4.60,
    CLOUD_LAYER2_OPACITY: 0.42,
    CLOUD_LAYER2_DRIFT: 0.0065,

    // Atmosphere shell
    ATMOS_RADIUS: 1.028,

    // Idle float
    BOB_AMP: 0.052,               // fraction of radius
    BOB_PERIOD: 8.2,              // seconds
    SWAY_AMP: 0.55,               // degrees
    SWAY_PERIOD: 13.0,

    // Camera
    CAM_FOV: 34,
    CAM_Z: 4.55,
    CAM_Z_SCROLL: 3.45,           // dolly-in at end of hero scroll
    EARTH_OFFSET_X: 0.95,         // desktop: Earth sits right of centre
    EARTH_OFFSET_Y: -0.52,        // cropped by bottom edge
    EARTH_OFFSET_MOBILE_Y: 0.16,

    // Satellites removed: a clean, satellite-free Earth.
    SAT_COUNT: 0,
    SAT_LOW_COUNT: 0,
    SAT_ORBIT_LINE_OPACITY: 0,
    SAT_TRAIL_POINTS: 0,

    // Atmosphere / sun glow
    SUN_GLOW_SCALE: 1.5,
    SUN_GLOW_OPACITY: 0.10,

    // Stars — a handful of large, distant ones (space, not a starfield)
    STAR_COUNT: 70,
    HERO_STAR_COUNT: 5,

    // Quality
    DPR_DESKTOP: 1.25,
    DPR_MOBILE: 1.25
  };

  var TEX_BASE = 'assets/textures/';

  /* ---- atm* texture tiers ------------------------------------------------
     Each tier is validated as a WHOLE: the day map is the gate. If the day
     map of a tier loads, the rest of that same tier is used; if it fails the
     whole tier is skipped and the next one is tried. No per-key mixing, so
     colour, night and cloud maps always belong to the same planet set.
       tier 0  three.js r170 4K   (aux = R bump / G roughness / B clouds)
       tier 1  turban 4K
       tier 2  three-globe
       tier 3  local r128 set
       tier 4  procedural fBm
     Delete if present: TEX_BASE/TEXTURES/texChain/REMOTE_BASE/GLOBE_BASE/
     HI_TEXTURES/GLOBE_TEXTURES from older builds. */
  var ATM_TIERS = [
    {
      id: 'r170',
      base: 'https://cdn.jsdelivr.net/gh/mrdoob/three.js@r170/examples/textures/planets/',
      day: 'earth_day_4096.jpg',
      lights: 'earth_night_4096.jpg',
      normal: 'earth_normal_2048.jpg',
      aux: 'earth_bump_roughness_clouds_4096.jpg'
    },
    {
      id: 'turban',
      base: 'https://cdn.jsdelivr.net/gh/turban/webgl-earth@master/images/',
      day: '2_no_clouds_4k.jpg',
      normal: 'elev_bump_4k.jpg',
      spec: 'water_4k.png',
      clouds: 'fair_clouds_4k.png'
    },
    {
      id: 'globe',
      base: 'https://cdn.jsdelivr.net/npm/three-globe@2.31.0/example/img/',
      day: 'earth-blue-marble.jpg',
      normal: 'earth-topology.png',
      lights: 'earth-night.jpg'
    },
    {
      id: 'local',
      base: 'assets/textures/',
      day: 'earth_atmos_2048.webp',
      normal: 'earth_normal_2048.webp',
      spec: 'earth_specular_2048.webp',
      clouds: 'earth_clouds_1024.webp',
      lights: 'earth_lights_2048.webp'
    }
  ];

  /* ========================= QUALITY TIER =============================== */
  var coarseMQ = window.matchMedia ? window.matchMedia('(pointer: coarse)') : null;
  var Q = {
    mobile: !!(coarseMQ && coarseMQ.matches) || /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(navigator.userAgent),
    weak: false,
    dpr: 1,
    stars: CFG.STAR_COUNT,
    antarctic: true
  };

  function detectQuality() {
    var cores = navigator.hardwareConcurrency || 4;
    var mem = navigator.deviceMemory || 4;
    Q.weak = Q.mobile ? (cores <= 4 || mem <= 3) : (cores <= 3);
    Q.dpr = Math.min(window.devicePixelRatio || 1, Q.mobile ? CFG.DPR_MOBILE : CFG.DPR_DESKTOP);
    if (Q.weak) { Q.dpr = Math.min(Q.dpr, 1.25); Q.stars = Math.round(CFG.STAR_COUNT * 0.6); }
    Q.antarctic = !Q.weak; // antialias on capable GPUs
  }

  /* ============================ MODULE STATE ============================ */
  var THREE = window.THREE;
  var renderer, scene, camera;
  var earthGroup, earthPivot, earthMesh, cloudMesh, cloudMesh2, atmosMesh, atmShell;
  /* cld*: the two shader cloud layers (Part 1). cldHigh is null on lowPower */
  var cldLow = null, cldHigh = null;
  /* anisotropy cap shared by surface + satellite textures; set in init() */
  var ATM_ANISO = 5;
  var stars, heroStars;
  var sunLight, ambientLight, sunGlow;
  var manager;
  var clock = 0;
  var scrollP = 0;
  var elapsedAbs = 0;
  var todStars = 1;
  var todGlow = 1;

  /* ---- look-dev state (atm*). Single source of truth for the panel,
     window.__earthLook and the shader uniforms. No storage. */
  var ATM = {
    lookExposure: 1.0,
    /* ---- clouds (cld*). uCover => coverage, uDensity => opacity ------- */
    cloudCover: 0.20,
    cloudCoverHigh: 0.14,
    cloudDensity: 0.85,
    cloudSoftness: 0.22,
    cloudOpacityLow: 0.90,
    cloudOpacityHigh: 0.40,
    cloudSpeedLow: 0.0060,    // rad/s: one lap takes many minutes at 1.0
    cloudSpeedHigh: 0.0085,   // slightly faster, so the layers shear past
    cloudShadow: 0,           // clouds removed
    cloudWeatherScale: 1.35,  // low-frequency weather-mask frequency
    cloudSwirl: 1.0,          // cyclone rotation strength
    cloudLatBias: 1.0,        // latitude coverage bias
    showCloudLow: 0,          // clouds removed
    showCloudHigh: 0,
    cloudSpeed: 1.0,
    saturation: 0.92,
    oceanTint: 1.0,
    landWarmth: 1.0,
    nightLights: 1.0,
    specular: 1.0,
    atmosIntensity: 0.95,
    atmosThickness: 0.55,
    satCount: 6,
    satScale: 0.030,
    satSpeed: 1.0,
    /* ocean / land grade (Part 1 re-grade) */
    oceanDarkness: 0.65,
    landBrightness: 1.20,
    landContrast: 1.10,
    landSaturation: 1.10,
    shallowWidth: 0.22,
    coastFeather: 0.55,
    showMask: 0
  };

  var loadProgress = 0;
  var ready = false;
  var initialized = false;
  var disposed = false;
  var renderSize = { w: 1, h: 1 };
  var isMobileView = false;
  var reduced = false;

  /* ====================== COLOR / SHADER HELPERS ======================== */
  function getSunVec() {
    return new THREE.Vector3(CFG.SUN_DIR[0], CFG.SUN_DIR[1], CFG.SUN_DIR[2]).normalize();
  }

  function maxAniso() {
    try { return renderer.capabilities.getMaxAnisotropy(); } catch (e) { return 1; }
  }

  /* ========================= TEXTURE FALLBACK =========================== */
  /* A procedural fBm texture is drawn on a canvas if a remote/local texture
     fails, so the hero never shows a bare sphere. */
  function proceduralTexture(kind, w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(w, h);
    var data = img.data;

    // value noise + fbm
    function hash(x, y) {
      var n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
      return n - Math.floor(n);
    }
    function noise(x, y) {
      var xi = Math.floor(x), yi = Math.floor(y);
      var xf = x - xi, yf = y - yi;
      var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      var a = hash(xi, yi), b = hash(xi + 1, yi), cc = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      return (a * (1 - u) + b * u) * (1 - v) + (cc * (1 - u) + d * u) * v;
    }
    function fbm(x, y) {
      var s = 0, amp = 0.5, f = 1;
      for (var i = 0; i < 5; i++) { s += noise(x * f, y * f) * amp; f *= 2.03; amp *= 0.5; }
      return s;
    }

    var lat, lon, n, land;
    for (var y = 0; y < h; y++) {
      lat = (y / h) * Math.PI;
      for (var x = 0; x < w; x++) {
        lon = (x / w) * Math.PI * 2;
        var nx = Math.cos(lon) * Math.sin(lat) * 3.1 + 7.3;
        var ny = Math.cos(lat) * 3.1 + 2.1;
        n = fbm(nx * 2.0, ny * 2.0);
        var ice = Math.max(0, (Math.abs(lat - Math.PI / 2) / (Math.PI / 2) - 0.80) / 0.20);
        var sea = 0.50;
        land = n > sea ? Math.min(1, (n - sea) * 5.0) : 0;
        var i = (y * w + x) * 4;
        if (kind === 'day') {
          var oceanD = n < sea ? 0.55 + 0.45 * (n / sea) : 1;
          var rr = land > 0 ? 40 + 52 * land + (fbm(nx * 6, ny * 6) > 0.55 ? 36 : 0) : 10 * oceanD + 4;
          var gg = land > 0 ? 62 + 48 * land + (fbm(nx * 7, ny * 7) > 0.58 ? 30 : 0) : 34 * oceanD + 18;
          var bb = land > 0 ? 44 + 30 * land : 74 * oceanD + 30;
          if (ice > 0) { rr = 225; gg = 236; bb = 246; }
          data[i] = rr; data[i + 1] = gg; data[i + 2] = bb; data[i + 3] = 255;
        } else if (kind === 'lights') {
          var city = land > 0.25 ? Math.pow(Math.max(0, fbm(nx * 11, ny * 11) - 0.52) * 5.5, 2) : 0;
          data[i] = 255 * city; data[i + 1] = 190 * city; data[i + 2] = 110 * city; data[i + 3] = 255;
        } else if (kind === 'spec') {
          var water = n < sea ? 245 : 18;
          if (ice > 0) water = 120;
          data[i] = water; data[i + 1] = water; data[i + 2] = water; data[i + 3] = 255;
        } else if (kind === 'normal') {
          var hL = fbm(nx * 4 - 0.02, ny * 4), hR = fbm(nx * 4 + 0.02, ny * 4);
          var hD = fbm(nx * 4, ny * 4 - 0.02), hU = fbm(nx * 4, ny * 4 + 0.02);
          data[i] = 128 + (hL - hR) * 240;
          data[i + 1] = 128 + (hD - hU) * 240;
          data[i + 2] = 255; data[i + 3] = 255;
        } else if (kind === 'clouds') {
          var cf = fbm(nx * 3.4, ny * 3.4);
          var cl = Math.max(0, (cf - 0.52)) * 3.4;
          data[i] = 255; data[i + 1] = 255; data[i + 2] = 255;
          data[i + 3] = 255 * Math.min(1, cl) * (0.55 + 0.45 * Math.sin(lat));
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.anisotropy = maxAniso();
    return tex;
  }

  /* ============================ INIT ==================================== */
  /* Grayscale height field -> tangent-space normal map (Sobel).
     Used when the fallback chain lands on a bump map instead of normals. */
  function heightToNormal(img) {
    var maxW = Q.weak ? 1024 : 2048;
    var w = Math.min(maxW, img.width || maxW);
    var h = Math.round(w * 0.5);
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    var g = c.getContext('2d');
    g.drawImage(img, 0, 0, w, h);
    var src = g.getImageData(0, 0, w, h);
    var out = g.createImageData(w, h);
    var s = src.data, o = out.data;
    function at(x, y) {
      if (x < 0) x = 0; if (y < 0) y = 0;
      if (x >= w) x = w - 1; if (y >= h) y = h - 1;
      return s[(y * w + x) * 4] / 255;
    }
    var strength = 3.2;
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var dx = (at(x + 1, y) - at(x - 1, y)) * strength;
        var dy = (at(x, y + 1) - at(x, y - 1)) * strength;
        var nx = -dx, ny = dy, nz = 1.0;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        var i = (y * w + x) * 4;
        o[i] = (nx / len * 0.5 + 0.5) * 255;
        o[i + 1] = (ny / len * 0.5 + 0.5) * 255;
        o[i + 2] = (nz / len * 0.5 + 0.5) * 255;
        o[i + 3] = 255;
      }
    }
    g.putImageData(out, 0, 0);
    var tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.anisotropy = Q.weak ? Math.min(4, maxAniso()) : Math.min(8, maxAniso());
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }
  /* ====================================================================== */
  /* SATELLITES — sat*                                                     */
  /* Small, procedural, shared-geometry spacecraft on inclined orbits.      */
  /* Delete if present: satGroup / buildSatellites / updateSatellites /     */
  /* satTrail / satEclipse / satNav / SAT_* constants from older builds.    */
  /* Everything lives in `scene`, never in earthGroup, so the planet's spin */
  /* never inherits and the black-hole lens still sees them.                */
  /* ====================================================================== */

  var SAT_COUNT = 6;
  var SAT_LOW_COUNT = 3;
  var SAT_SCALE = 0.030;        // fraction of the Earth radius
  var SAT_SPEED = 1.0;          // global speed multiplier (look-dev)

  var satGroup = null;
  var satList = [];
  var satReady = false;
  var satFadeIn = 0;
  var satEnv = null;            // PMREM env map, satellites only
  var satSunDir = new THREE.Vector3(0, 0, 1);
  var satTmpV = new THREE.Vector3();
  var satTmpV2 = new THREE.Vector3();
  var satTmpV3 = new THREE.Vector3();
  var satBasisX = new THREE.Vector3();
  var satGlintV = new THREE.Vector3();
  var satTmpM = new THREE.Matrix4();

  /* live sun direction, shared with the atmosphere — no allocation */
  var atmSunTmp = new THREE.Vector3();
  function atmGetSun() {
    if (tod && tod.target && tod.sunWorld) return tod.sunWorld;
    atmSunTmp.copy(getSunVec());
    return atmSunTmp;
  }

  /* cld*: live sun direction for the cloud shaders. Returns the same vector
     the earth/atmosphere use, so clouds always match the terminator. */
  function cldGetSun() { return atmGetSun(); }

  /* ---------------- shared geometry caches ------------------------------ */
  var satGeo = {};

  function satGeoBox(w, h, d) {
    var k = 'b' + w + '_' + h + '_' + d;
    if (!satGeo[k]) satGeo[k] = new THREE.BoxGeometry(w, h, d);
    return satGeo[k];
  }
  function satGeoCyl(r, len, seg) {
    var k = 'c' + r + '_' + len + '_' + (seg || 10);
    if (!satGeo[k]) satGeo[k] = new THREE.CylinderGeometry(r, r, len, seg || 10, 1, false);
    return satGeo[k];
  }

  /* ---------------- procedural textures (no network) -------------------- */
  /* Equirect gradient: black space, a warm sun disc, a broad blue Earth-glow
     band. Used ONLY as material.envMap on satellite materials. */
  function satMakeEnvTexture() {
    var w = 512, h = 256;
    var cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    var cx = cv.getContext('2d');
    var g = cx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.00, '#01030a');
    g.addColorStop(0.42, '#02060f');
    g.addColorStop(0.62, '#0b2340');
    g.addColorStop(0.78, '#1d4f86');
    g.addColorStop(0.90, '#3f86c8');
    g.addColorStop(1.00, '#0a1626');
    cx.fillStyle = g;
    cx.fillRect(0, 0, w, h);
    var rg = cx.createRadialGradient(w * 0.66, h * 0.72, 2, w * 0.66, h * 0.72, w * 0.30);
    rg.addColorStop(0, 'rgba(150,205,255,0.95)');
    rg.addColorStop(0.45, 'rgba(70,140,225,0.35)');
    rg.addColorStop(1, 'rgba(20,60,120,0)');
    cx.fillStyle = rg;
    cx.fillRect(0, 0, w, h);
    var sg = cx.createRadialGradient(w * 0.22, h * 0.20, 1, w * 0.22, h * 0.20, w * 0.10);
    sg.addColorStop(0, 'rgba(255,250,235,1)');
    sg.addColorStop(0.20, 'rgba(255,226,180,0.55)');
    sg.addColorStop(1, 'rgba(255,180,110,0)');
    cx.fillStyle = sg;
    cx.fillRect(0, 0, w, h);
    var t = new THREE.CanvasTexture(cv);
    t.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* photovoltaic cell grid: dark blue cells, thin silver bus bars */
  function satMakeCellTexture() {
    var s = 256;
    var cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var cx = cv.getContext('2d');
    cx.fillStyle = '#0a1424';
    cx.fillRect(0, 0, s, s);
    var cols = 6, rows = 8;
    var cw = s / cols, ch = s / rows;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < cols; x++) {
        var v = 0.10 + Math.random() * 0.06;
        cx.fillStyle = 'rgba(' + Math.round(18 + v * 90) + ',' +
          Math.round(40 + v * 110) + ',' + Math.round(88 + v * 120) + ',1)';
        cx.fillRect(x * cw + 1, y * ch + 1, cw - 2, ch - 2);
      }
    }
    cx.strokeStyle = 'rgba(190,205,220,0.55)';
    cx.lineWidth = 1;
    for (var i = 0; i <= cols; i++) {
      cx.beginPath(); cx.moveTo(i * cw, 0); cx.lineTo(i * cw, s); cx.stroke();
    }
    for (var j = 0; j <= rows; j++) {
      cx.beginPath(); cx.moveTo(0, j * ch); cx.lineTo(s, j * ch); cx.stroke();
    }
    cx.fillStyle = 'rgba(215,228,240,0.35)';
    cx.fillRect(0, s * 0.5 - 1, s, 2);
    var t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
    t.anisotropy = ATM_ANISO;
    return t;
  }

  /* faint crinkle normal map for the Kapton / MLI blanket */
  function satMakeCrinkleNormal() {
    var s = 128;
    var cv = document.createElement('canvas');
    cv.width = cv.height = s;
    var cx = cv.getContext('2d');
    var img = cx.createImageData(s, s);
    var d = img.data;
    function n(x, y) {
      return Math.sin(x * 0.31 + y * 0.17) * 0.5 + Math.sin(x * 0.13 - y * 0.41) * 0.5;
    }
    for (var y = 0; y < s; y++) {
      for (var x = 0; x < s; x++) {
        var i = (y * s + x) * 4;
        var dx = n(x + 1, y) - n(x - 1, y);
        var dy = n(x, y + 1) - n(x, y - 1);
        d[i] = Math.max(0, Math.min(255, 128 + dx * 220));
        d[i + 1] = Math.max(0, Math.min(255, 128 + dy * 220));
        d[i + 2] = 255;
        d[i + 3] = 255;
      }
    }
    cx.putImageData(img, 0, 0);
    var t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(3, 3);
    return t;
  }

  /* build the PMREM env once, satellites only (never scene.environment) */
  function satBuildEnv() {
    if (Q.weak || satEnv || !THREE.PMREMGenerator) return null;
    try {
      var pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      var src = satMakeEnvTexture();
      var rt = pmrem.fromEquirectangular(src);
      satEnv = rt.texture;
      src.dispose();
      pmrem.dispose();
    } catch (e) { satEnv = null; }
    return satEnv;
  }

  /* ---------------- materials (fresh per craft: eclipse dims them alone) - */
  function satStd(opts) {
    var m = new THREE.MeshStandardMaterial(opts || {});
    if (satEnv) { m.envMap = satEnv; m.envMapIntensity = 0.85; }
    m.userData.baseColor = m.color.clone();
    return m;
  }

  var satCellTexCache = null, satCrinkleCache = null;
  function satMatSet() {
    if (!satCellTexCache) satCellTexCache = satMakeCellTexture();
    if (!satCrinkleCache) satCrinkleCache = satMakeCrinkleNormal();
    var cellTex = satCellTexCache, crinkle = satCrinkleCache;
    var set = {};

    set.white = satStd({ color: 0xd9dde2, metalness: 0.10, roughness: 0.55 });
    set.grey = satStd({ color: 0x9aa1a9, metalness: 0.35, roughness: 0.48 });
    set.dark = satStd({ color: 0x2a2f36, metalness: 0.55, roughness: 0.40 });
    set.truss = satStd({ color: 0xb9bec4, metalness: 0.75, roughness: 0.36 });
    set.gold = satStd({
      color: 0xc9a24a, metalness: 1.0, roughness: 0.34,
      normalMap: crinkle, normalScale: new THREE.Vector2(0.35, 0.35),
      emissive: 0x120d04, emissiveIntensity: 0.4
    });
    set.goldPanel = satStd({
      color: 0x8a6528, metalness: 0.95, roughness: 0.42,
      normalMap: crinkle, normalScale: new THREE.Vector2(0.5, 0.5)
    });
    set.cell = satStd({
      color: 0xffffff, map: cellTex, metalness: 0.35, roughness: 0.30,
      emissive: 0x030a16, emissiveIntensity: 0.6
    });
    set.dish = satStd({ color: 0xd7dbe0, metalness: 0.80, roughness: 0.28, side: THREE.DoubleSide });
    set.meshDish = satStd({
      color: 0x8d949c, metalness: 0.65, roughness: 0.46,
      transparent: true, opacity: 0.72, side: THREE.DoubleSide
    });
    set.meshDish.userData.keepTransparent = true;
    set.door = satStd({ color: 0x14181d, metalness: 0.4, roughness: 0.6 });
    set.mli = satStd({
      color: 0xd8b978, metalness: 0.90, roughness: 0.38,
      normalMap: crinkle, normalScale: new THREE.Vector2(0.7, 0.7)
    });
    set.shield = satStd({ color: 0xe6e2d8, metalness: 0.05, roughness: 0.75 });
    return set;
  }

  function satAdd(parent, geo, mat, x, y, z) {
    var m = new THREE.Mesh(geo, mat);
    if (x) m.position.x = x;
    if (y) m.position.y = y;
    if (z) m.position.z = z;
    parent.add(m);
    return m;
  }

  /* solar wing: a thin panel on a stub, returns the wing pivot */
  function satWing(parent, mats, len, wid, thick, cells, side) {
    var pivot = new THREE.Group();
    satAdd(pivot, satGeoCyl(0.004, 0.02, 6), mats.truss, 0, 0, 0).rotation.z = Math.PI * 0.5;
    var panel = new THREE.Group();
    panel.position.x = side * (0.02 + len * 0.5);
    var mat = cells ? mats.cell : mats.goldPanel;
    satAdd(panel, satGeoBox(len, wid, thick), mat, 0, 0, 0);
    satAdd(panel, satGeoBox(len * 0.98, 0.0025, thick * 1.4), mats.grey, 0, wid * 0.5, 0);
    satAdd(panel, satGeoBox(len * 0.98, 0.0025, thick * 1.4), mats.grey, 0, -wid * 0.5, 0);
    pivot.add(panel);
    parent.add(pivot);
    return pivot;
  }

  /* ---------------- individual satellites ------------------------------- */

  function satBuildISS(mats) {
    var g = new THREE.Group();
    satAdd(g, satGeoBox(0.30, 0.012, 0.012), mats.truss, 0, 0, 0);
    for (var i = -3; i <= 3; i++) {
      satAdd(g, satGeoBox(0.010, 0.016, 0.016), mats.truss, i * 0.042, 0, 0);
    }
    satAdd(g, satGeoCyl(0.016, 0.085, 12), mats.white, 0.012, 0.014, 0).rotation.z = Math.PI * 0.5;
    satAdd(g, satGeoCyl(0.014, 0.06, 12), mats.white, -0.055, 0.014, 0).rotation.z = Math.PI * 0.5;
    satAdd(g, satGeoCyl(0.012, 0.05, 10), mats.grey, 0.075, 0.014, 0).rotation.z = Math.PI * 0.5;
    satAdd(g, satGeoBox(0.055, 0.004, 0.045), mats.shield, 0.006, -0.020, 0);
    satAdd(g, satGeoBox(0.055, 0.004, 0.045), mats.shield, -0.062, -0.020, 0);
    var wings = [];
    var xs = [-0.145, -0.092, 0.092, 0.145];
    for (var k = 0; k < xs.length; k++) {
      var w1 = satWing(g, mats, 0.115, 0.052, 0.0022, false, 1);
      w1.position.set(xs[k], 0, 0);
      wings.push(w1);
      var w2 = satWing(g, mats, 0.115, 0.052, 0.0022, false, -1);
      w2.position.set(xs[k], 0, 0);
      wings.push(w2);
    }
    return { group: g, wings: wings, nav: [[0.15, 0, 0], [-0.15, 0, 0]] };
  }

  function satBuildStarlink(mats) {
    var g = new THREE.Group();
    satAdd(g, satGeoBox(0.075, 0.006, 0.042), mats.dark, 0, 0, 0);
    satAdd(g, satGeoBox(0.070, 0.002, 0.038), mats.grey, 0, 0.004, 0);
    var wing = satWing(g, mats, 0.20, 0.058, 0.0018, true, 1);
    wing.position.set(0, 0, 0);
    satAdd(g, satGeoBox(0.068, 0.0018, 0.038), mats.cell, 0, -0.004, 0);
    return { group: g, wings: [wing], nav: [[0.037, 0, 0]] };
  }

  function satBuildGPS(mats) {
    var g = new THREE.Group();
    satAdd(g, satGeoBox(0.052, 0.046, 0.052), mats.mli, 0, 0, 0);
    satAdd(g, satGeoBox(0.046, 0.006, 0.046), mats.gold, 0, 0.026, 0);
    var wings = [];
    var wL = satWing(g, mats, 0.105, 0.044, 0.0018, true, 1);
    wL.position.set(0, 0.006, 0);
    wings.push(wL);
    var wR = satWing(g, mats, 0.105, 0.044, 0.0018, true, -1);
    wR.position.set(0, 0.006, 0);
    wings.push(wR);
    var pts = [];
    for (var i = 0; i <= 10; i++) {
      var r = 0.004 + (i / 10) * 0.032;
      pts.push(new THREE.Vector2(r, (i / 10) * (i / 10) * 0.016));
    }
    var dishGeo = new THREE.LatheGeometry(pts, 20);
    var dish = new THREE.Mesh(dishGeo, mats.dish);
    dish.position.set(0, -0.030, 0.010);
    dish.rotation.x = Math.PI * 0.86;
    g.add(dish);
    satAdd(g, satGeoCyl(0.0016, 0.05, 5), mats.truss, 0.030, -0.010, 0.020).rotation.z = 0.5;
    satAdd(g, satGeoCyl(0.0012, 0.09, 5), mats.truss, 0.020, 0.020, -0.030).rotation.x = 0.9;
    return { group: g, wings: wings, dish: dish, nav: [[0, 0.028, 0]] };
  }

  function satBuildCube(mats) {
    var g = new THREE.Group();
    satAdd(g, satGeoBox(0.030, 0.090, 0.030), mats.grey, 0, 0, 0);
    satAdd(g, satGeoBox(0.031, 0.004, 0.031), mats.dark, 0, 0.026, 0);
    var wings = [];
    var dirs = [[0, 0.045, 1], [0, -0.045, 1], [0, 0.045, -1], [0, -0.045, -1]];
    for (var i = 0; i < 4; i++) {
      var w = satWing(g, mats, 0.055, 0.028, 0.0012, true, 1);
      w.position.set(0, dirs[i][1], dirs[i][2] * 0.016);
      w.rotation.z = dirs[i][1] > 0 ? Math.PI * 0.5 : -Math.PI * 0.5;
      wings.push(w);
    }
    return { group: g, wings: wings, nav: [[0, 0.05, 0]] };
  }

  function satBuildHubble(mats) {
    var g = new THREE.Group();
    satAdd(g, satGeoCyl(0.024, 0.115, 16), mats.grey, 0, 0, 0).rotation.x = Math.PI * 0.5;
    satAdd(g, satGeoCyl(0.026, 0.012, 16), mats.white, 0, 0, 0.062).rotation.x = Math.PI * 0.5;
    satAdd(g, satGeoCyl(0.0235, 0.004, 16), mats.door, 0, 0, 0.066).rotation.x = Math.PI * 0.5;
    satAdd(g, satGeoCyl(0.022, 0.006, 14), mats.grey, 0, 0, -0.060).rotation.x = Math.PI * 0.5;
    var wings = [];
    var wA = satWing(g, mats, 0.075, 0.040, 0.0016, true, 1);
    wA.position.set(0, 0, -0.020);
    wings.push(wA);
    var wB = satWing(g, mats, 0.075, 0.040, 0.0016, true, -1);
    wB.position.set(0, 0, -0.020);
    wings.push(wB);
    return { group: g, wings: wings, nav: [[0, 0.024, 0.03]] };
  }

  function satBuildComms(mats) {
    var g = new THREE.Group();
    satAdd(g, satGeoBox(0.060, 0.050, 0.050), mats.gold, 0, 0, 0);
    satAdd(g, satGeoBox(0.058, 0.004, 0.048), mats.shield, 0, 0.027, 0);
    var pts = [];
    for (var i = 0; i <= 14; i++) {
      var r = 0.006 + (i / 14) * 0.058;
      pts.push(new THREE.Vector2(r, (i / 14) * (i / 14) * 0.030));
    }
    var dishGeo = new THREE.LatheGeometry(pts, 24);
    var dish = new THREE.Mesh(dishGeo, mats.meshDish);
    dish.position.set(0, 0.020, 0.026);
    dish.rotation.x = -Math.PI * 0.42;
    g.add(dish);
    satAdd(g, satGeoCyl(0.0020, 0.10, 6), mats.truss, 0, -0.030, 0.030).rotation.x = 1.1;
    var wings = [];
    var wL = satWing(g, mats, 0.115, 0.050, 0.0018, false, 1);
    wL.position.set(0, 0, -0.020);
    wings.push(wL);
    var wR = satWing(g, mats, 0.115, 0.050, 0.0018, false, -1);
    wR.position.set(0, 0, -0.020);
    wings.push(wR);
    return { group: g, wings: wings, dish: dish, nav: [[0, 0.026, 0]] };
  }

  /* ---------------- nav-light + glint sprites --------------------------- */
  function satDot(hex, size) {
    var cv = document.createElement('canvas');
    cv.width = cv.height = 32;
    var cx = cv.getContext('2d');
    var rg = cx.createRadialGradient(16, 16, 0, 16, 16, 16);
    rg.addColorStop(0, 'rgba(' + hex + ',1)');
    rg.addColorStop(0.30, 'rgba(' + hex + ',0.85)');
    rg.addColorStop(1, 'rgba(' + hex + ',0)');
    cx.fillStyle = rg;
    cx.fillRect(0, 0, 32, 32);
    var t = new THREE.CanvasTexture(cv);
    var m = new THREE.SpriteMaterial({
      map: t, blending: THREE.AdditiveBlending, transparent: true,
      depthWrite: false, depthTest: true, opacity: 1
    });
    var s = new THREE.Sprite(m);
    s.scale.setScalar(size);
    return s;
  }

  /* ---------------- orbit definitions ----------------------------------- */
  function satOrbits() {
    return [
      { kind: 'iss', inc: 51.6, node: 24, radius: 1.30, speed: 0.085, phase: 0.35, retro: false },
      { kind: 'starlink', inc: 63.0, node: 118, radius: 1.22, speed: 0.125, phase: 1.55, retro: false },
      { kind: 'gps', inc: 28.0, node: 202, radius: 1.46, speed: 0.062, phase: 4.10, retro: false },
      { kind: 'cube', inc: 98.0, node: 300, radius: 1.17, speed: 0.175, phase: 2.70, retro: false },
      { kind: 'hubble', inc: 20.0, node: 76, radius: 1.38, speed: 0.100, phase: 5.35, retro: false },
      { kind: 'comms', inc: 8.0, node: 160, radius: 1.58, speed: 0.048, phase: 0.95, retro: true }
    ];
  }

  function satBuildOne(def) {
    var mats = satMatSet();
    var built;
    if (def.kind === 'iss') built = satBuildISS(mats);
    else if (def.kind === 'starlink') built = satBuildStarlink(mats);
    else if (def.kind === 'gps') built = satBuildGPS(mats);
    else if (def.kind === 'cube') built = satBuildCube(mats);
    else if (def.kind === 'hubble') built = satBuildHubble(mats);
    else built = satBuildComms(mats);

    var holder = new THREE.Group();
    holder.add(built.group);
    var baseScale = (ATM ? ATM.satScale : SAT_SCALE) * (def.kind === 'cube' ? 1.15 : 1.0);
    holder.scale.setScalar(baseScale * 0.001);

    var matList = [];
    holder.traverse(function (o) {
      if (o.isMesh && o.material && matList.indexOf(o.material) === -1) matList.push(o.material);
    });

    var navs = [];
    for (var i = 0; i < built.nav.length; i++) {
      var sprite = satDot(i === 0 ? '255,70,60' : '255,255,255', 0.012);
      sprite.position.set(built.nav[i][0], built.nav[i][1], built.nav[i][2]);
      sprite.material.opacity = 0.0;
      holder.add(sprite);
      navs.push({ sprite: sprite, phase: Math.random() * Math.PI * 2 });
    }

    var glint = satDot('255,250,235', 0.02);
    glint.position.set(0, 0, 0);
    glint.material.opacity = 0;
    holder.add(glint);

    return {
      def: def,
      holder: holder,
      body: built.group,
      wings: built.wings || [],
      dish: built.dish || null,
      mats: matList,
      navs: navs,
      glint: glint,
      baseScale: baseScale,
      phase: def.phase,
      lit: 1,
      inc: THREE.MathUtils.degToRad(def.inc),
      node: THREE.MathUtils.degToRad(def.node),
      radius: def.radius,
      speed: def.speed,
      dir: def.retro ? -1 : 1
    };
  }

  /* ---------------- build ------------------------------------------------ */
  function buildSatellites() {
    if (!scene || satGroup) return;
    satGroup = new THREE.Group();
    satGroup.name = 'satGroup';
    scene.add(satGroup);
    satBuildEnv();

    var defs = satOrbits();
    var n = Math.min(defs.length, Q.weak ? SAT_LOW_COUNT : SAT_COUNT);
    satList.length = 0;
    for (var i = 0; i < n; i++) {
      var s = satBuildOne(defs[i]);
      s.holder.userData.isSatHolder = true;
      satGroup.add(s.holder);
      satList.push(s);
    }
    /* tag wing mirrors so tracking stays symmetric */
    for (var k = 0; k < satList.length; k++) {
      var ws = satList[k].wings;
      for (var w = 0; w < ws.length; w++) ws[w].userData.sign = (w % 2 === 0) ? 1 : -1;
    }
    satReady = true;
    satFadeIn = 0;
  }

  /* ---------------- per-frame update ------------------------------------ */
  function satEarthRadius() {
    if (!earthGroup) return 1;
    return Math.abs(earthGroup.scale.x) * CFG.EARTH_RADIUS;
  }

  function updateSatellites(dt, t) {
    if (!satGroup || !satReady) return;

    /* follow the globe exactly: no lerp, so no lag or jitter */
    satGroup.position.copy(earthGroup.position);
    satGroup.rotation.copy(earthGroup.rotation);

    satFadeIn += (1 - satFadeIn) * Math.min(1, dt * 1.4);

    var earthR = satEarthRadius();
    /* orbit radii are clamped in world units so one set of numbers frames
       both the cropped hero globe and the huge horizon globe */
    var worldR = Math.min(earthR, 2.05) * (0.94 + 0.26 * trvSmooth(0.4, 1.0, trv.p));

    satSunDir.copy(atmGetSun()).normalize();

    var cx = earthGroup.position.x, cy = earthGroup.position.y, cz = earthGroup.position.z;

    for (var i = 0; i < satList.length; i++) {
      var s = satList[i];
      if (!reduced) s.phase += s.speed * s.dir * SAT_SPEED * dt;

      /* ---- orbit position in the tilted, noded frame ---------------- */
      var a = s.phase;
      var ox = Math.cos(a) * s.radius;
      var oz = Math.sin(a) * s.radius;
      var ci = Math.cos(s.inc), si = Math.sin(s.inc);
      var y1 = -oz * si;
      var z1 = oz * ci;
      var cn = Math.cos(s.node), sn = Math.sin(s.node);
      var x2 = ox * cn + z1 * sn;
      var z2 = -ox * sn + z1 * cn;

      var rl = Math.sqrt(x2 * x2 + y1 * y1 + z2 * z2) || 1;
      var k = worldR / rl;
      satTmpV.set(x2 * k, y1 * k, z2 * k).applyQuaternion(satGroup.quaternion);
      satTmpV.x += cx; satTmpV.y += cy; satTmpV.z += cz;
      s.holder.position.copy(satTmpV);

      /* ---- orientation: nose along travel, dish/up toward nadir ------ */
      var va = a + 0.02 * s.dir;
      var vx = -Math.sin(va) * s.radius;
      var vz = Math.cos(va) * s.radius;
      var vy1 = -vz * si;
      var vz1 = vz * ci;
      var vx2 = vx * cn + vz1 * sn;
      var vz2 = -vx * sn + vz1 * cn;
      satTmpV2.set(vx2, vy1, vz2).applyQuaternion(satGroup.quaternion).normalize();

      /* basis: Z = travel, Y = away from planet, X = Y x Z */
      satTmpV3.copy(satTmpV).sub(satGroup.position).normalize();
      if (satTmpV3.lengthSq() < 0.5) satTmpV3.set(0, 1, 0);
      satBasisX.crossVectors(satTmpV3, satTmpV2);
      if (satBasisX.lengthSq() < 1e-6) satBasisX.set(1, 0, 0);
      satBasisX.normalize();
      satTmpM.makeBasis(satBasisX, satTmpV3, satTmpV2);
      s.holder.quaternion.setFromRotationMatrix(satTmpM);

      /* ---- wings track the live sun -------------------------------- */
      if (s.wings.length) {
        var lq = s.holder.quaternion.clone().invert();
        var lt = satTmpV2.copy(satSunDir).applyQuaternion(lq);
        var yaw = Math.atan2(lt.x, lt.z);
        var pitch = Math.atan2(lt.y, Math.sqrt(lt.x * lt.x + lt.z * lt.z));
        for (var w = 0; w < s.wings.length; w++) {
          var wg = s.wings[w];
          wg.rotation.z = Math.max(-0.6, Math.min(0.6, yaw * 0.55));
          wg.rotation.x = Math.max(-1.1, Math.min(1.1, -pitch * 0.9));
        }
      }

      /* ---- eclipse: analytic cylinder shadow ----------------------- */
      var dx = satTmpV.x - cx, dy = satTmpV.y - cy, dz = satTmpV.z - cz;
      var along = dx * satSunDir.x + dy * satSunDir.y + dz * satSunDir.z;
      var px = dx - satSunDir.x * along;
      var py = dy - satSunDir.y * along;
      var pz = dz - satSunDir.z * along;
      var perp = Math.sqrt(px * px + py * py + pz * pz);
      var shadowR = earthR * 1.02;
      var inShadow = 0;
      if (along < 0) inShadow = 1.0 - trvSmooth(shadowR * 0.80, shadowR, perp);
      var litTarget = 1.0 - inShadow * 0.94;
      s.lit += (litTarget - s.lit) * Math.min(1, dt * 4.0);

      for (var mI = 0; mI < s.mats.length; mI++) {
        var mm = s.mats[mI];
        if (!mm.userData.baseColor) continue;
        mm.color.copy(mm.userData.baseColor).multiplyScalar(0.18 + 0.82 * s.lit);
        if (mm.emissive) mm.emissiveIntensity = 0.20 + 0.80 * s.lit;
      }

      /* ---- nav lights: slow asynchronous blink --------------------- */
      for (var nI = 0; nI < s.navs.length; nI++) {
        var nv = s.navs[nI];
        var blink = Math.sin(t * 2.1 + nv.phase);
        nv.sprite.material.opacity = blink > 0.55 ? (blink - 0.55) * 1.6 * satFadeIn * s.lit : 0;
      }

      /* ---- glint: a flare when the sun sits behind the craft as seen
         from camera, i.e. a panel is sweeping through the specular lobe -- */
      satGlintV.copy(satTmpV).sub(camera.position).normalize();
      var align = satGlintV.dot(satSunDir);          // -1 = sun exactly behind
      var gA = Math.pow(Math.max(0, -align), 28.0) * s.lit;
      s.glint.material.opacity = Math.min(0.85, gA * 1.2) * satFadeIn;

      /* ---- composition: keep craft out of the hero copy column ------ */
      satTmpV3.copy(satTmpV).project(camera);
      var fade = trvSmooth(-0.92, -0.34, satTmpV3.x);
      fade *= 1.0 - trvSmooth(0.88, 1.04, Math.abs(satTmpV3.y));
      s.body.visible = fade > 0.02;
      s.holder.scale.setScalar(s.baseScale * satFadeIn * (0.9 + 0.1 * fade));
      if (ATM && s.baseScale !== (ATM.satScale * (s.def.kind === 'cube' ? 1.15 : 1.0))) {
        s.baseScale = ATM.satScale * (s.def.kind === 'cube' ? 1.15 : 1.0);
        s.holder.scale.setScalar(s.baseScale * satFadeIn);
      }
      for (var fI = 0; fI < s.mats.length; fI++) {
        var fm = s.mats[fI];
        if (fm.userData.keepTransparent) continue;
        if (fade < 0.995) {
          fm.transparent = true; fm.opacity = fade; fm.depthWrite = false;
        } else if (fm.transparent) {
          fm.transparent = false; fm.opacity = 1; fm.depthWrite = true;
        }
      }
    }
  }

  /* ====================================================================== */
  /* LOOK-DEV — ?lookdev=1 only                                            */
  /* Minimal fixed panel, no storage. window.__earthLook mirrors the values */
  /* live and "copy" prints the JSON.                                       */
  /* ====================================================================== */
  var atmLookEls = {};

  function atmApplyLook() {
    if (earthUniforms) {
      earthUniforms.uSaturation.value = ATM.saturation;
      earthUniforms.uOceanTint.value = ATM.oceanTint;
      earthUniforms.uLandWarmth.value = ATM.landWarmth;
      earthUniforms.uNightLights.value = ATM.nightLights;
      earthUniforms.uSpecular.value = ATM.specular;
      earthUniforms.uOceanDarkness.value = ATM.oceanDarkness;
      earthUniforms.uLandBrightness.value = ATM.landBrightness;
      earthUniforms.uLandContrast.value = ATM.landContrast;
      earthUniforms.uLandSaturation.value = ATM.landSaturation;
      earthUniforms.uShallowWidth.value = ATM.shallowWidth;
      earthUniforms.uCoastFeather.value = ATM.coastFeather;
      earthUniforms.uShowMask.value = ATM.showMask;
    }
    if (atmUniforms) {
      atmUniforms.uIntensity.value = ATM.atmosIntensity;
      atmUniforms.uThickness.value = ATM.atmosThickness;
    }
    if (cldLow) {
      var ul = cldLow.material.uniforms;
      ul.uCover.value = ATM.cloudCover;
      ul.uDensity.value = ATM.cloudDensity;
      ul.uSoftness.value = ATM.cloudSoftness;
      ul.uOpacity.value = ATM.cloudOpacityLow;
      ul.uCloudShadow.value = Q.weak ? 0 : ATM.cloudShadow;
      ul.uWeatherScale.value = ATM.cloudWeatherScale;
      ul.uSwirl.value = ATM.cloudSwirl;
      ul.uLatBias.value = ATM.cloudLatBias;
      cldLow.visible = ATM.showCloudLow > 0.5;
      /* the surface shadow stays soft: capped at about 30% darkening */
      if (earthUniforms) earthUniforms.uCloudShadowAmt.value = Q.weak ? 0 : Math.min(ATM.cloudShadow * 0.62, 0.30);
    }
    if (cldHigh) {
      var uh = cldHigh.material.uniforms;
      uh.uCover.value = ATM.cloudCoverHigh;
      uh.uDensity.value = ATM.cloudDensity * 0.70;
      uh.uSoftness.value = ATM.cloudSoftness * 1.5;
      uh.uOpacity.value = ATM.cloudOpacityHigh;
      uh.uWeatherScale.value = ATM.cloudWeatherScale * 1.30;
      uh.uSwirl.value = ATM.cloudSwirl * 0.60;
      uh.uLatBias.value = ATM.cloudLatBias;
      cldHigh.visible = ATM.showCloudHigh > 0.5;
    }
    if (renderer) {
      renderer.toneMappingExposure = (tod.cur ? tod.cur.exposure : 1.10) * ATM.lookExposure;
    }
    SAT_SPEED = ATM.satSpeed;
  }

  /* ---------------------------------------------------------------------
     cld*: single per-frame update for both cloud shells. Owns time, sun,
     drift accumulation, evolution and the surface-shadow amount. Drift is
     accumulated (never derived from an absolute t), so a resize or layout
     reflow cannot snap the clouds.
     --------------------------------------------------------------------- */
  var cldState = { t: 0, low: 0, high: 0, seeded: false };

  function cldUpdate(dt, t) {
    if (!cldLow) return;
    /* clamp the frame step: a resumed tab must never jump the clouds */
    var step = Math.min(Math.max(dt || 0.016, 0.0), 0.05);
    /* frozen clouds under prefers-reduced-motion */
    var moving = !reduced;
    if (!cldState.seeded) { cldState.seeded = true; cldState.t = t || 0; }
    if (moving) {
      cldState.t += step;
      /* differential speed: the low deck is much slower than the cirrus */
      var sLow = Q.weak ? 0.0 : ATM.cloudSpeedLow;
      var sHigh = Q.weak ? 0.0 : ATM.cloudSpeedHigh;
      cldState.low += sLow * ATM.cloudSpeed * step;
      cldState.high += sHigh * ATM.cloudSpeed * step;
    }
    var sun = cldGetSun();
    var dim = trv.p * 0.35;

    var ul = cldLow.material.uniforms;
    ul.uTime.value = cldState.t;
    ul.uDrift.value = cldState.low;
    ul.uSunDir.value.copy(sun);
    ul.uDim.value = dim;
    ul.uSeed.value = 0.0;
    /* the horizon globe fills the frame, so push detail there and keep the
       small hero globe cheap (detail is per-pixel noise octaves) */
    ul.uDetail.value = Q.weak ? 0 : 1;
    ul.uWeatherScale.value = ATM.cloudWeatherScale;
    ul.uSwirl.value = ATM.cloudSwirl;
    ul.uLatBias.value = ATM.cloudLatBias;

    if (cldHigh) {
      var uh = cldHigh.material.uniforms;
      uh.uTime.value = cldState.t;
      uh.uDrift.value = cldState.high;
      uh.uSunDir.value.copy(sun);
      uh.uDim.value = dim;
      uh.uSeed.value = 9.0;
      uh.uDetail.value = ul.uDetail.value;
      uh.uWeatherScale.value = ATM.cloudWeatherScale * 1.30;
      uh.uSwirl.value = ATM.cloudSwirl * 0.60;
      uh.uLatBias.value = ATM.cloudLatBias;
    }
  }


  /* small values (cloud drift) need more decimals than the 3-dp default */
  function atmFmt(key, v) {
    return (Math.abs(v) < 0.02 && v !== 0) ? v.toFixed(4) : v.toFixed(3);
  }

  function atmLookRow(label, key, min, max, step) {
    var row = document.createElement('label');
    row.style.cssText = 'display:grid;gap:2px;margin:0 0 7px;font:10px/1.3 ui-monospace,monospace;color:#9fb6d4;';
    var head = document.createElement('span');
    head.textContent = label + ' ';
    var val = document.createElement('b');
    val.style.color = '#dce9ff';
    val.textContent = atmFmt(key, ATM[key]);
    head.appendChild(val);
    var inp = document.createElement('input');
    inp.type = 'range';
    inp.min = min; inp.max = max; inp.step = step;
    inp.value = ATM[key];
    inp.style.cssText = 'width:100%;height:12px;accent-color:#4ea8ff;';
    inp.addEventListener('input', function () {
      ATM[key] = parseFloat(inp.value);
      val.textContent = atmFmt(key, ATM[key]);
      atmApplyLook();
      if (key === 'satCount') atmRebuildSats();
    });
    row.appendChild(head);
    row.appendChild(inp);
    atmLookEls[key] = { inp: inp, val: val };
    return row;
  }

  /* count changes rebuild the satellite set (cheap: shared geometry) */
  function atmRebuildSats() {
    if (!satGroup) return;
    for (var i = satGroup.children.length - 1; i >= 0; i--) {
      var c = satGroup.children[i];
      if (c.userData && c.userData.isSatHolder) satGroup.remove(c);
    }
    satList.length = 0;
    var defs = satOrbits();
    var n = Math.max(0, Math.min(defs.length, Math.round(ATM.satCount)));
    for (var k = 0; k < n; k++) {
      var s = satBuildOne(defs[k]);
      s.holder.userData.isSatHolder = true;
      satGroup.add(s.holder);
      satList.push(s);
    }
    for (var j = 0; j < satList.length; j++) {
      var ws = satList[j].wings;
      for (var w = 0; w < ws.length; w++) ws[w].userData.sign = (w % 2 === 0) ? 1 : -1;
    }
  }

  function atmBuildLookPanel() {
    var qs = window.location.search || '';
    if (!/[?&]lookdev=1\b/.test(qs)) return;
    if (!document.body || atmLookEls.box) return;

    var box = document.createElement('div');
    box.style.cssText = [
      'position:fixed', 'right:12px', 'bottom:12px', 'z-index:99999',
      'width:214px', 'padding:10px 11px 8px', 'border-radius:9px',
      'background:rgba(6,12,22,.90)', 'border:1px solid rgba(90,140,210,.34)',
      'backdrop-filter:blur(8px)', 'box-shadow:0 12px 30px rgba(0,0,0,.5)',
      'max-height:78vh', 'overflow:auto'
    ].join(';');

    var title = document.createElement('div');
    title.textContent = 'EARTH LOOK-DEV';
    title.style.cssText = 'font:600 10px/1 ui-monospace,monospace;letter-spacing:.14em;color:#7fb4ee;margin:0 0 8px;';
    box.appendChild(title);

    box.appendChild(atmLookRow('cloud cover', 'cloudCover', 0, 0.8, 0.01));
    box.appendChild(atmLookRow('cloud cover hi', 'cloudCoverHigh', 0, 0.8, 0.01));
    box.appendChild(atmLookRow('cloud density', 'cloudDensity', 0, 1, 0.01));
    box.appendChild(atmLookRow('cloud softness', 'cloudSoftness', 0.02, 0.9, 0.01));
    box.appendChild(atmLookRow('cloud shadow', 'cloudShadow', 0, 1.5, 0.01));
    box.appendChild(atmLookRow('cloud opacity lo', 'cloudOpacityLow', 0, 1, 0.01));
    box.appendChild(atmLookRow('cloud opacity hi', 'cloudOpacityHigh', 0, 1, 0.01));
    box.appendChild(atmLookRow('cloud speed lo', 'cloudSpeedLow', 0, 0.02, 0.0002));
    box.appendChild(atmLookRow('cloud speed hi', 'cloudSpeedHigh', 0, 0.02, 0.0002));
    box.appendChild(atmLookRow('weather mask', 'cloudWeatherScale', 0.4, 4, 0.05));
    box.appendChild(atmLookRow('swirl strength', 'cloudSwirl', 0, 3, 0.05));
    box.appendChild(atmLookRow('latitude bias', 'cloudLatBias', 0, 2, 0.05));
    box.appendChild(atmLookRow('cloud speed', 'cloudSpeed', 0, 4, 0.05));
    box.appendChild(atmLookRow('layer lo on', 'showCloudLow', 0, 1, 1));
    box.appendChild(atmLookRow('layer hi on', 'showCloudHigh', 0, 1, 1));
    box.appendChild(atmLookRow('saturation', 'saturation', 0.3, 1.4, 0.01));
    box.appendChild(atmLookRow('ocean tint', 'oceanTint', 0, 2, 0.01));
    box.appendChild(atmLookRow('land warmth', 'landWarmth', 0, 2, 0.01));
    box.appendChild(atmLookRow('night lights', 'nightLights', 0, 3, 0.01));
    box.appendChild(atmLookRow('specular', 'specular', 0, 3, 0.01));
    box.appendChild(atmLookRow('ocean darkness', 'oceanDarkness', 0, 1, 0.01));
    box.appendChild(atmLookRow('land brightness', 'landBrightness', 0.7, 1.8, 0.01));
    box.appendChild(atmLookRow('land contrast', 'landContrast', 0.8, 1.6, 0.01));
    box.appendChild(atmLookRow('land saturation', 'landSaturation', 0.6, 1.6, 0.01));
    box.appendChild(atmLookRow('shallow width', 'shallowWidth', 0.02, 0.6, 0.01));
    box.appendChild(atmLookRow('coast feather', 'coastFeather', 0, 1, 0.01));
    box.appendChild(atmLookRow('atmos intensity', 'atmosIntensity', 0, 2, 0.01));
    box.appendChild(atmLookRow('atmos thickness', 'atmosThickness', 0.1, 1.6, 0.01));
    box.appendChild(atmLookRow('look exposure', 'lookExposure', 0.6, 1.6, 0.01));
    box.appendChild(atmLookRow('sat count', 'satCount', 0, 6, 1));
    box.appendChild(atmLookRow('sat scale', 'satScale', 0.008, 0.08, 0.001));
    box.appendChild(atmLookRow('sat speed', 'satSpeed', 0, 3, 0.05));

    var copy = document.createElement('button');
    copy.type = 'button';
    copy.textContent = 'copy values';
    copy.style.cssText = [
      'width:100%', 'margin:4px 0 0', 'padding:6px', 'border-radius:6px',
      'border:1px solid rgba(90,140,210,.4)', 'background:rgba(30,70,130,.5)',
      'color:#cfe4ff', 'font:600 10px/1 ui-monospace,monospace', 'cursor:pointer'
    ].join(';');
    copy.addEventListener('click', function () {
      var json = JSON.stringify(window.__earthLook ? window.__earthLook() : ATM, null, 2);
      if (window.console && console.log) console.log('[earthlook]', json);
      copy.textContent = 'copied ✓';
      setTimeout(function () { copy.textContent = 'copy values'; }, 1400);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(json);
      } catch (e) { /* clipboard needs https; console output still works */ }
    });
    box.appendChild(copy);

    document.body.appendChild(box);
    atmLookEls.box = box;
  }

  /* live values, same object the panel drives */
  function atmLookSnapshot() {
    return {
      cloudCover: ATM.cloudCover,
      cloudCoverHigh: ATM.cloudCoverHigh,
      cloudSpeed: ATM.cloudSpeed,
      saturation: ATM.saturation,
      oceanTint: ATM.oceanTint,
      landWarmth: ATM.landWarmth,
      nightLights: ATM.nightLights,
      specular: ATM.specular,
      atmosIntensity: ATM.atmosIntensity,
      atmosThickness: ATM.atmosThickness,
      lookExposure: ATM.lookExposure,
      satCount: ATM.satCount,
      satScale: ATM.satScale,
      satSpeed: ATM.satSpeed,
      oceanDarkness: ATM.oceanDarkness,
      landBrightness: ATM.landBrightness,
      landContrast: ATM.landContrast,
      landSaturation: ATM.landSaturation,
      shallowWidth: ATM.shallowWidth,
      coastFeather: ATM.coastFeather,
      showMask: ATM.showMask,
      cloudDensity: ATM.cloudDensity,
      cloudSoftness: ATM.cloudSoftness,
      cloudShadow: ATM.cloudShadow,
      cloudOpacityLow: ATM.cloudOpacityLow,
      cloudOpacityHigh: ATM.cloudOpacityHigh,
      cloudSpeedLow: ATM.cloudSpeedLow,
      cloudSpeedHigh: ATM.cloudSpeedHigh,
      showCloudLow: ATM.showCloudLow,
      showCloudHigh: ATM.showCloudHigh
    };
  }

  function atmInstallLookDev() {
    window.__earthLook = atmLookSnapshot;
    atmBuildLookPanel();
    /* apply the defaults once uniforms exist */
    atmApplyLook();
    /* ?lookdev=1 only: "M" toggles the raw water mask (black/white) */
    if (/[?&]lookdev=1\b/.test(window.location.search || '')) {
      window.addEventListener('keydown', function (e) {
        if (e.key !== 'm' && e.key !== 'M') return;
        ATM.showMask = ATM.showMask > 0.5 ? 0 : 1;
        if (earthUniforms) earthUniforms.uShowMask.value = ATM.showMask;
        if (window.console && console.log) console.log('[earthlook] showMask', ATM.showMask);
      }, false);
    }
  }
  function init() {
    if (initialized || disposed) return;
    if (!THREE) { console.warn('[Specter] Three.js missing'); return; }
    initialized = true;

    detectQuality();
    reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    var canvas = document.getElementById('earthCanvas');
    if (!canvas) return;

    var host = canvas.parentElement;

    renderer = new THREE.WebGLRenderer({
      canvas: canvas,
      antialias: Q.antarctic,
      alpha: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true
    });
    renderer.setClearColor(0x01020a, 1);
    renderer.setPixelRatio(Q.dpr);
    renderer.autoClear = true;
    if (renderer.outputEncoding !== undefined) renderer.outputEncoding = THREE.sRGBEncoding;
    if (THREE.ACESFilmicToneMapping !== undefined) {
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.10 * ATM.lookExposure;
    }
    canvas.addEventListener('webglcontextlost', onContextLost, false);
    canvas.addEventListener('webglcontextrestored', onContextRestored, false);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(CFG.CAM_FOV, 1, 0.1, 400);
    camera.position.set(0, 0, CFG.CAM_Z);

    sunLight = new THREE.DirectionalLight(0xfff2df, 2.4);
    var sv = getSunVec();
    sunLight.position.set(sv.x * 8, sv.y * 8, sv.z * 8);
    scene.add(sunLight);
    ambientLight = new THREE.AmbientLight(0x274a7a, 0.55);
    scene.add(ambientLight);

    manager = new THREE.LoadingManager();
    manager.onProgress = function (_url, loaded, total) {
      loadProgress = total ? loaded / total : 0;
    };
    manager.onLoad = function () {
      loadProgress = 1;
      ready = true;
      window.dispatchEvent(new CustomEvent('specter:hero-assets'));
    };
    manager.onError = function () { loadProgress = 1; ready = true; };

    buildEarth(host);
    buildStars();
    /* satellites need the renderer (for PMREM) and the scene, both ready here */
    buildSatellites();

    resize();
    todInit();
    atmInstallLookDev();

    // If textures are slow, show something after a beat anyway.
    setTimeout(function () {
      if (!ready) {
        ready = true;
        loadProgress = Math.max(loadProgress, 0.98);
        window.dispatchEvent(new CustomEvent('specter:hero-assets'));
      }
    }, 3600);

    // Re-apply time-of-day art once textures land.
    window.addEventListener('specter:hero-assets', function () { if (tod.target) todApply(); });

    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('orientationchange', resize, { passive: true });
  }

  function onContextLost(e) { e.preventDefault(); }
  function onContextRestored() { if (earthMesh) earthMesh.material.needsUpdate = true; }
  /* ===================== SHADER SNIPPETS =============================== */
  var GLSL_SRGB = [
    'vec3 srgbToLinear(vec3 c){ return pow(max(c, vec3(0.0)), vec3(2.2)); }',
    'vec3 linearToSrgb(vec3 c){ return pow(max(c, vec3(0.0)), vec3(1.0/2.2)); }'
  ].join('\n');

  /* =========================== EARTH =================================== */
  var earthUniforms;
  var atmUniforms;
  var texSlots = {};
  var atmTierActive = -1;        // which ATM_TIERS index actually loaded
  var atmSharpenFn = null;       // set by buildEarth(); see upgradeTextures

  function buildEarth() {
    earthGroup = new THREE.Group();
    earthPivot = new THREE.Group();
    scene.add(earthGroup);
    earthGroup.add(earthPivot);

    // proper axial tilt
    earthGroup.rotation.z = THREE.MathUtils.degToRad(CFG.AXIAL_TILT_DEG);

    /* ---- atm* texture loading: whole-set tiers -------------------------
       Never throws, never logs per-file noise. Five slots report progress
       (day, normal, spec, clouds, lights) so window.__specterLoad keeps the
       same 0..1 range as before. */
    var texLoaded = 0, TEX_TOTAL = 5;
    function markTex() {
      texLoaded = Math.min(TEX_TOTAL, texLoaded + 1);
      loadProgress = texLoaded / TEX_TOTAL;
      if (texLoaded >= TEX_TOTAL) {
        ready = true;
        window.dispatchEvent(new CustomEvent('specter:hero-assets'));
      }
    }

    ATM_ANISO = Q.weak ? Math.min(8, maxAniso()) : Math.min(16, maxAniso());

    function atmTex(isColour) {
      var t = new THREE.Texture();
      t.wrapS = THREE.RepeatWrapping;        // no seam at the date line
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.anisotropy = ATM_ANISO;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = true;
      if (isColour && THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
      return t;
    }

    /* pull a single channel out of an RGB map into its own greyscale canvas
       (used to split the r170 bump/roughness/clouds pack) */
    function atmChannel(img, ch, invert) {
      var w = Math.min(2048, img.width || 2048), h = Math.min(1024, img.height || 1024);
      var cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      var cx = cv.getContext('2d');
      cx.drawImage(img, 0, 0, w, h);
      var d = cx.getImageData(0, 0, w, h).data;
      for (var i = 0; i < d.length; i += 4) {
        var v = d[i + ch];
        if (invert) v = 255 - v;
        d[i] = d[i + 1] = d[i + 2] = v;
      }
      cx.putImageData(cx.getImageData(0, 0, w, h), 0, 0);
      var t = atmTex(ch === 0);
      t.image = cv;
      t.needsUpdate = true;
      return t;
    }

    function atmImage(url, onOk, onFail) {
      var img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = function () { onOk(img); };
      img.onerror = function () { if (onFail) onFail(); };
      /* textures are real files under assets/textures/ (relative to the page);
         a legacy window.__EW_TEX map, if one is ever defined, still wins */
      var emb = window.__EW_TEX;
      if (emb && emb[url]) url = emb[url];
      img.src = url;
      return img;
    }

    /* Procedural last resort so the globe is never bare. */
    function atmProcedural() {
      /* the procedural spec map is white-on-water, so mask mode 1 is exact;
         the colour mask still backs it up */
      if (earthUniforms) {
        earthUniforms.uMaskMode.value = 1;
        earthUniforms.uWaterInvert.value = 0;
        earthUniforms.uHasAux.value = 0;
      }
      applyTex('day', atmLit(proceduralTexture('day', 512, 256), true));
      applyTex('normal', proceduralTexture('normal', 128, 64));
      applyTex('spec', atmLit(proceduralTexture('spec', 128, 64), false));
      applyTex('clouds', atmLit(proceduralTexture('clouds', 512, 256), false));
      applyTex('lights', atmLit(proceduralTexture('lights', 512, 256), true));
    }
    function atmLit(t, isColour) {
      if (isColour && THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
      return t;
    }

    /* Try tier i. The day map gates the tier; the rest load in parallel and
       any straggler simply keeps the procedural placeholder for that slot. */
    /* point the shader's water mask at whichever set is loading:
       0 spec luminance (r128 local), 1 spec red (turban white water),
       2 roughness G inverted (r170 aux), 3 colour-only (three-globe) */
    function atmSetMaskMode(id) {
      if (!earthUniforms) return;
      var mode = 3;
      if (id === 'r170') mode = 2;
      else if (id === 'turban') mode = 1;
      else if (id === 'local') mode = 0;
      earthUniforms.uMaskMode.value = mode;
      earthUniforms.uWaterInvert.value = 0;
    }

    function atmTryTier(i) {
      if (i >= ATM_TIERS.length) { atmProcedural(); return; }
      var t = ATM_TIERS[i];
      atmTierActive = i;
      atmSetMaskMode(t.id);
      atmImage(t.base + t.day, function (dayImg) {
        var day = atmTex(true);
        day.image = dayImg;
        day.needsUpdate = true;
        applyTex('day', day);
        markTex();

        var isR170 = (t.id === 'r170');

        /* aux pack: R bump / G roughness / B clouds */
        if (t.aux) {
          atmImage(t.base + t.aux, function (auxImg) {
            var aux = atmTex(false);
            aux.image = auxImg;
            aux.needsUpdate = true;
            if (earthUniforms) {
              earthUniforms.uAux.value = aux;
              earthUniforms.uHasAux.value = 1;
            }
            /* water mask: roughness is LOW on ocean, our shader wants HIGH */
            applyTex('spec', atmChannel(auxImg, 1, true));
            markTex();
            /* cloud map: the blue channel of the pack */
            applyTex('clouds', atmChannel(auxImg, 2, false));
            markTex();
            /* bump as relief if no dedicated normal map arrives */
            if (!t.normal) applyTex('normal', heightToNormal(atmChannel(auxImg, 0, false).image));
          }, function () { markTex(); markTex(); markTex(); });
        }

        if (t.normal) {
          atmImage(t.base + t.normal, function (img) {
            /* the turban tier ships a height field, not a normal map */
            if (t.normal.indexOf('elev_bump') > -1) {
              try { applyTex('normal', heightToNormal(img)); markTex(); return; } catch (e) { /* fall through */ }
            }
            var n = atmTex(false);
            n.image = img; n.needsUpdate = true;
            applyTex('normal', n);
            markTex();
          }, function () { markTex(); });
        }

        if (t.spec) {
          atmImage(t.base + t.spec, function (img) {
            var s = atmTex(false);
            s.image = img; s.needsUpdate = true;
            /* turban's water_4k is white = water, matching our mask order */
            applyTex('spec', s);
            markTex();
          }, function () { markTex(); });
        }

        if (t.clouds) {
          atmImage(t.base + t.clouds, function (img) {
            var c = atmTex(false);
            c.image = img; c.needsUpdate = true;
            applyTex('clouds', c);
            markTex();
          }, function () { markTex(); });
        } else if (!t.aux) {
          markTex();   // clouds came from nowhere: keep placeholder
        }

        if (t.lights) {
          atmImage(t.base + t.lights, function (img) {
            var l = atmTex(true);
            l.image = img; l.needsUpdate = true;
            applyTex('lights', l);
            markTex();
          }, function () { markTex(); });
        } else {
          /* no night map in this tier: keep the procedural lights, dimmer */
          markTex();
        }
      }, function () { atmTryTier(i + 1); });
    }

    function atmLoadSet() { atmTryTier(0); }

    /* Sharpen the planet after it grows past a viewport tall.
       Re-tries the highest-resolution tier's day map only, and swaps it in
       solely if it loads: a failure leaves the current planet untouched, so
       this can never make the globe worse. */
    function atmSharpen() {
      if (atmTierActive < 0 || atmTierActive >= ATM_TIERS.length - 1) return;
      var t = ATM_TIERS[0];
      if (atmTierActive === 0) return;                 // already the sharpest
      var url = t.base + t.day;
      atmImage(url, function (img) {
        if (!earthUniforms) return;
        var day = atmTex(true);
        day.image = img;
        day.needsUpdate = true;
        applyTex('day', day);
        /* the matching night map makes the city lights equally crisp */
        if (t.lights) {
          atmImage(t.base + t.lights, function (ni) {
            if (!earthUniforms) return;
            var nl = atmTex(true);
            nl.image = ni;
            nl.needsUpdate = true;
            applyTex('lights', nl);
          });
        }
      });
    }
    atmSharpenFn = atmSharpen;

    function applyTex(key, tex) {
      texSlots[key] = tex;
      if (!earthUniforms) return;
      if (key === 'day') earthUniforms.uDay.value = tex;
      else if (key === 'normal') earthUniforms.uNormal.value = tex;
      else if (key === 'spec') earthUniforms.uSpec.value = tex;
      else if (key === 'lights') earthUniforms.uLights.value = tex;
      else if (key === 'clouds') {
        if (earthUniforms) earthUniforms.uCloud.value = tex;
        if (cldLow) {
          cldLow.material.uniforms.uMap.value = tex;
          cldLow.material.uniforms.uHasCloudMap.value = 1;
          cldLow.material.needsUpdate = true;
        }
        if (cldHigh) {
          cldHigh.material.uniforms.uMap.value = tex;
          cldHigh.material.uniforms.uHasCloudMap.value = 1;
          cldHigh.material.needsUpdate = true;
        }
      }
    }

    // Initial placeholder textures so shaders compile immediately.
    var placeholderDay = proceduralTexture('day', 256, 128);
    var placeholderClouds = proceduralTexture('clouds', 256, 128);
    var placeholderNormal = proceduralTexture('normal', 128, 64);
    var placeholderSpec = proceduralTexture('spec', 128, 64);
    var placeholderLights = proceduralTexture('lights', 256, 128);

    earthUniforms = {
      uDay: { value: placeholderDay },
      uNormal: { value: placeholderNormal },
      uSpec: { value: placeholderSpec },
      uLights: { value: placeholderLights },
      uCloud: { value: placeholderClouds },
      /* r170 packs bump(R) / roughness(G) / clouds(B) into one aux map.
         When it is the active tier these flags switch the shader reads over;
         with the older tiers they stay 0 and the separate maps are used. */
      uAux: { value: null },
      uHasAux: { value: 0 },
      uSunDir: { value: getSunVec() },
      uTime: { value: 0 },
      uDim: { value: 0.0 },
      uRelief: { value: CFG.NORMAL_RELIEF },
      uOceanSpec: { value: CFG.OCEAN_SPEC },
      uCity: { value: CFG.CITY_INTENSITY },
      uWarmth: { value: CFG.TERMINATOR_WARMTH },
      uHasNight: { value: 1 },
      uCloudShadow: { value: 0 },
      /* cld*: strength of the soft shadow the cloud shells cast on the
         surface. 0 on low power. Written by atmApplyLook(). */
      uCloudShadowAmt: { value: 0 },
      uCloudShadowOff: { value: 0.019 },
      /* time-of-day driven (written by the tod module) */
      uExposure: { value: 1.0 },
      uSunColor: { value: new THREE.Color(1.0, 0.965, 0.925) },
      uNightLight: { value: 1.0 },
      uAurora: { value: Q.weak ? 0 : 1 },
      uDetail: { value: Q.weak ? 0 : 1 },
      /* ---- look-dev grade uniforms (Part 1, atm* prefix) ---------------- */
      uSaturation: { value: 0.92 },    // 1 = map as shot, <1 calmer
      uOceanTint: { value: 1.0 },      // deepens/pushes the sea toward navy
      uLandWarmth: { value: 1.0 },     // ochre desert / grey tundra balance
      uNightLights: { value: 1.0 },    // city-light gain
      uSpecular: { value: 1.0 },       // ocean glint gain
      /* ---- water-mask + ocean/land grade --------------------------------
         uMaskMode: 0 spec-map luminance, 1 spec-map red, 2 roughness G
         inverted, 3 colour-only. uWaterInvert flips the mask sense.
         Set by applyTex() per tier, so every texture set grades correctly. */
      uMaskMode: { value: 0 },
      uWaterInvert: { value: 0 },
      uShowMask: { value: 0 },
      uOceanDarkness: { value: 0.65 },
      /* sRGB #0a2b4e and #0f4a73, converted to linear: the shader grades
         water in linear space, so these must be linear too. */
      uOceanDeepColor: { value: new THREE.Color(0.00273, 0.02420, 0.07620) },
      uOceanShallowColor: { value: new THREE.Color(0.00480, 0.06700, 0.17140) },
      uShallowWidth: { value: 0.22 },
      uLandBrightness: { value: 1.20 },
      uLandContrast: { value: 1.10 },
      uLandSaturation: { value: 1.10 },
      uCoastFeather: { value: 0.55 }
    };

    // Kick off real loads (they report into the loader).
    atmLoadSet();

    var earthMat = new THREE.ShaderMaterial({
      uniforms: earthUniforms,
      vertexShader: [
        'varying vec2 vUv;',
        'varying vec3 vNormalW;',
        'varying vec3 vPosW;',
        'varying vec3 vEast;',
        'varying vec3 vNorth;',
        'varying vec3 vObj;',
        'void main(){',
        '  vUv = uv;',
        /* object-space position: all surface noise is sampled from this,
           never from vUv, so there is no pinching at the poles and no seam
           where the equirectangular map wraps. */
        '  vObj = normalize(position);',
        /* Tangent frame of the equirectangular map, built in OBJECT space so
           the globe's axial roll never skews the relief. For r128
           SphereGeometry: +u runs east, +v (texture up) runs north. */
        '  vec3 n0 = normalize(normal);',
        '  vec3 e0 = normalize(cross(vec3(0.0,1.0,0.0), n0) + vec3(0.0,0.0,1e-5));',
        '  vec3 no0 = normalize(cross(n0, e0));',
        '  mat3 nm3 = mat3(modelMatrix);',
        '  vEast = normalize(nm3 * e0);',
        '  vNorth = normalize(nm3 * no0);',
        '  vNormalW = normalize(nm3 * n0);',
        '  vec4 wp = modelMatrix * vec4(position,1.0);',
        '  vPosW = wp.xyz;',
        '  gl_Position = projectionMatrix * viewMatrix * wp;',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D uDay;',
        'uniform sampler2D uNormal;',
        'uniform sampler2D uSpec;',
        'uniform sampler2D uLights;',
        'uniform sampler2D uCloud;',
        'uniform sampler2D uAux;',
        'uniform float uHasAux;',
        'uniform vec3 uSunDir;',
        'uniform float uTime;',
        'uniform float uDim;',
        'uniform float uRelief;',
        'uniform float uOceanSpec;',
        'uniform float uCity;',
        'uniform float uWarmth;',
        'uniform float uHasNight;',
        'uniform float uCloudShadow;',
        'uniform float uCloudShadowAmt;',
        'uniform float uCloudShadowOff;',
        'uniform float uExposure;',
        'uniform vec3 uSunColor;',
        'uniform float uNightLight;',
        'uniform float uAurora;',
        'uniform float uDetail;',
        'uniform float uSaturation;',
        'uniform float uOceanTint;',
        'uniform float uLandWarmth;',
        'uniform float uNightLights;',
        'uniform float uSpecular;',
        'uniform float uMaskMode;',
        'uniform float uWaterInvert;',
        'uniform float uShowMask;',
        'uniform float uOceanDarkness;',
        'uniform vec3 uOceanDeepColor;',
        'uniform vec3 uOceanShallowColor;',
        'uniform float uShallowWidth;',
        'uniform float uLandBrightness;',
        'uniform float uLandContrast;',
        'uniform float uLandSaturation;',
        'uniform float uCoastFeather;',
        'varying vec2 vUv;',
        'varying vec3 vNormalW;',
        'varying vec3 vPosW;',
        'varying vec3 vEast;',
        'varying vec3 vNorth;',
        'varying vec3 vObj;',
        GLSL_SRGB,

        /* ---------------- NOISE: 3D, object-space, seam-free ---------------
           Nothing here samples vUv, so the poles never pinch and the date
           line never seams. h3/fbm3 are integer-ish hash value noise. */
        'float h31(vec3 p){ p = fract(p * 0.3183099 + vec3(0.1,0.2,0.3));',
        '  p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }',
        'float vn3(vec3 p){ vec3 i=floor(p); vec3 f=fract(p); f=f*f*(3.0-2.0*f);',
        '  float a=h31(i+vec3(0.0,0.0,0.0)), b=h31(i+vec3(1.0,0.0,0.0)),',
        '        c=h31(i+vec3(0.0,1.0,0.0)), d=h31(i+vec3(1.0,1.0,0.0)),',
        '        e=h31(i+vec3(0.0,0.0,1.0)), g=h31(i+vec3(1.0,0.0,1.0)),',
        '        h=h31(i+vec3(0.0,1.0,1.0)), k=h31(i+vec3(1.0,1.0,1.0));',
        '  return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y),',
        '             mix(mix(e,g,f.x),mix(h,k,f.x),f.y), f.z); }',
        'float fbm3(vec3 p){ float s=0.0, amp=0.5;',
        '  for(int i=0;i<4;i++){ s+=vn3(p)*amp; p*=2.02; amp*=0.5; } return s; }',
        /* 2D helpers kept for the relief/urban reads that live on the map grid */
        'float hash21(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }',
        'float vin(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);',
        '  float a=hash21(i), b=hash21(i+vec2(1.0,0.0)), c=hash21(i+vec2(0.0,1.0)), d=hash21(i+vec2(1.0,1.0));',
        '  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }',
        'float fbm2(vec2 p){ float s=0.0, amp=0.5;',
        '  for(int i=0;i<4;i++){ s+=vin(p)*amp; p*=2.03; amp*=0.5; } return s; }',
        'float D_GGX(float nh, float a){ float a2=a*a; float d=nh*nh*(a2-1.0)+1.0; return a2/(3.14159*d*d+1e-5); }',
        'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }',

        /* ================= WATER MASK =====================================
           Returns 0 = land, 1 = deep water. Three inputs, blended:
             1. the active texture set's own mask (uMaskMode)
             2. a colour-only safety mask from dayMap (catches lakes/inland
                seas that a coarse mask misses, and covers sets with no mask)
             3. a widened tap so coastlines feather instead of stair-stepping
           Ice is always forced back to land so caps never grade as ocean. */
        'float atmMaskTap(vec2 uv){',
        '  if (uMaskMode < 0.5) {',
        /* 0: spec map luminance — r128 set has bright oceans, dark land */
        '    vec3 s = texture2D(uSpec, uv).rgb;',
        '    return dot(s, vec3(0.2126, 0.7152, 0.0722));',
        '  } else if (uMaskMode < 1.5) {',
        /* 1: spec map red — water_4k style (water white) */
        '    return texture2D(uSpec, uv).r;',
        '  } else if (uMaskMode < 2.5) {',
        /* 2: roughness G inverted — r170 pack (ocean smooth => low G) */
        '    return 1.0 - texture2D(uAux, uv).g;',
        '  }',
        /* 3: no usable mask; the colour mask carries it entirely */
        '  return 0.5;',
        '}',

        /* colour-only water likelihood: blue-dominant, dark, low local
           saturation variance. Works with no mask at all. */
        'float atmColourWater(vec3 c){',
        '  float mx = max(max(c.r, c.g), c.b);',
        '  float mn = min(min(c.r, c.g), c.b);',
        '  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));',
        '  float blueDom = (c.b - max(c.r, c.g));',       // >0 when blue leads
        '  float sat = (mx - mn) / max(mx, 1e-4);',
        '  float a = smoothstep(0.02, 0.16, blueDom);',     // clearly blue
        '  a *= smoothstep(0.34, 0.10, lum);',              // water is darker
        '  a *= smoothstep(0.72, 0.30, sat);',              // not neon
        '  return clamp(a, 0.0, 1.0);',
        '}',

        'float atmWaterMask(vec2 uv, vec3 dayC, float ice){',
        /* single tap on lowPower; 5-tap feather otherwise (still only the
           mask texture, so no extra map fetches) */
        '  float hasTex = step(uMaskMode, 2.5);',
        '  float m = 0.0;',
        '  if (hasTex > 0.5) {',
        '    if (uDetail > 0.5) {',
        '      float e = 0.0016 * uCoastFeather + 0.0004;',
        '      m  = atmMaskTap(uv) * 0.36;',
        '      m += atmMaskTap(uv + vec2( e, 0.0)) * 0.16;',
        '      m += atmMaskTap(uv + vec2(-e, 0.0)) * 0.16;',
        '      m += atmMaskTap(uv + vec2(0.0,  e)) * 0.16;',
        '      m += atmMaskTap(uv + vec2(0.0, -e)) * 0.16;',
        '    } else {',
        '      m = atmMaskTap(uv);',
        '    }',
        '    if (uWaterInvert > 0.5) m = 1.0 - m;',
        /* widen the transition so coastlines are smooth, no halo */
        '    m = smoothstep(0.26, 0.34 + 0.22 * (1.0 - uCoastFeather), m);',
        '  }',
        /* colour safety net: never let a blue lake read as land, and with no
           usable mask at all (mode 3) it carries the whole decision */
        '  float cw = atmColourWater(dayC);',
        '  m = max(m, cw * (hasTex > 0.5 ? 0.92 : 1.0));',
        /* ice wins: caps and sheets stay land-white */
        '  m *= 1.0 - ice;',
        '  return clamp(m, 0.0, 1.0);',
        '}',

        /* land grade: brighter, S-curve contrast, lifted shadows, richer
           but controlled saturation. Clamped so ACES never blows out. */
        'vec3 atmGradeLand(vec3 c){',
        '  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
        /* lift shadows a touch, then gentle contrast around mid grey */
        '  c = mix(vec3(l), c, uLandSaturation);',
        '  l = dot(c, vec3(0.2126, 0.7152, 0.0722));',
        '  float s = smoothstep(0.02, 0.98, l);',           // smooth S-curve
        '  s = mix(l, s, clamp(uLandContrast - 0.6, 0.0, 0.9));',
        '  c *= (s + 1e-4) / max(l, 1e-4);',
        '  c *= uLandBrightness;',
        '  c += vec3(0.012) * (1.0 - smoothstep(0.0, 0.25, l));',  // shadow lift
        '  return clamp(c, vec3(0.0), vec3(0.90));',
        '}',

        /* ocean grade: deep navy with a narrow teal shallow band near the
           coast, modulated by the map's own variation so it is not flat. */
        'vec3 atmGradeOcean(vec3 src, float mask, float shallowT){',
        '  float vary = dot(src, vec3(0.2126, 0.7152, 0.0722));',
        '  vary = mix(0.72, 1.06, clamp(vary * 1.6, 0.0, 1.0));',
        '  vec3 deep = uOceanDeepColor * vary;',
        '  vec3 shallow = uOceanShallowColor * vary;',
        /* shallow only in a narrow ring just inside the coastline.
           shallowT peaks where the mask is low but non-zero, i.e. right at
           the land edge; uShallowWidth widens that ring. */
        '  float band = smoothstep(0.10, 0.80, shallowT);',
        '  vec3 sea = mix(deep, shallow, band);',
        /* uOceanTint is the older look-dev knob; neutral at 1.0, and above
           it pushes the sea deeper/bluer so both sliders stay live */
        '  sea *= mix(vec3(1.0), vec3(0.82, 0.94, 1.18), clamp((uOceanTint - 1.0) * 0.5, 0.0, 1.0));',
        /* uOceanDarkness darkens monotonically toward the deep colour and
           never reaches black (0 => brighter, 1 => deepest) */
        '  sea *= mix(1.35, 0.62, clamp(uOceanDarkness, 0.0, 1.0));',
        '  return sea;',
        '}',

        'void main(){',
        '  vec3 Nbase = normalize(vNormalW);',
        '  vec3 V = normalize(cameraPosition - vPosW);',
        '  vec3 L = normalize(uSunDir);',
        '  vec3 O = normalize(vObj);',
        '  vec3 east  = normalize(vEast);',
        '  vec3 north = normalize(vNorth);',
        '  float ndlBase = dot(Nbase, L);',
        '  float ndv0 = max(dot(Nbase, V), 0.0);',

        /* ---------- masks from the maps (aux tier packs them in RGB) ------- */
        '  vec3 aux = uHasAux > 0.5 ? texture2D(uAux, vUv).rgb : vec3(0.5);',
        '  vec3 dayTex = texture2D(uDay, vUv).rgb;',
        '  float cloudRaw = uHasAux > 0.5 ? aux.b : 0.0;',
        /* ice before the mask: caps must never grade as ocean. Object-space
           latitude, so the real poles are used even when the globe is tilted. */
        '  float iceCore = smoothstep(0.86, 0.99, abs(O.y));',
        /* robust water mask: texture-set aware + colour safety + feather */
        '  float water = atmWaterMask(vUv, dayTex, iceCore);',
        '  float land = 1.0 - water;',
        /* mask debug (M key with ?lookdev=1) */
        '  if (uShowMask > 0.5) {',
        '    gl_FragColor = vec4(vec3(water), 1.0);',
        '    return;',
        '  }',

        /* ---------- relief + micro detail (no tiling, no poles) ------------ */
        '  vec3 nm = texture2D(uNormal, vUv).xyz * 2.0 - 1.0;',
        '  float termMask = smoothstep(-0.34, 0.02, ndlBase) * (1.0 - smoothstep(0.02, 0.55, ndlBase));',
        '  float reliefAmt = uRelief * (0.20 + termMask * 1.35) * (0.35 + 0.65 * land);',
        '  vec3 N = Nbase + (east * nm.x + north * nm.y) * reliefAmt;',
        /* fine rock/ice grain from 3D noise: sharp up close, invisible far */
        '  if (uDetail > 0.5) {',
        '    float g0 = fbm3(O * 300.0);',
        '    float gx = fbm3(O * 300.0 + east * 0.02);',
        '    float gy = fbm3(O * 300.0 + north * 0.02);',
        '    N += (east * (gx - g0) + north * (gy - g0)) * reliefAmt * 8.0;',
        '  }',
        '  N = normalize(N);',
        '  float ndl = dot(N, L);',

        /* ---------- albedo: ocean deep blue, land bright and clear --------- */
        '  vec3 albedo = srgbToLinear(dayTex);',
        '  float luma = dot(albedo, vec3(0.2126, 0.7152, 0.0722));',
        '  albedo = mix(vec3(luma), albedo, uSaturation);',

        /* --- water: graded in LINEAR space, then mixed in by the mask --- */
        /* shallowT: 1 right at the coast, falling to 0 in open water.
           water itself is a smooth mask, so this is a cheap distance proxy:
           uShallowWidth sets how far the shelf band reaches out. */
        '  float shallowT = smoothstep(0.02, 0.30, water) * (1.0 - smoothstep(uShallowWidth, max(uShallowWidth + 0.05, 0.9), water));',
        '  vec3 sea = atmGradeOcean(albedo, water, shallowT);',
        /* keep the map's own current structure, very subtle and 3D-seamless */
        '  sea *= 0.94 + 0.12 * fbm3(O * 9.0 + vec3(uTime * 0.004));',
        /* inland water and lakes are water; ice cores were excluded upstream */
        '  albedo = mix(albedo, sea, water);',

        /* --- land: brighter, contrastier, richer, never clipped ---------- */
        '  vec3 landCol = atmGradeLand(albedo);',
        /* mild warm/cool split so deserts read ochre and tundra grey-brown */
        '  float landL = dot(landCol, vec3(0.2126, 0.7152, 0.0722));',
        '  float dry = smoothstep(0.30, 0.64, landL) * clamp(uLandWarmth, 0.0, 1.0);',
        '  vec3 warm = landCol * vec3(1.08, 1.01, 0.88);',
        '  vec3 cool = landCol * vec3(0.94, 0.99, 1.04);',
        '  landCol = mix(cool, warm, dry);',
        /* fine object-space grain: kills the blurry look up close on land */
        '  if (uDetail > 0.5) {',
        '    float g = fbm3(O * 220.0);',
        '    landCol *= 0.94 + 0.12 * g;',
        '  }',
        '  albedo = mix(albedo, landCol, land);',

        '  float cloudMapA = texture2D(uCloud, vUv).r * 0.5 + cloudRaw * 0.5;',

        /* ---------- polar ice --------------------------------------------- */
        /* Caps are tilted out of frame; any sliver reads as clean cold ice,
           never as ocean and never as a blown-out white band. */
        '  float ice = iceCore + smoothstep(0.80, 0.96, abs(O.y)) * (1.0 - iceCore);',
        '  vec3 iceCol = vec3(0.80, 0.86, 0.92) * uLandBrightness * 0.92;',
        '  albedo = mix(albedo, iceCol, ice * 0.85);',

        /* ---------- cloud shadow on the surface (offset along the sun) ----- */
        /* cld*: sample the SAME procedural field the cloud shells use, nudged
           along the sun, so the shadow tracks the actual clouds instead of a
           separate map. Very gentle, lit side only, zero on low power. */
        '  vec3 Lt = L - Nbase * ndlBase;',
        '  vec2 sunDirT = normalize(vec2(dot(Lt, east), dot(Lt, north)) + vec2(0.0001));',
        '  float cloudAt = texture2D(uCloud, vUv + sunDirT * 0.012).r * 0.5 + cloudRaw * 0.5;',
        '  vec3 cldP = O * 3.1 + L * (uCloudShadowOff * 2.1);',
        '  float cldDen = smoothstep(0.44, 0.90, fbm3(cldP));',
        '  cldDen = max(cldDen, smoothstep(0.24, 0.80, cloudAt) * 0.65);',
        '  float cldEdge = smoothstep(0.34, 0.96, cldDen);',
        '  float cldLit = smoothstep(-0.06, 0.32, ndlBase);',
        '  float cloudShadow = 1.0 - cldEdge * min(uCloudShadowAmt, 0.30) * cldLit;',

        /* ---------- lighting: soft, physical-ish sun ----------------------- */
        '  float diff = max(ndl, 0.0);',
        '  float soft = smoothstep(-0.18, 0.28, ndl);',
        '  diff = mix(diff, soft * 0.80, 0.40);',
        '  vec3 col = albedo * diff * uSunColor * cloudShadow * 1.55;',
        /* thin warm twilight band hugging the terminator */
        '  float band = exp(-pow((ndlBase - 0.01) / 0.10, 2.0));',
        '  col += albedo * vec3(1.00, 0.40, 0.16) * band * 0.30 * uWarmth;',

        /* ---------- ocean specular: GGX + Fresnel + glitter streak --------- */
        '  vec3 H = normalize(L + V);',
        '  float ndv = max(dot(Nbase, V), 0.0);',
        '  float wave = fbm2(vUv * vec2(760.0, 520.0) + vec2(uTime * 0.016, -uTime * 0.010));',
        '  float rough = 0.10 + 0.09 * wave;',
        '  vec3 Hw = normalize(H + (east + north) * (wave - 0.5) * 0.09);',
        '  float nhw = max(dot(N, Hw), 0.0);',
        '  float ggx = D_GGX(nhw, rough) * 0.20;',
        '  float glint = pow(nhw, 1200.0) * 3.4;',
        '  float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);',
        '  float specAmt = (ggx + glint) * (0.30 + fres * 1.60);',
        '  float day = smoothstep(-0.06, 0.20, ndlBase);',
        '  col += uSunColor * specAmt * water * day * uOceanSpec * uSpecular * 2.4;',
        '  col += vec3(0.28, 0.44, 0.76) * fres * water * day * 0.09;',

        /* ---------- city lights: dark side only, clustered, warm ---------- */
        '  if (uHasNight > 0.5) {',
        '    vec3 lightsTex = srgbToLinear(texture2D(uLights, vUv).rgb);',
        '    float lLum = dot(lightsTex, vec3(0.299, 0.587, 0.114));',
        '    float pop = smoothstep(0.010, 0.20, lLum);',
        '    float core = smoothstep(0.05, 0.40, lLum);',
        '    float nearPop = smoothstep(0.02, 0.22, dot(texture2D(uLights, vUv + vec2(0.0036, 0.0024)).rgb, vec3(0.299,0.587,0.114)));',
        '    float settled = (pop * (0.60 + 0.40 * core) + nearPop * 0.24);',
        /* cluster the glow further with 3D noise so it reads as towns, not dust */
        '    settled *= 0.55 + 0.65 * fbm3(O * 42.0);',
        '    settled *= land * (1.0 - smoothstep(0.60, 0.86, abs(Nbase.y)));',
        '    vec3 warmCore = vec3(1.00, 0.68, 0.34);',
        '    vec3 coolEdge = vec3(0.86, 0.90, 1.00);',
        '    vec3 tint = mix(coolEdge, warmCore, smoothstep(0.06, 0.58, lLum));',
        '    float shimmer = 0.94 + 0.06 * sin(uTime * 0.8 + floor(vUv.x * 240.0) * 1.7);',
        '    float dark = 1.0 - smoothstep(-0.24, 0.10, ndlBase);',
        '    col += tint * lightsTex * settled * uCity * uNightLights * dark * shimmer * 1.15;',
        '    col += tint * settled * dark * uCity * uNightLights * 0.014;',
        '    float lane = vin(vUv * vec2(1400.0, 820.0) + vec2(uTime * 0.009, uTime * 0.004));',
        '    float traffic = pow(smoothstep(0.90, 0.99, lane), 4.0) * smoothstep(0.28, 0.80, settled) * land;',
        '    col += vec3(1.0, 0.88, 0.66) * traffic * dark * uCity * uNightLights * 0.32;',
        '  }',

        /* ---------- night side: earthshine so it is never pure black ------ */
        '  float night = 1.0 - smoothstep(-0.10, 0.14, ndlBase);',
        '  col += albedo * vec3(0.012, 0.020, 0.042) * (0.40 + 0.60 * night) * (1.0 - water * 0.35);',
        '  if (uAurora > 0.001) {',
        '    float polar = smoothstep(0.78, 0.99, abs(Nbase.y));',
        '    float curtain = 0.5 + 0.5 * sin(vUv.x * 52.0 + uTime * 0.30 + vUv.y * 9.0);',
        '    col += mix(vec3(0.14, 0.80, 0.52), vec3(0.32, 0.52, 1.0), curtain)',
        '         * polar * curtain * night * 0.045 * uAurora;',
        '  }',

        /* ---------- limb: darkening + thin blue haze ---------------------- */
        '  float rim = pow(1.0 - clamp(ndv0, 0.0, 1.0), 3.0);',
        '  col *= 1.0 - rim * 0.14;',
        '  float dayBase = smoothstep(-0.10, 0.22, ndlBase);',
        '  col = mix(col, col * vec3(0.66, 0.82, 1.20) + vec3(0.008, 0.024, 0.070), rim * dayBase * 0.50);',
        '  col += vec3(0.10, 0.28, 0.72) * rim * dayBase * 0.050;',

        /* ---------- grade ------------------------------------------------- */
        '  col *= uExposure;',
        '  col *= (1.0 - uDim * 0.55);',
        '  col = aces(col);',
        '  col = linearToSrgb(col);',
        '  gl_FragColor = vec4(col, 1.0);',
        '}'
      ].join('\n')
    });

    // higher tessellation: the hero globe is framed large, so the silhouette
    // and the cloud layer both need smooth edges up close
    // high tessellation: the hero globe is framed large and cropped, so the
    // silhouette and the cloud shells both need smooth edges up close
    var sphereSeg = Q.weak ? 144 : 256;
    earthMesh = new THREE.Mesh(new THREE.SphereGeometry(CFG.EARTH_RADIUS, sphereSeg, Math.round(sphereSeg * 0.72)), earthMat);
    earthMesh.rotation.y = Math.PI * 0.72; // start with Africa/Europe toward the camera
    earthPivot.add(earthMesh);

    /* ------------------------------ CLOUDS ------------------------------
       cld* — two custom ShaderMaterial shells inside earthPivot so they
       inherit the planet's position, scale and tilt (and get lensed).
       Delete if present: makeCloudLayer / clouds / clouds2 / clouds3
       (MeshPhongMaterial alphaTest spheres) and the aura / auraOuter
       additive sprites — this module replaces them. */
    var CLD_VS = [
      'varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vObj;',
      'void main(){',
      '  vUv = uv; vObj = normalize(position);',
      '  vN = normalize(mat3(modelMatrix) * normal);',
      '  vec4 wp = modelMatrix * vec4(position, 1.0); vP = wp.xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}'
    ].join('\n');

    var CLD_FS = [
      'precision highp float;',
      'uniform sampler2D uMap;',
      'uniform float uHasCloudMap;',
      'uniform vec3 uSunDir;',
      'uniform vec3 uCloudTint;',
      'uniform float uCloudBright;',
      'uniform float uTime;',
      'uniform float uCover;',
      'uniform float uDensity;',
      'uniform float uSoftness;',
      'uniform float uOpacity;',
      'uniform float uDrift;',
      'uniform float uShear;',
      'uniform float uMorph;',
      'uniform float uSeed;',
      'uniform float uDim;',
      'uniform float uDetail;',
      'uniform float uCloudShadow;',
      /* cld* realism controls (weather mask scale / swirl / latitude bias) */
      'uniform float uWeatherScale;',
      'uniform float uSwirl;',
      'uniform float uLatBias;',
      'uniform float uCirrus;',
      'varying vec2 vUv; varying vec3 vN; varying vec3 vP; varying vec3 vObj;',
      GLSL_SRGB,
      /* 3D value noise on the OBJECT-SPACE direction: continuous everywhere,
         so no date-line seam and no pole pinch. */
      'float h31(vec3 p){ p = fract(p * 0.3183099 + vec3(0.11, 0.27, 0.43));',
      '  p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }',
      'float vn3(vec3 p){ vec3 i = floor(p); vec3 f = fract(p); f = f * f * (3.0 - 2.0 * f);',
      '  float a = h31(i), b = h31(i + vec3(1.0, 0.0, 0.0)),',
      '        c = h31(i + vec3(0.0, 1.0, 0.0)), d = h31(i + vec3(1.0, 1.0, 0.0)),',
      '        e = h31(i + vec3(0.0, 0.0, 1.0)), g = h31(i + vec3(1.0, 0.0, 1.0)),',
      '        h = h31(i + vec3(0.0, 1.0, 1.0)), k = h31(i + vec3(1.0, 1.0, 1.0));',
      '  return mix(mix(mix(a, b, f.x), mix(c, d, f.x), f.y),',
      '             mix(mix(e, g, f.x), mix(h, k, f.x), f.y), f.z); }',
      /* octave count from uDetail so the horizon globe stays crisp and the
         small hero globe does not pay for detail it cannot show */
      'float cfbm(vec3 p, int oct){ float s = 0.0, amp = 0.5;',
      '  for (int i = 0; i < 6; i++) { if (i >= oct) break; s += vn3(p) * amp; p *= 2.04; amp *= 0.5; }',
      '  return s; }',
      /* rotate about the polar axis so the noise field turns with the map */
      'vec3 rotY(vec3 p, float a){ float c = cos(a), s = sin(a);',
      '  return vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z); }',
      /* one cyclone: warp the sample around a vortex centre, strength falls
         off with angular distance. Gives a few spiral weather systems. */
      'vec3 cyclone(vec3 p, vec3 c, float str, float rad){',
      '  float d = distance(p, c);',
      '  float w = str * exp(-d * d / (rad * rad));',
      '  vec3 axis = normalize(cross(p, vec3(0.0, 1.0, 0.0)) + vec3(1e-4));',
      '  return rotY(p, w) * (1.0 + 0.0 * dot(p, axis)); }',
      'void main(){',
      '  vec3 O = normalize(vObj);',
      '  float latAbs = abs(O.y);',
      /* ---- 1. latitude-differential drift --------------------------------
         jets carry the mid-latitudes faster than the tropics; each band also
         gets its own slow jitter so the belts never move in lockstep */
      '  float jet = 1.0 + uShear * smoothstep(0.04, 0.88, latAbs) * 1.30;',
      '  float jit = sin(O.y * 9.0 + uTime * 0.031) * 0.0032',
      '            + sin(O.y * 23.0 - uTime * 0.017) * 0.0016;',
      '  float shearA = uDrift * jet + jit;',
      '  vec3 Od = rotY(O, shearA);',
      /* uSeed shifts the whole noise lattice, so the two shells sample
         genuinely different weather instead of the same pattern twice */
      '  vec3 Os = Od + vec3(uSeed * 0.731, uSeed * 0.417, uSeed * 0.963);',
      /* ---- 2. two organised systems, one per hemisphere ------------------
         gentle rotation: a few degrees a minute, not a spinning sticker */
      '  vec3 p1 = normalize(vec3(0.62, 0.44, -0.70));',
      '  vec3 p2 = normalize(vec3(-0.58, -0.50, 0.78));',
      '  float spin = uTime * 0.0035 * uSwirl;',
      '  vec3 qs = cyclone(Os, p1, (1.55 + spin), 0.36);',
      '  qs = cyclone(qs, p2, -(1.30 + spin * 0.85), 0.31);',
      '  float d1 = distance(Os, p1);',
      '  float d2 = distance(Os, p2);',
      '  float systems = clamp(exp(-d1 * d1 / 0.055) + exp(-d2 * d2 / 0.070), 0.0, 1.0);',
      /* high shell: stretch the sample along the latitude circles so the
         field reads as thin east-west cirrus streaks */
      '  vec3 qb = mix(qs, vec3(qs.x * 0.52, qs.y * 1.85, qs.z * 0.52), uCirrus);',
      /* ---- 3. domain-warped ridged / billowy field ----------------------- */
      /* slow 4th-dimension evolution: shapes grow, thin and dissolve */
      '  float evo = uTime * 0.0075;',
      '  vec3 wq = vec3(cfbm(qb * 2.1 + vec3(0.0, 0.0, evo), 3),',
      '                 cfbm(qb * 2.1 + vec3(4.7, 1.9, evo * 1.13), 3),',
      '                 cfbm(qb * 2.1 + vec3(2.3, 7.1, evo * 0.87), 3));',
      '  vec3 q = qb * 3.05 + (wq - 0.5) * 2.5 * uMorph;',
      '  int oct = uDetail > 0.5 ? 4 : 2;',
      '  float base = cfbm(q, oct);',
      /* ridged octave gives the billowy, cauliflower cores */
      '  float ridge = 1.0 - abs(cfbm(q * 1.85 + 1.7, oct) * 2.0 - 1.0);',
      '  float f = mix(base, ridge, 0.36);',
      /* extra detail only where the field is already breaking up */
      '  if (uDetail > 0.5) {',
      '    float fine = cfbm(q * 8.5 + vec3(0.0, evo * 1.7, 0.0), 2);',
      '    f += (fine - 0.5) * 0.14 * smoothstep(0.30, 0.70, f);',
      '  }',
      '  float clus = cfbm(q * 5.3 + vec3(0.0, evo * 1.05, 0.0), 2);',
      '  f = clamp(f * 0.84 + clus * 0.16, 0.0, 1.0);',
      /* ---- 4. low-frequency weather mask ---------------------------------
         large clear regions and large organised regions; the embedded map is
         only a subtle guide on top of it */
      '  float wx = cfbm(Os * uWeatherScale + vec3(11.3, 2.7, 0.0), 2);',
      '  float wy = cfbm(Os * uWeatherScale + vec3(-3.1, 8.9, 5.5), 2);',
      '  float weather = clamp(wx * 0.62 + wy * 0.38, 0.0, 1.0);',
      /* ---- 5. latitude coverage profile ----------------------------------
         patchy ITCZ near the equator, clear subtropics at about 15-30 deg,
         storm belts in the mid-latitudes, thin polar cover */
      '  float itcz = exp(-pow((O.y - 0.03) / 0.19, 2.0)) * 0.80;',
      '  float belts = exp(-pow((latAbs - 0.60) / 0.26, 2.0)) * 1.00;',
      '  float polar = smoothstep(0.74, 1.0, latAbs) * 0.40;',
      '  float latCut = max(max(itcz, belts), polar);',
      '  float subtrop = smoothstep(0.24, 0.33, latAbs) * (1.0 - smoothstep(0.40, 0.52, latAbs));',
      '  latCut *= 1.0 - subtrop * 0.90;',
      '  latCut = clamp(latCut * (0.45 + uLatBias * 0.75), 0.0, 1.0);',
      /* ---- 6. coverage ---------------------------------------------------- */
      '  float mapA = 0.5;',
      '  if (uHasCloudMap > 0.5) {',
      '    vec2 uvD = vec2(vUv.x + shearA * 0.15915494, vUv.y);',
      '    mapA = texture2D(uMap, uvD).r;',
      '  }',
      '  float guide = (uHasCloudMap > 0.5) ? (mapA - 0.5) : 0.0;',
      '  float drive = (f * 0.75 + 0.30) * latCut * (0.36 + 0.85 * weather);',
      '  drive = max(drive, systems * latCut * (0.52 + 0.48 * f));',
      '  float field = clamp(drive + guide * 0.18 * latCut, 0.0, 1.0);',
      /* threshold: large areas stay at exactly zero, edges stay wispy */
      '  float thr = 0.70 - clamp(uCover, 0.0, 1.0) * 0.95;',
      '  float a = smoothstep(thr, thr + max(uSoftness, 0.02) * 1.60, field);',
      '  a *= smoothstep(0.04, 0.16, latCut);',
      '  if (a < 0.004) discard;',
      /* ---- 7. lighting: sun-locked, never a flat white sticker ----------- */
      '  vec3 N = normalize(vN);',
      '  vec3 V = normalize(cameraPosition - vP);',
      '  float ndl = dot(N, uSunDir);',
      '  float day = smoothstep(-0.16, 0.24, ndl);',
      /* fake thickness: sample the field toward the sun => core self-shadow */
      '  float thick = cfbm(q + uSunDir * 0.34, 3);',
      '  float puff = smoothstep(0.24, 0.74, thick);',
      '  a *= 0.66 + 0.40 * puff;',
      '  a *= mix(1.0, 0.74, uCirrus);',
      '  float wrap = clamp((ndl + 0.30) / 1.30, 0.0, 1.0);',
      '  vec3 litCol = vec3(1.0, 0.995, 0.985);',
      '  vec3 shadeCol = vec3(0.34, 0.42, 0.56);',
      '  vec3 col = mix(shadeCol, litCol, wrap * wrap);',
      '  col *= 0.82 + 0.30 * puff;',
      /* warm tint through the terminator */
      '  float warm = exp(-pow((ndl - 0.03) / 0.16, 2.0));',
      '  col += vec3(1.02, 0.48, 0.26) * warm * 0.30;',
      /* forward scatter: silver rim when the sun is behind the cloud */
      '  float fwd = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 5.0);',
      '  col += vec3(0.94, 0.97, 1.00) * fwd * day * (0.26 + 0.20 * uCirrus);',
      /* limb: thin edges pick up a pale forward-scattered glow */
      '  float limb = pow(clamp(1.0 - dot(N, V), 0.0, 1.0), 3.0);',
      '  col += vec3(0.70, 0.80, 1.00) * limb * day * 0.12;',
      /* night side: a faint blue earthshine only, never a white glow */
      '  float night = 1.0 - day;',
      '  col = mix(col, vec3(0.018, 0.030, 0.055), night * 0.90);',
      '  col *= uCloudTint * uCloudBright * (1.0 - uDim * 0.55);',
      /* never clip under ACES */
      '  col = min(col, vec3(0.92));',
      '  float alpha = clamp(a * uDensity * uOpacity, 0.0, 0.98);',
      '  alpha *= 0.06 + 0.94 * day;',
      '  gl_FragColor = vec4(linearToSrgb(col), alpha);',
      '}'
    ].join('\n');

    function cldMakeShell(radius, opts) {
      var mat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: placeholderClouds },
          uHasCloudMap: { value: 0 },
          uSunDir: { value: getSunVec() },
          uCloudTint: { value: new THREE.Color(1.0, 1.0, 1.0) },
          uCloudBright: { value: 1.0 },
          uTime: { value: 0 },
          uCover: { value: opts.cover },
          uDensity: { value: opts.density },
          uSoftness: { value: opts.softness },
          uOpacity: { value: opts.opacity },
          uDrift: { value: 0 },
          uShear: { value: opts.shear },
          uMorph: { value: opts.morph },
          uSeed: { value: opts.seed },
          uDim: { value: 0.0 },
          uDetail: { value: Q.weak ? 0 : 1 },
          uCloudShadow: { value: 0 },
          /* cld* realism controls, per shell */
          uWeatherScale: { value: opts.weatherScale || 1.35 },
          uSwirl: { value: 1.0 },
          uLatBias: { value: 1.0 },
          uCirrus: { value: opts.cirrus || 0 }
        },
        vertexShader: CLD_VS,
        fragmentShader: CLD_FS,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: THREE.FrontSide,
        /* normal alpha blending: clouds occlude, they do not add light */
        blending: THREE.NormalBlending
      });
      var seg = Q.weak ? 128 : 224;
      var m = new THREE.Mesh(new THREE.SphereGeometry(radius, seg, Math.round(seg * 0.72)), mat);
      m.renderOrder = 2;          // above the globe, below atmShell (3)
      m.frustumCulled = false;
      m.userData.isCloud = true;
      m.userData.speed = opts.speed;
      earthPivot.add(m);
      return m;
    }

    cldLow = cldMakeShell(1.012, {
      cover: ATM.cloudCover, density: ATM.cloudDensity,
      softness: ATM.cloudSoftness, opacity: ATM.cloudOpacityLow,
      shear: 0.35, morph: 1.0, seed: 0.0, speed: ATM.cloudSpeedLow,
      weatherScale: ATM.cloudWeatherScale, cirrus: 0
    });
    /* single layer on low power: cirrus costs fill rate we do not have */
    cldHigh = Q.weak ? null : cldMakeShell(1.028, {
      cover: ATM.cloudCoverHigh, density: ATM.cloudDensity * 0.70,
      softness: ATM.cloudSoftness * 1.5, opacity: ATM.cloudOpacityHigh,
      shear: -0.45, morph: 1.25, seed: 9.0, speed: ATM.cloudSpeedHigh,
      weatherScale: ATM.cloudWeatherScale * 1.30, cirrus: 1
    });
    cldLow.userData.drift = 0;
    if (cldHigh) cldHigh.userData.drift = 0;

    /* legacy aliases: the tod writes and the earth-shader cloud shadow read
       these names, so keep them pointing at the new shells */
    cloudMesh = cldLow;
    cloudMesh2 = cldHigh;
    /* clouds removed entirely */
    if (cldLow) cldLow.visible = false;
    if (cldHigh) cldHigh.visible = false;

    /* --------------------------- ATMOSPHERE ----------------------------- */
    /* atmShell: single-scattering Rayleigh + Mie haze on a BackSide sphere.
       Sun-facing limb glows blue-white, the terminator picks up an orange
       sunset fringe, the night side fades to nothing. */
    atmUniforms = {
      uSunDir: { value: getSunVec() },
      uIntensity: { value: 0.95 },     // overall strength (tod animates)
      uThickness: { value: 0.55 },     // shell optical depth: thinner = crisper
      uRayleigh: { value: 0.85 },      // blue scattering amount
      uMie: { value: 0.22 },           // haze / forward scatter
      uSunset: { value: 0.90 },        // warm fringe at the terminator
      uFalloff: { value: 7.5 },        // limb tightness (higher = thinner band)
      uBoost: { value: 0.0 },          // scroll-era thickening (kept)
      uSunColor: { value: new THREE.Color(1.0, 0.96, 0.92) }
    };

    var atmMat = new THREE.ShaderMaterial({
      uniforms: atmUniforms,
      vertexShader: [
        'varying vec3 vN; varying vec3 vP;',
        'void main(){ vN = normalize(mat3(modelMatrix)*normal); vec4 wp = modelMatrix*vec4(position,1.0); vP = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform vec3 uSunDir; uniform float uIntensity; uniform float uRayleigh;',
        'uniform float uMie; uniform float uSunset; uniform float uFalloff; uniform float uBoost;',
        'uniform float uThickness;',
        'uniform vec3 uSunColor;',
        'varying vec3 vN; varying vec3 vP;',
        GLSL_SRGB,
        'void main(){',
        '  vec3 N = normalize(vN);',
        '  vec3 V = normalize(cameraPosition - vP);',
        '  vec3 L = normalize(uSunDir);',
        '  float ndv = clamp(dot(N, -V), 0.0, 1.0);',   // BackSide: N points inward
        '  float ndl = dot(N, L);',
        /* optical depth: a thin shell hugging the limb. uThickness widens the
           band, uFalloff sharpens its outer edge. */
        '  float shell = pow(1.0 - ndv, uFalloff);',
        '  float depth = shell * (0.55 + 0.85 * uThickness);',
        /* sun elevation on this patch drives day/warm/night weighting */
        '  float sunUp = smoothstep(-0.26, 0.34, ndl);',
        '  float dusk = exp(-pow((ndl - 0.015) / 0.14, 2.0));',
        /* ---- Rayleigh: blue, forward-scattered toward the sun */
        '  float mu = clamp(dot(-V, L), 0.0, 1.0);',
        '  float phaseR = 0.62 * (1.0 + mu * mu);',
        '  vec3 rayleigh = vec3(0.22, 0.47, 1.00) * phaseR * uRayleigh;',
        /* ---- Mie: pale haze, tight forward lobe near the sun */
        '  float phaseM = pow(mu, 10.0);',
        '  vec3 mie = vec3(0.66, 0.80, 1.00) * (0.10 + phaseM * 1.10) * uMie;',
        /* ---- sunset fringe: warm orange hugging the terminator only */
        '  vec3 sunset = vec3(1.00, 0.40, 0.13) * dusk * uSunset;',
        /* thin blue->white->orange horizon ramp, like an ISS photo */
        '  vec3 col = mix(vec3(0.06, 0.17, 0.46), rayleigh + mie, sunUp);',
        '  col = mix(col, vec3(0.80, 0.90, 1.00), pow(shell, 2.0) * sunUp * 0.34);',
        '  col += sunset * (0.45 + 0.55 * shell);',
        '  col *= uSunColor;',
        /* ---- alpha: crisp day limb, nothing at night */
        '  float a = shell * (0.02 + 0.90 * sunUp) * uIntensity;',
        '  a += shell * dusk * 0.22 * uIntensity;',
        '  a += shell * uBoost;',
        '  a *= smoothstep(0.0, 0.22, ndv);',   // keep the disc face clean
        '  a = clamp(a, 0.0, 0.92);',
        '  gl_FragColor = vec4(linearToSrgb(col), a);',
        '}'
      ].join('\n'),
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false
    });

    atmShell = new THREE.Mesh(new THREE.SphereGeometry(CFG.ATMOS_RADIUS, Q.weak ? 48 : 96, Q.weak ? 32 : 64), atmMat);
    atmShell.renderOrder = 3;
    earthPivot.add(atmShell);
    atmosMesh = atmShell; // legacy alias for the travel/resize code

    /* ------------------------- SUN GLOW SPRITE -------------------------- */
    /* Sits far out along SUN_DIR so it reads as glare at the frame edge
       rather than a halo hugging the globe. Lives in `scene` so the
       black-hole lens distorts it. */
    var gc = document.createElement('canvas');
    gc.width = gc.height = 128;
    var gx = gc.getContext('2d');
    var grd = gx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0.0, 'rgba(255,244,224,0.95)');
    grd.addColorStop(0.18, 'rgba(255,214,164,0.42)');
    grd.addColorStop(0.46, 'rgba(255,158,96,0.14)');
    grd.addColorStop(1.0, 'rgba(255,120,64,0)');
    gx.fillStyle = grd;
    gx.fillRect(0, 0, 128, 128);
    var glowTex = new THREE.CanvasTexture(gc);
    if (THREE.sRGBEncoding !== undefined) glowTex.encoding = THREE.sRGBEncoding;
    var glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
      depthTest: true,      // let the globe occlude it: no veil over the limb
      opacity: CFG.SUN_GLOW_OPACITY
    });
    sunGlow = new THREE.Sprite(glowMat);
    var sv2 = getSunVec();
    sunGlow.position.copy(sv2).multiplyScalar(26);
    sunGlow.scale.setScalar(CFG.SUN_GLOW_SCALE);
    sunGlow.renderOrder = 0;
    scene.add(sunGlow);

    earthPivot.userData.cloudMat = cldLow ? cldLow.material : null;
    earthPivot.userData.atmosMat = atmMat;
  }

  /* ============================ STARS ================================== */
  function buildStars() {
    var count = Q.stars;
    var geo = new THREE.BufferGeometry();
    var pos = new Float32Array(count * 3);
    var col = new Float32Array(count * 3);
    var size = new Float32Array(count);
    var phase = new Float32Array(count);

    var palette = [
      [0.78, 0.86, 1.0],   // pale blue
      [1.0, 1.0, 1.0],
      [1.0, 0.9, 0.78],    // faint warm
      [0.72, 0.82, 1.0]
    ];

    for (var i = 0; i < count; i++) {
      // Even shell distribution
      var u = Math.random() * 2 - 1;
      var th = Math.random() * Math.PI * 2;
      // far shell: distant, sparse, never crowding the globe
      var r = 58 + Math.random() * 46;
      var s = Math.sqrt(1 - u * u);
      pos[i * 3] = Math.cos(th) * s * r;
      pos[i * 3 + 1] = u * r * 0.9;
      pos[i * 3 + 2] = Math.sin(th) * s * r - 20;
      var p = palette[(Math.random() * palette.length) | 0];
      var bright = 0.45 + Math.random() * 0.55;
      col[i * 3] = p[0] * bright;
      col[i * 3 + 1] = p[1] * bright;
      col[i * 3 + 2] = p[2] * bright;
      size[i] = 2.2 + Math.random() * 3.4;
      phase[i] = Math.random() * Math.PI * 2;
    }

    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));

    var mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uDpr: { value: Q.dpr }, uBright: { value: 1 } },
      vertexShader: [
        'attribute vec3 aColor; attribute float aSize; attribute float aPhase;',
        'uniform float uTime; uniform float uDpr;',
        'varying vec3 vColor; varying float vTwinkle;',
        'void main(){',
        '  vColor = aColor;',
        '  vTwinkle = 0.55 + 0.45 * sin(uTime * 0.7 + aPhase);',
        '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = max(1.6, aSize * uDpr * (46.0 / max(-mv.z, 0.1)) * 0.95);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'uniform float uBright;',
        'varying vec3 vColor; varying float vTwinkle;',
        'void main(){',
        '  vec2 c = gl_PointCoord - 0.5;',
        '  float d = length(c);',
        '  if (d > 0.5) discard;',
        '  float core = smoothstep(0.5, 0.0, d);',
        '  float glow = pow(core, 2.2);',
        '  gl_FragColor = vec4(vColor * (0.55 + 0.75 * vTwinkle) * uBright, glow * (0.28 + 0.72 * vTwinkle) * uBright);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });

    stars = new THREE.Points(geo, mat);
    stars.frustumCulled = false;
    stars.renderOrder = 0;
    scene.add(stars);

    /* A handful of hero stars with glow + faint diffraction cross */
    var heroGeo = new THREE.BufferGeometry();
    var hp = [], hs = [], hph = [];
    for (var k = 0; k < CFG.HERO_STAR_COUNT; k++) {
      var hu = Math.random() * 1.4 - 1.0; // avoid dead centre behind Earth
      var hth = Math.random() * Math.PI * 2;
      var hr = 34 + Math.random() * 12;
      var hh = Math.sqrt(1 - hu * hu);
      hp.push(Math.cos(hth) * hh * hr, hu * hr * 0.85, Math.sin(hth) * hh * hr - 10);
      hs.push(7 + Math.random() * 6);
      hph.push(Math.random() * 6.28);
    }
    heroGeo.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
    heroGeo.setAttribute('aSize', new THREE.Float32BufferAttribute(hs, 1));
    heroGeo.setAttribute('aPhase', new THREE.Float32BufferAttribute(hph, 1));

    var heroMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uDpr: { value: Q.dpr } },
      vertexShader: [
        'attribute float aSize; attribute float aPhase;',
        'uniform float uTime; uniform float uDpr;',
        'varying float vPulse;',
        'void main(){',
        '  vec4 mv = modelViewMatrix * vec4(position,1.0);',
        '  gl_Position = projectionMatrix * mv;',
        '  gl_PointSize = aSize * uDpr * (46.0 / max(-mv.z,0.1)) * 0.32;',
        '  vPulse = 0.82 + 0.18 * sin(uTime * 0.45 + aPhase);',
        '}'
      ].join('\n'),
      fragmentShader: [
        'precision highp float;',
        'varying float vPulse;',
        GLSL_SRGB,
        'void main(){',
        '  vec2 p = gl_PointCoord - 0.5;',
        '  float d = length(p);',
        '  float core = smoothstep(0.14, 0.0, d);',
        '  float halo = pow(smoothstep(0.5, 0.0, d), 2.6) * 0.55;',
        '  float cross1 = exp(-abs(p.y) * 60.0) * smoothstep(0.5, 0.0, abs(p.x)) * 0.16;',
        '  float cross2 = exp(-abs(p.x) * 60.0) * smoothstep(0.5, 0.0, abs(p.y)) * 0.16;',
        '  float a = (core + halo + cross1 + cross2) * vPulse;',
        '  vec3 c = mix(vec3(0.82, 0.90, 1.0), vec3(1.0, 0.96, 0.90), core);',
        '  gl_FragColor = vec4(linearToSrgb(c), a);',
        '}'
      ].join('\n'),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending
    });
    heroStars = new THREE.Points(heroGeo, heroMat);
    heroStars.frustumCulled = false;
    heroStars.renderOrder = 1;
    scene.add(heroStars);
  }
  /* ============================ RESIZE ================================= */
  function resize() {
    if (!renderer) return;
    var canvas = renderer.domElement;
    var host = canvas.parentElement || document.body;
    var w = Math.max(1, host.clientWidth || window.innerWidth);
    var h = Math.max(1, host.clientHeight || window.innerHeight);
    renderSize.w = w; renderSize.h = h;

    isMobileView = w <= 900;
    camera.aspect = w / h;
    // Mobile: pull the camera back a touch and re-frame.
    camera.fov = CFG.CAM_FOV;
    camera.updateProjectionMatrix();

    var pr = Math.min(window.devicePixelRatio || 1, Q.dpr);
    Q.dpr = pr;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);

    if (stars) stars.material.uniforms.uDpr.value = pr;
    if (heroStars) heroStars.material.uniforms.uDpr.value = pr;

    layoutEarth();
    applyCamera(Math.min(1, Math.max(0, scrollP)));
    /* re-sync orbits to the new framing; updateSatellites() runs next frame */
    satFadeIn = Math.max(satFadeIn, 0.001);
  }

  /* ====================== EARTH TRAVEL (hero -> horizon) =============== */
  /* The globe leaves the hero, crosses the viewport and settles as a huge
     planet horizon filling the bottom of the manifesto. All framing is
     solved here so a resize can rebuild both endpoints exactly. */

  // Arc geometry, in viewport terms. Tune these two numbers by eye.
  var HORIZON_APEX = 0.74;    // arc apex, fraction of viewport height up from the bottom
  var HORIZON_RADIUS = 1.10;  // arc chord at the bottom edge, in viewport widths

  /* ---- page-travel mode ----------------------------------------------
     Past the manifesto the globe stops being a hero object and becomes the
     planet behind the whole page: position, size, spin and latitude tilt
     are driven by earth-share.js. Targets are in viewport fractions, so the
     framing survives any resize. Keep the same one renderer. */
  var pg = {
    on: false,
    fx: 0, fy: 0, fr: 0.5,   // target: x/y as a fraction of the half-view, radius as a fraction of height
    spin: 0, tilt: 0,        // target spin (radians) and latitude tilt (radians)
    camZ: 0                  // eased camera distance target
  };

  /* called every frame by earth-share.js; null hands the globe back */
  function setPage(v) {
    if (!v) {
      if (pg.on) { pg.on = false; }
      return;
    }
    pg.on = true;
    pg.fx = v.x;
    pg.fy = v.y;
    pg.fr = v.scale;
    pg.spin = v.spin;
    pg.tilt = v.tilt;
  }

  var trv = {
    p: 0,                     // scroll progress 0..1 (driven by app.js)
    ready: false,
    // targets written by applyTravel(), eased by the render loop
    pos: null,
    scale: 0.5,
    spin: 0,
    spinTarget: 0,
    // solved endpoints
    heroX: 0, heroY: 0, heroScale: 0.5,
    hzY: 0, hzScale: 1,
    prevP: 0
  };

  var pitchCur = null;      // eased globe pitch, so mode hand-offs never snap
  function trvLerp(a, b, t) { return a + (b - a) * t; }
  function trvClamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function trvEaseInOut(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function trvEaseOut(t) { return 1 - Math.pow(1 - t, 3); }
  function trvSmooth(a, b, x) {
    var t = trvClamp01((x - a) / (b - a));
    return t * t * (3 - 2 * t);
  }

  /* Solve the sphere that produces the required arc: a chord of
     HORIZON_RADIUS viewport widths at the bottom edge, apex at
     HORIZON_APEX of the viewport height. Perspective is accounted for
     with the exact sphere-silhouette relation r = R*d/sqrt(d^2-R^2). */
  function trvSolveHorizon() {
    var w = renderSize.w, h = renderSize.h;
    var aspect = w / Math.max(h, 1);
    var d = CFG.CAM_Z;
    var visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(CFG.CAM_FOV * 0.5));
    var visW = visH * aspect;

    // phones: keep a touch more air above the limb for the copy
    var apex = isMobileView ? 0.78 : HORIZON_APEX;
    var span = isMobileView ? 1.18 : HORIZON_RADIUS;

    var halfChord = span * visW * 0.5;
    var apexUp = apex * visH;                 // measured up from the bottom edge
    var rWorld = (halfChord * halfChord + apexUp * apexUp) / (2 * apexUp);

    var R = (rWorld * d) / Math.sqrt(d * d + rWorld * rWorld);
    R = Math.min(R, d * 0.94);
    var apexY = -visH * 0.5 + apexUp;
    trv.hzScale = R;
    trv.hzY = apexY - rWorld;
  }

  /* Hero endpoint: a large partial globe, cropped by the frame edge so the
     read is "clouds over an ocean", never a complete ball. Sizes are
     derived from the visible plane so they hold at any aspect. */
  function trvSolveHero() {
    var w = renderSize.w, h = renderSize.h;
    var aspect = w / Math.max(h, 1);
    var d = CFG.CAM_Z;
    var visH = 2 * d * Math.tan(THREE.MathUtils.degToRad(CFG.CAM_FOV * 0.5));
    var visW = visH * aspect;

    if (isMobileView) {
      trv.heroScale = visH * (aspect < 0.62 ? 0.50 : 0.46);
      trv.heroX = 0;
      trv.heroY = -visH * (aspect < 0.62 ? 0.36 : 0.30);
    } else {
      trv.heroScale = visH * (aspect < 1.35 ? 0.56 : 0.62);
      trv.heroX = visW * (aspect < 1.35 ? 0.16 : 0.17);
      trv.heroY = -visH * 0.04;
    }
  }

  // Earth framing. Rebuilds both endpoints, then applies current progress.
  function layoutEarth() {
    if (!earthGroup) return;
    if (!trv.pos) trv.pos = new THREE.Vector3();
    trvSolveHero();
    trvSolveHorizon();
    trv.ready = true;
    applyTravel(trv.p, true);
  }

  /* Writes the eased interpolation targets for a given progress. */
  function applyTravel(p, immediate) {
    if (!earthGroup || !trv.ready) return;
    p = trvClamp01(p || 0);

    // phase weights: drift/grow, then sink into the horizon
    var growT = trvEaseOut(p);                       // scale + x-drift
    var sinkT = trvSmooth(0.30, 1.0, p);             // settle into the limb
    var sinkE = sinkT * sinkT * (3 - 2 * sinkT);     // softer landing

    var x = trvLerp(trv.heroX, 0, growT);
    // slight lift before the sink, so it reads as leaving the page
    var lift = Math.sin(Math.PI * trvClamp01(p / 0.75) * 0.75) * 0.22 * (1 - sinkE);
    var y = trvLerp(trv.heroY, trv.hzY, sinkE) + (isMobileView ? 0 : lift);
    var sc = trvLerp(trv.heroScale, trv.hzScale, growT);

    // cinematic spin: turns during travel, decelerating into the settle
    var spun = trvEaseInOut(p) * (isMobileView ? 0.34 : 0.46);

    trv.pos.set(x, y, 0);
    trv.scale = sc;
    trv.spinTarget = spun;

    if (immediate) {
      earthGroup.position.copy(trv.pos);
      earthGroup.scale.setScalar(trv.scale);
      trv.prevP = p;
    }
  }

  // Kept for the hero's own scroll trigger (dim/limb), framing is now travel.
  function applyCamera(p) {
    if (!camera) return;
    var tp = trv.p;
    var dolly = isMobileView ? 0.16 : 0.30;
    camera.position.z = CFG.CAM_Z - dolly * trvEaseInOut(tp);
    camera.position.x = 0;
    camera.position.y = 0;
    camera.lookAt(0, 0, 0);
  }
  /* ============================= RENDER ================================ */
  function render(dt) {
    if (!renderer || disposed) return;
    var step = Math.min(dt || 0.016, 0.05);
    if (!reduced) elapsedAbs += step;

    var t = reduced ? 0 : elapsedAbs;

    // ---- Travel: ease the globe toward the solved targets
    if (earthGroup && trv.ready && trv.pos) {
      if (pg.on) {
        /* Page-travel mode: one planet behind the whole page.
           earth-share.js already damps x/y/scale in world units (it solves
           them from viewport fractions), so those are applied directly here
           — easing them a second time would only add lag. Spin is eased
           because the scroll-delta term is authored per frame. */
        earthGroup.position.x = pg.fx;
        earthGroup.position.y = pg.fy;
        earthGroup.scale.setScalar(Math.max(0.05, pg.fr));

        if (earthPivot) {
          earthPivot.rotation.y += (pg.spin - earthPivot.rotation.y) * Math.min(1, step * 5.0);
        }
        /* pin the camera: the fraction-to-world solve assumes CAM_Z exactly,
           and the hero dolly would otherwise shift the planet's size */
        /* eased (not snapped): the hero leaves the camera dollied in, and a
           hard reset to CAM_Z at the hand-off read as a sudden size jump */
        if (camera && camera.position.z !== CFG.CAM_Z) {
          var dzP = CFG.CAM_Z - camera.position.z;
          camera.position.z = Math.abs(dzP) < 0.002 ? CFG.CAM_Z : camera.position.z + dzP * Math.min(1, step * 5.0);
          camera.position.x = 0;
          camera.position.y = 0;
          camera.lookAt(0, 0, 0);
        }
        pg.curTilt = pg.tilt;
      } else {
        var k = (trv.p >= 0.999) ? Math.min(1, step * 2.2) : Math.min(1, step * 9.0);
        earthGroup.position.x += (trv.pos.x - earthGroup.position.x) * k;
        earthGroup.position.y += (trv.pos.y - earthGroup.position.y) * k;
        var cs = earthGroup.scale.x + (trv.scale - earthGroup.scale.x) * k;
        earthGroup.scale.setScalar(cs);
        /* leaving page mode (scrolling back up): ease the camera back to the
           hero's dolly so the way up is as smooth as the way down */
        if (camera) {
          var dollyB = isMobileView ? 0.16 : 0.30;
          var dzH = (CFG.CAM_Z - dollyB * trvEaseInOut(trv.p)) - camera.position.z;
          if (Math.abs(dzH) > 0.0005) {
            camera.position.z += dzH * Math.min(1, step * 5.0);
            camera.lookAt(0, 0, 0);
          }
        }
      }
    }
    if (earthPivot && !pg.on) {
      var sk = Math.min(1, step * 6.0);
      trv.spin += (trv.spinTarget - trv.spin) * sk;
      earthPivot.rotation.y = trv.spin;
    }

    // ---- Earth spin: fixed to the true orientation, tiny ambient sway only
    if (earthMesh && !reduced && tod.target) {
      // ±2.5° sway layered as an offset, never fighting the rest orientation
      var sway = Math.sin(t * 0.085) * 2.5 * TOD_DEG;
      tod.offsetQuat.setFromEuler(new THREE.Euler(0, sway * (1 - 0.6 * trvSmooth(0.6, 1.0, trv.p)), 0, 'XYZ'));
      todSyncMesh();
    } else if (earthMesh) {
      todSyncMesh();
    }
    // ---- time-of-day drives every light in the scene
    if (tod.target) {
      // the globe pitches into the horizon, so re-derive the sun from the
      // current orientation before applying it
      if (trv.p > 0.4) todRefreshSun();
      todLerpAll(step);
      if (elapsedAbs - tod.lastTick > 0.25) {
        tod.lastTick = elapsedAbs;
        todApply();
        if (tod.hud && elapsedAbs - (tod.hud._t || 0) > 1) { tod.hud._t = elapsedAbs; todUpdateHud(); }
      }
    }
    /* cld*: one call drives both shells (time, sun, drift, morph, shadow).
       render() already returns early when the scene is paused or hidden. */
    cldUpdate(step, t);

    // ---- Idle float + sway, faded out as the globe settles
    if (earthPivot) {
      var floatAmt = reduced ? 0 : (1 - trvSmooth(0.05, 0.85, trv.p));
      var bob = 0, swayX = 0, swayZ = 0;
      if (!reduced) {
        bob = Math.sin((t / CFG.BOB_PERIOD) * Math.PI * 2) * CFG.BOB_AMP * floatAmt;
        swayZ = Math.sin((t / CFG.SWAY_PERIOD) * Math.PI * 2) * THREE.MathUtils.degToRad(CFG.SWAY_AMP) * floatAmt;
        swayX = Math.sin((t / (CFG.SWAY_PERIOD * 1.37)) * Math.PI * 2) * THREE.MathUtils.degToRad(CFG.SWAY_AMP * 0.4) * floatAmt;
      }
      // Horizon pitch: tip the polar cap out of frame so the visible limb
      // shows continents instead of ice. Applied at ALL times (hero included)
      // so the ice-covered regions are never on screen. In page-travel mode
      // the pitch is replaced by the scroll-driven latitude tilt.
      var pitch = THREE.MathUtils.degToRad(CFG.HORIZON_PITCH_DEG);
      if (pg.on) {
        pitch = THREE.MathUtils.degToRad(-18) + (pg.curTilt || 0);
      }
      /* ease the pitch so switching between hero and page mode (either way)
         glides instead of snapping */
      if (pitchCur === null || reduced) pitchCur = pitch;
      pitchCur += (pitch - pitchCur) * Math.min(1, step * 4.0);
      pitch = pitchCur;
      earthPivot.position.y = pg.on ? 0 : bob;
      earthPivot.rotation.z = swayZ;
      earthPivot.rotation.x = swayX + pitch;
    }

    // ---- Uniforms
    if (earthUniforms) {
      earthUniforms.uTime.value = t;
      /* page-travel mode: the planet is seen through thin windows, so it
         must read at full brightness, never dimmed by the hero ramp */
      if (pg.on) earthUniforms.uDim.value = 0;
      else earthUniforms.uDim.value = trv.p < 0.5 ? trv.p * 0.5 : (1 - trv.p) * 1.2;
    }
    if (atmosMesh) {
      // atmosphere thickens as the planet fills the frame
      var am = atmosMesh.material.uniforms;
      if (am.uBoost) am.uBoost.value = trv.p * 0.10;
      if (am.uPower) am.uPower.value = 1.0 + trv.p * 0.55;
    }

    if (stars) stars.material.uniforms.uTime.value = t;
    if (heroStars) {
      heroStars.material.uniforms.uTime.value = t;
      heroStars.material.opacity = (1 - trvSmooth(0.55, 1.0, trv.p)) * todStars;
    }

    if (sunGlow) sunGlow.material.opacity = CFG.SUN_GLOW_OPACITY * (1 - trv.p * 0.75) * todGlow;

    /* satellites ride after the earthGroup transforms are applied and
       before the final render, so they match the globe exactly */
    if (satReady) updateSatellites(step, t);

    // Render straight to screen.
    renderer.setRenderTarget(null);
    renderer.clear();
    renderer.render(scene, camera);
  }

  /* ======================== TIME OF DAY (tod) ===========================
     Real local clock drives the lighting. Location comes from the timezone
     (no permission prompt); optional refine via navigator.geolocation only
     on an explicit click.
     Delete any earlier atm/tod/trv/HORIZON_ variants before applying.
     SphereGeometry UV convention used here (three r128):
       u = (lon + 180) / 360, v = (90 - lat) / 180
       local dir = ( -cos(phi)*cos(lat), sin(lat), sin(phi)*cos(lat) )
       with phi = (lon + 180) in radians. lon 0 => +X, lon 90 => -Z.
     ===================================================================== */

  var TOD_DEG = Math.PI / 180;

  /* timezone -> [lat, lon] for common zones (approximate city centre) */
  var TOD_ZONES = {
    'Asia/Kolkata': [12.3, 76.6], 'Asia/Calcutta': [12.3, 76.6],
    'Asia/Dubai': [25.2, 55.3], 'Asia/Karachi': [24.9, 67.0],
    'Asia/Kathmandu': [27.7, 85.3], 'Asia/Dhaka': [23.8, 90.4],
    'Asia/Colombo': [6.9, 79.9], 'Asia/Singapore': [1.35, 103.8],
    'Asia/Tokyo': [35.7, 139.7], 'Asia/Shanghai': [31.2, 121.5],
    'Asia/Hong_Kong': [22.3, 114.2], 'Asia/Seoul': [37.6, 127.0],
    'Asia/Jakarta': [-6.2, 106.8], 'Asia/Manila': [14.6, 121.0],
    'Asia/Bangkok': [13.8, 100.5], 'Asia/Riyadh': [24.7, 46.7],
    'Asia/Tehran': [35.7, 51.4], 'Asia/Jerusalem': [31.8, 35.2],
    'Europe/London': [51.5, -0.13], 'Europe/Dublin': [53.3, -6.3],
    'Europe/Paris': [48.9, 2.35], 'Europe/Berlin': [52.5, 13.4],
    'Europe/Madrid': [40.4, -3.7], 'Europe/Rome': [41.9, 12.5],
    'Europe/Amsterdam': [52.4, 4.9], 'Europe/Lisbon': [38.7, -9.1],
    'Europe/Stockholm': [59.3, 18.1], 'Europe/Warsaw': [52.2, 21.0],
    'Europe/Moscow': [55.8, 37.6], 'Europe/Istanbul': [41.0, 29.0],
    'Europe/Kyiv': [50.4, 30.5], 'Europe/Athens': [38.0, 23.7],
    'Africa/Lagos': [6.5, 3.4], 'Africa/Nairobi': [-1.3, 36.8],
    'Africa/Johannesburg': [-26.2, 28.0], 'Africa/Cairo': [30.0, 31.2],
    'Africa/Casablanca': [33.6, -7.6], 'Africa/Accra': [5.6, -0.2],
    'America/New_York': [40.7, -74.0], 'America/Chicago': [41.9, -87.6],
    'America/Denver': [39.7, -105.0], 'America/Los_Angeles': [34.1, -118.2],
    'America/Toronto': [43.7, -79.4], 'America/Vancouver': [49.3, -123.1],
    'America/Mexico_City': [19.4, -99.1], 'America/Bogota': [4.7, -74.1],
    'America/Lima': [-12.0, -77.0], 'America/Santiago': [-33.4, -70.7],
    'America/Sao_Paulo': [-23.5, -46.6], 'America/Argentina/Buenos_Aires': [-34.6, -58.4],
    'Australia/Sydney': [-33.9, 151.2], 'Australia/Melbourne': [-37.8, 145.0],
    'Australia/Perth': [-31.9, 115.9], 'Australia/Brisbane': [-27.5, 153.0],
    'Pacific/Auckland': [-36.9, 174.8], 'America/Phoenix': [33.4, -112.1],
    'America/Anchorage': [61.2, -149.9], 'America/Halifax': [44.6, -63.6]
  };

  var tod = {
    live: true,
    fixedDate: null,
    lat: 20,
    lon: 0,
    lonSource: 'tz',
    elev: 0,           // solar elevation at the visitor, degrees
    phase: 'day',
    sunLocal: new THREE.Vector3(0, 0, 1),   // subsolar dir, Earth-local
    sunWorld: new THREE.Vector3(0, 0, 1),   // subsolar dir, world space
    restQuat: new THREE.Quaternion(),
    offsetQuat: new THREE.Quaternion(),
    target: null,       // lerp target params
    cur: null,          // smoothed params applied to the scene
    lastCompute: 0,
    lastTick: 0,
    hud: null,
    slider: null
  };

  /* ---------------- astronomy (NOAA low-precision formulas) ------------ */
  function todDaysSinceJ2000(d) {
    return (d.getTime() / 86400000) - 10957.5; // 2000-01-01T12:00Z
  }

  /* returns {decl, eot} decl in degrees, eot minutes */
  function todSolar(d) {
    var n = todDaysSinceJ2000(d);
    var L = (280.460 + 0.9856474 * n) % 360;      // mean longitude
    var g = ((357.528 + 0.9856003 * n) % 360) * TOD_DEG; // mean anomaly
    var lambda = (L + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * TOD_DEG;
    var eps = (23.439 - 0.0000004 * n) * TOD_DEG;
    var decl = Math.asin(Math.sin(eps) * Math.sin(lambda)) / TOD_DEG;
    var alpha = Math.atan2(Math.cos(eps) * Math.sin(lambda), Math.cos(lambda)) / TOD_DEG;
    var eot = L - alpha;
    while (eot > 180) eot -= 360;
    while (eot < -180) eot += 360;
    return { decl: decl, eot: eot };
  }

  /* subsolar latitude/longitude for a UTC instant */
  function todSubsolar(d) {
    var s = todSolar(d);
    var utcH = d.getUTCHours() + d.getUTCMinutes() / 60 + d.getUTCSeconds() / 3600;
    var lon = -15 * (utcH - 12 + s.eot / 60);
    while (lon > 180) lon -= 360;
    while (lon < -180) lon += 360;
    return { lat: s.decl, lon: lon };
  }

  /* Earth-local unit vector for a lat/lon (SphereGeometry convention) */
  function todDir(lat, lon, out) {
    var phi = (lon + 180) * TOD_DEG;
    var cl = Math.cos(lat * TOD_DEG);
    out = out || new THREE.Vector3();
    out.set(-Math.cos(phi) * cl, Math.sin(lat * TOD_DEG), Math.sin(phi) * cl);
    return out.normalize();
  }

  /* visitor location without a permission prompt */
  function todLocate() {
    var tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch (e) { tz = ''; }
    var zone = TOD_ZONES[tz];
    if (zone) {
      tod.lat = zone[0]; tod.lon = zone[1]; tod.lonSource = 'tz:' + tz;
    } else {
      /* longitude from the timezone offset, latitude guessed from hemisphere */
      var off = -new Date().getTimezoneOffset() / 60;
      tod.lon = Math.max(-180, Math.min(180, off * 15));
      tod.lat = 20;
      tod.lonSource = 'offset';
    }
  }

  function todNow() {
    return tod.fixedDate ? new Date(tod.fixedDate.getTime()) : new Date();
  }

  /* ---------------- phase -> look parameters -------------------------- */
  function todSmooth(a, b, x) {
    var t = (x - a) / (b - a);
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return t * t * (3 - 2 * t);
  }

  function todParams(elev, nightDeep) {
    var e = elev;
    var night = 1 - todSmooth(-12, -4, e);        // 1 at night
    var dawn = todSmooth(-12, -4, e) * (1 - todSmooth(4, 12, e));
    var day = todSmooth(4, 16, e);
    var bright = todSmooth(8, 34, e);             // morning -> midday

    return {
      night: night,
      dawn: dawn,
      day: day,
      exposure: 0.55 + 0.62 * bright + 0.06 * dawn,
      sunIntensity: 1.15 + 1.55 * bright,
      sunColor: new THREE.Color(
        1.0,
        0.84 + 0.14 * bright,
        0.66 + 0.28 * bright
      ),
      ambient: 0.05 + 0.16 * day,
      atmosphere: 0.34 + 0.38 * day + 0.16 * dawn,
      mie: 0.22 + 0.34 * dawn + 0.09 * day,
      sunset: 0.30 + 0.95 * dawn + 0.14 * night,
      rayleigh: 0.50 + 0.38 * day,
      clouds: 0.75 + 0.32 * day,
      cloudTint: new THREE.Color(
        1.0 - 0.04 * night,
        1.0 - 0.06 * night + 0.02 * dawn,
        1.0 - 0.10 * night
      ),
      city: 0.25 + 1.85 * night,
      stars: 0.35 + 0.65 * night,
      glow: 0.35 + 0.75 * day,
      aurora: nightDeep,
      nightLight: 0.55 + 0.65 * night
    };
  }

  function todPhaseName(elev) {
    if (elev < -12) return 'night';
    if (elev < -4) return 'dawn';
    if (elev < 8) return 'dawn';
    if (elev <= 35) return 'day';
    return 'day';
  }

  /* dusk shares the dawn look but is labelled dusk */
  function todPhaseLabel(elev, rising) {
    if (elev < -12) return 'night';
    if (elev < -4) return rising ? 'dawn' : 'dusk';
    if (elev < 8) return rising ? 'dawn' : 'dusk';
    return 'day';
  }

  /* ---------------- rest orientation -------------------------------- */
  /* Quaternion putting the visitor's location at +Z (toward the camera). */
  function todBuildRest(lat, lon) {
    var loc = todDir(lat, lon, new THREE.Vector3());
    var target = new THREE.Vector3(0, 0, 1);
    var q = new THREE.Quaternion().setFromUnitVectors(loc, target);
    /* keep the cinematic axial tilt by rolling about the view axis */
    var roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), CFG.AXIAL_TILT_DEG * TOD_DEG);
    tod.restQuat.copy(roll).multiply(q);
    return tod.restQuat;
  }

  /* Public: layer extra rotation on top of the true orientation. */
  function todApplyOffsets(offsetEuler) {
    var e = offsetEuler || { x: 0, y: 0, z: 0 };
    tod.offsetQuat.setFromEuler(new THREE.Euler(e.x || 0, e.y || 0, e.z || 0, 'XYZ'));
    todSyncMesh();
  }

  function todSyncMesh() {
    if (!earthMesh) return;
    earthMesh.quaternion.copy(tod.restQuat).multiply(tod.offsetQuat);
    earthMesh.updateMatrixWorld(true);
  }

  /* Re-derive the world-space sun direction from the CURRENT orientation.
     Cheap (one quaternion apply); needed because the globe pitches as it
     settles into the horizon, and the lighting must follow it. */
  function todRefreshSun() {
    if (!earthMesh || !tod.sunLocal) return;
    var wq = new THREE.Quaternion();
    earthMesh.getWorldQuaternion(wq);
    tod.sunWorld.copy(tod.sunLocal).applyQuaternion(wq).normalize();
  }

  /* ---------------- main update ------------------------------------- */
  function todCompute() {
    if (!THREE) return;
    var now = todNow();
    var sub = todSubsolar(now);
    var vis = todDir(tod.lat, tod.lon, new THREE.Vector3());
    var sunLoc = todDir(sub.lat, sub.lon, new THREE.Vector3());

    tod.sunLocal.copy(sunLoc);
    var sinEl = vis.dot(sunLoc);
    tod.elev = Math.asin(Math.max(-1, Math.min(1, sinEl))) / TOD_DEG;

    /* rising or setting: compare elevation an hour earlier */
    var before = new Date(now.getTime() - 3600000);
    var prev = todSubsolar(before);
    var prevDir = todDir(prev.lat, prev.lon, new THREE.Vector3());
    var prevEl = Math.asin(Math.max(-1, Math.min(1, vis.dot(prevDir)))) / TOD_DEG;
    var rising = tod.elev >= prevEl;

    tod.phase = todPhaseLabel(tod.elev, rising);

    /* rest orientation for the visitor's latitude/longitude */
    todBuildRest(tod.lat, tod.lon);
    todSyncMesh();

    /* world-space sun direction (mesh rotation applied) */
    var wq = new THREE.Quaternion();
    if (earthMesh) earthMesh.getWorldQuaternion(wq); else wq.identity();
    tod.sunWorld.copy(sunLoc).applyQuaternion(wq).normalize();

    var deep = todSmooth(2, -14, tod.elev) * (1 - todSmooth(-14, -30, tod.elev) * 0.0);
    tod.target = todParams(tod.elev, Math.max(0, Math.min(1, (0 - tod.elev) / 18)));

    /* CSS + dataset */
    var root = document.documentElement;
    root.dataset.tod = tod.phase;
    root.style.setProperty('--earth-day', String(Math.max(0, Math.min(1, todSmooth(-8, 26, tod.elev)))));
    root.style.setProperty('--earth-sun-elev', tod.elev.toFixed(1));
  }

  function todLerpAll(dt) {
    if (!tod.target) return;
    if (!tod.cur) { tod.cur = tod.target; tod.cur.sunColor = tod.target.sunColor.clone(); tod.cur.cloudTint = tod.target.cloudTint.clone(); }
    var k = reduced ? 1 : Math.min(1, dt * 0.85);
    var t = tod.target, c = tod.cur;
    c.night += (t.night - c.night) * k;
    c.dawn += (t.dawn - c.dawn) * k;
    c.day += (t.day - c.day) * k;
    c.exposure += (t.exposure - c.exposure) * k;
    c.sunIntensity += (t.sunIntensity - c.sunIntensity) * k;
    c.ambient += (t.ambient - c.ambient) * k;
    c.atmosphere += (t.atmosphere - c.atmosphere) * k;
    c.mie += (t.mie - c.mie) * k;
    c.sunset += (t.sunset - c.sunset) * k;
    c.rayleigh += (t.rayleigh - c.rayleigh) * k;
    c.clouds += (t.clouds - c.clouds) * k;
    c.city += (t.city - c.city) * k;
    c.stars += (t.stars - c.stars) * k;
    c.glow += (t.glow - c.glow) * k;
    c.aurora += (t.aurora - c.aurora) * k;
    c.nightLight += (t.nightLight - c.nightLight) * k;
    c.sunColor.lerp(t.sunColor, k);
    c.cloudTint.lerp(t.cloudTint, k);
  }
  /* apply the smoothed params to every consumer */
  function todApply() {
    var c = tod.cur;
    if (!c) return;
    var sv = tod.sunWorld;

    if (renderer && THREE.ACESFilmicToneMapping !== undefined) {
      /* the tod module owns toneMappingExposure; atmLookExposure is our own
         multiplier on top of it, so neither fights the other */
      renderer.toneMappingExposure = c.exposure * ATM.lookExposure;
    }
    if (sunLight) {
      sunLight.position.set(sv.x * 8, sv.y * 8, sv.z * 8);
      sunLight.intensity = c.sunIntensity;
      if (sunLight.color) sunLight.color.copy(c.sunColor);
    }
    if (ambientLight) ambientLight.intensity = c.ambient;

    if (earthUniforms) {
      earthUniforms.uSunDir.value.copy(sv);
      earthUniforms.uExposure.value = c.exposure;
      earthUniforms.uSunColor.value.copy(c.sunColor);
      earthUniforms.uNightLight.value = c.nightLight;
      earthUniforms.uCity.value = CFG.CITY_INTENSITY * c.city;
      earthUniforms.uAurora.value = c.aurora;
    }
    if (atmUniforms) {
      atmUniforms.uSunDir.value.copy(sv);
      atmUniforms.uIntensity.value = c.atmosphere;
      atmUniforms.uMie.value = c.mie;
      atmUniforms.uSunset.value = c.sunset;
      atmUniforms.uRayleigh.value = c.rayleigh;
      atmUniforms.uSunColor.value.copy(c.sunColor);
    }
    if (cloudMesh && cloudMesh.material.uniforms.uSunDir) {
      cloudMesh.material.uniforms.uSunDir.value.copy(sv);
      cloudMesh.material.uniforms.uCloudTint.value.copy(c.cloudTint);
      cloudMesh.material.uniforms.uCloudBright.value = c.clouds;
    }
    if (cloudMesh2 && cloudMesh2.material.uniforms.uSunDir) {
      cloudMesh2.material.uniforms.uSunDir.value.copy(sv);
      cloudMesh2.material.uniforms.uCloudTint.value.copy(c.cloudTint);
      cloudMesh2.material.uniforms.uCloudBright.value = c.clouds;
    }
    if (sunGlow) {
      sunGlow.position.copy(sv).multiplyScalar(22);
    }
    if (stars && stars.material.uniforms.uBright) {
      stars.material.uniforms.uBright.value = c.stars;
    }
    todStars = c.stars;
    todGlow = c.glow;
  }

  /* ---------------- debug HUD --------------------------------------- */
  function todFormatTime() {
    var d = todNow();
    var h = d.getHours(), m = d.getMinutes();
    return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
  }

  function todBuildHud() {
    if (tod.hud || !document.body) return;
    var el = document.createElement('div');
    el.className = 'tod-hud';
    el.innerHTML =
      '<span class="tod-hud__t"></span>' +
      '<span class="tod-hud__e"></span>' +
      '<span class="tod-hud__p"></span>' +
      '<input class="tod-hud__s" type="range" min="0" max="24" step="0.25" value="12" aria-label="Hour of day">';
    document.body.appendChild(el);
    tod.hud = el;
    tod.slider = el.querySelector('.tod-hud__s');
    tod.slider.addEventListener('input', function () {
      var v = parseFloat(tod.slider.value);
      var d = new Date();
      d.setHours(Math.floor(v), Math.round((v % 1) * 60), 0, 0);
      tod.live = false;
      tod.fixedDate = d;
      todCompute();
      todApplySoon();
    });
  }

  function todUpdateHud() {
    if (!tod.hud) return;
    var el = tod.hud;
    el.querySelector('.tod-hud__t').textContent = todFormatTime() + ' local';
    el.querySelector('.tod-hud__e').textContent = 'sun ' + tod.elev.toFixed(1) + '°';
    el.querySelector('.tod-hud__p').textContent = tod.phase;
    if (tod.slider) {
      var d = todNow();
      tod.slider.value = String(d.getHours() + d.getMinutes() / 60);
    }
  }

  function todApplySoon() {
    tod.lastCompute = 0;
  }

  /* ---------------- init ------------------------------------------- */
  function todInit() {
    if (!THREE) return;
    todLocate();

    /* query hooks: ?hour=6.5  ?time=2026-11-22T20:30  ?debugtime=1 */
    var qs = window.location.search || '';
    function param(name) {
      var m = qs.match(new RegExp('[?&]' + name + '=([^&]*)'));
      return m ? decodeURIComponent(m[1]) : null;
    }
    var hq = param('hour');
    var tq = param('time');
    if (tq) {
      var pd = new Date(tq);
      if (!isNaN(pd.getTime())) { tod.fixedDate = pd; tod.live = false; }
    } else if (hq !== null) {
      var hv = parseFloat(hq);
      if (!isNaN(hv)) {
        var dd = new Date();
        dd.setHours(Math.floor(hv), Math.round((hv % 1) * 60), 0, 0);
        tod.fixedDate = dd; tod.live = false;
      }
    }
    if (param('debugtime') === '1') todBuildHud();

    todCompute();
    tod.cur = null;
    todLerpAll(1);
    todApply();
    if (tod.hud) todUpdateHud();

    /* live recompute every 25s; paused while the tab is hidden */
    window.setInterval(function () {
      if (document.hidden) return;
      if (tod.live) {
        todCompute();
        if (tod.hud) todUpdateHud();
      }
    }, 25000);

    /* optional precise location, only on an explicit user click */
    var btn = document.getElementById('useMyLocation');
    if (btn && navigator.geolocation) {
      btn.hidden = false;
      btn.addEventListener('click', function () {
        btn.textContent = 'Locating…';
        navigator.geolocation.getCurrentPosition(function (pos) {
          tod.lat = pos.coords.latitude;
          tod.lon = pos.coords.longitude;
          tod.lonSource = 'gps';
          todCompute();
          todApplySoon();
          btn.textContent = 'Location set';
        }, function () {
          btn.textContent = 'Location unavailable';
        }, { timeout: 8000, maximumAge: 600000 });
      });
    }
  }

  /* ---------------- public testing API ----------------------------- */
  window.__specterEarthTime = {
    set: function (v) {
      if (typeof v === 'number') {
        var d = new Date();
        d.setHours(Math.floor(v), Math.round((v % 1) * 60), 0, 0);
        tod.fixedDate = d;
      } else if (v instanceof Date) {
        tod.fixedDate = new Date(v.getTime());
      }
      tod.live = false;
      todCompute();
      tod.cur = null;
      todLerpAll(1);
      todApply();
      if (tod.hud) todUpdateHud();
      return this.getState();
    },
    live: function () {
      tod.live = true;
      tod.fixedDate = null;
      todCompute();
      if (tod.hud) todUpdateHud();
      return this.getState();
    },
    getState: function () {
      return {
        live: tod.live,
        time: todNow().toString(),
        lat: tod.lat, lon: tod.lon, source: tod.lonSource,
        elevation: tod.elev, phase: tod.phase,
        sunWorld: { x: tod.sunWorld.x, y: tod.sunWorld.y, z: tod.sunWorld.z },
        exposure: tod.cur ? tod.cur.exposure : null
      };
    },
    applyOffsets: todApplyOffsets
  };

  /* ============================== API ================================== */
  /* Hero-only progress: keeps the legacy dim/limb behaviour working. */
  function setScroll(p) {
    scrollP = Math.min(1, Math.max(0, p));
    applyCamera(scrollP);
  }

  /* Travel progress across #top -> end of the manifesto. */
  function setTravel(p) {
    trv.p = trvClamp01(p);
    applyTravel(trv.p, false);
  }

  function getTravel() { return trv.p; }

  /* The pose the hero travel ends on (the settled horizon), in world units.
     earth-share.js starts its page travel from exactly this pose. */
  function getHorizon() {
    return {
      ready: !!trv.ready,
      y: trv.hzY,
      scale: trv.hzScale,
      spin: isMobileView ? 0.34 : 0.46,
      pitchDeg: CFG.HORIZON_PITCH_DEG
    };
  }

  var api = {
    init: init,
    render: render,
    resize: resize,
    setScroll: setScroll,
    setTravel: setTravel,
    setPage: setPage,
    upgradeTextures: function () { if (atmSharpenFn) atmSharpenFn(); },
    getTravel: getTravel,
    getHorizon: getHorizon,
    horizon: { apex: HORIZON_APEX, radius: HORIZON_RADIUS },
    timeOfDay: function () { return window.__specterEarthTime; },
    getLoadProgress: function () { return loadProgress; },
    isReady: function () { return ready; },
    getQuality: function () { return Q; },
    isReduced: function () { return reduced; },
    dispose: disposeAll
  };

  function disposeAll() {
    if (disposed) return;
    disposed = true;
    try {
      window.removeEventListener('resize', resize);
      window.removeEventListener('orientationchange', resize);
      if (stars) disposeObject(stars);
      if (heroStars) disposeObject(heroStars);
      if (cloudMesh) disposeObject(cloudMesh);
      if (cloudMesh2) disposeObject(cloudMesh2);
      if (satGroup) disposeObject(satGroup);
      if (atmosMesh) disposeObject(atmosMesh);
      if (earthMesh) {
        disposeObject(earthMesh);
        if (earthMesh.material) earthMesh.material.dispose();
      }
      if (scene) scene.clear && scene.clear();
      if (renderer) renderer.dispose();
    } catch (e) { /* ignore teardown errors */ }
  }

  function disposeObject(obj) {
    if (!obj) return;
    if (obj.geometry) obj.geometry.dispose();
    if (obj.material) {
      if (obj.material.uniforms) {
        for (var k in obj.material.uniforms) {
          var v = obj.material.uniforms[k] && obj.material.uniforms[k].value;
          if (v && v.isTexture) v.dispose();
        }
      }
      if (obj.material.map) obj.material.map.dispose();
      obj.material.dispose();
    }
    if (obj.children) {
      for (var i = 0; i < obj.children.length; i++) disposeObject(obj.children[i]);
    }
  }

  window.SPECTER_HERO = api;
})();
