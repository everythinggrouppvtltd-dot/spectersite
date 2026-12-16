/* =========================================================================
   SPECTER AUTOMATIONS — property.js
   04 · 3D PROPERTY EXPERIENCES — controller

   1. Walkthrough: five path-traced renders of the sample apartment (made
      offline, shipped as WebP with srcset). Scroll position through the five
      steps drives a slow push-in on the current render and a crossfade to the
      next one. No hard cuts.
      - stop 2 (living → kitchen) offers a 360° view of the living room: the
        panorama on an inside-out sphere (Three.js r128), drag / touch / gyro,
        hotspots; scroll gently pans it; it closes itself when you scroll on;
      - stop 3 (plan) has an SVG overlay: hover / focus a room for its size,
        plus dimension lines, a north arrow and a scale bar;
      - prefers-reduced-motion: crossfades only, no push-in or auto-pan;
      - no WebGL: the 360 button opens a flat crop of the panorama instead.
   2. Floor plate: six units drawn as an architectural plan. Hover / tap /
      keyboard shows details.

   Sample project: "Velora Residences, Tower B" is invented for this page.
   ========================================================================= */
(function () {
  'use strict';

  var WA = '919513578910';
  var doc = document;
  var R = 'assets/property/renders/';

  function q(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function waLink(text) { return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text); }

  var ROOMS = ['Entrance', 'Living & kitchen', 'Floor plan', 'Cut-away', 'Tower overview'];
  /* slow camera move per render: [scale from, scale to, x pan %, y pan %] */
  var MOVES = [[1.02, 1.09, -1.2, 0.4], [1.02, 1.08, 1.0, 0.2], [1.0, 1.035, 0, 0], [1.02, 1.08, -0.8, 0.6], [1.02, 1.07, 0.6, -0.4]];

  var UNITS = [
    { id: '12A', bhk: 3, area: '1,280 sq ft', facing: 'North-east', balc: 2, status: 'avail', x: 20,  y: 20,  w: 320, h: 200, row: 'top' },
    { id: '12B', bhk: 2, area: '940 sq ft',   facing: 'North',      balc: 1, status: 'sold',  x: 350, y: 20,  w: 260, h: 200, row: 'top' },
    { id: '12C', bhk: 3, area: '1,310 sq ft', facing: 'North-west', balc: 2, status: 'hold',  x: 620, y: 20,  w: 320, h: 200, row: 'top' },
    { id: '12D', bhk: 2, area: '905 sq ft',   facing: 'South-east', balc: 1, status: 'avail', x: 20,  y: 300, w: 260, h: 200, row: 'bot' },
    { id: '12E', bhk: 4, area: '1,720 sq ft', facing: 'South',      balc: 3, status: 'avail', x: 290, y: 300, w: 380, h: 200, row: 'bot' },
    { id: '12F', bhk: 2, area: '925 sq ft',   facing: 'South-west', balc: 1, status: 'avail', x: 680, y: 300, w: 260, h: 200, row: 'bot' }
  ];
  var STATUS = { avail: 'Available', hold: 'On hold', sold: 'Sold' };
  var MPX = 0.043;

  /* ---- the rendered plan: orthographic camera centred on (0, 0.8),
     half-height 6.1 m, image 2400×1500 (x right, −z up) ---- */
  var PLAN = { cx: 0, cz: 0.8, hh: 6.1, W: 2400, H: 1500 };
  PLAN.hw = PLAN.hh * PLAN.W / PLAN.H;
  function px(x) { return (x - (PLAN.cx - PLAN.hw)) / (2 * PLAN.hw) * PLAN.W; }
  function pz(z) { return (z - (PLAN.cz - PLAN.hh)) / (2 * PLAN.hh) * PLAN.H; }
  var PLAN_ROOMS = [
    ['Master bedroom', -6, -1, -4.5, 0], ['Bedroom 2', -1, 3, -4.5, 0], ['Bedroom 3', 3, 6, -4.5, 0],
    ['Living & dining', -6, 1.5, 0, 4.5], ['Kitchen', 1.5, 6, 1.8, 4.5], ['Bath', 4, 6, 0, 1.8],
    ['Balcony', -6, 1.5, 4.5, 6.2]
  ];

  /* ---- 360: the panorama was rendered from (−2.4, 1.55, 2.3); hotspots are
     points in the same room, so their direction is exact ---- */
  var PANO_AT = [-2.4, 1.55, 2.3];
  var SPOTS = [
    { p: [3.05, 0.95, 2.85], t: 'Italian marble island', d: 'Book-matched marble top, seats three, brass pendants above.' },
    { p: [-2.3, 1.2, 5.6], t: '7.5 m wide balcony', d: 'Full-height sliding glazing opens the living room to the balcony and the sunset.' },
    { p: [-3.4, 0.05, 1.4], t: 'Engineered oak floor', d: 'Wide-plank oak through the living room and bedrooms; Italian marble in the kitchen.' }
  ];

  function init() {
    var section = q('#property');
    if (!section || section.__propInit) return;
    section.__propInit = true;

    var S = window.SPECTER || null;
    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!((mq && mq.matches) || (S && S.reducedMotion));
    if (mq && mq.addEventListener) mq.addEventListener('change', function (e) { reduced = e.matches; paintFrames(true); });

    function scrollToY(y) {
      var lenis = S && S.lenis;
      if (lenis && typeof lenis.scrollTo === 'function') {
        try { lenis.scrollTo(y, { duration: reduced ? 0 : 1.2 }); return; } catch (e) { /* fall through */ }
      }
      window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
    }

    qa('[data-prop-wa]', section).forEach(function (a) {
      a.href = waLink('Hi Specter Automations, I saw the property walkthrough on your site and would like to talk about a real estate project.');
    });

    /* ======================================================= SHOWCASE */
    var show = q('[data-prop-show]', section);
    var steps = qa('[data-prop-step]', section);
    var stops = qa('[data-prop-go]', section);
    var roomEl = q('[data-prop-room]', section);
    var idxEl = q('[data-prop-idx]', section);
    var barEl = q('[data-prop-bar]', section);
    var view = q('[data-prop-view]', section);
    var frames = qa('.prop-frame', section);
    var frameImgs = frames.map(function (f) { return q('img', f); });
    var btn360 = q('[data-prop-360]', section);

    var centers = [], target = 0, cur = 0, active = -1, visible = false, lastPaint = -1;

    function measure() {
      var y = window.pageYOffset || 0;
      centers = steps.map(function (s) { var r = s.getBoundingClientRect(); return r.top + y + r.height / 2; });
    }
    function anchorFrac() { return window.innerWidth <= 900 ? 0.74 : 0.5; }
    function readTarget() {
      if (!centers.length) return 0;
      var a = (window.pageYOffset || 0) + window.innerHeight * anchorFrac(), n = centers.length;
      if (a <= centers[0]) return 0;
      if (a >= centers[n - 1]) return n - 1;
      for (var i = 0; i < n - 1; i++) if (a < centers[i + 1]) return i + (a - centers[i]) / (centers[i + 1] - centers[i]);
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
      frames.forEach(function (f, k) { f.classList.toggle('is-on', k === i); });
      if (roomEl) roomEl.textContent = ROOMS[i] || '';
      if (idxEl) idxEl.textContent = '0' + (i + 1);
      if (btn360) btn360.hidden = i !== 1;
      if (i !== 1 && pano.open) closePano();
    }

    /* crossfade + push-in. Each frame sits above the previous one; the next
       frame fades in across the middle of the scroll between two stops. */
    function paintFrames(force) {
      var t = reduced ? Math.round(cur) : cur;
      if (!force && Math.abs(t - lastPaint) < 0.0005) return;
      lastPaint = t;
      var i0 = Math.floor(clamp(t, 0, frames.length - 1)), f = t - i0;
      frames.forEach(function (fr, k) {
        var op = k < i0 ? 0 : k === i0 ? 1 : k === i0 + 1 ? smooth(0.25, 0.75, f) : 0;
        fr.style.opacity = op ? String(op) : '0';
        fr.style.visibility = op > 0.001 ? 'visible' : 'hidden';
        var img = frameImgs[k];
        if (!img || k === 2) return;           /* the plan stays still so the overlay can't drift */
        if (reduced) { img.style.transform = ''; return; }
        var local = clamp(t - k + 0.6, 0, 1.6) / 1.6, m = MOVES[k];
        var sc = m[0] + (m[1] - m[0]) * local;
        img.style.transform = 'translate3d(' + (m[2] * local).toFixed(3) + '%,' + (m[3] * local).toFixed(3) + '%,0) scale(' + sc.toFixed(4) + ')';
      });
      if (barEl) barEl.style.transform = 'scaleX(' + (t / (frames.length - 1)).toFixed(4) + ')';
    }

    stops.forEach(function (b) {
      b.addEventListener('click', function () {
        var i = +b.getAttribute('data-prop-go');
        if (!centers.length) measure();
        scrollToY(centers[i] - window.innerHeight * anchorFrac());
      });
    });

    /* ============================================================ 360 */
    var panoWrap = q('[data-prop-pano]', section), panoCanvas = q('[data-prop-pano-canvas]', section);
    var spotsWrap = q('[data-prop-spots]', section), panoClose = q('[data-prop-pano-close]', section), panoHint = q('[data-prop-pano-hint]', section);
    var pano = { open: false, gl: null, yaw: Math.PI / 2 + 0.25, pitch: -0.06, uyaw: 0, upitch: 0, dirty: true, flat: false, gyro: null, spots: [] };
    var THREE = window.THREE;

    function webglOK() {
      try { var c = doc.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
      catch (e) { return false; }
    }
    function panoSrc() { return R + 'pano-' + (window.innerWidth < 900 || (navigator.deviceMemory || 4) <= 4 ? 2048 : 4096) + '.webp'; }

    function buildPano() {
      if (pano.gl || pano.flat) return;
      if (!THREE || !webglOK()) { pano.flat = true; panoWrap.classList.add('is-flat'); panoWrap.style.backgroundImage = 'url(' + panoSrc() + ')'; return; }
      var renderer;
      try { renderer = new THREE.WebGLRenderer({ canvas: panoCanvas, antialias: true, alpha: false, powerPreference: 'low-power' }); }
      catch (e) { pano.flat = true; panoWrap.classList.add('is-flat'); panoWrap.style.backgroundImage = 'url(' + panoSrc() + ')'; return; }
      renderer.outputEncoding = THREE.sRGBEncoding;
      var scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(72, 1, 0.1, 100);
      var geo = new THREE.SphereGeometry(50, 64, 40); geo.scale(-1, 1, 1);
      var mat = new THREE.MeshBasicMaterial({ color: 0x111111 });
      var sphere = new THREE.Mesh(geo, mat);
      sphere.rotation.y = -Math.PI / 2;              /* match the renderer's equirect layout */
      scene.add(sphere);
      panoWrap.classList.add('is-loading');
      new THREE.TextureLoader().load(panoSrc(), function (tx) {
        tx.encoding = THREE.sRGBEncoding;
        tx.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        mat.map = tx; mat.color.set(0xffffff); mat.needsUpdate = true;
        panoWrap.classList.remove('is-loading');
        pano.dirty = true;
      }, undefined, function () {
        pano.flat = true; panoWrap.classList.add('is-flat'); panoWrap.style.backgroundImage = 'url(' + R + 'stop-1-1400.webp)';
      });
      pano.gl = { renderer: renderer, scene: scene, cam: cam, w: 0, h: 0 };
      /* hotspots */
      SPOTS.forEach(function (s, i) {
        var d = [s.p[0] - PANO_AT[0], s.p[1] - PANO_AT[1], s.p[2] - PANO_AT[2]], L = Math.hypot(d[0], d[1], d[2]);
        var b = doc.createElement('button');
        b.type = 'button'; b.className = 'prop-spot';
        b.setAttribute('aria-expanded', 'false');
        b.innerHTML = '<i aria-hidden="true"></i><span class="prop-spot__t"></span><span class="prop-spot__d"></span>';
        b.querySelector('.prop-spot__t').textContent = s.t;
        b.querySelector('.prop-spot__d').textContent = s.d;
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var on = !b.classList.contains('is-open');
          pano.spots.forEach(function (o) { o.el.classList.remove('is-open'); o.el.setAttribute('aria-expanded', 'false'); });
          b.classList.toggle('is-open', on); b.setAttribute('aria-expanded', on ? 'true' : 'false');
        });
        spotsWrap.appendChild(b);
        pano.spots.push({ el: b, v: new THREE.Vector3(d[0] / L * 10, d[1] / L * 10, d[2] / L * 10) });
      });
    }
    function sizePano() {
      var g = pano.gl; if (!g) return;
      var w = panoWrap.clientWidth || 1, h = panoWrap.clientHeight || 1;
      if (w === g.w && h === g.h) return;
      g.w = w; g.h = h;
      g.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, (window.matchMedia && matchMedia('(pointer: coarse)').matches) ? 1.5 : 1.75));
      g.renderer.setSize(w, h, false);
      g.cam.aspect = w / h; g.cam.fov = w / h < 1 ? 84 : 72; g.cam.updateProjectionMatrix();
      pano.dirty = true;
    }
    var tmpV = THREE ? new THREE.Vector3() : null;
    function drawPano() {
      var g = pano.gl; if (!g || !pano.open) return;
      sizePano();
      var scrollPan = reduced ? 0 : (cur - 1) * 0.9;
      var yaw = pano.yaw + pano.uyaw + scrollPan + (pano.gyro ? pano.gyro.yaw : 0);
      var pitch = clamp(pano.pitch + pano.upitch + (pano.gyro ? pano.gyro.pitch : 0), -1.2, 1.2);
      var cp = Math.cos(pitch);
      g.cam.position.set(0, 0, 0);
      g.cam.lookAt(Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
      g.renderer.render(g.scene, g.cam);
      g.cam.updateMatrixWorld();
      pano.spots.forEach(function (s) {
        tmpV.copy(s.v).project(g.cam);
        var vis = tmpV.z < 1 && Math.abs(tmpV.x) < 1.05 && Math.abs(tmpV.y) < 1.05;
        s.el.style.display = vis ? '' : 'none';
        if (vis) s.el.style.transform = 'translate(' + ((tmpV.x * 0.5 + 0.5) * g.w).toFixed(1) + 'px,' + ((-tmpV.y * 0.5 + 0.5) * g.h).toFixed(1) + 'px)';
      });
    }
    function openPano() {
      if (pano.open) return;
      pano.open = true;
      panoWrap.hidden = false; view.classList.add('is-pano');
      if (btn360) btn360.setAttribute('aria-expanded', 'true');
      buildPano(); sizePano(); pano.dirty = true;
      /* gyro on phones: iOS asks for permission inside this tap */
      var DOE = window.DeviceOrientationEvent;
      var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
      if (coarse && DOE && !pano.gyroBound) {
        var bind = function () {
          pano.gyroBound = true;
          var base = null;
          window.addEventListener('deviceorientation', function (e) {
            if (!pano.open || e.alpha == null) return;
            if (!base) base = { a: e.alpha, b: e.beta };
            pano.gyro = { yaw: -((e.alpha - base.a) * Math.PI / 180), pitch: clamp((e.beta - base.b) * Math.PI / 180, -0.9, 0.9) * 0.6 };
            pano.dirty = true;
          }, { passive: true });
        };
        if (typeof DOE.requestPermission === 'function') DOE.requestPermission().then(function (s) { if (s === 'granted') bind(); }).catch(function () {});
        else bind();
      }
      setTimeout(function () { if (panoClose) panoClose.focus({ preventScroll: true }); }, 50);
    }
    function closePano() {
      if (!pano.open) return;
      pano.open = false;
      panoWrap.hidden = true; view.classList.remove('is-pano');
      if (btn360) { btn360.setAttribute('aria-expanded', 'false'); }
    }
    if (btn360) btn360.addEventListener('click', openPano);
    if (panoClose) panoClose.addEventListener('click', function () { closePano(); if (btn360) btn360.focus({ preventScroll: true }); });
    panoWrap.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closePano(); if (btn360) btn360.focus({ preventScroll: true }); }
      var k = { ArrowLeft: -0.12, ArrowRight: 0.12 }[e.key];
      if (k && e.target === panoWrap) { pano.uyaw += k; pano.dirty = true; e.preventDefault(); }
    });
    /* drag to look around (mouse, pen and touch) */
    var drag = null;
    panoWrap.addEventListener('pointerdown', function (e) {
      if (e.target.closest('.prop-spot,.prop-pano__close')) return;
      drag = { x: e.clientX, y: e.clientY, yaw: pano.uyaw, pitch: pano.upitch, id: e.pointerId };
      try { panoWrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      panoWrap.classList.add('is-drag');
      if (panoHint) panoHint.classList.add('is-gone');
    });
    panoWrap.addEventListener('pointermove', function (e) {
      if (!drag || e.pointerId !== drag.id) return;
      var k = 2.2 / Math.max(300, panoWrap.clientWidth);
      if (pano.flat) { panoWrap.style.backgroundPositionX = ((drag.yaw - (e.clientX - drag.x) * k) * 100).toFixed(1) + 'px'; }
      pano.uyaw = drag.yaw - (e.clientX - drag.x) * k;
      pano.upitch = clamp(drag.pitch + (e.clientY - drag.y) * k, -1, 1);
      pano.dirty = true;
    });
    function endDrag() { drag = null; panoWrap.classList.remove('is-drag'); }
    panoWrap.addEventListener('pointerup', endDrag);
    panoWrap.addEventListener('pointercancel', endDrag);

    /* ======================================================= PLAN OVERLAY */
    var planfx = q('[data-prop-planfx]', section);
    var NS = 'http://www.w3.org/2000/svg';
    function sv(tag, attrs, parent) {
      var n = doc.createElementNS(NS, tag);
      for (var k in attrs) if (Object.prototype.hasOwnProperty.call(attrs, k)) n.setAttribute(k, attrs[k]);
      if (parent) parent.appendChild(n);
      return n;
    }
    function drawPlanFx() {
      if (!planfx) return;
      planfx.innerHTML = '';
      var tip = sv('g', { 'class': 'pfx-tip', 'aria-hidden': 'true' });
      PLAN_ROOMS.forEach(function (r) {
        var x0 = px(r[1]), x1 = px(r[2]), y0 = pz(r[3]), y1 = pz(r[4]);
        var m2 = (r[2] - r[1]) * (r[4] - r[3]);
        var label = r[0] + ', ' + m2.toFixed(1) + ' square metres, ' + Math.round(m2 * 10.764) + ' square feet';
        var g = sv('g', { 'class': 'pfx-room', tabindex: '0', role: 'img', 'aria-label': label }, planfx);
        sv('rect', { x: x0, y: y0, width: x1 - x0, height: y1 - y0, rx: 6 }, g);
        g.addEventListener('pointerenter', function () { showTip(r, m2, x0, x1, y0, y1); });
        g.addEventListener('focus', function () { showTip(r, m2, x0, x1, y0, y1); });
        g.addEventListener('pointerleave', hideTip);
        g.addEventListener('blur', hideTip);
      });
      /* dimension lines: overall width (top) and depth (left) */
      var dim = sv('g', { 'class': 'pfx-dim', 'aria-hidden': 'true' }, planfx);
      var top = pz(-4.5) - 46, left = px(-6) - 70;
      sv('line', { x1: px(-6), y1: top, x2: px(6), y2: top }, dim);
      sv('line', { x1: px(-6), y1: top - 16, x2: px(-6), y2: top + 16 }, dim);
      sv('line', { x1: px(6), y1: top - 16, x2: px(6), y2: top + 16 }, dim);
      sv('text', { x: px(0), y: top - 22, 'text-anchor': 'middle' }, dim).textContent = '12.0 m';
      sv('line', { x1: left, y1: pz(-4.5), x2: left, y2: pz(4.5) }, dim);
      sv('line', { x1: left - 16, y1: pz(-4.5), x2: left + 16, y2: pz(-4.5) }, dim);
      sv('line', { x1: left - 16, y1: pz(4.5), x2: left + 16, y2: pz(4.5) }, dim);
      var tt = sv('text', { x: left - 18, y: pz(0), 'text-anchor': 'middle', transform: 'rotate(-90 ' + (left - 18) + ' ' + pz(0) + ')' }, dim);
      tt.textContent = '9.0 m';
      /* north arrow + scale bar */
      var na = sv('g', { 'class': 'pfx-north', transform: 'translate(2210 140)', 'aria-hidden': 'true' }, planfx);
      sv('circle', { r: 46 }, na);
      sv('path', { d: 'M0 -34 L14 18 L0 8 L-14 18 Z' }, na);
      sv('text', { y: -56, 'text-anchor': 'middle' }, na).textContent = 'N';
      var sb = sv('g', { 'class': 'pfx-scale', transform: 'translate(' + px(3.6) + ' ' + (pz(6.2) + 70) + ')', 'aria-hidden': 'true' }, planfx);
      var two = px(2) - px(0);
      sv('rect', { x: 0, y: 0, width: two / 2, height: 14 }, sb);
      sv('rect', { x: two / 2, y: 0, width: two / 2, height: 14, 'class': 'is-hollow' }, sb);
      sv('text', { x: 0, y: 46 }, sb).textContent = '0';
      sv('text', { x: two, y: 46, 'text-anchor': 'end' }, sb).textContent = '2 m';
      planfx.appendChild(tip);
      function showTip(r, m2, x0, x1, y0, y1) {
        tip.innerHTML = '';
        var cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
        sv('rect', { x: cx - 420, y: cy - 70, width: 840, height: 140, rx: 22 }, tip);
        sv('text', { x: cx, y: cy - 10, 'text-anchor': 'middle', 'class': 'pfx-tip__t' }, tip).textContent = r[0];
        sv('text', { x: cx, y: cy + 38, 'text-anchor': 'middle', 'class': 'pfx-tip__d' }, tip).textContent =
          (r[2] - r[1]).toFixed(1) + ' × ' + (r[4] - r[3]).toFixed(1) + ' m · ' + m2.toFixed(1) + ' m² · ' + Math.round(m2 * 10.764) + ' sq ft';
        tip.classList.add('is-on');
      }
      function hideTip() { tip.classList.remove('is-on'); }
    }
    drawPlanFx();

    /* ====================================================== FRAME LOOP */
    if (show) {
      measure();
      window.addEventListener('resize', function () { measure(); pano.dirty = true; }, { passive: true });
      if (S && S.ScrollTrigger && S.ScrollTrigger.addEventListener) S.ScrollTrigger.addEventListener('refresh', measure);
      window.addEventListener('load', measure);
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (en) {
          en.forEach(function (e) { visible = e.isIntersecting; if (visible) { measure(); paintFrames(true); } });
        }, { rootMargin: '120px 0px' }).observe(show);
      } else visible = true;

      var lastPanoKey = '';
      var frame = function (dt) {
        if (!visible) return;
        target = readTarget();
        var k = 1 - Math.exp(-(dt || 0.016) * 4.5);
        cur = reduced ? Math.round(target) : cur + (target - cur) * k;
        if (Math.abs(target - cur) < 0.0005) cur = target;
        setActive(clamp(Math.round(target), 0, steps.length - 1));
        paintFrames(false);
        if (pano.open && pano.gl) {
          var key = [cur.toFixed(3), pano.uyaw.toFixed(4), pano.upitch.toFixed(4), pano.gyro ? pano.gyro.yaw.toFixed(3) + pano.gyro.pitch.toFixed(3) : ''].join('|');
          if (pano.dirty || key !== lastPanoKey) { pano.dirty = false; lastPanoKey = key; drawPano(); }
        }
      };
      if (S && typeof S.raf === 'function') S.raf(frame);
      else { var last = 0; var loop = function (t) { frame(last ? (t - last) / 1000 : 0.016); last = t; requestAnimationFrame(loop); }; requestAnimationFrame(loop); }
      paintFrames(true);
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
    function m(px) { return (px * MPX).toFixed(1); }

    /* draw one unit. Layout in unit fractions with y=0 on the outer facade
       (bedrooms + balconies) and y=1 on the corridor side. */
    function drawUnit(u, g) {
      var X = function (f) { return u.x + f * u.w; };
      var flip = u.row === 'bot';
      var Y = function (f) { return flip ? u.y + (1 - f) * u.h : u.y + f * u.h; };
      var WT = 7, wt = 3.5;
      function hRect(x0, x1, yf, t, cls) {
        var y = Y(yf);
        sv('rect', { 'class': cls || 'pp-poche', x: X(x0), y: y - t / 2, width: (x1 - x0) * u.w, height: t }, g);
      }
      function vRect(xf, y0, y1, t, cls) {
        var ya = Y(y0), yb = Y(y1);
        sv('rect', { 'class': cls || 'pp-poche', x: X(xf) - t / 2, y: Math.min(ya, yb), width: t, height: Math.abs(yb - ya) }, g);
      }
      function door(xf, yf, wf, dir, along) {
        /* swing arc + leaf; along: 'h' wall horizontal; dir: +1 opens toward larger y-fraction */
        var r = wf * u.w;
        if (along === 'h') {
          var x0 = X(xf), y0 = Y(yf), sy = (flip ? -1 : 1) * dir;
          sv('path', { 'class': 'pp-swing', d: 'M' + x0 + ' ' + y0 + ' L' + x0 + ' ' + (y0 + sy * r) + ' A' + r + ' ' + r + ' 0 0 ' + (sy > 0 ? 0 : 1) + ' ' + (x0 + r) + ' ' + y0 }, g);
        } else {
          var x1 = X(xf), y1 = Y(yf), sy2 = flip ? -1 : 1;
          sv('path', { 'class': 'pp-swing', d: 'M' + x1 + ' ' + y1 + ' L' + (x1 - r) + ' ' + y1 + ' A' + r + ' ' + r + ' 0 0 ' + (sy2 > 0 ? 0 : 1) + ' ' + x1 + ' ' + (y1 + sy2 * r) }, g);
        }
      }
      function label(name, xf0, xf1, yf0, yf1, dy) {
        var cx = (X(xf0) + X(xf1)) / 2, cy = (Y(yf0) + Y(yf1)) / 2 + (dy || 0);
        sv('text', { 'class': 'pp-room', x: cx, y: cy, 'text-anchor': 'middle', 'aria-hidden': 'true' }, g).textContent = name;
        sv('text', { 'class': 'pp-dim', x: cx, y: cy + 11, 'text-anchor': 'middle', 'aria-hidden': 'true' }, g).textContent =
          m(Math.abs(X(xf1) - X(xf0))) + ' × ' + m(Math.abs(Y(yf1) - Y(yf0))) + ' m';
      }
      function rect(cls, xf, yf, wf, hf, rx) {
        var ya = Y(yf), yb = Y(yf + hf);
        return sv('rect', { 'class': cls, x: X(xf), y: Math.min(ya, yb), width: wf * u.w, height: Math.abs(yb - ya), rx: rx || 0 }, g);
      }

      /* floor + outer wall (poché) */
      sv('rect', { 'class': 'pp-shell', x: u.x, y: u.y, width: u.w, height: u.h, rx: 2 }, g);
      sv('rect', { 'class': 'pp-outer', x: u.x + WT / 2, y: u.y + WT / 2, width: u.w - WT, height: u.h - WT }, g);

      var bands = u.bhk, BY = 0.47;
      /* balcony strip on the facade */
      rect('pp-balc', 0.05, -0.0, 0.5, 0.06);
      /* bedroom band */
      hRect(0, 0.36, BY, wt); hRect(0.44, 0.58, BY, wt); hRect(0.66, 1, BY, wt);
      for (var b = 1; b < bands; b++) vRect(b / bands, 0, BY, wt);
      for (var c = 0; c < bands; c++) {
        var x0 = c / bands, x1 = (c + 1) / bands, cw = x1 - x0;
        var bw = Math.min(0.17, cw * 0.55), bh = 0.24;
        rect('pp-furn', x0 + (cw - bw) / 2, 0.07, bw, bh, 2);
        rect('pp-furn pp-pillow', x0 + (cw - bw) / 2 + bw * 0.08, 0.08, bw * 0.38, 0.04, 2);
        rect('pp-furn pp-pillow', x0 + (cw - bw) / 2 + bw * 0.54, 0.08, bw * 0.38, 0.04, 2);
        label(c === 0 ? 'Master bed' : 'Bed ' + (c + 1), x0, x1, 0.3, BY, 4);
      }
      /* doors into bedrooms */
      door(0.38, BY, 0.055, -1, 'h');
      if (bands > 1) door(0.6, BY, 0.055, -1, 'h');
      /* living / kitchen / bath */
      vRect(0.66, BY, 0.76, wt);
      hRect(0.66, 1, 0.76, wt);
      vRect(0.66, 0.9, 1, wt);
      door(0.66, 0.8, 0.045, 1, 'v');
      rect('pp-furn', 0.69, BY + 0.03, 0.28, 0.06, 1);
      rect('pp-furn', 0.92, BY + 0.03, 0.05, 0.24, 1);
      rect('pp-furn', 0.74, 0.6, 0.12, 0.07, 2);
      label('Kitchen', 0.66, 1, BY, 0.76, 2);
      sv('circle', { 'class': 'pp-furn', cx: X(0.9), cy: Y(0.86), r: 5 }, g);
      rect('pp-furn', 0.7, 0.8, 0.06, 0.08, 2);
      label('Bath', 0.66, 1, 0.76, 1, -2);
      /* living: sofa + dining */
      rect('pp-furn', 0.06, 0.86, 0.24, 0.07, 4);
      rect('pp-furn', 0.12, 0.66, 0.12, 0.12, 3);
      sv('circle', { 'class': 'pp-furn', cx: X(0.5), cy: Y(0.66), r: Math.min(u.w * 0.045, 12) }, g);
      label('Living / dining', 0.24, 0.66, BY, 1, -8);
      /* entry from the corridor */
      sv('rect', { 'class': 'pp-gap', x: X(0.48), y: Y(1) - (flip ? -WT / 2 : WT / 2) - WT / 2, width: 0.07 * u.w, height: WT }, g);
      door(0.48, 1, 0.06, -1, 'h');
    }

    function drawPlan() {
      if (!svg) return;
      svg.innerHTML = '';
      var grid = sv('g', { 'class': 'pp-grid', 'aria-hidden': 'true' }, svg);
      for (var gx = 40; gx < 960; gx += 40) sv('line', { x1: gx, y1: 0, x2: gx, y2: 520 }, grid);
      for (var gy = 40; gy < 520; gy += 40) sv('line', { x1: 0, y1: gy, x2: 960, y2: gy }, grid);

      var core = sv('g', { 'class': 'pp-core', 'aria-hidden': 'true' }, svg);
      sv('rect', { x: 405, y: 232, width: 150, height: 56, rx: 2 }, core);
      sv('line', { x1: 455, y1: 232, x2: 455, y2: 288 }, core);
      sv('line', { x1: 505, y1: 232, x2: 505, y2: 288 }, core);
      sv('text', { x: 480, y: 265, 'text-anchor': 'middle' }, core).textContent = 'Lifts · Stairs';
      sv('text', { 'class': 'pp-corr', x: 150, y: 265, 'text-anchor': 'middle', 'aria-hidden': 'true' }, svg).textContent = 'Corridor';
      sv('text', { 'class': 'pp-corr', x: 760, y: 265, 'text-anchor': 'middle', 'aria-hidden': 'true' }, svg).textContent = 'Corridor';
      sv('text', { 'class': 'pp-north', x: 940, y: 16, 'text-anchor': 'end', 'aria-hidden': 'true' }, svg).textContent = 'N ↑';

      UNITS.forEach(function (u) {
        var label = 'Unit ' + u.id + ', ' + u.bhk + ' BHK, ' + u.area + ' carpet, ' + u.facing + ' facing, ' + STATUS[u.status];
        var el = sv('g', { 'class': 'pp-unit is-' + u.status, tabindex: '0', role: 'button', 'aria-label': label, 'data-unit': u.id }, svg);
        drawUnit(u, el);
        var tagY = u.row === 'top' ? u.y + u.h - 14 : u.y + 18;
        sv('text', { 'class': 'pp-id', x: u.x + 14, y: tagY, 'aria-hidden': 'true' }, el).textContent = u.id;
        sv('text', { 'class': 'pp-meta', x: u.x + 58, y: tagY, 'aria-hidden': 'true' }, el).textContent = u.bhk + ' BHK';
        sv('circle', { 'class': 'pp-dot', cx: u.x + u.w - 14, cy: tagY - 5, r: 6 }, el);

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
      f('[data-pc-area]', u.area);
      f('[data-pc-facing]', u.facing);
      f('[data-pc-balc]', String(u.balc));
      var st = q('[data-pc-status]', card);
      if (st) { st.textContent = STATUS[u.status]; st.className = 'prop-card__status is-' + u.status; }
      var visit = q('[data-pc-visit]', card);
      if (visit) {
        var sold = u.status === 'sold';
        visit.textContent = sold ? 'Join the waitlist ↗' : 'Book a site visit ↗';
        visit.href = waLink('Hi Specter Automations, I was trying the 3D property walkthrough on your site (unit ' + u.id + ', ' +
          u.bhk + ' BHK). I would like something like this for our project.');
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
      if (centers.length) scrollToY(centers[0] - window.innerHeight * anchorFrac());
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
          el.setAttribute('tabindex', match ? '0' : '-1');
        });
      });
    });

    drawPlan();

    if (S && typeof S.refresh === 'function') {
      setTimeout(function () { S.refresh(); measure(); }, 60);
    }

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
