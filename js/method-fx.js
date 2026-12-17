/* =========================================================================
   SPECTER AUTOMATIONS — method-fx.js
   08 · METHOD — "from tangle to system", five acts on one stage.

   Scroll drives P from 0 to 5 through a pinned stage. One scene transforms:
     01 Problem     moving tangle of threads, red knots where work stalls
     02 Understand  a scan plane sorts the threads into Customer / Tools /
                    Staff lanes and the real path draws itself
     03 Design      blueprint grid, lines snap straight, steps become nodes,
                    a dashed fail-safe branch appears
     04 Build       the board tilts into 3D, nodes extrude into modules that
                    slide in and lock, generic tool glyphs connect
     05 Deploy      the system runs: packets flow through it (illustration)
   drawScene() is a pure function of (P, time) so reduced motion can render
   each act's final frame statically. 2D canvas with real projection.
   ========================================================================= */
(function () {
  'use strict';
  var doc = document;
  function q(s, c) { return (c || doc).querySelector(s); }
  function qa(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function seg(p, a, b) { return clamp((p - a) / (b - a), 0, 1); }
  function sm(t) { return t * t * (3 - 2 * t); }
  function eo(t) { return 1 - Math.pow(1 - t, 3); }
  function lerp(a, b, t) { return a + (b - a) * t; }

  var PHASES = ['tangled workflow', 'tracing the real path', 'blueprint', 'assembling modules', 'running'];
  var INK = '227,231,218', ACC = '198,162,100', EARTH = '147,164,109', RED = '214,108,82';

  /* ---- the system: lanes and nodes (board coords u,v in 0..1) ---- */
  var LANES = [['Customer', 0.17], ['Tools', 0.5], ['Staff', 0.83]];
  var NODES = [
    { t: 'Enquiry',   u: 0.05, v: 0.17 },
    { t: 'Capture',   u: 0.21, v: 0.5 },
    { t: 'Auto-reply', s: 'Reply', u: 0.37, v: 0.5 },
    { t: 'Qualify',   u: 0.53, v: 0.5 },
    { t: 'Book',      u: 0.69, v: 0.5 },
    { t: 'Remind',    u: 0.84, v: 0.17 },
    { t: 'Hand over', s: 'Handover', u: 0.95, v: 0.83 }
  ];
  var SAFE = { t: 'Ask a person', s: 'A person', u: 0.53, v: 0.83 };          /* fail-safe */
  var GLYPHS = [['sheet', 1], ['chat', 2], ['cal', 4], ['mail', 5]];
  var KNOTS = [['missed follow-up', 0.24, 0.3], ['copy-paste', 0.47, 0.66], ['lost lead', 0.7, 0.26], ['“who replied?”', 0.86, 0.7]];
  var THREADS = 13;

  /* main path v(u): linear (understand) or orthogonal (design) */
  function pathV(u, ortho) {
    var n = NODES;
    if (u <= n[0].u) return n[0].v;
    for (var i = 0; i < n.length - 1; i++) {
      var a = n[i], b = n[i + 1];
      if (u <= b.u) {
        var t = (u - a.u) / (b.u - a.u);
        var lin = lerp(a.v, b.v, sm(t));
        var mid = 0.5, k = 0.08;
        var o = t < mid - k ? a.v : t > mid + k ? b.v : lerp(a.v, b.v, sm((t - (mid - k)) / (2 * k)));
        return lerp(lin, o, ortho);
      }
    }
    return n[n.length - 1].v;
  }

  function chaosV(i, u, time) {
    var ph = i * 1.71, base = 0.12 + (i / (THREADS - 1)) * 0.76;
    var v = base + Math.sin(u * 7.1 + ph + time * 0.35) * 0.12 + Math.sin(u * 13.3 - ph * 1.3 + time * 0.22) * 0.08 + Math.sin(u * 3.2 + ph * 2.1) * 0.09;
    /* knots pull nearby threads through a tight point */
    for (var k = 0; k < KNOTS.length; k++) {
      if ((i + k) % 3 === 0) continue;
      var du = (u - KNOTS[k][1]) / 0.07;
      var w = Math.exp(-du * du);
      v = lerp(v, KNOTS[k][2] + Math.sin(i * 3.3 + k) * 0.012, w * 0.92);
    }
    return v;
  }

  /* ---- renderer bound to one canvas ---- */
  function Scene(canvas) {
    this.c = canvas;
    this.x = canvas.getContext('2d');
    this.W = 1; this.H = 1; this.dpr = 1;
    this.rect = { x: 0, y: 0, w: 1, h: 1 };
    this.mx = 0; this.my = 0;
    this.compact = false;
  }
  Scene.prototype.size = function (W, H, rect) {
    this.W = W; this.H = H; this.rect = rect;
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.c.width = Math.round(W * this.dpr); this.c.height = Math.round(H * this.dpr);
    this.c.style.width = W + 'px'; this.c.style.height = H + 'px';
    this.compact = rect.w < 560;
  };

  Scene.prototype.draw = function (P, time, dust) {
    var ctx = this.x, r = this.rect, self = this;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.W, this.H);

    var tilt = sm(seg(P, 3.0, 3.6));
    var th = lerp(0, 0.92, tilt) + this.my * 0.05 * tilt;
    var ph = lerp(0, -0.42, tilt) + this.mx * 0.12 * (0.3 + tilt);
    var BW = r.w, BH = r.h, cx = r.x + r.w / 2, cy = r.y + r.h / 2 + tilt * r.h * 0.06;
    var D = BW * 2.3;
    var ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph), sp = Math.sin(ph);
    var zoom = lerp(1, 0.9, tilt) * lerp(1, 1.04, sm(seg(P, 4.2, 5)));
    function pr(u, v, z) {
      var X = (u - 0.5) * BW * zoom, Y = (v - 0.5) * BH * zoom, Z = (z || 0) * zoom;
      var Y1 = Y * ct - Z * st, Z1 = Y * st + Z * ct;
      var X2 = X * cp + Z1 * sp, Z2 = -X * sp + Z1 * cp;
      var s = D / (D - Z2);
      return [cx + X2 * s, cy + Y1 * s, Z2];
    }
    this.pr = pr;

    /* ambient light and dust (depth) */
    var g = ctx.createRadialGradient(cx + this.mx * 80, cy + this.my * 60, 0, cx, cy, Math.max(r.w, r.h) * 0.8);
    g.addColorStop(0, 'rgba(' + ACC + ',' + (0.07 + 0.06 * sm(seg(P, 4, 5))).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(' + ACC + ',0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, this.W, this.H);
    if (dust) dust.forEach(function (d) {
      var x = (d.x + self.mx * d.z * 0.03) * self.W, y = ((d.y + time * d.s * 0.004) % 1) * self.H + self.my * d.z * 6;
      ctx.fillStyle = 'rgba(' + INK + ',' + (0.05 + d.z * 0.12).toFixed(3) + ')';
      ctx.fillRect(x, y, 1 + d.z * 1.2, 1 + d.z * 1.2);
    });

    var gridA = sm(seg(P, 2.0, 2.45));
    var ortho = sm(seg(P, 2.15, 2.7));
    var boxT = sm(seg(P, 2.3, 2.8));
    var fsT = seg(P, 2.5, 2.95);
    var h = sm(seg(P, 3.1, 3.75)) * (this.compact ? 12 : 24);
    var runT = sm(seg(P, 4.05, 4.4));

    /* board frame + blueprint grid, projected (straight lines stay straight) */
    if (gridA > 0) {
      ctx.lineWidth = 1;
      var GX = 20, GY = 12;
      for (var i = 0; i <= GX; i++) {
        var a = pr(i / GX, 0, 0), b = pr(i / GX, 1, 0);
        ctx.strokeStyle = 'rgba(' + EARTH + ',' + ((i % 5 === 0 ? 0.16 : 0.07) * gridA).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      }
      for (var j = 0; j <= GY; j++) {
        var c = pr(0, j / GY, 0), d = pr(1, j / GY, 0);
        ctx.strokeStyle = 'rgba(' + EARTH + ',' + ((j % 4 === 0 ? 0.16 : 0.07) * gridA).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(c[0], c[1]); ctx.lineTo(d[0], d[1]); ctx.stroke();
      }
    }

    /* lanes */
    var laneA = sm(seg(P, 1.15, 1.6)) * (1 - 0.4 * tilt);
    if (laneA > 0) {
      ctx.font = '500 ' + (this.compact ? 8 : 9) + 'px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = 'middle';
      LANES.forEach(function (L, k) {
        var y0 = L[1] - 0.165, y1 = L[1] + 0.165;
        var p0 = pr(0, y0), p1 = pr(1, y0), p2 = pr(1, y1), p3 = pr(0, y1);
        ctx.fillStyle = 'rgba(' + INK + ',' + ((k % 2 ? 0.025 : 0.012) * laneA).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.lineTo(p2[0], p2[1]); ctx.lineTo(p3[0], p3[1]); ctx.fill();
        ctx.strokeStyle = 'rgba(' + INK + ',' + (0.08 * laneA).toFixed(3) + ')';
        ctx.setLineDash([3, 5]);
        if (k) { ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(p1[0], p1[1]); ctx.stroke(); }
        ctx.setLineDash([]);
        var lp = pr(0, L[1] - 0.13);
        ctx.fillStyle = 'rgba(' + EARTH + ',' + (0.75 * laneA).toFixed(3) + ')';
        ctx.fillText(L[0].toUpperCase(), lp[0] + 4, lp[1]);
      });
    }

    /* threads */
    var scan = seg(P, 0.95, 1.85);             /* scan plane position 0..1 */
    var collapse = sm(seg(P, 1.9, 2.6));
    var threadA = 1 - sm(seg(P, 2.0, 2.45));
    if (threadA > 0.02) {
      ctx.lineCap = 'round';
      for (var ti = 0; ti < THREADS; ti++) {
        var laneV = LANES[ti % 3][1] + ((ti / 3 | 0) - 2) * 0.03;
        ctx.beginPath();
        var N = 56;
        for (var s = 0; s <= N; s++) {
          var u = s / N;
          var passed = sm(clamp((scan * 1.15 - u) * 7, 0, 1));
          var v = lerp(chaosV(ti, u, time), laneV + Math.sin(u * 5 + ti) * 0.012, passed);
          v = lerp(v, pathV(u, ortho) + (ti - 6) * 0.004 * (1 - ortho), collapse);
          var pt = pr(u, v, 0);
          if (s) ctx.lineTo(pt[0], pt[1]); else ctx.moveTo(pt[0], pt[1]);
        }
        var hot = P < 1 ? 1 : 1 - scan;
        ctx.strokeStyle = 'rgba(' + INK + ',' + ((0.16 + 0.1 * hot) * threadA).toFixed(3) + ')';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    /* knots: stall points of act 1 */
    var knotA = 1 - sm(seg(P, 0.85, 1.35));
    if (knotA > 0.01) {
      ctx.font = '500 ' + (this.compact ? 8.5 : 10) + 'px "JetBrains Mono", ui-monospace, monospace';
      ctx.textBaseline = 'middle';
      KNOTS.forEach(function (k, i) {
        var p = pr(k[1], k[2]);
        var pulse = 0.5 + 0.5 * Math.sin(time * 2.4 + i * 1.7);
        var rg = ctx.createRadialGradient(p[0], p[1], 0, p[0], p[1], 34);
        rg.addColorStop(0, 'rgba(' + RED + ',' + (0.42 * knotA).toFixed(3) + ')');
        rg.addColorStop(1, 'rgba(' + RED + ',0)');
        ctx.fillStyle = rg; ctx.fillRect(p[0] - 34, p[1] - 34, 68, 68);
        ctx.strokeStyle = 'rgba(' + RED + ',' + ((0.5 + 0.4 * pulse) * knotA).toFixed(3) + ')';
        ctx.lineWidth = 1.2;
        ctx.beginPath(); ctx.arc(p[0], p[1], 7 + pulse * 4, 0, 6.283); ctx.stroke();
        ctx.fillStyle = 'rgba(' + RED + ',' + knotA.toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(p[0], p[1], 2.6, 0, 6.283); ctx.fill();
        var up = i % 2 ? 1 : -1;
        var tw0 = ctx.measureText(k[0]).width;
        var flip = p[0] + 12 + tw0 + 14 > self.W - 6;
        var lx = flip ? p[0] - 22 - tw0 : p[0] + 12, ly = p[1] + up * 22;
        ctx.strokeStyle = 'rgba(' + RED + ',' + (0.5 * knotA).toFixed(3) + ')';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(p[0] + (flip ? -4 : 4), p[1] + up * 4); ctx.lineTo(flip ? lx + tw0 + 8 : lx - 2, ly); ctx.stroke();
        var tw = ctx.measureText(k[0]).width;
        ctx.fillStyle = 'rgba(10,23,29,' + (0.85 * knotA).toFixed(3) + ')';
        ctx.fillRect(lx - 4, ly - 9, tw + 12, 18);
        ctx.fillStyle = 'rgba(' + RED + ',' + (0.95 * knotA).toFixed(3) + ')';
        ctx.fillText(k[0], lx + 2, ly);
      });
    }

    /* scan plane */
    if (scan > 0 && scan < 1) {
      var sx = scan * 1.15 - 0.05;
      var a0 = pr(sx, -0.04), a1 = pr(sx, 1.04);
      var lg = ctx.createLinearGradient(a0[0] - 90, 0, a0[0] + 4, 0);
      lg.addColorStop(0, 'rgba(' + ACC + ',0)');
      lg.addColorStop(1, 'rgba(' + ACC + ',0.16)');
      ctx.fillStyle = lg;
      ctx.fillRect(a0[0] - 90, a0[1], 94, a1[1] - a0[1]);
      ctx.fillStyle = 'rgba(' + ACC + ',0.9)';
      ctx.fillRect(a0[0], a0[1], 1.5, a1[1] - a0[1]);
      ctx.font = '500 9px "JetBrains Mono", ui-monospace, monospace';
      ctx.fillText('TRACING', a0[0] + 6, a0[1] + 10);
    }

    /* the real path draws itself (act 2), becomes the connector (act 3+) */
    var drawP = seg(P, 1.35, 1.85);
    if (drawP > 0) {
      ctx.lineWidth = 1.6 + boxT * 0.4;
      ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.85 - 0.25 * runT).toFixed(3) + ')';
      ctx.beginPath();
      var M = 120;
      for (var m = 0; m <= M * drawP; m++) {
        var uu = NODES[0].u + (NODES[NODES.length - 1].u - NODES[0].u) * (m / M);
        var pp = pr(uu, pathV(uu, ortho), h * 0.3);
        if (m) ctx.lineTo(pp[0], pp[1]); else ctx.moveTo(pp[0], pp[1]);
      }
      ctx.stroke();
    }

    /* fail-safe branch (dashed) */
    if (fsT > 0) {
      var q0 = pr(SAFE.u, 0.5 + 0.04, h * 0.3), q1 = pr(SAFE.u, SAFE.v - 0.04, h * 0.3);
      var q2 = pr(NODES[4].u - 0.03, SAFE.v, h * 0.3), q3 = pr(NODES[4].u - 0.03, 0.5 + 0.05, h * 0.3);
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -time * 14;
      ctx.strokeStyle = 'rgba(' + EARTH + ',' + (0.9 * fsT).toFixed(3) + ')';
      ctx.lineWidth = 1.3;
      ctx.beginPath(); ctx.moveTo(q0[0], q0[1]); ctx.lineTo(lerp(q0[0], q1[0], sm(seg(fsT, 0, 0.5))), lerp(q0[1], q1[1], sm(seg(fsT, 0, 0.5)))); ctx.stroke();
      if (fsT > 0.55) {
        var t2 = sm(seg(fsT, 0.55, 1));
        var sOut = pr(SAFE.u + 0.05, SAFE.v, h * 0.3);
        ctx.beginPath(); ctx.moveTo(sOut[0], sOut[1]); ctx.lineTo(lerp(sOut[0], q2[0], t2), lerp(sOut[1], q2[1], t2));
        if (t2 > 0.98) ctx.lineTo(q3[0], q3[1]);
        ctx.stroke();
      }
      ctx.setLineDash([]); ctx.lineDashOffset = 0;
    }

    /* glyph tiles + connectors (act 4) */
    var glyA = sm(seg(P, 3.4, 3.85));
    var gTiles = [];
    if (glyA > 0) {
      GLYPHS.forEach(function (gl, k) {
        var n = NODES[gl[1]];
        var gv = n.v === 0.5 ? 0.31 : 0.34;
        var gu = n.u;
        var tt = eo(seg(glyA, k * 0.12, 0.6 + k * 0.12));
        gTiles.push({ kind: gl[0], u: gu, v: gv, z: h * 0.6, a: tt, from: n });
        var e0 = pr(gu, gv + 0.035, h * 0.6), e1 = pr(n.u, n.v - (n.v === 0.5 ? 0.06 : -0.06), h);
        ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.55 * tt).toFixed(3) + ')';
        ctx.lineWidth = 1;
        ctx.setLineDash([2, 3]);
        ctx.beginPath(); ctx.moveTo(e0[0], e0[1]); ctx.lineTo(lerp(e0[0], e1[0], tt), lerp(e0[1], e1[1], tt)); ctx.stroke();
        ctx.setLineDash([]);
      });
    }

    /* nodes: dot → box → extruded module */
    var dotA = seg(P, 1.35, 1.85);
    var items = [];
    NODES.forEach(function (n, i) {
      var at = (n.u - NODES[0].u) / (NODES[NODES.length - 1].u - NODES[0].u);
      if (dotA < at + 0.005 && boxT === 0) return;
      var slide = P < 3.05 ? 1 : eo(seg(P, 3.1 + i * 0.05, 3.5 + i * 0.05));
      var lockT = seg(P, 3.45 + i * 0.05, 3.55 + i * 0.05);
      items.push({ n: n, i: i, du: 0, dv: 0, dz: (1 - slide) * 70, a: P < 3.05 ? 1 : 0.25 + 0.75 * slide, lock: P < 3.05 ? 1 : lockT, safe: false });
    });
    if (fsT > 0.3) items.push({ n: SAFE, i: 7, du: 0, dv: 0, dz: P < 3.05 ? 0 : (1 - eo(seg(P, 3.3, 3.7))) * 60, lock: 1, safe: true, a: sm(seg(fsT, 0.3, 0.6)) });
    gTiles.forEach(function (g) { items.push({ glyph: g }); });
    /* far to near so nearer modules paint last */
    items.forEach(function (it) { var n = it.glyph || it.n; it.depth = pr(n.u + (it.du || 0), n.v + (it.dv || 0), 0)[2]; });
    items.sort(function (a, b) { return a.depth - b.depth; });

    var bw = Math.min(0.16 * 0.7, (this.compact ? 104 : 132) / Math.max(1, BW)), bh = Math.min(0.1, (this.compact ? 34 : 44) / Math.max(1, BH));
    var pulseAt = this._pulse || [];
    items.forEach(function (it) {
      if (it.glyph) { self.tile(it.glyph, h); return; }
      var n = it.n, u = n.u + it.du, v = n.v + it.dv, z0 = it.dz;
      var w2 = bw / 2 * lerp(0.18, 1, boxT), h2 = bh / 2 * lerp(0.28, 1, boxT);
      if (n === NODES[0]) u = Math.max(u, w2 + 0.005);
      if (n === NODES[6]) u = Math.min(u, 1 - w2 - 0.005);
      var heat = it.safe ? 0 : (pulseAt[it.i] || 0) * runT;
      var alpha = it.a != null ? it.a : 1;
      self.box(u, v, w2, h2, z0, z0 + h, boxT, heat, alpha, it.safe, it.lock);
      if (boxT > 0.4) {
        var c = pr(u, v, z0 + h);
        ctx.font = '500 ' + (self.compact ? 7.5 : 10) + 'px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = it.safe ? 'rgba(' + EARTH + ',' + (alpha * sm(seg(boxT, 0.4, 1))).toFixed(3) + ')' : 'rgba(' + INK + ',' + (0.92 * sm(seg(boxT, 0.4, 1))).toFixed(3) + ')';
        ctx.fillText(self.compact && n.s ? n.s : n.t, c[0], c[1]);
        ctx.textAlign = 'left';
      }
    });

    /* packets (act 5) */
    if (runT > 0) {
      var nP = 5, start = NODES[0].u, end = NODES[NODES.length - 1].u;
      var pulse = [];
      for (var k = 0; k < nP; k++) {
        var f = ((time * 0.085 + k / nP) % 1);
        var uu2 = start + (end - start) * f;
        var vv = pathV(uu2, 1);
        var pp2 = pr(uu2, vv, h * 0.3 + 3);
        var rg2 = ctx.createRadialGradient(pp2[0], pp2[1], 0, pp2[0], pp2[1], 14);
        rg2.addColorStop(0, 'rgba(' + ACC + ',' + (0.9 * runT).toFixed(3) + ')');
        rg2.addColorStop(1, 'rgba(' + ACC + ',0)');
        ctx.fillStyle = rg2; ctx.fillRect(pp2[0] - 14, pp2[1] - 14, 28, 28);
        ctx.fillStyle = 'rgba(255,240,210,' + runT.toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(pp2[0], pp2[1], 2.2, 0, 6.283); ctx.fill();
        NODES.forEach(function (n, i) { var d = Math.abs(n.u - uu2); if (d < 0.05) pulse[i] = Math.max(pulse[i] || 0, 1 - d / 0.05); });
      }
      this._pulse = pulse;
    } else this._pulse = [];
  };

  Scene.prototype.box = function (u, v, w2, h2, z0, z1, boxT, heat, alpha, safe, lock) {
    var ctx = this.x, pr = this.pr;
    var c = [pr(u - w2, v - h2, z1), pr(u + w2, v - h2, z1), pr(u + w2, v + h2, z1), pr(u - w2, v + h2, z1)];
    var col = safe ? EARTH : ACC;
    if (z1 - z0 > 0.5) {
      var b = [pr(u - w2, v - h2, z0), pr(u + w2, v - h2, z0), pr(u + w2, v + h2, z0), pr(u - w2, v + h2, z0)];
      var faces = [[0, 1], [1, 2], [2, 3], [3, 0]];
      faces.forEach(function (f, k) {
        ctx.fillStyle = 'rgba(' + (k === 2 ? '22,40,48' : k === 1 ? '17,33,40' : '12,26,32') + ',' + (0.96 * alpha).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(b[f[0]][0], b[f[0]][1]); ctx.lineTo(b[f[1]][0], b[f[1]][1]); ctx.lineTo(c[f[1]][0], c[f[1]][1]); ctx.lineTo(c[f[0]][0], c[f[0]][1]); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = 'rgba(' + col + ',' + (0.22 * alpha).toFixed(3) + ')';
        ctx.lineWidth = 1; ctx.stroke();
      });
    }
    /* top face */
    var glowA = (lock >= 1 ? 0.12 : 0) + heat * 0.5;
    if (glowA > 0.02) {
      var m = pr(u, v, z1);
      var rg = this.x.createRadialGradient(m[0], m[1], 0, m[0], m[1], 70);
      rg.addColorStop(0, 'rgba(' + col + ',' + (glowA * alpha).toFixed(3) + ')');
      rg.addColorStop(1, 'rgba(' + col + ',0)');
      ctx.fillStyle = rg; ctx.fillRect(m[0] - 70, m[1] - 70, 140, 140);
    }
    ctx.fillStyle = boxT < 0.05 ? 'rgba(' + col + ',' + alpha + ')' : 'rgba(' + (heat > 0.3 ? '40,52,44' : '18,37,45') + ',' + (0.97 * alpha).toFixed(3) + ')';
    ctx.beginPath(); ctx.moveTo(c[0][0], c[0][1]); for (var i = 1; i < 4; i++) ctx.lineTo(c[i][0], c[i][1]); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(' + col + ',' + ((0.55 + 0.45 * heat) * alpha).toFixed(3) + ')';
    ctx.lineWidth = 1 + heat * 0.8;
    if (safe) ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  };

  Scene.prototype.tile = function (g, h) {
    var ctx = this.x, pr = this.pr, s = this.compact ? 0.032 : 0.026, sv = s * 1.6;
    var z = g.z + (1 - g.a) * 40;
    var c = [pr(g.u - s, g.v - sv, z), pr(g.u + s, g.v - sv, z), pr(g.u + s, g.v + sv, z), pr(g.u - s, g.v + sv, z)];
    ctx.globalAlpha = g.a;
    ctx.fillStyle = 'rgba(14,30,37,0.96)';
    ctx.beginPath(); ctx.moveTo(c[0][0], c[0][1]); for (var i = 1; i < 4; i++) ctx.lineTo(c[i][0], c[i][1]); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(' + EARTH + ',0.7)'; ctx.lineWidth = 1; ctx.stroke();
    var m = pr(g.u, g.v, z), r = Math.abs(c[1][0] - c[0][0]) * 0.32;
    ctx.strokeStyle = 'rgba(' + INK + ',0.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath();
    if (g.kind === 'chat') {
      ctx.moveTo(m[0] - r, m[1] - r * 0.6); ctx.lineTo(m[0] + r, m[1] - r * 0.6); ctx.lineTo(m[0] + r, m[1] + r * 0.4); ctx.lineTo(m[0] - r * 0.2, m[1] + r * 0.4); ctx.lineTo(m[0] - r * 0.6, m[1] + r * 0.9); ctx.lineTo(m[0] - r * 0.6, m[1] + r * 0.4); ctx.lineTo(m[0] - r, m[1] + r * 0.4); ctx.closePath();
    } else if (g.kind === 'sheet') {
      ctx.rect(m[0] - r, m[1] - r * 0.8, r * 2, r * 1.6);
      ctx.moveTo(m[0] - r, m[1] - r * 0.25); ctx.lineTo(m[0] + r, m[1] - r * 0.25);
      ctx.moveTo(m[0] - r, m[1] + r * 0.3); ctx.lineTo(m[0] + r, m[1] + r * 0.3);
      ctx.moveTo(m[0] - r * 0.25, m[1] - r * 0.8); ctx.lineTo(m[0] - r * 0.25, m[1] + r * 0.8);
    } else if (g.kind === 'cal') {
      ctx.rect(m[0] - r, m[1] - r * 0.7, r * 2, r * 1.6);
      ctx.moveTo(m[0] - r, m[1] - r * 0.2); ctx.lineTo(m[0] + r, m[1] - r * 0.2);
      ctx.moveTo(m[0] - r * 0.5, m[1] - r * 1.0); ctx.lineTo(m[0] - r * 0.5, m[1] - r * 0.5);
      ctx.moveTo(m[0] + r * 0.5, m[1] - r * 1.0); ctx.lineTo(m[0] + r * 0.5, m[1] - r * 0.5);
    } else {
      ctx.rect(m[0] - r, m[1] - r * 0.7, r * 2, r * 1.4);
      ctx.moveTo(m[0] - r, m[1] - r * 0.7); ctx.lineTo(m[0], m[1] + r * 0.1); ctx.lineTo(m[0] + r, m[1] - r * 0.7);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  };

  /* ===================================================================== */
  function init() {
    var section = q('#method');
    var pin = section && q('[data-mx]', section);
    if (!pin || pin.__mx) return;
    pin.__mx = true;
    var S = window.SPECTER || {};
    var gsap = S.gsap || window.gsap, ST = S.ScrollTrigger || window.ScrollTrigger;
    var mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!((mq && mq.matches) || S.reducedMotion);

    var sticky = q('.method__sticky', section);
    var canvas = q('[data-mx-canvas]', section);
    var copy = q('.mx__copy', section);
    var hud = q('.mx__hud', section);
    var steps = qa('.mstep', section);
    var nodes = qa('.mnode', section);
    var col = q('[data-mx-col]', section);
    var phaseEl = q('[data-method-phase]', section);
    var progEl = q('[data-method-progress]', section);
    var railFill = q('[data-method-rail]', section);
    var tagEl = q('[data-mx-tag]', section);

    /* split titles into words for the line-by-line reveal */
    steps.forEach(function (s) {
      var t = q('.mstep__title', s);
      var words = t.textContent.trim().split(/\s+/);
      t.setAttribute('aria-label', t.textContent.trim());
      t.innerHTML = words.map(function (w) { return '<span class="mx__wm" aria-hidden="true"><span class="mx__w">' + w + '</span></span>'; }).join(' ');
    });

    steps.forEach(function (s) { qa('.mx__w', s).forEach(function (w, j) { w.style.transitionDelay = (0.06 + j * 0.07).toFixed(2) + 's'; }); });
    var scene = new Scene(canvas);
    var dust = [];
    for (var i = 0; i < 70; i++) dust.push({ x: Math.random(), y: Math.random(), z: Math.random(), s: 0.5 + Math.random() });

    var P = 0, target = 0, time = 0, inView = false, visible = !doc.hidden, active = -1, runStart = 0;
    var tmx = 0, tmy = 0;

    function layout() {
      var r = sticky.getBoundingClientRect();
      var W = Math.round(r.width), H = Math.round(r.height);
      var mobile = window.innerWidth <= 900;
      var rect;
      var hr = sticky.getBoundingClientRect();
      if (mobile) {
        var top = 0.1 * H + 30, bottom = copy.getBoundingClientRect().top - hr.top - 12;
        bottom = Math.max(top + 180, bottom);
        rect = { x: 18, y: top, w: W - 36, h: bottom - top };
      } else {
        var cr = copy.getBoundingClientRect();
        var x0 = cr.right - hr.left + 40;
        var railTop = q('.mx__railwrap', section).getBoundingClientRect().top - hr.top;
        rect = { x: x0, y: H * 0.16, w: Math.min(W - x0 - 140, 980), h: Math.max(240, railTop - H * 0.16 - 50) };
      }
      scene.size(W, H, rect);
      if (hud && !mobile) { hud.style.left = ''; }
    }

    function setActive(i) {
      if (i === active) return;
      active = i;
      steps.forEach(function (s, k) { s.classList.toggle('is-active', k === i); });
      nodes.forEach(function (n, k) {
        n.classList.toggle('is-active', k === i);
        n.classList.toggle('is-done', k < i);
        n.setAttribute('aria-selected', k === i ? 'true' : 'false');
        n.setAttribute('tabindex', k === i ? '0' : '-1');
      });
      if (phaseEl) phaseEl.textContent = PHASES[i];
      if (i === 4) runStart = time;
    }

    function paintCopy() {
      /* the step copy switches on the current act and animates on its own
         clock (CSS), so it is never left half-faded between acts */
      var i = clamp(Math.floor(P + 0.04), 0, 4);
      if (i !== active) {
        setActive(i);
        steps.forEach(function (s, k) {
          s.classList.toggle('is-past', k < i);
          s.classList.toggle('is-next', k > i);
          s.setAttribute('aria-hidden', k === i ? 'false' : 'true');
        });
        if (col) col.style.transform = 'translateY(' + (-i * 20) + '%)';
      }
      var f = clamp(P / 5, 0, 1);
      if (progEl) progEl.style.width = (f * 100).toFixed(2) + '%';
      if (railFill) railFill.style.transform = 'scaleX(' + clamp(P / 4.5, 0, 1).toFixed(4) + ')';
      if (tagEl) {
        if (P >= 4.05) {
          var secs = Math.floor(time - runStart);
          tagEl.textContent = 'Running \u00b7 illustration \u00b7 ' + String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
          tagEl.classList.add('is-run');
        } else { tagEl.textContent = 'Illustration'; tagEl.classList.remove('is-run'); }
      }
    }

    /* ---------- reduced motion: stacked steps, one still per act ---------- */
    if (reduced || !ST || !gsap) {
      section.classList.add('mx--still');
      steps.forEach(function (s, k) {
        s.classList.add('is-active');
        s.style.opacity = '1'; s.style.visibility = 'visible';
        qa('.mx__w', s).forEach(function (w) { w.style.transform = 'none'; });
        var c = doc.createElement('canvas');
        c.className = 'mx__still'; c.setAttribute('aria-hidden', 'true');
        s.insertBefore(c, s.firstChild);
        var sc = new Scene(c);
        function paint() {
          var w = Math.max(260, Math.round(s.getBoundingClientRect().width)), h = Math.round(w * 0.5);
          sc.size(w, h, { x: 12, y: 12, w: w - 24, h: h - 24 });
          sc.draw(k + 0.97, 2.0, null);
        }
        paint();
        window.addEventListener('resize', paint);
      });
      nodes.forEach(function (n, k) { n.classList.add('is-done'); });
      if (railFill) railFill.style.transform = 'scaleX(1)';
      if (phaseEl) phaseEl.textContent = 'process → system';
      return;
    }

    /* ---------- pinned scrub ---------- */
    var mobile = window.innerWidth <= 900;
    /* about 70vh of scroll per act: long enough to read, short enough that
       the section never feels stuck */
    var spanVH = mobile ? 3 : 3.5;
    /* phones: don't re-measure when the address bar shows/hides, which made
       the pinned stage jump */
    if (ST.config) ST.config({ ignoreMobileResize: true });
    var trig = ST.create({
      trigger: pin, start: 'top top', end: '+=' + (spanVH * 100) + '%',
      pin: sticky, pinSpacing: true, anticipatePin: 1, scrub: true, invalidateOnRefresh: true, refreshPriority: 1,
      onUpdate: function (self) { if (self.__mxUpdate) self.__mxUpdate(self); else target = self.progress * 5; }
    });
    if (ST.sort) ST.sort();

    /* when scrolling stops between two acts, settle gently on the nearer one
       so the stage is never left half-way through a transition */
    var REST = [0.55, 1.88, 2.93, 3.9, 4.7];
    var idleT = 0, lastInput = 0, snapping = false;
    function markInput() { lastInput = Date.now(); }
    window.addEventListener('wheel', markInput, { passive: true });
    window.addEventListener('touchmove', markInput, { passive: true });
    window.addEventListener('keydown', markInput);
    function settle() {
      if (snapping || !trig.isActive) return;
      if (Date.now() - lastInput < 160) { idleT = setTimeout(settle, 120); return; }
      var t = target;
      if (t < 0.25 || t > 4.85) return;                    /* entering / leaving */
      var best = REST[0];
      REST.forEach(function (r) { if (Math.abs(r - t) < Math.abs(best - t)) best = r; });
      if (Math.abs(best - t) < 0.06) return;
      var y = trig.start + (trig.end - trig.start) * (best / 5);
      snapping = true;
      if (S.lenis) S.lenis.scrollTo(y, { duration: 0.8, onComplete: function () { snapping = false; } });
      else { window.scrollTo({ top: y, behavior: 'smooth' }); setTimeout(function () { snapping = false; }, 800); }
      setTimeout(function () { snapping = false; }, 1200);
    }
    var baseUpdate = function (self) { target = self.progress * 5; clearTimeout(idleT); if (!snapping) idleT = setTimeout(settle, 220); };
    trig.__mxUpdate = baseUpdate;

    nodes.forEach(function (node, i) {
      function jump() {
        var st = trig.start, en = trig.end;
        var y = st + (en - st) * (REST[i] / 5);
        if (S.lenis) S.lenis.scrollTo(y, { duration: 1.2 }); else window.scrollTo({ top: y, behavior: 'smooth' });
      }
      node.addEventListener('click', jump);
      node.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var n = clamp(i + (e.key === 'ArrowRight' ? 1 : -1), 0, nodes.length - 1);
          nodes[n].focus(); nodes[n].click();
        }
      });
    });

    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { es.forEach(function (e) { inView = e.isIntersecting; }); }, { rootMargin: '150px' }).observe(sticky);
    else inView = true;
    doc.addEventListener('visibilitychange', function () { visible = !doc.hidden; });
    sticky.addEventListener('pointermove', function (e) {
      tmx = clamp(e.clientX / window.innerWidth - 0.5, -0.5, 0.5);
      tmy = clamp(e.clientY / window.innerHeight - 0.5, -0.5, 0.5);
    }, { passive: true });

    var ro = 'ResizeObserver' in window ? new ResizeObserver(layout) : null;
    if (ro) ro.observe(sticky); else window.addEventListener('resize', layout);
    layout();

    function frame(dt) {
      if (!inView || !visible) return;
      dt = Math.min(dt || 0.016, 0.05);
      time += dt;
      P += (target - P) * Math.min(1, dt * 14);
      if (Math.abs(target - P) < 0.0005) P = target;
      scene.mx += (tmx - scene.mx) * Math.min(1, dt * 2.5);
      scene.my += (tmy - scene.my) * Math.min(1, dt * 2.5);
      paintCopy();
      scene.draw(P, time, dust);
    }
    if (typeof S.raf === 'function') S.raf(frame);
    else (function () { var last = 0; function f(t) { frame(last ? (t - last) / 1000 : 0.016); last = t; requestAnimationFrame(f); } requestAnimationFrame(f); })();
    paintCopy();
    setTimeout(function () { layout(); ST.refresh(); if (window.SPECTER_EARTH_SHARE) window.SPECTER_EARTH_SHARE.refresh(); }, 700);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
