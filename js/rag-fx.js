/* =========================================================================
   SPECTER AUTOMATIONS — rag-fx.js
   "How an answer is made" (div#rag inside #work)

   One continuous story, a pure function of progress p (0..1):
     0.00–0.22  01 Business information: the knowledge constellation hangs in
                space, the question types itself, its key words lift out.
     0.22–0.46  02 Retrieval: the key words fly to their topics, the camera
                dollies in, a scan beam sweeps and the matching topics ignite.
     0.46–0.80  03 Answer generation: lit topics open into source cards with
                the matching line highlighted; light streams to the reply,
                which writes itself word by word with [1][2][3] citations.
     0.80–1.00  04 Conversation: sources and an (illustrative) booking slot.

   Desktop: the block is pinned and scroll drives p. "Run a sample query" or
   a preset plays p over time instead. Mobile: no pin, plays when in view.
   Reduced motion: final state, no flights. The constellation is drawn on a
   2D canvas with real perspective projection (no extra WebGL context).
   Synthetic data: NovaSmile Dental Care is not a real clinic.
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

  var TOPICS = ['Root canal', 'Fees & payments', 'Appointments', 'Whitening', 'Opening hours',
    'Emergency care', 'Insurance', 'Kids dentistry', 'Aftercare'];

  /* Three presets. chips: [word, topic index]. docs: [topic, line]. */
  var PRESETS = [
    {
      q: 'Do you do root canal treatment? What does it cost and can I book?',
      chips: [['root canal', 0], ['cost', 1], ['book', 2]],
      docs: [[0, 'Root canal treatment offered. A consultation confirms it is the right option first.'],
             [1, 'Root canal: ₹5,500 per tooth (demo price list).'],
             [2, 'Monday to Saturday, 9:00 am to 7:00 pm. Front desk books slots.']],
      a: 'Yes, we do root canal treatment [1]. It is ₹5,500 per tooth in this demo price list [2], and a short consultation first confirms it is the right option [1]. Appointments run Monday to Saturday, 9 am to 7 pm [3]. Shall I book you in?',
      slot: 'Tue · 11:00 am — Book consultation'
    },
    {
      q: 'Can my 6-year-old see a dentist on Sunday?',
      chips: [['6-year-old', 7], ['Sunday', 4], ['see a dentist', 2]],
      docs: [[7, 'Children’s check-ups from age 3, with a dentist trained for kids.'],
             [4, 'Open Monday to Saturday, 9:00 am to 7:00 pm. Closed on Sundays.'],
             [2, 'Saturday mornings are kept for kids’ appointments.']],
      a: 'Happy to see them: children’s check-ups start from age 3 [1]. We are closed on Sundays [2], but Saturday mornings are kept for kids’ appointments [3]. Would a Saturday slot work?',
      slot: 'Sat · 10:00 am — Kids check-up'
    },
    {
      q: 'My tooth hurts badly and it’s 11 pm. What should I do?',
      chips: [['tooth hurts', 5], ['11 pm', 4], ['what to do', 8]],
      docs: [[5, 'After hours: call the emergency line. Facial swelling or fever: go to a hospital emergency department.'],
             [4, 'Opens 9:00 am. The first slots of the day are kept for emergencies.'],
             [8, 'Until seen: cold compress, warm salt-water rinse, avoid very hot or cold food.']],
      a: 'Sorry you are in pain. Our after-hours emergency line is there for exactly this, and if there is facial swelling or a fever, please go to the nearest hospital emergency department [1]. Until you are seen, a cold compress and a warm salt-water rinse can help [3]. We open at 9 am and keep the first slots for emergencies [2].',
      slot: 'Tomorrow · 9:00 am — Emergency slot'
    }
  ];

  function init() {
    var root = q('[data-rx]');
    if (!root || root.__rx) return;
    root.__rx = true;
    var S = window.SPECTER || {};
    var gsap = S.gsap || window.gsap, ST = S.ScrollTrigger || window.ScrollTrigger;
    var mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!((mq && mq.matches) || S.reducedMotion);

    var pinEl = q('[data-rx-pin]', root);
    var stage = q('[data-rx-stage]', root);
    var space = q('[data-rx-space]', root);
    var canvas = q('[data-rx-canvas]', root);
    var ctx = canvas.getContext('2d');
    var qText = q('[data-rag-query]', root);
    var qBox = q('[data-rx-querybox]', root);
    var chipsHost = q('[data-rx-chips]', root);
    var labelsHost = q('[data-rx-labels]', root);
    var docsHost = q('[data-rx-docs]', root);
    var caption = q('[data-rx-caption]', root);
    var userQ = q('[data-rx-userq]', root);
    var bot = q('[data-rx-bot]', root);
    var answerEl = q('[data-rag-answer]', root);
    var srcWrap = q('[data-rag-sources]', root);
    var srcHost = q('[data-rx-sources]', root);
    var slot = q('[data-rx-slot]', root);
    var slotText = q('[data-rx-slottext]', root);
    var runBtn = q('[data-rag-run]', root);
    var steps = qa('.rag__step', root);
    var stepBars = qa('.rx__stepbar s', root);
    var presetBtns = qa('[data-rx-preset]', root);

    var P = PRESETS[0], pi = 0;
    var p = 0, scrollP = 0, autoP = null, autoTween = null, lastScrollP = 0;
    var inView = false, visible = !doc.hidden;
    var mobile = false;
    var W = 1, H = 1, dpr = 1;
    var sp = { x: 0, y: 0, w: 1, h: 1, top: 104 }; /* the space panel, in stage px; top = first free y inside it */
    var mx = 0, my = 0, tmx = 0, tmy = 0, time = 0;

    /* ---------- 3D layout: hub + 9 topics on a shell with depth ---------- */
    var NODES = TOPICS.map(function (t, i) {
      var n = TOPICS.length, k = i + 0.5;
      var yy = 1 - 2 * k / n;                       /* -1..1 */
      var rr = Math.sqrt(1 - yy * yy);
      var a = k * 2.39996 + 0.6;
      var R = 2.6 + Math.sin(i * 1.7) * 0.25;
      return { name: t, x: Math.cos(a) * rr * R * 1.25, y: yy * R * 0.6, z: Math.sin(a) * rr * R, lit: 0, dim: 0, sx: 0, sy: 0, ss: 1, sz: 0 };
    });
    var DUST = [];
    (function () {
      var s = 7;
      function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
      for (var i = 0; i < 260; i++) {
        var r = 1.4 + rnd() * 5.5, a = rnd() * Math.PI * 2, b = (rnd() - 0.5) * Math.PI;
        DUST.push({ x: Math.cos(a) * Math.cos(b) * r, y: Math.sin(b) * r * 0.7, z: Math.sin(a) * Math.cos(b) * r, s: 0.3 + rnd() * 1.1, ph: rnd() * 6.28 });
      }
    })();
    /* faint links between neighbouring topics, for a web rather than a star */
    var WEB = [[0, 1], [1, 2], [2, 4], [4, 5], [5, 8], [8, 0], [3, 6], [6, 7], [7, 2], [3, 1]];

    /* labels */
    var labelEls = NODES.map(function (n) {
      var s = doc.createElement('span');
      s.className = 'rx__label';
      s.textContent = n.name;
      labelsHost.appendChild(s);
      return s;
    });
    var hubLabel = doc.createElement('span');
    hubLabel.className = 'rx__label rx__label--hub';
    hubLabel.textContent = 'index';
    labelsHost.appendChild(hubLabel);

    var chipEls = [], docEls = [], citeEls = [], words = [];
    var cam = { rot: 0, z: 8.6, fov: 1 };

    function project(x, y, z) {
      /* rotate around y, slight tilt */
      var ry = cam.rot, cr = Math.cos(ry), sr = Math.sin(ry);
      var X = x * cr - z * sr, Z = x * sr + z * cr;
      var tilt = -0.18 + my * 0.06, ct = Math.cos(tilt), st = Math.sin(tilt);
      var Y = y * ct - Z * st; Z = y * st + Z * ct;
      var d = cam.z - Z;
      var m = Math.min(sp.w, (sp.h - sp.top) * 1.35);
      var K = m * 1.5 / Math.max(0.6, d);
      return { x: sp.x + sp.w * 0.5 + X * K, y: sp.y + (sp.top + sp.h - 30) * 0.5 + 8 - Y * K, s: K / (m * 0.13), d: d };
    }

    /* ---------- building the preset-dependent DOM ---------- */
    function build() {
      userQ.textContent = P.q;
      chipsHost.innerHTML = '';
      chipEls = P.chips.map(function (c) {
        var s = doc.createElement('span');
        s.className = 'rx__chip';
        s.textContent = c[0];
        chipsHost.appendChild(s);
        return s;
      });
      docsHost.innerHTML = '';
      docEls = P.docs.map(function (d, k) {
        var el = doc.createElement('div');
        el.className = 'rx__doc';
        el.innerHTML = '<span class="rx__docn mono-label">[' + (k + 1) + '] ' + TOPICS[d[0]] + '</span><span class="rx__docl"></span>';
        el.querySelector('.rx__docl').textContent = d[1];
        docsHost.appendChild(el);
        return el;
      });
      /* answer: words, with [n] markers turned into buttons */
      answerEl.innerHTML = '';
      words = [];
      citeEls = [];
      P.a.split(' ').forEach(function (w) {
        var m = w.match(/^\[(\d)\]([.,]?)$/);
        if (m) {
          var b = doc.createElement('button');
          b.type = 'button';
          b.className = 'rx__cite';
          b.textContent = m[1];
          b.setAttribute('aria-label', 'Source ' + m[1] + ': ' + TOPICS[P.docs[+m[1] - 1][0]]);
          b.setAttribute('data-cite', String(+m[1] - 1));
          answerEl.appendChild(b);
          citeEls.push(b);
          words.push(b);
          if (m[2]) { var t = doc.createElement('span'); t.className = 'rx__w'; t.textContent = m[2]; answerEl.appendChild(t); words.push(t); }
          answerEl.appendChild(doc.createTextNode(' '));
        } else {
          var s = doc.createElement('span');
          s.className = 'rx__w';
          s.textContent = w;
          answerEl.appendChild(s);
          answerEl.appendChild(doc.createTextNode(' '));
          words.push(s);
        }
      });
      citeEls.forEach(function (b) {
        var k = +b.getAttribute('data-cite');
        function hi(on) { root.classList.toggle('is-cite', on); docEls.forEach(function (d, j) { d.classList.toggle('is-hi', on && j === k); }); hiNode = on ? P.docs[k][0] : -1; }
        b.addEventListener('pointerenter', function () { hi(true); });
        b.addEventListener('pointerleave', function () { hi(false); });
        b.addEventListener('focus', function () { hi(true); });
        b.addEventListener('blur', function () { hi(false); });
      });
      srcHost.innerHTML = '';
      P.docs.forEach(function (d, k) {
        var c = doc.createElement('span');
        c.className = 'chip';
        c.textContent = (k + 1) + ' · ' + TOPICS[d[0]];
        srcHost.appendChild(c);
      });
      slotText.textContent = P.slot;
      layoutStatic();
    }
    var hiNode = -1;

    /* chip rest positions (under the query) are measured once per layout */
    var chipRest = [];
    function layoutStatic() {
      var sr = stage.getBoundingClientRect();
      chipRest = chipEls.map(function (c) {
        c.style.transform = 'none';
        var r = c.getBoundingClientRect();
        return { x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height };
      });
    }

    function size() {
      var r = stage.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
      var s = space.getBoundingClientRect();
      sp = { x: s.left - r.left, y: s.top - r.top, w: s.width, h: s.height, top: qBox.offsetTop + qBox.offsetHeight + 12 };
      mobile = window.innerWidth <= 900;
      layoutStatic();
    }

    /* ---------- render at progress p ---------- */
    var STEP_AT = [0, 0.22, 0.46, 0.8];
    function render(dt) {
      var pq = seg(p, 0.02, 0.17);           /* typing */
      var pchip = seg(p, 0.12, 0.2);          /* chips lift */
      var pfly = seg(p, 0.23, 0.36);          /* chips fly */
      var pbeam = seg(p, 0.3, 0.46);          /* scan */
      var pdoc = seg(p, 0.46, 0.56);          /* cards open */
      var pans = seg(p, 0.52, 0.8);           /* answer words */
      var pend = seg(p, 0.8, 0.92);

      /* steps */
      steps.forEach(function (s, i) {
        var a = STEP_AT[i], b = STEP_AT[i + 1] || 1;
        var on = p >= a - 0.001 && (p < b || i === 3);
        s.classList.toggle('is-lit', p >= a - 0.001);
        s.classList.toggle('is-now', on);
        if (stepBars[i]) stepBars[i].style.transform = 'scaleX(' + seg(p, a, b).toFixed(3) + ')';
      });
      caption.textContent = p < 0.22 ? 'Knowledge base · 9 topics' : p < 0.46 ? 'Retrieval · scanning for matches' : p < 0.8 ? 'Generation · citing 3 sources' : 'Answer delivered · with sources';

      /* query typing */
      var n = Math.round(P.q.length * pq);
      qText.textContent = P.q.slice(0, n);
      qBox.classList.toggle('is-typing', pq > 0 && pq < 1);
      qBox.classList.toggle('is-glow', p > 0.01 && p < 0.4);

      /* camera */
      var dolly = sm(seg(p, 0.2, 0.5));
      cam.z = lerp(9.4, 7.0, dolly) - sm(pend) * 0.4;
      cam.rot = time * (reduced ? 0 : 0.06) + mx * 0.25 + p * 0.9;

      /* project nodes */
      var hub = project(0, 0, 0);
      NODES.forEach(function (nd, i) {
        var pr = project(nd.x, nd.y, nd.z);
        nd.sx = pr.x; nd.sy = pr.y; nd.ss = pr.s; nd.sz = pr.d;
        var matched = -1;
        for (var k = 0; k < P.docs.length; k++) if (P.docs[k][0] === i) matched = k;
        /* the beam passes from left to right across the space */
        var beamX = sp.x + lerp(-0.1, 1.1, pbeam) * sp.w;
        var passed = pbeam > 0 && nd.sx < beamX ? 1 : 0;
        var tLit = matched >= 0 ? (pbeam >= 1 ? 1 : passed) : 0;
        var tDim = matched < 0 ? (pbeam >= 1 ? 1 : passed) * 0.75 : 0;
        if (reduced || !dt) { nd.lit = tLit; nd.dim = tDim; }
        else { nd.lit += (tLit - nd.lit) * Math.min(1, dt * 6); nd.dim += (tDim - nd.dim) * Math.min(1, dt * 4); }
        nd.match = matched;
      });

      /* labels */
      var depthMin = 5, depthMax = 12;
      NODES.forEach(function (nd, i) {
        var el = labelEls[i];
        var f = clamp((nd.sz - depthMin) / (depthMax - depthMin), 0, 1);
        var sc = lerp(1.08, 0.78, f);
        var op = (1 - nd.dim * 0.8) * lerp(1, 0.55, f);
        el.style.transform = 'translate3d(' + (nd.sx - sp.x).toFixed(1) + 'px,' + (nd.sy - sp.y + 14 * sc).toFixed(1) + 'px,0) translate(-50%,0) scale(' + sc.toFixed(3) + ')';
        el.style.opacity = op.toFixed(3);
        el.classList.toggle('is-lit', nd.lit > 0.5 || hiNode === i);
        el.style.zIndex = String(100 - Math.round(nd.sz * 5));
      });
      hubLabel.style.transform = 'translate3d(' + (hub.x - sp.x).toFixed(1) + 'px,' + (hub.y - sp.y + 16).toFixed(1) + 'px,0) translate(-50%,0)';

      /* chips: lift, then fly to their topic */
      chipEls.forEach(function (c, k) {
        var r = chipRest[k]; if (!r) return;
        var nd = NODES[P.chips[k][1]];
        var lift = eo(seg(pchip, k * 0.15, 0.7 + k * 0.15));
        var f = eo(seg(pfly, k * 0.12, 0.76 + k * 0.12));
        var dx = (nd.sx - r.w / 2 - r.x) * f, dy = (nd.sy - r.h / 2 - r.y) * f - 10 * lift * (1 - f) - 30 * Math.sin(f * Math.PI);
        c.style.transform = 'translate3d(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px,0) scale(' + lerp(1, 0.4, f).toFixed(3) + ')';
        c.style.opacity = (lift * (1 - sm(seg(f, 0.75, 1)))).toFixed(3);
      });

      /* source cards near their lit topic, kept inside the space and apart */
      var boxes = docEls.map(function (d, k) {
        var nd = NODES[P.docs[k][0]];
        var dw = d.offsetWidth || 200, dh = d.offsetHeight || 70;
        var left = nd.sx < sp.x + sp.w * 0.5;
        var x = left ? nd.sx + 18 : nd.sx - dw - 18;
        x = clamp(x, sp.x + 10, sp.x + sp.w - dw - 10);
        var y = clamp(nd.sy - dh * 0.5, sp.y + sp.top, sp.y + sp.h - dh - 34);
        return { d: d, k: k, x: x, y: y, w: dw, h: dh };
      });
      for (var it = 0; it < 4; it++) {
        boxes.forEach(function (a) {
          boxes.forEach(function (b) {
            if (a === b) return;
            var ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
            var oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
            if (ox > 0 && oy > 0) {
              var push = (oy + 8) / 2;
              if (a.y <= b.y) { a.y -= push; b.y += push; } else { a.y += push; b.y -= push; }
            }
          });
        });
        boxes.forEach(function (b) { b.y = clamp(b.y, sp.y + sp.top, sp.y + sp.h - b.h - 34); });
      }
      boxes.forEach(function (b) {
        var d = b.d, k = b.k;
        var o = eo(seg(pdoc, k * 0.2, 0.6 + k * 0.2));
        d.__l = b.x; d.__t = b.y; d.__w = b.w; d.__h = b.h; d.__y = b.y + b.h * 0.5; d.__x = b.x;
        d.__o = o;
        d.style.transform = 'translate3d(' + (b.x - sp.x).toFixed(1) + 'px,' + (b.y - sp.y + (1 - o) * 14).toFixed(1) + 'px,0) scale(' + lerp(0.92, 1, o).toFixed(3) + ')';
        d.style.opacity = (o * (1 - 0.35 * sm(pend))).toFixed(3);
        d.classList.toggle('is-mark', pdoc >= 0.6 + k * 0.1);
        labelEls[P.docs[k][0]].style.opacity = (1 - o * 0.85).toFixed(3);
      });

      /* answer */
      bot.classList.toggle('is-typing', p > 0.4 && pans <= 0.02);
      var nw = Math.round(words.length * pans);
      bot.classList.toggle('has-words', nw > 0);
      words.forEach(function (w, i) { w.classList.toggle('is-on', i < nw); });
      bot.classList.toggle('is-writing', pans > 0 && pans < 1);
      srcWrap.classList.toggle('is-on', pend > 0.2);
      slot.classList.toggle('is-on', pend > 0.75);

      draw(hub, pbeam, pdoc, pans, pend);
    }

    function glow(x, y, r, col, a) {
      var g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(' + col + ',' + a + ')');
      g.addColorStop(1, 'rgba(' + col + ',0)');
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    var ACC = '199,154,85', INK = '230,222,203', COOL = '150,180,200';
    function draw(hub, pbeam, pdoc, pans, pend) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.beginPath();
      roundRect(sp.x, sp.y, sp.w, sp.h, 22);
      ctx.clip();

      /* dust: parallax depth field */
      DUST.forEach(function (d) {
        var pr = project(d.x, d.y, d.z);
        if (pr.d < 0.6) return;
        var tw = 0.5 + 0.5 * Math.sin(time * 1.3 + d.ph);
        var a = clamp(0.12 + 0.35 * tw, 0, 1) * clamp(1.4 - pr.d / 12, 0.15, 1);
        ctx.fillStyle = 'rgba(' + INK + ',' + a.toFixed(3) + ')';
        var r = d.s * pr.s * 1.4;
        ctx.fillRect(pr.x - r / 2, pr.y - r / 2, r, r);
      });

      ctx.globalCompositeOperation = 'lighter';
      /* web */
      ctx.lineWidth = 1;
      WEB.forEach(function (e) {
        var a = NODES[e[0]], b = NODES[e[1]];
        var al = 0.08 * (1 - 0.6 * Math.max(a.dim, b.dim));
        ctx.strokeStyle = 'rgba(' + COOL + ',' + al.toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(a.sx, a.sy); ctx.lineTo(b.sx, b.sy); ctx.stroke();
      });
      /* spokes */
      NODES.forEach(function (nd, i) {
        var lit = Math.max(nd.lit, hiNode === i ? 1 : 0);
        var al = 0.16 * (1 - nd.dim * 0.7) + 0.55 * lit;
        ctx.strokeStyle = lit > 0.05 ? 'rgba(' + ACC + ',' + al.toFixed(3) + ')' : 'rgba(' + COOL + ',' + al.toFixed(3) + ')';
        ctx.lineWidth = 1 + lit * 1.2;
        ctx.beginPath(); ctx.moveTo(hub.x, hub.y); ctx.lineTo(nd.sx, nd.sy); ctx.stroke();
        /* a pulse runs out along lit spokes */
        if (lit > 0.5 && !reduced) {
          var t = (time * 0.9 + i * 0.37) % 1;
          glow(lerp(hub.x, nd.sx, t), lerp(hub.y, nd.sy, t), 10, ACC, 0.55 * lit);
        }
      });
      /* hub */
      glow(hub.x, hub.y, 46, ACC, 0.22);
      ctx.fillStyle = 'rgba(' + ACC + ',0.95)';
      ctx.beginPath(); ctx.arc(hub.x, hub.y, 4.5, 0, 6.283); ctx.fill();
      /* nodes, far to near */
      NODES.slice().sort(function (a, b) { return b.sz - a.sz; }).forEach(function (nd) {
        var i = NODES.indexOf(nd);
        var lit = Math.max(nd.lit, hiNode === i ? 1 : 0);
        var base = (1 - nd.dim * 0.75);
        var r = clamp(nd.ss * 3.4, 2, 7);
        glow(nd.sx, nd.sy, r * 5 + lit * 26, lit > 0.05 ? ACC : COOL, (0.1 * base + 0.45 * lit).toFixed(3));
        ctx.fillStyle = lit > 0.05 ? 'rgba(' + ACC + ',' + (0.6 + 0.4 * lit) + ')' : 'rgba(' + INK + ',' + (0.75 * base).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(nd.sx, nd.sy, r + lit * 1.6, 0, 6.283); ctx.fill();
        if (lit > 0.6) {
          ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.35 * lit) + ')';
          ctx.lineWidth = 1;
          var ring = r + 8 + ((time * 14) % 14);
          ctx.globalAlpha = reduced ? 1 : 1 - ((time * 14) % 14) / 14;
          ctx.beginPath(); ctx.arc(nd.sx, nd.sy, ring, 0, 6.283); ctx.stroke();
          ctx.globalAlpha = 1;
        }
      });

      /* scan beam */
      if (pbeam > 0 && pbeam < 1) {
        var bx = sp.x + lerp(-0.1, 1.1, pbeam) * sp.w;
        var g = ctx.createLinearGradient(bx - 120, 0, bx + 8, 0);
        g.addColorStop(0, 'rgba(' + ACC + ',0)');
        g.addColorStop(0.85, 'rgba(' + ACC + ',0.10)');
        g.addColorStop(1, 'rgba(' + ACC + ',0.55)');
        ctx.fillStyle = g;
        ctx.fillRect(bx - 120, sp.y, 128, sp.h);
        ctx.fillStyle = 'rgba(' + ACC + ',0.9)';
        ctx.fillRect(bx, sp.y, 1.5, sp.h);
      }
      ctx.restore();

      /* streams: from each card to the reply bubble (crosses panels) */
      if (pdoc > 0.5 && pend < 1) {
        var br = bot.getBoundingClientRect(), sr = stage.getBoundingClientRect();
        var tx = br.left - sr.left + 18, ty = br.top - sr.top + Math.min(br.height * 0.5, 60);
        if (mobile) { tx = br.left - sr.left + br.width * 0.5; ty = br.top - sr.top + 10; }
        var strength = sm(seg(pdoc, 0.5, 1)) * (1 - sm(pend));
        ctx.globalCompositeOperation = 'lighter';
        docEls.forEach(function (d, k) {
          if (d.__x == null) return;
          var x0 = d.__l + d.__w, y0 = d.__y;
          if (mobile) { x0 = d.__l + d.__w * 0.5; y0 = d.__t + d.__h; }
          var cx1 = lerp(x0, tx, 0.5), cy1 = Math.min(y0, ty) - 60 - k * 20;
          if (mobile) { cx1 = x0 + 40; cy1 = lerp(y0, ty, 0.5); }
          ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.18 * strength).toFixed(3) + ')';
          ctx.lineWidth = 1;
          ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo(cx1, cy1, tx, ty); ctx.stroke();
          if (reduced) return;
          for (var j = 0; j < 7; j++) {
            var t = ((time * 0.55 + j / 7 + k * 0.13) % 1);
            var it = 1 - t;
            var px = it * it * x0 + 2 * it * t * cx1 + t * t * tx;
            var py = it * it * y0 + 2 * it * t * cy1 + t * t * ty;
            glow(px, py, 7, ACC, (0.7 * strength * Math.sin(t * Math.PI)).toFixed(3));
          }
        });
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    function roundRect(x, y, w, h, r) {
      ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    }

    /* ---------- driving p ---------- */
    function play(from) {
      if (autoTween) autoTween.kill && autoTween.kill();
      if (reduced) { autoP = null; p = 1; root.classList.remove('is-fade'); void root.offsetWidth; root.classList.add('is-fade'); render(0); return; }
      autoP = from || 0;
      lastScrollP = scrollP;
      var o = { v: autoP };
      if (gsap) {
        autoTween = gsap.to(o, { v: 1, duration: 9, ease: 'none', onUpdate: function () { autoP = o.v; }, onComplete: function () { autoTween = null; } });
      } else { autoP = 1; }
    }

    function setPreset(i, replay) {
      pi = i; P = PRESETS[i];
      presetBtns.forEach(function (b, k) {
        b.classList.toggle('is-on', k === i);
        b.setAttribute('aria-selected', k === i ? 'true' : 'false');
        b.tabIndex = k === i ? 0 : -1;
      });
      NODES.forEach(function (n) { n.lit = 0; n.dim = 0; });
      build();
      if (replay) play(0);
      else render(0);
    }
    presetBtns.forEach(function (b, i) {
      b.addEventListener('click', function () { setPreset(i, true); });
      b.addEventListener('keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var n = (i + (e.key === 'ArrowRight' ? 1 : presetBtns.length - 1)) % presetBtns.length;
        presetBtns[n].focus(); setPreset(n, true);
      });
    });
    runBtn.addEventListener('click', function () { play(0); });

    var pinned = false;
    function setupScroll() {
      if (reduced) { p = 1; return; }
      if (!ST || !gsap) { autoOnView(); return; }
      if (window.innerWidth > 900 && window.innerHeight >= 620) {
        pinned = true;
        root.classList.add('is-pinned');
        ST.create({
          trigger: pinEl, start: 'top top', end: '+=260%', pin: true, pinSpacing: true, anticipatePin: 1,
          scrub: 0.6, invalidateOnRefresh: true, refreshPriority: 1,
          onUpdate: function (self) {
            scrollP = self.progress;
            if (autoP != null && Math.abs(scrollP - lastScrollP) > 0.06) { if (autoTween) autoTween.kill(); autoTween = null; autoP = null; }
          }
        });
        if (ST.sort) ST.sort();
      } else {
        autoOnView();
      }
    }
    function autoOnView() {
      var played = false;
      if (!('IntersectionObserver' in window)) { play(0); return; }
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { if (e.isIntersecting && !played) { played = true; play(0); } });
      }, { threshold: 0.35 });
      io.observe(stage);
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(function (es) { es.forEach(function (e) { inView = e.isIntersecting; }); }, { rootMargin: '200px' }).observe(root);
    } else inView = true;
    doc.addEventListener('visibilitychange', function () { visible = !doc.hidden; });
    if (!reduced) {
      stage.addEventListener('pointermove', function (e) {
        var r = space.getBoundingClientRect();
        tmx = clamp((e.clientX - r.left) / r.width - 0.5, -0.6, 0.6);
        tmy = clamp((e.clientY - r.top) / r.height - 0.5, -0.6, 0.6);
      }, { passive: true });
      stage.addEventListener('pointerleave', function () { tmx = 0; tmy = 0; });
    }

    var ro = 'ResizeObserver' in window ? new ResizeObserver(function () { size(); render(0); }) : null;
    if (ro) ro.observe(stage); else window.addEventListener('resize', function () { size(); render(0); });

    function frame(dt) {
      if (!inView || !visible) return;
      dt = Math.min(dt || 0.016, 0.05);
      time += dt;
      mx += (tmx - mx) * Math.min(1, dt * 3);
      my += (tmy - my) * Math.min(1, dt * 3);
      if (!reduced) p = autoP != null ? autoP : (pinned ? scrollP : p);
      render(dt);
    }
    if (typeof S.raf === 'function') S.raf(frame);
    else (function loop(t0) { var last = 0; function f(t) { frame(last ? (t - last) / 1000 : 0.016); last = t; requestAnimationFrame(f); } requestAnimationFrame(f); })();

    size();
    build();
    setupScroll();
    if (reduced) root.classList.add('is-reduced');
    render(0);
    root.classList.add('is-ready');
    setTimeout(function () { size(); if (ST) ST.refresh(); if (window.SPECTER_EARTH_SHARE) window.SPECTER_EARTH_SHARE.refresh(); }, 600);
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
