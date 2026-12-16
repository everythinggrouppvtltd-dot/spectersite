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
  function seg(x, a, b) { return clamp((x - a) / (b - a), 0, 1); }
  function smooth(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function waLink(text) { return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text); }

  var ROOMS = ['Tower at dusk', 'Living room', 'Floor plan', 'Master bedroom', 'Balcony'];  /* used only without WebGL */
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
      if (roomEl && !walk.ok) roomEl.textContent = ROOMS[i] || '';
      if (idxEl) idxEl.textContent = '0' + (i + 1);
      if (i !== 1 && look.open) closeLook();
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

    /* ====================================================== WALKTHROUGH
       One WebGL canvas walks a camera through the AI images. Each image has
       a hand-authored depth map (assets/property/renders/depth-*.webp; white
       = near), so as the camera dollies, pans and pushes, near things move
       more than far ones. Between rooms the camera pushes toward a doorway or
       point of interest and the next room settles in from the same point.
       The plan stop is the HTML frame underneath (with its SVG overlay): the
       canvas simply fades away there. No WebGL / reduced motion: the frames
       crossfade as before and "Look around" is not offered. */
    function webglOK() {
      try { var c = doc.createElement('canvas'); return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl'))); }
      catch (e) { return false; }
    }
    var walkCanvas = q('[data-prop-walk]', section);
    var lookWrap = q('[data-prop-look]', section), spotsWrap = q('[data-prop-spots]', section);
    var lookClose = q('[data-prop-pano-close]', section), lookHint = q('[data-prop-pano-hint]', section);
    var small = window.innerWidth <= 900 || (navigator.deviceMemory || 8) <= 4;
    var SHOTS = [
      { img: 'stop-4', name: 'Tower at dusk', rest: 0.0, exit: [0.53, 0.2], entry: [0.5, 0.5], drift: [0.01, -0.006] },
      { img: 'stop-3', name: 'Cut-away', rest: 0.55, exit: [0.4, 0.42], entry: [0.5, 0.32], drift: [-0.008, 0.004] },
      { img: 'stop-0', name: 'Living room', rest: 1.0, exit: [0.34, 0.47], entry: [0.55, 0.5], drift: [0.012, 0] },
      { img: 'stop-1', name: 'Dining & kitchen', rest: 1.35, exit: [0.52, 0.57], entry: [0.4, 0.5], drift: [0.008, 0.004] },
      { img: 'kitchen', name: 'Kitchen', rest: 1.7, exit: [0.55, 0.55], entry: [0.45, 0.6], drift: [0.01, -0.004] },
      { plan: true, name: 'Floor plan', rest: 2.0 },
      { img: 'bed', name: 'Master bedroom', rest: 3.0, exit: [0.72, 0.3], entry: [0.45, 0.6], drift: [-0.01, 0.004] },
      { img: 'balcony', name: 'Balcony', rest: 3.62, exit: [0.4, 0.4], entry: [0.62, 0.45], drift: [-0.014, 0.003] }
    ];
    /* Look around: image-space points in the living room photo (stop-0) */
    var LOOK_SPOTS = [
      { u: 0.36, v: 0.515, d: 0.22, t: 'Italian marble island', x: 'Book-matched marble top, seats three, brass pendants above.' },
      { u: 0.86, v: 0.68, d: 0.5, t: '7.5 m wide balcony', x: 'Full-height sliding glazing opens the living room to the balcony and the city.' },
      { u: 0.13, v: 0.75, d: 0.8, t: 'Engineered oak floor', x: 'Wide-plank oak through the living room and bedrooms; marble in the kitchen.' }
    ];
    /* Full 360: add a 2:1 equirectangular panorama of the living room as
       assets/property/renders/pano-4096.webp (and pano-2048.webp for phones),
       then set PANO_360 = true. "Look around" then turns all the way round. */
    var PANO_360 = false;
    var walk = { ok: false, gl: null, w: 0, h: 0, time: 0, mx: 0, my: 0, tmx: 0, tmy: 0, shot: -1, alpha: 0 };
    var look = { open: false, yaw: 0, pitch: 0, ty: 0, tp: 0, drag: null, gyro: null, spots: [] };

    function initWalk() {
      if (!walkCanvas || reduced || !webglOK()) return;
      var gl;
      try { gl = walkCanvas.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: false }); } catch (e) { gl = null; }
      if (!gl) return;
      var VS = 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}';
      var FS = [
        'precision mediump float;',
        'uniform sampler2D uA,uDA,uB,uDB;uniform vec2 uRes,uFit;uniform vec4 uCamA,uCamB;uniform vec2 uOffA,uOffB;',
        'uniform float uMix,uBlur,uHasB,uPano;uniform vec3 uLook;',
        'vec2 warp(vec2 p,vec4 c,vec2 o,sampler2D D){vec2 q=c.xy+p/c.z;',
        ' for(int i=0;i<3;i++){float d=texture2D(D,clamp(q,.001,.999)).r-.5;q=c.xy+p/(c.z*(1.+c.w*d))-o*d;}',
        ' return clamp(q,vec2(.002),vec2(.998));}',
        'vec3 shade(sampler2D T,vec2 q,vec2 f,float b){vec3 c=texture2D(T,q).rgb;',
        ' if(b>.002){vec2 r=(q-f)*b;c+=texture2D(T,q-r*.25).rgb+texture2D(T,q-r*.5).rgb+texture2D(T,q-r*.75).rgb+texture2D(T,q-r).rgb;c/=5.;}',
        ' return c;}',
        'void main(){vec2 uv=gl_FragCoord.xy/uRes;uv.y=1.-uv.y;vec2 p=(uv-.5)*uFit;',
        ' if(uPano>.5){vec2 s=(uv-.5)*vec2(uRes.x/uRes.y,1.)*uLook.z;vec3 d=normalize(vec3(s.x,-s.y,-1.));',
        '  float cp=cos(uLook.y),sp=sin(uLook.y);d=vec3(d.x,d.y*cp-d.z*sp,d.y*sp+d.z*cp);',
        '  float cy=cos(uLook.x),sy=sin(uLook.x);d=vec3(d.x*cy-d.z*sy,d.y,d.x*sy+d.z*cy);',
        '  vec2 e=vec2(atan(d.x,-d.z)/6.2831853+.5,acos(clamp(d.y,-1.,1.))/3.1415927);gl_FragColor=vec4(texture2D(uA,e).rgb,1.);return;}',
        ' vec3 col=shade(uA,warp(p,uCamA,uOffA,uDA),uCamA.xy,uBlur*(1.-uMix));',
        ' if(uHasB>.5){vec3 cb=shade(uB,warp(p,uCamB,uOffB,uDB),uCamB.xy,uBlur*uMix);',
        '  float r=length((uv-.5)*vec2(uRes.x/uRes.y,1.));float m=clamp(uMix*1.9-r*.75,0.,1.);m=mix(m*m*(3.-2.*m),uMix,.55);col=mix(col,cb,m);}',
        ' float v=length((uv-.5)*vec2(1.,.8));col*=mix(1.,.82,smoothstep(.35,.85,v));',
        ' gl_FragColor=vec4(col,1.);}'
      ].join('\n');
      function sh(t, src) { var s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; }
      var prog;
      try {
        prog = gl.createProgram();
        gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error('link');
      } catch (e) { return; }
      gl.useProgram(prog);
      var buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      var aLoc = gl.getAttribLocation(prog, 'a'); gl.enableVertexAttribArray(aLoc); gl.vertexAttribPointer(aLoc, 2, gl.FLOAT, false, 0, 0);
      var U = {};
      ['uA', 'uDA', 'uB', 'uDB', 'uRes', 'uFit', 'uCamA', 'uCamB', 'uOffA', 'uOffB', 'uMix', 'uBlur', 'uHasB', 'uPano', 'uLook'].forEach(function (n) { U[n] = gl.getUniformLocation(prog, n); });
      gl.uniform1i(U.uA, 0); gl.uniform1i(U.uDA, 1); gl.uniform1i(U.uB, 2); gl.uniform1i(U.uDB, 3);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      walk.gl = gl; walk.U = U;
      walk.blank = tex(null);
      SHOTS.forEach(function (s) { s.ready = false; });
      walk.ok = true;
      view.classList.add('is-walk');
      /* load the first rooms first, the rest after */
      [0, 1, 2, 3, 4, 6, 7].forEach(function (i, k) { setTimeout(function () { loadShot(i); }, k < 3 ? 0 : 400 + k * 120); });
      walkCanvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); walk.ok = false; view.classList.remove('is-walk'); paintFrames(true); });
    }
    function tex(img) {
      var gl = walk.gl, t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      if (img) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, 1, 1, 0, gl.RGB, gl.UNSIGNED_BYTE, new Uint8Array([20, 17, 14]));
      return t;
    }
    function loadShot(i) {
      var s = SHOTS[i];
      if (s.plan || s.loading) return;
      s.loading = true;
      var stop = /^stop-/.test(s.img);
      var size = stop ? (small ? 800 : 1400) : (small ? 900 : 1800);
      var im = new Image(), dm = new Image(), n = 0;
      im.decoding = 'async'; dm.decoding = 'async';
      function done() {
        if (++n < 2 || !walk.gl) return;
        s.tex = tex(im); s.dtex = tex(dm); s.ready = true;
      }
      im.onload = done; dm.onload = done;
      im.src = R + s.img + '-' + size + '.webp';
      dm.src = R + 'depth-' + s.img + '.webp';
    }
    function sizeWalk() {
      var w = view.clientWidth || 1, h = view.clientHeight || 1;
      var dpr = Math.min(window.devicePixelRatio || 1, small ? 1.25 : 1.5);
      var W = Math.round(w * dpr), H = Math.round(h * dpr);
      if (W === walk.w && H === walk.h) return;
      walk.w = W; walk.h = H; walk.cw = w; walk.ch = h;
      walkCanvas.width = W; walkCanvas.height = H;
      walk.gl.viewport(0, 0, W, H);
    }
    function fitVec() { var a = (walk.cw || 1) / (walk.ch || 1), ia = 1.6; return a > ia ? [1, ia / a] : [a / ia, 1]; }

    /* camera for one shot. phase < 0: arriving (−1 = fully pushed in at its
       entry point); 0: at rest; > 0: leaving (1 = pushed in at its exit). */
    var Z0 = 1.07;
    function shotCam(s, phase, local) {
      var e, c = [0.5, 0.5], z = Z0, k = 0.03, o = [0, 0];
      if (phase > 0) { e = phase * phase * (3 - 2 * phase); z = Z0 + (1.62 - Z0) * e * e; c = [0.5 + (s.exit[0] - 0.5) * e, 0.5 + (s.exit[1] - 0.5) * e]; k = 0.03 + 0.22 * e; }
      else if (phase < 0) { e = -phase; e = e * e * (3 - 2 * e); z = Z0 + (1.5 - Z0) * e; c = [0.5 + (s.entry[0] - 0.5) * e, 0.5 + (s.entry[1] - 0.5) * e]; k = 0.03 + 0.18 * e; }
      /* a slow move through the room while it is on screen */
      o[0] = s.drift[0] * local * 2.2; o[1] = s.drift[1] * local * 2.2;
      c[0] += s.drift[0] * local * 0.9; c[1] += s.drift[1] * local * 0.9;
      /* idle drift + pointer parallax */
      var t = walk.time;
      o[0] += Math.sin(t * 0.23) * 0.006 + walk.mx * 0.014;
      o[1] += Math.cos(t * 0.19) * 0.004 + walk.my * 0.01;
      z *= 1 + Math.sin(t * 0.15) * 0.006;
      return { c: c, z: z, k: k, o: o };
    }
    function routeAt(t) {
      /* find the shots around t */
      var n = SHOTS.length, i = 0;
      while (i < n - 1 && t >= SHOTS[i + 1].rest) i++;
      var A = SHOTS[i], B = SHOTS[i + 1] || null;
      if (!B) return { a: i, b: -1, s: 0, mix: 0, localA: clamp(t - A.rest, 0, 0.4) };
      var span = B.rest - A.rest, s = clamp((t - A.rest) / span, 0, 1);
      return { a: i, b: i + 1, s: s, mix: smooth(0.47, 0.62, s), localA: s * span, localB: (s - 1) * span };
    }
    function drawWalk(t, dt) {
      if (!walk.ok || !visible) return;
      walk.time += dt || 0.016;
      walk.mx += (walk.tmx - walk.mx) * Math.min(1, (dt || 0.016) * 2.5);
      walk.my += (walk.tmy - walk.my) * Math.min(1, (dt || 0.016) * 2.5);
      sizeWalk();
      var r = routeAt(t), A = SHOTS[r.a], B = r.b >= 0 ? SHOTS[r.b] : null;
      /* phases: leave A over s 0.22..0.66, arrive into B over 0.42..1 */
      var pa = r.b < 0 ? 0 : seg(r.s, 0.22, 0.66), pb = r.b < 0 ? 0 : -(1 - seg(r.s, 0.42, 0.98));
      var showA = A, showB = B, mix = r.mix, planW = 0;
      if (A.plan) { planW = 1 - r.mix; showA = B; showB = null; mix = 0; pa = pb; pb = 0; }
      else if (B && B.plan) { planW = r.mix; showB = null; mix = 0; }
      if (showB && mix < 0.001 && r.s < 0.5) { showB = null; mix = 0; }
      if (!showA || !showA.ready || (showB && !showB.ready)) {
        walkCanvas.style.opacity = '0';
        view.classList.remove('is-walk-on');
        return;
      }
      var gl = walk.gl, U = walk.U;
      var ca, cb = null, L = SHOTS[2];
      if (look.open && ((showA === L && mix < 0.5) || (showB === L && mix >= 0.5))) {
        /* looking around: the living room alone, steered by the visitor */
        showA = L; showB = null; mix = 0;
        if (PANO_360 && walk.pano) {
          gl.uniform2f(U.uRes, walk.w, walk.h);
          gl.uniform1f(U.uPano, 1);
          gl.uniform3f(U.uLook, look.yaw * Math.PI, look.pitch * 0.6, Math.tan(0.62));
          gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, walk.pano);
          gl.drawArrays(gl.TRIANGLES, 0, 3);
          walkCanvas.style.opacity = '1';
          look.spots.forEach(function (o) { o.el.style.display = 'none'; });
          return;
        }
        ca = { c: [0.5 + look.yaw * 0.075, 0.5 + look.pitch * 0.05], z: 1.2, k: 0.04, o: [look.yaw * 0.03, look.pitch * 0.018] };
      } else {
        ca = shotCam(showA, pa, A.plan ? r.localB : r.localA);
        cb = showB ? shotCam(showB, pb, r.localB) : null;
      }
      var fit = fitVec();
      gl.uniform2f(U.uRes, walk.w, walk.h);
      gl.uniform2f(U.uFit, fit[0], fit[1]);
      gl.uniform4f(U.uCamA, ca.c[0], ca.c[1], ca.z, ca.k);
      gl.uniform2f(U.uOffA, ca.o[0], ca.o[1]);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, showA.tex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, showA.dtex);
      if (cb) {
        gl.uniform4f(U.uCamB, cb.c[0], cb.c[1], cb.z, cb.k);
        gl.uniform2f(U.uOffB, cb.o[0], cb.o[1]);
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, showB.tex);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, showB.dtex);
      } else {
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, walk.blank);
        gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, walk.blank);
      }
      gl.uniform1f(U.uPano, 0);
      gl.uniform1f(U.uMix, mix);
      gl.uniform1f(U.uHasB, cb ? 1 : 0);
      var blur = cb && r.b >= 0 ? Math.pow(Math.sin(clamp((r.s - 0.36) / 0.38, 0, 1) * Math.PI), 2) * (small ? 0.03 : 0.045) : 0;
      gl.uniform1f(U.uBlur, blur);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      walkCanvas.style.opacity = (1 - planW).toFixed(3);
      view.classList.add('is-walk-on');
      /* HUD names the room on screen */
      var shotNow = (r.b >= 0 && r.mix > 0.5) ? SHOTS[r.b] : SHOTS[r.a];
      if (roomEl && shotNow !== walk.shotNow) { walk.shotNow = shotNow; roomEl.textContent = shotNow.name; }
      if (look.open) placeSpots(ca);
      /* "Look around" only while the living room is settled on screen */
      if (btn360) {
        var canLook = active === 1 && Math.abs(t - SHOTS[2].rest) < 0.14;
        if (btn360.hidden === canLook) btn360.hidden = !canLook;
        if (!canLook && look.open && Math.abs(t - SHOTS[2].rest) > 0.2) closeLook();
      }
    }

    /* ---------------------------------------------------- LOOK AROUND */
    function buildSpots() {
      if (look.spots.length) return;
      LOOK_SPOTS.forEach(function (s) {
        var b = doc.createElement('button');
        b.type = 'button'; b.className = 'prop-spot';
        b.setAttribute('aria-expanded', 'false');
        b.innerHTML = '<i aria-hidden="true"></i><span class="prop-spot__t"></span><span class="prop-spot__d"></span>';
        b.querySelector('.prop-spot__t').textContent = s.t;
        b.querySelector('.prop-spot__d').textContent = s.x;
        b.addEventListener('click', function (e) {
          e.stopPropagation();
          var on = !b.classList.contains('is-open');
          look.spots.forEach(function (o) { o.el.classList.remove('is-open'); o.el.setAttribute('aria-expanded', 'false'); });
          b.classList.toggle('is-open', on); b.setAttribute('aria-expanded', on ? 'true' : 'false');
        });
        spotsWrap.appendChild(b);
        look.spots.push({ el: b, s: s });
      });
    }
    function placeSpots(cam) {
      var fit = fitVec(), w = walk.cw, h = walk.ch;
      look.spots.forEach(function (o) {
        var s = o.s, d = s.d - 0.5;
        /* invert q = c + p/(z(1+k d)) - o d  →  p = (q - c + o d) z (1+k d) */
        var px = (s.u - cam.c[0] + cam.o[0] * d) * cam.z * (1 + cam.k * d) / fit[0] + 0.5;
        var py = (s.v - cam.c[1] + cam.o[1] * d) * cam.z * (1 + cam.k * d) / fit[1] + 0.5;
        var vis = px > 0.03 && px < 0.97 && py > 0.08 && py < 0.9;
        o.el.style.display = vis ? '' : 'none';
        if (vis) o.el.style.transform = 'translate(' + (px * w).toFixed(1) + 'px,' + (py * h).toFixed(1) + 'px)';
      });
    }
    function openLook() {
      if (look.open || !walk.ok) return;
      look.open = true; buildSpots();
      if (PANO_360 && !walk.pano && !walk.panoLoading) {
        walk.panoLoading = true;
        var pim = new Image();
        pim.onload = function () { walk.pano = tex(pim); };
        pim.src = R + 'pano-' + (small ? 2048 : 4096) + '.webp';
      }
      lookWrap.hidden = false; view.classList.add('is-look');
      if (btn360) btn360.setAttribute('aria-expanded', 'true');
      var DOE = window.DeviceOrientationEvent;
      var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
      if (coarse && DOE && !look.gyroBound) {
        var bind = function () {
          look.gyroBound = true;
          var base = null;
          window.addEventListener('deviceorientation', function (e) {
            if (!look.open || e.gamma == null) return;
            if (!base) base = { g: e.gamma, b: e.beta };
            look.ty = clamp((e.gamma - base.g) / 20, -1, 1);
            look.tp = clamp((e.beta - base.b) / 16, -1, 1);
          }, { passive: true });
        };
        if (typeof DOE.requestPermission === 'function') DOE.requestPermission().then(function (s) { if (s === 'granted') bind(); }).catch(function () {});
        else bind();
      }
      setTimeout(function () { if (lookClose) lookClose.focus({ preventScroll: true }); }, 50);
    }
    function closeLook() {
      if (!look.open) return;
      look.open = false; look.ty = 0; look.tp = 0;
      lookWrap.hidden = true; view.classList.remove('is-look');
      if (btn360) btn360.setAttribute('aria-expanded', 'false');
    }
    if (btn360) btn360.addEventListener('click', openLook);
    if (lookClose) lookClose.addEventListener('click', function () { closeLook(); if (btn360) btn360.focus({ preventScroll: true }); });
    if (lookWrap) {
      lookWrap.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') { closeLook(); if (btn360) btn360.focus({ preventScroll: true }); return; }
        var k = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, -0.25], ArrowDown: [0, 0.25] }[e.key];
        if (k) { look.ty = clamp(look.ty + k[0], -1, 1); look.tp = clamp(look.tp + k[1], -1, 1); e.preventDefault(); }
      });
      lookWrap.addEventListener('pointerdown', function (e) {
        if (e.target.closest('.prop-spot,.prop-pano__close')) return;
        look.drag = { x: e.clientX, y: e.clientY, ty: look.ty, tp: look.tp, id: e.pointerId };
        try { lookWrap.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        lookWrap.classList.add('is-drag');
        if (lookHint) lookHint.classList.add('is-gone');
      });
      lookWrap.addEventListener('pointermove', function (e) {
        var d = look.drag; if (!d || e.pointerId !== d.id) return;
        var k = 2.4 / Math.max(300, lookWrap.clientWidth);
        look.ty = PANO_360 ? d.ty - (e.clientX - d.x) * k * 0.5 : clamp(d.ty - (e.clientX - d.x) * k, -1, 1);
        look.tp = clamp(d.tp - (e.clientY - d.y) * k, -1, 1);
      });
      var endLook = function () { look.drag = null; lookWrap.classList.remove('is-drag'); };
      lookWrap.addEventListener('pointerup', endLook);
      lookWrap.addEventListener('pointercancel', endLook);
    }
    function stepLook(dt) {
      if (!look.open) return;
      /* ease back toward centre when nothing is holding it */
      if (!look.drag && !look.gyroBound && !PANO_360) { look.ty *= Math.pow(0.35, dt); look.tp *= Math.pow(0.35, dt); }
      var k = Math.min(1, dt * 7);
      look.yaw += (look.ty - look.yaw) * k; look.pitch += (look.tp - look.pitch) * k;
    }
    if (view && !reduced) {
      view.addEventListener('pointermove', function (e) {
        if (look.open || (e.pointerType && e.pointerType !== 'mouse')) return;
        var r = view.getBoundingClientRect();
        walk.tmx = clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5);
        walk.tmy = clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5);
      }, { passive: true });
      view.addEventListener('pointerleave', function () { walk.tmx = 0; walk.tmy = 0; });
    }
    initWalk();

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
      window.addEventListener('resize', function () { measure(); }, { passive: true });
      if (S && S.ScrollTrigger && S.ScrollTrigger.addEventListener) S.ScrollTrigger.addEventListener('refresh', measure);
      window.addEventListener('load', measure);
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (en) {
          en.forEach(function (e) { visible = e.isIntersecting; if (visible) { measure(); paintFrames(true); } });
        }, { rootMargin: '120px 0px' }).observe(show);
      } else visible = true;

      var frame = function (dt) {
        if (!visible) return;
        target = readTarget();
        var k = 1 - Math.exp(-(dt || 0.016) * 4.5);
        cur = reduced ? Math.round(target) : cur + (target - cur) * k;
        if (Math.abs(target - cur) < 0.0005) cur = target;
        setActive(clamp(Math.round(target), 0, steps.length - 1));
        paintFrames(false);
        stepLook(dt || 0.016);
        drawWalk(cur, dt || 0.016);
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
