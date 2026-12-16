/* =========================================================================
   SPECTER AUTOMATIONS — cursor.js  (rebuilt from scratch)
   One small solid dot + one thin outline that morphs between sections.
   No text, ever. Transform-only motion on a single rAF loop.
   ========================================================================= */
(function () {
  'use strict';

  /* ============================== CONFIG ================================ */
  var CFG = {
    /* sizes */
    ringSize: 32,        // rest outline, px
    dotSize: 9,          // rest dot, px
    hoverRing: 60,       // outline size over anything functional
    hoverDot: 4,         // dot size over anything functional
    barW: 2,             // text-field caret bar width
    barH: 22,            // text-field caret bar height
    pad: 6,              // padding when wrapping a CRM card
    stroke: 1.25,        // outline stroke width

    /* motion */
    dotLerp: 0.95,       // dot follow (effectively instant)
    ringLerp: 0.34,      // outline inertia (was 0.16: felt like lag)
    fadeMs: 220,
    hoverMs: 340,
    pressScale: 0.85,
    breatheAfter: 2000,
    breatheAmp: 0.08,

    /* magnet */
    magnetPull: 0.2,     // ring drifts toward the element centre
    magNudge: 2.5,       // the element itself nudges this many px

    /* one list for everything that does something. Delegated closest(). */
    clickable: 'a,[href],button,[role="button"],[role="tab"],[role="row"],' +
      'summary,label[for],input,select,textarea,[data-tilt],' +
      '.chip,.carousel__arrow,.carousel__viewport,.proj,.nfc-card,.cfg__phone,' +
      '.phone,.lead,.conv,.task,.scenario,.seg__btn,.crm-tab,.lab-tab,' +
      '.mn__tab,.lab-seg__btn,.lab-pill,.switch,.auto__node,.sys-card,' +
      '[data-nfc-tap],[data-open-sys],[data-tab]',
    fields: 'input[type="text"],input[type="email"],input[type="tel"],' +
      'input[type="search"],input[type="url"],input[type="number"],' +
      'input:not([type]),textarea,[contenteditable="true"]',
    text: 'p,h1,h2,h3,h4,h5,h6,li,blockquote,figcaption',

    /* ---- shape cycling ------------------------------------------------ */
    morphMin: 1100,      // ms: shortest hold before the next shape
    morphMax: 1700,      // ms: longest hold
    morphMs: 820,        // ms: one shape-to-shape morph
    morphTurn: 26,       // deg: small rotation mid-morph for liveliness
    settleAfter: 3600000, // never fall back to the plain circle: keep changing shape

    /* ---- background detection ----------------------------------------- */
    checkEvery: 140,     // ms: throttle for the pointer background probe
    lumLight: 0.34,      // switch to the LIGHT cursor below this luminance
    lumDark: 0.46,       // switch back to the DARK cursor above this
    alphaOpaque: 0.5,    // rgba alpha below this counts as transparent
    /* custom properties that publish the real painted colour of a surface
       whose visible fill is a background-image gradient, checked in order */
    paintVars: ['--card-bg', '--card-bg-2', '--card-ink'],

    /* Per section: a family of related shapes plus its two cursor colours.
       families[k][0] is the base shape, used at rest and under reduced
       motion. Colours come from the section's palette at runtime; the
       fallbacks here are used for the four never-recoloured sections. */
    families: {
      top:       ['circle', 'satellite', 'ellipse', 'crescent'],
      marquee:   ['capsule', 'ellipse', 'bar'],
      manifesto: ['reticle', 'plus', 'diamond', 'circle'],
      systems:   ['node', 'hex', 'diamond', 'circle'],
      lab:       ['bubble', 'node', 'circle'],
      work:      ['bracket', 'square', 'circle'],
      crm:       ['rect', 'notch', 'circle'],
      nfc:       ['arcs', 'ring', 'wave', 'ringDot'],
      method:    ['compass', 'triangle', 'circle'],
      contact:   ['arrow', 'envelope', 'circle'],
      footer:    ['arrow', 'envelope', 'circle'],
      workpage:  ['square', 'bracket', 'diamond', 'crescent'],   /* Work page overlay */
      menu:      ['plus', 'hex', 'ellipse', 'circle']            /* site menu overlay */
    },

    /* Shape data. t = primitive, the rest are its parameters:
         c  circle    r  radius
         e  ellipse   rx, ry
         p  polygon   n sides, r radius
         rr round rect a half-width, b half-height, r corner radius
         a  arc band  r radius, w thickness, f/t degrees
       deco names a second contour; dash draws the outline as open marks. */
    shapes: {
      circle:    { t: 'c',  r: 16 },
      satellite: { t: 'c',  r: 15, deco: 'satellite', decoOp: .9 },
      ellipse:   { t: 'e',  rx: 20, ry: 11 },
      crescent:  { t: 'a',  r: 15, w: 6.5, f: -58, t2: 58 },

      capsule:   { t: 'rr', a: 20, b: 9, r: 9 },
      bar:       { t: 'rr', a: 17, b: 3, r: 3 },

      reticle:   { t: 'c',  r: 16, dash: '10 15' },
      plus:      { t: 'plus' },

      node:      { t: 'rr', a: 14, b: 14, r: 5 },
      hex:       { t: 'p',  n: 6, r: 16 },
      diamond:   { t: 'p',  n: 4, r: 17 },

      bubble:    { t: 'rr', a: 15, b: 13, r: 10, deco: 'tail', decoOp: .85 },

      bracket:   { t: 'rr', a: 16, b: 16, r: 3, dash: '10 26' },
      square:    { t: 'rr', a: 15, b: 15, r: 2 },

      rect:      { t: 'rr', a: 18, b: 13, r: 7 },
      notch:     { t: 'c',  r: 16, dash: '86 16' },

      arcs:      { t: 'c',  r: 15, dash: '34 60', deco: 'wave2',
                   decoDash: '52 78', decoOp: .75 },
      ring:      { t: 'c',  r: 16 },
      wave:      { t: 'c',  r: 16, dash: '22 30' },
      ringDot:   { t: 'c',  r: 16, deco: 'core', decoOp: .95 },

      compass:   { t: 'c',  r: 16, deco: 'needle', decoOp: .95 },
      triangle:  { t: 'p',  n: 3, r: 17 },

      arrow:     { t: 'c',  r: 16, deco: 'arrow', decoOp: .9 },
      envelope:  { t: 'rr', a: 17, b: 12, r: 3, deco: 'flap', decoOp: .85 }
    },
    /* the four never-recoloured sections use the site's own near-white and
       its deepest space navy, both far past 7:1 on the surfaces they meet */
    siteColours: { light: '#e9eefa', dark: '#01020a' },
    /* sections whose cursor colours are read from their palette variables */
    sectionIds: ['top', 'marquee', 'manifesto', 'systems', 'lab', 'property', 'work',
                 'crm', 'nfc', 'method', 'contact', 'footer'],
    recoloured: { lab: 1, property: 1, work: 1, crm: 1, nfc: 1, method: 1, contact: 1, footer: 1 }
  };

  /* ============================== SETUP ================================= */
  var doc = document;
  var root = doc.documentElement;
  var fine = window.matchMedia('(hover: hover) and (pointer: fine)');
  var less = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (!fine.matches) return;              // touch / coarse: nothing at all
  /* Embedded preview: keep the normal system pointer. The page only receives mouse
     events while the pointer is over the preview; outside it, the host app gets them. */
  var inFrame = false;
  try { inFrame = window.self !== window.top; } catch (e) { inFrame = true; }
  /* custom cursor stays ON when the page is shown inside a frame (e.g. a hosted preview) */

  var wrapEl   = doc.getElementById('cur');
  var svgEl    = doc.getElementById('curSvg');
  var outEl    = doc.getElementById('curOutline');
  var decoEl   = doc.getElementById('curDeco');
  var decoWrap = doc.getElementById('curDecoWrap');
  var dotEl    = doc.getElementById('curDot');
  var rippleEl = doc.getElementById('curRipple');
  if (!wrapEl || !outEl || !decoEl) return;

  var reduced = false;   /* cursor shape morphing is always on, even with reduced-motion set in the OS */
  root.classList.add('has-cursor');

  /* ============================ GEOMETRY ================================
     Every shape is a closed contour sampled to a fixed point count, so any
     shape can interpolate into any other point-for-point. Decoration is a
     second contour with its own fixed count. */
  var N = 64;    // outline points
  var M = 32;    // deco points

  function circlePts(r, cx, cy) {
    var out = [], i, a;
    cx = cx || 0; cy = cy || 0;
    for (i = 0; i < N; i++) {
      a = (i / N) * Math.PI * 2 - Math.PI / 2;
      out.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    return out;
  }

  function roundRectPts(a, b, r) {
    r = Math.max(0.4, Math.min(r, Math.min(a, b)));
    var pts = [], per = 16, c, corners = [
      [ a - r, -(b - r), -Math.PI / 2, 0],
      [ a - r,  b - r, 0, Math.PI / 2],
      [-(a - r), b - r, Math.PI / 2, Math.PI],
      [-(a - r), -(b - r), Math.PI, Math.PI * 1.5]
    ];
    for (c = 0; c < 4; c++) {
      for (var i = 0; i <= per; i++) {
        var t = corners[c][2] + (corners[c][3] - corners[c][2]) * (i / per);
        pts.push(corners[c][0] + Math.cos(t) * r, corners[c][1] + Math.sin(t) * r);
      }
    }
    return pts;
  }

  /* a polyline drawn with thickness, as a closed contour */
  function ribbon(line, w) {
    var pts = [], i, n = line.length;
    var left = [], right = [];
    for (i = 0; i < n; i++) {
      var px = line[i][0], py = line[i][1];
      var nx = line[Math.min(i + 1, n - 1)][0], ny = line[Math.min(i + 1, n - 1)][1];
      var bx = line[Math.max(i - 1, 0)][0], by = line[Math.max(i - 1, 0)][1];
      var dx = nx - bx, dy = ny - by, len = Math.hypot(dx, dy) || 1;
      var ox = -dy / len * w / 2, oy = dx / len * w / 2;
      left.push([px + ox, py + oy]);
      right.push([px - ox, py - oy]);
    }
    for (i = 0; i < n; i++) pts.push(left[i][0], left[i][1]);
    for (i = n - 1; i >= 0; i--) pts.push(right[i][0], right[i][1]);
    return pts;
  }

  function resample(pts, n) {
    var m = pts.length / 2, i, cum = [0], total = 0;
    for (i = 0; i < m; i++) {
      var j = (i + 1) % m;
      total += Math.hypot(pts[j * 2] - pts[i * 2], pts[j * 2 + 1] - pts[i * 2 + 1]);
      cum.push(total);
    }
    if (!total) return circlePts(CFG.ringSize / 2);
    var out = [], step = total / n, idx = 0;
    for (var k = 0; k < n; k++) {
      var at = k * step;
      while (idx < m - 1 && cum[idx + 1] < at) idx++;
      var seg = cum[idx + 1] - cum[idx] || 1;
      var t = (at - cum[idx]) / seg;
      var p = idx, q = (idx + 1) % m;
      out.push(pts[p * 2] + (pts[q * 2] - pts[p * 2]) * t,
               pts[p * 2 + 1] + (pts[q * 2 + 1] - pts[p * 2 + 1]) * t);
    }
    /* every contour is wound the same way, so two shapes never twist
       through each other (a bow-tie) mid-morph */
    var area = 0;
    for (i = 0; i < n; i++) {
      var a1 = i * 2, a2 = ((i + 1) % n) * 2;
      area += out[a1] * out[a2 + 1] - out[a2] * out[a1 + 1];
    }
    if (area > 0) {
      var rev = [out[0], out[1]];
      for (i = n - 1; i > 0; i--) rev.push(out[i * 2], out[i * 2 + 1]);
      out = rev;
    }

    /* start at the topmost point so a morph never spins */
    var top = 0, best = Infinity;
    for (i = 0; i < n; i++) if (out[i * 2 + 1] < best) { best = out[i * 2 + 1]; top = i; }
    if (top) out = out.slice(top * 2).concat(out.slice(0, top * 2));
    return out;
  }

  /* ---------------------------------------------------------------- shapes
     Every shape is reduced to the same point count by resample(), starting
     at its topmost point, so any shape can interpolate into any other
     point-for-point. A shape returns:
       out   — the outline contour (N points)
       deco  — a second contour for ticks, tails, needles, satellites
       dash  — stroke-dasharray for shapes drawn as open marks
       decoOp— decoration opacity target

     Open shapes (brackets, arcs, reticle) are closed contours carrying a
     dash pattern. Because stroke-dasharray is itself animatable, growing or
     shrinking the gaps cross-fades the marks instead of popping. */

  function ellipsePts(rx, ry) {
    var out = [], i, a;
    for (i = 0; i < N; i++) {
      a = (i / N) * Math.PI * 2 - Math.PI / 2;
      out.push(Math.cos(a) * rx, Math.sin(a) * ry);
    }
    return out;
  }

  function polygonPts(n, r, rotDeg) {
    var out = [], i, a, rot = (rotDeg || 0) * Math.PI / 180;
    for (i = 0; i <= n; i++) {
      a = (i / n) * Math.PI * 2 + rot - Math.PI / 2;
      out.push(Math.cos(a) * r, Math.sin(a) * r);
    }
    return out;
  }

  /* a thick arc, used for the crescent */
  function arcBand(r, thickness, from, to) {
    var line = [], i, steps = 12, a;
    for (i = 0; i <= steps; i++) {
      a = (from + (to - from) * (i / steps)) * Math.PI / 180 - Math.PI / 2;
      line.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    return ribbon(line, thickness);
  }

  var PLUS = [[5, 16], [5, 5], [16, 5], [16, -5], [5, -5], [5, -16],
              [-5, -16], [-5, -5], [-16, -5], [-16, 5], [-5, 5], [-5, 16]];
  function plusPts() {
    var out = [], i;
    for (i = 0; i < PLUS.length; i++) out.push(PLUS[i][0], PLUS[i][1]);
    return out;
  }

  var EMPTY_DECO = null;   // built lazily: a zero-radius point

  function shapeSpec(name, box) {
    /* two runtime shapes live outside the config table */
    if (name === 'barField') {
      return { out: roundRectPts(CFG.barW / 2, CFG.barH / 2, 1), deco: null,
               dash: '0 0', decoOp: 0 };
    }
    if (name === 'box' && box) {
      return { out: roundRectPts(box.a, box.b, box.r), deco: null,
               dash: '0 0', decoOp: 0 };
    }

    var s = CFG.shapes[name] || CFG.shapes.circle;
    var out;
    switch (s.t) {
      case 'e':    out = ellipsePts(s.rx, s.ry); break;
      case 'p':    out = polygonPts(s.n, s.r, s.rot); break;
      case 'rr':   out = roundRectPts(s.a, s.b, s.r); break;
      case 'a':    out = arcBand(s.r, s.w, s.f, s.t2); break;
      case 'plus': out = plusPts(); break;
      default:     out = circlePts(s.r || 16);
    }
    return {
      out: out,
      deco: s.deco || null,
      dash: s.dash || '0 0',
      decoDash: s.decoDash,
      decoOp: s.decoOp || 0
    };
  }

  function deco(name) {
    switch (name) {
      case 'satellite': return resample(circlePts(2.4, 0, -21), M);
      case 'tail':      return resample(ribbon([[-7, 11], [-12, 19], [-2, 14], [-7, 11]], 2.4), M);
      case 'wave2':     return resample(circlePts(21), M);
      case 'core':      return resample(circlePts(2.2), M);
      case 'needle':    return resample(ribbon([[0, -2], [0, -13]], 1.8), M);
      case 'arrow':     return resample(ribbon([[-6, 0], [6, 0], [2, -4], [6, 0], [2, 4], [6, 0], [-6, 0]], 1.7), M);
      case 'flap':      return resample(ribbon([[-14, -7], [0, 3], [14, -7]], 1.6), M);
      default:
        if (!EMPTY_DECO) EMPTY_DECO = resample(circlePts(0.001), M);
        return EMPTY_DECO;
    }
  }

  function pathOf(pts, closed) {
    var d = 'M', i;
    for (i = 0; i < pts.length; i += 2) {
      d += (i ? 'L' : '') + pts[i].toFixed(2) + ' ' + pts[i + 1].toFixed(2);
    }
    return d + (closed ? 'Z' : '');
  }

  var liveOut  = resample(circlePts(16), N);
  var liveDeco = deco(null).slice();
  var morphT = null;

  function draw() {
    outEl.setAttribute('d', pathOf(liveOut, true));
    decoEl.setAttribute('d', pathOf(liveDeco, true));
  }
  draw();

  /* morph outline + deco together, with a small turn for liveliness */
  function morphTo(name, box, instant) {
    var spec = shapeSpec(name, box);
    /* every contour is resampled to N points here, so a rounded rect (68
       raw points) can interpolate into a plus (12) or a circle (64)
       point-for-point with no popping */
    var toOut = resample(spec.out, N);
    var toDeco = deco(spec.deco);
    var fromOut = liveOut.slice(), fromDeco = liveDeco.slice();

    /* dasharray and deco opacity are CSS-transitioned, so open and closed
       shapes cross-fade their marks rather than swapping abruptly */
    outEl.style.strokeDasharray = spec.dash;
    decoEl.style.strokeDasharray = spec.decoDash || '0 0';
    decoEl.style.opacity = spec.decoOp;

    if (instant || reduced || !window.gsap) {
      liveOut = toOut.slice(); liveDeco = toDeco.slice(); draw();
      st.turn = 0;
      return;
    }
    if (morphT) morphT.kill();
    var o = { p: 0 };
    morphT = window.gsap.to(o, {
      p: 1, duration: CFG.morphMs / 1000, ease: 'power3.inOut',
      onUpdate: function () {
        var p = o.p, i;
        for (i = 0; i < toOut.length; i++) liveOut[i] = fromOut[i] + (toOut[i] - fromOut[i]) * p;
        for (i = 0; i < toDeco.length; i++) liveDeco[i] = fromDeco[i] + (toDeco[i] - fromDeco[i]) * p;
        /* the turn rises and falls with the morph, so it never snaps */
        st.turn = Math.sin(p * Math.PI) * CFG.morphTurn;
        draw();
      },
      onComplete: function () { morphT = null; st.turn = 0; }
    });
  }

  /* ============================== STATE ================================= */
  var st = {
    x: innerWidth / 2, y: innerHeight / 2,
    dotX: innerWidth / 2, dotY: innerHeight / 2,
    ringX: innerWidth / 2, ringY: innerHeight / 2,
    offX: 0, offY: 0,
    scale: 1, targetScale: 1,
    press: 1, breathe: 1,
    lastMove: 0, speed: 0,
    visible: false, inside: false,
    shape: 'circle', box: null,
    kind: '',
    spin: 0,
    turn: 0,          // current mid-morph rotation
    pressed: false,   // pointer is down: the cycle holds
    tone: '',         // 'light' | 'dark' — the cursor colour in use
    lum: 0,           // last measured background luminance
    cycleAt: 0,       // when the next shape is due
    cycleIdx: 0       // index into the active section's family
  };

  var activeId = 'top';
  var hoverEl = null;
  var magnetEl = null;
  var lastPtr = { x: -1, y: -1 };

  /* ============================== COLOUR ================================
     Contrast-aware colour. Instead of a fixed section accent, the cursor
     picks a light or dark tone from the section palette according to the
     luminance of whatever is actually under the dot.

     Detection runs on a throttled timer, never inside the rAF loop:
       1. elementsFromPoint() from the dot outward
       2. skip the cursor, and skip anything with pointer-events:none
          (grain, contour and motif overlays)
       3. take the first effective background (alpha >= 0.5) and composite
          any semi-transparent layers below it until it is opaque
       4. read the section ground when nothing readable is found (images,
          canvas, video, iframes)
     Results are cached per element and invalidated on resize, on scroll end
     and when that element's class or style changes. */
  var bgCache = (typeof WeakMap === 'function') ? new WeakMap() : null;
  var toneCache = { light: CFG.siteColours.light, dark: CFG.siteColours.dark };

  var ctx2d = null;
  /* Parse any computed colour into [r,g,b,a]. getComputedStyle emits
     rgb(), rgba(), color(srgb …) and hex; the canvas is the fallback for
     anything else (named colours, hsl that a browser keeps as-is). */
  function toRGBA(css) {
    if (!css) return null;
    css = String(css).trim();
    var m, parts;

    if (css.charAt(0) === '#') {
      var h = css.slice(1);
      if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
      if (h.length === 8) {
        var n8 = parseInt(h, 16);
        return [(n8 >> 24) & 255, (n8 >> 16) & 255, (n8 >> 8) & 255,
                Math.round((n8 & 255) / 2.55) / 100];
      }
      if (h.length !== 6) return null;
      var n = parseInt(h, 16);
      if (isNaN(n)) return null;
      return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
    }

    /* rgb(1 2 3 / .5), rgb(1,2,3), rgba(1,2,3,.5) */
    m = /^rgba?\(([^)]+)\)$/i.exec(css);
    if (m) {
      parts = m[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
      if (parts.length < 3) return null;
      var r = parseFloat(parts[0]), g = parseFloat(parts[1]), b = parseFloat(parts[2]);
      if (/%$/.test(parts[0])) { r = r * 2.55; g = g * 2.55; b = b * 2.55; }
      var a = parts.length > 3 ? parseFloat(parts[3]) : 1;
      if (isNaN(r) || isNaN(g) || isNaN(b)) return null;
      return [r & 255, g & 255, b & 255, isNaN(a) ? 1 : a];
    }

    /* color(srgb 0.1 0.2 0.3 / 0.5) — what color-mix() computes to */
    m = /^color\(\s*srgb\s+([^)]+)\)$/i.exec(css);
    if (m) {
      parts = m[1].replace(/\//g, ' ').split(/\s+/).filter(Boolean);
      if (parts.length >= 3) {
        var a3 = parts.length > 3 ? parseFloat(parts[3]) : 1;
        return [Math.round(parseFloat(parts[0]) * 255),
                Math.round(parseFloat(parts[1]) * 255),
                Math.round(parseFloat(parts[2]) * 255),
                isNaN(a3) ? 1 : a3];
      }
    }

    /* last resort: let the canvas normalise it, then read its hex */
    if (!ctx2d) {
      var c = doc.createElement('canvas');
      c.width = c.height = 1;
      ctx2d = c.getContext('2d', { willReadFrequently: true });
      if (!ctx2d) return null;
    }
    ctx2d.fillStyle = '#000';
    ctx2d.fillStyle = css;
    var got = ctx2d.fillStyle;
    if (got.charAt(0) === '#') {
      var gv = parseInt(got.slice(1), 16);
      return [(gv >> 16) & 255, (gv >> 8) & 255, gv & 255, 1];
    }
    return toRGBA(got) || null;      // canvas may hand back rgb()/rgba()
  }

  function relLum(rgb) {
    var s = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    s = s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    g = g <= 0.03928 ? g / 12.92 : Math.pow((g + 0.055) / 1.055, 2.4);
    b = b <= 0.03928 ? b / 12.92 : Math.pow((b + 0.055) / 1.055, 2.4);
    return 0.2126 * s + 0.7152 * g + 0.0722 * b;
  }

  var OVERLAY = /(^|\s)(fx-grain|sweep|cur|boss|grain|contour|motif|strata)(\s|$)/;
  var NON_SURFACE = { IMG: 1, CANVAS: 1, VIDEO: 1, IFRAME: 1, PICTURE: 1 };

  /* effective background of one element, or null when it is transparent */
  function bgOf(el, depth) {
    if (!el || el.nodeType !== 1) return null;
    var cs = getComputedStyle(el);
    if (cs.pointerEvents === 'none') return null;             // overlay layer
    if (cs.display === 'none' || cs.visibility === 'hidden') return null;
    var css = cs.backgroundColor;
    var col = toRGBA(css);
    if (!col) return null;
    var a = col[3];
    if (a <= 0.001) a = 0;
    if (a >= CFG.alphaOpaque) { col[3] = 1; return col; }

    /* Painted bodies (the five NFC faces, the phone sheet) use a gradient
       in background-image with a transparent background-color. Their real
       colour is published as a custom property, so read that instead of
       letting the probe fall through to the dark stage behind the card. */
    if (cs.backgroundImage && cs.backgroundImage !== 'none') {
      for (var v = 0; v < CFG.paintVars.length; v++) {
        var raw = cs.getPropertyValue(CFG.paintVars[v]).trim();
        if (raw) {
          var pc = toRGBA(raw);
          if (pc) { pc[3] = 1; return pc; }
        }
      }
    }

    /* a faint wash over something else: composite it over what is below */
    if (a > 0.04 && depth < 6) {
      var under = surfaceAt(el.parentElement, depth + 1);
      if (under) {
        return [
          col[0] * a + under[0] * (1 - a),
          col[1] * a + under[1] * (1 - a),
          col[2] * a + under[2] * (1 - a),
          1
        ];
      }
    }
    return null;
  }

  /* walk up from an element until an effective opaque background is found */
  function surfaceAt(el, depth) {
    depth = depth || 0;
    var node = el, guard = 0;
    while (node && node.nodeType === 1 && guard++ < 26) {
      var got = bgOf(node, depth);
      if (got) return got;
      node = node.parentElement;
    }
    return null;
  }

  /* the section's paper colour, used when nothing else can be read */
  function groundCache() {
    if (!groundCache.m) groundCache.m = (typeof Map === 'function') ? new Map() : null;
    return groundCache.m;
  }
  function groundOf(id) {
    var m = groundCache();
    if (m && m.has(id)) return m.get(id);
    var node = doc.getElementById(id);
    var bg = null;
    if (node) bg = toRGBA(getComputedStyle(node).backgroundColor);
    /* a transparent section (the hero) has no paper of its own: use the
       page behind it, then a near-black as the final floor */
    if (!bg || bg[3] < CFG.alphaOpaque) {
      var pageBg = toRGBA(getComputedStyle(doc.body).backgroundColor);
      bg = (pageBg && pageBg[3] >= CFG.alphaOpaque) ? pageBg : [2, 4, 10, 1];
    }
    if (m) m.set(id, bg);
    return bg;
  }

  /* the two cursor tones, read once per section from its own palette */
  function tonesFor(id) {
    var conf = CFG.families[id] ? id : 'contact';
    if (CFG.recoloured[conf]) {
      var node = doc.getElementById(conf);
      if (node) {
        var cs = getComputedStyle(node);
        var light = cs.getPropertyValue('--s-ink').trim();
        var dark = cs.getPropertyValue('--s-bg').trim();
        if (light || dark) return { light: light || CFG.siteColours.light, dark: dark || CFG.siteColours.dark };
      }
    }
    return CFG.siteColours;
  }

  function paintTone(tone) {
    var t = toneCache[tone] || toneCache.light;
    wrapEl.style.setProperty('--cur-c', t);
  }
  function setTone(tone) {
    if (tone === st.tone) return;
    st.tone = tone;
    paintTone(tone);
  }

  /* the whole detection pass — cheap, throttled, never in the frame loop */
  var probeAt = 0;
  function probe(force) {
    var now = performance.now();
    if (!force && now - probeAt < CFG.checkEvery) return;
    probeAt = now;
    if (!st.inside || st.dotX < 0) return;

    var x = st.dotX, y = st.dotY;
    var stack = [], i;
    try { stack = doc.elementsFromPoint(x, y) || []; } catch (e) { stack = []; }

    var surf = null;
    for (i = 0; i < stack.length; i++) {
      var el = stack[i];
      if (!el || el.nodeType !== 1) continue;
      if (el === wrapEl || (wrapEl.contains && wrapEl.contains(el))) continue;
      /* decorative overlays (grain, contour, motif, strata) are ignored
         even if something forgot to give them pointer-events:none */
      if (typeof el.className === 'string' && OVERLAY.test(el.className)) continue;

      /* a media surface has no readable colour: use the section ground */
      if (NON_SURFACE[el.tagName]) { surf = null; break; }

      var cs = getComputedStyle(el);
      if (cs.pointerEvents === 'none') continue;   /* overlay layer */

      /* cached value for this exact element */
      if (bgCache && bgCache.has(el)) {
        var cached = bgCache.get(el);
        if (cached) { surf = cached; break; }
        continue;                                  /* known transparent */
      }

      var found = bgOf(el, 0);
      if (bgCache) bgCache.set(el, found);
      if (found) { surf = found; break; }
    }

    if (!surf) surf = groundOf(activeId) || [2, 4, 10, 1];

    var L = relLum(surf);
    st.lum = L;
    /* hysteresis: a dead zone between the two thresholds, so a borderline
       background never makes the cursor flip back and forth */
    if (st.tone === 'light') {
      if (L > CFG.lumDark) setTone('dark');
    } else if (st.tone === 'dark') {
      if (L < CFG.lumLight) setTone('light');
    } else {
      setTone(L < (CFG.lumLight + CFG.lumDark) / 2 ? 'light' : 'dark');
    }

    /* Safety net: mid-tone surfaces sit in the dead zone, where either tone
       can be weak (an active blue pill, brushed metal). If the tone in use
       cannot hold 3:1 and the other one is clearly better, swap to it. */
    var curC = contrast(toneLum(st.tone), L);
    if (curC < 3) {
      var alt = st.tone === 'light' ? 'dark' : 'light';
      if (contrast(toneLum(alt), L) > curC * 1.25) setTone(alt);
    }
  }

  /* relative luminance of a tone colour, parsed once per colour value */
  var toneLums = {};
  function toneLum(tone) {
    var css = toneCache[tone] || CFG.siteColours.light;
    if (toneLums[css] === undefined) {
      var rgb = toRGBA(css);
      toneLums[css] = rgb ? relLum(rgb) : 1;
    }
    return toneLums[css];
  }
  function contrast(a, b) {
    var hi = Math.max(a, b), lo = Math.min(a, b);
    return (hi + 0.05) / (lo + 0.05);
  }

  /* invalidate one element's cached colour, and the whole cache on layout
     or theme changes */
  function forget(el) {
    if (bgCache && el && el.nodeType === 1) bgCache.delete(el);
  }
  function forgetAll() {
    bgCache = (typeof WeakMap === 'function') ? new WeakMap() : null;
    if (groundCache.m) groundCache.m.clear();
    probeAt = 0;
  }
  var scrollEndT = 0;
  addEventListener('scroll', function () {
    clearTimeout(scrollEndT);
    scrollEndT = setTimeout(function () { forgetAll(); probe(true); }, 90);
  }, { passive: true });
  addEventListener('resize', function () { forgetAll(); probe(true); }, { passive: true });

  /* class/style mutations on the surface under the pointer invalidate it.
     A finish or purpose change repaints whole subtrees, so those clear the
     entire cache instead of one element. */
  if (window.MutationObserver) {
    new MutationObserver(function (recs) {
      for (var i = 0; i < recs.length; i++) {
        var r = recs[i];
        var attr = r.attributeName;
        if (attr === 'data-finish' || attr === 'data-purpose') {
          forgetAll();
          probe(false);
          return;
        }
        forget(r.target);
      }
    }).observe(root, {
      attributes: true,
      attributeFilter: ['class', 'data-finish', 'data-purpose'],
      subtree: true
    });
  }

  /* ============================ POSITIONING ============================= */
  function show() {
    if (st.visible) return;
    st.visible = true;
    wrapEl.classList.add('is-on');
    armCycle(CFG.morphMin);
    probe(true);
  }
  function hide() {
    st.visible = false;
    wrapEl.classList.remove('is-on');
    setHover(null);
    releaseMagnet();
    st.cycleAt = Infinity;      // pause the shape cycle (after setHover)
  }

  addEventListener('pointermove', function (e) {
    st.x = e.clientX; st.y = e.clientY;
    st.inside = true;
    st.lastMove = performance.now();
    lastPtr.x = e.clientX; lastPtr.y = e.clientY;
    /* first move places the ring under the pointer: no fly-in from 0,0 */
    if (!st.visible) {
      st.ringX = e.clientX; st.ringY = e.clientY;
      st.dotX = e.clientX; st.dotY = e.clientY;
      show();
      probe(true);
    }
    if (!running) start();
    /* the colour probe runs on its own throttle, never in the frame loop */
    probe(false);
  }, { passive: true });

  doc.addEventListener('pointerout', function (e) {
    if (!e.relatedTarget && !e.toElement) { st.inside = false; hide(); }
  }, true);
  addEventListener('blur', hide);
  addEventListener('pointerdown', show, { passive: true });

  /* iframes keep their native cursor; ours fades out while the pointer is
     inside the preview window and returns as soon as it leaves */
  doc.addEventListener('pointerover', function (e) {
    if (e.target && e.target.tagName === 'IFRAME') { st.inside = false; hide(); }
  }, true);
  doc.addEventListener('pointerout', function (e) {
    if (e.target && e.target.tagName === 'IFRAME' && e.relatedTarget) {
      st.inside = true;
      st.x = e.clientX; st.y = e.clientY;
      st.ringX = st.dotX = e.clientX; st.ringY = st.dotY = e.clientY;
      show();
    }
  }, true);
  doc.addEventListener('focusin', function (e) {
    if (e.target && e.target.tagName === 'IFRAME') hide();
  });
  doc.addEventListener('focusout', function (e) {
    if (e.target && e.target.tagName === 'IFRAME') show();
  });

  /* ============================== RENDER ================================ */
  var running = false, rafId = 0, lastT = 0;

  function frame(t) {
    var dt = lastT ? Math.min((t - lastT) / 1000, 0.05) : 0.016;
    lastT = t;

    /* dot: near-instant lerp */
    var kd = 1 - Math.pow(1 - CFG.dotLerp, dt * 60);
    st.dotX += (st.x - st.dotX) * kd;
    st.dotY += (st.y - st.dotY) * kd;

    /* outline: inertia + magnet offset */
    var tx = st.x + st.offX, ty = st.y + st.offY;
    var kr = 1 - Math.pow(1 - CFG.ringLerp, dt * 60);
    st.ringX += (tx - st.ringX) * kr;
    st.ringY += (ty - st.ringY) * kr;

    /* eased size target */
    st.scale += (st.targetScale - st.scale) * Math.min(1, dt * 6.5);

    /* idle breathing, only after a quiet spell */
    var idle = (t - st.lastMove) > CFG.breatheAfter && !hoverEl;
    var targetBreathe = (idle && !reduced) ? 1 + Math.sin(t / 760) * CFG.breatheAmp : 1;
    st.breathe += (targetBreathe - st.breathe) * Math.min(1, dt * 3);

    /* press spring */
    if (st.press !== 1) {
      st.press += (1 - st.press) * Math.min(1, dt * 9);
      if (Math.abs(1 - st.press) < 0.002) st.press = 1;
    }

    /* velocity stretch for the slim shapes */
    var stretch = 1, squash = 1;
    if (st.shape === 'capsule' || st.shape === 'bar' || st.shape === 'ellipse') {
      var vx = st.dotX - (st.prevDotX || st.dotX);
      var vy = st.dotY - (st.prevDotY || st.dotY);
      st.speed += (Math.hypot(vx, vy) - st.speed) * 0.2;
      stretch = 1 + Math.min(st.speed / 20, 0.85);
      squash = 1 / Math.pow(stretch, 0.6);
    }
    st.prevDotX = st.dotX; st.prevDotY = st.dotY;

    var s = st.scale * st.press * st.breathe;

    /* the SVG is positioned in page space here, so the dot and ripple can
       keep their own independent transforms inside the same container.
       st.turn adds the small mid-morph rotation and settles back to 0. */
    svgEl.style.transform =
      'translate3d(' + st.ringX.toFixed(2) + 'px,' + st.ringY.toFixed(2) + 'px,0)' +
      ' translate(-50%,-50%) rotate(' + st.turn.toFixed(2) + 'deg)' +
      ' scale(' + (s * stretch).toFixed(4) + ',' + (s * squash).toFixed(4) + ')';

    /* the dot is drawn in page space so it can shrink independently */
    var ds = st.kind && st.kind !== 'text' && st.kind !== 'disabled'
      ? CFG.hoverDot / CFG.dotSize : 1;
    dotEl.style.transform =
      'translate3d(' + st.dotX.toFixed(2) + 'px,' + st.dotY.toFixed(2) + 'px,0)' +
      ' translate(-50%,-50%) scale(' + (ds * st.press).toFixed(3) + ')';

    /* the shape cycle: one timestamp comparison, no allocation */
    tickCycle(t);

    rafId = requestAnimationFrame(frame);
  }

  function start() {
    if (running) return;
    running = true; lastT = 0;
    rafId = requestAnimationFrame(frame);
  }
  function stop() {
    running = false;
    cancelAnimationFrame(rafId);
  }

  doc.addEventListener('visibilitychange', function () {
    if (doc.hidden) { stop(); hide(); }
    else if (st.inside) { show(); start(); refreshHover(); }
  });
  start();

  /* ============================ HOVER LOGIC ============================= */
  function targetScaleFor(kind) {
    if (kind === 'field') return 1;                  // the caret bar is its own size
    if (kind === 'text' || kind === 'disabled') return 1;
    if (kind === 'box') return 1;
    if (kind) return CFG.hoverRing / CFG.ringSize;
    return 1;
  }

  function setHover(hit) {
    var kind = hit ? hit.kind : '';
    var prevKind = st.kind;
    st.kind = kind;

    wrapEl.classList.toggle('is-text', kind === 'text');
    wrapEl.classList.toggle('is-disabled', kind === 'disabled');
    wrapEl.classList.toggle('is-field', kind === 'field');
    wrapEl.classList.toggle('is-box', kind === 'box');

    st.offX = 0; st.offY = 0;

    if (kind === 'field') {
      st.box = null;
      morphTo('barField', null, reduced);
      st.targetScale = 1;
      return;
    }

    if (kind === 'box' && hit.box) {
      st.box = hit.box;
      st.offX = hit.box.cx - st.x;
      st.offY = hit.box.cy - st.y;
      st.targetScale = 1;
      morphTo('box', hit.box, reduced);
      return;
    }

    st.box = null;
    st.targetScale = targetScaleFor(kind);
    /* Hovering anything functional holds the CURRENT shape while it
       enlarges. Leaving a text field or the CRM box returns to the base
       shape; ordinary moves over copy do not interrupt the cycle. */
    if (!kind && (prevKind === 'field' || prevKind === 'box')) {
      st.shape = baseShape();
      morphTo(st.shape, null, reduced);
      armCycle();
    }
  }

  /* ============================ SHAPE CYCLE =============================
     Each section owns a small family of related shapes. While the pointer
     moves the outline advances to the next family member every 2.2-3.2s,
     never repeating the same shape twice in a row. After 2s idle it settles
     on the base shape and breathes. A click also advances it one step.
     The cycle pauses while hovering a clickable, while pressed, when the
     tab is hidden and when the pointer is outside the window. */
  function baseShape() {
    var fam = CFG.families[activeId] || CFG.families.contact;
    return fam[0];
  }
  function familyOf() {
    return CFG.families[activeId] || CFG.families.contact;
  }
  function armCycle(lo, hi) {
    lo = lo || CFG.morphMin;
    hi = hi || CFG.morphMax;
    st.cycleAt = performance.now() + lo + Math.random() * (hi - lo);
  }

  /* advance to the next shape in the family, never the same twice */
  function nextShape() {
    if (reduced) return;
    var fam = familyOf();
    if (fam.length < 2) return;
    var i = st.cycleIdx;
    var pick = i;
    for (var g = 0; g < 4; g++) {
      pick = (pick + 1) % fam.length;
      if (fam[pick] !== st.shape) break;
    }
    st.cycleIdx = pick;
    st.shape = fam[pick];
    morphTo(st.shape, null, false);
    armCycle();
  }

  /* called from the frame loop: cheap timestamp comparison, no allocation */
  function tickCycle(t) {
    if (reduced || !st.visible || !st.inside) return;
    if (hoverEl && st.kind !== 'text') return;  // over a button/link: hold the shape
    if (st.kind && st.kind !== 'text') return;  // enlarged: hold the shape (plain text keeps cycling)
    if (st.pressed) return;                     // pressed: hold, no morph
    var idleFor = t - st.lastMove;
    if (idleFor > CFG.settleAfter) {
      /* settle on the base shape once, then breathe */
      if (st.shape !== baseShape()) {
        st.shape = baseShape();
        st.cycleIdx = 0;
        morphTo(st.shape, null, false);
      }
      st.cycleAt = t + CFG.settleAfter;
      return;
    }
    if (t >= st.cycleAt) nextShape();
    st.cycleAt = Math.max(st.cycleAt, t + 40);
  }

  function classify(node) {
    if (!node || node.nodeType !== 1) return null;

    var off = node.closest(':disabled,[aria-disabled="true"]');
    if (off) return { el: off, kind: 'disabled' };

    var field = node.closest(CFG.fields);
    if (field) return { el: field, kind: 'field' };

    var hit = node.closest(CFG.clickable);
    if (hit) {
      /* CRM: wrap a card or column instead of just enlarging */
      if (activeId === 'crm') {
        var card = hit.closest('.lead,.pipe__col,.task,.conv');
        if (card) {
          var r = card.getBoundingClientRect();
          if (r.width > 40 && r.width < 720 && r.height > 24 && r.height < 640) {
            return {
              el: hit, kind: 'box',
              box: {
                a: r.width / 2 + CFG.pad, b: r.height / 2 + CFG.pad, r: 10,
                cx: r.left + r.width / 2, cy: r.top + r.height / 2
              }
            };
          }
        }
      }
      return { el: hit, kind: 'hover' };
    }

    var text = node.closest(CFG.text);
    if (text && !text.closest('nav,header,footer,.hdr,.rail')) {
      return { el: text, kind: 'text' };
    }
    return null;
  }

  function hitFor(node) {
    var h = classify(node);
    if (!h) return null;
    /* a field is classed as functional for the dot, but the bar for shape */
    if (h.kind === 'hover') h.kind = 'hover';
    return h;
  }

  doc.addEventListener('pointerover', function (e) {
    /* throttled: forcing a probe on every element entered caused jank */
    probe(false);
    var hit = hitFor(e.target);
    if (!hit) {
      if (hoverEl) { hoverEl = null; setHover(null); releaseMagnet(); }
      return;
    }
    if (hoverEl === hit.el && st.kind === hit.kind) return;   // nested child
    hoverEl = hit.el;
    setHover(hit);
    if (hit.kind === 'hover') pullMagnet(hit.el);
  }, true);

  doc.addEventListener('pointerout', function (e) {
    if (!e.relatedTarget) { hoverEl = null; setHover(null); releaseMagnet(); return; }
    if (hoverEl && hoverEl.contains(e.relatedTarget)) return;  // still inside
    var next = hitFor(e.relatedTarget);
    if (hoverEl && next && next.el === hoverEl) return;
    hoverEl = next ? next.el : null;
    setHover(next);
    if (next && next.kind === 'hover') pullMagnet(next.el);
    else releaseMagnet();
  }, true);

  /* ---- re-check what is under a still pointer ------------------------- */
  function refreshHover() {
    if (!st.inside || doc.hidden || lastPtr.x < 0) return;
    var node = doc.elementFromPoint(lastPtr.x, lastPtr.y);
    var hit = hitFor(node);
    var nextEl = hit ? hit.el : null;
    if (nextEl === hoverEl && (!hit || hit.kind === st.kind || hit.kind !== 'box')) return;
    hoverEl = nextEl;
    setHover(hit);
  }
  var refreshAt = 0;
  function refreshSoon() {
    var n = performance.now();
    if (n - refreshAt < 100) return;
    refreshAt = n;
    refreshHover();
  }
  addEventListener('scroll', refreshSoon, { passive: true });
  addEventListener('resize', refreshSoon, { passive: true });
  doc.addEventListener('click', function () { setTimeout(refreshHover, 0); }, true);

  /* ---- magnetic pull on buttons and primary links --------------------- */
  function pullMagnet(el) {
    if (reduced || !el) return;
    if (!el.matches('button,.btn,.magnetic,.hdr__cta,[role="button"]')) return;
    if (el.hasAttribute('data-tilt')) return;      // tilt owns that transform
    releaseMagnet();
    magnetEl = el;
    var r = el.getBoundingClientRect();
    st.offX = (r.left + r.width / 2 - st.x) * CFG.magnetPull;
    st.offY = (r.top + r.height / 2 - st.y) * CFG.magnetPull;
    if (window.gsap) {
      var dx = (st.x - (r.left + r.width / 2)) / r.width * CFG.magNudge * 2;
      var dy = (st.y - (r.top + r.height / 2)) / r.height * CFG.magNudge * 1.4;
      window.gsap.to(el, { x: dx, y: dy, duration: 0.4, ease: 'power3.out', overwrite: 'auto' });
    }
  }
  function releaseMagnet() {
    if (!magnetEl) return;
    if (window.gsap) {
      window.gsap.to(magnetEl, { x: 0, y: 0, duration: 0.55, ease: 'elastic.out(1,0.6)', overwrite: 'auto' });
    }
    magnetEl = null;
    st.offX = 0; st.offY = 0;
  }

  /* ============================== PRESS ================================= */
  addEventListener('pointerdown', function (e) {
    if (!st.visible || reduced) return;
    st.press = CFG.pressScale;
    if (window.gsap) {
      window.gsap.to(st, { press: 1, duration: 0.36, ease: 'back.out(3)', overwrite: true });
    }
    ripple(e.clientX, e.clientY);
    /* a click also advances the shape one step */
    st.pressed = true;
  }, { passive: true });
  addEventListener('pointerup', function () {
    if (!st.pressed) return;
    st.pressed = false;
    if ((!hoverEl && !st.kind) || st.kind === 'text') nextShape();
  }, { passive: true });

  function ripple(x, y) {
    if (!rippleEl || reduced) return;
    rippleEl.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
    rippleEl.classList.remove('is-go');
    void rippleEl.offsetWidth;
    rippleEl.classList.add('is-go');
  }

  /* ======================== SECTION DETECTION =========================== */
  var sectionEls = [];
  CFG.sectionIds.forEach(function (id) {
    var n = doc.getElementById(id);
    if (n) sectionEls.push(n);
  });

  var overlayId = '';      /* 'workpage' | 'menu' while an overlay page is open */
  function applySection(id, force) {
    if (!id || id === activeId) return;
    if (overlayId && !force) return;   /* the overlay page owns the cursor */
    activeId = id;

    /* the two tones for the new section, ready before the probe runs */
    toneCache = tonesFor(id);
    /* the ground tone first (so the fade starts immediately), then the exact
       pixel under the dot overrides it */
    st.tone = '';
    setTone(groundOfLum());
    probe(true);

    /* morph straight into the first shape of the new family */
    st.box = null;
    st.shape = baseShape();
    st.cycleIdx = 0;
    if (st.kind !== 'field' && st.kind !== 'box') morphTo(st.shape, null, reduced);
    armCycle();
  }

  /* which tone the section ground itself would call for */
  function groundOfLum() {
    var g = groundOf(activeId) || [2, 4, 10, 1];
    return relLum(g) < (CFG.lumLight + CFG.lumDark) / 2 ? 'light' : 'dark';
  }

  /* observer on a centre band: the section crossing the middle wins */
  if ('IntersectionObserver' in window && sectionEls.length) {
    var hits = {};
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) hits[en.target.id] = 1;
        else delete hits[en.target.id];
      });
      for (var i = 0; i < CFG.sectionIds.length; i++) {
        if (hits[CFG.sectionIds[i]]) { applySection(CFG.sectionIds[i]); break; }
      }
    }, { rootMargin: '-50% 0px -50% 0px', threshold: 0 });
    sectionEls.forEach(function (s) { io.observe(s); });
  }

  /* fallback + fast scroll + anchor jumps + back/forward restore */
  var checkAt = 0;
  function nearest() {
    var mid = innerHeight / 2, best = null, bestD = Infinity;
    for (var i = 0; i < sectionEls.length; i++) {
      var r = sectionEls[i].getBoundingClientRect();
      if (r.bottom < 0 || r.top > innerHeight) continue;
      var d = Math.abs((r.top + r.bottom) / 2 - mid);
      if (d < bestD) { bestD = d; best = sectionEls[i]; }
    }
    return best;
  }
  function checkSection() {
    var n = performance.now();
    if (n - checkAt < 100) return;
    checkAt = n;
    var best = nearest();
    if (best) applySection(best.id);
    probe(false);
  }
  addEventListener('scroll', checkSection, { passive: true });
  addEventListener('resize', checkSection, { passive: true });
  addEventListener('hashchange', function () { setTimeout(checkSection, 60); });
  addEventListener('pageshow', function () { checkSection(); refreshHover(); });

  (function init() {
    var best = null, mid = innerHeight / 2, bestD = Infinity;
    for (var i = 0; i < sectionEls.length; i++) {
      var r = sectionEls[i].getBoundingClientRect();
      if (r.top <= mid && r.bottom >= mid) { best = sectionEls[i]; break; }
      var d = Math.abs((r.top + r.bottom) / 2 - mid);
      if (d < bestD) { bestD = d; best = sectionEls[i]; }
    }
    var id = best ? best.id : 'top';
    activeId = '';
    applySection(id);

    /* nothing has been probed yet, so seed the tone from the section ground
       and let the first pointermove refine it */
    toneCache = tonesFor(activeId);
    st.tone = '';
    setTone(groundOfLum());
  })();

  /* ====================== OVERLAY PAGES (work, menu) ==================
     The Work page and the site menu sit on top of the main page, so the
     section observer would keep the cursor on whatever section is behind
     them. While one is open it gets its own shape family; closing it hands
     the cursor back to the section under the viewport centre. */
  function overlayNow() {
    if (root.classList.contains('is-work-page')) return 'workpage';
    var hdr = doc.querySelector('.hdr');
    if (hdr && hdr.classList.contains('is-menu-open')) return 'menu';
    var wk = doc.getElementById('wkPage');
    if (wk && wk.classList.contains('is-menu')) return 'menu';
    return '';
  }
  function syncOverlay() {
    var now = overlayNow();
    if (now === overlayId) return;
    overlayId = now;
    if (now) {
      applySection(now, true);
    } else {
      var best = nearest();
      applySection(best ? best.id : 'top', true);
    }
  }
  if ('MutationObserver' in window) {
    var ovMo = new MutationObserver(syncOverlay);
    ovMo.observe(root, { attributes: true, attributeFilter: ['class'] });
    var ovHdr = doc.querySelector('.hdr');
    if (ovHdr) ovMo.observe(ovHdr, { attributes: true, attributeFilter: ['class'] });
    var ovWk = doc.getElementById('wkPage');
    if (ovWk) ovMo.observe(ovWk, { attributes: true, attributeFilter: ['class', 'hidden'] });
  }
  syncOverlay();

  /* small public hook for debugging / other modules */
  window.SPECTER_CURSOR = {
    go: applySection,
    get section() { return activeId; },
    get tone() { return st.tone; },
    get shape() { return st.shape; },
    probe: function () { probe(true); },
    config: CFG
  };
})();
