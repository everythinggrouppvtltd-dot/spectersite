/* =========================================================================
   SPECTER AUTOMATIONS — property-scene.js
   The 3D model behind "04 · 3D Property": one furnished 3 BHK apartment on
   the top floor of a sample tower (Velora Residences, Tower B), lit at golden
   hour, with a dusk city around it.

   Uses the page's single Three.js build (r128, window.THREE). No downloads:
   every texture (oak, marble, plaster, linen, tiles, sky, skyline, facade
   glazing, artwork) is generated on a canvas at load, in small steps so the
   main thread never stalls for long.

   API — window.SPECTER_PROPERTY_SCENE.create(canvas, opts) → Promise<api>
     opts: { quality: 'high' | 'low' }
     api.resize(w, h)       set drawing size (CSS px)
     api.place(v, px, py)   camera at stop v (0..4, float) + pointer offset
     api.render()           draw one frame
     api.dispose()          free GPU memory
     api.stations           number of stops (5)
   ========================================================================= */
(function () {
  'use strict';

  var THREE = window.THREE;

  /* ------------------------------------------------------------- layout
     metres; origin at the apartment centre; x left→right, z back→front.
     Bedrooms along the back (z<0), living + kitchen at the front, balcony
     beyond the front glazing (z 4.5 → 6.2). */
  var H = 2.7, T = 0.14;
  /* walls with openings: [x1,z1,x2,z2, [ [a,b,y0,y1,kind], ... ] ]
     a/b are distances along the wall from (x1,z1); kind: door | window | slider */
  var WALLS = [
    [-6, -4.5, 6, -4.5, [[1.0, 4.0, 0.75, 2.3, 'window'], [6.0, 8.4, 0.75, 2.3, 'window'], [9.8, 11.4, 0.75, 2.3, 'window']]],
    [6, -4.5, 6, 4.5, [[4.95, 5.65, 1.5, 2.2, 'window']]],
    [-6, 4.5, 6, 4.5, [[0.4, 6.9, 0, 2.45, 'slider'], [8.6, 11.0, 1.05, 2.2, 'window']]],
    [-6, -4.5, -6, 4.5, [[6.8, 7.8, 0, 2.1, 'door']]],
    [-6, 0, 6, 0, [[3.7, 4.6, 0, 2.1, 'door'], [7.9, 8.7, 0, 2.1, 'door'], [9.15, 9.95, 0, 2.1, 'door']]],
    [-1, -4.5, -1, 0, []],
    [3, -4.5, 3, 0, []],
    [4, 0, 4, 1.8, [[0.55, 1.35, 0, 2.1, 'door']]],
    [4, 1.8, 6, 1.8, []],
    [1.5, 3.9, 1.5, 4.5, []]
  ];

  /* ------------------------------------------------------------- noise */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  /* tileable value noise: period p cells across the texture */
  function makeNoise(seed) {
    var R = rng(seed), N = 256, tab = new Float32Array(N * N);
    for (var i = 0; i < N * N; i++) tab[i] = R();
    return function (x, y, p) {
      var xi = Math.floor(x), yi = Math.floor(y);
      var xf = x - xi, yf = y - yi;
      var x0 = ((xi % p) + p) % p, x1 = (x0 + 1) % p;
      var y0 = ((yi % p) + p) % p, y1 = (y0 + 1) % p;
      var u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      var a = tab[y0 * N + x0], b = tab[y0 * N + x1], c = tab[y1 * N + x0], d = tab[y1 * N + x1];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
  }
  var NZ = makeNoise(7);
  function fbm(x, y, p, oct) {
    var s = 0, amp = 0.5, f = 1, norm = 0;
    for (var o = 0; o < oct; o++) {
      s += amp * NZ(x * f, y * f, p * f);
      norm += amp; amp *= 0.5; f *= 2;
    }
    return s / norm;
  }

  /* ---------------------------------------------------------- canvases */
  function canvas(w, h) {
    var c = document.createElement('canvas');
    c.width = w; c.height = h || w;
    return c;
  }
  /* run f(u,v) per pixel → [r,g,b,(h)] ; returns {color canvas, height Float32Array} */
  function paint(size, f) {
    var c = canvas(size), cx = c.getContext('2d');
    var img = cx.createImageData(size, size), d = img.data;
    var hgt = new Float32Array(size * size), out = [0, 0, 0, 0];
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        f(x / size, y / size, out);
        var i = (y * size + x) * 4;
        d[i] = out[0]; d[i + 1] = out[1]; d[i + 2] = out[2]; d[i + 3] = 255;
        hgt[y * size + x] = out[3];
      }
    }
    cx.putImageData(img, 0, 0);
    return { c: c, h: hgt, s: size };
  }
  function greyCanvas(p, fn) {
    var size = p.s, c = canvas(size), cx = c.getContext('2d');
    var img = cx.createImageData(size, size), d = img.data;
    for (var i = 0; i < size * size; i++) {
      var v = Math.max(0, Math.min(255, fn(p.h[i], i) * 255));
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
    cx.putImageData(img, 0, 0);
    return c;
  }
  function normalCanvas(p, strength) {
    var size = p.s, h = p.h, c = canvas(size), cx = c.getContext('2d');
    var img = cx.createImageData(size, size), d = img.data;
    for (var y = 0; y < size; y++) {
      for (var x = 0; x < size; x++) {
        var l = h[y * size + ((x - 1 + size) % size)], r = h[y * size + ((x + 1) % size)];
        var u = h[((y - 1 + size) % size) * size + x], b = h[((y + 1) % size) * size + x];
        var nx = (l - r) * strength, ny = (u - b) * strength, nz = 1;
        var len = Math.sqrt(nx * nx + ny * ny + nz * nz);
        var i = (y * size + x) * 4;
        d[i] = (nx / len * 0.5 + 0.5) * 255;
        d[i + 1] = (ny / len * 0.5 + 0.5) * 255;
        d[i + 2] = (nz / len * 0.5 + 0.5) * 255;
        d[i + 3] = 255;
      }
    }
    cx.putImageData(img, 0, 0);
    return c;
  }

  /* -------------------------------------------------- material recipes */
  function texOak(S) {
    var rows = 8, R = rng(11), tint = [], off = [];
    for (var k = 0; k < rows; k++) { tint.push(0.82 + R() * 0.3); off.push(R()); }
    return paint(S, function (u, v, o) {
      var row = Math.floor(v * rows), rv = v * rows - row;
      var len = 1, seg = (u * len + off[row]) % 1, col = Math.floor(u * len + off[row]);
      var groove = (rv < 0.035 || rv > 0.965 || seg < 0.006 || seg > 0.994) ? 1 : 0;
      var g = fbm(u * 3 + col * 0.37, v * 40 + row * 3.1, 3 * 1, 3);
      var grain = 0.5 + 0.5 * Math.sin((v * rows * 26 + g * 9 + col * 4.1) * Math.PI);
      var knot = fbm(u * 6, v * 6, 6, 2);
      var t = tint[(row + col) % rows] * (0.86 + grain * 0.1 + knot * 0.12);
      if (groove) t *= 0.45;
      o[0] = 168 * t; o[1] = 122 * t; o[2] = 82 * t;
      o[3] = groove ? 0 : 0.6 + knot * 0.12;
    });
  }
  function texMarble(S, warm) {
    return paint(S, function (u, v, o) {
      var n = fbm(u * 4, v * 4, 4, 5);
      var vein = Math.abs(Math.sin((u * 3 + v * 2 + n * 3.2) * Math.PI));
      vein = Math.pow(1 - vein, 9);
      var fine = Math.pow(1 - Math.abs(Math.sin((u * 7 - v * 5 + n * 6) * Math.PI)), 26) * 0.6;
      var cloud = fbm(u * 2 + 9, v * 2, 2, 3) * 0.08;
      var b = 0.95 - cloud - vein * 0.35 - fine * 0.25;
      o[0] = 245 * b; o[1] = (warm ? 238 : 242) * b; o[2] = (warm ? 228 : 240) * b;
      o[3] = 0.5 + vein * 0.1;
    });
  }
  function texPlaster(S) {
    return paint(S, function (u, v, o) {
      var n = fbm(u * 8, v * 8, 8, 4);
      var b = 0.95 + (n - 0.5) * 0.06;
      o[0] = 236 * b; o[1] = 231 * b; o[2] = 222 * b; o[3] = n;
    });
  }
  function texLinen(S) {
    return paint(S, function (u, v, o) {
      var a = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * 64), b2 = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 64);
      var n = fbm(u * 32, v * 32, 32, 2);
      var w = (a * 0.5 + b2 * 0.5) * 0.7 + n * 0.3;
      var k = 0.88 + w * 0.12;
      o[0] = 255 * k; o[1] = 255 * k; o[2] = 255 * k; o[3] = w;
    });
  }
  function texTile(S) {
    var n = 4;
    return paint(S, function (u, v, o) {
      var gu = (u * n) % 1, gv = (v * n) % 1;
      var grout = gu < 0.012 || gu > 0.988 || gv < 0.012 || gv > 0.988;
      var s = fbm(u * 6, v * 6, 6, 4);
      var b = grout ? 0.62 : 0.86 + s * 0.1;
      o[0] = 214 * b; o[1] = 208 * b; o[2] = 198 * b; o[3] = grout ? 0 : 0.6;
    });
  }
  function texDeck(S) {
    var rows = 10;
    return paint(S, function (u, v, o) {
      var rv = (v * rows) % 1;
      var gap = rv < 0.06;
      var g = 0.5 + 0.5 * Math.sin((v * 140 + fbm(u * 4, v * 30, 4, 3) * 6) * Math.PI);
      var t = gap ? 0.3 : 0.75 + g * 0.18;
      o[0] = 120 * t; o[1] = 92 * t; o[2] = 70 * t; o[3] = gap ? 0 : 0.6;
    });
  }
  function texConcrete(S) {
    return paint(S, function (u, v, o) {
      var n = fbm(u * 10, v * 10, 10, 4), b = 0.78 + n * 0.18;
      o[0] = 205 * b; o[1] = 201 * b; o[2] = 194 * b; o[3] = n;
    });
  }
  function texGrass(S) {
    return paint(S, function (u, v, o) {
      var n = fbm(u * 16, v * 16, 16, 4), b = 0.6 + n * 0.5;
      o[0] = 70 * b; o[1] = 96 * b; o[2] = 58 * b; o[3] = n;
    });
  }

  function skyCanvas() {
    var c = canvas(32, 512), cx = c.getContext('2d');
    var g = cx.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0.00, '#0e1a33');
    g.addColorStop(0.30, '#2b3f68');
    g.addColorStop(0.44, '#7d6b8a');
    g.addColorStop(0.49, '#e6a173');
    g.addColorStop(0.52, '#f4c08d');
    g.addColorStop(0.56, '#6b5a5a');
    g.addColorStop(1.00, '#191514');
    cx.fillStyle = g; cx.fillRect(0, 0, 32, 512);
    return c;
  }
  function glowCanvas() {
    var c = canvas(256), cx = c.getContext('2d');
    var g = cx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,236,200,1)');
    g.addColorStop(0.12, 'rgba(255,200,140,.85)');
    g.addColorStop(0.45, 'rgba(255,150,90,.18)');
    g.addColorStop(1, 'rgba(255,140,80,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, 256, 256);
    return c;
  }
  function blobCanvas() {
    var c = canvas(128), cx = c.getContext('2d');
    var g = cx.createRadialGradient(64, 64, 4, 64, 64, 64);
    g.addColorStop(0, 'rgba(0,0,0,.55)');
    g.addColorStop(0.6, 'rgba(0,0,0,.22)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    cx.fillStyle = g; cx.fillRect(0, 0, 128, 128);
    return c;
  }
  /* facade glazing: floors × bays, a few panes lit warm */
  function facadeCanvas(lit) {
    var c = canvas(512), cx = c.getContext('2d'), R = rng(lit ? 31 : 29);
    cx.fillStyle = lit ? '#000' : '#2a3442'; cx.fillRect(0, 0, 512, 512);
    var rows = 8, cols = 8, ph = 512 / rows, pw = 512 / cols;
    for (var r = 0; r < rows; r++) {
      for (var k = 0; k < cols; k++) {
        var on = R() < 0.28;
        if (lit) {
          cx.fillStyle = on ? 'rgba(255,' + (180 + R() * 40 | 0) + ',' + (110 + R() * 40 | 0) + ',' + (0.55 + R() * 0.45) + ')' : '#000';
        } else {
          var t = 34 + R() * 20 | 0;
          cx.fillStyle = 'rgb(' + t + ',' + (t + 10) + ',' + (t + 22) + ')';
        }
        cx.fillRect(k * pw + 3, r * ph + ph * 0.18, pw - 6, ph * 0.74);
      }
      if (!lit) { cx.fillStyle = '#d9d4cb'; cx.fillRect(0, r * ph, 512, ph * 0.14); }
    }
    return c;
  }
  function cityCanvas(lit) {
    var c = canvas(128), cx = c.getContext('2d'), R = rng(lit ? 51 : 50);
    cx.fillStyle = lit ? '#000' : '#1b2230'; cx.fillRect(0, 0, 128, 128);
    for (var y = 4; y < 128; y += 8) for (var x = 3; x < 128; x += 7) {
      if (lit) { if (R() < 0.3) { cx.fillStyle = 'rgba(255,' + (170 + R() * 60 | 0) + ',110,' + (0.4 + R() * 0.6) + ')'; cx.fillRect(x, y, 4, 4); } }
      else { cx.fillStyle = '#2a3446'; cx.fillRect(x, y, 4, 4); }
    }
    return c;
  }
  function artCanvas(seed, palette) {
    var c = canvas(512, 384), cx = c.getContext('2d'), R = rng(seed);
    cx.fillStyle = palette[0]; cx.fillRect(0, 0, 512, 384);
    for (var i = 0; i < 7; i++) {
      cx.fillStyle = palette[1 + (i % (palette.length - 1))];
      cx.globalAlpha = 0.55 + R() * 0.4;
      cx.beginPath();
      var x = R() * 512, y = R() * 384, rr = 40 + R() * 150;
      if (i % 2) cx.arc(x, y, rr, 0, Math.PI * 2);
      else cx.ellipse(x, y, rr * 1.6, rr * 0.5, R() * 3, 0, Math.PI * 2);
      cx.fill();
    }
    cx.globalAlpha = 1;
    return c;
  }

  /* ---------------------------------------------------------- geometry */
  function rbox(w, h, d, r, seg) {
    r = Math.min(r, w / 2 - 0.001, h / 2 - 0.001, d / 2 - 0.001);
    var s = new THREE.Shape(), x = -w / 2 + r, y = -h / 2 + r, ww = w - 2 * r, hh = h - 2 * r;
    s.moveTo(x, y - r);
    s.lineTo(x + ww, y - r); s.absarc(x + ww, y, r, -Math.PI / 2, 0, false);
    s.lineTo(x + ww + r, y + hh); s.absarc(x + ww, y + hh, r, 0, Math.PI / 2, false);
    s.lineTo(x, y + hh + r); s.absarc(x, y + hh, r, Math.PI / 2, Math.PI, false);
    s.lineTo(x - r, y); s.absarc(x, y, r, Math.PI, Math.PI * 1.5, false);
    var g = new THREE.ExtrudeGeometry(s, {
      depth: Math.max(0.001, d - 2 * r), bevelEnabled: true, bevelThickness: r, bevelSize: r * 0.999,
      bevelSegments: seg || 3, curveSegments: seg || 3
    });
    g.translate(0, 0, -(d - 2 * r) / 2);
    g.computeVertexNormals();
    return g;
  }
  /* world-scaled UVs for boxes so tiled textures keep their real size */
  function boxUV(geo, w, h, d, scale) {
    var uv = geo.attributes.uv, n = geo.attributes.normal;
    for (var i = 0; i < uv.count; i++) {
      var ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i));
      var u = uv.getX(i), v = uv.getY(i);
      if (ay > 0.5) uv.setXY(i, u * w / scale, v * d / scale);
      else if (ax > 0.5) uv.setXY(i, u * d / scale, v * h / scale);
      else uv.setXY(i, u * w / scale, v * h / scale);
    }
    uv.needsUpdate = true;
    return geo;
  }

  /* =================================================================== */
  function create(canvasEl, opts) {
    opts = opts || {};
    var low = opts.quality === 'low';
    var S = low ? 256 : 512;            /* texture size for most maps */
    var SO = low ? 512 : 1024;          /* oak floor */

    var renderer = new THREE.WebGLRenderer({
      canvas: canvasEl, antialias: !low, alpha: false, powerPreference: 'high-performance', stencil: false
    });
    renderer.physicallyCorrectLights = true;
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = !low;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false;    /* nothing moves: render shadows once */
    renderer.setClearColor(0x14110f, 1);
    var aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    var scene = new THREE.Scene();
    var camera = new THREE.PerspectiveCamera(60, 1, 0.05, 900);
    scene.fog = new THREE.Fog(0x5d4c4c, 140, 520);

    var M = {}, TX = {}, disposables = [];
    function keep(x) { disposables.push(x); return x; }
    function tex(c, srgb, rep) {
      var t = keep(new THREE.CanvasTexture(c));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = aniso;
      if (srgb) t.encoding = THREE.sRGBEncoding;
      if (rep) t.repeat.set(rep[0], rep[1]);
      return t;
    }
    function pbr(p, normalStrength, roughBase, roughVar) {
      return {
        map: tex(p.c, true),
        normal: tex(normalCanvas(p, normalStrength), false),
        rough: tex(greyCanvas(p, function (h) { return roughBase + (1 - h) * roughVar; }), false)
      };
    }
    function std(o) { return keep(new THREE.MeshStandardMaterial(o)); }
    function withRepeat(set, rx, ry) {
      ['map', 'normal', 'rough'].forEach(function (k) {
        if (!set[k]) return;
        var t = set[k].clone(); t.needsUpdate = true; keep(t);
        t.repeat.set(rx, ry); set[k + 'R'] = t;
      });
      return { map: set.mapR, normalMap: set.normalR, roughnessMap: set.roughR };
    }

    var root = new THREE.Group();
    scene.add(root);

    function mesh(geo, mat, x, y, z, cast, recv) {
      var m = new THREE.Mesh(geo, mat);
      m.position.set(x || 0, y || 0, z || 0);
      m.castShadow = !!cast && !low;
      m.receiveShadow = !!recv && !low;
      keep(geo);
      root.add(m);
      return m;
    }
    function box(w, h, d, mat, x, y, z, cast, recv, uvScale) {
      var g = new THREE.BoxGeometry(w, h, d);
      if (uvScale) boxUV(g, w, h, d, uvScale);
      return mesh(g, mat, x, y, z, cast, recv);
    }
    function rb(w, h, d, r, mat, x, y, z, cast) {
      return mesh(rbox(w, h, d, r), mat, x, y, z, cast, true);
    }
    function blob(x, z, w, d, op) {
      var m = mesh(new THREE.PlaneGeometry(w, d), M.blob, x, 0.012, z);
      m.rotation.x = -Math.PI / 2;
      m.renderOrder = 2;
      if (op) m.material = M.blob;
      return m;
    }

    /* ------- build in small steps so no single frame stalls ------- */
    var steps = [];

    /* 1. textures */
    steps.push(function () {
      TX.oak = pbr(texOak(SO), 2.5, 0.38, 0.3);
    });
    steps.push(function () {
      TX.marble = pbr(texMarble(S, false), 2, 0.08, 0.12);
      TX.marbleW = pbr(texMarble(S, true), 2, 0.12, 0.12);
    });
    steps.push(function () {
      TX.plaster = pbr(texPlaster(S), 1.2, 0.86, 0.1);
      TX.linen = pbr(texLinen(S), 0.35, 0.85, 0.1);
    });
    steps.push(function () {
      TX.tile = pbr(texTile(S), 4, 0.25, 0.4);
      TX.deck = pbr(texDeck(S), 4, 0.6, 0.3);
    });
    steps.push(function () {
      TX.concrete = pbr(texConcrete(S), 1.5, 0.8, 0.15);
      TX.grass = pbr(texGrass(S), 2, 0.9, 0.1);
      TX.sky = tex(skyCanvas(), true);
      TX.sky.wrapS = TX.sky.wrapT = THREE.ClampToEdgeWrapping;
      TX.glow = tex(glowCanvas(), true);
      TX.blob = tex(blobCanvas(), false);
      TX.facade = tex(facadeCanvas(false), true);
      TX.facadeLit = tex(facadeCanvas(true), true);
      TX.city = tex(cityCanvas(false), true);
      TX.cityLit = tex(cityCanvas(true), true);
      TX.art1 = tex(artCanvas(3, ['#e9e1d3', '#c98b5e', '#3e5563', '#d6b48a', '#8a4b36']), true);
      TX.art2 = tex(artCanvas(9, ['#20262b', '#c2a27a', '#6f8a95', '#e3d7c3']), true);
      TX.art3 = tex(artCanvas(17, ['#efe8dc', '#7c8f75', '#b57d52', '#2f3a3d']), true);
    });

    /* 2. materials */
    steps.push(function () {
      var o = TX.oak;
      M.floor = std(Object.assign({ color: 0xffffff, roughness: 1, envMapIntensity: 0.7 }, withRepeat(o, 1, 1)));
      M.floor.normalScale = new THREE.Vector2(0.6, 0.6);
      M.plaster = std(Object.assign({ color: 0xf2ece3, roughness: 1, envMapIntensity: 0.35 }, withRepeat(TX.plaster, 3, 3)));
      M.ceiling = std({ color: 0xe9e4dc, roughness: 1, envMapIntensity: 0.2 });
      M.skirting = std({ color: 0xeeeae3, roughness: 0.55 });
      M.marble = std(Object.assign({ color: 0xffffff, roughness: 1, envMapIntensity: 1 }, withRepeat(TX.marble, 1.5, 1.5)));
      M.marbleW = std(Object.assign({ color: 0xffffff, roughness: 1, envMapIntensity: 1 }, withRepeat(TX.marbleW, 1, 1)));
      M.tile = std(Object.assign({ color: 0xffffff, roughness: 1, envMapIntensity: 0.8 }, withRepeat(TX.tile, 2, 2)));
      M.deck = std(Object.assign({ color: 0xffffff, roughness: 1 }, withRepeat(TX.deck, 3, 1)));
      M.walnut = std(Object.assign({ color: 0x8a6a52, roughness: 1, envMapIntensity: 0.7 }, withRepeat(TX.oak, 1, 1)));
      M.oakLight = std(Object.assign({ color: 0xffffff, roughness: 1, envMapIntensity: 0.7 }, withRepeat(TX.oak, 0.6, 0.6)));
      M.sofa = std(Object.assign({ color: 0xb8aa98, roughness: 1, envMapIntensity: 0.5 }, withRepeat(TX.linen, 3, 3)));
      M.sofaDark = std(Object.assign({ color: 0x5b6670, roughness: 1, envMapIntensity: 0.5 }, withRepeat(TX.linen, 3, 3)));
      M.cushion = std(Object.assign({ color: 0xc98b5e, roughness: 1 }, withRepeat(TX.linen, 2, 2)));
      M.cushion2 = std(Object.assign({ color: 0x6f8a95, roughness: 1 }, withRepeat(TX.linen, 2, 2)));
      M.linen = std(Object.assign({ color: 0xf4f1ea, roughness: 1 }, withRepeat(TX.linen, 4, 4)));
      M.duvet = std(Object.assign({ color: 0xd8cfc2, roughness: 1 }, withRepeat(TX.linen, 4, 4)));
      M.duvet2 = std(Object.assign({ color: 0x8e9c90, roughness: 1 }, withRepeat(TX.linen, 4, 4)));
      M.rug = std({ color: 0xcfc3ae, roughness: 0.95, map: withRepeat(TX.linen, 3, 2).map });
      M.rug2 = std({ color: 0x8a8d90, roughness: 0.95, map: withRepeat(TX.linen, 3, 2).map });
      M.cabinet = std({ color: 0x3f4a45, roughness: 0.62, envMapIntensity: 0.6 });
      M.cabinetLight = std({ color: 0xe9e3d8, roughness: 0.5, envMapIntensity: 0.6 });
      M.brass = std({ color: 0xc9a26b, metalness: 1, roughness: 0.32 });
      M.black = std({ color: 0x1b1b1d, metalness: 0.2, roughness: 0.45 });
      M.blackMetal = std({ color: 0x2a2a2c, metalness: 0.85, roughness: 0.35 });
      M.steel = std({ color: 0xc9cdd2, metalness: 1, roughness: 0.22 });
      M.frame = std({ color: 0x2c2926, metalness: 0.7, roughness: 0.38 });
      M.screen = std({ color: 0x050607, metalness: 0.1, roughness: 0.08, envMapIntensity: 1.4 });
      M.mirror = std({ color: 0xffffff, metalness: 1, roughness: 0.02, envMapIntensity: 1.4 });
      M.ceramic = std({ color: 0xf7f6f3, roughness: 0.18, envMapIntensity: 1 });
      M.glass = keep(new THREE.MeshPhysicalMaterial({
        color: 0xcfe3ea, metalness: 0, roughness: 0.04, transparent: true, opacity: 0.16,
        envMapIntensity: 1.2, depthWrite: false, side: THREE.DoubleSide
      }));
      M.leaf = std({ color: 0x4f6b3c, roughness: 0.65, side: THREE.DoubleSide });
      M.leaf2 = std({ color: 0x6e8a4a, roughness: 0.65, side: THREE.DoubleSide });
      M.pot = std({ color: 0xcfc6b8, roughness: 0.8 });
      M.potDark = std({ color: 0x3a3532, roughness: 0.7 });
      M.curtain = std(Object.assign({ color: 0xefe9de, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.93 }, withRepeat(TX.linen, 2, 4)));
      M.lampShade = std({ color: 0xf3e6cf, roughness: 0.8, emissive: 0xffc98a, emissiveIntensity: 0.55, side: THREE.DoubleSide });
      M.bulb = keep(new THREE.MeshBasicMaterial({ color: 0xffe2b5 }));
      M.downlight = keep(new THREE.MeshBasicMaterial({ color: 0xfff1d8 }));
      M.cove = keep(new THREE.MeshBasicMaterial({ color: 0xffd9a8 }));
      M.art1 = std({ map: TX.art1, roughness: 0.9 });
      M.art2 = std({ map: TX.art2, roughness: 0.9 });
      M.art3 = std({ map: TX.art3, roughness: 0.9 });
      M.blob = keep(new THREE.MeshBasicMaterial({ map: TX.blob, transparent: true, depthWrite: false, color: 0x000000, opacity: 1 }));
      M.blob.alphaMap = TX.blob; M.blob.map = null;
      M.concrete = std(Object.assign({ color: 0xffffff, roughness: 1 }, withRepeat(TX.concrete, 6, 6)));
      M.slab = std({ color: 0xe8e3da, roughness: 0.7 });
      M.facade = std({ map: TX.facade, emissiveMap: TX.facadeLit, emissive: 0xffc28a, emissiveIntensity: 1.6, metalness: 0.55, roughness: 0.18, envMapIntensity: 1.2 });
      M.facade.map.repeat.set(1, 1);
      M.city = std({ map: TX.city, emissiveMap: TX.cityLit, emissive: 0xffc68f, emissiveIntensity: 1.2, roughness: 0.6, metalness: 0.2 });
      M.grass = std(Object.assign({ color: 0xffffff, roughness: 1 }, withRepeat(TX.grass, 30, 30)));
      M.road = std({ color: 0x2b2b2d, roughness: 0.92 });
      M.paving = std(Object.assign({ color: 0xbfb6a8, roughness: 1 }, withRepeat(TX.tile, 12, 12)));
      M.water = std({ color: 0x3c8fa8, metalness: 0.1, roughness: 0.05, envMapIntensity: 1.5, emissive: 0x0d3c4a, emissiveIntensity: 0.6 });
      M.tree = std({ color: 0x3f5a35, roughness: 0.9 });
      M.trunk = std({ color: 0x5a4636, roughness: 0.9 });
      M.ghostRoof = std({ color: 0xdcd6cc, roughness: 0.85 });
      /* neighbours: the same glazing, one storey tall */
      var nf = TX.facade.clone(), nl = TX.facadeLit.clone(); keep(nf); keep(nl);
      nf.needsUpdate = nl.needsUpdate = true;
      nf.repeat.set(1, 0.125); nl.repeat.set(1, 0.125); nf.offset.y = nl.offset.y = 0.125 * 3;
      M.facadeN = std({ map: nf, emissiveMap: nl, emissive: 0xffc28a, emissiveIntensity: 1.2, metalness: 0.5, roughness: 0.2, envMapIntensity: 1.1 });
    });

    /* 3. sky, sun glow, environment (reflections) */
    var sunDir = new THREE.Vector3(-0.62, 0.36, 0.7).normalize();
    var glowDir = new THREE.Vector3(-0.62, 0.1, 0.78).normalize();
    steps.push(function () {
      var sky = new THREE.Mesh(keep(new THREE.SphereGeometry(700, 32, 16)), keep(new THREE.MeshBasicMaterial({ map: TX.sky, side: THREE.BackSide, fog: false, depthWrite: false })));
      sky.renderOrder = -1;
      scene.add(sky);
      var glow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: TX.glow, color: 0xffffff, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending })));
      glow.position.copy(glowDir).multiplyScalar(600);
      glow.scale.set(260, 260, 1);
      scene.add(glow);

      /* environment: the sky plus a few warm/cool panels, prefiltered */
      var envScene = new THREE.Scene();
      envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 24, 12), new THREE.MeshBasicMaterial({ map: TX.sky, side: THREE.BackSide })));
      function panel(c, x, y, z, w, h) {
        var p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
        p.position.set(x, y, z); p.lookAt(0, 0, 0); envScene.add(p);
      }
      panel(0xffd2a0, sunDir.x * 40, sunDir.y * 40 + 4, sunDir.z * 40, 26, 14);
      panel(0xbcd0ee, 0, 40, 0, 50, 50);
      panel(0x8a7562, 0, -30, 0, 60, 60);
      panel(0xf0e6d8, 38, 6, -10, 18, 10);
      var pm = new THREE.PMREMGenerator(renderer);
      var rt = pm.fromScene(envScene, 0.03);
      scene.environment = rt.texture;
      keep(rt); pm.dispose();
      envScene.traverse(function (o) { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    });

    /* 4. lights */
    var sun;
    steps.push(function () {
      sun = new THREE.DirectionalLight(0xffcf9e, 3.4);
      sun.position.copy(sunDir).multiplyScalar(30);
      sun.castShadow = !low;
      if (!low) {
        sun.shadow.mapSize.set(2048, 2048);
        var sc = sun.shadow.camera;
        sc.left = -11; sc.right = 11; sc.top = 11; sc.bottom = -11; sc.near = 5; sc.far = 70;
        sun.shadow.bias = -0.0025;
        sun.shadow.normalBias = 0.06;
        sun.shadow.radius = 4;
      }
      scene.add(sun);
      scene.add(sun.target);
      scene.add(new THREE.HemisphereLight(0xb9cbe6, 0x6a5848, 0.55));
      var warm = new THREE.PointLight(0xffc48a, 2.6, 9, 2);
      warm.position.set(-2.6, 1.9, 2.2);
      scene.add(warm);
      var warm2 = new THREE.PointLight(0xffc48a, 2.6, 7, 2);
      warm2.position.set(3.2, 2.1, 3.0);
      scene.add(warm2);
      var bed = new THREE.PointLight(0xffc48a, 2.4, 6, 2);
      bed.position.set(-3.5, 2.0, -2.2);
      scene.add(bed);
    });

    /* 5. floors, walls, openings, ceiling */
    var ceiling;
    steps.push(function () {
      /* floor: one oak slab under the whole apartment */
      box(12, 0.1, 9, M.floor, 0, -0.05, 0, false, true, 1.6).geometry.attributes.uv.needsUpdate = true;
      box(2, 0.012, 1.8, M.tile, 5, 0.006, 0.9, false, true);
      box(7.5, 0.1, 1.7, M.deck, -2.25, -0.08, 5.35, false, true);
      box(12.4, 0.2, 9.4, M.slab, 0, -0.2, 0, false, true);

      WALLS.forEach(function (w) {
        var x1 = w[0], z1 = w[1], x2 = w[2], z2 = w[3], ops = w[4].slice().sort(function (a, b) { return a[0] - b[0]; });
        var dx = x2 - x1, dz = z2 - z1, len = Math.sqrt(dx * dx + dz * dz), ux = dx / len, uz = dz / len;
        var horiz = Math.abs(dx) > Math.abs(dz);
        function piece(a, b, y0, y1, skirt) {
          if (b - a < 0.01 || y1 - y0 < 0.01) return;
          var cx = x1 + ux * (a + b) / 2, cz = z1 + uz * (a + b) / 2, L = b - a + (a <= 0 ? T / 2 : 0) + (b >= len ? T / 2 : 0);
          var ox = (a <= 0 ? -T / 4 : 0) + (b >= len ? T / 4 : 0);
          cx += ux * ox; cz += uz * ox;
          var W = horiz ? L : T, D = horiz ? T : L;
          box(W, y1 - y0, D, M.plaster, cx, (y0 + y1) / 2, cz, true, true, 1.6);
          if (skirt) box(horiz ? L : T + 0.024, 0.09, horiz ? T + 0.024 : L, M.skirting, cx, 0.045, cz, false, true);
        }
        var t = 0;
        ops.forEach(function (o) {
          piece(t, o[0], 0, H, true);
          piece(o[0], o[1], 0, o[2], true);
          piece(o[0], o[1], o[3], H, false);
          opening(x1, z1, ux, uz, horiz, o);
          t = o[1];
        });
        piece(t, len, 0, H, true);
      });

      /* top caps: a thin dark line on wall tops reads as a section cut in plan view */
      ceiling = new THREE.Group();
      var cg = new THREE.Mesh(keep(new THREE.BoxGeometry(12, 0.06, 9)), M.ceiling);
      cg.position.set(0, H + 0.03, 0);
      ceiling.add(cg);
      /* recessed downlights + living-room cove */
      var dg = keep(new THREE.CircleGeometry(0.06, 16));
      [[-4.6, 1.2], [-2.4, 1.2], [-4.6, 3.6], [-2.4, 3.6], [-0.2, 2.6], [2.6, 2.4], [4.4, 3.4], [2.6, 3.9], [-3.5, -2], [1, -2], [4.5, -2], [5, 0.9]].forEach(function (p) {
        var d = new THREE.Mesh(dg, M.downlight);
        d.rotation.x = Math.PI / 2; d.position.set(p[0], H - 0.002, p[1]);
        ceiling.add(d);
      });
      var cove = new THREE.Mesh(keep(new THREE.BoxGeometry(7.0, 0.03, 0.05)), M.cove);
      cove.position.set(-2.3, H - 0.06, 0.12);
      ceiling.add(cove);
      root.add(ceiling);
    });

    function opening(x1, z1, ux, uz, horiz, o) {
      var a = o[0], b = o[1], y0 = o[2], y1 = o[3], kind = o[4];
      var cx = x1 + ux * (a + b) / 2, cz = z1 + uz * (a + b) / 2, w = b - a;
      var fw = 0.05, depth = T + 0.03;
      function fr(along, up, len, isV) {
        var px = cx + ux * along, pz = cz + uz * along;
        if (isV) box(horiz ? fw : depth, len, horiz ? depth : fw, kind === 'door' ? M.skirting : M.frame, px, up, pz, false, true);
        else box(horiz ? len : depth, fw, horiz ? depth : len, kind === 'door' ? M.skirting : M.frame, px, up, pz, false, true);
      }
      fr(-w / 2 + fw / 2, (y0 + y1) / 2, y1 - y0, true);
      fr(w / 2 - fw / 2, (y0 + y1) / 2, y1 - y0, true);
      fr(0, y1 - fw / 2, w, false);
      if (kind !== 'door' && y0 > 0) fr(0, y0 + fw / 2, w, false);
      if (kind === 'window' || kind === 'slider') {
        var panes = kind === 'slider' ? 4 : (w > 2 ? 2 : 1);
        for (var i = 1; i < panes; i++) fr(-w / 2 + w * i / panes, (y0 + y1) / 2, y1 - y0, true);
        var g = box(horiz ? w : 0.012, y1 - y0, horiz ? 0.012 : w, M.glass, cx, (y0 + y1) / 2, cz);
        g.renderOrder = 3;
        if (kind === 'window' && y0 > 0.5) {
          /* stone sill inside */
          box(horiz ? w + 0.1 : 0.22, 0.03, horiz ? 0.22 : w + 0.1, M.marbleW, cx - (horiz ? 0 : ux * 0) + (horiz ? 0 : 0), y0 - 0.015, cz, false, true);
        }
      }
      if (kind === 'door') {
        /* door leaf, standing open */
        var leaf = mesh(rbox(0.82 * w, 2.03, 0.04, 0.01), M.oakLight, 0, 1.03, 0, true, true);
        var hx = cx - ux * (w / 2 - 0.04), hz = cz - uz * (w / 2 - 0.04);
        var ang = Math.atan2(uz, ux);
        leaf.rotation.y = -ang + (horiz ? 1 : -1) * 1.25;
        leaf.position.set(hx + Math.cos(-leaf.rotation.y) * 0.41 * w, 1.03, hz + Math.sin(-leaf.rotation.y) * 0.41 * w);
        var knob = mesh(keep(new THREE.SphereGeometry(0.025, 10, 8)), M.brass, leaf.position.x, 1.0, leaf.position.z, false);
      }
    }

    /* 6. living + dining */
    function plant(x, z, s, dark) {
      var pts = [];
      for (var i = 0; i <= 8; i++) { var t = i / 8; pts.push(new THREE.Vector2(0.16 + 0.07 * Math.sin(t * Math.PI * 0.9), t * 0.42)); }
      pts.push(new THREE.Vector2(0.001, 0.42));
      var pot = mesh(keep(new THREE.LatheGeometry(pts, 20)), dark ? M.potDark : M.pot, x, 0, z, true, true);
      pot.scale.setScalar(s);
      var leaves = new THREE.InstancedMesh(keep(new THREE.SphereGeometry(0.12, 6, 4)), Math.random() > 0.5 ? M.leaf : M.leaf2, 22);
      var m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), R = rng(Math.round(x * 100 + z * 7));
      for (var k = 0; k < 22; k++) {
        var h = (0.5 + R() * 0.9) * s, a = R() * Math.PI * 2, r = (0.05 + R() * 0.32) * s;
        e.set(R() * 1.2 - 0.6, a, R() * 1.2 - 0.6); q.setFromEuler(e);
        m4.compose(new THREE.Vector3(x + Math.cos(a) * r, 0.42 * s + h, z + Math.sin(a) * r), q, new THREE.Vector3(0.5 * s, 1.7 * s, 0.12 * s));
        leaves.setMatrixAt(k, m4);
      }
      leaves.castShadow = !low;
      root.add(leaves);
      blob(x, z, 0.8 * s, 0.8 * s);
    }
    function pendant(x, z, y, r) {
      var pts = [new THREE.Vector2(0.01, 0.0), new THREE.Vector2(r * 0.3, 0.02), new THREE.Vector2(r * 0.85, -r * 0.45), new THREE.Vector2(r, -r * 0.7)];
      mesh(keep(new THREE.LatheGeometry(pts, 24)), M.brass, x, y, z);
      mesh(keep(new THREE.SphereGeometry(r * 0.28, 12, 8)), M.bulb, x, y - r * 0.45, z);
      mesh(keep(new THREE.CylinderGeometry(0.004, 0.004, H - y, 4)), M.black, x, (H + y) / 2, z);
    }
    function art(mat, x, y, z, w, h, rotY) {
      var g = new THREE.Group();
      var f = new THREE.Mesh(keep(new THREE.BoxGeometry(w + 0.06, h + 0.06, 0.035)), M.frame);
      var p = new THREE.Mesh(keep(new THREE.PlaneGeometry(w, h)), mat);
      p.position.z = 0.019;
      g.add(f); g.add(p);
      g.position.set(x, y, z); g.rotation.y = rotY || 0;
      root.add(g);
    }
    function curtain(x, z, w, along) {
      var g = new THREE.PlaneGeometry(w, 2.55, 28, 1);
      var p = g.attributes.position;
      for (var i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) / w * Math.PI * 7) * 0.05);
      g.computeVertexNormals();
      var m = mesh(g, M.curtain, x, 1.32, z, true, false);
      if (along === 'z') m.rotation.y = Math.PI / 2;
    }
    function chair(x, z, rot) {
      var g = new THREE.Group();
      var seat = new THREE.Mesh(keep(rbox(0.46, 0.07, 0.46, 0.025)), M.sofa); seat.position.y = 0.46;
      var back = new THREE.Mesh(keep(rbox(0.44, 0.42, 0.05, 0.02)), M.walnut); back.position.set(0, 0.72, -0.21);
      g.add(seat); g.add(back);
      [[-0.19, -0.19], [0.19, -0.19], [-0.19, 0.19], [0.19, 0.19]].forEach(function (l) {
        var leg = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.014, 0.012, 0.44, 6)), M.walnut);
        leg.position.set(l[0], 0.22, l[1]); g.add(leg);
      });
      g.traverse(function (o) { if (o.isMesh) { o.castShadow = !low; o.receiveShadow = !low; } });
      g.position.set(x, 0, z); g.rotation.y = rot;
      root.add(g);
    }
    steps.push(function () {
      /* rug + sofa */
      box(3.2, 0.012, 2.3, M.rug, -3.4, 0.006, 2.55, false, true);
      var sx = -3.4, sz = 3.8;
      rb(2.7, 0.4, 0.98, 0.06, M.sofa, sx, 0.24, sz, true);
      rb(2.7, 0.52, 0.24, 0.08, M.sofa, sx, 0.66, sz + 0.37, true);
      rb(0.22, 0.6, 0.98, 0.08, M.sofa, sx - 1.24, 0.36, sz, true);
      rb(0.22, 0.6, 0.98, 0.08, M.sofa, sx + 1.24, 0.36, sz, true);
      rb(1.1, 0.16, 0.74, 0.07, M.sofa, sx - 0.56, 0.5, sz - 0.07, true);
      rb(1.1, 0.16, 0.74, 0.07, M.sofa, sx + 0.56, 0.5, sz - 0.07, true);
      var c1 = rb(0.46, 0.42, 0.14, 0.07, M.cushion, sx - 0.85, 0.78, sz + 0.2, true); c1.rotation.set(-0.25, 0.25, 0.05);
      var c2 = rb(0.44, 0.4, 0.14, 0.07, M.cushion2, sx + 0.88, 0.78, sz + 0.2, true); c2.rotation.set(-0.25, -0.2, -0.06);
      [[-1.2, -0.4], [1.2, -0.4], [-1.2, 0.4], [1.2, 0.4]].forEach(function (l) {
        mesh(keep(new THREE.CylinderGeometry(0.02, 0.015, 0.06, 6)), M.blackMetal, sx + l[0], 0.03, sz + l[1]);
      });
      blob(sx, sz, 3.3, 1.5);
      /* coffee table: marble disc on a dark drum */
      mesh(keep(new THREE.CylinderGeometry(0.52, 0.52, 0.035, 40)), M.marble, -3.4, 0.4, 2.55, true, true);
      mesh(keep(new THREE.CylinderGeometry(0.26, 0.3, 0.38, 24)), M.blackMetal, -3.4, 0.19, 2.55, true);
      blob(-3.4, 2.55, 1.3, 1.3);
      mesh(keep(new THREE.CylinderGeometry(0.08, 0.06, 0.16, 16)), M.ceramic, -3.25, 0.5, 2.45, true);
      rb(0.3, 0.05, 0.22, 0.01, M.oakLight, -3.6, 0.44, 2.7, true);
      /* TV wall: walnut console + screen */
      rb(2.4, 0.42, 0.42, 0.02, M.walnut, -3.4, 0.36, 0.3, true);
      box(1.55, 0.88, 0.035, M.screen, -3.4, 1.32, 0.1, false);
      box(2.6, 2.1, 0.03, M.walnut, -3.4, 1.35, 0.085, false, true);
      blob(-3.4, 0.35, 2.7, 0.8);
      /* floor lamp */
      mesh(keep(new THREE.CylinderGeometry(0.14, 0.16, 0.02, 24)), M.blackMetal, -5.35, 0.01, 4.1);
      mesh(keep(new THREE.CylinderGeometry(0.012, 0.012, 1.5, 6)), M.blackMetal, -5.35, 0.76, 4.1);
      mesh(keep(new THREE.CylinderGeometry(0.2, 0.25, 0.3, 24, 1, true)), M.lampShade, -5.35, 1.55, 4.1);
      plant(-5.45, 0.55, 1.15, false);
      plant(0.95, 4.05, 0.9, true);
      art(M.art1, -5.92, 1.5, 1.25, 1.1, 0.8, Math.PI / 2);
      curtain(-5.62, 4.33, 0.55);
      curtain(0.72, 4.33, 0.55);
      /* dining */
      rb(1.7, 0.05, 0.92, 0.02, M.walnut, -0.15, 0.75, 2.6, true);
      [[-0.75, -0.36], [0.75, -0.36], [-0.75, 0.36], [0.75, 0.36]].forEach(function (l) {
        box(0.05, 0.72, 0.05, M.walnut, -0.15 + l[0], 0.36, 2.6 + l[1], true);
      });
      blob(-0.15, 2.6, 2.4, 1.8);
      chair(-0.55, 2.0, 0); chair(0.25, 2.0, 0);
      chair(-0.55, 3.2, Math.PI); chair(0.25, 3.2, Math.PI);
      mesh(keep(new THREE.CylinderGeometry(0.12, 0.09, 0.12, 20)), M.ceramic, -0.15, 0.84, 2.6, true);
      pendant(-0.45, 2.6, 1.6, 0.22); pendant(0.15, 2.6, 1.6, 0.22);
    });

    /* 7. kitchen + bath */
    steps.push(function () {
      rb(0.62, 0.86, 2.55, 0.01, M.cabinet, 5.62, 0.45, 3.15, true);
      rb(3.4, 0.86, 0.62, 0.01, M.cabinet, 3.75, 0.45, 4.12, true);
      box(0.66, 0.04, 2.6, M.marble, 5.6, 0.9, 3.15, true, true);
      box(3.45, 0.04, 0.66, M.marble, 3.72, 0.9, 4.1, true, true);
      box(0.02, 0.62, 2.55, M.marble, 5.92, 1.23, 3.15, false, true);
      rb(0.36, 0.72, 2.55, 0.01, M.cabinetLight, 5.75, 1.95, 3.15, true);
      box(0.56, 0.008, 0.5, M.screen, 5.6, 0.925, 2.55, false);
      box(0.56, 0.12, 0.42, M.steel, 3.3, 0.86, 4.12, false);
      mesh(keep(new THREE.TorusGeometry(0.1, 0.012, 6, 16, Math.PI)), M.steel, 3.3, 1.0, 4.3).rotation.y = Math.PI / 2;
      /* island + stools + pendants */
      rb(1.7, 0.88, 0.78, 0.015, M.cabinetLight, 3.05, 0.45, 2.85, true);
      box(1.8, 0.04, 0.9, M.marble, 3.05, 0.91, 2.85, true, true);
      blob(3.05, 2.85, 2.3, 1.4);
      [2.6, 3.5].forEach(function (x) {
        mesh(keep(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 20)), M.oakLight, x, 0.68, 2.2, true);
        mesh(keep(new THREE.CylinderGeometry(0.015, 0.015, 0.66, 6)), M.blackMetal, x, 0.33, 2.2, true);
      });
      pendant(2.6, 2.85, 1.75, 0.16); pendant(3.5, 2.85, 1.75, 0.16);
      plant(5.65, 4.12 - 0.05, 0.45, true);
      /* bath */
      rb(0.5, 0.82, 1.1, 0.01, M.walnut, 5.72, 0.5, 0.95, true);
      box(0.54, 0.04, 1.14, M.marbleW, 5.72, 0.93, 0.95, true);
      mesh(keep(new THREE.CylinderGeometry(0.2, 0.17, 0.1, 24)), M.ceramic, 5.72, 1.0, 0.95);
      box(0.02, 0.95, 0.9, M.mirror, 5.92, 1.6, 0.95, false);
      rb(0.4, 0.42, 0.6, 0.12, M.ceramic, 4.35, 0.21, 1.48, true);
      box(0.01, 2.0, 0.9, M.glass, 4.9, 1.0, 0.45, false).renderOrder = 3;
    });

    /* 8. bedrooms */
    function bedSet(x, z, w, duvetMat, rugMat, artMat) {
      box(w + 1.1, 0.012, 2.6, rugMat, x, 0.006, z + 0.15, false, true);
      rb(w + 0.1, 0.28, 2.12, 0.02, M.walnut, x, 0.16, z, true);
      rb(w, 0.24, 2.0, 0.06, M.linen, x, 0.42, z + 0.01, true);
      rb(w + 0.06, 0.08, 1.35, 0.04, duvetMat, x, 0.56, z + 0.38, true);
      var p1 = rb(w * 0.42, 0.14, 0.4, 0.07, M.linen, x - w * 0.24, 0.6, z - 0.72, true); p1.rotation.x = -0.25;
      var p2 = rb(w * 0.42, 0.14, 0.4, 0.07, M.linen, x + w * 0.24, 0.6, z - 0.72, true); p2.rotation.x = -0.25;
      rb(w + 0.3, 1.1, 0.1, 0.04, M.sofaDark, x, 0.75, z - 1.06, true);
      blob(x, z, w + 0.8, 2.6);
      [-1, 1].forEach(function (s) {
        var tx = x + s * (w / 2 + 0.38);
        rb(0.45, 0.5, 0.4, 0.015, M.walnut, tx, 0.27, z - 0.8, true);
        mesh(keep(new THREE.CylinderGeometry(0.06, 0.08, 0.26, 16)), M.ceramic, tx, 0.65, z - 0.8, true);
        mesh(keep(new THREE.CylinderGeometry(0.11, 0.14, 0.17, 20, 1, true)), M.lampShade, tx, 0.86, z - 0.8);
      });
      if (artMat) art(artMat, x, 1.75, z - 1.12 - 0.0, w * 0.75, 0.5, 0);
    }
    steps.push(function () {
      bedSet(-3.5, -3.2, 1.8, M.duvet, M.rug, M.art2);
      rb(0.62, 2.3, 1.9, 0.01, M.oakLight, -5.64, 1.16, -1.15, true);
      bedSet(1.0, -3.25, 1.5, M.duvet2, M.rug2, M.art3);
      plant(2.55, -0.55, 0.8, false);
      bedSet(4.55, -3.3, 1.2, M.duvet, M.rug, null);
      rb(1.1, 0.04, 0.55, 0.01, M.oakLight, 5.4, 0.75, -0.55, true);
      box(0.04, 0.72, 0.5, M.blackMetal, 4.9, 0.37, -0.55, true);
      box(0.04, 0.72, 0.5, M.blackMetal, 5.9, 0.37, -0.55, true);
      chair(5.25, -1.1, 0);
      curtain(-3.5, -4.33, 0.5); curtain(1.2, -4.33, 0.5);
    });

    /* 9. balcony */
    steps.push(function () {
      box(7.5, 1.02, 0.02, M.glass, -2.25, 0.55, 6.18, false).renderOrder = 3;
      box(7.55, 0.04, 0.06, M.steel, -2.25, 1.07, 6.18, false);
      box(0.02, 1.02, 1.7, M.glass, -5.99, 0.55, 5.35, false).renderOrder = 3;
      box(0.02, 1.02, 1.7, M.glass, 1.49, 0.55, 5.35, false).renderOrder = 3;
      [[-4.3, 0.4], [-3.2, -0.4]].forEach(function (c) {
        var g = new THREE.Group();
        var s = new THREE.Mesh(keep(rbox(0.65, 0.1, 1.3, 0.04)), M.sofa); s.position.y = 0.32; s.rotation.x = 0;
        var b = new THREE.Mesh(keep(rbox(0.65, 0.08, 0.6, 0.04)), M.sofa); b.position.set(0, 0.55, -0.55); b.rotation.x = 0.9;
        var f = new THREE.Mesh(keep(new THREE.BoxGeometry(0.62, 0.26, 1.25)), M.walnut); f.position.y = 0.14;
        g.add(f); g.add(s); g.add(b);
        g.position.set(c[0], 0, 5.4); g.rotation.y = Math.PI + c[1] * 0.3;
        g.traverse(function (o) { if (o.isMesh) { o.castShadow = !low; o.receiveShadow = !low; } });
        root.add(g);
      });
      mesh(keep(new THREE.CylinderGeometry(0.25, 0.25, 0.04, 24)), M.oakLight, -3.75, 0.42, 5.6, true);
      mesh(keep(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 8)), M.blackMetal, -3.75, 0.2, 5.6);
      plant(0.9, 5.7, 1.0, true);
      plant(-5.5, 5.75, 0.8, false);
    });

    /* 10. tower, neighbours, podium, landscape, city */
    var FLOORS = 14, ST = 3.15;
    var TOP = 0, BASE = -FLOORS * ST;
    steps.push(function () {
      var W = 27, Z0 = -4.7, Z1 = 6.4, D = Z1 - Z0, CZ = (Z0 + Z1) / 2;
      /* neighbours on this level: closed apartments with roofs */
      [[-9.75, 6.5], [9.75, 6.5]].forEach(function (n) {
        box(n[1], 2.9, D - 1.7, M.facadeN, n[0], 1.45, CZ - 0.85, true, true);
        box(n[1] + 0.3, 0.22, D - 1.5, M.ghostRoof, n[0], 2.98, CZ - 0.85, true, true);
        box(n[1], 0.2, 1.7, M.slab, n[0], -0.1, Z1 - 0.85, false, true);
        box(n[1], 1.0, 0.02, M.glass, n[0], 0.55, Z1, false).renderOrder = 3;
      });
      /* tower body: glazing inset behind white slab edges */
      var body = box(W - 0.6, -BASE - 0.4, D - 1.9, M.facade, 0, (BASE - 0.4) / 2, CZ - 0.95, false, false);
      var bodyUV = body.geometry.attributes.uv;
      for (var i = 0; i < bodyUV.count; i++) bodyUV.setXY(i, bodyUV.getX(i) * 3.4, bodyUV.getY(i) * FLOORS / 8);
      bodyUV.needsUpdate = true;
      var slabG = keep(new THREE.BoxGeometry(W, 0.3, D));
      var slabs = new THREE.InstancedMesh(slabG, M.slab, FLOORS);
      var balG = keep(new THREE.BoxGeometry(W - 0.2, 1.0, 0.02));
      var rails = new THREE.InstancedMesh(balG, M.glass, FLOORS);
      var m4 = new THREE.Matrix4();
      for (var f = 0; f < FLOORS; f++) {
        m4.makeTranslation(0, -f * ST - 0.18, CZ);   /* top sits 3 cm under the oak floor */
        slabs.setMatrixAt(f, m4);
        m4.makeTranslation(0, -f * ST - 0.15 - ST + 0.65, Z1);
        rails.setMatrixAt(f, m4);
      }
      rails.renderOrder = 3;
      root.add(slabs); root.add(rails);
      /* vertical fins */
      var finG = keep(new THREE.BoxGeometry(0.18, -BASE, 0.5));
      var fins = new THREE.InstancedMesh(finG, M.slab, 12);
      for (var k = 0; k < 12; k++) {
        var fx = -W / 2 + 0.1 + k * (W - 0.2) / 11;
        m4.makeTranslation(fx, BASE / 2, k % 2 ? Z1 - 0.2 : Z0 + 0.2);
        fins.setMatrixAt(k, m4);
      }
      root.add(fins);
      /* crown: a parapet above the neighbours */
      box(W + 0.4, 0.6, 0.3, M.slab, 0, 3.3, Z0, false);
      /* podium with pool deck */
      var PY = BASE - 4;
      box(56, 4, 42, M.concrete, 0, PY + 2 - 0.0, 2, false, true);
      box(54, 2.6, 40, M.facade, 0, PY + 1.3, 2, false);
      box(58, 0.3, 44, M.paving, 0, BASE + 0.15, 2, false, true);
      box(20, 0.1, 8, M.water, -8, BASE + 0.32, 15, false);
      box(21, 0.25, 9, M.slab, -8, BASE + 0.18, 15, false, true);
      /* trees on the deck and around */
      var treeG = keep(new THREE.SphereGeometry(1, 10, 8)), trunkG = keep(new THREE.CylinderGeometry(0.12, 0.16, 1, 6));
      var R = rng(77), trees = [], N = low ? 26 : 48;
      for (var t = 0; t < N; t++) {
        var onDeck = t < 14;
        var tx = onDeck ? -26 + R() * 52 : (R() < 0.5 ? -1 : 1) * (32 + R() * 16);
        var tz = onDeck ? (R() < 0.5 ? -16 + R() * 4 : 18 + R() * 4) : -24 + R() * 56;
        if (onDeck && Math.abs(tx) < 14 && tz < 10 && tz > -6) continue;
        trees.push([tx, tz, onDeck ? BASE + 0.3 : PY, 1.2 + R() * 1.4]);
      }
      var crowns = new THREE.InstancedMesh(treeG, M.tree, trees.length), trunks = new THREE.InstancedMesh(trunkG, M.trunk, trees.length);
      trees.forEach(function (tr, j) {
        var s = tr[3];
        m4.compose(new THREE.Vector3(tr[0], tr[2] + 1.6 * s, tr[1]), new THREE.Quaternion(), new THREE.Vector3(s, s * 1.2, s));
        crowns.setMatrixAt(j, m4);
        m4.compose(new THREE.Vector3(tr[0], tr[2] + 0.6 * s, tr[1]), new THREE.Quaternion(), new THREE.Vector3(s, 1.2 * s, s));
        trunks.setMatrixAt(j, m4);
      });
      root.add(crowns); root.add(trunks);
      /* ground, roads */
      var ground = box(900, 0.2, 900, M.grass, 0, PY - 0.1, 0, false, true);
      ground.material = M.grass;
      box(900, 0.05, 12, M.road, 0, PY + 0.02, 34, false);
      box(12, 0.05, 900, M.road, 46, PY + 0.02, 0, false);
      /* dusk city: instanced blocks in a ring */
      var cityG = keep(new THREE.BoxGeometry(1, 1, 1));
      var bu = cityG.attributes.uv, bn = cityG.attributes.normal;
      for (var u = 0; u < bu.count; u++) { if (Math.abs(bn.getY(u)) > 0.5) bu.setXY(u, 0, 0); }
      var CN = low ? 120 : 260, cityM = new THREE.InstancedMesh(cityG, M.city, CN), RC = rng(5);
      for (var c = 0; c < CN; c++) {
        var ang = RC() * Math.PI * 2, rad = 110 + RC() * 300;
        var cw = 10 + RC() * 22, ch = 12 + Math.pow(RC(), 2) * 90, cd = 10 + RC() * 22;
        m4.compose(new THREE.Vector3(Math.cos(ang) * rad, PY + ch / 2, Math.sin(ang) * rad),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, RC() * 3, 0)), new THREE.Vector3(cw, ch, cd));
        cityM.setMatrixAt(c, m4);
      }
      root.add(cityM);
    });

    /* ------------------------------------------------------- stations */
    function v3(x, y, z) { return new THREE.Vector3(x, y, z); }
    var aspect = 1.3;
    function station(i, P, L) {
      var t = Math.tan((50 / 2) * Math.PI / 180), a = aspect;
      if (i === 0) { P.set(-5.3, 1.6, 2.75); L.set(-0.6, 1.3, 4.6); return { fov: 64, exp: 1.0 }; }
      if (i === 1) { P.set(-2.2, 1.6, 1.15); L.set(4.6, 1.15, 3.3); return { fov: 62, exp: 1.0 }; }
      if (i === 2) {
        var h = Math.max(7.6 / t, 7.6 / (t * a)) * 0.96;
        P.set(0, h, 1.0); L.set(0, 0, 0.95); return { fov: 50, exp: 1.0 };
      }
      if (i === 3) {
        var d = Math.max(17.5, 17.5 * 1.15 / Math.min(a, 1.15));
        P.set(1, 0.86, 1.15).normalize().multiplyScalar(d); L.set(0, 0.4, 0.9); return { fov: 50, exp: 1.0 };
      }
      var d2 = Math.max(78, 78 * 1.15 / Math.min(a, 1.15));
      P.set(1.0, 0.3, 1.25).normalize().multiplyScalar(d2); P.y += -14; L.set(0, -21, 2); return { fov: 46, exp: 0.95 };
    }
    var PA = v3(), PB = v3(), LA = v3(), LB = v3(), P = v3(), L = v3();
    function smoother(t) { return t * t * t * (t * (t * 6 - 15) + 10); }

    var api = {
      stations: 5,
      renderer: renderer,
      resize: function (w, h, dpr) {
        renderer.setPixelRatio(dpr || 1);
        renderer.setSize(w, h, false);
        aspect = w / h;
        camera.aspect = aspect;
        camera.updateProjectionMatrix();
      },
      place: function (v, px, py) {
        var i = Math.floor(Math.max(0, Math.min(3.9999, v)));
        var f = smoother(Math.max(0, Math.min(1, v - i)));
        var sa = station(i, PA, LA), sb = station(i + 1, PB, LB);
        P.lerpVectors(PA, PB, f);
        L.lerpVectors(LA, LB, f);
        var inside = v < 1.6;
        var par = inside ? 0.45 : 1.6;
        camera.position.copy(P);
        camera.lookAt(L.x + (px || 0) * par, L.y - (py || 0) * par * 0.5, L.z);
        var fov = sa.fov + (sb.fov - sa.fov) * f;
        if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
        renderer.toneMappingExposure = sa.exp + (sb.exp - sa.exp) * f;
        if (ceiling) ceiling.visible = camera.position.y < 2.45;
      },
      render: function () { renderer.render(scene, camera); },
      dispose: function () {
        disposables.forEach(function (d) { try { d.dispose(); } catch (e) { /* ignore */ } });
        try { renderer.dispose(); } catch (e2) { /* ignore */ }
      }
    };

    return new Promise(function (resolve, reject) {
      var k = 0;
      function next() {
        if (k >= steps.length) {
          renderer.shadowMap.needsUpdate = true;
          resolve(api);
          return;
        }
        try { steps[k++](); } catch (e) { reject(e); return; }
        setTimeout(next, 0);
      }
      next();
    });
  }

  window.SPECTER_PROPERTY_SCENE = { create: create };
})();
