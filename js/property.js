/* =========================================================================
   SPECTER AUTOMATIONS — property.js
   04 · 3D PROPERTY EXPERIENCES

   1. Walkthrough: one illustrative apartment built from a few dozen boxes in
      Three.js (the same r128 build the hero uses). Scroll position through the
      five steps scrubs the camera through five stations: entrance, living
      room, top-down plan, dollhouse cut-away, building overview.
      - renders only while the section is on screen and only when the camera
        actually moved (no idle frames), through SPECTER.raf (no extra loop);
      - prefers-reduced-motion: no scrubbing, the view snaps to the station of
        the active step;
      - no WebGL: an SVG plan of the same apartment is drawn instead.
   2. Floor plate: six units drawn as SVG; hover / tap / keyboard shows the
      unit's details, chips filter by BHK. All data is placeholder.

   Loads after app.js (deferred, in order), so window.SPECTER normally exists.
   It also runs without GSAP, Lenis or Three — each piece degrades on its own.
   ========================================================================= */
(function () {
  'use strict';

  var WA = '919513578910';
  var doc = document;

  function q(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function waLink(text) { return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text); }

  /* ------------------------------------------------------------------ data
     One apartment, metres, origin at its centre. x: left → right,
     z: back (bedrooms) → front (living room, balcony). */
  var WALL_H = 2.7, WALL_T = 0.14;
  var WALLS = [
    /* exterior */
    [-6, -4.5, 6, -4.5], [6, -4.5, 6, 4.5], [1.5, 4.5, 6, 4.5],
    [-6, 4.5, -5.2, 4.5], [0.6, 4.5, 1.5, 4.5],           /* sliding door gap */
    [-6, -4.5, -6, 2.3], [-6, 3.3, -6, 4.5],               /* entrance gap   */
    /* bedroom line, with three doors */
    [-6, 0, -2.3, 0], [-1.4, 0, 1.9, 0], [2.8, 0, 3.1, 0], [3.5, 0, 6, 0],
    [-1, -4.5, -1, 0], [3, -4.5, 3, 0],
    /* bath */
    [3.6, 0, 3.6, 0.6], [3.6, 1.4, 3.6, 1.8], [3.6, 1.8, 6, 1.8],
    /* kitchen return */
    [1.5, 3.9, 1.5, 4.5]
  ];
  /* [x, y, z, w, h, d, material] — centre position, size */
  var FURNITURE = [
    [-3.6, 0.01, 2.6, 3.0, 0.02, 2.1, 'rug'],
    [-3.6, 0.42, 3.75, 2.6, 0.84, 0.9, 'fabric'],
    [-3.6, 0.2, 2.5, 1.1, 0.4, 0.6, 'wood'],
    [-3.6, 0.3, 0.27, 2.2, 0.6, 0.4, 'wood'],
    [-0.2, 0.38, 2.6, 1.6, 0.76, 0.9, 'wood'],
    [5.65, 0.45, 3.15, 0.6, 0.9, 2.5, 'stone'],
    [3.75, 0.45, 4.15, 3.3, 0.9, 0.6, 'stone'],
    [3.3, 0.45, 2.85, 1.4, 0.9, 0.7, 'stone'],
    [-3.5, 0.28, -3.2, 2.0, 0.56, 2.1, 'bed'],
    [-5.55, 1.05, -1.4, 0.7, 2.1, 1.8, 'wood'],
    [1.0, 0.28, -3.3, 1.6, 0.56, 2.0, 'bed'],
    [4.5, 0.28, -3.4, 1.4, 0.56, 1.9, 'bed'],
    [4.8, 0.45, 0.33, 1.1, 0.9, 0.5, 'stone']
  ];
  var ROOMS = ['Entrance', 'Living room', 'Floor plan', 'Cut-away', 'Building overview'];

  var UNITS = [
    { id: '12A', bhk: 3, area: '1,280 sq ft', facing: 'North-east', balc: 2, status: 'avail', x: 20,  y: 20,  w: 320, h: 200, row: 'top' },
    { id: '12B', bhk: 2, area: '940 sq ft',   facing: 'North',      balc: 1, status: 'sold',  x: 350, y: 20,  w: 260, h: 200, row: 'top' },
    { id: '12C', bhk: 3, area: '1,310 sq ft', facing: 'North-west', balc: 2, status: 'hold',  x: 620, y: 20,  w: 320, h: 200, row: 'top' },
    { id: '12D', bhk: 2, area: '905 sq ft',   facing: 'South-east', balc: 1, status: 'avail', x: 20,  y: 300, w: 260, h: 200, row: 'bot' },
    { id: '12E', bhk: 4, area: '1,720 sq ft', facing: 'South',      balc: 3, status: 'avail', x: 290, y: 300, w: 380, h: 200, row: 'bot' },
    { id: '12F', bhk: 2, area: '925 sq ft',   facing: 'South-west', balc: 1, status: 'avail', x: 680, y: 300, w: 260, h: 200, row: 'bot' }
  ];
  var STATUS = { avail: 'Available', hold: 'On hold', sold: 'Sold' };

  function init() {
    var section = q('#property');
    if (!section || section.__propInit) return;
    section.__propInit = true;

    var S = window.SPECTER || null;
    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!((mq && mq.matches) || (S && S.reducedMotion));
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', function (e) { reduced = e.matches; snap = true; markDirty(); });
    }

    function scrollToY(y) {
      var lenis = S && S.lenis;
      if (lenis && typeof lenis.scrollTo === 'function') {
        try { lenis.scrollTo(y, { duration: reduced ? 0 : 1.2 }); return; } catch (e) { /* fall through */ }
      }
      window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
    }

    /* ----------------------------------------------------------- CTA links */
    qa('[data-prop-wa]', section).forEach(function (a) {
      a.href = waLink('Hi Specter Automations, I saw the 3D Property section on your site and would like to talk about a real estate project.');
    });

    /* ======================================================= SHOWCASE */
    var show = q('[data-prop-show]', section);
    var steps = qa('[data-prop-step]', section);
    var stops = qa('[data-prop-go]', section);
    var roomEl = q('[data-prop-room]', section);
    var idxEl = q('[data-prop-idx]', section);
    var barEl = q('[data-prop-bar]', section);
    var canvas = q('[data-prop-canvas]', section);
    var fallback = q('[data-prop-fallback]', section);
    var view = q('[data-prop-view]', section);

    var centers = [];          /* page-Y centre of each step */
    var target = 0;            /* station index from scroll, 0..4 (float) */
    var cur = 0;               /* damped value the camera uses */
    var active = -1;
    var visible = false;
    var dirty = true;
    var snap = true;

    function measure() {
      var y = window.pageYOffset || 0;
      centers = steps.map(function (s) {
        var r = s.getBoundingClientRect();
        return r.top + y + r.height / 2;
      });
      markDirty();
    }
    function anchorY() {
      /* on narrow screens the sticky view covers the top ~45%, so the text a
         visitor is reading sits lower in the viewport */
      var narrow = window.innerWidth <= 900;
      return (window.pageYOffset || 0) + window.innerHeight * (narrow ? 0.74 : 0.5);
    }
    function readTarget() {
      if (!centers.length) return 0;
      var a = anchorY(), n = centers.length;
      if (a <= centers[0]) return 0;
      if (a >= centers[n - 1]) return n - 1;
      for (var i = 0; i < n - 1; i++) {
        if (a < centers[i + 1]) return i + (a - centers[i]) / (centers[i + 1] - centers[i]);
      }
      return n - 1;
    }
    function setActive(i) {
      if (i === active) return;
      active = i;
      steps.forEach(function (s, k) { s.classList.toggle('is-on', k === i); });
      stops.forEach(function (b, k) {
        b.classList.toggle('is-on', k === i);
        if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
      });
      if (roomEl) roomEl.textContent = ROOMS[i] || '';
      if (idxEl) idxEl.textContent = '0' + (i + 1);
    }
    function markDirty() { dirty = true; }

    stops.forEach(function (b) {
      b.addEventListener('click', function () {
        var i = +b.getAttribute('data-prop-go');
        if (!centers.length) measure();
        var narrow = window.innerWidth <= 900;
        scrollToY(centers[i] - window.innerHeight * (narrow ? 0.74 : 0.5));
      });
    });

    /* ------------------------------------------------------------ 3D scene */
    var THREE = window.THREE;
    var gl = null;   /* { renderer, scene, camera, ... } once built */

    function smoother(t) { return t * t * t * (t * (t * 6 - 15) + 10); }

    function buildScene() {
      if (!THREE || !canvas) return null;
      var renderer;
      try {
        var test = canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
        if (!test) return null;
        renderer = new THREE.WebGLRenderer({ canvas: canvas, context: test, antialias: true, alpha: true, powerPreference: 'low-power' });
      } catch (e) { return null; }

      var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 1.75));
      renderer.setClearColor(0x000000, 0);

      var scene = new THREE.Scene();
      scene.fog = new THREE.Fog(0x090706, 40, 140);
      var camera = new THREE.PerspectiveCamera(60, 1, 0.05, 400);

      scene.add(new THREE.HemisphereLight(0xfff3e2, 0x2a2420, 0.78));
      var sun = new THREE.DirectionalLight(0xfff8ee, 0.62);
      sun.position.set(-8, 14, 10);
      scene.add(sun);

      var M = {
        wall:   new THREE.MeshLambertMaterial({ color: 0xc9bfae }),
        floor:  new THREE.MeshLambertMaterial({ color: 0x6d5a46 }),
        bedfl:  new THREE.MeshLambertMaterial({ color: 0x5a4b3e }),
        tile:   new THREE.MeshLambertMaterial({ color: 0x8c8478 }),
        deck:   new THREE.MeshLambertMaterial({ color: 0x4a4038 }),
        rug:    new THREE.MeshLambertMaterial({ color: 0x3d4a52 }),
        fabric: new THREE.MeshLambertMaterial({ color: 0x7b93a1 }),
        wood:   new THREE.MeshLambertMaterial({ color: 0x8a6a4c }),
        stone:  new THREE.MeshLambertMaterial({ color: 0xb4ab9c }),
        bed:    new THREE.MeshLambertMaterial({ color: 0xd8cfc0 }),
        glass:  new THREE.MeshBasicMaterial({ color: 0x8eb4c8, transparent: true, opacity: 0.14, depthWrite: false }),
        ghost:  new THREE.MeshBasicMaterial({ color: 0xc9b79a, transparent: true, opacity: 0.05, depthWrite: false })
      };
      var EDGE = new THREE.LineBasicMaterial({ color: 0x8eb4c8, transparent: true, opacity: 0.55 });
      var EDGE_SOFT = new THREE.LineBasicMaterial({ color: 0xc9b79a, transparent: true, opacity: 0.22 });
      var EDGE_FAINT = new THREE.LineBasicMaterial({ color: 0xc9b79a, transparent: true, opacity: 0.16 });
      var EDGE_TOWER = new THREE.LineBasicMaterial({ color: 0x8eb4c8, transparent: true, opacity: 0.3 });

      var model = new THREE.Group();
      scene.add(model);

      function box(x, y, z, w, h, d, mat, edges) {
        var g = new THREE.BoxGeometry(w, h, d);
        var m = new THREE.Mesh(g, mat);
        m.position.set(x, y, z);
        model.add(m);
        if (edges) {
          var e = new THREE.LineSegments(new THREE.EdgesGeometry(g), edges);
          e.position.copy(m.position);
          model.add(e);
        }
        return m;
      }

      /* floors */
      box(0, -0.06, 2.25, 12, 0.12, 4.5, M.floor, EDGE_SOFT);
      box(0, -0.06, -2.25, 12, 0.12, 4.5, M.bedfl, null);
      box(4.8, 0.005, 0.9, 2.4, 0.01, 1.8, M.tile, null);
      box(-2.25, -0.08, 5.35, 7.5, 0.12, 1.7, M.deck, EDGE_SOFT);

      /* walls */
      WALLS.forEach(function (w) {
        var dx = w[2] - w[0], dz = w[3] - w[1];
        var len = Math.sqrt(dx * dx + dz * dz);
        var horiz = Math.abs(dx) > Math.abs(dz);
        box((w[0] + w[2]) / 2, WALL_H / 2, (w[1] + w[3]) / 2,
          horiz ? len + WALL_T : WALL_T, WALL_H, horiz ? WALL_T : len + WALL_T, M.wall, EDGE);
      });

      /* glazing: sliding door + balcony rail */
      box(-2.3, 1.2, 4.5, 5.8, 2.4, 0.03, M.glass, EDGE_SOFT);
      box(-2.25, 0.55, 6.2, 7.5, 1.1, 0.03, M.glass, EDGE_SOFT);
      box(-6, 0.55, 5.35, 0.03, 1.1, 1.7, M.glass, null);
      box(1.5, 0.55, 5.35, 0.03, 1.1, 1.7, M.glass, null);

      FURNITURE.forEach(function (f) { box(f[0], f[1], f[2], f[3], f[4], f[5], M[f[6]], null); });

      /* neighbours on the same floor: ghosted volumes */
      box(-9.6, WALL_H / 2, 0, 7, WALL_H, 9, M.ghost, EDGE_FAINT);
      box(9.6, WALL_H / 2, 0, 7, WALL_H, 9, M.ghost, EDGE_FAINT);
      box(0, WALL_H / 2, -7.6, 26.2, WALL_H, 6, M.ghost, EDGE_FAINT);

      /* the tower below: one outline per floor, plus the corner columns */
      var plate = new THREE.EdgesGeometry(new THREE.BoxGeometry(26.2, 0.02, 21.2));
      var floors = 11, storey = 3;
      for (var i = 1; i <= floors; i++) {
        var l = new THREE.LineSegments(plate, EDGE_TOWER);
        l.position.set(0, -i * storey, -2.6);
        model.add(l);
      }
      var colPts = [];
      [[-13.1, -13.2], [13.1, -13.2], [-13.1, 8], [13.1, 8]].forEach(function (c) {
        colPts.push(new THREE.Vector3(c[0], 0, c[1]), new THREE.Vector3(c[0], -floors * storey, c[1]));
      });
      model.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(colPts), EDGE_TOWER));
      /* the tower's body as a faint volume, so the overview reads as a building */
      var body = new THREE.Mesh(new THREE.BoxGeometry(26.2, floors * storey, 21.2), M.ghost);
      body.position.set(0, -floors * storey / 2, -2.6);
      model.add(body);
      var grid = new THREE.GridHelper(120, 40, 0x6e665c, 0x2a2420);
      grid.position.y = -floors * storey - 0.02;
      grid.material.transparent = true;
      grid.material.opacity = 0.35;
      model.add(grid);

      return { renderer: renderer, scene: scene, camera: camera, w: 0, h: 0, aspect: 1 };
    }

    /* camera stations; distances for the outside views fit the aspect */
    var P0 = { x: 0, y: 0, z: 0 }, L0 = { x: 0, y: 0, z: 0 };
    function station(i, out, look) {
      var a = gl ? gl.aspect : 1.2;
      var t = Math.tan((50 / 2) * Math.PI / 180);
      if (i === 0) { set(out, -5.45, 1.55, 2.8); set(look, -0.4, 1.25, 1.6); return 62; }
      if (i === 1) { set(out, -1.6, 1.6, 1.3); set(look, 3.9, 1.05, 3.6); return 62; }
      if (i === 2) {
        var h = Math.max(7.2 / t, 7.4 / (t * a)) * 0.98;
        set(out, 0, h, 0.95); set(look, 0, 0, 0.9); return 50;
      }
      if (i === 3) {
        var d = Math.max(17, 17 * 1.15 / Math.min(a, 1.15));
        norm(out, 1, 0.92, 1.18, d); set(look, 0, 0.2, 0.8); return 50;
      }
      var d2 = Math.max(50, 50 * 1.1 / Math.min(a, 1.1));
      norm(out, 1.05, 0.42, 1.3, d2); out.y -= 8; set(look, 0, -13.5, -2); return 50;
    }
    function set(o, x, y, z) { o.x = x; o.y = y; o.z = z; }
    function norm(o, x, y, z, len) {
      var l = Math.sqrt(x * x + y * y + z * z);
      o.x = x / l * len; o.y = y / l * len; o.z = z / l * len;
    }
    var PA = {}, PB = {}, LA = {}, LB = {};
    var ptr = { x: 0, y: 0, tx: 0, ty: 0 };

    function placeCamera(v) {
      var i = Math.floor(clamp(v, 0, 3.9999));
      var f = smoother(clamp(v - i, 0, 1));
      var fa = station(i, PA, LA), fb = station(i + 1, PB, LB);
      P0.x = PA.x + (PB.x - PA.x) * f; P0.y = PA.y + (PB.y - PA.y) * f; P0.z = PA.z + (PB.z - PA.z) * f;
      L0.x = LA.x + (LB.x - LA.x) * f; L0.y = LA.y + (LB.y - LA.y) * f; L0.z = LA.z + (LB.z - LA.z) * f;
      var cam = gl.camera;
      /* a touch of pointer parallax on the look point (fine pointers only) */
      var par = v < 1.5 ? 0.35 : 1.2;
      cam.position.set(P0.x, P0.y, P0.z);
      cam.lookAt(L0.x + ptr.x * par, L0.y - ptr.y * par * 0.5, L0.z);
      var fov = fa + (fb - fa) * f;
      if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    }

    function resize() {
      if (!gl || !view) return;
      var w = Math.max(1, view.clientWidth), h = Math.max(1, view.clientHeight);
      if (w === gl.w && h === gl.h) return;
      gl.w = w; gl.h = h; gl.aspect = w / h;
      gl.renderer.setSize(w, h, false);
      gl.camera.aspect = gl.aspect;
      gl.camera.updateProjectionMatrix();
      markDirty();
    }

    /* SVG plan of the same apartment, for browsers without WebGL */
    function drawFallback() {
      if (!fallback) return;
      var sx = function (x) { return ((x + 6.4) * 40).toFixed(1); };
      var sz = function (z) { return ((z + 4.9) * 40).toFixed(1); };
      var p = ['<svg viewBox="0 0 512 460" role="img" aria-label="Plan of the illustrative apartment: three bedrooms, living room, kitchen, bath and balcony">'];
      p.push('<rect x="' + sx(-6) + '" y="' + sz(4.5) + '" width="300" height="68" fill="none" stroke="#C9B79A" stroke-opacity=".35" stroke-dasharray="4 5"/>');
      WALLS.forEach(function (w) {
        p.push('<line x1="' + sx(w[0]) + '" y1="' + sz(w[1]) + '" x2="' + sx(w[2]) + '" y2="' + sz(w[3]) + '" stroke="#ECE4D6" stroke-width="5" stroke-linecap="square"/>');
      });
      FURNITURE.forEach(function (f) {
        if (f[6] === 'rug') return;
        p.push('<rect x="' + sx(f[0] - f[3] / 2) + '" y="' + sz(f[2] - f[5] / 2) + '" width="' + (f[3] * 40).toFixed(1) + '" height="' + (f[5] * 40).toFixed(1) + '" fill="none" stroke="#8EB4C8" stroke-opacity=".7"/>');
      });
      [['Bedroom', -3.5, -1.2], ['Bedroom', 1, -1.2], ['Bedroom', 4.5, -1.2], ['Living', -3.6, 1.6], ['Kitchen', 3.8, 3.6], ['Bath', 4.8, 1.2], ['Balcony', -2.3, 5.5]].forEach(function (r) {
        p.push('<text x="' + sx(r[1]) + '" y="' + sz(r[2]) + '" text-anchor="middle" font-family="JetBrains Mono,monospace" font-size="11" letter-spacing="2" fill="#9a9286">' + r[0].toUpperCase() + '</text>');
      });
      p.push('</svg>');
      fallback.innerHTML = p.join('');
      fallback.hidden = false;
      if (canvas) canvas.style.display = 'none';
    }

    if (show) {
      gl = buildScene();
      if (gl) {
        resize();
        if (window.ResizeObserver) new ResizeObserver(resize).observe(view);
        else window.addEventListener('resize', resize, { passive: true });
        canvas.addEventListener('webglcontextlost', function (e) {
          e.preventDefault(); gl = null; drawFallback();
        }, false);
        var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
        if (fine) {
          view.addEventListener('pointermove', function (e) {
            var r = view.getBoundingClientRect();
            ptr.tx = clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5);
            ptr.ty = clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5);
          }, { passive: true });
          view.addEventListener('pointerleave', function () { ptr.tx = 0; ptr.ty = 0; }, { passive: true });
        }
      } else {
        drawFallback();
      }

      measure();
      window.addEventListener('resize', measure, { passive: true });
      if (S && S.ScrollTrigger && S.ScrollTrigger.addEventListener) S.ScrollTrigger.addEventListener('refresh', measure);
      window.addEventListener('load', measure);

      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (en) {
          en.forEach(function (e) { visible = e.isIntersecting; if (visible) { measure(); snap = true; } });
        }, { rootMargin: '200px 0px' }).observe(show);
      } else {
        visible = true;
      }

      var frame = function (dt) {
        if (!visible) return;
        target = readTarget();
        var goal = reduced ? Math.round(target) : target;
        var k = 1 - Math.exp(-(dt || 0.016) * 4.2);
        var before = cur;
        if (snap || reduced) { cur = goal; snap = false; }
        else cur += (goal - cur) * k;
        if (Math.abs(goal - cur) < 0.0004) cur = goal;

        var pBefore = ptr.x + ptr.y;
        if (!reduced) {
          ptr.x += (ptr.tx - ptr.x) * k;
          ptr.y += (ptr.ty - ptr.y) * k;
        } else { ptr.x = ptr.y = 0; }

        setActive(clamp(Math.round(target), 0, steps.length - 1));
        if (barEl) barEl.style.transform = 'scaleX(' + (target / (steps.length - 1)).toFixed(4) + ')';

        if (!gl) return;
        if (!dirty && before === cur && Math.abs(pBefore - (ptr.x + ptr.y)) < 1e-5) return;
        dirty = false;
        placeCamera(cur);
        gl.renderer.render(gl.scene, gl.camera);
      };

      if (S && typeof S.raf === 'function') S.raf(frame);
      else {
        var last = 0;
        var loop = function (t) { frame(last ? (t - last) / 1000 : 0.016); last = t; requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
      }
    }

    /* ===================================================== FLOOR PLAN */
    var svg = q('[data-prop-svg]', section);
    var card = q('[data-prop-card]', section);
    var cardEmpty = q('[data-prop-card-empty]', section);
    var cardBody = q('[data-prop-card-body]', section);
    var picked = null;
    var unitEls = [];
    var NS = 'http://www.w3.org/2000/svg';

    function sv(tag, attrs, parent) {
      var n = doc.createElementNS(NS, tag);
      for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
      if (parent) parent.appendChild(n);
      return n;
    }

    function drawPlan() {
      if (!svg) return;
      svg.innerHTML = '';
      var g = sv('g', { 'class': 'pp-grid', 'aria-hidden': 'true' }, svg);
      for (var gx = 40; gx < 960; gx += 40) sv('line', { x1: gx, y1: 0, x2: gx, y2: 520 }, g);
      for (var gy = 40; gy < 520; gy += 40) sv('line', { x1: 0, y1: gy, x2: 960, y2: gy }, g);

      var core = sv('g', { 'class': 'pp-core', 'aria-hidden': 'true' }, svg);
      sv('rect', { x: 405, y: 232, width: 150, height: 56, rx: 6 }, core);
      sv('text', { x: 480, y: 265, 'text-anchor': 'middle' }, core).textContent = 'Lifts · Stairs';
      sv('text', { 'class': 'pp-corr', x: 150, y: 265, 'text-anchor': 'middle', 'aria-hidden': 'true' }, svg).textContent = 'Corridor';
      sv('text', { 'class': 'pp-corr', x: 760, y: 265, 'text-anchor': 'middle', 'aria-hidden': 'true' }, svg).textContent = 'Corridor';

      UNITS.forEach(function (u) {
        var label = 'Unit ' + u.id + ', ' + u.bhk + ' BHK, ' + u.area + ', ' + STATUS[u.status];
        var el = sv('g', { 'class': 'pp-unit is-' + u.status, tabindex: '0', role: 'button', 'aria-label': label, 'data-unit': u.id }, svg);
        sv('rect', { 'class': 'pp-shell', x: u.x, y: u.y, width: u.w, height: u.h, rx: 6 }, el);

        /* interior: bedrooms on the outer half, living + kitchen on the corridor side */
        var walls = sv('g', { 'class': 'pp-wall', 'aria-hidden': 'true' }, el);
        var bandY0 = u.row === 'top' ? u.y : u.y + u.h * 0.52;
        var bandY1 = u.row === 'top' ? u.y + u.h * 0.48 : u.y + u.h;
        var midY = u.row === 'top' ? bandY1 : bandY0;
        sv('line', { x1: u.x, y1: midY, x2: u.x + u.w * 0.3, y2: midY }, walls);
        sv('line', { x1: u.x + u.w * 0.42, y1: midY, x2: u.x + u.w, y2: midY }, walls);
        for (var b = 1; b < u.bhk; b++) {
          var bx = u.x + u.w * b / u.bhk;
          sv('line', { x1: bx, y1: bandY0, x2: bx, y2: bandY1 }, walls);
        }
        var ly0 = u.row === 'top' ? midY : u.y, ly1 = u.row === 'top' ? u.y + u.h : midY;
        sv('line', { x1: u.x + u.w * 0.66, y1: ly0, x2: u.x + u.w * 0.66, y2: ly1 }, walls);

        var cy = (ly0 + ly1) / 2;
        sv('text', { 'class': 'pp-id', x: u.x + u.w * 0.33, y: cy + 2, 'text-anchor': 'middle', 'aria-hidden': 'true' }, el).textContent = u.id;
        sv('text', { 'class': 'pp-meta', x: u.x + u.w * 0.33, y: cy + 22, 'text-anchor': 'middle', 'aria-hidden': 'true' }, el).textContent = u.bhk + ' BHK';
        sv('circle', { 'class': 'pp-dot', cx: u.x + u.w - 16, cy: u.y + 16, r: 6 }, el);

        el.__unit = u;
        el.addEventListener('pointerenter', function () { preview(u); el.classList.add('is-hover'); });
        el.addEventListener('pointerleave', function () { el.classList.remove('is-hover'); preview(picked); });
        el.addEventListener('focus', function () { preview(u); });
        el.addEventListener('blur', function () { preview(picked); });
        el.addEventListener('click', function () { pick(u); });
        el.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(u); }
        });
        unitEls.push(el);
      });
    }

    function preview(u) {
      if (!card) return;
      if (!u) {
        if (cardBody) cardBody.hidden = true;
        if (cardEmpty) cardEmpty.hidden = false;
        return;
      }
      if (cardEmpty) cardEmpty.hidden = true;
      if (cardBody) cardBody.hidden = false;
      var f = function (sel, v) { var n = q(sel, card); if (n) n.textContent = v; };
      f('[data-pc-unit]', u.id);
      f('[data-pc-bhk]', u.bhk + ' BHK');
      f('[data-pc-area]', u.area + ' (placeholder)');
      f('[data-pc-facing]', u.facing);
      f('[data-pc-balc]', String(u.balc));
      var st = q('[data-pc-status]', card);
      if (st) { st.textContent = STATUS[u.status]; st.className = 'prop-card__status is-' + u.status; }
      var visit = q('[data-pc-visit]', card);
      if (visit) {
        var sold = u.status === 'sold';
        visit.textContent = sold ? 'Join the waitlist (demo) ↗' : 'Book a site visit (demo) ↗';
        visit.href = waLink('Hi Specter Automations, I was trying the 3D property demo on your site (unit ' + u.id + ', ' +
          u.bhk + ' BHK on the placeholder floor plan). I would like something like this for our project.');
      }
    }
    function pick(u) {
      picked = u;
      unitEls.forEach(function (el) { el.classList.toggle('is-pick', el.__unit === u); });
      preview(u);
    }

    var tourBtn = q('[data-pc-tour]', section);
    if (tourBtn) tourBtn.addEventListener('click', function () {
      if (!centers.length) measure();
      if (centers.length) {
        var narrow = window.innerWidth <= 900;
        scrollToY(centers[0] - window.innerHeight * (narrow ? 0.74 : 0.5));
      }
    });

    qa('[data-prop-filter]', section).forEach(function (b, _, all) {
      b.addEventListener('click', function () {
        var v = b.getAttribute('data-prop-filter');
        all.forEach(function (x) {
          var on = x === b;
          x.classList.toggle('is-on', on);
          x.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        unitEls.forEach(function (el) {
          var match = v === 'all' || String(el.__unit.bhk) === v;
          el.classList.toggle('is-dim', !match);
          el.setAttribute('aria-hidden', match ? 'false' : 'true');
          if (match) el.setAttribute('tabindex', '0'); else el.setAttribute('tabindex', '-1');
        });
      });
    });

    drawPlan();

    /* the plan changes the section height once drawn: let ScrollTrigger know */
    if (S && typeof S.refresh === 'function') {
      setTimeout(function () { S.refresh(); measure(); }, 60);
    }

    /* entrance reveal for the plan + CTA, same feel as the other rooms */
    if (S && S.gsap && S.ScrollTrigger && !reduced) {
      S.gsap.fromTo(qa('.prop-plan, .prop-cta', section),
        { opacity: 0, y: 26 },
        { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08,
          scrollTrigger: { trigger: q('.prop-plan', section), start: 'top 88%', once: true } });
    }
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
