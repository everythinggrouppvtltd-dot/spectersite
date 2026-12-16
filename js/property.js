/* =========================================================================
   SPECTER AUTOMATIONS — property.js
   04 · 3D PROPERTY EXPERIENCES — controller

   1. Walkthrough: the furnished apartment from property-scene.js. Scroll
      position through the five steps scrubs the camera through five stops:
      entrance, living room → kitchen, top-down plan, cut-away, tower overview.
      - the 3D scene is only built when the section is ~1.5 screens away; a
        pre-rendered poster shows until the first frame is ready;
      - draws only while on screen and only when the camera moved, through
        SPECTER.raf (no extra loop);
      - prefers-reduced-motion: no scrubbing, the view snaps between stops;
      - no WebGL (or a lost context): five pre-rendered stills swap instead.
   2. Floor plate: six units drawn as an architectural plan (poché walls, door
      swings, furniture, room sizes). Hover / tap / keyboard shows details.

   Sample project: "Velora Residences, Tower B" is invented for this page.
   ========================================================================= */
(function () {
  'use strict';

  var WA = '919513578910';
  var doc = document;
  var STILLS = 'assets/property/stills/stop-';

  function q(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function waLink(text) { return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(text); }

  var ROOMS = ['Entrance', 'Living & kitchen', 'Floor plan', 'Cut-away', 'Tower overview'];

  var UNITS = [
    { id: '12A', bhk: 3, area: '1,280 sq ft', facing: 'North-east', balc: 2, status: 'avail', x: 20,  y: 20,  w: 320, h: 200, row: 'top' },
    { id: '12B', bhk: 2, area: '940 sq ft',   facing: 'North',      balc: 1, status: 'sold',  x: 350, y: 20,  w: 260, h: 200, row: 'top' },
    { id: '12C', bhk: 3, area: '1,310 sq ft', facing: 'North-west', balc: 2, status: 'hold',  x: 620, y: 20,  w: 320, h: 200, row: 'top' },
    { id: '12D', bhk: 2, area: '905 sq ft',   facing: 'South-east', balc: 1, status: 'avail', x: 20,  y: 300, w: 260, h: 200, row: 'bot' },
    { id: '12E', bhk: 4, area: '1,720 sq ft', facing: 'South',      balc: 3, status: 'avail', x: 290, y: 300, w: 380, h: 200, row: 'bot' },
    { id: '12F', bhk: 2, area: '925 sq ft',   facing: 'South-west', balc: 1, status: 'avail', x: 680, y: 300, w: 260, h: 200, row: 'bot' }
  ];
  var STATUS = { avail: 'Available', hold: 'On hold', sold: 'Sold' };
  var MPX = 0.043;   /* metres per plan unit, so a 320×200 unit reads ~119 m² */

  function webglOK() {
    try {
      var c = doc.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch (e) { return false; }
  }

  function init() {
    var section = q('#property');
    if (!section || section.__propInit) return;
    section.__propInit = true;

    var S = window.SPECTER || null;
    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!((mq && mq.matches) || (S && S.reducedMotion));
    if (mq && mq.addEventListener) {
      mq.addEventListener('change', function (e) { reduced = e.matches; snap = true; dirty = true; });
    }

    function scrollToY(y) {
      var lenis = S && S.lenis;
      if (lenis && typeof lenis.scrollTo === 'function') {
        try { lenis.scrollTo(y, { duration: reduced ? 0 : 1.2 }); return; } catch (e) { /* fall through */ }
      }
      window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
    }

    qa('[data-prop-wa]', section).forEach(function (a) {
      a.href = waLink('Hi Specter Automations, I saw the 3D property walkthrough on your site and would like to talk about a real estate project.');
    });

    /* ======================================================= SHOWCASE */
    var show = q('[data-prop-show]', section);
    var steps = qa('[data-prop-step]', section);
    var stops = qa('[data-prop-go]', section);
    var roomEl = q('[data-prop-room]', section);
    var idxEl = q('[data-prop-idx]', section);
    var barEl = q('[data-prop-bar]', section);
    var canvas = q('[data-prop-canvas]', section);
    var stillImg = q('[data-prop-still]', section);
    var view = q('[data-prop-view]', section);

    var centers = [];
    var target = 0, cur = 0, active = -1;
    var visible = false, dirty = true, snap = true;
    var ptr = { x: 0, y: 0, tx: 0, ty: 0 };
    var api = null, building = false, failed = false;

    function measure() {
      var y = window.pageYOffset || 0;
      centers = steps.map(function (s) {
        var r = s.getBoundingClientRect();
        return r.top + y + r.height / 2;
      });
      dirty = true;
    }
    function anchorFrac() { return window.innerWidth <= 900 ? 0.74 : 0.5; }
    function readTarget() {
      if (!centers.length) return 0;
      var a = (window.pageYOffset || 0) + window.innerHeight * anchorFrac(), n = centers.length;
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
      /* stills mode (no WebGL): swap the pre-rendered frame */
      if (stillImg && (failed || !api)) {
        var src = STILLS + i + '.webp';
        if (stillImg.getAttribute('src') !== src) stillImg.setAttribute('src', src);
      }
    }

    stops.forEach(function (b) {
      b.addEventListener('click', function () {
        var i = +b.getAttribute('data-prop-go');
        if (!centers.length) measure();
        scrollToY(centers[i] - window.innerHeight * anchorFrac());
      });
    });

    function quality() {
      var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      var cores = navigator.hardwareConcurrency || 4, mem = navigator.deviceMemory || 4;
      var low = coarse || cores <= 4 || mem <= 4 || window.innerWidth < 700;
      var force = (window.location.search.match(/[?&]propq=(high|low)\b/) || [])[1];
      if (force) low = force === 'low';
      return { low: low, dpr: Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 1.75) };
    }
    var Q = quality();

    function resize() {
      if (!api || !view) return;
      var w = Math.max(1, view.clientWidth), h = Math.max(1, view.clientHeight);
      if (w === resize.w && h === resize.h) return;
      resize.w = w; resize.h = h;
      api.resize(w, h, Q.dpr);
      dirty = true;
    }

    function useStills() {
      failed = true;
      if (view) view.classList.add('is-stills');
      if (canvas) canvas.style.display = 'none';
      active = -1;
      setActive(clamp(Math.round(target), 0, steps.length - 1));
    }

    function build() {
      if (building || api || failed) return;
      building = true;
      if (!window.THREE || !window.SPECTER_PROPERTY_SCENE || !webglOK()) { useStills(); return; }
      if (view) view.classList.add('is-loading');
      window.SPECTER_PROPERTY_SCENE.create(canvas, { quality: Q.low ? 'low' : 'high' }).then(function (a) {
        api = a;
        resize();
        if (window.ResizeObserver) new ResizeObserver(resize).observe(view);
        else window.addEventListener('resize', resize, { passive: true });
        canvas.addEventListener('webglcontextlost', function (e) {
          e.preventDefault();
          try { api.dispose(); } catch (err) { /* ignore */ }
          api = null; useStills();
        }, false);
        snap = true; dirty = true;
        /* show the canvas once a real frame has been drawn */
        requestAnimationFrame(function () {
          if (view) { view.classList.remove('is-loading'); view.classList.add('is-live'); }
        });
      }).catch(function (err) {
        if (window.console) console.warn('[property] 3D disabled:', err && err.message);
        useStills();
      });
    }

    if (show) {
      var fine = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
      if (fine && view) {
        view.addEventListener('pointermove', function (e) {
          var r = view.getBoundingClientRect();
          ptr.tx = clamp((e.clientX - r.left) / r.width - 0.5, -0.5, 0.5);
          ptr.ty = clamp((e.clientY - r.top) / r.height - 0.5, -0.5, 0.5);
        }, { passive: true });
        view.addEventListener('pointerleave', function () { ptr.tx = 0; ptr.ty = 0; }, { passive: true });
      }

      measure();
      window.addEventListener('resize', measure, { passive: true });
      if (S && S.ScrollTrigger && S.ScrollTrigger.addEventListener) S.ScrollTrigger.addEventListener('refresh', measure);
      window.addEventListener('load', measure);

      if ('IntersectionObserver' in window) {
        /* build early: ~1.5 screens before the section arrives */
        new IntersectionObserver(function (en, obs) {
          en.forEach(function (e) { if (e.isIntersecting) { build(); obs.disconnect(); } });
        }, { rootMargin: '150% 0px' }).observe(section);
        new IntersectionObserver(function (en) {
          en.forEach(function (e) { visible = e.isIntersecting; if (visible) { measure(); snap = true; dirty = true; } });
        }, { rootMargin: '120px 0px' }).observe(show);
      } else {
        visible = true; build();
      }

      var frame = function (dt) {
        if (!visible) return;
        target = readTarget();
        var goal = reduced ? Math.round(target) : target;
        var k = 1 - Math.exp(-(dt || 0.016) * 3.6);
        var before = cur;
        if (snap || reduced) { cur = goal; snap = false; }
        else cur += (goal - cur) * k;
        if (Math.abs(goal - cur) < 0.0004) cur = goal;

        var pb = ptr.x + ptr.y;
        if (!reduced) { ptr.x += (ptr.tx - ptr.x) * k; ptr.y += (ptr.ty - ptr.y) * k; }
        else { ptr.x = ptr.y = 0; }

        setActive(clamp(Math.round(target), 0, steps.length - 1));
        if (barEl) barEl.style.transform = 'scaleX(' + (target / (steps.length - 1)).toFixed(4) + ')';

        if (!api) return;
        if (!dirty && before === cur && Math.abs(pb - (ptr.x + ptr.y)) < 1e-5) return;
        dirty = false;
        api.place(cur, ptr.x, ptr.y);
        api.render();
      };
      if (S && typeof S.raf === 'function') S.raf(frame);
      else {
        var last = 0;
        var loop = function (t) { frame(last ? (t - last) / 1000 : 0.016); last = t; requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
      }
      /* expose a tiny hook for tooling (renders stills of each stop) */
      window.__specterProperty = {
        ready: function () { return !!api; },
        stop: function (i) { if (!api) return false; resize(); api.place(i, 0, 0); api.render(); return true; },
        still: function (i, w, h) {
          if (!api) return null;
          api.resize(w, h, 1); api.place(i, 0, 0); api.render();
          var d = canvas.toDataURL('image/webp', 0.8);
          resize.w = 0; resize(); dirty = true;
          return d;
        }
      };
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
