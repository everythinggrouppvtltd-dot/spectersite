/* =========================================================================
   SPECTER AUTOMATIONS — step2.js
   Step 2 sections: marquee, manifesto, systems grid, Product Lab engine,
   live project viewer and the RAG walkthrough.

   Loads after app.js. Registers window.SPECTER_STEP2_INIT, which app.js
   calls once the global API exists. Every animation uses SPECTER.raf or
   GSAP — no extra requestAnimationFrame loops are created.
   ========================================================================= */
(function () {
  'use strict';

  /* ===================================================================== */
  /* PROJECTS — live websites shown in the viewer and footer list.        */
  /* Add a project: copy one line, change name / url / type.              */
  /* ===================================================================== */
  var PROJECTS = [
    { name: "Wallspace", url: 'https://spectertechnologies9-automation.github.io/wallspace-demo/', type: 'Website' },
    { name: "Dr. Ramesh Babu", url: 'https://spectertechnologies9-automation.github.io/drrameshbabusirdemo/', type: 'Website' },
    { name: "Dr. Panicker’s Dental Care", url: 'https://www.drpanickersdentalcare.com/', type: 'Website' }
  ];

  var S = null;              // window.SPECTER
  var gsap = null;
  var ST = null;
  var reduced = false;
  var cleanups = [];

  function q(sel, ctx) { return (ctx || document).querySelector(sel); }
  function qa(sel, ctx) { return Array.prototype.slice.call((ctx || document).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function on(el, ev, fn, opts) {
    if (!el) return;
    el.addEventListener(ev, fn, opts);
    cleanups.push(function () { el.removeEventListener(ev, fn, opts); });
  }
  function raf(fn) { return S && S.raf ? S.raf(fn) : function () {}; }
  function money(n) { return '₹' + n.toLocaleString('en-IN'); }

  /* Simple bounded Levenshtein for typo tolerance on short tokens. */
  function editDistance(a, b) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > 3) return 9;
    var prev = [], cur = [], i, j;
    for (j = 0; j <= b.length; j++) prev[j] = j;
    for (i = 1; i <= a.length; i++) {
      cur[0] = i;
      for (j = 1; j <= b.length; j++) {
        cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      }
      prev = cur.slice();
    }
    return prev[b.length];
  }

  function tokens(text) {
    return (text || '').toLowerCase().replace(/[^a-z0-9\s₹&:+-]/g, ' ').split(/\s+/).filter(Boolean);
  }

  function hasAny(text, list) {
    var t = ' ' + (text || '').toLowerCase() + ' ';
    for (var i = 0; i < list.length; i++) {
      if (t.indexOf(list[i]) !== -1) return true;
    }
    return false;
  }

  function fuzzyFind(text, list) {
    var toks = tokens(text);
    for (var i = 0; i < toks.length; i++) {
      var tok = toks[i];
      if (tok.length < 3) continue;
      for (var j = 0; j < list.length; j++) {
        if (tok === list[j]) return list[j];
        if (tok.length >= 4 && editDistance(tok, list[j]) <= 1) return list[j];
      }
    }
    return null;
  }

  /* ===================================================================== */
  /* MARQUEE                                                              */
  /* ===================================================================== */
  function initMarquee() {
    var track = q('[data-ticker-track]');
    var group = q('[data-ticker-group]');
    if (!track || !group) return;

    // Duplicate the group until the track is at least 2x the viewport.
    var baseWidth = group.getBoundingClientRect().width;
    if (!baseWidth) return;
    var copies = Math.max(2, Math.ceil((window.innerWidth * 2) / baseWidth) + 1);
    for (var i = 1; i < copies; i++) {
      track.appendChild(group.cloneNode(true));
    }

    var offset = 0;
    var speed = 0.035;
    var targetSpeed = 0.035;
    var lastScroll = window.pageYOffset || 0;
    var dir = 1;

    var measure = function () {
      baseWidth = group.getBoundingClientRect().width || baseWidth;
    };

    on(window, 'resize', measure, { passive: true });

    raf(function (dt) {
      var y = window.pageYOffset || 0;
      var delta = y - lastScroll;
      lastScroll = y;

      if (!reduced) {
        var velocity = Math.abs(delta) / Math.max(dt, 0.001); // px per second
        var boost = clamp(velocity * 0.0016, 0, 0.34);
        if (delta > 0.5) dir = 1;
        else if (delta < -0.5) dir = -1;
        targetSpeed = (0.03 + boost) * dir;
        speed += (targetSpeed - speed) * Math.min(1, dt * 3.2);
        offset -= speed * baseWidth * dt;
        if (offset <= -baseWidth) offset += baseWidth;
        if (offset >= 0) offset -= baseWidth;
        track.style.transform = 'translate3d(' + offset.toFixed(2) + 'px,0,0)';
      }
    });
  }

  /* ===================================================================== */
  /* ===================================================================== */
  /* MANIFESTO                                                            */
  /* ===================================================================== */
  /* The section is a tall track with a sticky stage. Text lights from the
     manifesto's own scroll progress (one value, per-word thresholds), which
     stays correct with Lenis, sticky and resize — unlike per-word triggers.
     The Earth's travel is driven separately in app.js. */
  function initManifesto() {
    var section = q('#manifesto');
    if (!section) return;

    var stage = q('.mf-stage', section);
    var statement = q('[data-scroll-words]', section);
    var fades = qa('[data-mf-fade]', section);

    if (!stage || !statement) return;

    /* ---- split the statement into word spans, mark the hot phrase ---- */
    var hotStart = (statement.getAttribute('data-mf-hot') || '').toLowerCase();
    var raw = statement.textContent.trim().replace(/\s+/g, ' ');
    var words = raw.split(' ');
    statement.textContent = '';

    var spans = [];
    var hotFrom = -1;
    for (var i = 0; i < words.length; i++) {
      var clean = words[i].replace(/[^a-z]/gi, '').toLowerCase();
      if (hotStart && hotFrom < 0 && clean === hotStart) hotFrom = i;
    }
    if (hotFrom < 0) hotFrom = Math.max(0, words.length - 3);

    for (var w = 0; w < words.length; w++) {
      var span = document.createElement('span');
      span.className = 'w' + (w >= hotFrom ? ' is-hot' : '');
      span.textContent = words[w];
      statement.appendChild(span);
      if (w < words.length - 1) statement.appendChild(document.createTextNode(' '));
      spans.push(span);
    }

    /* ---- reduced motion / no GSAP: everything visible, no scrub ---- */
    if (reduced || !gsap || !ST) {
      spans.forEach(function (s) { s.classList.add('is-lit'); });
      fades.forEach(function (f) { f.style.opacity = '1'; f.style.transform = 'none'; });
      return;
    }

    stage.classList.add('mf-js');

    /* Words light across the first 60% of the section's scroll, so the
       statement is fully lit while the Earth is still settling. */
    var WORD_SPAN = 0.60;
    var FADE_FROM = 0.50;
    var FADE_TO = 0.84;

    var litCount = -1;
    var fadeT = -1;

    function setProgress(p) {
      p = clamp(p, 0, 1);

      var want = Math.round(clamp(p / WORD_SPAN, 0, 1) * spans.length);
      if (want !== litCount) {
        for (var i = 0; i < spans.length; i++) {
          if (i < want) spans[i].classList.add('is-lit');
          else spans[i].classList.remove('is-lit');
        }
        litCount = want;
      }

      var ft = clamp((p - FADE_FROM) / (FADE_TO - FADE_FROM), 0, 1);
      ft = ft * ft * (3 - 2 * ft);
      if (Math.abs(ft - fadeT) > 0.001) {
        fadeT = ft;
        for (var f = 0; f < fades.length; f++) {
          fades[f].style.opacity = ft.toFixed(3);
          fades[f].style.transform = 'translateY(' + ((1 - ft) * 14).toFixed(1) + 'px)';
        }
      }
    }

    var trig = ST.create({
      trigger: section,
      start: 'top top',
      end: 'bottom bottom',
      onUpdate: function (self) { setProgress(self.progress); },
      onRefresh: function (self) { setProgress(self.progress); }
    });

    setProgress(trig.progress || 0);

    cleanups.push(function () { if (trig) trig.kill(); });
  }

  /* ===================================================================== */
  /* SYSTEMS                                                              */
  /* ===================================================================== */
  /* ===================================================================== */
  /* SYSTEMS & SERVICES — full-bleed stage, serif list, detail dialog       */
  /* ===================================================================== */

  /* IMAGE SLOTS: paste a path, URL or data URI for any slot.
     Empty string keeps the generated placeholder.
     Recommended: 2400×1350 (16:9) WebP, <=350 KB. Keep the subject in the
     left/centre ~55% — the right side carries text and the scrim. */
  var SYS_IMAGES = {
    general: '',
    'S-01': 'assets/img/systems/S-01.webp',
    'S-02': 'assets/img/systems/S-02.webp',
    'S-03': 'assets/img/systems/S-03.webp',
    'S-04': 'assets/img/systems/S-04.webp',
    'S-05': 'assets/img/systems/S-05.webp',
    'S-06': 'assets/img/systems/S-06.webp',
    'S-07': 'assets/img/systems/S-07.webp',
    'S-08': 'assets/img/systems/S-08.webp',
    'S-09': 'assets/img/systems/S-09.webp'
  };

  var SYS_ACCENT = {
    general: '#4ea8ff',
    'S-01': '#4ea8ff',
    'S-02': '#4fe3c1',
    'S-03': '#4ea8ff',
    'S-04': '#ffb86b',
    'S-05': '#7fd6c9',
    'S-06': '#a99cff',
    'S-07': '#ffb86b',
    'S-08': '#4fe3c1',
    'S-09': '#4ea8ff'
  };

  var SYS_NAMES = {
    general: 'Systems & Services',
    'S-01': 'AI Assistants',
    'S-02': 'WhatsApp Automation',
    'S-03': 'CRM & Business Software',
    'S-04': 'NFC Products',
    'S-05': 'Websites',
    'S-06': 'Knowledge Assistants',
    'S-07': 'Custom Software & Hardware',
    'S-08': 'Workflow Automation',
    'S-09': 'App Building'
  };

  var SYS_ALT = {
    general: 'Cinematic dark space scene with a soft atmospheric glow',
    'S-01': 'AI assistant conversation beside a voice waveform',
    'S-02': 'WhatsApp conversation turning into a booked calendar slot',
    'S-03': 'CRM pipeline with a single customer record open',
    'S-04': 'A phone tapping an NFC card',
    'S-05': 'A phone-first business website on a handset',
    'S-06': 'Knowledge assistant answering with cited source documents',
    'S-07': 'A hardware reader prototype next to a dashboard',
    'S-08': 'Workflow integration diagram with a visible exception path',
    'S-09': 'A mobile app screen beside its admin dashboard'
  };

  var SYS_GENERAL_DESC = 'Nine systems we build — point at any of them.';

  /* Build an inline SVG data URI placeholder: dark gradient, accent glow,
     faint grid, clear label. No network, works from file://. */
  function escSvg(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function sysPlaceholder(id, accent, title) {
    var isGeneral = id === 'general';
    var label = isGeneral ? 'GENERAL IMAGE' : 'IMAGE PLACEHOLDER · ' + id;
    var sub = isGeneral ? 'Systems & Services' : title;
    var svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 1350" width="2400" height="1350">',
      '<defs>',
      '<linearGradient id="g" x1="0" y1="0" x2="1" y2="1">',
      '<stop offset="0" stop-color="#04060f"/><stop offset="0.55" stop-color="#070b1a"/><stop offset="1" stop-color="#0a1020"/>',
      '</linearGradient>',
      '<radialGradient id="glow" cx="0.34" cy="0.44" r="0.5">',
      '<stop offset="0" stop-color="' + accent + '" stop-opacity="0.34"/>',
      '<stop offset="0.55" stop-color="' + accent + '" stop-opacity="0.09"/>',
      '<stop offset="1" stop-color="' + accent + '" stop-opacity="0"/>',
      '</radialGradient>',
      '<pattern id="grid" width="96" height="96" patternUnits="userSpaceOnUse">',
      '<path d="M96 0H0V96" fill="none" stroke="#a0beff" stroke-opacity="0.07" stroke-width="1"/>',
      '</pattern>',
      '</defs>',
      '<rect width="2400" height="1350" fill="url(#g)"/>',
      '<rect width="2400" height="1350" fill="url(#glow)"/>',
      '<rect width="2400" height="1350" fill="url(#grid)"/>',
      '<circle cx="760" cy="600" r="330" fill="none" stroke="' + accent + '" stroke-opacity="0.20" stroke-width="2"/>',
      '<circle cx="760" cy="600" r="210" fill="none" stroke="' + accent + '" stroke-opacity="0.13" stroke-width="2"/>',
      '<circle cx="760" cy="600" r="96" fill="' + accent + '" fill-opacity="0.07"/>',
      '<rect x="140" y="170" width="88" height="5" fill="' + accent + '" fill-opacity="0.9"/>',
      '<text x="140" y="1258" fill="#9aa8c4" fill-opacity="0.42" font-family="Helvetica,Arial,sans-serif" font-size="26" letter-spacing="2">' + escSvg(label) + '</text>',
      '<text x="140" y="1300" fill="#9aa8c4" fill-opacity="0.26" font-family="Helvetica,Arial,sans-serif" font-size="22" letter-spacing="1">' + escSvg(sub) + ' · 2400×1350</text>',
      '</svg>'
    ].join('');
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function sysSlotSrc(id) {
    var given = SYS_IMAGES[id];
    if (given) return given;
    return sysPlaceholder(id, SYS_ACCENT[id] || '#4ea8ff', SYS_NAMES[id] || id);
  }

  /* Tiny status → class mapping used by the dialog pill. */
  function sysStatusClass(name) {
    var s = (name || '').toLowerCase();
    if (s.indexOf('deploy') > -1) return 'status--deployed';
    if (s.indexOf('deliver') > -1) return 'status--delivered';
    if (s.indexOf('internal') > -1) return 'status--internal';
    if (s.indexOf('prototype') > -1) return 'status--prototype';
    if (s.indexOf('working') > -1) return 'status--working';
    if (s.indexOf('concept') > -1) return 'status--concept';
    return 'status--working';
  }

  function initSystems() {
    var stage = q('#svcStage');
    var list = q('#svcList');
    if (!stage || !list) return;

    var cards = qa('.sys-card', list);
    var col = list.parentNode; /* the column: list + description block */
    var hoverZone = col || list;
    var imgs = {};
    qa('.svc-img', stage).forEach(function (im) {
      imgs[im.getAttribute('data-slot')] = im;
      im.setAttribute('alt', '');
    });

    var dDesc = q('#svcDesc');
    var dMeta = q('#svcMeta');
    var dLink = q('#svcLink');
    var dLinkText = q('#svcLinkText');
    var detail = q('#svcDetail');

    /* ---------- fill slots once (never swapped afterwards) ---------- */
    Object.keys(imgs).forEach(function (slot) {
      var im = imgs[slot];
      var src = sysSlotSrc(slot);
      if (im.getAttribute('src') !== src) im.setAttribute('src', src);
    });

    function warm(img) {
      if (!img || !img.decode) return;
      try {
        var pr = img.decode();
        if (pr && pr.catch) pr.catch(function () {});
      } catch (e) { /* ignore */ }
    }
    if (imgs.general) warm(imgs.general);
    function warmRest() {
      Object.keys(imgs).forEach(function (k) { if (k !== 'general') warm(imgs[k]); });
    }
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(warmRest, { timeout: 2500 });
    } else {
      setTimeout(warmRest, 1200);
    }

    /* ---------- description block ---------- */
    var textTimer = null;
    function cardCta(card) {
      var t = q('.sys-card__cta-text', card);
      return t ? t.textContent.replace(/\s*→.*$/, '').trim() : 'Open';
    }

    function writeDetail(card) {
      if (!dDesc) return;
      if (!card) {
        dDesc.textContent = SYS_GENERAL_DESC;
        if (dMeta) dMeta.textContent = '';
        if (dLink) dLink.hidden = true;
        return;
      }
      var id = card.getAttribute('data-sys') || '';
      var st = (card.getAttribute('data-status') || '').toUpperCase();
      var desc = q('.sys-card__desc', card);
      dDesc.textContent = desc ? desc.textContent : '';
      if (dMeta) dMeta.textContent = st ? id + ' · ' + st : id;
      if (dLink) {
        dLink.hidden = false;
        dLink.setAttribute('href', card.getAttribute('data-target') || '#contact');
        dLink.setAttribute('aria-label', cardCta(card) + ' — ' + (card.getAttribute('data-title') || ''));
      }
      if (dLinkText) dLinkText.textContent = cardCta(card);
    }

    function setDetail(card) {
      if (!detail) { writeDetail(card); return; }
      if (textTimer) clearTimeout(textTimer);
      var apply = function () {
        writeDetail(card);
        detail.classList.remove('is-out');
      };
      if (reduced) { apply(); return; }
      detail.classList.add('is-out');
      textTimer = setTimeout(apply, 190);
    }

    /* ---------- stage crossfade ---------- */
    var currentSlot = 'general';

    function showSlot(slot, card) {
      if (!slot) slot = 'general';
      if (slot !== currentSlot) {
        var incoming = imgs[slot];
        var outgoing = imgs[currentSlot];
        if (outgoing && outgoing !== incoming) outgoing.classList.remove('is-on');
        if (incoming) incoming.classList.add('is-on');
        currentSlot = slot;
      }
      stage.setAttribute('data-active', slot);
      stage.style.setProperty('--accent', SYS_ACCENT[slot] || '#4ea8ff');
    }

    /* ---------- active / dim ---------- */
    function activate(card) {
      cards.forEach(function (c) {
        var isOn = c === card;
        c.classList.toggle('svc-active', isOn);
        c.classList.toggle('svc-dim', !isOn);
      });
      list.classList.add('is-focused');
      showSlot(card.getAttribute('data-sys'), card);
      setDetail(card);
    }

    function clearActive(force) {
      cards.forEach(function (c) {
        c.classList.remove('svc-active', 'svc-dim');
      });
      list.classList.remove('is-focused');
      showSlot('general', null);
      if (force !== false) setDetail(null);
    }

    /* ---------- hover (with intent delay + grace) ---------- */
    var canHover = window.matchMedia ? window.matchMedia('(hover:hover)').matches : true;
    var hoverTimer = null;
    var graceTimer = null;

    function cancelTimers() {
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
      if (graceTimer) { clearTimeout(graceTimer); graceTimer = null; }
    }

    if (canHover) {
      on(hoverZone, 'pointerover', function (e) {
        var card = e.target.closest && e.target.closest('.sys-card');
        if (!card || !list.contains(card)) return;
        if (card.classList.contains('svc-active')) return;
        if (graceTimer) { clearTimeout(graceTimer); graceTimer = null; }
        if (hoverTimer) clearTimeout(hoverTimer);
        hoverTimer = setTimeout(function () {
          hoverTimer = null;
          activate(card);
        }, 50);
      });

      on(hoverZone, 'pointerleave', function () {
        cancelTimers();
        graceTimer = setTimeout(function () {
          graceTimer = null;
          clearActive();
        }, 250);
      });

      /* Scrolling under a still cursor: browsers fire no pointer events until
         the mouse physically moves, so the image would not follow the page.
         Remember the last pointer position and, on scroll, hit-test what is
         now under it and react exactly as a hover would. */
      var ptrX = 0, ptrY = 0, hasPtr = false, scrollRaf = 0;

      on(document, 'pointermove', function (e) {
        if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
        ptrX = e.clientX;
        ptrY = e.clientY;
        hasPtr = true;
      }, { passive: true });
      on(document.documentElement, 'mouseleave', function () { hasPtr = false; });

      function recheckUnderCursor() {
        scrollRaf = 0;
        if (!hasPtr) return;
        var r = stage.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) return;   /* section off screen */
        var el = document.elementFromPoint(ptrX, ptrY);
        var card = el && el.closest ? el.closest('.sys-card') : null;
        if (card && list.contains(card)) {
          if (graceTimer) { clearTimeout(graceTimer); graceTimer = null; }
          if (!card.classList.contains('svc-active') && !hoverTimer) {
            hoverTimer = setTimeout(function () {
              hoverTimer = null;
              activate(card);
            }, 50);
          }
        } else if (!(el && hoverZone.contains(el))) {
          /* the content scrolled away from the cursor: drop back to the overview */
          if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
          if (list.classList.contains('is-focused') && !graceTimer) {
            graceTimer = setTimeout(function () {
              graceTimer = null;
              clearActive();
            }, 250);
          }
        }
      }

      on(window, 'scroll', function () {
        if (!scrollRaf) scrollRaf = requestAnimationFrame(recheckUnderCursor);
      }, { passive: true });
    }

    /* ---------- keyboard: focus previews, arrows move ---------- */
    function btnOf(card) { return q('.sys-card__btn', card); }

    function focusIndex(i) {
      var n = cards.length;
      var idx = ((i % n) + n) % n;
      var b = btnOf(cards[idx]);
      if (b) b.focus();
    }

    cards.forEach(function (card, i) {
      var btn = btnOf(card);
      if (!btn) return;
      on(btn, 'focus', function () {
        cancelTimers();
        activate(card);
      });
      on(btn, 'blur', function () {
        setTimeout(function () {
          if (!list.contains(document.activeElement)) clearActive();
        }, 70);
      });
      on(btn, 'keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); focusIndex(i + 1); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); focusIndex(i - 1); }
        else if (e.key === 'Home') { e.preventDefault(); focusIndex(0); }
        else if (e.key === 'End') { e.preventDefault(); focusIndex(cards.length - 1); }
      });
    });

    /* ---------- dialog ---------- */
    var dlg = q('#sysDialog');
    var panel = q('#sysDialogPanel');
    var dId = q('#sysDialogId');
    var dStatus = q('#sysDialogStatus');
    var dTitle = q('#sysDialogTitle');
    var dSub = q('#sysDialogSub');
    var dDescEl = q('#sysDialogDesc');
    var dTags = q('#sysDialogTags');
    var dFlow = q('#sysDialogFlow');
    var dArt = q('#sysDialogArt');
    var dCta = q('#sysDialogCta');
    var dExtra = q('#sysDialogExtra');
    var activeCard = null;

    function lockScroll(isLocked) {
      if (isLocked) {
        document.documentElement.classList.add('is-locked');
        if (S && S.lenis) S.lenis.stop();
        else if (window.__lenis) window.__lenis.stop();
      } else {
        document.documentElement.classList.remove('is-locked');
        if (S && S.lenis) S.lenis.start();
        else if (window.__lenis) window.__lenis.start();
      }
    }

    function openSystem(card) {
      if (!card || !dlg) return;
      activeCard = card;
      var id = card.getAttribute('data-sys') || '';
      var title = card.getAttribute('data-title') || '';
      var statusTxt = card.getAttribute('data-status') || '';

      if (dId) dId.textContent = id;
      if (dTitle) dTitle.textContent = title;
      if (dStatus) {
        dStatus.className = 'status ' + sysStatusClass(statusTxt);
        dStatus.innerHTML = '<i></i>' + escSvg(statusTxt);
      }
      var sub = q('.sys-card__sub', card);
      if (dSub) dSub.textContent = sub ? sub.textContent : '';
      var desc = q('.sys-card__desc', card);
      if (dDescEl) dDescEl.textContent = desc ? desc.textContent : '';

      if (dTags) {
        dTags.innerHTML = '';
        qa('.tag', card).forEach(function (t) {
          var s = document.createElement('span');
          s.className = 'tag';
          s.textContent = t.textContent;
          dTags.appendChild(s);
        });
      }
      var flow = q('.sys-flow', card);
      if (dFlow) dFlow.textContent = flow ? flow.textContent : '';

      /* optional extra block (AI Assistants → Property Enquiry Automation) */
      if (dExtra) {
        var extra = q('[data-sys-extra]', card);
        dExtra.innerHTML = extra ? extra.innerHTML : '';
        if (extra) dExtra.removeAttribute('hidden');
        else dExtra.setAttribute('hidden', '');
      }

      /* art: reuse the same image slot as the stage; null-safe */
      if (dArt) {
        dArt.innerHTML = '';
        var img = document.createElement('img');
        img.src = sysSlotSrc(id);
        img.alt = SYS_ALT[id] || title;
        img.loading = 'eager';
        dArt.appendChild(img);
        warm(img);
      }

      var ctaText = q('.sys-card__cta-text', card);
      if (dCta) {
        dCta.href = card.getAttribute('data-target') || '#contact';
        dCta.textContent = (ctaText ? ctaText.textContent : 'Open') + ' →';
      }

      dlg.classList.add('is-open');
      dlg.removeAttribute('inert');
      dlg.setAttribute('aria-hidden', 'false');
      lockScroll(true);
      var btn = btnOf(card);
      if (btn) btn.setAttribute('aria-expanded', 'true');

      if (gsap && panel && !reduced) {
        gsap.fromTo(panel, { opacity: 0, y: 18, scale: 0.985 },
          { opacity: 1, y: 0, scale: 1, duration: 0.45, ease: 'power3.out' });
      }
      var closeBtn = q('[data-close-sys]', dlg);
      if (closeBtn) setTimeout(function () { closeBtn.focus({ preventScroll: true }); }, 60);
    }

    function closeSystem() {
      if (!dlg || !dlg.classList.contains('is-open')) return;
      var card = activeCard;
      dlg.classList.remove('is-open');
      dlg.setAttribute('aria-hidden', 'true');
      dlg.setAttribute('inert', '');
      lockScroll(false);
      activeCard = null;
      if (card) {
        var btn = btnOf(card);
        if (btn) {
          btn.setAttribute('aria-expanded', 'false');
          btn.focus({ preventScroll: true });
        }
      }
      if (!list.contains(document.activeElement)) clearActive();
    }

    qa('[data-open-sys]').forEach(function (btn) {
      on(btn, 'click', function (e) {
        var card = btn.closest('.sys-card');
        if (!card) return;
        /* touch: first tap previews, second tap opens */
        if (!canHover && !card.classList.contains('svc-active')) {
          e.preventDefault();
          cancelTimers();
          activate(card);
          return;
        }
        e.preventDefault();
        openSystem(card);
      });
    });

    /* "Run the Real Estate scenario" inside the dialog: close, switch the lab
       to scene D, and let the normal #lab anchor sweep do the scrolling */
    if (dExtra) on(dExtra, 'click', function (e) {
      var a = e.target.closest && e.target.closest('[data-sys-extra-run]');
      if (!a) return;
      closeSystem();
      try {
        document.dispatchEvent(new CustomEvent('specter:lab-scenario', { detail: a.getAttribute('data-sys-extra-run') }));
      } catch (err) { /* old browsers: the lab still opens on its current scene */ }
    });

    qa('[data-close-sys]').forEach(function (b) {
      on(b, 'click', function (e) { e.preventDefault(); closeSystem(); });
    });

    on(document, 'keydown', function (e) {
      if (!dlg || !dlg.classList.contains('is-open')) return;
      if (e.key === 'Escape') { e.preventDefault(); closeSystem(); return; }
      if (e.key === 'Tab' && panel) {
        var f = qa('a[href],button:not([disabled])', panel).filter(function (el) { return el.offsetParent !== null; });
        if (!f.length) return;
        var first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });

    /* ---------- touch / no-hover: tap outside returns to general ---------- */
    if (!canHover) {
      on(document, 'pointerdown', function (e) {
        if (dlg && dlg.classList.contains('is-open')) return;
        var inside = e.target.closest && e.target.closest('.svc-inner');
        if (!inside) {
          cancelTimers();
          clearActive();
        }
      });
    }

    /* ---------- reveal: rows rise in with a stagger, once ---------- */
    if (gsap && ST && !reduced) {
      gsap.fromTo(cards,
        { y: 34, opacity: 0 },
        {
          y: 0, opacity: 1, duration: 0.85, ease: 'power3.out', stagger: 0.06,
          scrollTrigger: { trigger: stage, start: 'top 72%', once: true }
        }
      );
      gsap.fromTo([q('.svc-eyebrow', stage), detail].filter(Boolean),
        { opacity: 0, y: 14 },
        { opacity: 1, y: 0, duration: 0.9, ease: 'power3.out', stagger: 0.08, delay: 0.15,
          scrollTrigger: { trigger: stage, start: 'top 68%', once: true } });
      ST.refresh();
    }

    clearActive(false);
  }

  /* ===================================================================== */
  /* LAB — analytics, guided demo, owner view, CTA                        */
  /* All in-memory. Nothing is sent, stored or queued.                    */
  /* ===================================================================== */

  /* ---------------- privacy-safe interaction counts ---------------- */
  window.__specterLabEvents = window.__specterLabEvents || [];

  function labTrack(name, props) {
    props = props || {};
    var payload = { event: name };
    Object.keys(props).forEach(function (k) { payload[k] = props[k]; });

    try {
      if (Array.isArray(window.dataLayer)) window.dataLayer.push(payload);
      else if (window.dataLayer && typeof window.dataLayer.push === 'function') window.dataLayer.push(payload);
    } catch (e) { /* a missing sink must never break the demo */ }

    try {
      if (typeof window.gtag === 'function') window.gtag('event', name, props);
    } catch (e2) { /* same */ }

    try {
      var ev = new CustomEvent('specter:lab', { detail: { name: name, props: props } });
      document.dispatchEvent(ev);
    } catch (e3) { /* CustomEvent is available everywhere this ships, but stay safe */ }

    window.__specterLabEvents.push(payload);
    if (window.__specterLabEvents.length > 200) window.__specterLabEvents.shift();
  }

  /* ===================================================================== */
  /* GUIDED DEMO — drives the real engine with ghost input                */
  /* ===================================================================== */
  function labGhostInit(ctx) {
    var section = ctx.section;
    var input = q('[data-chat-input]', section);
    var log = q('[data-chat-log]', section);
    var playBtn = q('[data-ghost-play]', section);
    var playLabel = q('[data-ghost-play-label]', section);
    var autoBox = q('[data-ghost-auto]', section);
    var statusEl = q('[data-ghost-status]', section);
    var phone = q('[data-phone]', section);

    var st = {
      playing: false,
      finished: false,
      ran: false,
      auto: true,
      autoRan: false,
      userTouched: false,
      injecting: false,
      steps: [],
      idx: 0,
      typingTimer: null,
      pending: [],
      seen: false
    };

    function setStatus(txt) { if (statusEl) statusEl.textContent = txt; }

    function paintPlay() {
      if (!playBtn || !playLabel) return;
      if (st.playing) {
        playLabel.textContent = 'Skip';
        playBtn.setAttribute('aria-label', 'Skip the guided demo');
        playBtn.classList.add('is-busy');
      } else if (st.finished) {
        playLabel.textContent = '↻ Replay';
        playBtn.setAttribute('aria-label', 'Replay the guided demo');
        playBtn.classList.remove('is-busy');
      } else {
        playLabel.textContent = '▶ Watch demo';
        playBtn.setAttribute('aria-label', 'Watch a guided demo of this scenario');
        playBtn.classList.remove('is-busy');
      }
    }

    /* ---- typing into the real input, character by character ---- */
    function typeInto(text, done) {
      if (!input) { done(); return; }
      input.value = '';
      var i = 0;
      var per = reduced ? 0 : 34;

      function step() {
        if (!st.playing) { input.value = ''; return; }
        i++;
        input.value = text.slice(0, i);
        if (i < text.length) {
          st.typingTimer = ctx.later(step, per);
        } else {
          st.typingTimer = ctx.later(function () {
            if (!st.playing) { input.value = ''; return; }
            var value = text;
            input.value = '';
            done(value);
          }, reduced ? 30 : 320);
        }
      }
      step();
    }

    /* ---- one step: type, send, wait for the engine ---- */
    function runStep() {
      if (!st.playing) return;
      if (st.idx >= st.steps.length) { finish(); return; }
      var step = st.steps[st.idx++];

      if (step.kind === 'chip') {
        st.typingTimer = ctx.later(function () {
          if (!st.playing) return;
          st.injecting = true;
          window.__specterLab.handle(step.value, { ghost: true });
          st.injecting = false;
          st.typingTimer = ctx.later(runStep, reduced ? 60 : 900);
        }, reduced ? 60 : 420);
        return;
      }

      typeInto(step.text, function (value) {
        if (!st.playing) return;
        st.injecting = true;
        window.__specterLab.handle(value, { ghost: true });
        st.injecting = false;
        st.typingTimer = ctx.later(runStep, reduced ? 80 : step.after);
      });
    }

    /* ---- scripts, generated from whatever preset is active ---- */
    function buildScript(scene) {
      var p = ctx.preset();
      var steps = [];

      if (scene === 'A') {
        var first = p.options[0];
        steps.push({ kind: 'text', text: 'How much is a ' + first.label.toLowerCase() + '?', after: 1250 });
        steps.push({ kind: 'text', text: 'What are your opening hours?', after: 1250 });
        steps.push({ kind: 'text', text: 'Thanks, that helps.', after: 900 });
      } else if (scene === 'B') {
        var opt = p.options[0];
        steps.push({ kind: 'text', text: opt.label, after: 1150 });
        steps.push({ kind: 'text', text: 'tomorrow', after: 1150 });
        steps.push({ kind: 'text', text: p.slots[1] || p.slots[0], after: 1150 });
        steps.push({ kind: 'text', text: 'Anita (demo)', after: 1200 });
      } else if (scene === 'D') {
        steps.push({ kind: 'text', text: 'Hi, is a 3 BHK available in Tower B?', after: 1400 });
        steps.push({ kind: 'text', text: '₹1.2 – 2 Cr', after: 1300 });
        steps.push({ kind: 'text', text: 'Sarjapur Road', after: 1400 });
        steps.push({ kind: 'text', text: 'Saturday morning', after: 1300 });
        steps.push({ kind: 'text', text: 'Anita (demo)', after: 1200 });
      } else {
        steps.push({ kind: 'text', text: 'Too much manual follow-up every week.', after: 1100 });
        steps.push({ kind: 'chip', value: '__multi:Website', after: 800 });
        steps.push({ kind: 'chip', value: '__multi:AI assistant', after: 800 });
        steps.push({ kind: 'chip', value: '__multi:done', after: 1100 });
        steps.push({ kind: 'text', text: 'This month', after: 1200 });
      }
      return steps;
    }

    /* ---- start / stop ---- */
    function clearGhostTimers() {
      if (st.typingTimer) {
        clearTimeout(st.typingTimer);
        var i = ctx.timers().indexOf(st.typingTimer);
        if (i > -1) ctx.timers().splice(i, 1);
        st.typingTimer = null;
      }
    }

    function start(auto) {
      if (st.playing) return;
      st.playing = true;
      st.finished = false;
      st.idx = 0;
      st.injecting = false;
      st.ran = true;
      if (auto) st.autoRan = true;

      if (input) input.value = '';
      if (log) log.setAttribute('aria-live', 'off');
      if (phone) phone.classList.add('is-ghost');

      st.steps = buildScript(ctx.scene());
      paintPlay();
      setStatus('Demo playing');
      labTrack('lab_ghost_play', { scene: ctx.scene(), auto: !!auto });
      ctx.bus.emit('ghost_start', { scene: ctx.scene(), auto: !!auto });

      ctx.later(runStep, reduced ? 60 : 500);
    }

    function finish() {
      if (!st.playing) return;
      st.playing = false;
      st.finished = true;
      clearGhostTimers();
      if (log) log.removeAttribute('aria-live');
      if (phone) phone.classList.remove('is-ghost');
      if (input) {
        input.value = '';
        input.placeholder = 'Now try your own…';
      }
      paintPlay();
      setStatus('Demo finished — your turn');
      labTrack('lab_ghost_end', { scene: ctx.scene(), auto: st.autoRan });
      ctx.bus.emit('ghost_end', { scene: ctx.scene(), auto: st.autoRan });
      ctx.markComplete();
    }

    function stop(reason) {
      var was = st.playing;
      st.playing = false;
      clearGhostTimers();
      if (input) { input.value = ''; input.placeholder = 'Type a message…'; }
      if (log) log.removeAttribute('aria-live');
      if (phone) phone.classList.remove('is-ghost');
      paintPlay();
      if (was) {
        ctx.bus.emit('ghost_skip', { scene: ctx.scene(), reason: reason || 'manual' });
      }
      if (reason === 'user') setStatus('');
    }

    function replay() {
      ctx.setScene(ctx.scene(), true);
      st.finished = false;
      ctx.later(function () { start(false); }, reduced ? 80 : 700);
    }

    /* ---- controls ---- */
    if (playBtn) {
      on(playBtn, 'click', function () {
        st.userTouched = true;
        if (st.playing) {
          labTrack('lab_ghost_skip', { scene: ctx.scene(), auto: false });
          stop('manual');
          setStatus('Demo skipped — your turn');
        } else if (st.finished) {
          replay();
        } else {
          start(false);
        }
      });
    }

    if (autoBox) {
      on(autoBox, 'change', function () {
        st.auto = !!autoBox.checked;
        if (!st.auto) {
          setStatus('Auto-play off');
        } else {
          setStatus('');
          maybeAuto();
        }
      });
    }

    /* ---- cancelling on any real interaction ---- */
    var INTERACTIVE = 'button, a, input, summary, [role="tab"]';
    function userActed(e) {
      if (!(e.target instanceof Element)) return;
      if (e.target.closest('[data-ghost-play], [data-ghost-auto]')) return;
      st.userTouched = true;
      if (st.playing && !st.injecting) stop('user');
    }
    on(section, 'click', userActed, true);
    on(section, 'keydown', function (e) {
      st.userTouched = true;
      if (st.playing && !st.injecting) stop('user');
    }, true);

    /* ---- auto-play, once per page load ---- */
    function eligible() {
      if (reduced) return false;
      if (!st.auto) return false;
      if (st.ran || st.autoRan || st.playing) return false;
      if (st.userTouched) return false;
      if (document.visibilityState === 'hidden') return false;
      var c = navigator.connection;
      if (c && c.saveData) return false;
      return true;
    }

    function maybeAuto() {
      if (!eligible() || !st.seen) return;
      start(true);
    }

    if ('IntersectionObserver' in window && phone) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting && entry.intersectionRatio >= 0.6) {
            st.seen = true;
            maybeAuto();
          } else if (!entry.isIntersecting && st.playing) {
            stop('viewport');
            ctx.setScene(ctx.scene(), false);
            if (log) log.innerHTML = '';
            st.finished = false;
            st.ran = false;
            paintPlay();
            setStatus('');
          }
        });
      }, { threshold: [0, 0.6, 0.9] });
      io.observe(phone);
      cleanups.push(function () { io.disconnect(); });
    }

    ctx.bus.on('scene', function () {
      if (st.playing && !st.injecting) stop('scene');
    });

    on(document, 'visibilitychange', function () {
      if (document.visibilityState === 'hidden' && st.playing) stop('hidden');
      else maybeAuto();
    });

    /* leaving mid-demo resets the demo without touching the scene */
    window.__specterLab.ghost = {
      play: function () { st.userTouched = true; start(false); },
      stop: function () { stop('manual'); },
      replay: function () { replay(); },
      isPlaying: function () { return st.playing; }
    };

    paintPlay();
    setStatus('');

    return st;
  }
  /* ===================================================================== */
  /* PROPERTY ENQUIRY AUTOMATION — the seven-step pipeline under the lab   */
  /* Lights up from the scene D bus events; its buttons start scene D.    */
  /* ===================================================================== */
  function labPropInit(ctx) {
    var root = q('[data-lab-prop]');
    if (!root) return null;
    var items = qa('[data-lab-prop-step]', root);
    var statusEl = q('[data-lab-prop-status]', root);
    var stage = -1;

    function paintSteps() {
      items.forEach(function (li, i) {
        li.classList.toggle('is-done', i < stage || (stage === items.length - 1 && i === stage));
        li.classList.toggle('is-on', i === stage + 1 && stage < items.length - 1 && ctx.scene() === 'D' && stage >= 0);
      });
      if (statusEl) {
        statusEl.textContent = ctx.scene() !== 'D' ? 'Run the Real Estate scenario to watch each step light up.'
          : stage < 0 ? 'Waiting for the first enquiry in the phone above.'
          : stage >= items.length - 1 ? 'Done: the lead is with a sales agent, with nothing asked twice.'
          : 'Step ' + (stage + 1) + ' of ' + items.length + ' complete.';
      }
    }

    function focusPhone() {
      var phone = q('#labPhone');
      if (!phone) return;
      var r = phone.getBoundingClientRect();
      if (r.top >= 0 && r.bottom <= window.innerHeight) return;
      var lenis = window.SPECTER && window.SPECTER.lenis;
      var y = r.top + (window.pageYOffset || 0) - Math.max(80, (window.innerHeight - r.height) / 2);
      if (lenis && lenis.scrollTo) lenis.scrollTo(y, { duration: reduced ? 0 : 1 });
      else window.scrollTo(0, y);
    }

    qa('[data-lab-prop-run]', root).forEach(function (b) {
      on(b, 'click', function () {
        var watch = b.getAttribute('data-lab-prop-run') === 'watch';
        ctx.setScene('D', true);
        focusPhone();
        labTrack('lab_property_run', { watch: watch });
        if (watch && window.__specterLab && window.__specterLab.ghost) {
          ctx.later(function () { window.__specterLab.ghost.play(); }, reduced ? 120 : 900);
        }
      });
    });

    ctx.bus.on('scene', function (e) { stage = -1; paintSteps(); });
    ctx.bus.on('reset', function () { stage = -1; paintSteps(); });
    ctx.bus.on('prop', function (e) {
      stage = typeof e.stage === 'number' ? e.stage : -1;
      paintSteps();
    });
    paintSteps();
    return root;
  }

  /* ===================================================================== */
  /* OWNER VIEW — a small back office driven only by labBus               */
  /* ===================================================================== */
  function labOwnerInit(ctx) {
    var root = q('[data-lab-owner]');
    if (!root) return null;

    var main = q('[data-own-main]', root);
    var needsWrap = q('[data-own-needs]', root);
    var needsList = q('[data-own-needs-list]', root);
    var autoNum = q('[data-own-auto]', root);
    var handNum = q('[data-own-hand]', root);
    var liveEl = q('[data-own-live]', root);

    var o = {
      auto: 0,
      hand: 0,
      lastQuestion: '',
      scene: 'A',
      threads: [],
      needs: [],
      bookings: [],
      lead: { manual: '', picked: [], timeline: '', qualified: false },
      prop: null,
      preBook: null
    };

    function node(tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }
    function bump(el, n) {
      if (!el) return;
      el.textContent = String(n);
      var m = el.parentNode;
      if (!m) return;
      m.classList.remove('is-bump');
      void m.offsetWidth;
      m.classList.add('is-bump');
    }
    function paintCounts() {
      bump(autoNum, o.auto);
      bump(handNum, o.hand);
    }

    /* ---------------- scene A ---------------- */
    function paintA() {
      if (!main) return;
      main.innerHTML = '';
      if (!o.threads.length) {
        main.appendChild(node('p', 'lab-empty', 'The back office fills in as the demo runs.'));
        return;
      }
      o.threads.slice().reverse().forEach(function (t) {
        var row = node('div', 'lab-own__row' + (t.handover ? ' lab-own__row--warn' : ''));
        row.appendChild(node('span', 'lab-own__av', 'LD'));
        var b = node('div', 'lab-own__b');
        var top = node('div', 'lab-own__top');
        top.appendChild(node('strong', null, 'You (demo)'));
        top.appendChild(node('time', null, t.time || ''));
        b.appendChild(top);
        b.appendChild(node('div', 'lab-own__snip', t.preview || '—'));
        var tags = node('div', 'lab-own__tags');
        tags.appendChild(node('span', 'lab-own__tag', t.intent || 'No match'));
        tags.appendChild(node('span', 'lab-own__tag ' + (t.handover ? 'is-warn' : 'is-auto'),
          t.handover ? 'Needs a person' : 'Answered automatically'));
        b.appendChild(tags);
        row.appendChild(b);
        main.appendChild(row);
      });
    }

    /* ---------------- scene B ---------------- */
    function dayLabel(d) {
      var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      return days[d.getDay()];
    }
    function iso(d) {
      var m = d.getMonth() + 1, dd = d.getDate();
      return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
    }
    function openDays(n) {
      var out = [], skip = ctx.preset().closedDay, d = new Date();
      for (var i = 0; i < 24 && out.length < n; i++) {
        var day = new Date(d.getTime() + i * 86400000);
        if (day.getDay() === skip && i > 0) continue;
        out.push(day);
      }
      return out;
    }

    /* two or three stable fictional bookings per week */
    var demoSeed = [
      { day: 0, slot: 1, who: 'Ravi' },
      { day: 0, slot: 4, who: 'Meera' },
      { day: 2, slot: 2, who: 'Sanjay' },
      { day: 3, slot: 0, who: 'Priya' }
    ];

    function seedFor(days) {
      var out = [];
      demoSeed.forEach(function (s) {
        if (s.day < days.length) out.push({ iso: iso(days[s.day]), slot: days[s.day] && ctx.preset().slots[s.slot], who: s.who });
      });
      return out;
    }

    function paintB() {
      if (!main) return;
      main.innerHTML = '';
      var p = ctx.preset();
      var days = openDays(5);
      var seeded = o.seeded || (o.seeded = seedFor(days));
      var activeIso = o.activeDay || iso(days[0]);

      var week = node('div', 'lab-own__week');
      days.forEach(function (d) {
        var cell = node('div', 'lab-own__day' + (iso(d) === activeIso ? ' is-on' : ''));
        cell.appendChild(node('b', null, dayLabel(d)));
        cell.appendChild(node('span', null, String(d.getDate())));
        week.appendChild(cell);
      });
      main.appendChild(week);

      var grid = node('div', 'lab-own__slots');
      var taken = {};
      seeded.forEach(function (s) { if (s.iso === activeIso) taken[s.slot] = s.who; });
      o.bookings.forEach(function (bk) { if (bk.dayISO === activeIso) taken[bk.time] = bk.name; });

      var hint = o.hint || {};
      p.slots.forEach(function (slot) {
        var booked = taken[slot];
        var isHint = !booked && hint.slot === slot && (!hint.iso || hint.iso === activeIso);
        var cell = node('div', 'lab-own__slot' + (booked ? ' is-booked' : '') + (isHint ? ' is-hint' : ''));
        cell.textContent = slot;
        cell.title = booked ? (booked + ' · demo') : (isHint ? 'Being picked now' : 'Open');
        if (o.popSlot === slot) cell.classList.add('is-pop');
        grid.appendChild(cell);
      });
      main.appendChild(grid);
      main.appendChild(node('p', 'lab-own__sub', 'Demo calendar · ' + days.length + ' open days · nothing real'));

      if (o.bookings.length) {
        var sub = node('p', 'lab-own__sub', 'Appointments');
        main.appendChild(sub);
        o.bookings.slice().reverse().forEach(function (bk) {
          var row = node('div', 'lab-own__row');
          row.appendChild(node('span', 'lab-own__av', 'YD'));
          var b = node('div', 'lab-own__b');
          var top = node('div', 'lab-own__top');
          top.appendChild(node('strong', null, 'You (demo)'));
          top.appendChild(node('time', null, 'confirmed'));
          b.appendChild(top);
          b.appendChild(node('div', 'lab-own__snip', bk.service + ' · ' + bk.dayLabel + ' · ' + bk.time));
          var tags = node('div', 'lab-own__tags');
          tags.appendChild(node('span', 'lab-own__tag is-auto', 'Confirmed'));
          b.appendChild(tags);
          row.appendChild(b);
          main.appendChild(row);
        });
        main.appendChild(node('div', 'lab-own__mini', 'WhatsApp reminder · 24 h before · scheduled (simulated)'));
        main.appendChild(node('div', 'lab-own__mini', 'Calendar updated ✓ (simulated)'));
      }
      o.popSlot = null;
    }

    /* ---------------- scene C ---------------- */
    function paintC() {
      if (!main) return;
      main.innerHTML = '';
      var lead = o.lead;
      var card = node('div', 'lab-own__lead');
      var head = node('div', 'lab-own__lead-h');
      head.appendChild(node('strong', null, 'New lead'));
      head.appendChild(node('span', 'lab-own__tag ' + (lead.qualified ? 'is-auto' : ''), lead.qualified ? 'Qualified' : 'New'));
      card.appendChild(head);

      function field(label, value) {
        var row = node('div', 'lab-own__field' + (value ? ' is-set' : ''));
        row.appendChild(node('span', null, label));
        row.appendChild(node('b', null, value || '—'));
        card.appendChild(row);
      }
      field('Still manual', lead.picked.length ? lead.picked.join(', ') : (lead.manual || ''));
      field('Timeline', lead.timeline);
      card.appendChild(node('div', 'lab-own__mini',
        'Suggested next step: reply on WhatsApp within 1 hour. This is an example, not a rule.'));
      main.appendChild(card);
    }

    /* ---------------- scene D ---------------- */
    function paintD() {
      if (!main) return;
      main.innerHTML = '';
      var p = o.prop || { stage: -1, lead: {} };
      var L = p.lead || {};
      var card = node('div', 'lab-own__lead');
      var head = node('div', 'lab-own__lead-h');
      head.appendChild(node('strong', null, p.stage < 0 ? 'Waiting for an enquiry' : 'Property lead · website chat'));
      var tag = L.agent ? 'With sales' : L.score ? L.score : p.stage >= 0 ? 'New' : 'Idle';
      head.appendChild(node('span', 'lab-own__tag ' + (L.score === 'Hot' || L.agent ? 'is-auto' : ''), tag));
      card.appendChild(head);
      function field(label, value) {
        var row = node('div', 'lab-own__field' + (value ? ' is-set' : ''));
        row.appendChild(node('span', null, label));
        row.appendChild(node('b', null, value || '—'));
        card.appendChild(row);
      }
      field('Budget', L.budget);
      field('Location', L.place);
      field('Configuration', L.bhk);
      field('Shortlist', L.shortlist);
      field('Site visit', L.visit ? L.visit + (L.name ? ' · ' + L.name : '') : '');
      field('Sent', L.docs ? 'Brochure, floor plan, location pin' : '');
      field('Follow-ups', L.followups ? 'T-1 day reminder, T-2 h pin, post-visit check-in' : '');
      field('Owner', L.agent ? 'Sales agent (assigned)' : p.stage >= 0 ? 'Assistant' : '');
      main.appendChild(card);
      main.appendChild(node('div', 'lab-own__mini', 'CRM record updated at every step (simulated). Placeholder project and units.'));
    }

    function paint() {
      var scene = o.scene;
      if (scene === 'A') paintA();
      else if (scene === 'B') paintB();
      else if (scene === 'C') paintC();
      else paintD();
      if (liveEl) {
        liveEl.textContent = scene === 'A' ? 'Watching the inbox'
          : scene === 'B' ? 'Watching the calendar'
          : scene === 'C' ? 'Watching the leads'
          : 'Watching the property desk';
      }
      paintNeeds();
      paintCounts();
    }

    function paintNeeds() {
      if (!needsWrap || !needsList) return;
      if (!o.needs.length) {
        needsWrap.setAttribute('hidden', '');
        needsList.innerHTML = '';
        return;
      }
      needsWrap.removeAttribute('hidden');
      needsList.innerHTML = '';
      o.needs.slice().reverse().slice(0, 4).forEach(function (n) {
        needsList.appendChild(node('div', 'lab-own__mini', n));
      });
    }

    function clear() {
      o.auto = 0;
      o.hand = 0;
      o.threads = [];
      o.needs = [];
      o.bookings = [];
      o.lead = { manual: '', picked: [], timeline: '', qualified: false };
      o.prop = null;
      o.hint = null;
      o.activeDay = null;
      o.popSlot = null;
      o.lastQuestion = '';
      paint();
    }

    /* ---------------- bus wiring ---------------- */
    ctx.bus.on('scene', function (e) {
      o.scene = e.scene;
      if (e.scene === 'A') { o.threads = []; }
      if (e.scene === 'B') { o.bookings = []; o.hint = null; o.seeded = null; o.activeDay = null; }
      if (e.scene === 'C') { o.lead = { manual: '', picked: [], timeline: '', qualified: false }; }
      if (e.scene === 'D') { o.prop = null; }
      paint();
    });

    ctx.bus.on('business', function () {
      o.threads = []; o.needs = []; o.bookings = []; o.seeded = null;
      o.lead = { manual: '', picked: [], timeline: '', qualified: false };
      o.auto = 0; o.hand = 0;
      paint();
    });

    ctx.bus.on('user', function (e) {
      o.lastQuestion = e.text || '';
      if (o.scene === 'C' && o.lead && !o.lead.manual) {
        var t = (e.text || '').trim();
        if (t && t.indexOf('__') !== 0) o.lead.manual = t.slice(0, 90);
        paintC();
      }
    });

    ctx.bus.on('reply', function (e) {
      if (e.handover) {
        o.hand++;
        if (o.scene === 'D') {
          var pl = (o.prop && o.prop.lead) || {};
          o.needs.push('Property lead → sales agent' + (pl.bhk ? ' · ' + pl.bhk : '') + (pl.visit ? ' · visit ' + pl.visit : ''));
        } else
        o.needs.push(o.lastQuestion ? '“' + o.lastQuestion.slice(0, 70) + '”' : 'Conversation flagged');
      } else {
        o.auto++;
      }
      if (o.scene === 'A') {
        o.threads.push({
          preview: String(e.html || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 88),
          intent: e.intent || 'No match',
          handover: !!e.handover,
          time: new Date().toTimeString().slice(0, 5)
        });
      }
      paint();
    });

    ctx.bus.on('booking', function (bk) {
      var lbl = '';
      try {
        var d = new Date(bk.dayISO + 'T00:00:00');
        lbl = dayLabel(d) + ' ' + d.getDate();
      } catch (err) { lbl = bk.dayISO; }
      o.bookings.push({ service: bk.service, dayISO: bk.dayISO, time: bk.time, name: bk.name, dayLabel: lbl });
      o.hint = null;
      o.popSlot = bk.time;
      o.activeDay = bk.dayISO;
      paint();
    });

    ctx.bus.on('booking_cancelled', function () {
      o.bookings = [];
      o.hint = null;
      o.popSlot = null;
      paint();
    });

    ctx.bus.on('lead', function (e) {
      o.lead.manual = e.manual || o.lead.manual;
      o.lead.picked = e.picked || [];
      o.lead.timeline = e.timeline || '';
      paintC();
    });

    ctx.bus.on('summary_ready', function () {
      if (o.scene === 'D') return;
      o.lead.qualified = true;
      paintC();
    });

    ctx.bus.on('prop', function (e) {
      o.prop = e;
      if (o.scene === 'D') paintD();
    });

    ctx.bus.on('reset', function () { clear(); });

    /* mirror the visitor's in-progress picks onto the calendar */
    var poll = setInterval(function () {
      if (o.scene !== 'B') return;
      var s = window.__specterLab && window.__specterLab.getState ? window.__specterLab.getState() : null;
      if (!s) return;
      var c = s.ctx || {};
      var h = null;
      if (c.stage === 'time' && c.day) h = { iso: c.day };
      else if (c.stage === 'name' && c.day) h = { iso: c.day, slot: c.time };
      if (h && (h.iso !== (o.hint && o.hint.iso) || h.slot !== (o.hint && o.hint.slot))) {
        o.hint = h;
        o.activeDay = h.iso;
        paintB();
      }
      if (c.stage === 'day' && o.hint) { o.hint = null; paintB(); }
    }, 700);
    cleanups.push(function () { clearInterval(poll); });

    paint();
    return o;
  }
  /* ===================================================================== */
  /* CTA — honest next step, plus all interaction counts                  */
  /* ===================================================================== */
  function labCtaInit(ctx) {
    var block = q('[data-lab-cta]');
    if (!block) return null;

    var wa = q('[data-cta-wa]', block);
    var mini = q('[data-cta-mini]', block);
    var method = q('[data-cta-method]', block);
    var start = q('[data-cta-start]', block);

    var s = {
      repliesA: 0,
      shown: false,
      viewed: false,
      messages: 0
    };

    function waHref() {
      var type = ctx.type();
      var name = ctx.name();
      var scene = ctx.scene();
      var label = ctx.preset().label;
      var tried = scene === 'A' ? 'the FAQ assistant'
        : scene === 'B' ? 'the booking assistant'
        : scene === 'C' ? 'the sales assistant'
        : 'the real estate enquiry assistant';
      var pre = 'Hi Specter Automations, I tried ' + tried + ' in your Product Lab';
      if (name && name !== ctx.preset().name) pre += ' with my business name, ' + name;
      pre += ' (a ' + label.toLowerCase() + '). I would like to talk about something similar.';
      return 'https://wa.me/' + ctx.wa + '?text=' + encodeURIComponent(pre);
    }

    function paintWa() {
      var href = waHref();
      if (wa) wa.href = href;
      if (mini) mini.href = href;
    }

    function show() {
      if (s.shown) return;
      s.shown = true;
      paintWa();
      block.classList.add('is-on');
    }

    function scrollTo(sel) {
      var target = q(sel);
      if (!target) return;
      var lenis = window.SPECTER && window.SPECTER.lenis;
      if (lenis && typeof lenis.scrollTo === 'function') {
        try { lenis.scrollTo(target, { offset: -20 }); return; } catch (e) { /* fall through */ }
      }
      try { target.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' }); }
      catch (e2) { target.scrollIntoView(); }
    }

    if (wa) on(wa, 'click', function () {
      labTrack('lab_cta_click', { which: 'whatsapp', scene: ctx.scene() });
    });
    if (mini) on(mini, 'click', function () {
      labTrack('lab_cta_click', { which: 'mini', scene: ctx.scene() });
    });
    if (method) on(method, 'click', function (e) {
      e.preventDefault();
      labTrack('lab_cta_click', { which: 'method', scene: ctx.scene() });
      scrollTo('#method');
    });
    if (start) on(start, 'click', function (e) {
      e.preventDefault();
      labTrack('lab_cta_click', { which: 'start', scene: ctx.scene() });
      scrollTo('#contact');
    });

    /* ---- completion triggers ---- */
    ctx.bus.on('scene', function (e) {
      labTrack('lab_scenario_start', { scene: e.scene });
      paintWa();
    });

    ctx.bus.on('business', function (e) {
      /* type only — never the visitor's name */
      labTrack('lab_business_set', { type: e.type });
      paintWa();
    });

    ctx.bus.on('user', function () {
      s.messages++;
      labTrack('lab_message_sent', { scene: ctx.scene(), n: s.messages });
    });

    ctx.bus.on('reply', function (e) {
      if (e.handover) labTrack('lab_handover', { scene: ctx.scene() });
      if (ctx.scene() === 'A') {
        s.repliesA++;
        if (s.repliesA >= 3) show();
        if (/booking/i.test(e.intent || '')) show();
      }
      if (ctx.scene() === 'C' && /summary/i.test(e.intent || '')) show();
      if (ctx.scene() === 'D' && /site visit booked|handed/i.test(e.intent || '')) show();
      paintWa();
    });

    ctx.bus.on('booking', function () {
      labTrack('lab_booking_completed', { scene: 'B' });
      show();
    });

    ctx.bus.on('summary_ready', function (e) {
      labTrack('lab_summary_ready', { scene: (e && e.scene) || 'C' });
      show();
    });

    ctx.bus.on('ghost_end', function (e) {
      labTrack('lab_ghost_end', { scene: e.scene, auto: !!e.auto });
    });

    ctx.bus.on('reset', function () {
      s.repliesA = 0;
      paintWa();
    });

    /* ---- section view, once ---- */
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (s.viewed) return;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.4) {
            s.viewed = true;
            labTrack('lab_view', {});
            io.disconnect();
          }
        });
      }, { threshold: [0, 0.4, 0.7] });
      io.observe(ctx.section);
      cleanups.push(function () { io.disconnect(); });
    }

    paintWa();
    return s;
  }
  /* ===================================================================== */
  /* PRODUCT LAB                                                          */
  /*                                                                      */
  /* A scripted demo, entirely in-browser. Every reply is generated from   */
  /* a small keyword rule engine and a per-business preset. Nothing is     */
  /* sent, stored or booked.                                              */
  /* ===================================================================== */

  /* The visitor-facing Specter number. Used ONLY for the Scenario C
     handoff link and the Part 2 call to action. It must never be printed
     as the demo business's own number. */
  var SPECTER_WA = '919513578910';

  /* Clearly fictional, not dialable, not a link. */
  var DEMO_PHONE = '+91 00000 00000 · demo number';

  /* --------------------------------------------------------------------- */
  /* PRESETS — one entry per business type. Nothing about a specific        */
  /* business is hard-coded in the engine; it is all read from here.        */
  /* --------------------------------------------------------------------- */
  var PRESETS = {
    dental: {
      label: 'Dental clinic',
      name: 'Lumen Dental',
      noun: 'appointment',
      optionLabel: 'Which service?',
      greeting: 'Hi, this is {name}. I can help with timings, treatments, prices and {noun}s. What do you need today?',
      options: [
        { key: 'check-up', label: 'Check-up', price: 600, dur: '30 min exam, X-ray if needed', words: ['checkup', 'check up', 'exam'] },
        { key: 'cleaning', label: 'Cleaning', price: 1200, dur: '45 min', words: ['clean', 'scaling', 'polish'] },
        { key: 'whitening', label: 'Whitening', price: 6500, dur: '60 min', words: ['white', 'bleach'] },
        { key: 'braces', label: 'Braces & aligners', price: 45000, from: true, dur: 'consultation first', words: ['brace', 'aligner', 'invisalign'] },
        { key: 'root canal', label: 'Root canal', price: 5500, dur: 'per tooth, 60 min', words: ['canal', 'root'] },
        { key: 'implants', label: 'Implants', price: 28000, dur: 'consultation first', words: ['implant'] }
      ],
      slots: ['9:30 am', '10:30 am', '11:30 am', '2:00 pm', '3:30 pm', '5:00 pm', '6:30 pm'],
      hours: 'Monday to Saturday, 9:00 am – 7:00 pm. The desk closes for lunch between 1:00 and 2:00 pm. Closed Sundays.',
      closedDay: 0,
      address: '2nd floor, Lumen Court, 12th Main, Indiranagar, Bengaluru. (fictional)',
      parking: 'Free basement parking for cars, with two-wheeler parking at the front.',
      payment: 'UPI, cards and cash. EMI is available above ₹10,000, and we help with insurance paperwork.',
      urgent: {
        words: ['emergency', 'urgent', 'bleeding', 'severe pain', 'pain now', 'swelling', 'knocked out', 'accident', 'broken tooth', 'abscess'],
        reply: 'If this is a dental emergency, please stop messaging and call the clinic directly so a person can respond right away. {phone} is the demo number only. In a live system this would dial the clinic.'
      },
      bookish: ['book', 'appointment', 'appoint', 'schedule', 'slot', 'visit', 'come in']
    },

    salon: {
      label: 'Salon',
      name: 'Aster Hair Studio',
      noun: 'booking',
      optionLabel: 'Which treatment?',
      greeting: 'Hi, this is {name}. I can help with services, prices, timings and {noun}s. What are you after?',
      options: [
        { key: 'cut', label: 'Haircut', price: 800, dur: '45 min', words: ['cut', 'trim', 'haircut'] },
        { key: 'colour', label: 'Colour', price: 3200, from: true, dur: '90 min, patch test first', words: ['colour', 'color', 'dye', 'highlights'] },
        { key: 'facial', label: 'Facial', price: 1500, dur: '60 min', words: ['facial', 'clean up', 'cleanup'] },
        { key: 'bridal', label: 'Bridal styling', price: 12000, from: true, dur: 'consultation first', words: ['bridal', 'wedding'] },
        { key: 'beard', label: 'Beard trim', price: 400, dur: '20 min', words: ['beard', 'shave'] }
      ],
      slots: ['10:00 am', '11:30 am', '1:00 pm', '2:30 pm', '4:00 pm', '5:30 pm', '7:00 pm'],
      hours: 'Tuesday to Sunday, 10:00 am – 8:00 pm. Closed Mondays.',
      closedDay: 1,
      address: 'First floor, 7th Cross, Koramangala 4th Block, Bengaluru. (fictional)',
      parking: 'Street parking outside, free after 6 pm.',
      payment: 'UPI, cards and cash. Packages can be paid in two instalments.',
      urgent: {
        words: ['burn', 'allergic', 'reaction', 'urgent', 'emergency', 'swelling', 'rash'],
        reply: 'That needs a person, not a script. Please call the studio directly and describe what happened. {phone} is the demo number only.'
      },
      bookish: ['book', 'booking', 'appointment', 'slot', 'reserve', 'come in']
    },

    restaurant: {
      label: 'Restaurant',
      name: 'Marigold Kitchen',
      noun: 'table',
      optionLabel: 'Which table size?',
      greeting: 'Hi, this is {name}. I can help with the menu, timings, prices and {noun} bookings. What would you like to know?',
      options: [
        { key: 'table2', label: 'Table for 2', price: 0, free: true, dur: '90 min seating', words: ['two', '2 people', 'for 2', 'couple'] },
        { key: 'table4', label: 'Table for 4', price: 0, free: true, dur: '90 min seating', words: ['four', '4 people', 'for 4'] },
        { key: 'table6', label: 'Table for 6', price: 0, free: true, dur: '2 hour seating', words: ['six', '6 people', 'for 6'] },
        { key: 'large', label: 'Large group (8+)', price: 0, free: true, dur: 'set menu only', words: ['eight', '8 people', 'group', 'party', 'birthday'] },
        { key: 'private', label: 'Private dining room', price: 5000, from: true, dur: 'minimum spend', words: ['private', 'cabin', 'room'] }
      ],
      slots: ['12:30 pm', '1:30 pm', '7:00 pm', '8:00 pm', '9:00 pm'],
      hours: 'Every day, 12:00 noon – 3:30 pm and 7:00 pm – 11:00 pm. Kitchen closes 30 minutes before.',
      closedDay: -1,
      address: 'Ground floor, 18 Residency Road, Bengaluru. (fictional)',
      parking: 'Valet parking from 7 pm, otherwise paid street parking.',
      payment: 'UPI, cards and cash. No service charge added.',
      urgent: {
        words: ['food poisoning', 'sick', 'allergic', 'reaction', 'urgent', 'complaint', 'hygiene', 'hair in'],
        reply: 'I am sorry. That needs the manager, so please call the restaurant directly. {phone} is the demo number only, so in a live system this would reach the duty manager.'
      },
      bookish: ['book', 'table', 'reserve', 'reservation', 'seat', 'dinner', 'lunch']
    },

    coaching: {
      label: 'Coaching centre',
      name: 'Northline Academy',
      noun: 'class',
      optionLabel: 'Which class?',
      greeting: 'Hi, this is {name}. I can help with batches, fees, timings and {noun} bookings. What are you looking for?',
      options: [
        { key: 'foundation', label: 'Foundation batch', price: 18000, dur: 'per term', words: ['foundation', 'class 8', 'class 9', 'class 10'] },
        { key: 'senior', label: 'Senior secondary', price: 24000, dur: 'per term', words: ['senior', 'class 11', 'class 12', 'puc'] },
        { key: 'neet', label: 'NEET coaching', price: 42000, from: true, dur: 'full year', words: ['neet', 'medical'] },
        { key: 'jee', label: 'JEE coaching', price: 46000, from: true, dur: 'full year', words: ['jee', 'engineering', 'iit'] },
        { key: 'trial', label: 'Trial class', price: 0, free: true, dur: 'one session', words: ['trial', 'demo class', 'sample'] }
      ],
      slots: ['7:00 am', '9:00 am', '11:00 am', '4:00 pm', '5:30 pm', '7:00 pm'],
      hours: 'Monday to Saturday, 7:00 am – 8:00 pm. Closed Sundays.',
      closedDay: 0,
      address: '3rd floor, 22 Jayanagar 4th Block, Bengaluru. (fictional)',
      parking: 'Two-wheeler parking in the building basement. Cars park on the road.',
      payment: 'UPI, cards and bank transfer. Term fees can be split into two payments.',
      urgent: {
        words: ['urgent', 'complaint', 'refund', 'harassment', 'fee dispute', 'fees problem', 'manager'],
        reply: 'That needs the admin team rather than a script. Please call the centre directly. {phone} is the demo number only.'
      },
      bookish: ['book', 'class', 'batch', 'enrol', 'enroll', 'admission', 'join', 'seat']
    },

    retail: {
      label: 'Retail shop',
      name: 'Tandem Supply Co.',
      noun: 'store visit',
      optionLabel: 'What are you looking for?',
      greeting: 'Hi, this is {name}. I can help with stock, prices, timings and {noun}s. What are you looking for?',
      options: [
        { key: 'pickup', label: 'Store pickup', price: 0, free: true, dur: 'hold for 24 hours', words: ['pickup', 'pick up', 'collect', 'hold'] },
        { key: 'delivery', label: 'Home delivery', price: 150, dur: 'same day in city', words: ['delivery', 'deliver', 'courier', 'shipping'] },
        { key: 'bulk', label: 'Bulk order', price: 0, from: true, dur: 'quote after list', words: ['bulk', 'wholesale', 'quantity', 'office order'] },
        { key: 'repair', label: 'Repair or exchange', price: 0, from: true, dur: 'inspection first', words: ['repair', 'exchange', 'return', 'warranty'] }
      ],
      slots: ['10:00 am', '12:00 pm', '2:00 pm', '4:00 pm', '6:00 pm', '8:00 pm'],
      hours: 'Monday to Saturday, 10:00 am – 9:00 pm. Sunday 11:00 am – 6:00 pm.',
      closedDay: -1,
      address: 'Shop 4, 30 Commercial Street, Bengaluru. (fictional)',
      parking: 'Paid parking on Commercial Street. Loading bay at the rear.',
      payment: 'UPI, cards and cash. GST invoice available on request.',
      urgent: {
        words: ['urgent', 'defective', 'damaged', 'broken', 'faulty', 'complaint', 'manager', 'cheated'],
        reply: 'That needs a person to look at it properly, so please call the shop directly. {phone} is the demo number only.'
      },
      bookish: ['visit', 'pickup', 'pick up', 'appointment', 'slot', 'come to the store']
    }
  };

  function presetFor(type) { return PRESETS[type] || PRESETS.dental; }

  function fillName(tpl, o) {
    return String(tpl).replace(/\{name\}/g, o.name).replace(/\{noun\}/g, o.noun).replace(/\{phone\}/g, DEMO_PHONE);
  }
  function initLab() {
    var section = q('#lab');
    if (!section) return;

    /* ---------------- element refs ---------------- */
    var phone       = q('[data-phone]', section);
    var phoneCol    = q('.lab__phone-col', section);
    var log         = q('[data-chat-log]', section);
    var quick       = q('[data-chat-quick]', section);
    var form        = q('[data-chat-form]', section);
    var input       = q('[data-chat-input]', section);
    var nameEl      = q('[data-chat-name]', section);
    var statusEl    = q('[data-chat-status]', section);
    var avatarEl    = q('[data-chat-avatar]', section);
    var techEl      = q('[data-lab-tech] code', section);
    var techState   = q('[data-lab-tech-state]', section);
    var flowWrap    = q('[data-lab-flow]', section);
    var scenWrap    = q('[data-lab-scenarios]', section);
    var bizInput    = q('[data-lab-biz-name]', section);
    var typeWrap    = q('[data-lab-types]', section);
    var applyBtn    = q('[data-lab-apply]', section);
    var demoBtn     = q('[data-lab-reset-demo]', section);
    var personD     = q('[data-lab-person-d]', section);
    var tabsWrap    = q('[data-lab-tabs]', section);
    var panes       = {
      owner: q('#labOwner', section),
      how:   q('#labFlow', section),
      tech:  q('#labTech', section)
    };

    if (!log || !form) return;

    /* ---------------- state ---------------- */
    var LAB = {
      scene: 'A',
      type: 'dental',
      name: '',
      busy: false,
      ctx: {},
      booking: null
    };
    var timers = [];
    var typingEl = null;

    function clearTimers() {
      timers.forEach(function (t) { clearTimeout(t); });
      timers = [];
    }
    function later(fn, ms) {
      var id = setTimeout(function () {
        var i = timers.indexOf(id);
        if (i > -1) timers.splice(i, 1);
        fn();
      }, ms);
      timers.push(id);
      return id;
    }
    function delay(ms) { return reduced ? Math.min(ms, 90) : ms; }

    /* ---------------- bus ---------------- */
    var listeners = {};
    var labBus = {
      on: function (type, fn) {
        (listeners[type] || (listeners[type] = [])).push(fn);
        return function () {
          var a = listeners[type] || [];
          var i = a.indexOf(fn);
          if (i > -1) a.splice(i, 1);
        };
      },
      emit: function (type, payload) {
        (listeners[type] || []).slice().forEach(function (fn) {
          try { fn(payload || {}); } catch (e) { /* a listener must not break the demo */ }
        });
      }
    };

    /* ---------------- small helpers ---------------- */
    function el(tag, cls, text) {
      var n = document.createElement(tag);
      if (cls) n.className = cls;
      if (text != null) n.textContent = text;
      return n;
    }
    function esc(s) {
      return String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }
    function safe(v, max) {
      var v2 = String(v == null ? '' : v).replace(/[<>]/g, '').trim();
      return v2.length > max ? v2.slice(0, max) + '…' : v2;
    }
    function nowLabel() {
      var d = new Date(), h = d.getHours(), m = d.getMinutes();
      return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m;
    }
    function displayName() {
      return LAB.name || presetFor(LAB.type).name;
    }
    function initials(name) {
      var parts = String(name || '').trim().split(/\s+/).filter(Boolean);
      if (!parts.length) return 'SA';
      var out = parts[0].charAt(0);
      if (parts.length > 1) out += parts[1].charAt(0);
      return out.toUpperCase();
    }
    function preset() { return presetFor(LAB.type); }
    function optionByKey(key) {
      var list = preset().options, i;
      for (i = 0; i < list.length; i++) if (list[i].key === key) return list[i];
      return null;
    }
    function priceText(o) {
      if (o.free) return 'no charge';
      if (o.from) return 'from ' + money(o.price);
      return money(o.price);
    }
    function optionLine(o) {
      return '· ' + o.label + ': ' + priceText(o) + ' (' + o.dur + ')';
    }

    /* ---------------- chat rendering ---------------- */
    function bubble(role, html, opts) {
      opts = opts || {};
      var wrap = el('div', 'msg msg--' + role);
      if (opts.ghost) wrap.setAttribute('data-ghost', '1');

      var b = el('div', 'msg__bubble');
      if (opts.rawHtml) b.innerHTML = html;
      else b.textContent = html;
      wrap.appendChild(b);

      if (opts.ticket && opts.ticket.length) {
        var t = el('div', 'msg__ticket');
        opts.ticket.forEach(function (line) { t.appendChild(el('span', null, line)); });
        wrap.appendChild(t);
      }
      wrap.appendChild(el('span', 'msg__time', nowLabel()));
      log.appendChild(wrap);
      log.scrollTop = log.scrollHeight;
      return wrap;
    }

    function typing(on_) {
      if (on_) {
        if (typingEl) return;
        typingEl = el('div', 'msg msg--bot');
        var t = el('div', 'typing');
        t.appendChild(el('i')); t.appendChild(el('i')); t.appendChild(el('i'));
        typingEl.appendChild(t);
        log.appendChild(typingEl);
        log.scrollTop = log.scrollHeight;
      } else if (typingEl) {
        if (typingEl.parentNode) typingEl.parentNode.removeChild(typingEl);
        typingEl = null;
      }
    }

    function setChips(list) {
      if (!quick) return;
      quick.innerHTML = '';
      (list || []).forEach(function (c) {
        var label = typeof c === 'string' ? c : c.label;
        var value = typeof c === 'string' ? c : c.value;
        var b = el('button', 'quick', label);
        b.type = 'button';
        on(b, 'click', function () { handle(value, {}); });
        quick.appendChild(b);
      });
    }

    /* One path for every bot reply: typing indicator, human-ish pause,
       then the bubble. Nothing in the demo bypasses this. */
    function say(reply, opts) {
      opts = opts || {};
      if (!reply) return;
      LAB.busy = true;
      typing(true);
      later(function () {
        typing(false);
        var wrap = bubble('bot', reply.html, {
          rawHtml: true,
          ticket: opts.ticket || reply.ticket,
          ghost: opts.ghost
        });

        if (reply.link) {
          var a = el('a', 'quick', reply.linkLabel || 'Open ↗');
          a.href = reply.link;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.style.marginTop = '5px';
          wrap.appendChild(a);
        }
        if (reply.chips) setChips(reply.chips);

        flow({
          heard: opts.heard != null ? opts.heard : '',
          understood: reply.intent || 'No rule matched',
          checked: reply.checked || '—',
          outcome: reply.handover ? 'Passed to a person · conversation attached' : 'Answered automatically · simulated reply',
          handover: !!reply.handover
        });
        tech(reply);

        LAB.busy = false;
        labBus.emit('reply', {
          html: reply.html,
          intent: reply.intent || 'fallback',
          checked: reply.checked || '',
          handover: !!reply.handover
        });
      }, delay(opts.ms || 620));
    }

    /* ---------------- technical trace ---------------- */
    function tech(reply) {
      if (!techEl) return;
      var rows = [
        ['scene', LAB.scene, 'v'],
        ['business', (LAB.name ? LAB.name : preset().name) + ' · ' + preset().label, 'v'],
        ['match', reply.rule || 'none → fallback', reply.rule ? 'k' : 'warn'],
        ['check', reply.checked || '—', 'v'],
        ['outcome', reply.handover ? 'handover' : 'auto-reply', reply.handover ? 'warn' : 'k'],
        ['state', reply.state || LAB.state || 'idle', 'dim']
      ];
      techEl.textContent = rows.map(function (r) {
        var pad = r[0] + '            ';
        return pad.slice(0, 11) + r[1];
      }).join('\n');
      if (techState) techState.textContent = 'scene ' + LAB.scene + ' · ' + (reply.handover ? 'handover' : 'auto-reply');
    }
    /* ---------------- how it works panel ---------------- */
    var stepEls = {};
    if (flowWrap) {
      ['heard', 'understood', 'checked', 'outcome'].forEach(function (k) {
        var n = q('[data-step="' + k + '"] .lab-step__v', flowWrap);
        if (n) stepEls[k] = n;
      });
    }

    function truncate(s, n) {
      s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
      return s.length > n ? s.slice(0, n - 1) + '…' : s;
    }

    function flow(o) {
      if (!flowWrap) return;
      var steps = qa('.lab-step', flowWrap);
      steps.forEach(function (s) { s.classList.remove('is-on', 'is-warn'); });

      if (stepEls.heard) stepEls.heard.textContent = o.heard ? '“' + truncate(o.heard, 58) + '”' : 'Waiting for your first message…';
      if (stepEls.understood) stepEls.understood.textContent = o.understood || '—';
      if (stepEls.checked) stepEls.checked.textContent = o.checked || '—';
      if (stepEls.outcome) stepEls.outcome.textContent = o.outcome || '—';

      if (reduced) {
        steps.forEach(function (s) { s.classList.add('is-on'); });
        if (o.handover) {
          var last = q('[data-step="outcome"]', flowWrap);
          if (last) last.classList.add('is-warn');
        }
        return;
      }
      steps.forEach(function (s, i) {
        later(function () {
          s.classList.add('is-on');
          if (o.handover && s.getAttribute('data-step') === 'outcome') s.classList.add('is-warn');
        }, i * 120);
      });
    }

    /* ---------------- tabs ---------------- */
    function selectTab(key, focus) {
      if (!tabsWrap) return;
      var btns = qa('[role="tab"]', tabsWrap);
      btns.forEach(function (b) {
        var onBtn = b.getAttribute('data-lab-tab') === key;
        b.classList.toggle('is-on', onBtn);
        b.setAttribute('aria-selected', onBtn ? 'true' : 'false');
        b.tabIndex = onBtn ? 0 : -1;
        if (onBtn && focus) b.focus();
      });
      Object.keys(panes).forEach(function (k) {
        var p = panes[k];
        if (!p) return;
        if (k === key) p.removeAttribute('hidden');
        else p.setAttribute('hidden', '');
      });
    }

    if (tabsWrap) {
      var tabBtns = qa('[role="tab"]', tabsWrap);
      tabBtns.forEach(function (b, idx) {
        on(b, 'click', function () { selectTab(b.getAttribute('data-lab-tab'), false); });
        on(b, 'keydown', function (e) {
          var dirKeys = { ArrowRight: 1, ArrowLeft: -1, Home: 0, End: 0 };
          if (!(e.key in dirKeys)) return;
          e.preventDefault();
          var next;
          if (e.key === 'Home') next = 0;
          else if (e.key === 'End') next = tabBtns.length - 1;
          else next = (idx + dirKeys[e.key] + tabBtns.length) % tabBtns.length;
          selectTab(tabBtns[next].getAttribute('data-lab-tab'), true);
        });
      });
      selectTab('owner', false);
    }

    /* ---------------- personaliser ---------------- */
    var typeBtns = [];
    if (typeWrap) {
      typeWrap.innerHTML = '';
      Object.keys(PRESETS).forEach(function (key) {
        var b = el('button', 'lab-seg__btn', PRESETS[key].label);
        b.type = 'button';
        b.setAttribute('data-type', key);
        b.setAttribute('aria-pressed', 'false');
        on(b, 'click', function () {
          typeBtns.forEach(function (x) { x.classList.remove('is-on'); x.setAttribute('aria-pressed', 'false'); });
          b.classList.add('is-on');
          b.setAttribute('aria-pressed', 'true');
          LAB.type = key;
          if (bizInput) bizInput.placeholder = PRESETS[key].name;
        });
        typeWrapsAppend(b);
        typeBtns.push(b);
      });
    }
    function typeWrapsAppend(b) { if (typeWrap) typeWrap.appendChild(b); }

    function paintType() {
      typeBtns.forEach(function (b) {
        var onBtn = b.getAttribute('data-type') === LAB.type;
        b.classList.toggle('is-on', onBtn);
        b.setAttribute('aria-pressed', onBtn ? 'true' : 'false');
      });
    }

    function applyBusiness(type, name) {
      LAB.type = PRESETS[type] ? type : 'dental';
      LAB.name = safe(name, 28);
      paintType();
      if (bizInput) bizInput.placeholder = preset().name;
      labBus.emit('business', { type: LAB.type, name: displayName() });
      if (personD) personD.removeAttribute('open');
      restartScene();
    }

    function restartScene() {
      var l = log;
      if (l) l.classList.add('lab-fade');
      later(function () {
        setScene(LAB.scene, true);
        if (l) l.classList.remove('lab-fade');
      }, 180);
    }

    if (applyBtn) {
      on(applyBtn, 'click', function () {
        applyBusiness(LAB.type, bizInput ? bizInput.value : '');
      });
    }
    if (bizInput) {
      on(bizInput, 'keydown', function (e) {
        if (e.key === 'Enter') {
          e.preventDefault();
          applyBusiness(LAB.type, bizInput.value);
        }
      });
    }
    if (demoBtn) {
      on(demoBtn, 'click', function () {
        if (bizInput) bizInput.value = '';
        applyBusiness('dental', '');
      });
    }

    /* ---------------- headers ---------------- */
    function paintHeader(sceneLetter) {
      var p = preset();
      var who, sub;
      if (sceneLetter === 'C') {
        who = 'Specter Automations';
        sub = 'demo · sales qualification';
      } else if (sceneLetter === 'D') {
        who = LAB.name || 'Tower B Sales';
        sub = 'demo · property enquiries';
      } else {
        who = displayName();
        sub = 'demo · scripted';
      }
      if (nameEl) nameEl.textContent = who;
      if (statusEl) statusEl.textContent = sub;
      if (avatarEl) avatarEl.textContent = sceneLetter === 'C' ? 'SA' : initials(who);
      if (avatarEl) avatarEl.setAttribute('title', who);
      if (phoneCol) phoneCol.setAttribute('data-preset', LAB.type);
      return p;
    }
    /* ---------------------------------------------------------------- */
    /* SCENARIO A — FAQ assistant                                        */
    /* ---------------------------------------------------------------- */
    function findOption(text) {
      var list = preset().options, i, j;
      var toks = tokens(text);
      for (i = 0; i < list.length; i++) {
        for (j = 0; j < list[i].words.length; j++) {
          if (hasAny(text, [list[i].words[j]])) return list[i];
        }
      }
      /* typo tolerance for longer tokens */
      for (i = 0; i < toks.length; i++) {
        if (toks[i].length < 4) continue;
        for (var k = 0; k < list.length; k++) {
          for (j = 0; j < list[k].words.length; j++) {
            if (toks[i].length >= 4 && editDistance(toks[i], list[k].words[j]) <= 1) return list[k];
          }
        }
      }
      return null;
    }

    function suggestionsA() {
      return ['Hours', 'Price list', 'Services', 'Book a ' + preset().noun, 'Talk to a person'];
    }

    function answerA(raw) {
      var t = (raw || '').toLowerCase();
      var p = preset();

      if (hasAny(t, ['start over', 'restart', 'reset'])) {
        return { html: esc(fillName(p.greeting, { name: displayName(), noun: p.noun })), chips: suggestionsA(), intent: 'Restart', checked: 'nothing', rule: 'state.reset' };
      }

      if (hasAny(t, p.urgent.words)) {
        return {
          html: esc(fillName(p.urgent.reply, { name: displayName(), noun: p.noun })),
          chips: ['Hours', 'Location'],
          intent: 'Urgent · needs a person',
          checked: 'escalation rules',
          rule: 'A.urgent.handover',
          handover: true
        };
      }

      if (hasAny(t, ['human', 'person', 'staff', 'reception', 'talk to someone', 'agent', 'manager'])) {
        return {
          html: esc('Of course. I would pass this to the team with the conversation so far. In a live system they would pick it up on WhatsApp or in the inbox. This demo has no team behind it.'),
          chips: ['Price list', 'Hours'],
          intent: 'Wants a person',
          checked: 'handover rules',
          rule: 'A.handover.requested',
          handover: true
        };
      }

      if (hasAny(t, ['thank', 'thanks', 'thx'])) {
        return { html: esc('Happy to help. Anything else you would like to check?'), chips: suggestionsA(), intent: 'Thanks', checked: 'nothing', rule: 'A.smalltalk.thanks' };
      }

      var wantsPrice = hasAny(t, ['price', 'prices', 'cost', 'charge', 'fee', 'how much', 'rate', '₹', 'rupee', 'expensive', 'budget']);
      if (wantsPrice) {
        var found = findOption(t);
        if (found) {
          return {
            html: esc(found.label + ' is ' + priceText(found) + ' (' + found.dur + '). These are illustrative demo figures, not a quote.'),
            chips: ['Full price list', 'Book a ' + p.noun, 'Talk to a person'],
            intent: 'Price question · ' + found.label,
            checked: 'price list',
            rule: 'A.prices.by_service'
          };
        }
        var lines = ['Here are the demo prices for ' + displayName() + ':'];
        p.options.forEach(function (o) { lines.push(optionLine(o)); });
        lines.push('These are illustrative demo figures.');
        return {
          html: esc(lines.join('\n')),
          chips: ['Book a ' + p.noun, 'Hours', 'Location'],
          intent: 'Price question · full list',
          checked: 'price list',
          rule: 'A.prices.full'
        };
      }

      if (hasAny(t, ['service', 'services', 'treatment', 'menu', 'offer', 'what do you do', 'options'])) {
        var ls = [p.optionLabel];
        p.options.forEach(function (o) { ls.push('· ' + o.label); });
        return {
          html: esc(ls.join('\n')),
          chips: ['Price list', 'Book a ' + p.noun],
          intent: 'Service list',
          checked: 'service list',
          rule: 'A.services.list'
        };
      }

      if (hasAny(t, ['hour', 'hours', 'open', 'opening', 'close', 'closing', 'timing', 'timings', 'when are you', 'time', 'today'])) {
        return {
          html: esc(p.hours),
          chips: ['Location', 'Book a ' + p.noun],
          intent: 'Opening hours',
          checked: 'opening hours',
          rule: 'A.hours'
        };
      }

      if (hasAny(t, ['where', 'location', 'address', 'direction', 'reach', 'find you', 'map'])) {
        return {
          html: esc(p.address + ' Parking: ' + p.parking),
          chips: ['Hours', 'Book a ' + p.noun],
          intent: 'Location',
          checked: 'business record',
          rule: 'A.location'
        };
      }

      if (hasAny(t, ['park', 'parking', 'car', 'bike', 'two-wheeler', 'two wheeler'])) {
        return {
          html: esc(p.parking),
          chips: ['Location', 'Hours'],
          intent: 'Parking',
          checked: 'business record',
          rule: 'A.parking'
        };
      }

      if (hasAny(t, ['pay', 'payment', 'upi', 'card', 'cash', 'emi', 'insurance', 'instalment', 'installment'])) {
        return {
          html: esc(p.payment),
          chips: ['Price list', 'Book a ' + p.noun],
          intent: 'Payments',
          checked: 'payment policy',
          rule: 'A.payments'
        };
      }

      if (hasAny(t, p.bookish) || hasAny(t, ['slot', 'available', 'availability', 'tomorrow', 'today'])) {
        return {
          html: esc('I can take you through a simulated ' + p.noun + ' flow so you can see how it works. Open the booking demo and I will ask for the ' + (LAB.type === 'restaurant' ? 'table size' : 'option') + ', a day and a time. Nothing is really booked.'),
          chips: [{ label: 'Open booking demo', value: '__toB' }, 'Talk to a person'],
          intent: 'Booking intent',
          checked: 'booking rules',
          rule: 'A.booking.point_to_B'
        };
      }

      return {
        html: esc('I do not want to guess at that. In a live system this message would be flagged for the team, with the conversation attached. You can also ask me about prices, hours, location, parking or the services on offer.'),
        chips: suggestionsA(),
        intent: 'No confident match',
        checked: 'no rule matched',
        rule: 'A.fallback',
        handover: true
      };
    }

    /* ---------------------------------------------------------------- */
    /* SCENARIO B — booking flow                                         */
    /* ---------------------------------------------------------------- */
    function nextDays(n) {
      var out = [];
      var d = new Date();
      var skip = preset().closedDay;
      for (var i = 0; i < 21 && out.length < n; i++) {
        var day = new Date(d.getTime() + i * 86400000);
        if (day.getDay() === skip && i > 0) continue;
        out.push(day);
      }
      return out;
    }
    function dayISO(d) {
      var m = d.getMonth() + 1, dd = d.getDate();
      return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (dd < 10 ? '0' : '') + dd;
    }
    function dayLabel(d) {
      var days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var today = new Date();
      var isToday = d.toDateString() === today.toDateString();
      return (isToday ? 'Today' : days[d.getDay()]) + ' ' + d.getDate() + ' ' + months[d.getMonth()];
    }

    function startB() {
      LAB.ctx = { stage: 'option' };
      LAB.state = 'B.option';
      var p = preset();
      return {
        html: esc('Let us set up a demo ' + p.noun + '. ' + p.optionLabel),
        chips: p.options.map(function (o) { return { label: o.label, value: o.label }; }),
        intent: 'Booking started',
        checked: 'service list',
        rule: 'B.start'
      };
    }

    function handleB(raw) {
      var t = (raw || '').toLowerCase();
      var c = LAB.ctx;
      var p = preset();

      if (hasAny(t, ['start over', 'restart', 'reset', 'new booking', 'another'])) return startB();

      if (c.stage === 'option') {
        var o = findOption(t);
        if (!o) {
          return { html: esc('Sorry, I did not catch which one. ' + p.optionLabel), chips: p.options.map(function (x) { return x.label; }), intent: 'Option not recognised', checked: 'service list', rule: 'B.option.none' };
        }
        c.option = o;
        c.stage = 'day';
        LAB.state = 'B.day';
        return {
          html: esc(o.label + ' it is (' + priceText(o) + ', ' + o.dur + '). Which day suits you?'),
          chips: nextDays(5).map(function (d) { return { label: dayLabel(d), value: '__day:' + dayISO(d) }; }),
          intent: 'Option chosen · ' + o.label,
          checked: 'service list',
          rule: 'B.option.matched'
        };
      }

      if (c.stage === 'day') {
        var iso = (raw || '').indexOf('__day:') === 0 ? raw.slice(6) : null;
        var days = nextDays(5), chosen = null;
        if (iso) {
          for (var i = 0; i < days.length; i++) if (dayISO(days[i]) === iso) chosen = days[i];
        }
        if (!chosen) {
          for (var j = 0; j < days.length; j++) {
            if (t.indexOf(String(days[j].getDate())) !== -1 && hasAny(t, [dayLabel(days[j]).toLowerCase()])) { chosen = days[j]; break; }
          }
        }
        if (!chosen) {
          if (hasAny(t, ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'tomorrow', 'today'])) {
            chosen = days[0];
          }
        }
        if (!chosen) {
          return { html: esc('I did not match that day. Here are the next open days:'), chips: days.map(function (d) { return { label: dayLabel(d), value: '__day:' + dayISO(d) }; }), intent: 'Day not recognised', checked: 'calendar', rule: 'B.day.none' };
        }
        c.day = chosen;
        c.stage = 'time';
        LAB.state = 'B.time';
        return {
          html: esc('Got it, ' + dayLabel(chosen) + '. Which time works?'),
          chips: p.slots.map(function (s) { return s; }),
          intent: 'Day chosen · ' + dayLabel(chosen),
          checked: 'calendar',
          rule: 'B.day.matched'
        };
      }

      if (c.stage === 'time') {
        var matched = findSlot(raw);
        if (!matched) {
          return { html: esc('I do not have that slot. These are the open times for a demo:'), chips: p.slots.slice(), intent: 'Time not recognised', checked: 'calendar', rule: 'B.time.none' };
        }
        c.time = matched;
        c.stage = 'name';
        LAB.state = 'B.name';
        return {
          html: esc('Perfect. What name should I put on it? (Two letters or more, just for the demo.)'),
          chips: [],
          intent: 'Time chosen · ' + matched,
          checked: 'calendar',
          rule: 'B.time.matched'
        };
      }

      if (c.stage === 'name') {
        var nm = safe(raw, 40);
        if (nm.length < 2) {
          return { html: esc('I need at least two letters for the demo name.'), chips: [], intent: 'Name too short', checked: 'nothing', rule: 'B.name.invalid' };
        }
        c.name = nm;
        c.stage = 'done';
        LAB.state = 'B.done';
        var ticket = 'DEMO-' + Math.floor(1000 + Math.random() * 9000);
        c.ticket = ticket;
        LAB.booking = { option: c.option.key, service: c.option.label, dayISO: dayISO(c.day), time: c.time, name: nm, ticket: ticket };

        if (phone) phone.classList.add('is-linking');
        labBus.emit('booking', LAB.booking);

        return {
          html: esc('That is everything I need for the demo. Nothing was actually booked.'),
          ticket: [
            displayName() + ' · demo ' + p.noun,
            c.option.label + ' · ' + c.time,
            dayLabel(c.day),
            nm,
            ticket
          ],
          chips: [{ label: 'Change time', value: 'change' }, { label: 'Cancel', value: 'cancel' }, { label: 'Start over', value: 'start over' }],
          intent: 'Booking confirmed (simulated)',
          checked: 'calendar',
          rule: 'B.confirm'
        };
      }

      /* after confirmation */
      if (hasAny(t, ['change', 'reschedule', 'different time'])) {
        c.stage = 'time';
        LAB.state = 'B.time';
        LAB.booking = null;
        if (phone) phone.classList.remove('is-linking');
        return { html: esc('No problem. Pick another time for the demo:'), chips: p.slots.slice(), intent: 'Reschedule', checked: 'calendar', rule: 'B.change_time' };
      }
      if (hasAny(t, ['cancel', 'delete', 'remove'])) {
        var old = c.ticket;
        LAB.booking = null;
        if (phone) phone.classList.remove('is-linking');
        LAB.ctx = {};
        labBus.emit('booking_cancelled', { ticket: old || '' });
        later(function () {
          if (LAB.scene === 'B') {
            say(startB());
          }
        }, 900);
        return {
          html: esc('Cancelled' + (old ? ' ' + old : '') + '. Nothing was stored, so there is nothing left behind. Starting the demo again… (simulated)'),
          chips: [],
          intent: 'Booking cancelled',
          checked: 'ticket',
          rule: 'B.cancel'
        };
      }
      return { html: esc('You can change the time, cancel, or start over.'), chips: [{ label: 'Change time', value: 'change' }, { label: 'Cancel', value: 'cancel' }], intent: 'Post-booking', checked: 'ticket', rule: 'B.post' };
    }

    function findSlot(raw) {
      var slots = preset().slots;
      var t = (raw || '').toLowerCase();
      for (var i = 0; i < slots.length; i++) {
        var s = slots[i].toLowerCase();
        if (t.indexOf(s) !== -1) return slots[i];
        if (t.indexOf(s.replace(/\s/g, '')) !== -1) return slots[i];
      }
      var digits = t.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)?/);
      if (digits) {
        var h = parseInt(digits[1], 10);
        var mm = digits[2] ? parseInt(digits[2], 10) : 0;
        for (var j = 0; j < slots.length; j++) {
          var m2 = slots[j].match(/(\d{1,2}):(\d{2})\s*(am|pm)/i);
          if (!m2) continue;
          var sh = parseInt(m2[1], 10) % 12;
          if (/pm/i.test(m2[3])) sh += 12;
          if (sh === (h % 12 + (/pm/i.test(digits[3] || '') ? 12 : 0)) && parseInt(m2[2], 10) === mm) return slots[j];
        }
      }
      return null;
    }
    /* ---------------------------------------------------------------- */
    /* SCENARIO C — Specter-side qualifier                               */
    /* ---------------------------------------------------------------- */
    var C_SERVICES = ['Website', 'WhatsApp automation', 'AI assistant', 'CRM', 'NFC', 'Custom'];

    function startC() {
      LAB.ctx = { stage: 'manual', picked: [], timeline: '', manual: '' };
      LAB.state = 'C.manual';
      return {
        html: esc('I am the Specter demo assistant. To point this the right way: what still gets done by hand in your business every week? Pick as many as apply, then tap Done.'),
        chips: C_SERVICES.map(function (s) { return { label: s, value: '__multi:' + s }; }).concat([{ label: 'Done', value: '__multi:done' }]),
        intent: 'Sales qualification started',
        checked: 'nothing',
        rule: 'C.start'
      };
    }

    function cSelectedNote(c) {
      return c.picked.length ? 'Selected: ' + c.picked.join(', ') + '.' : 'Nothing selected yet.';
    }

    function handleC(raw) {
      var t = (raw || '').toLowerCase();
      var c = LAB.ctx;

      if (hasAny(t, ['start over', 'restart', 'reset'])) return startC();

      if (c.stage === 'manual') {
        if ((raw || '').indexOf('__multi:') === 0) {
          var pick = raw.slice(8);
          if (pick === 'done') {
            if (!c.picked.length) {
              return { html: esc('Pick at least one thing that still gets done by hand, or type it in your own words.'), chips: C_SERVICES.map(function (s) { return { label: s, value: '__multi:' + s }; }).concat([{ label: 'Done', value: '__multi:done' }]), intent: 'Nothing selected', checked: 'nothing', rule: 'C.pick.empty' };
            }
            c.stage = 'timeline';
            LAB.state = 'C.timeline';
            return {
              html: esc('Noted: ' + c.picked.join(', ') + '. How soon would you want this running?'),
              chips: ['This month', '1–3 months', 'Just exploring'],
              intent: 'Manual work identified',
              checked: 'nothing',
              rule: 'C.picks.done'
            };
          }
          if (c.picked.indexOf(pick) === -1) c.picked.push(pick);
          return {
            html: esc(cSelectedNote(c) + ' Add another, or tap Done when you are finished.'),
            chips: C_SERVICES.map(function (s) { return { label: s, value: '__multi:' + s }; }).concat([{ label: 'Done', value: '__multi:done' }]),
            intent: 'Picking manual work',
            checked: 'nothing',
            rule: 'C.picks.add'
          };
        }
        c.manual = safe(raw, 120);
        c.stage = 'timeline';
        LAB.state = 'C.timeline';
        return {
          html: esc('Thanks, that helps. How soon would you want this running?'),
          chips: ['This month', '1–3 months', 'Just exploring'],
          intent: 'Manual work described',
          checked: 'nothing',
          rule: 'C.manual.free'
        };
      }

      if (c.stage === 'timeline') {
        var tl = hasAny(t, ['month', 'asap', 'now', 'immediately']) ? 'This month'
               : hasAny(t, ['3 month', 'three month', 'quarter', 'later']) ? '1–3 months'
               : 'Just exploring';
        c.timeline = tl;
        c.stage = 'done';
        LAB.state = 'C.done';

        var lines = [
          'Here is what I have for the demo:',
          '· Business: ' + displayName() + ' (' + preset().label + ')',
          '· Still manual: ' + (c.picked.length ? c.picked.join(', ') : (c.manual || 'not stated')),
          '· Wanted by: ' + tl
        ];

        var pre = 'Hi Specter Automations, I would like to talk about a project. From the demo: business ' +
          displayName() + ' (' + preset().label + '), still manual: ' +
          (c.picked.length ? c.picked.join(', ') : (c.manual || 'not stated')) + ', wanted by ' + tl + '.';

        var href = 'https://wa.me/' + SPECTER_WA + '?text=' + encodeURIComponent(pre);
        labBus.emit('lead', { manual: c.manual || '', picked: c.picked.slice(), timeline: tl });
        labBus.emit('summary_ready', { scene: 'C' });

        return {
          html: esc(lines.join('\n') + '\n\nNothing was sent. If you want to continue, the link opens WhatsApp with this summary filled in.'),
          chips: [{ label: 'Start over', value: 'start over' }],
          link: href,
          linkLabel: 'Open in WhatsApp ↗',
          intent: 'Summary ready',
          checked: 'nothing',
          rule: 'C.summary'
        };
      }

      return { html: esc('You can start over to go through the demo again.'), chips: [{ label: 'Start over', value: 'start over' }], intent: 'Finished', checked: 'nothing', rule: 'C.post' };
    }
    /* ---------------------------------------------------------------- */
    /* SCENARIO D — Real estate: property enquiry automation             */
    /* Captures the lead, asks budget / location / BHK, qualifies it,    */
    /* books a site visit, sends brochure + floor plan, schedules the    */
    /* follow-ups and hands over to a sales agent. Every project, unit   */
    /* and document here is a placeholder.                               */
    /* ---------------------------------------------------------------- */
    var D_PROJECT = 'Tower B';
    var D_LOCATION = 'Sarjapur Road';
    var D_BANDS = ['Under ₹75 lakh', '₹75 lakh – 1.2 Cr', '₹1.2 – 2 Cr', 'Above ₹2 Cr'];
    var D_PLACES = ['Sarjapur Road', 'Whitefield', 'Hebbal', 'Anywhere in Bengaluru'];
    /* demo rule: the lowest budget band that fits each configuration */
    var D_NEED = { 1: 0, 2: 1, 3: 2, 4: 3, 5: 3 };
    /* same placeholder units as the floor plate in the 3D Property section */
    var D_UNITS = [
      { id: '12A', bhk: 3, sold: false }, { id: '12B', bhk: 2, sold: true },
      { id: '12C', bhk: 3, sold: false }, { id: '12D', bhk: 2, sold: false },
      { id: '12E', bhk: 4, sold: false }, { id: '12F', bhk: 2, sold: false }
    ];
    var D_STAGES = ['Lead captured', 'Budget, location, BHK', 'Qualified', 'Site visit booked',
                    'Brochure & floor plan sent', 'Follow-ups scheduled', 'Handed to sales'];

    function dParseBudget(raw) {
      var t = (raw || '').toLowerCase().replace(/,/g, '')
        .replace(/\b[1-5]\s*-?\s*(?:bhk|bed\w*)/g, ' ');   /* "3 BHK" is not a budget */
      for (var b = 0; b < D_BANDS.length; b++) if (t === D_BANDS[b].toLowerCase()) return b;
      var nums = t.match(/\d+(?:\.\d+)?/g);
      if (!nums) return -1;
      var crore = /\bcr\b|crore|\bcr\.|\dcr/.test(t);
      var lakh = /lakh|lac|\bl\b|\dl\b/.test(t);
      if (!crore && !lakh && !/₹|rs|inr|budget/.test(t)) return -1;
      var max = 0;
      nums.forEach(function (n) {
        var v = parseFloat(n);
        if (v > 100000) v = v / 100000;          /* written out in rupees */
        else if (crore && v <= 50) v = v * 100;  /* crores → lakhs */
        if (v > max) max = v;
      });
      if (hasAny(t, ['above', 'over', 'more than', 'plus', '+'])) max += 1;
      if (!max) return -1;
      return max <= 75 ? 0 : max <= 120 ? 1 : max <= 200 ? 2 : 3;
    }
    function dParseBhk(raw) {
      var t = (raw || '').toLowerCase();
      var m = t.match(/\b([1-5])\s*-?\s*(?:bhk|bed|bedroom)/);
      if (m) return parseInt(m[1], 10);
      if (hasAny(t, ['two bed', 'two bhk', 'double bed'])) return 2;
      if (hasAny(t, ['three bed', 'three bhk'])) return 3;
      if (hasAny(t, ['four bed', 'four bhk', 'penthouse'])) return 4;
      return 0;
    }
    function dParsePlace(raw) {
      var t = (raw || '').toLowerCase();
      for (var i = 0; i < D_PLACES.length; i++) {
        if (t.indexOf(D_PLACES[i].toLowerCase().split(' ')[0]) !== -1) return D_PLACES[i];
      }
      if (hasAny(t, ['anywhere', 'any area', 'flexible', 'no preference', 'open to'])) return D_PLACES[3];
      return '';
    }
    function dIsMatch(place) { return place === D_LOCATION || place === D_PLACES[3]; }
    function dShortlist(bhk) {
      return D_UNITS.filter(function (u) { return u.bhk === bhk && !u.sold; }).map(function (u) { return u.id; });
    }
    function dWeekendSlots() {
      var out = [], d = new Date(), names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      for (var i = 1; i < 10 && out.length < 4; i++) {
        var day = new Date(d.getTime() + i * 86400000);
        if (day.getDay() !== 6 && day.getDay() !== 0) continue;
        var lbl = names[day.getDay()] + ' ' + day.getDate() + ' ' + months[day.getMonth()];
        out.push(lbl + ' · 11:00 am');
        out.push(lbl + ' · 4:00 pm');
      }
      return out.slice(0, 4);
    }
    function dEmit() {
      var c = LAB.ctx || {};
      labBus.emit('prop', {
        stage: c.stage == null ? -1 : c.stage,
        lead: {
          budget: c.budget >= 0 ? D_BANDS[c.budget] : '',
          place: c.place || '',
          bhk: c.bhk ? c.bhk + ' BHK' : '',
          score: c.score || '',
          shortlist: (c.shortlist || []).join(', '),
          visit: c.visit || '',
          name: c.name || '',
          docs: !!c.docs,
          followups: !!c.followups,
          agent: !!c.agent
        }
      });
    }
    function dAsk(c) {
      if (c.budget < 0) {
        LAB.state = 'D.budget';
        return { html: esc('What budget are you working with? A range is fine.'), chips: D_BANDS.slice(), intent: 'Asking budget', checked: 'lead record', rule: 'D.ask.budget' };
      }
      if (!c.place) {
        LAB.state = 'D.location';
        return { html: esc('Which area are you looking in? ' + D_PROJECT + ' is on ' + D_LOCATION + ' (placeholder project).'), chips: D_PLACES.slice(), intent: 'Asking location', checked: 'lead record', rule: 'D.ask.location' };
      }
      if (!c.bhk) {
        LAB.state = 'D.bhk';
        return { html: esc('And how many bedrooms?'), chips: ['2 BHK', '3 BHK', '4 BHK'], intent: 'Asking configuration', checked: 'lead record', rule: 'D.ask.bhk' };
      }
      return dQualify(c);
    }
    function dQualify(c) {
      var fits = c.budget >= (D_NEED[c.bhk] || 3);
      var near = dIsMatch(c.place);
      c.score = fits && near ? 'Hot' : fits ? 'Warm' : 'Nurture';
      c.shortlist = dShortlist(fits ? c.bhk : Math.max(2, c.bhk - 1));
      c.stage = 2;
      c.step = 'slot';
      LAB.state = 'D.qualified';
      dEmit();
      var lines = [];
      var units = c.shortlist.length ? ' (demo units ' + c.shortlist.join(' and ') + ')' : '';
      if (fits) {
        lines.push('Good news: ' + c.bhk + ' BHK homes in ' + D_PROJECT + ' fit that budget' + units + '.');
      } else if (c.bhk <= 2) {
        lines.push('2 BHK in ' + D_PROJECT + ' starts a little above that budget. I have shortlisted the most compact homes' + units + ', and a sales agent can talk through payment plans.');
      } else {
        lines.push(c.bhk + ' BHK in ' + D_PROJECT + ' usually sits above that budget, so I have shortlisted ' +
          (c.bhk - 1) + ' BHK homes instead' + units + '. A sales agent can talk through payment plans.');
      }
      if (!near) lines.push('I have also noted ' + c.place + ', so the agent can share options there.');
      lines.push('The quickest way to decide is to see it. Pick a site visit slot:');
      return {
        html: esc(lines.join(' ')),
        chips: dWeekendSlots(),
        intent: 'Lead qualified · ' + c.score,
        checked: 'budget band, location, inventory',
        rule: 'D.qualify.' + c.score.toLowerCase()
      };
    }
    function dDocsReply(c) {
      c.docs = true;
      if (c.stage < 4) c.stage = 4;
      dEmit();
      var unit = (c.shortlist && c.shortlist[0]) || '12A';
      return {
        html: esc('Here is what most people want before a visit:'),
        ticket: ['Brochure · ' + D_PROJECT + ' · PDF (demo)', 'Floor plan · unit ' + unit + ' · PDF (demo)', 'Location pin · ' + D_LOCATION + ' (demo)'],
        intent: 'Brochure & floor plan sent',
        checked: 'document library',
        rule: 'D.docs'
      };
    }
    function dHandover(c, early) {
      c.agent = true;
      c.stage = 6;
      LAB.state = 'D.handover';
      dEmit();
      labBus.emit('summary_ready', { scene: 'D' });
      return {
        html: esc(early
          ? 'Of course. I have passed this to a sales agent with everything you told me so far, so nobody asks you twice. They will reply here. (demo)'
          : 'I have handed this to a sales agent with your budget, shortlist and visit time attached. They will take it from here, in this same chat. (demo)'),
        chips: [{ label: 'Start over', value: 'start over' }],
        intent: 'Handed to sales agent',
        checked: 'lead record',
        rule: 'D.handover',
        handover: true
      };
    }

    function startD() {
      LAB.ctx = { stage: -1, budget: -1, place: '', bhk: 0, step: 'slots' };
      LAB.state = 'D.start';
      dEmit();
      return {
        html: esc('Hi, this is the sales desk for ' + D_PROJECT + ' (a placeholder project). I can share floor plans and the brochure, and book a site visit. What are you looking for?'),
        chips: ['3 BHK, around ₹1.5 Cr', 'Send the brochure', 'Talk to an agent'],
        intent: 'Greeting',
        checked: 'nothing',
        rule: 'D.greeting'
      };
    }

    function handleD(raw) {
      var t = (raw || '').toLowerCase();
      var c = LAB.ctx;
      if (!c || c.budget === undefined) { startD(); c = LAB.ctx; }

      if (hasAny(t, ['start over', 'restart', 'reset'])) return startD();

      /* any message is a lead: capture it on the first one */
      if (c.stage < 0) { c.stage = 0; c.source = 'Website chat'; }

      if (c.step === 'done') {
        return { html: esc('A sales agent has this conversation now. You can start over to run the demo again.'), chips: [{ label: 'Start over', value: 'start over' }], intent: 'With sales', checked: 'lead record', rule: 'D.post', handover: true };
      }

      if (hasAny(t, ['agent', 'human', 'person', 'call me', 'someone', 'callback', 'call back'])) {
        c.step = 'done';
        return dHandover(c, true);
      }

      if (c.step === 'name') {
        c.name = safe(raw, 32) || 'Guest';
        c.stage = 3;
        c.step = 'done';
        LAB.state = 'D.booked';
        dEmit();
        var ref = 'SV-' + (1000 + Math.floor(Math.random() * 9000));
        later(function () {
          if (LAB.scene !== 'D') return;
          say(dDocsReply(c));
          later(function () {
            if (LAB.scene !== 'D') return;
            c.followups = true;
            c.stage = 5;
            LAB.state = 'D.followups';
            dEmit();
            say({
              html: esc('I will follow up automatically: a reminder the day before, the location pin two hours before, and a message after the visit to ask how it went. (simulated)'),
              intent: 'Follow-ups scheduled',
              checked: 'calendar',
              rule: 'D.followups'
            });
            later(function () {
              if (LAB.scene !== 'D') return;
              say(dHandover(c, false));
            }, 2300);
          }, 2200);
        }, 1500);
        return {
          html: esc('Booked: site visit on ' + c.visit + ' for ' + c.name + '. Nothing real was booked.'),
          ticket: ['Site visit · ' + c.visit, 'Shortlist · ' + ((c.shortlist || []).join(', ') || 'to be shared'), 'Ref ' + ref + ' (demo)'],
          intent: 'Site visit booked',
          checked: 'sales calendar',
          rule: 'D.book'
        };
      }

      if (c.step === 'slot') {
        var slots = dWeekendSlots(), pickSlot = '';
        slots.forEach(function (s) { if (t.trim() === s.toLowerCase()) pickSlot = s; });
        if (!pickSlot && hasAny(t, ['sat', 'sun', 'weekend', 'morning', 'evening', 'afternoon', ' am', ' pm', 'am ', 'pm '])) {
          var want = hasAny(t, ['sun']) ? 'sun' : hasAny(t, ['sat']) ? 'sat' : '';
          var pm = hasAny(t, ['pm', 'evening', 'afternoon', '4:00', '4 o']);
          slots.forEach(function (s) {
            var l = s.toLowerCase();
            if (pickSlot || (want && l.indexOf(want) !== 0) || pm !== (l.indexOf('pm') !== -1)) return;
            pickSlot = s;
          });
        }
        if (hasAny(t, ['brochure', 'floor plan', 'pdf'])) return dDocsReply(c);
        if (!pickSlot) {
          return { html: esc('Pick one of these slots, or tell me a day that suits you.'), chips: slots, intent: 'Choosing a slot', checked: 'sales calendar', rule: 'D.slot.retry' };
        }
        c.visit = pickSlot;
        c.step = 'name';
        LAB.state = 'D.name';
        dEmit();
        return { html: esc(pickSlot + ' is open. Who should I book the visit under?'), chips: [], intent: 'Slot held', checked: 'sales calendar', rule: 'D.slot' };
      }

      /* collecting: read every slot the message mentions, then ask for the next */
      if (hasAny(t, ['brochure', 'floor plan', 'pdf', 'layout'])) {
        var docs = dDocsReply(c);
        var next = dAsk(c);
        if (c.step === 'slot') return next;          /* qualified on this turn */
        docs.html = esc('Sending the brochure and floor plan now.') + ' ' + next.html;
        docs.chips = next.chips;
        return docs;
      }
      if (hasAny(t, [' price', ' cost', ' rate', 'how much'])) {
        if (c.stage < 1) c.stage = 1;
        var ask = dAsk(c);
        ask.html = esc('Prices are shared by the sales team, so they stay current. To shortlist the right homes:') + ' ' + ask.html;
        return ask;
      }
      var b = dParseBudget(raw), k = dParseBhk(raw), pl = dParsePlace(raw);
      if (b >= 0) c.budget = b;
      if (k) c.bhk = k;
      if (pl) c.place = pl;
      /* a free-text answer to the location question counts as the location */
      if (!pl && LAB.state === 'D.location' && b < 0 && !k && t.trim()) c.place = safe(raw, 40);
      if (c.stage < 1 && (c.budget >= 0 || c.place || c.bhk)) c.stage = 1;
      dEmit();
      var r = dAsk(c);
      if (c.stage === 1 && c.step !== 'slot' && (b >= 0 || k || pl)) {
        var got = [];
        if (b >= 0) got.push(D_BANDS[b]);
        if (pl) got.push(pl);
        if (k) got.push(k + ' BHK');
        r.html = esc('Noted: ' + got.join(', ') + '.') + ' ' + r.html;
      }
      return r;
    }

    /* ---------------------------------------------------------------- */
    /* dispatcher                                                       */
    /* ---------------------------------------------------------------- */
    function handle(raw, opts) {
      opts = opts || {};
      var value = String(raw == null ? '' : raw);
      if (!value.trim() || LAB.busy) return;

      if (value === '__toB') {
        setScene('B', true);
        return;
      }

      var isChip = value.indexOf('__multi:') === 0 || value.indexOf('__day:') === 0;
      if (!isChip) {
        bubble('user', value, { ghost: !!opts.ghost });
        labBus.emit('user', { text: value });
      } else if (!opts.ghost) {
        bubble('user', value.indexOf('__multi:') === 0 ? value.slice(8) : 'Selected', { ghost: false });
      }

      var reply;
      if (LAB.scene === 'A') reply = answerA(value);
      else if (LAB.scene === 'B') reply = handleB(value);
      else if (LAB.scene === 'C') reply = handleC(value);
      else reply = handleD(value);

      say(reply, { heard: isChip ? '' : value, ghost: !!opts.ghost });
    }

    /* ---------------------------------------------------------------- */
    /* scene switching                                                  */
    /* ---------------------------------------------------------------- */
    function setScene(letter, autoRun) {
      letter = (letter === 'B' || letter === 'C' || letter === 'D') ? letter : 'A';
      clearTimers();
      typing(false);
      LAB.busy = false;
      LAB.scene = letter;
      LAB.ctx = {};
      LAB.state = 'idle';

      buildScene(letter, autoRun);
      labBus.emit('scene', { scene: letter });
    }

    function buildScene(letter, autoRun) {
      var p = paintHeader(letter);

      if (scenWrap) {
        qa('.scenario', scenWrap).forEach(function (b) {
          var onBtn = b.getAttribute('data-scene') === letter;
          b.classList.toggle('is-active', onBtn);
          b.setAttribute('aria-selected', onBtn ? 'true' : 'false');
          b.tabIndex = onBtn ? 0 : -1;
        });
      }

      if (log) log.innerHTML = '';
      if (quick) quick.innerHTML = '';
      if (techEl) techEl.textContent = 'idle        awaiting message';
      if (techState) techState.textContent = 'scene ' + letter + ' · ready';
      if (flowWrap) {
        qa('.lab-step', flowWrap).forEach(function (s) { s.classList.remove('is-on', 'is-warn'); });
        Object.keys(stepEls).forEach(function (k) {
          stepEls[k].textContent = k === 'heard' ? 'Waiting for your first message…' : '—';
        });
      }

      if (!autoRun) return;

      later(function () {
        if (letter === 'A') {
          say({
            html: esc(fillName(p.greeting, { name: displayName(), noun: p.noun })),
            chips: suggestionsA(),
            intent: 'Greeting',
            checked: 'nothing',
            rule: 'A.greeting'
          }, { heard: '' });
        } else if (letter === 'B') {
          say(startB(), { heard: '' });
        } else if (letter === 'C') {
          say(startC(), { heard: '' });
        } else {
          say(startD(), { heard: '' });
        }
        if (input) {
          later(function () { input.focus({ preventScroll: true }); }, 260);
        }
      }, 220);
    }

    function reset() {
      clearTimers();
      LAB.booking = null;
      if (phone) phone.classList.remove('is-linking');
      setScene(LAB.scene, true);
      labBus.emit('reset', {});
    }

    /* ---------------------------------------------------------------- */
    /* wiring                                                           */
    /* ---------------------------------------------------------------- */
    on(form, 'submit', function (e) {
      e.preventDefault();
      var v = input ? input.value : '';
      if (input) input.value = '';
      handle(v, {});
    });

    if (scenWrap) {
      var scenBtns = qa('.scenario', scenWrap);
      scenBtns.forEach(function (btn) {
        on(btn, 'click', function () { setScene(btn.getAttribute('data-scene'), true); });
        on(btn, 'keydown', function (e) {
          var i = scenBtns.indexOf ? scenBtns.indexOf(btn) : -1;
          if (e.key === 'ArrowDown' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
            e.preventDefault();
            var d = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : -1;
            var next = scenBtns[(i + d + scenBtns.length) % scenBtns.length];
            next.focus();
            setScene(next.getAttribute('data-scene'), true);
          } else if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setScene(btn.getAttribute('data-scene'), true);
          }
        });
      });
    }

    qa('[data-lab-reset]', section).forEach(function (b) {
      on(b, 'click', function () { reset(); });
    });

    /* ---------------- clock ---------------- */
    function tick() {
      var d = new Date(), h = d.getHours(), m = d.getMinutes();
      var stamp = (((h + 11) % 12) + 1) + ':' + (m < 10 ? '0' + m : m);
      qa('[data-clock]', section).forEach(function (n) { n.textContent = stamp; });
    }
    tick();
    var clockId = setInterval(tick, 30000);
    cleanups.push(function () { clearInterval(clockId); });

    /* ---------------- phone tilt ---------------- */
    var fine = window.matchMedia ? window.matchMedia('(hover:hover) and (pointer:fine)').matches : false;
    if (phone && fine && !reduced) {
      var move = function (e) {
        var r = phone.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        phone.style.transform = 'rotateY(' + (px * 9).toFixed(2) + 'deg) rotateX(' + (-py * 6).toFixed(2) + 'deg)';
      };
      var leave = function () { phone.style.transform = ''; };
      on(phone, 'pointermove', move, { passive: true });
      on(phone, 'pointerleave', leave, { passive: true });
    }

    /* ---------------- external routes ---------------- */
    on(document, 'specter:lab-scenario', function (e) {
      setScene(e.detail, true);
    });

    var sceneParam = (window.location.search.match(/[?&]scene=([ABCD])\b/) || [])[1] || window.__specterLabScenario || '';
    if (sceneParam) setScene(sceneParam, true);
    else setScene('A', true);

    /* ---------------- public API ---------------- */
    window.__specterLab = {
      setScene: setScene,
      reset: reset,
      handle: function (text, opts) { handle(text, opts || {}); },
      getState: function () {
        return {
          scene: LAB.scene,
          busy: LAB.busy,
          type: LAB.type,
          name: displayName(),
          booking: LAB.booking ? JSON.parse(JSON.stringify(LAB.booking)) : null,
          ctx: JSON.parse(JSON.stringify(LAB.ctx))
        };
      },
      setBusiness: function (type, name) { applyBusiness(type || 'dental', name || ''); },
      bus: labBus,
      SPECTER_WA: SPECTER_WA
    };

    /* ---------------- part 2 modules ---------------- */
    var labCtx = {
      section: section,
      wa: SPECTER_WA,
      bus: labBus,
      scene: function () { return LAB.scene; },
      type: function () { return LAB.type; },
      name: function () { return displayName(); },
      preset: preset,
      setScene: setScene,
      later: later,
      timers: function () { return timers; },
      markComplete: function () { /* CTA listens to bus events directly */ }
    };

    labOwnerInit(labCtx);
    labCtaInit(labCtx);
    labGhostInit(labCtx);
    labPropInit(labCtx);
  }
  /* ===================================================================== */
  /* WORK — live viewer + coverflow carousel                              */
  /* ===================================================================== */
  function initWork() {
    var viewer = q('[data-viewer]');
    if (!viewer) return;
    if (S) S.PROJECTS = PROJECTS;
    if (window.SPECTER) window.SPECTER.PROJECTS = PROJECTS;

    var track = q('[data-car-track]');
    var viewport = q('[data-car-viewport]');
    var frame = q('[data-viewer-frame]');
    var nameEl = q('[data-viewer-name]');
    var typeEl = q('[data-viewer-type]');
    var urlEl = q('[data-viewer-url]');
    var openTab = q('[data-open-tab]');
    var fallback = q('[data-fallback]');
    var fallbackLink = q('[data-fallback-link]');
    var shimmer = q('[data-shimmer]');
    var shot = q('[data-viewer-shot]');
    var idleEl = q('[data-idle]');
    var idleChips = q('[data-idle-chips]');
    var idle = true;          /* nothing chosen yet: show the general screen */
    var viewBox = q('.browser__view');
    var viewBtns = qa('button[data-view]');
    var shotFailed = false;
    var quick = q('[data-viewer-quick]');
    var stage = q('.viewer__stage');
    var loadTimer = null;
    var activeIdx = 0;
    var built = false;

    function projectCard(p, i) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'proj';
      btn.setAttribute('data-idx', i);
      btn.setAttribute('aria-label', 'Preview ' + p.name);
      var host = '';
      try { host = new URL(p.url).hostname.replace(/^www\./, ''); } catch (e) { host = p.url; }
      btn.innerHTML =
        '<span class="proj__top"><span class="proj__idx">' + String(i + 1).padStart(2, '0') + '</span>' +
        '<span class="proj__type">' + p.type + '</span></span>' +
        '<span><span class="proj__name">' + p.name + '</span>' +
        '<span class="proj__url" style="display:block;margin-top:6px">' + host + '</span></span>' +
        '<span class="proj__mark" aria-hidden="true">Preview ↗</span>';
      btn.addEventListener('click', function () {
        if (i === activeIdx) { openViewer(i); return; }
        activeIdx = i;
        paintCarousel();
        openViewer(i);
      });
      return btn;
    }

    function buildCarousel() {
      if (!track) return;
      track.innerHTML = '';
      PROJECTS.forEach(function (p, i) { track.appendChild(projectCard(p, i)); });
      built = true;
      paintCarousel(true);
    }

    function paintCarousel(instant) {
      if (!track) return;
      var cards = qa('.proj', track);
      var vp = viewport ? viewport.getBoundingClientRect().width : 0;
      var active = cards[activeIdx];
      if (!active) return;
      var cw = active.getBoundingClientRect().width || 260;
      var gap = 16;
      // centre the active card inside the viewport
      var offset = active.offsetLeft - (vp / 2 - cw / 2);
      var maxOffset = Math.max(0, track.scrollWidth - vp);
      offset = clamp(offset, 0, maxOffset);

      if (reduced || instant) {
        track.style.transform = 'translate3d(' + (-offset) + 'px,0,0)';
      } else {
        gsap.to(track, { x: -offset, duration: 0.7, ease: 'power3.out' });
      }

      cards.forEach(function (c, i) {
        if (idle) {   /* nothing selected: every card looks the same */
          c.classList.remove('is-active');
          c.setAttribute('aria-current', 'false');
          c.style.transform = 'none';
          c.style.opacity = '1';
          return;
        }
        var d = i - activeIdx;
        c.classList.toggle('is-active', d === 0);
        c.setAttribute('aria-current', d === 0 ? 'true' : 'false');
        var off = clamp(d, -2, 2);
        if (reduced) {
          c.style.transform = 'none';
          c.style.opacity = d === 0 ? '1' : '.55';
        } else {
          c.style.transform = 'translateZ(' + (d === 0 ? 60 : -Math.abs(off) * 34) + 'px) rotateY(' + (d === 0 ? 0 : (off > 0 ? -16 : 16) * Math.min(Math.abs(off), 2)) + 'deg) scale(' + (d === 0 ? 1 : 0.9) + ')';
          c.style.opacity = String(d === 0 ? 1 : Math.max(0.35, 0.72 - Math.abs(off) * 0.16));
        }
      });
    }

    /* snapshot image of the site (WordPress mshots), shown under the live frame */
    function shotUrl(u) {
      var mobile = stage && stage.getAttribute('data-mode') === 'mobile';
      return 'https://s0.wp.com/mshots/v1/' + encodeURIComponent(u) + '?w=' + (mobile ? 600 : 1280) + '&h=' + (mobile ? 1130 : 720);
    }
    function setView(mode) {
      if (viewBox) viewBox.setAttribute('data-view', mode);
      viewBtns.forEach(function (b) {
        var onb = b.getAttribute('data-view') === mode;
        b.classList.toggle('is-on', onb);
        b.setAttribute('aria-pressed', onb ? 'true' : 'false');
      });
      if (mode === 'snapshot') {
        clearTimeout(loadTimer);
        if (shimmer) shimmer.classList.add('is-off');
        if (fallback) fallback.hidden = true;
      }
    }
    /* a browser/host that forbids framing reports it here (CSP); fall back at once */
    document.addEventListener('securitypolicyviolation', function (e) {
      var d = e.effectiveDirective || e.violatedDirective || '';
      if (/frame|child/.test(d)) { setView('snapshot'); if (fallback) fallback.hidden = false; }
    });

    function openViewer(i) {
      var p = PROJECTS[i];
      if (!p) return;
      activeIdx = i;
      idle = false;
      if (idleEl) idleEl.hidden = true;
      if (openTab) openTab.hidden = false;
      if (shot) { shot.removeAttribute('hidden'); shot.src = shotUrl(p.url); }
      setView(p.embed === false ? 'snapshot' : 'live');
      if (p.embed === false && fallback) fallback.hidden = false;
      if (nameEl) nameEl.textContent = p.name;
      if (typeEl) typeEl.textContent = p.type;
      if (urlEl) urlEl.textContent = p.url.replace(/^https?:\/\//, '');
      if (openTab) openTab.href = p.url;
      if (fallbackLink) fallbackLink.href = p.url;
      if (fallback && p.embed !== false) fallback.hidden = true;
      if (frame) {
        frame.classList.remove('is-loaded');
        frame.src = (p.embed === false) ? 'about:blank' : p.url;
      }
      if (shimmer) shimmer.classList.remove('is-off');
      clearTimeout(loadTimer);
      loadTimer = setTimeout(showFallback, 9000);
      paintCarousel();
    }

    /* general screen shown before any project is chosen: nothing is loaded */
    function showIdle() {
      idle = true;
      clearTimeout(loadTimer);
      if (idleEl) idleEl.hidden = false;
      if (nameEl) nameEl.textContent = 'Choose a project';
      if (typeEl) typeEl.textContent = PROJECTS.length + ' live sites';
      if (urlEl) urlEl.textContent = 'Select a project below to preview it here';
      if (openTab) openTab.hidden = true;
      if (shimmer) shimmer.classList.add('is-off');
      if (fallback) fallback.hidden = true;
      if (shot) { shot.setAttribute('hidden', ''); shot.removeAttribute('src'); }
      paintCarousel(true);
    }

    function showFallback() {
      if (shimmer) shimmer.classList.add('is-off');
      if (frame) frame.classList.remove('is-loaded');
      setView('snapshot');
      if (fallback) fallback.hidden = false;
    }
    viewBtns.forEach(function (b) {
      if (b.tagName !== 'BUTTON') return;
      on(b, 'click', function () {
        var m = b.getAttribute('data-view');
        setView(m);
        if (m === 'live' && fallback) fallback.hidden = true;
      });
    });

    if (frame) {
      frame.addEventListener('load', function () {
        if (frame.getAttribute('src') === 'about:blank') return;
        // A cross-origin load event still fires even when embedding is blocked.
        // We treat a load as success only if it arrives promptly.
        clearTimeout(loadTimer);
        if (shimmer) shimmer.classList.add('is-off');
        if (fallback) fallback.hidden = true;
        frame.classList.add('is-loaded');
      });
    }

    /* mode toggle */
    qa('[data-mode]').forEach(function (btn) {
      if (btn.tagName !== 'BUTTON') return;
      on(btn, 'click', function () {
        var mode = btn.getAttribute('data-mode');
        if (stage) stage.setAttribute('data-mode', mode);
        if (shot && PROJECTS[activeIdx]) shot.src = shotUrl(PROJECTS[activeIdx].url);
        qa('[data-mode]').forEach(function (b) {
          if (b.tagName !== 'BUTTON') return;
          var on = b.getAttribute('data-mode') === mode;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      });
    });

    /* arrows + keys + drag */
    qa('[data-car-prev]').forEach(function (b) {
      on(b, 'click', function () {
        activeIdx = (activeIdx - 1 + PROJECTS.length) % PROJECTS.length;
        paintCarousel();
        openViewer(activeIdx);
      });
    });
    qa('[data-car-next]').forEach(function (b) {
      on(b, 'click', function () {
        activeIdx = (activeIdx + 1) % PROJECTS.length;
        paintCarousel();
        openViewer(activeIdx);
      });
    });

    if (viewport) {
      on(viewport, 'keydown', function (e) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          activeIdx = (activeIdx + 1) % PROJECTS.length;
          paintCarousel(); openViewer(activeIdx);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          activeIdx = (activeIdx - 1 + PROJECTS.length) % PROJECTS.length;
          paintCarousel(); openViewer(activeIdx);
        }
      });
    }

    if (track) {
      var startX = 0, startY = 0, dragging = false, moved = false;
      on(track, 'pointerdown', function (e) {
        if (e.target.closest('.proj') && e.pointerType === 'mouse') { /* allow click */ }
        dragging = true; moved = false;
        startX = e.clientX; startY = e.clientY;
      });
      on(track, 'pointermove', function (e) {
        if (!dragging) return;
        var dx = e.clientX - startX;
        var dy = e.clientY - startY;
        if (!moved && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) {
          moved = true;
          track.classList.add('is-dragging');
          track.setPointerCapture && track.setPointerCapture(e.pointerId);
        }
        if (moved) e.preventDefault();
      });
      on(track, 'pointerup', function (e) {
        if (!dragging) return;
        dragging = false;
        track.classList.remove('is-dragging');
        var dx = e.clientX - startX;
        if (moved && Math.abs(dx) > 40) {
          activeIdx = clamp(activeIdx + (dx < 0 ? 1 : -1), 0, PROJECTS.length - 1);
          paintCarousel();
          openViewer(activeIdx);
        }
        moved = false;
      });
      on(track, 'pointercancel', function () { dragging = false; track.classList.remove('is-dragging'); });
    }

    var resizeRaf = null;
    on(window, 'resize', function () {
      if (resizeRaf) return;
      resizeRaf = setTimeout(function () {
        resizeRaf = null;
        paintCarousel(true);
      }, 140);
    }, { passive: true });

    /* quick links */
    if (quick) {
      PROJECTS.forEach(function (p) {
        var a = document.createElement('a');
        a.href = p.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.textContent = p.name;
        quick.appendChild(a);
      });
    }

    buildCarousel();

    /* name chips on the general screen */
    if (idleChips) {
      PROJECTS.forEach(function (p, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.textContent = p.name;
        b.addEventListener('click', function () { activeIdx = i; paintCarousel(); openViewer(i); });
        idleChips.appendChild(b);
      });
    }
    showIdle();

    /* pause the iframe's timer when offscreen */
    if ('IntersectionObserver' in window && stage) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (!e.isIntersecting) clearTimeout(loadTimer);
        });
      }, { rootMargin: '120px' });
      io.observe(stage);
      cleanups.push(function () { io.disconnect(); });
    }

    /* row spotlight */
    var table = q('[data-spotlight]');
    if (table) {
      on(table, 'pointermove', function (e) {
        var r = table.getBoundingClientRect();
        table.style.setProperty('--sx', (e.clientX - r.left) + 'px');
        table.style.setProperty('--sy', (e.clientY - r.top) + 'px');
      }, { passive: true });
    }
  }

  /* ===================================================================== */
  /* RAG WALKTHROUGH                                                      */
  /* ===================================================================== */
  function initRag() {
    var graph = q('[data-rag-graph]');
    if (!graph) return;
    var links = q('[data-rag-links]');
    var runBtn = q('[data-rag-run]');
    var answerEl = q('[data-rag-answer]');
    var sources = q('[data-rag-sources]');
    var sourceChips = sources ? qa('.chip', sources) : [];
    var queryEl = q('[data-rag-query]');
    var steps = qa('.rag__step');
    var nodes = qa('.rag__node');
    var hub = q('.rag__hub');
    var running = false;
    var dot = null;

    var SVGNS = 'http://www.w3.org/2000/svg';

    /* One source of truth for the demo copy. Typed once, never re-read
       from the DOM. Plain '&' so it matches the rendered textContent. */
    var QUERY = 'Do you do root canal treatment? What does it cost and can I book?';
    var FOCUS = ['Root canal', 'Fees & payments', 'Appointments'];
    var ANSWER = 'Yes — we do root canal treatment at NovaSmile Dental Care. It is \u20b95,500 per tooth in this demo dataset. A consultation first confirms whether a root canal is the right option. Appointments run Monday to Saturday, 9:00 am to 7:00 pm, and the front desk can book you in.';
    var IDLE = 'Press \u201cRun a sample query\u201d to watch the answer assemble from your knowledge base.';

    /* Lookups built from attributes — never from string-built selectors,
       so names containing & or quotes can never break a query. */
    var byName = {};
    nodes.forEach(function (n) {
      var key = n.getAttribute('data-node') || n.textContent.trim();
      byName[key] = n;
      n.__line = null;
    });

    /* Every timer lives in one array so reset() can always kill the run. */
    var timers = [];
    function later(fn, ms) {
      var id = window.setTimeout(fn, ms);
      timers.push(id);
      return id;
    }
    function clearTimers() {
      for (var i = 0; i < timers.length; i++) window.clearTimeout(timers[i]);
      timers = [];
    }

    /* ---------------- layout ---------------- */
    function layout() {
      var r = graph.getBoundingClientRect();
      var w = r.width, h = r.height;
      if (!w || !h) return;                 /* not laid out yet — skip */

      var cx = w / 2, cy = h / 2;
      var rad = Math.min(w, h) * 0.37;
      var pad = 5;

      nodes.forEach(function (n, i) {
        var a = (-90 + i * 40) * Math.PI / 180;
        var hw = n.offsetWidth / 2, hh = n.offsetHeight / 2;
        var x = cx + Math.cos(a) * rad;
        var y = cy + Math.sin(a) * rad;
        /* keep each pill fully inside the box (matters <= 480px) */
        x = Math.max(hw + pad, Math.min(w - hw - pad, x));
        y = Math.max(hh + pad, Math.min(h - hh - pad, y));
        n.setAttribute('data-hx', String(x));
        n.setAttribute('data-hy', String(y));
        n.style.left = x + 'px';
        n.style.top = y + 'px';
      });
      if (hub) { hub.style.left = cx + 'px'; hub.style.top = cy + 'px'; }

      if (!links) return;
      links.innerHTML = '';
      dot = null;
      links.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
      nodes.forEach(function (n) {
        var line = document.createElementNS(SVGNS, 'line');
        line.setAttribute('x1', cx);
        line.setAttribute('y1', cy);
        line.setAttribute('x2', parseFloat(n.style.left) || cx);
        line.setAttribute('y2', parseFloat(n.style.top) || cy);
        line.setAttribute('data-for', n.getAttribute('data-node') || '');
        links.appendChild(line);
        n.__line = line;
      });
    }

    layout();
    if ('ResizeObserver' in window) {
      var ro = new ResizeObserver(function () { layout(); });
      ro.observe(graph);
      cleanups.push(function () { ro.disconnect(); });
    } else {
      on(window, 'resize', layout, { passive: true });
    }

    /* Fonts change pill widths — measure again once they are ready. */
    if (document.fonts && document.fonts.ready && document.fonts.ready.then) {
      document.fonts.ready.then(function () { layout(); });
    }

    /* And once more when the graph first becomes visible. */
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (entries) {
        for (var i = 0; i < entries.length; i++) {
          if (entries[i].isIntersecting) {
            layout();
            io.disconnect();
            return;
          }
        }
      }, { threshold: 0.25 });
      io.observe(graph);
      cleanups.push(function () { io.disconnect(); });
    }

    /* ---------------- state ---------------- */
    function setStep(n) {
      steps.forEach(function (s) {
        var v = parseInt(s.getAttribute('data-step'), 10);
        s.classList.toggle('is-lit', v <= n);   /* earlier steps stay lit */
      });
    }

    function reset() {
      clearTimers();
      running = false;

      nodes.forEach(function (n) {
        n.classList.remove('is-lit');
        /* restore the home position captured by layout() */
        var hx = n.getAttribute('data-hx');
        var hy = n.getAttribute('data-hy');
        if (hx !== null && hy !== null) {
          n.style.left = hx + 'px';
          n.style.top = hy + 'px';
        }
        if (n.__line) n.__line.classList.remove('is-lit');
      });

      if (dot) {
        dot.style.opacity = '0';
        dot.setAttribute('cx', '0');
        dot.setAttribute('cy', '0');
      }
      if (sources) {
        sources.hidden = true;
        sourceChips.forEach(function (c) {
          c.classList.remove('is-pop');
          c.style.transitionDelay = '';
        });
      }
      if (answerEl) answerEl.textContent = IDLE;
      if (queryEl) queryEl.textContent = QUERY;
      if (runBtn) {
        runBtn.textContent = 'Run a sample query';
        runBtn.disabled = false;
      }
      setStep(0);
    }

    function focusNode(name) {
      var n = byName[name];
      if (!n) return;
      n.classList.add('is-lit');
      if (n.__line) n.__line.classList.add('is-lit');

      var hx = parseFloat(n.getAttribute('data-hx'));
      var hy = parseFloat(n.getAttribute('data-hy'));
      if (isNaN(hx) || isNaN(hy)) return;    /* layout has not run yet */

      var cx = parseFloat(hub && hub.style.left) || 0;
      var cy = parseFloat(hub && hub.style.top) || 0;
      /* always lerp from HOME, so repeat runs are identical */
      n.style.left = (hx + (cx - hx) * 0.36) + 'px';
      n.style.top = (hy + (cy - hy) * 0.36) + 'px';
    }

    /* ---------------- motion ---------------- */
    function ensureDot() {
      if (!links) return null;
      if (!dot) {
        dot = document.createElementNS(SVGNS, 'circle');
        dot.setAttribute('r', '3.2');
        dot.setAttribute('class', 'rag__dot');
        dot.style.opacity = '0';
        links.appendChild(dot);
      }
      return dot;
    }

    /* Walk a pulse along a list of points: question -> hub -> each match. */
    function travel(points, done) {
      var c = ensureDot();
      if (!c || !gsap || reduced || points.length < 2) {
        if (done) done();
        return;
      }
      c.style.opacity = '1';
      var i = 0;
      function hop() {
        if (i >= points.length - 1) {
          gsap.to(c, {
            opacity: 0, duration: 0.24,
            onComplete: function () { if (done) done(); }
          });
          return;
        }
        var a = points[i], b = points[i + 1];
        c.setAttribute('cx', a[0]);
        c.setAttribute('cy', a[1]);
        var dx = b[0] - a[0], dy = b[1] - a[1];
        var dist = Math.sqrt(dx * dx + dy * dy);
        gsap.to(c, {
          attr: { cx: b[0], cy: b[1] },
          duration: Math.max(0.22, dist / 700),
          ease: 'power1.inOut',
          onComplete: function () { i++; hop(); }
        });
      }
      hop();
    }

    /* Type word by word, with a caret, using tracked timeouts only. */
    function typeWords(el, text, delay, done) {
      if (!el) { if (done) done(); return; }
      var words = text.split(' ');
      var caret = document.createElement('span');
      caret.className = 'rag__caret';
      caret.setAttribute('aria-hidden', 'true');
      var i = 0;
      el.textContent = '';
      function step() {
        i++;
        el.textContent = words.slice(0, i).join(' ');
        if (i < words.length) {
          el.appendChild(caret);
          later(step, delay);
        } else if (done) {
          done();
        }
      }
      step();
    }

    function popSources() {
      if (!sources) return;
      sources.hidden = false;
      sourceChips.forEach(function (c, i) {
        c.classList.remove('is-pop');
        if (reduced) return;
        c.style.transitionDelay = (i * 0.1) + 's';
        void c.offsetWidth;              /* restart the animation */
        c.classList.add('is-pop');
      });
    }

    /* ---------------- run sequence ---------------- */
    function run() {
      if (running) return;
      reset();                            /* clears timers + restores state */
      running = true;

      if (runBtn) {
        runBtn.textContent = 'Running\u2026';
        runBtn.disabled = true;
      }

      function finish() {
        running = false;
        if (runBtn) {
          runBtn.textContent = 'Run again';
          runBtn.disabled = false;
        }
      }

      /* Reduced motion: jump to the finished state, no motion at all. */
      if (reduced) {
        if (queryEl) queryEl.textContent = QUERY;
        setStep(4);
        FOCUS.forEach(function (name) { focusNode(name); });
        if (answerEl) answerEl.textContent = ANSWER;
        popSources();
        finish();
        return;
      }

      function beginSteps() {
        later(function () { setStep(1); }, 120);

        later(function () {
          setStep(2);
          var cx = parseFloat(hub && hub.style.left) || 0;
          var cy = parseFloat(hub && hub.style.top) || 0;
          var pts = [[16, 20], [cx, cy]];
          for (var k = 0; k < FOCUS.length; k++) {
            var n = byName[FOCUS[k]];
            if (!n) continue;
            pts.push([
              parseFloat(n.getAttribute('data-hx')) || cx,
              parseFloat(n.getAttribute('data-hy')) || cy
            ]);
          }
          travel(pts, null);
          /* light each match as the pulse arrives */
          later(function () { focusNode(FOCUS[0]); }, 620);
          later(function () {
            focusNode(FOCUS[1]);
            focusNode(FOCUS[2]);
          }, 1250);
        }, 420);

        later(function () {
          setStep(3);
          if (!answerEl) {
            setStep(4);
            popSources();
            finish();
            return;
          }
          typeWords(answerEl, ANSWER, 45, function () {
            setStep(4);
            popSources();
            finish();
          });
        }, 2100);
      }

      if (!queryEl) { beginSteps(); return; }
      queryEl.textContent = '';
      typeWords(queryEl, QUERY, 22, beginSteps);
    }

    if (runBtn) on(runBtn, 'click', run);
    cleanups.push(clearTimers);
    reset();

    /* auto-run once on first view */
    if (ST && !reduced) {
      ST.create({
        trigger: graph, start: 'top 75%', once: true,
        onEnter: function () { later(run, 420); }
      });
    }
  }

  /* ===================================================================== */
  /* INIT                                                                 */
  /* ===================================================================== */
  function init(api) {
    S = api || window.SPECTER || null;
    if (!S) { console.warn('[Specter] Step 2 needs window.SPECTER'); return; }
    gsap = S.gsap;
    ST = S.ScrollTrigger;
    reduced = !!S.reducedMotion;

    initMarquee();
    initManifesto();
    initSystems();
    initLab();
    initWork();
    initRag();

    if (ST) {
      setTimeout(function () { ST.refresh(); }, 400);
    }
  }

  window.SPECTER_PROJECTS = PROJECTS;
  window.SPECTER_STEP2_INIT = function (api) {
    // app.js sets window.SPECTER just before calling this hook.
    init(api || window.SPECTER);
  };
})();
