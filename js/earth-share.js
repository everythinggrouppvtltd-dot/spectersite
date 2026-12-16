/* =========================================================================
   EARTH SHARE — one planet behind the whole page
   -------------------------------------------------------------------------
   The hero's globe is the only renderer. This module does four things:

   1. keeps the globe alive past the manifesto (app.js lifts the hero gate),
      driving its screen position, scale, spin and latitude tilt from page
      progress with damped easing;
   2. repaints each recoloured section's own ground on a clipped layer, so a
      handful of hand-cut windows show the planet through the section;
   3. breathes the windows and widens them while the section is centred;
   4. opens the Contact surface like a curtain as the footer arrives, where
      the globe is finally shown whole.

   Positions are authored as viewport fractions, then converted to world
   units with the hero's own solve, so the framing holds at any aspect ratio.
   No layout is read inside the frame loop.

   Every opening is LIVE-GATED: each frame the module tests the opening's
   rectangle against the damped globe disc. An opening only opens when the
   planet is actually behind it (>= 35% covered), and slides shut again when
   the globe moves away, so no window is ever an empty black cut.
   ========================================================================= */
(function () {
  'use strict';

  var doc = document;
  var root = doc.documentElement;

  var CFG = {
    /* ---- travel -------------------------------------------------------
       Keys are in VIEWPORT fractions:
         x, y  0 = centre, positive = right / up
         r     globe radius as a fraction of viewport height
         spin  extra spin in radians at that key
         tilt  latitude tilt in degrees at that key
       j = 0 is where the hero phase ends, j = 1 is the bottom of the page.

       The globe is deliberately LARGE: apparent diameter is 90-130% of the
       viewport height through the middle of the page, so a good part of the
       disc is always behind the central band and both side gutters. The
       horizontal offsets stay small for the same reason - a big planet that
       swings hard leaves the side openings looking at empty space. */
    travel: [
      /* the hero's own settled size, so the hand-off at the top is invisible */
      { j: 0.00, x:  0.00, y: -0.02, r: 0.55, spin: 0.00, tilt:   0 },
      /* 90-130% of the viewport height: r is a radius in viewport heights,
         so 0.62-0.66 renders a 124-132% disc. The horizontal drift is what
         carries it out to a gutter, so a big part of the disc is always
         behind the central band and one of the two side bands. */
      { j: 0.10, x: -0.18, y:  0.06, r: 0.60, spin: 0.18, tilt:   9 },
      { j: 0.22, x: -0.32, y:  0.00, r: 0.64, spin: 0.30, tilt: -14 },
      { j: 0.38, x:  0.30, y: -0.04, r: 0.65, spin: 0.44, tilt:  18 },
      { j: 0.54, x: -0.31, y:  0.00, r: 0.65, spin: 0.58, tilt:  -8 },
      { j: 0.68, x:  0.29, y: -0.04, r: 0.65, spin: 0.72, tilt:  22 },
      { j: 0.82, x: -0.16, y:  0.00, r: 0.65, spin: 0.86, tilt:  10 },
      /* the footer: the radius is solved from the viewport width in tick(),
         so r here is only the pre-footer target; y settles the limb low so
         the atmosphere rim sits inside the top edge */
      { j: 0.92, x:  0.00, y: -0.30, r: 0.70, spin: 0.94, tilt:   4 },
      { j: 1.00, x:  0.00, y: -0.62, r: 0.74, spin: 1.00, tilt:   0 }
    ],
    /* the footer shows the whole planet: diameter in viewport WIDTHS */
    footerWidth: 1.02,
    footerMaxH: 1.85,   // cap the diameter at this many viewport heights
    damp: 0.075,        // per-frame easing toward the travel target
    spinIdle: 0.035,    // continuous slow spin, radians / second
    scrollSpin: 0.55,   // extra spin per viewport of scroll delta
    tiltWobble: 3.0,    // degrees of slow latitude drift

    /* live gating: an opening opens when this much of its own area is
       covered by the globe disc, and closes below the second number */
    liveOpen: 0.35,
    liveClose: 0.18,
    liveEase: 400,      // ms for the open/close slide

    /* texture tier: once the globe is taller than the viewport, ask the
       Earth module for its sharper map set (capable devices only) */
    sharpAt: 1.0,       // diameter / viewport height

    /* the curtain over one viewport before the footer's top edge */
    revealSpan: 1.0,    // viewport heights

    /* ---- per-section windows ------------------------------------------
         cx, cy   centre, % of the section box
         w, h     size in px (for gap and line, w is a % of the width)
         side     -1 left gutter, +1 right gutter; those are clamped so they
                  can never touch the copy column
         shape    gap | line | vslit | port | lens | notch
       Layout rules:
         * the boundary "horizon" gap and the padding lines sit in the
           middle band, where the globe is always behind (they are enlarged);
         * every side window is live-gated, so it only opens on the swing
           where the planet actually sits behind it;
         * nothing may overlap the text column - sizeHost() enforces that
           and moves a window into the padding rather than shrinking it.
       Hero, marquee, manifesto and services are deliberately absent: they
       either already show the planet or sit under a full-bleed photo. */
    slits: {
      lab: [
        { shape: 'gap',   cx: 50,   cy: 0.26, w: 97, h: 16 },
        { shape: 'line',  cx: 50,   cy: 99.5, w: 44, h: 9 },
        { shape: 'line',  cx: 50,   cy: 1.10, w: 34, h: 9 },
        { shape: 'port',  cx: 2.2,  cy: 16,   w: 96, h: 96, side: -1 },
        { shape: 'lens',  cx: 98.2, cy: 40,   w: 62, h: 240, side: 1 }
      ],
      property: [
        { shape: 'gap',   cx: 50,   cy: 0.26, w: 97, h: 16 },
        { shape: 'line',  cx: 50,   cy: 99.5, w: 42, h: 9 },
        { shape: 'vslit', cx: 98.2, cy: 22,   w: 7,  h: 190, side: 1 },
        { shape: 'port',  cx: 2.2,  cy: 62,   w: 92, h: 92, side: -1 }
      ],
      work: [
        { shape: 'gap',   cx: 50,   cy: 0.26, w: 97, h: 16 },
        { shape: 'line',  cx: 50,   cy: 99.5, w: 40, h: 9 },
        { shape: 'vslit', cx: 2.2,  cy: 30,   w: 7,  h: 200, side: -1 },
        { shape: 'port',  cx: 98.2, cy: 16,   w: 100, h: 100, side: 1 },
        { shape: 'lens',  cx: 98.0, cy: 74,   w: 58, h: 200, side: 1 }
      ],
      crm: [
        { shape: 'gap',   cx: 50,   cy: 0.26, w: 97, h: 16 },
        { shape: 'line',  cx: 50,   cy: 99.5, w: 42, h: 9 },
        { shape: 'line',  cx: 68,   cy: 0.95, w: 26, h: 9 },
        { shape: 'notch', cx: 99.9, cy: 48,   w: 56, h: 180, side: 1 },
        { shape: 'port',  cx: 2.2,  cy: 70,   w: 92, h: 92, side: -1 }
      ],
      nfc: [
        { shape: 'gap',   cx: 50,   cy: 0.26, w: 97, h: 16 },
        { shape: 'line',  cx: 50,   cy: 99.5, w: 40, h: 9 },
        { shape: 'vslit', cx: 98.2, cy: 24,   w: 7,  h: 190, side: 1 },
        { shape: 'lens',  cx: 2.2,  cy: 48,   w: 56, h: 200, side: -1 },
        { shape: 'port',  cx: 98.0, cy: 84,   w: 92, h: 92, side: 1 }
      ],
      method: [
        { shape: 'gap',   cx: 50,   cy: 0.26, w: 97, h: 16 },
        { shape: 'line',  cx: 50,   cy: 99.5, w: 42, h: 9 },
        { shape: 'port',  cx: 98.2, cy: 9,    w: 98, h: 98, side: 1 },
        { shape: 'vslit', cx: 2.2,  cy: 56,   w: 7,  h: 200, side: -1 },
        { shape: 'lens',  cx: 98.0, cy: 82,   w: 56, h: 190, side: 1 }
      ],
      contact: [
        { shape: 'gap',   cx: 50,   cy: 0.26, w: 97, h: 16 },
        { shape: 'line',  cx: 50,   cy: 99.5, w: 40, h: 9 },
        { shape: 'line',  cx: 20,   cy: 0.95, w: 24, h: 9 },
        { shape: 'lens',  cx: 98.2, cy: 32,   w: 58, h: 230, side: 1 },
        { shape: 'port',  cx: 2.2,  cy: 82,   w: 92, h: 92, side: -1 }
      ]
    }
  };

  /* the hero's own geometry, so fractions line up exactly */
  var CAM_Z = 4.55, CAM_FOV = 34;

  var HERO = window.SPECTER_HERO;
  if (!HERO || !HERO.setPage) return;      // older build: do nothing

  var reducedMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = !!(reducedMQ && reducedMQ.matches);
  var coarse = window.matchMedia ? window.matchMedia('(pointer: coarse)').matches : false;
  var weak = false;
  try {
    var Q = HERO.getQuality && HERO.getQuality();
    weak = !!(Q && (Q.weak || Q.mobile));
  } catch (e) { weak = coarse; }

  /* clip-path: path() gives real holes as separate subpaths; where it is
     unsupported, fall back to an SVG mask on the same element */
  var usePath = !!(window.CSS && CSS.supports &&
    (CSS.supports('clip-path', 'path(evenodd,"M0 0H10V10H0Z")') ||
     CSS.supports('-webkit-clip-path', 'path(evenodd,"M0 0H10V10H0Z")')));

  var vw = 1, vh = 1, visH = 1, visW = 1;
  function solveView() {
    vw = window.innerWidth || 1;
    vh = window.innerHeight || 1;
    visH = 2 * CAM_Z * Math.tan(CAM_FOV * Math.PI / 360);
    visW = visH * (vw / vh);
  }
  function clamp01(v) { return v < 0 ? 0 : (v > 1 ? 1 : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smooth(t) { t = clamp01(t); return t * t * (3 - 2 * t); }
  function r2(v) { return Math.round(v * 100) / 100; }

  /* ======================= window geometry ============================== */
  var hosts = [];

  function ellipseAt(cx, cy, w, h) {
    var hw = w / 2, hh = h / 2;
    return 'M' + r2(cx - hw) + ' ' + r2(cy) +
           'A' + r2(hw) + ' ' + r2(hh) + ' 0 1 0 ' + r2(cx + hw) + ' ' + r2(cy) +
           'A' + r2(hw) + ' ' + r2(hh) + ' 0 1 0 ' + r2(cx - hw) + ' ' + r2(cy) + 'Z';
  }

  /* Rebuild the clip for a host. `open` widens every hole about its centre
     while its section is centred; each hole is additionally scaled by its
     own damped `live` value (0 = that window is closed because the planet
     is not behind it). open >= 1.9 means "no surface left" (the curtain). */
  function buildClip(host, open) {
    var W = host.w, H = host.h;
    if (open >= 1.9) {
      if (host.key !== 'all') {
        host.key = 'all';
        host.layer.style.setProperty('--ew-clip', 'none');
        if (!usePath) host.layer.style.setProperty('--ew-mask', 'none');
      }
      return;
    }
    var q = Math.round(open * 20) / 20;             // 0.05 steps

    /* a signature that changes when any hole opens, closes or widens */
    var liveSig = '';
    for (var k = 0; k < host.slits.length; k++) {
      var lv = Math.round((host.slits[k].live === undefined ? 1 : host.slits[k].live) * 10) / 10;
      liveSig += lv;
    }
    var key = W + 'x' + H + ':' + q + ':' + host.slits.length + ':' + liveSig;
    if (host.key === key) return;
    host.key = key;

    function holeScale(i) {
      var lv = host.slits[i].live;
      return lv === undefined ? 1 : lv;
    }

    if (usePath) {
      var p = 'M0 0H' + W + 'V' + H + 'H0Z';
      for (var i = 0; i < host.slits.length; i++) {
        var b = host.slits[i].box;
        if (!b) continue;
        var ls = holeScale(i) * q;
        if (ls < 0.04) continue;                    // closed: leave no hole
        var cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        var w2 = b.shape === 'gap' ? b.gw : b.w;
        var h2 = b.h;
        if (b.shape === 'gap' || b.shape === 'line' || b.shape === 'vslit' || b.shape === 'notch') {
          p += 'M' + r2(cx - w2 * ls / 2) + ' ' + r2(cy - h2 * ls / 2) +
               'H' + r2(cx + w2 * ls / 2) + 'V' + r2(cy + h2 * ls / 2) +
               'H' + r2(cx - w2 * ls / 2) + 'Z';
        } else {
          p += ellipseAt(cx, cy, w2 * ls, h2 * ls);
        }
      }
      host.layer.style.setProperty('--ew-clip', 'path(evenodd,"' + p + '")');
    } else {
      /* fallback: the same geometry as a mask */
      var holes = '';
      for (var n = 0; n < host.slits.length; n++) {
        var e = host.slits[n].box;
        if (!e) continue;
        var es = holeScale(n) * q;
        if (es < 0.04) continue;
        var ecx = e.x + e.w / 2, ecy = e.y + e.h / 2;
        var ew = (e.shape === 'gap' ? e.gw : e.w) * es;
        holes += '<rect x="' + r2(ecx - ew / 2) + '" y="' + r2(ecy - e.h * es / 2) +
                 '" width="' + r2(ew) + '" height="' + r2(e.h * es) + '" rx="' + r2(e.h / 2) + '"/>';
      }
      var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H +
        '" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
        '<rect width="' + W + '" height="' + H + '" fill="#fff"/>' +
        '<g fill="#000">' + holes + '</g></svg>';
      host.layer.style.setProperty('--ew-mask', 'url("data:image/svg+xml;utf8,' +
        encodeURIComponent(svg) + '")');
    }
  }

  /* Copy the section's own background stack onto the layer, then let CSS
     take it off the section itself. */
  function copySurface(host) {
    var cs = getComputedStyle(host.el);
    var layer = host.layer;
    layer.style.backgroundImage = cs.backgroundImage === 'none' ? 'none' : cs.backgroundImage;
    layer.style.backgroundColor = cs.backgroundColor;
    layer.style.backgroundSize = cs.backgroundSize;
    layer.style.backgroundRepeat = cs.backgroundRepeat;
    layer.style.backgroundPosition = cs.backgroundPosition;
    var accent = cs.getPropertyValue('--s-accent').trim();
    if (accent) layer.style.setProperty('--ew-rim', accent);
  }

  function mountSection(id) {
    var el = doc.getElementById(id);
    var cfg = CFG.slits[id];
    if (!el || el.__ew || !cfg || !cfg.length) return;
    if (vw <= 460) return;                     // no windows on tiny screens

    var use = cfg;
    /* low power: just the two middle-band openings (they always show planet
       because they run along the boundary), so the cost is a fraction */
    if (weak || coarse) use = cfg.filter(function (c) { return !c.side; }).slice(0, 2);

    var layer = doc.createElement('div');
    layer.className = usePath ? 'ew' : 'ew ew-noPath';
    layer.setAttribute('aria-hidden', 'true');

    var rims = doc.createElement('div');
    rims.className = 'ew-rims';
    rims.setAttribute('aria-hidden', 'true');

    var host = { el: el, layer: layer, rims: rims, slits: [], w: 1, h: 1, key: '' };
    for (var i = 0; i < use.length; i++) {
      var rim = doc.createElement('div');
      rim.className = 'ew-rim';
      rim.dataset.shape = use[i].shape;
      /* desynchronised breathing, deterministic per slit */
      rim.style.setProperty('--ew-breath', (7.5 + (i * 1.7) % 4).toFixed(1) + 's');
      rim.style.setProperty('--ew-delay', (-(i * 1.9) % 6).toFixed(1) + 's');
      /* starts hidden: the frame loop fades it in only once the planet is
         really behind the opening, so no rim frames an empty cut */
      rim.style.opacity = '0';
      rims.appendChild(rim);
      host.slits.push({ el: rim, cfg: use[i], live: 0 });
    }

    copySurface(host);
    el.insertBefore(layer, el.firstChild);
    el.insertBefore(rims, layer.nextSibling);
    el.classList.add('ew-host');
    el.__ew = host;
    hosts.push(host);
  }

  /* Resolve each window to real pixels and keep it clear of the copy.
     Two rules, both enforced here rather than trusted to hand-tuned
     percentages:

       1. no window may overlap the text column. The column's CONTENT box is
          measured (its own padding subtracted), plus a 24px keep-out. A side
          window that would collide is moved into the free padding and, if it
          still does not fit, shrunk only as a last resort.
       2. the two middle-band openings are the ones that always have planet
          behind them, so they are the largest and they run along the section
          boundary where there is no copy at all.

     Runs in measure(), never in the frame loop. */
  function sizeHost(host) {
    var r = host.el.getBoundingClientRect();
    var W = Math.max(1, Math.round(r.width));
    var H = Math.max(1, Math.round(r.height));
    host.w = W; host.h = H;
    host.key = '';

    /* the free band: the wrap's CONTENT box (padding removed), minus 24px */
    var wrap = host.el.querySelector('.wrap');
    var safeL = 0, safeR = W, copyTop = 0, copyBottom = H;
    if (wrap) {
      var wr = wrap.getBoundingClientRect();
      var wcs = getComputedStyle(wrap);
      var pl = parseFloat(wcs.paddingLeft) || 0;
      var pr = parseFloat(wcs.paddingRight) || 0;
      var pt = parseFloat(wcs.paddingTop) || 0;
      var pb = parseFloat(wcs.paddingBottom) || 0;
      safeL = Math.max(0, wr.left - r.left + pl - 24);
      safeR = Math.min(W, wr.right - r.left - pr + 24);
      copyTop = Math.max(0, wr.top - r.top + pt - 24);
      copyBottom = Math.min(H, wr.bottom - r.top - pb + 24);
    }
    host.safeL = safeL; host.safeR = safeR;

    /* narrow screens: a touch bigger relative to the width, but only the
       middle-band openings (a handful), so the copy keeps its room */
    var bump = vw < 900 ? 1.12 : 1;

    for (var i = 0; i < host.slits.length; i++) {
      var sl = host.slits[i];
      var c = sl.cfg;
      if (sl.side === undefined) sl.side = c.side || 0;
      var side = sl.side;
      var w = (c.shape === 'gap' || c.shape === 'line') ? W * c.w / 100
            : c.w * bump;
      var h = c.h * (c.shape === 'gap' ? 1 : bump);
      var cx = c.cx / 100 * W, cy = c.cy / 100 * H;

      /* a gutter window carries the spot solved by retarget(), which is the
         only place the planet is really behind it */
      if (side && sl.cyPx) {
        w = sl.wPx || w;
        cy = sl.cyPx;
        cx = (side < 0) ? w / 2 : W - w / 2;
      } else if (side) {
        var room = (side < 0) ? Math.max(12, safeL) : Math.max(12, W - safeR);
        if (w > room) { w = room; }
        cx = (side < 0) ? w / 2 : W - w / 2;
      } else if (c.shape === 'line' || c.shape === 'gap') {
        /* middle band: the boundary gap and the padding lines run through
           the section's own top/bottom padding, where there is no copy */
        var centreOK = Math.abs(cx - W / 2) < 4;
        if (centreOK) {
          if (c.cy < 50) cy = Math.min(cy, Math.max(h / 2, copyTop - 26));
          else cy = Math.max(cy, Math.min(H - h / 2, copyBottom + 26));
        } else {
          /* a line inside the copy rows: push it clear of the column, and if
             there is no room beside it, drop it into the bottom padding */
          var inCopy = cx + w / 2 > safeL && cx - w / 2 < safeR;
          if (inCopy) {
            var toLeft = cx < W / 2;
            cx = toLeft ? Math.max(w / 2, safeL - w / 2 - 14)
                        : Math.min(W - w / 2, safeR + w / 2 + 14);
            if (cx - w / 2 < 2 || cx + w / 2 > W - 2) {
              cx = W * 0.5;
              cy = Math.min(H - h / 2, copyBottom + 30);
            }
          }
        }
      }

      /* clamp outright so rounding can never poke into the copy */
      w = Math.max(4, Math.min(w, W));
      cx = Math.max(w / 2, Math.min(W - w / 2, cx));
      cy = Math.max(h / 2, Math.min(H - h / 2, cy));

      sl.box = {
        x: Math.round(cx - w / 2), y: Math.round(cy - h / 2),
        w: Math.max(2, Math.round(w)), h: Math.max(2, Math.round(h)),
        shape: c.shape, gw: c.shape === 'gap' ? w : 0,
        side: c.side || 0
      };
      if (sl.live === undefined) sl.live = 0;   // opens on the first coverage test
      sl.dropped = !!(c.side && !side);
      if (sl.dropped) sl.live = 0;

      var st = sl.el.style;
      st.left = sl.box.x + 'px';
      st.top = sl.box.y + 'px';
      st.width = sl.box.w + 'px';
      st.height = sl.box.h + 'px';
      st.inset = 'auto';
    }
    buildClip(host, host._open || 1);
  }

  /* ============================ the journey ============================= */
  var heroEnd = 0.2;
  var revealStart = 1, revealSpan = 1;
  var contactEl = null, footerEl = null;
  var maxScroll = 1;
  var spans = [];

  function pageTop(el) {
    return el.getBoundingClientRect().top + (window.pageYOffset || 0);
  }

  function measure() {
    solveView();
    maxScroll = Math.max(1, root.scrollHeight - vh);

    /* very small screens: no windows at all, and the section's own surface
       must come back, so drop the host class instead of hiding the layer */
    var off = vw <= 460;
    for (var a = 0; a < hosts.length; a++) {
      var hh = hosts[a];
      if (hh.off === off) continue;
      hh.off = off;
      hh.el.classList.toggle('ew-host', !off);
      hh.layer.style.display = off ? 'none' : '';
      hh.rims.style.display = off ? 'none' : '';
    }

    var man = doc.getElementById('manifesto');
    if (man) heroEnd = clamp01((pageTop(man) + man.offsetHeight) / maxScroll);

    contactEl = doc.getElementById('contact');
    footerEl = doc.getElementById('footer');
    if (footerEl) {
      revealSpan = Math.max(1, vh * CFG.revealSpan);
      revealStart = pageTop(footerEl) - revealSpan;
      footerEl.classList.add('ew-floor');
    }

    spans.length = 0;
    for (var i = 0; i < hosts.length; i++) {
      var h = hosts[i];
      var top = pageTop(h.el);
      var bottom = top + h.el.offsetHeight;
      /* sizeHost() first: it resolves the safe box retarget() needs, then
         retarget() solves where the planet really passes, then sizeHost()
         again to lay the rims out at those solved spots */
      sizeHost(h);
      retarget(h, top, bottom);
      sizeHost(h);
      spans.push({ host: h, top: top, bottom: bottom });
    }
  }

  /* Retarget a section's gutter windows onto the globe's real track.

     A window only shows planet when the disc covers it, and the disc's
     screen position barely moves vertically while the section's content
     scrolls past it. So a hand-placed `cy` almost never coincides with the
     disc. Instead, for each candidate scroll position where the disc does
     reach a gutter, solve the section-local y that puts the window under the
     disc at that exact moment:

         cy = (screenY_of_disc - (sectionTop - scrollY)) / sectionHeight

     The best-scoring spot wins, so every gutter window ends up parked where
     the planet genuinely passes. A window with no valid spot in its own
     section's scroll range is dropped rather than left as an empty cut.
     Runs in measure(), never in the frame loop. */
  function retarget(host, top, bottom) {
    var H = host.h, W = host.w;
    if (!H || !W) return;

    for (var n = 0; n < host.slits.length; n++) {
      var sl = host.slits[n];
      var c = sl.cfg;
      if (!sl.side) continue;                       // only gutter windows

      var wPx = Math.min(c.w, (sl.side < 0 ? host.safeL : W - host.safeR) - 4);
      if (wPx < 8) wPx = Math.max(8, Math.min(c.w, 40));
      var hPx = Math.min(c.h, H - 8);

      var best = null;
      var y0 = Math.max(0, top - vh), y1 = Math.min(maxScroll, bottom);

      for (var k = 0; k <= 24; k++) {
        var sy = y0 + (y1 - y0) * (k / 24);
        var pk = sy / maxScroll;
        var jk = pk <= heroEnd ? 0 : clamp01((pk - heroEnd) / Math.max(1e-4, 1 - heroEnd));
        var kk = sample(jk);
        var gx = vw * 0.5 * (1 + kk.x);
        var gy = vh * 0.5 * (1 - kk.y);
        var gr = kk.r * vh;

        /* Place the window so its centre sits exactly on the disc's screen
           y; then the only question left is horizontal reach. cyPx is the
           section-local y that puts the window there at this scroll. */
        var cyPx = gy - (top - sy);
        if (cyPx - hPx / 2 < 2 || cyPx + hPx / 2 > H - 2) continue;

        for (var sd = -1; sd <= 1; sd += 2) {
          var cxPx = sd < 0 ? wPx / 2 : W - wPx / 2;
          /* window rect in SCREEN space (this is what the disc test needs) */
          var sx0 = cxPx - wPx / 2, sy0 = gy - hPx / 2;
          var hit = 0;
          for (var iy = 0; iy < 3; iy++) {
            for (var ix = 0; ix < 3; ix++) {
              var px = sx0 + wPx * (ix + 0.5) / 3;
              var py = sy0 + hPx * (iy + 0.5) / 3;
              var ddx = px - gx, ddy = py - gy;
              if (ddx * ddx + ddy * ddy <= gr * gr) hit++;
            }
          }
          var cov = hit / 9;
          if (!best || cov > best.cov) {
            best = { cov: cov, side: sd, cy: cyPx, w: wPx };
          }
        }
      }

      if (!best || best.cov < CFG.liveOpen) {
        /* The planet never covers a gutter window in this section's range.
           Rather than cut an empty hole, redistribute it to the middle band:
           a boundary gap in the top padding, where the disc always is. */
        sl.side = 0;
        sl.dropped = false;
        sl.redistributed = true;
        c.shape = (H > 60) ? 'line' : 'port';
        c.cx = 50;
        c.cy = (n % 2 === 0) ? 0.30 : 99.4;
        c.w = 26;
        c.h = 9;
        continue;
      }
      sl.side = best.side;
      sl.dropped = false;
      sl.wPx = best.w;
      sl.cyPx = best.cy;
    }
  }

  /* Key 0 is not authored: it is the hero's own settled horizon pose, read
     live, so the hand-off from the hero travel to the page travel starts
     from exactly where the globe already is (same position, size, tilt and
     spin). Authoring it by hand left a visible jump at the manifesto's end. */
  var spinBase = 0.46;
  function keyZero() {
    var base = CFG.travel[0];
    var hz = HERO.getHorizon && HERO.getHorizon();
    if (!hz || !hz.ready || !(hz.scale > 0)) return base;
    spinBase = hz.spin;
    return {
      j: 0, x: 0,
      y: hz.y / (visH * 0.5),
      r: hz.scale / visH,
      spin: 0,
      tilt: hz.pitchDeg + 18          /* page pitch is -18deg + tilt */
    };
  }

  /* the travel key at progress p, smoothstepped between keys */
  function sample(p) {
    var t = CFG.travel, n = t.length, i;
    var k0 = keyZero();
    if (p <= t[0].j) return { j: t[0].j, x: k0.x, y: k0.y, r: k0.r, spin: k0.spin, tilt: k0.tilt };
    for (i = 0; i < n - 1; i++) {
      if (p <= t[i + 1].j) {
        var a = i === 0 ? k0 : t[i], b = t[i + 1];
        var u = smooth((p - a.j) / Math.max(1e-6, b.j - a.j));
        return {
          j: p,
          x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), r: lerp(a.r, b.r, u),
          spin: lerp(a.spin, b.spin, u), tilt: lerp(a.tilt, b.tilt, u)
        };
      }
    }
    var z = t[n - 1];
    return { j: z.j, x: z.x, y: z.y, r: z.r, spin: z.spin, tilt: z.tilt };
  }

  /* The footer shows the whole planet. Its radius is solved from the
     viewport WIDTH (so it reads as a huge planet), capped to a little over
     the viewport height so the limb and atmosphere rim stay on screen. */
  function footerRadius() {
    /* r is in world units; px->world is visH/vh */
    var want = CFG.footerWidth * vw * 0.5 * visH / Math.max(1, vh);
    /* guard ultra-wide screens where "one width" would dwarf the planet */
    var cap = CFG.footerMaxH * 0.5 * visH;
    return Math.min(want, cap);
  }

  var s = { x: 0, y: 0, r: 0.5, tilt: 0, spin: 0, live: false };
  var spinIdle = 0, lastScroll = 0, frameN = 0, dAcc = 0;
  var sharpAsked = false;

  /* How much of an opening's rectangle is covered by the globe disc.
     Cheap grid test: 4x4 samples, no layout reads (the rect is cached, and
     the globe centre comes from the damped values). */
  function coverage(box, hostTop, gx, gy, gr) {
    var x0 = box.x, y0 = hostTop + box.y;
    var bw = Math.max(1, box.gw || box.w), bh = Math.max(1, box.h);
    var hits = 0, N = 4;
    for (var iy = 0; iy < N; iy++) {
      var py = y0 + bh * (iy + 0.5) / N;
      for (var ix = 0; ix < N; ix++) {
        var px = x0 + bw * (ix + 0.5) / N;
        var dx = px - gx, dy = py - gy;
        if (dx * dx + dy * dy <= gr * gr) hits++;
      }
    }
    return hits / (N * N);
  }

  var reducedDone = false;
  function applyReduced() {
    if (!reduced || reducedDone) return;
    reducedDone = true;
    root.classList.add('ew-still');
    /* the planet parks behind the middle of the page at a fixed size, so the
       middle-band openings always look onto it and nothing moves */
    HERO.setPage({
      x: 0, y: 0, scale: 0.62 * visH, spin: 0.6, tilt: 0.26
    });
    /* no gating loop: keep only the middle-band openings, the ones that
       always have planet behind them at this framing, so a static page never
       shows an empty cut */
    for (var i = 0; i < hosts.length; i++) {
      var h = hosts[i];
      h._open = 1;
      for (var n = 0; n < h.slits.length; n++) {
        var sl = h.slits[n];
        sl.live = sl.cfg.side ? 0 : 1;
        if (sl.el) sl.el.style.opacity = String((sl.cfg.shape === 'gap' ? 0.55 : 0.8) * sl.live);
      }
      buildClip(h, 1);
    }
  }

  function tick(dt) {
    frameN++;
    if (reduced) { applyReduced(); return; }

    var y = window.pageYOffset || 0;
    var p = y / maxScroll;

    var dScroll = (y - lastScroll) / vh;
    lastScroll = y;
    spinIdle += dt * CFG.spinIdle;
    s.spin += dScroll * CFG.scrollSpin;

    var j = p <= heroEnd ? -1 : clamp01((p - heroEnd) / Math.max(1e-4, 1 - heroEnd));

    if (j < 0) {
      if (s.live) { s.live = false; HERO.setPage(null); }
    } else {
      if (!s.live) { s.live = true; snapTo(sample(j)); }
      var k = sample(j);
      var wob = Math.sin(spinIdle * 0.6) * CFG.tiltWobble;
      /* frame-rate independent damping: the same glide at 30, 60 or 120 Hz
         (a fixed per-frame factor ran twice as fast on a 120 Hz screen) */
      dAcc += dt;

      /* below the footer band the radius comes from the viewport width, so
         the planet settles big enough to show its limb and atmosphere */
      var rTarget = k.r * visH;
      var footT = smooth((k.j - 0.88) / 0.12);
      if (footT > 0) rTarget = lerp(rTarget, footerRadius(), footT);

      if (!weak || (frameN % 2 === 0)) {
        var d = 1 - Math.pow(1 - CFG.damp, Math.min(dAcc, 0.1) * 60);
        dAcc = 0;
        s.x += (k.x * visW * 0.5 - s.x) * d;
        s.y += (k.y * visH * 0.5 - s.y) * d;
        s.r += (rTarget - s.r) * d;
        s.tilt += ((k.tilt + wob) - s.tilt) * d;
        HERO.setPage({
          x: s.x, y: s.y, scale: s.r,
          spin: k.spin + spinBase + spinIdle + s.spin,
          tilt: s.tilt * Math.PI / 180
        });

        /* the globe is now taller than the viewport: ask for the sharper
           map set once, on capable devices only, so the limb never blurs.
           s.r is a world-space radius, so compare in px via the solve. */
        if (!sharpAsked && !weak && !reduced &&
            s.r * 2 * (vh / visH) >= vh * CFG.sharpAt && HERO.upgradeTextures) {
          sharpAsked = true;
          try { HERO.upgradeTextures(); } catch (e) { /* stay on this tier */ }
        }
      }
    }

    /* the curtain */
    var reveal = revealSpan > 0 ? clamp01((y - revealStart) / revealSpan) : 0;

    /* the windows: widen while centred, open fully for the curtain, and
       close wherever the planet is not actually behind the opening */
    var pxPerWorld = vh / visH;
    var gx = vw * 0.5 + s.x * pxPerWorld;
    var gy = vh * 0.5 - s.y * pxPerWorld;   // world +y is up, screen y is down
    var gr = s.r * pxPerWorld;
    var liveStep = 1 - Math.exp(-dt * (1000 / CFG.liveEase));

    for (var i = 0; i < spans.length; i++) {
      var sp = spans[i], h = sp.host;
      var mid = (sp.top + sp.bottom) * 0.5 - y;
      var centred = 1 - Math.min(1, Math.abs(mid / vh - 0.5) * 1.7);
      var open = 1 + Math.max(0, centred) * 0.25;

      /* live gating: only on screen, and only where the disc really is */
      var onScreen = mid > -vh * 0.85 && mid < vh * 1.85;
      var changed = false;
      var hostTop = sp.top - y;
      for (var n = 0; n < h.slits.length; n++) {
        var sl = h.slits[n];
        if (!sl.box) continue;
        var want = 0;
        if (onScreen && !sl.dropped) {
          var cov = coverage(sl.box, hostTop, gx, gy, gr);
          var was = sl.live === undefined ? 0 : sl.live;
          /* hysteretic target: open above liveOpen, close below liveClose */
          if (cov >= CFG.liveOpen) want = 1;
          else if (cov >= CFG.liveClose) want = was > 0.5 ? 1 : 0;
          else want = 0;
          /* fade the rim with the hole, so no rim frames an empty cut */
          var next = was + (want - was) * liveStep;
          if (next < 0.01) next = 0;
          if (Math.abs(next - was) > 0.005) { sl.live = next; changed = true; }
          else sl.live = want ? 1 : 0;
        } else if (sl.live) {
          sl.live = 0; changed = true;
        }
        if (sl.el) sl.el.style.opacity = String((sl.cfg.shape === 'gap' ? 0.55 : 0.8) * (sl.live || 0));
      }

      if (h.el === contactEl && reveal > 0) {
        /* the openings widen while the surface fades, so it reads as a
           curtain retracting rather than a slab switching off */
        open = 1 + smooth(reveal) * 0.5;
        h.layer.style.opacity = String(1 - smooth((reveal - 0.25) / 0.75));
      }
      if (changed || Math.abs((h._open || 0) - open) > 0.004) {
        h._open = open;
        buildClip(h, open);
      }
    }

    if (footerEl) footerEl.classList.toggle('is-near', reveal > 0.5);
  }

  /* first activation: place the globe exactly on target, so a reload
     mid-page never shows it flying in from the hero */
  function snapTo(k) {
    s.x = k.x * visW * 0.5;
    s.y = k.y * visH * 0.5;
    s.r = k.r * visH;
    s.tilt = k.tilt;
    s.spin = 0;
    HERO.setPage({
      x: s.x, y: s.y, scale: s.r,
      spin: k.spin + spinBase + spinIdle,
      tilt: s.tilt * Math.PI / 180
    });
  }

  /* ============================== boot ================================== */
  function init() {
    solveView();
    for (var id in CFG.slits) mountSection(id);
    measure();
    applyReduced();

    /* rebuild after a settled resize (debounced; never per frame) */
    var rt = 0;
    window.addEventListener('resize', function () {
      clearTimeout(rt);
      rt = setTimeout(measure, 160);
    }, { passive: true });
    window.addEventListener('orientationchange', function () {
      clearTimeout(rt);
      rt = setTimeout(measure, 240);
    }, { passive: true });

    /* reload mid-page: seed the scroll delta so no phantom spin */
    window.addEventListener('load', function () { lastScroll = window.pageYOffset || 0; });

    if (window.SPECTER && window.SPECTER.raf) window.SPECTER.raf(tick);
    else { (function loop() { tick(0.016); requestAnimationFrame(loop); })(); }

    window.SPECTER_EARTH_SHARE = {
      config: CFG,
      revealAt: function () { return revealStart; },
      refresh: measure
    };
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
