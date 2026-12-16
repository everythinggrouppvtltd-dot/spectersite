/* =========================================================================
   SPECTER AUTOMATIONS — app.js
   Global behaviour: loader, Lenis smooth scroll, shared rAF pump, header,
   menu, rail, scroll-spy, reveals, cursor, magnetic buttons, tilt cards,
   dividers, progress bar and the Step 2/3 hook API.

   -------------------------------------------------------------------------
   PUBLIC API — window.SPECTER
   -------------------------------------------------------------------------
   gsap              GSAP 3 instance
   ScrollTrigger     ScrollTrigger plugin (already registered)
   lenis             Lenis instance (or null when reduced motion / unsupported)
   raf(fn)           Register a per-frame callback; receives (dt, elapsed).
                     Returns an unsubscribe function. Never start your own rAF.
   tilt(el, opts)    Cursor-reactive 3D tilt + glow. opts: {max, scale}
   magnetic(el, opts) Magnetic pull toward the cursor. opts: {strength}
   revealWords(el, opts) Masked word-by-word reveal for a heading.
   scramble(el, opts) Text scramble-in for labels. opts: {delay}
   countUp(el, to, opts) Number counter. opts: {duration, decimals, suffix, prefix, from}
   openWhatsApp(text) Opens wa.me with the studio number + prefilled message.
   sweepTo(selector)  Diagonal light sweep then smooth-scrolls to the target.
   reducedMotion     boolean (honours prefers-reduced-motion + manual flag)
   refresh()         ScrollTrigger.refresh() (safe to call after DOM changes)
   hero              window.SPECTER_HERO (Three.js scene controller)
   -------------------------------------------------------------------------
   Step 2/3: at the end, window.SPECTER_STEP2_INIT() and
   window.SPECTER_STEP3_INIT() are called if they exist, then a refresh.
   ========================================================================= */
(function () {
  'use strict';

  var doc = document;
  var html = doc.documentElement;
  var body = doc.body;
  var gsap = window.gsap;
  var ScrollTrigger = window.ScrollTrigger;
  var LenisCtor = window.Lenis;
  var HERO = window.SPECTER_HERO;

  var reducedMQ = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reducedMotion = !!(reducedMQ && reducedMQ.matches);
  if (reducedMQ) html.classList.toggle('reduced-motion', reducedMotion);

  var lenis = null;
  var rafCallbacks = [];
  var lastTime = 0;
  var elapsed = 0;
  var heroVisible = true;
  var pageVisible = !doc.hidden;
  var heroStarted = false;
  var loaderDone = false;

  /* ============================ HELPERS ================================= */
  function q(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function isFinePointer() { return window.matchMedia && window.matchMedia('(pointer: fine)').matches; }

  /* ============================ RAF PUMP ================================ */
  function registerRaf(fn) {
    if (typeof fn !== 'function') return function () {};
    rafCallbacks.push(fn);
    return function () {
      var i = rafCallbacks.indexOf(fn);
      if (i > -1) rafCallbacks.splice(i, 1);
    };
  }

  function tick(time) {
    var dt = lastTime ? (time - lastTime) / 1000 : 0.016;
    lastTime = time;
    if (dt > 0.12) dt = 0.12;
    if (!pageVisible) { requestAnimationFrame(tick); return; }

    elapsed += dt;

    // Smooth scroll first so scroll-driven values are current this frame.
    if (lenis) lenis.raf(time);

    // Three.js hero only while visible.
    if (HERO && heroStarted && heroVisible) HERO.render(dt);

    for (var i = 0; i < rafCallbacks.length; i++) {
      try { rafCallbacks[i](dt, elapsed); } catch (e) { /* keep loop alive */ }
    }

    requestAnimationFrame(tick);
  }

  /* ============================ LOADER ================================== */
  var loaderEl = q('#loader');
  var loaderPct = q('#loaderPct');
  var loaderBar = q('#loaderBar');
  var loaderStatus = q('.loader__status');
  var loaderLetters = qa('.loader__word span');
  var loaderSkip = q('#loaderSkip');
  var loaderStart = performance.now();
  var loaderSkipped = false;

  function pad3(n) {
    n = Math.round(clamp(n, 0, 100));
    return (n < 10 ? '00' : n < 100 ? '0' : '') + n;
  }

  function setLoaderValue(p) {
    var v = clamp(p, 0, 1);
    if (loaderPct) loaderPct.textContent = pad3(v * 100);
    if (loaderBar) loaderBar.style.transform = 'scaleX(' + v.toFixed(4) + ')';
  }

  function animateLoaderLetters() {
    if (!loaderLetters.length) return;
    loaderLetters.forEach(function (s, i) {
      if (reducedMotion) { s.style.opacity = '1'; s.style.transform = 'none'; s.style.filter = 'none'; return; }
      setTimeout(function () {
        gsap.to(s, { opacity: 1, y: 0, filter: 'blur(0px)', duration: 0.85, ease: 'power3.out' });
      }, 120 + i * 58);
    });
  }

  function runLoader() {
    // QA / deep-link aid: ?intro=0 skips the intro loader. Normal visits always
    // see the full loader (≥1.8s).
    if (EMBEDDED || /[?&]intro=0\b/.test(window.location.search)) {
      loaderSkipped = true;
      if (loaderEl && loaderEl.parentNode) loaderEl.parentNode.removeChild(loaderEl);
      loaderEl = null;
      body.classList.remove('is-loading');
      var heroEl = q('.hero');
      if (heroEl) heroEl.classList.add('is-live');
      finishLoader(true);
      return;
    }

    if (!loaderEl) { finishLoader(true); return; }

    body.classList.add('is-loading');
    if (lenis) lenis.stop();
    animateLoaderLetters();

    var fake = 0;
    var startedAt = performance.now();
    var MIN_MS = reducedMotion ? 500 : 1900;

    var unraf = registerRaf(function () {
      var t = performance.now() - startedAt;
      var assets = HERO ? HERO.getLoadProgress() : 0;
      // Progress is a blend of real asset progress and a gentle time ramp, so
      // the counter never stalls at 0 while textures download.
      var timeRamp = clamp(t / 2400, 0, 1);
      var target = clamp(assets * 0.82 + timeRamp * 0.18, 0, 1);
      if (!loaderSkipped) fake = Math.max(fake, target);
      else fake = Math.min(1, fake + 0.09);

      // Hold at 96 until assets + minimum time are ready.
      var minElapsed = t >= MIN_MS;
      var assetsReady = !HERO || HERO.isReady() || assets >= 0.999 || t > MIN_MS + 4000;
      var canFinish = (minElapsed && assetsReady) || loaderSkipped;

      var display = canFinish ? fake : Math.min(fake, 0.96);
      setLoaderValue(display);

      if (loaderStatus) {
        if (display < 0.34) loaderStatus.textContent = 'Calibrating optics';
        else if (display < 0.68) loaderStatus.textContent = 'Loading surface data';
        else if (display < 0.94) loaderStatus.textContent = 'Placing satellites';
        else loaderStatus.textContent = 'Entering orbit';
      }

      if (canFinish && (display >= 0.999 || loaderSkipped || t > MIN_MS + 600)) {
        setLoaderValue(1);
        unraf();
        finishLoader(false);
      }
    });
  }

  function finishLoader(instant) {
    if (loaderDone) return;
    loaderDone = true;

    var go = function () {
      if (lenis) lenis.start();
      body.classList.remove('is-loading');
      loaderEl && loaderEl.classList.add('is-done');

      var hero = q('.hero');
      if (hero) hero.classList.add('is-live');

      // Reveal hero copy
      revealHero();

      // Remove loader node after the fade so it can't trap focus.
      setTimeout(function () {
        if (loaderEl && loaderEl.parentNode) loaderEl.parentNode.removeChild(loaderEl);
      }, 1400);

      // Deep link support: honour a hash once the loader is gone.
      handleDeepLink();
      if (ScrollTrigger) ScrollTrigger.refresh();
    };

    if (!loaderEl || instant || reducedMotion) {
      if (loaderEl) { loaderEl.style.opacity = '0'; loaderEl.style.transition = 'opacity .45s ease'; }
      if (loaderEl) loaderEl.style.pointerEvents = 'none';
      setTimeout(go, instant ? 0 : 260);
      return;
    }

    if (loaderBar) gsap.to(loaderBar, { scaleX: 1, duration: 0.4, ease: 'power2.out' });

    // Slow fade from black with the limb glow rising, then the headline.
    gsap.to(loaderEl, {
      opacity: 0,
      duration: 1.05,
      ease: 'power2.inOut',
      delay: 0.16,
      onComplete: go
    });
    gsap.to(q('.loader__inner'), { opacity: 0, y: -14, duration: 0.6, ease: 'power2.out' });
  }

  if (loaderSkip) {
    loaderSkip.addEventListener('click', function () {
      loaderSkipped = true;
      setLoaderValue(1);
      finishLoader(false);
    });
    loaderSkip.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); loaderSkipped = true; finishLoader(false); }
    });
  }

  /* ============================ HERO REVEAL ============================= */
  function revealHero() {
    var words = qa('.hero__title .word');
    var eyebrow = q('.hero__eyebrow');
    var sub = q('.hero__sub');
    var actions = qa('.hero__actions > *');
    var strip = q('.hero__strip');

    if (reducedMotion) {
      gsap.set(words, { yPercent: 0, opacity: 1 });
      gsap.set([eyebrow, sub, strip].concat(actions), { opacity: 1, y: 0 });
      revealSweep();
      return;
    }

    gsap.set(words, { yPercent: 118, opacity: 0 });
    var tl = gsap.timeline({ delay: 0.1 });
    tl.to(eyebrow, { opacity: 1, y: 0, duration: 0.7, ease: 'power2.out' }, 0)
      .to(words, {
        yPercent: 0, opacity: 1, duration: 1.05, ease: 'power3.out', stagger: 0.055
      }, 0.12)
      .to(sub, { opacity: 1, y: 0, duration: 0.9, ease: 'power2.out' }, 0.55)
      .to(actions, { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out', stagger: 0.06 }, 0.68)
      .to([strip], { opacity: 1, y: 0, duration: 0.8, ease: 'power2.out' }, 0.86);

    revealSweep();
  }

  function revealSweep() {
    var sweepWord = q('[data-sweep]');
    if (!sweepWord) return;
    if (reducedMotion) { sweepWord.style.backgroundPosition = '0% 50%'; return; }
    gsap.fromTo(sweepWord,
      { backgroundPosition: '100% 50%' },
      { backgroundPosition: '0% 50%', duration: 1.9, ease: 'power2.inOut', delay: 0.85 }
    );
  }

  /* ========================== SMOOTH SCROLL ============================= */
  /* Inside a preview/iframe, use native scrolling: Lenis' wheel/touch hijack and the
     blocking intro loader are what make embedded previews feel frozen. */
  var EMBEDDED = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();

  function initLenis() {
    if (reducedMotion || !LenisCtor || EMBEDDED) return;

    lenis = new LenisCtor({
      duration: 1.12,
      easing: function (t) { return Math.min(1, 1.001 - Math.pow(2, -10 * t)); },
      smoothWheel: true,
      wheelMultiplier: 1,
      touchMultiplier: 1.6,
      lerp: 0.14,
      syncTouch: false
    });

    if (ScrollTrigger) {
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.lagSmoothing(0);
    }
  }

  function scrollToSelector(sel, immediate) {
    var target = typeof sel === 'string' ? q(sel) : sel;
    if (!target) return;

    if (lenis) {
      lenis.scrollTo(target, {
        offset: 0,
        duration: reducedMotion ? 0 : 1.45,
        immediate: !!immediate,
        easing: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
      });
    } else {
      var top = target.getBoundingClientRect().top + window.pageYOffset - 4;
      window.scrollTo({ top: top, behavior: reducedMotion || immediate ? 'auto' : 'smooth' });
    }
  }

  /* Nav click sweep */
  var sweepEl = q('#navSweep');
  var sweepBusy = false;

  function sweepTo(selector) {
    if (!sweepEl || reducedMotion) { scrollToSelector(selector); return; }
    if (sweepBusy) return;
    sweepBusy = true;

    gsap.fromTo(sweepEl,
      { opacity: 0, xPercent: -18, yPercent: -14 },
      {
        opacity: 1, xPercent: 0, yPercent: 0, duration: 0.42, ease: 'power2.in',
        onComplete: function () {
          gsap.to(sweepEl, {
            xPercent: 18, yPercent: 14, opacity: 0, duration: 0.7, ease: 'power2.out',
            onComplete: function () { sweepBusy = false; }
          });
        }
      }
    );
    scrollToSelector(selector);
  }

  function handleDeepLink() {
    var hash = window.location.hash;
    if (!hash || hash === '#top') return;
    var target = null;
    try { target = q(hash); } catch (e) { target = null; }
    if (!target) return;
    setTimeout(function () { scrollToSelector(target, true); }, 220);
  }

  /* ============================== HEADER ================================ */
  var header = q('#header');
  var burger = q('#burger');
  var menu = q('#mobileMenu');
  var menuLinks = qa('.menu__list a');
  var lastScrollY = window.pageYOffset || 0;
  var menuOpen = false;

  function onScrollHeader() {
    if (!header) return;
    var y = window.pageYOffset || doc.documentElement.scrollTop || 0;
    header.classList.toggle('is-stuck', y > 40);

    if (!menuOpen) {
      if (y > 140 && y > lastScrollY + 5) header.classList.add('is-hidden');
      else if (y < lastScrollY - 5) header.classList.remove('is-hidden');
    }
    lastScrollY = y;
  }

  function openMenu() {
    if (!menu || menuOpen) return;
    menuOpen = true;
    menu.hidden = false;
    burger && burger.setAttribute('aria-expanded', 'true');
    burger && burger.setAttribute('aria-label', 'Close menu');
    header && header.classList.add('is-menu-open');
    body.style.overflow = 'hidden';
    if (lenis) lenis.stop();
    requestAnimationFrame(function () { menu.classList.add('is-open'); });
    var first = menuLinks[0];
    if (first) setTimeout(function () { first.focus({ preventScroll: true }); }, 420);
  }

  function closeMenu(restoreFocus) {
    if (!menu || !menuOpen) return;
    menuOpen = false;
    menu.classList.remove('is-open');
    burger && burger.setAttribute('aria-expanded', 'false');
    burger && burger.setAttribute('aria-label', 'Open menu');
    header && header.classList.remove('is-menu-open');
    body.style.overflow = '';
    if (lenis) lenis.start();
    setTimeout(function () { menu.hidden = true; }, 700);
    if (restoreFocus && burger) burger.focus({ preventScroll: true });
  }

  burger && burger.addEventListener('click', function () {
    menuOpen ? closeMenu(true) : openMenu();
  });

  menuLinks.forEach(function (link) {
    link.addEventListener('click', function () { closeMenu(false); });
  });

  doc.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && menuOpen) closeMenu(true);
    // trap focus in the menu
    if (e.key === 'Tab' && menuOpen) {
      var focusables = qa('a,button', menu).filter(function (el) { return el.offsetParent !== null; });
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  /* Intercept in-page anchors once (nav sweep + menu). */
  function bindAnchorSweep() {
    doc.addEventListener('click', function (e) {
      var a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a) return;
      var href = a.getAttribute('href');
      if (!href || href.length < 2) return;
      var target = null;
      try { target = q(href); } catch (err) { target = null; }
      if (!target) return;
      e.preventDefault();
      if (menuOpen) closeMenu(false);
      if (href === '#top') {
        if (lenis) lenis.scrollTo(0, { duration: reducedMotion ? 0 : 1.3 });
        else window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      } else {
        sweepTo(href);
      }
      /* the address-bar update is cosmetic: sandboxed previews (about:srcdoc
         frames) forbid it with a SecurityError, which must never surface */
      try { if (history.replaceState) history.replaceState(null, '', href); } catch (err) { /* ignore */ }
    });
  }

  /* ============================== RAIL ================================== */
  var rail = q('#rail');
  var railFill = q('#railFill');
  var railItems = qa('.rail__item');

  function initSpy() {
    if (!ScrollTrigger) return;

    // Show the rail after 70% of the first screen.
    if (rail) {
      ScrollTrigger.create({
        start: 'top -' + Math.round(window.innerHeight * 0.7) + 'px',
        end: 'max',
        onEnter: function () { rail.classList.add('is-shown'); },
        onLeaveBack: function () { rail.classList.remove('is-shown'); }
      });
    }

    var spyTargets = ['marquee', 'manifesto', 'systems', 'lab', 'property', 'work', 'crm', 'nfc', 'method', 'contact'];

    spyTargets.forEach(function (id) {
      var section = doc.getElementById(id);
      if (!section) return;
      ScrollTrigger.create({
        trigger: section,
        start: 'top 55%',
        end: 'bottom 45%',
        onToggle: function (self) {
          if (!self.isActive) return;
          setActive(id);
        }
      });
    });

    /* Safety net: pins created later (method, rag, property) change section
       heights after these triggers were measured. Re-derive the active
       section from live positions on scroll, so the rail can never lag. */
    var spyEls = spyTargets.map(function (id) { return doc.getElementById(id); }).filter(Boolean);
    var spyQueued = false;
    function spyCheck() {
      spyQueued = false;
      var mid = window.innerHeight * 0.5, hit = null;
      for (var i = 0; i < spyEls.length; i++) {
        var r = spyEls[i].getBoundingClientRect();
        if (r.top <= mid && r.bottom > mid) { hit = spyEls[i].id; break; }
      }
      if (hit) setActive(hit);
    }
    window.addEventListener('scroll', function () { if (!spyQueued) { spyQueued = true; requestAnimationFrame(spyCheck); } }, { passive: true });
    setTimeout(spyCheck, 1200);

    // Footer has no numbered nav item; clear the "Start" highlight is not wanted,
    // so contact stays active into the footer.
  }

  function setActive(id) {
    qa('.nav__link').forEach(function (a) {
      var active = a.getAttribute('href') === '#' + id;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
    railItems.forEach(function (a) {
      var active = a.getAttribute('data-rail') === id;
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    });
  }

  /* ============================ PROGRESS ================================ */
  var progressBar = q('#scrollProgress');
  var railUnraf = null;

  function initProgress() {
    var update = function () {
      var h = doc.documentElement.scrollHeight - window.innerHeight;
      var p = h > 0 ? clamp((window.pageYOffset || 0) / h, 0, 1) : 0;
      if (progressBar) progressBar.style.transform = 'scaleX(' + p.toFixed(4) + ')';

      if (rail && railItems.length > 1) {
        if (railFill) railFill.style.transform = 'scaleY(' + p.toFixed(4) + ')';
      }
    };

    railUnraf = registerRaf(update);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    update();
  }

  /* ========================= EARTH TRAVEL + HERO SCROLL ================== */
  function initHeroScroll() {
    var hero = q('.hero');
    if (!hero) return;

    var stageEl = q('#earthStage');
    var manifesto = q('#manifesto');

    /* heritage: the planisphere marked html.has-gl and the hero as live */
    html.classList.add('has-gl');
    if (stageEl) stageEl.classList.add('is-live');

    // visibility gating for the Three loop. The globe now travels the whole
    // page behind the slit windows, so it only stops when the tab is hidden
    // or the page is at the very top of its own travel.
    heroVisible = true;
    window.addEventListener('scroll', function () {
      // always on: earth-share.js decides where the planet sits
      heroVisible = true;
    }, { passive: true });

    if (reducedMotion) {
      if (HERO) HERO.setTravel(0);
      return;
    }

    /* Hero-only trigger: copy fade, cue, vignette — the old feel. */
    gsap.timeline({
      scrollTrigger: {
        trigger: hero,
        start: 'top top',
        end: 'bottom top',
        scrub: 1.1,
        onUpdate: function (self) { if (HERO) HERO.setScroll(self.progress); }
      }
    })
      .to('.hero__content', { yPercent: -6, opacity: 0.35, ease: 'none' }, 0)
      .to('.scroll-cue, .hero__edge-meta', { opacity: 0, ease: 'none' }, 0)
      .to('.hero__vignette', { opacity: 0, ease: 'none' }, 0.15)
      .to('.hero__scan', { opacity: 0, ease: 'none' }, 0.15);

    /* Travel trigger: page top -> bottom of the manifesto. Scrub 1.2 gives
       the silky lag; the render loop then eases toward the targets. */
    var travelProxy = { p: 0 };
    var travelST = ScrollTrigger.create({
      trigger: hero,
      start: 'top top',
      endTrigger: manifesto || hero,
      end: 'bottom bottom',
      scrub: 1.2,
      onUpdate: function (self) {
        travelProxy.p = self.progress;
        if (HERO) HERO.setTravel(self.progress);
        if (stageEl) {
          // hand pointer control back once the hero is scrolled away
          if (self.progress > 0.06) stageEl.classList.remove('is-hero');
          else stageEl.classList.add('is-hero');
        }
      }
    });

    /* The globe is now a page-wide object, so the stage never hides past
       the manifesto. earth-share.js drives where it sits from here down. */
    var onGoneScroll = function () {
      if (!stageEl) return;
      if (stageEl.classList.contains('is-gone')) stageEl.classList.remove('is-gone');
    };
    registerRaf(onGoneScroll);
    onGoneScroll();

    if (HERO) {
      HERO.setTravel(0);
      HERO.setScroll(0);
    }

    /* QA aid: ?travel=0.72 freezes the travel at that progress so the
       settled horizon can be inspected without scrolling. */
    var fixedTravel = /[?&]travel=([\d.]+)/.exec(window.location.search);
    if (fixedTravel && HERO) {
      var fp = clamp(parseFloat(fixedTravel[1]) || 0, 0, 1);
      HERO.setTravel(fp);
      if (stageEl) stageEl.classList.remove('is-hero');
      travelST.disable(false);
      // park the viewport over the settled end of the manifesto
      var track = manifesto ? manifesto.querySelector('.mf-track') : null;
      if (manifesto && track) {
        var box = manifesto.getBoundingClientRect();
        var top = (window.pageYOffset || 0) + box.top;
        var span = Math.max(1, track.offsetHeight - window.innerHeight);
        window.scrollTo(0, top + span * 0.62);
      }
    }
  }

  /* ============================ WORD HELPERS =========================== */
  function splitWords(el) {
    if (!el) return [];
    if (el.dataset.split === '1' && el.__words) return el.__words;
    var nodes = Array.prototype.slice.call(el.childNodes);
    var out = [];
    el.textContent = '';
    nodes.forEach(function (node) {
      if (node.nodeType === 3) {
        var parts = node.textContent.split(/(\s+)/);
        parts.forEach(function (part) {
          if (!part) return;
          if (/^\s+$/.test(part)) { el.appendChild(doc.createTextNode(' ')); return; }
          var wrap = doc.createElement('span');
          wrap.className = 'rw';
          wrap.style.display = 'inline-block';
          wrap.style.overflow = 'hidden';
          wrap.style.verticalAlign = 'top';
          var inner = doc.createElement('span');
          inner.style.display = 'inline-block';
          inner.textContent = part;
          wrap.appendChild(inner);
          el.appendChild(wrap);
          out.push(inner);
        });
      } else {
        el.appendChild(node);
      }
    });
    el.dataset.split = '1';
    el.__words = out;
    return out;
  }

  function revealWords(el, opts) {
    if (!el) return null;
    opts = opts || {};
    if (reducedMotion) { gsap.set(el, { opacity: 1 }); return null; }
    var words = splitWords(el);
    gsap.set(words, { yPercent: 116, opacity: 0 });
    return gsap.to(words, {
      yPercent: 0, opacity: 1, duration: 0.95, ease: 'power3.out',
      stagger: opts.stagger || 0.04, delay: opts.delay || 0,
      scrollTrigger: opts.scroll === false ? undefined : { trigger: el, start: 'top 86%' }
    });
  }

  function scramble(el, opts) {
    if (!el) return;
    opts = opts || {};
    var finalText = el.dataset.scrambleText || el.textContent;
    el.dataset.scrambleText = finalText;
    if (reducedMotion) { el.textContent = finalText; return; }

    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789/—';
    var run = function () {
      var frame = 0;
      var total = Math.max(18, Math.min(36, finalText.length * 2));
      var timer = null;
      var step = function () {
        frame++;
        var reveal = Math.floor((frame / total) * finalText.length);
        var out = '';
        for (var i = 0; i < finalText.length; i++) {
          if (i < reveal || finalText[i] === ' ') out += finalText[i];
          else out += chars[(Math.random() * chars.length) | 0];
        }
        el.textContent = out;
        if (frame >= total) { el.textContent = finalText; if (timer) clearInterval(timer); return; }
      };
      step();
      timer = setInterval(step, 32);
    };

    if (opts.scroll !== false && ScrollTrigger) {
      ScrollTrigger.create({ trigger: el, start: 'top 92%', once: true, onEnter: run });
    } else {
      setTimeout(run, opts.delay || 0);
    }
  }

  function countUp(el, to, opts) {
    if (!el) return;
    opts = opts || {};
    var from = opts.from || 0;
    var dur = opts.duration || 1.6;
    var dec = opts.decimals || 0;
    var suffix = opts.suffix || '';
    var prefix = opts.prefix || '';
    var obj = { v: from };
    var render = function () {
      el.textContent = prefix + obj.v.toFixed(dec) + suffix;
    };
    render();
    if (reducedMotion) { el.textContent = prefix + Number(to).toFixed(dec) + suffix; return; }
    gsap.to(obj, {
      v: to, duration: dur, ease: 'power2.out',
      onUpdate: render,
      scrollTrigger: opts.scroll === false ? undefined : { trigger: el, start: 'top 90%', once: true }
    });
  }

  /* ============================ TILT ====================================
     The magnetic pull now lives in cursor.js (it shares the pointer state
     with the ring). Only the tilt cards are handled here. */
  function initTiltDelegates() {
    if (!isFinePointer() || reducedMotion) return;
    qa('.tilt-card').forEach(attachTilt);
    qa('[data-tilt]').forEach(attachTilt);
  }

  function attachTilt(el) {
    if (!el || el.__tiltBound) return;
    el.__tiltBound = true;
    var max = parseFloat(el.getAttribute('data-tilt-max') || '7');

    var onMove = function (e) {
      var r = el.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width;
      var py = (e.clientY - r.top) / r.height;
      el.style.setProperty('--mx', (px * 100).toFixed(1) + '%');
      el.style.setProperty('--my', (py * 100).toFixed(1) + '%');
      el.style.transform = 'perspective(900px) rotateX(' + ((0.5 - py) * max).toFixed(2) + 'deg) rotateY(' + ((px - 0.5) * max).toFixed(2) + 'deg)';
    };
    var onLeave = function () {
      el.style.transform = 'perspective(900px) rotateX(0deg) rotateY(0deg)';
    };
    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave, { passive: true });
    el.__tiltCleanup = function () {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
    };
  }

  /* Magnetic pull is handled by cursor.js (see pullMagnet there. It already
     owns the pointer position, so it does not bind a second pointermove
     listener to every button.) */

  /* =========================== WHATSAPP ================================= */
  var WA_NUMBER = '919513578910';
  function openWhatsApp(text) {
    var msg = text || "Hi Specter Automations, I'd like to talk about a project.";
    var url = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(msg);
    window.open(url, '_blank', 'noopener');
  }

  /* ========================== DIVIDERS / REVEALS ======================== */
  function initDividers() {
    qa('[data-divider]').forEach(function (d) {
      if (!ScrollTrigger) return;
      ScrollTrigger.create({
        trigger: d, start: 'top 92%', once: true,
        onEnter: function () {
          d.classList.add('is-glint');
          setTimeout(function () { d.classList.remove('is-glint'); }, 2800);
        }
      });
    });
  }

  function initSectionLabels() {
    qa('[data-scramble]').forEach(function (el) {
      if (!el.dataset.scrambleText) el.dataset.scrambleText = el.textContent;
      scramble(el, {});
    });
  }

  function initGlobalReveals() {
    if (reducedMotion) {
      gsap.set(['.hero__sub', '.hero__actions > *', '.hero__strip', '.hero__eyebrow'], { opacity: 1, y: 0 });
      return;
    }
    // The hero owns its own timeline; everything else fades in as it enters.
    gsap.utils.toArray('.shell').forEach(function (el) {
      gsap.from(el, {
        opacity: 0, y: 26, duration: 0.9, ease: 'power3.out',
        scrollTrigger: { trigger: el, start: 'top 90%', once: true }
      });
    });
  }

  /* ========================= BACK TO TOP ================================ */
  function bindBackToTop() {
    qa('[data-back-to-top]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (lenis) lenis.scrollTo(0, { duration: reducedMotion ? 0 : 1.5 });
        else window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
      });
    });
  }

  /* ============================= BOOT ================================== */
  function boot() {
    if (!gsap) { console.error('[Specter] GSAP not loaded'); return; }
    if (ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

    // reduced-motion preference can change at runtime
    if (reducedMQ && reducedMQ.addEventListener) {
      reducedMQ.addEventListener('change', function (e) {
        reducedMotion = e.matches;
        html.classList.toggle('reduced-motion', reducedMotion);
        if (ScrollTrigger) ScrollTrigger.refresh();
      });
    }

    // Three.js scene must be built before the loader reads its progress.
    if (HERO) {
      try {
        HERO.init();
        heroStarted = true;
      } catch (err) {
        /* WebGL unavailable (embedded preview, blocked GPU): carry on without the globe. */
        HERO = null;
        heroStarted = false;
        html.classList.remove('has-gl');
        if (window.console) console.warn('Hero scene disabled:', err && err.message);
      }
    }

    initLenis();
    initProgress();
    initHeroScroll();
    initSpy();
    initDividers();
    initSectionLabels();
    initGlobalReveals();
    initTiltDelegates();
    bindAnchorSweep();
    bindBackToTop();

    // Header scroll state
    window.addEventListener('scroll', onScrollHeader, { passive: true });
    onScrollHeader();

    // Pause the loop when the tab is hidden.
    doc.addEventListener('visibilitychange', function () {
      pageVisible = !doc.hidden;
      if (pageVisible) lastTime = 0;
    });

    runLoader();
    requestAnimationFrame(tick);

    // Public API for later steps.
    window.SPECTER = {
      gsap: gsap,
      ScrollTrigger: ScrollTrigger,
      lenis: lenis,
      raf: registerRaf,
      tilt: function (el, opts) { attachTilt(el); return el; },
      /* kept for compatibility; the real pull lives in cursor.js */
      magnetic: function (el) { return el; },
      revealWords: revealWords,
      splitWords: splitWords,
      scramble: scramble,
      countUp: countUp,
      openWhatsApp: openWhatsApp,
      sweepTo: sweepTo,
      scrollTo: scrollToSelector,
      refresh: function () { if (ScrollTrigger) ScrollTrigger.refresh(); },
      reducedMotion: reducedMotion,
      hero: HERO || null
    };

    // Step 2/3 hooks — safe when the files are absent.
    try {
      if (typeof window.SPECTER_STEP2_INIT === 'function') window.SPECTER_STEP2_INIT(window.SPECTER);
    } catch (e) { console.warn('[Specter] Step 2 init failed', e); }
    try {
      if (typeof window.SPECTER_STEP3_INIT === 'function') window.SPECTER_STEP3_INIT(window.SPECTER);
    } catch (e) { console.warn('[Specter] Step 3 init failed', e); }
    if (ScrollTrigger) ScrollTrigger.refresh();
  }

  if (doc.readyState === 'loading') {
    doc.addEventListener('DOMContentLoaded', boot, { once: true });
  } else {
    boot();
  }
})();
