/* =========================================================================
   SPECTER AUTOMATIONS — start-fx.js
   09 · START — "the message composes itself"

   - Finale entrance: a perspective grid that warps toward the visitor as the
     section arrives; the headline rises in word by word.
   - Live phone preview: as the visitor types, the compose bar shows exactly
     the text the form will send (same wording as step3.js body()).
   - Ambient particles drift on a 2D canvas, lean away from the cursor and
     spark from the field being typed in.
   - On send: the draft lifts into the chat as a sent bubble and leaves a
     particle trail; step3.js still opens WhatsApp / mail exactly as before.
   - Copy buttons for the numbers and email.
   Reduced motion: no warp, no particles in motion, no flights.
   ========================================================================= */
(function () {
  'use strict';
  var doc = document;
  function q(s, c) { return (c || doc).querySelector(s); }
  function qa(s, c) { return Array.prototype.slice.call((c || doc).querySelectorAll(s)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  function init() {
    var section = q('#contact');
    var root = section && q('[data-sx]', section);
    if (!root || root.__sx) return;
    root.__sx = true;
    var S = window.SPECTER || {};
    var gsap = S.gsap || window.gsap, ST = S.ScrollTrigger || window.ScrollTrigger;
    var mq = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!((mq && mq.matches) || S.reducedMotion);

    var form = q('[data-enq]', section);
    var nameIn = q('[data-enq-name]', section), bizIn = q('[data-enq-biz]', section), textIn = q('[data-enq-text]', section);
    var selInput = q('[data-select-input]', section), selValue = q('[data-select-value]', section);
    var draft = q('[data-sx-draft]', section), chat = q('[data-sx-chat]', section), hint = q('[data-sx-hint]', section);
    var status = q('[data-sx-status]', section), phone = q('.sx__phone', section), sendIcon = q('[data-sx-sendicon]', section);
    var title = q('[data-sx-title]', section);
    var canvas = q('[data-sx-field]', section);
    var ctx = canvas ? canvas.getContext('2d') : null;

    /* ---------------- headline: words rise in ---------------- */
    if (title && !title.__split) {
      title.__split = true;
      var html = title.innerHTML.split(/<br\s*\/?>/i).map(function (line) {
        return line.trim().split(/\s+/).map(function (w) { return '<span class="sx__wm"><span class="sx__w">' + w + '</span></span>'; }).join(' ');
      }).join('<br>');
      title.setAttribute('aria-label', title.textContent.replace(/\s+/g, ' ').trim());
      title.innerHTML = html;
      qa('.sx__wm', title).forEach(function (w) { w.setAttribute('aria-hidden', 'true'); });
      if (!reduced) {
        root.classList.add('sx--pre');
        var shown = false;
        var reveal = function () {
          if (shown) return; shown = true;
          qa('.sx__w', title).forEach(function (w, i) { w.style.transitionDelay = (i * 0.07).toFixed(2) + 's'; });
          root.classList.remove('sx--pre'); root.classList.add('sx--in');
        };
        if ('IntersectionObserver' in window) {
          var tio = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { reveal(); tio.disconnect(); } }); }, { threshold: 0.25 });
          tio.observe(root);
        } else reveal();
        setTimeout(function () { if (root.getBoundingClientRect().top < window.innerHeight) reveal(); }, 1200);
      }
    }

    /* ---------------- live message (same wording as step3.js) ---------------- */
    function esc(t) { return String(t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
    function values() {
      return {
        name: (nameIn && nameIn.value || '').trim(),
        biz: (bizIn && bizIn.value || '').trim(),
        need: (selInput && selInput.value || 'Not sure yet'),
        text: (textIn && textIn.value || '').trim()
      };
    }
    function ph(t) { return '<span class="sx__ph">' + t + '</span>'; }
    function bodyHTML(v) {
      return "Hi Specter Automations, I'm " + (v.name ? '<b>' + esc(v.name) + '</b>' : ph('your name')) +
        (v.biz ? ' from <b>' + esc(v.biz) + '</b>' : '') +
        '. I need: <b>' + esc(v.need) + '</b>. What keeps getting done by hand: ' +
        (v.text ? '<b>' + esc(v.text) + '</b>' : '—') + '.';
    }
    var typingT = 0;
    function update(fromTyping) {
      var v = values();
      draft.innerHTML = bodyHTML(v) + '<span class="sx__caret" aria-hidden="true"></span>';
      var started = !!(v.name || v.biz || v.text || v.need !== 'Not sure yet');
      phone.classList.toggle('is-live', started);
      if (hint) hint.hidden = started;
      if (fromTyping) {
        phone.classList.add('is-typing');
        if (status) status.textContent = 'You are typing…';
        clearTimeout(typingT);
        typingT = setTimeout(function () { phone.classList.remove('is-typing'); if (status) status.textContent = 'WhatsApp · +91 95135 78910'; }, 900);
      }
      draft.scrollTop = draft.scrollHeight;
    }
    [nameIn, bizIn, textIn].forEach(function (el) {
      if (!el) return;
      el.addEventListener('input', function () { update(true); sparkFrom(el, 3); });
      el.addEventListener('focus', function () { root.classList.add('is-focus'); });
      el.addEventListener('blur', function () { root.classList.remove('is-focus'); });
    });
    /* the custom select writes a hidden input; watch its label */
    if (selValue && 'MutationObserver' in window) {
      new MutationObserver(function () { update(true); sparkFrom(selValue, 6); }).observe(selValue, { childList: true, characterData: true, subtree: true });
    }
    update(false);

    /* ---------------- copy buttons ---------------- */
    qa('[data-sx-copy]', section).forEach(function (b) {
      b.addEventListener('click', function () {
        var t = b.getAttribute('data-sx-copy');
        function done(ok) {
          b.textContent = ok ? 'Copied' : 'Press Ctrl+C';
          b.classList.toggle('is-done', ok);
          setTimeout(function () { b.textContent = 'Copy'; b.classList.remove('is-done'); }, 1600);
        }
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { done(true); }, function () { fallback(); });
        else fallback();
        function fallback() {
          try {
            var ta = doc.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0';
            doc.body.appendChild(ta); ta.select(); var ok = doc.execCommand('copy'); doc.body.removeChild(ta); done(ok);
          } catch (e) { done(false); }
        }
      });
    });

    /* ---------------- send: lift the draft into the chat ---------------- */
    function flight() {
      var v = values();
      if (!v.name) return;                         /* step3.js shows the error */
      var bubble = doc.createElement('div');
      bubble.className = 'sx__out';
      bubble.innerHTML = bodyHTML(v) + '<span class="sx__meta">now <span class="sx__ticks" aria-hidden="true">✓✓</span></span>';
      qa('.sx__out', chat).forEach(function (o) { o.remove(); });
      chat.appendChild(bubble);
      chat.scrollTop = chat.scrollHeight;
      if (!reduced) {
        var dr = draft.getBoundingClientRect(), br = bubble.getBoundingClientRect();
        bubble.animate([
          { transform: 'translate(' + (dr.left - br.left) + 'px,' + (dr.top - br.top) + 'px) scale(.96)', opacity: 0.2 },
          { transform: 'none', opacity: 1 }
        ], { duration: 560, easing: 'cubic-bezier(.16,1,.3,1)' });
        var ir = sendIcon.getBoundingClientRect();
        burst(ir.left + ir.width / 2, ir.top + ir.height / 2);
        phone.classList.remove('is-sent'); void phone.offsetWidth; phone.classList.add('is-sent');
      }
      draft.innerHTML = '<span class="sx__ph sx__ph--empty">Message</span>';
    }
    if (form) form.addEventListener('submit', flight, true);
    var mailBtn = q('[data-enq-mail]', section);
    if (mailBtn) mailBtn.addEventListener('click', flight, true);

    /* ================== the field: warped grid + particles ================== */
    if (!ctx) return;
    var W = 1, H = 1, dpr = 1, inView = false, visible = !doc.hidden, time = 0, prog = 0, progT = 0;
    var mx = -9999, my = -9999;
    var parts = [], sparks = [];
    for (var i = 0; i < 90; i++) parts.push({ x: Math.random(), y: Math.random(), z: 0.3 + Math.random() * 0.7, vx: 0, vy: 0, ph: Math.random() * 6.28 });
    var INK = '231,224,209', ACC = '166,177,148', EARTH = '196,183,154';

    function size() {
      var r = section.getBoundingClientRect();
      W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px'; canvas.style.height = H + 'px';
    }
    function local(el) {
      var r = el.getBoundingClientRect(), s = section.getBoundingClientRect();
      return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height };
    }
    function sparkFrom(el, n) {
      if (reduced) return;
      var b = local(el), pr = local(phone);
      for (var k = 0; k < n; k++) {
        var x = b.x + b.w * (0.6 + Math.random() * 0.4), y = b.y + b.h * Math.random();
        var tx = pr.x + pr.w * (0.2 + Math.random() * 0.6), ty = pr.y + pr.h * (0.75 + Math.random() * 0.15);
        sparks.push({ x: x, y: y, x0: x, y0: y, tx: tx, ty: ty, t: 0, d: 0.7 + Math.random() * 0.5, cx: (x + tx) / 2 + (Math.random() - 0.5) * 80, cy: Math.min(y, ty) - 40 - Math.random() * 80 });
      }
      if (sparks.length > 160) sparks.splice(0, sparks.length - 160);
    }
    function burst(cx, cy) {
      var s = section.getBoundingClientRect();
      var x = cx - s.left, y = cy - s.top;
      for (var k = 0; k < 46; k++) {
        var a = -Math.PI / 4 + (Math.random() - 0.5) * 1.4, sp = 120 + Math.random() * 380;
        sparks.push({ free: true, x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60, t: 0, d: 0.8 + Math.random() * 0.8 });
      }
    }

    if (!reduced) {
      section.addEventListener('pointermove', function (e) { var s = section.getBoundingClientRect(); mx = e.clientX - s.left; my = e.clientY - s.top; }, { passive: true });
      section.addEventListener('pointerleave', function () { mx = -9999; my = -9999; });
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { es.forEach(function (e) { inView = e.isIntersecting; }); }, { rootMargin: '100px' }).observe(section);
    else inView = true;
    doc.addEventListener('visibilitychange', function () { visible = !doc.hidden; });
    if ('ResizeObserver' in window) new ResizeObserver(size).observe(section); else window.addEventListener('resize', size);
    size();

    if (!reduced && ST) {
      ST.create({ trigger: section, start: 'top bottom', end: 'top 15%', onUpdate: function (s) { progT = s.progress; } });
    } else { prog = progT = 1; }

    function draw(dt) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      /* perspective floor: the horizon rises and the grid rushes in as the
         section arrives; it then drifts slowly toward the visitor */
      var e = prog * prog * (3 - 2 * prog);
      var hz = H * (0.62 - 0.22 * e);
      var vx = W * 0.72 + (mx > -999 ? (mx - W * 0.72) * 0.04 : 0);
      var depth = 14, flow = reduced ? 0 : (time * 0.12) % 1;
      ctx.lineWidth = 1;
      for (var j = 0; j < depth; j++) {
        var z = (j + 1 - flow) / depth;           /* 0 near .. 1 far */
        var t = Math.pow(1 - z, 2.2);
        var y = hz + (H - hz) * t * (0.55 + 0.45 * e);
        var a = (0.02 + 0.09 * t) * (0.4 + 0.6 * e);
        ctx.strokeStyle = 'rgba(' + ACC + ',' + a.toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
      }
      for (var k = -16; k <= 16; k++) {
        var xb = vx + k * W * 0.09 * (0.6 + 0.8 * e);
        var warp = Math.sin(k * 0.5 + time * 0.4) * 8 * (1 - e);
        ctx.strokeStyle = 'rgba(' + ACC + ',' + (0.045 * (0.4 + 0.6 * e)).toFixed(3) + ')';
        ctx.beginPath(); ctx.moveTo(vx, hz); ctx.quadraticCurveTo((vx + xb) / 2 + warp, (hz + H) / 2, xb, H + 40); ctx.stroke();
      }
      var hg = ctx.createLinearGradient(0, hz - 60, 0, hz + 40);
      hg.addColorStop(0, 'rgba(' + EARTH + ',0)'); hg.addColorStop(0.6, 'rgba(' + EARTH + ',' + (0.06 * e).toFixed(3) + ')'); hg.addColorStop(1, 'rgba(' + EARTH + ',0)');
      ctx.fillStyle = hg; ctx.fillRect(0, hz - 60, W, 100);

      /* ambient particles, leaning away from the cursor */
      parts.forEach(function (p) {
        var x = p.x * W, y = p.y * H;
        if (!reduced) {
          var dx = x - mx, dy = y - my, d2 = dx * dx + dy * dy;
          if (d2 < 22000) { var f = (1 - d2 / 22000) * 60 * p.z; p.vx += dx / Math.sqrt(d2 + 1) * f * dt; p.vy += dy / Math.sqrt(d2 + 1) * f * dt; }
          p.vx *= 0.94; p.vy *= 0.94;
          p.x += (p.vx * dt) / W + Math.sin(time * 0.3 + p.ph) * 0.00008;
          p.y += (p.vy * dt) / H - 0.00006 * p.z;
          if (p.y < -0.02) p.y = 1.02; if (p.x < -0.02) p.x = 1.02; if (p.x > 1.02) p.x = -0.02;
        }
        var tw = 0.5 + 0.5 * Math.sin(time * 1.6 + p.ph);
        ctx.fillStyle = 'rgba(' + INK + ',' + ((0.08 + 0.22 * tw) * p.z).toFixed(3) + ')';
        var r = 0.6 + p.z * 1.3;
        ctx.fillRect(x - r / 2, y - r / 2, r, r);
      });

      /* typing sparks (to the phone) and the send burst */
      ctx.globalCompositeOperation = 'lighter';
      for (var s = sparks.length - 1; s >= 0; s--) {
        var sp = sparks[s];
        sp.t += dt / sp.d;
        if (sp.t >= 1) { sparks.splice(s, 1); continue; }
        var px, py;
        if (sp.free) { sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vy -= 40 * dt; px = sp.x; py = sp.y; }
        else {
          var u = sp.t * sp.t * (3 - 2 * sp.t), iu = 1 - u;
          px = iu * iu * sp.x0 + 2 * iu * u * sp.cx + u * u * sp.tx;
          py = iu * iu * sp.y0 + 2 * iu * u * sp.cy + u * u * sp.ty;
        }
        var al = Math.sin(sp.t * Math.PI);
        var g = ctx.createRadialGradient(px, py, 0, px, py, 8);
        g.addColorStop(0, 'rgba(' + ACC + ',' + (0.85 * al).toFixed(3) + ')'); g.addColorStop(1, 'rgba(' + ACC + ',0)');
        ctx.fillStyle = g; ctx.fillRect(px - 8, py - 8, 16, 16);
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    function frame(dt) {
      if (!inView || !visible) return;
      dt = Math.min(dt || 0.016, 0.05);
      time += dt;
      prog += (progT - prog) * Math.min(1, dt * 4);
      draw(dt);
    }
    if (reduced) { prog = 1; draw(0); setTimeout(function () { size(); draw(0); }, 800); }
    else if (typeof S.raf === 'function') S.raf(frame);
    else (function () { var last = 0; function f(t) { frame(last ? (t - last) / 1000 : 0.016); last = t; requestAnimationFrame(f); } requestAnimationFrame(f); })();
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
