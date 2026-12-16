/* =====================================================================
   WORK PAGE VIEW  —  routing, rendering, a11y
   Self-contained IIFE. Depends on nothing from the main app script.
   Delete together with #wkPage and the .wk- CSS block.
   ===================================================================== */
(function () {
  var page = document.getElementById('wkPage');
  if (!page) return;

  var html = document.documentElement;

  /* ===================================================================
     1. CONFIGURATION  —  everything you must fill in lives here.
     =================================================================== */

  /* FILL ME: which footer layout. "stacked" = block A then block B,
     both visible. "responsive" = block A on wide screens, block B
     below --wk-footer-bp. Assumption made: "stacked" (the default). */
  var WK_FOOTER_MODE = 'stacked';   /* TODO: match reference */

  var WK = {
    /* FILL ME: brand wordmark shown when no logo image is set */
    brand: 'YOUR BRAND',
    /* FILL ME: logo image path. '' renders the wordmark instead. */
    logoSrc: 'assets/img/specter-logo.png',
    /* FILL ME: document.title while the Work view is open */
    title: 'Work — Your Brand',
    /* FILL ME: the bracketed Visual Bank count (13 cards, shows [12]) */
    navCount: 3,
    /* FILL ME: parent brand block */
    parentBrandName: '[PARENT BRAND]',
    /* FILL ME: contact email */
    email: 'hello@example.com',
    /* FILL ME: 2-line studio paragraph */
    studioText: 'Line one about the studio and how it works. Line two about the team, the process and what you care about.',
    /* FILL ME: case-study path prefix, slug is appended */
    caseBase: '/case/',

    links: {
      home: '#top',                          /* FILL ME */
      about: '#',                            /* FILL ME */
      visualBank: '#/work',                  /* FILL ME */
      techlab: '#',                          /* FILL ME */
      contactBooking: '#',                   /* FILL ME: external URL */
      blog: '#',                             /* FILL ME */
      team: '#',                             /* FILL ME */
      bookInternal: '#contact',              /* FILL ME: in-page anchor */
      bookExternal: '#',                     /* FILL ME: external URL */
      linkedin: '#',                         /* FILL ME */
      instagram: '#',                        /* FILL ME */
      x: '#',                                /* FILL ME */
      parentBrandUrl: '#'                    /* FILL ME */
    }
  };

  /* Work page cards. Add a project: copy one block, change the fields. */
  var PROJECTS = [
    {
      slug: 'wallspace',
      name: "Wallspace",
      services: 'Website Design and Development',
      url: 'https://spectertechnologies9-automation.github.io/wallspace-demo/',   /* card opens this live site in a new tab */
      logo: '',     /* optional: logo image (data URI or URL); name is shown as text if empty */
      cover: 'assets/img/work/cover-1.svg'   /* replace with a real screenshot (4:3) any time */
    },
    {
      slug: 'dr-ramesh-babu',
      name: "Dr. Ramesh Babu",
      services: 'Website Design and Development',
      url: 'https://spectertechnologies9-automation.github.io/drrameshbabusirdemo/',   /* card opens this live site in a new tab */
      logo: '',     /* optional: logo image (data URI or URL); name is shown as text if empty */
      cover: 'assets/img/work/cover-2.svg'   /* replace with a real screenshot (4:3) any time */
    },
    {
      slug: 'dr-panickers-dental-care',
      name: "Dr. Panicker’s Dental Care",
      services: 'Website Design and Development',
      url: 'https://www.drpanickersdentalcare.com/',   /* card opens this live site in a new tab */
      logo: '',     /* optional: logo image (data URI or URL); name is shown as text if empty */
      cover: 'assets/img/work/cover-3.svg'   /* replace with a real screenshot (4:3) any time */
    }
  ];

  /* social sets — block A order, block B order (deliberately different) */
  var SOCIAL_A = [
    { key: 'linkedin', label: 'LINKEDIN' },
    { key: 'instagram', label: 'INSTAGRAM' },
    { key: 'x', label: 'X (TWITTER)' }
  ];
  var SOCIAL_B = [
    { key: 'instagram', label: 'INSTAGRAM' },
    { key: 'linkedin', label: 'LINKEDIN' },
    { key: 'x', label: 'X (TWITTER)' }
  ];

  /* ===================================================================
     2. SMALL HELPERS
     =================================================================== */
  var reduced = window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;

  /* reject javascript: and similar, so a bad config can never run code */
  function safeUrl(u) {
    if (!u) return '#';
    var s = String(u).replace(/^\s+/, '');
    if (/^\s*(javascript|data|vbscript):/i.test(s)) return '#';
    return s;
  }

  function make(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function each(sel, fn) {
    var list = page.querySelectorAll(sel);
    for (var i = 0; i < list.length; i++) fn(list[i], i);
  }

  /* ===================================================================
     3. RENDER: header / footer values from WK
     =================================================================== */
  function renderChrome() {
    /* brand: image when logoSrc is set, otherwise the wordmark */
    each('[data-wk-brand]', function (a) {
      a.innerHTML = '';
      if (WK.logoSrc) {
        var img = document.createElement('img');
        img.src = WK.logoSrc;
        img.alt = WK.brand + ' logo';
        img.loading = 'lazy';
        a.appendChild(img);
      } else {
        a.appendChild(document.createTextNode(WK.brand));
      }
      a.href = safeUrl(WK.links.home);
    });

    /* nav + footer links driven by the links map */
    each('[data-wk]', function (a) {
      var key = a.getAttribute('data-wk');
      if (key === 'home' && a.hasAttribute('data-wk-brand')) return;
      if (!(key in WK.links)) return;
      var url = safeUrl(WK.links[key]);

      /* only the booking links open in a new tab, and only once a real
         URL is filled in — an unfilled '#' should not spawn a blank tab */
      if (key === 'contactBooking' || key === 'bookExternal') {
        a.href = url;
        if (url === '#') {
          a.removeAttribute('target');
          a.removeAttribute('rel');
        } else {
          a.target = '_blank';
          a.rel = 'noopener';
        }
      } else if (a.tagName === 'A') {
        a.href = url;
      }

      if (key === 'parentBrandUrl') a.textContent = WK.parentBrandName;
    });

    /* the parent brand name also appears as plain text in the legal line */
    each('[data-wk-parent-name]', function (n) {
      if (n.tagName === 'A') return;                 /* link handled above */
      n.textContent = WK.parentBrandName;
    });

    /* Visual Bank[12] — count comes from navCount, not the card total */
    var count = page.querySelector('[data-wk-count]');
    if (count) count.textContent = '[' + WK.navCount + ']';

    /* studio copy in both footer blocks */
    each('[data-wk-studio]', function (p) { p.textContent = WK.studioText; });

    /* every email link (footer blocks + contact lines) */
    each('[data-wk-email]', function (a) {
      a.href = 'mailto:' + WK.email;
      a.textContent = 'e-mail us';
    });
    each('.wk-mail a', function (a) {
      a.href = 'mailto:' + WK.email;
      a.textContent = WK.email;
    });

    /* parent-brand logo slots */
    each('[data-wk-parent-logo-a], [data-wk-parent-logo-b]', function (slot) {
      slot.innerHTML = '';
      if (WK.logoSrc) {
        var li = document.createElement('img');
        li.src = WK.logoSrc;
        li.alt = WK.brand + ' logo';
        li.loading = 'lazy';
        slot.appendChild(li);
      } else {
        slot.appendChild(document.createTextNode('LOGO'));
      }
    });

    /* socials: block A order, block B order */
    fillSocial(page.querySelector('[data-wk-social-a]'), SOCIAL_A);
    fillSocial(page.querySelector('[data-wk-social-b]'), SOCIAL_B);

    /* footer mode */
    page.setAttribute('data-wk-foot-mode', WK_FOOTER_MODE);

    /* year */
    each('[data-wk-year]', function (n) {
      n.textContent = String(new Date().getFullYear());
    });
  }

  function fillSocial(ul, set) {
    if (!ul) return;
    ul.innerHTML = '';
    for (var i = 0; i < set.length; i++) {
      var li = document.createElement('li');
      var a = make('a', null, set[i].label);
      a.href = safeUrl(WK.links[set[i].key]);
      a.target = '_blank';
      a.rel = 'noopener';
      li.appendChild(a);
      ul.appendChild(li);
    }
  }

  /* ===================================================================
     4. RENDER: the 13 project cards
     =================================================================== */
  function renderProjects() {
    var list = document.getElementById('wkList');
    if (!list) return;
    list.innerHTML = '';

    for (var i = 0; i < PROJECTS.length; i++) {
      var p = PROJECTS[i];

      var li = make('li', 'wk-card');
      var a = make('a', 'wk-card__link');
      if (p.url) {
        a.href = safeUrl(p.url);
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
      } else {
        a.href = safeUrl(WK.caseBase + p.slug);
      }
      a.setAttribute('aria-label', p.name + ' — ' + (p.services || ''));

      /* (a) logo slot: image, or the project name as a text logo */
      var logo = make('span', 'wk-card__logo');
      if (p.logo) {
        var img = document.createElement('img');
        img.className = 'wk-card__logo-img';
        img.src = p.logo;
        img.alt = p.name + ' logo';
        img.loading = 'lazy';
        img.decoding = 'async';
        logo.appendChild(img);
      } else {
        /* placeholder block, labelled LOGO as the spec asks */
        var ph = make('span', 'wk-card__logo-text', p.url ? p.name : 'LOGO');
        ph.setAttribute('title', p.name);
        logo.appendChild(ph);
      }
      a.appendChild(logo);

      /* (b) project name */
      a.appendChild(make('h2', 'wk-card__name', p.name));

      /* (c) service line */
      a.appendChild(make('p', 'wk-card__svc', p.services));

      /* cover slot */
      var cover = make('span', 'wk-cover');
      if (p.cover) {
        var ci = document.createElement('img');
        ci.src = p.cover;
        ci.alt = p.name + ' cover';
        ci.loading = 'lazy';
        ci.decoding = 'async';
        cover.appendChild(ci);
      } else {
        cover.appendChild(make('span', 'wk-cover__ph', 'COVER 4:3'));
      }
      a.appendChild(cover);

      li.appendChild(a);
      list.appendChild(li);
    }
  }

  /* ===================================================================
     5. SCROLL REVEAL  (root must be #wkPage — it is the scroller)
     =================================================================== */
  var revealObserver = null;

  function initReveal() {
    var cards = page.querySelectorAll('.wk-card');
    var i;

    if (reduced || !('IntersectionObserver' in window)) {
      for (i = 0; i < cards.length; i++) cards[i].classList.add('is-in');
      return;
    }
    if (revealObserver) revealObserver.disconnect();

    revealObserver = new IntersectionObserver(function (entries) {
      for (var e = 0; e < entries.length; e++) {
        if (!entries[e].isIntersecting) continue;
        var card = entries[e].target;
        var idx = parseInt(card.getAttribute('data-wk-i'), 10) || 0;
        /* cascade: cap the delay so late cards are not sluggish */
        card.style.transitionDelay = (Math.min(idx, 8) * 0.06) + 's';
        card.classList.add('is-in');
        revealObserver.unobserve(card);
      }
    }, {
      root: page,                 /* the scroll container, not the window */
      rootMargin: '0px 0px -6% 0px',
      threshold: 0.1
    });

    for (i = 0; i < cards.length; i++) {
      cards[i].setAttribute('data-wk-i', String(i));
      revealObserver.observe(cards[i]);
    }
  }

  /* ===================================================================
     6. OPEN / CLOSE
     =================================================================== */
  var isOpen = false;
  var lastFocus = null;
  var myTitle = null;
  var stored = [];              /* [node, prevAriaHidden, prevInert] */

  function lockBehind() {
    stored = [];
    var kids = document.body.children;
    for (var i = 0; i < kids.length; i++) {
      var n = kids[i];
      if (n === page) continue;
      var tag = n.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'LINK') continue;
      stored.push([n, n.getAttribute('aria-hidden'), n.hasAttribute('inert')]);
      /* inert where supported, aria-hidden always */
      if ('inert' in n) n.inert = true;
      n.setAttribute('aria-hidden', 'true');
    }
  }

  function unlockBehind() {
    for (var i = 0; i < stored.length; i++) {
      var rec = stored[i];
      var n = rec[0];
      if ('inert' in n) n.inert = rec[2];
      if (rec[1] === null) n.removeAttribute('aria-hidden');
      else n.setAttribute('aria-hidden', rec[1]);
    }
    stored = [];
  }

  var menuBtn = page.querySelector('[data-wk-burger]');
  var menu = document.getElementById('wkMenu');

  function closeMenu() {
    page.classList.remove('is-menu');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    if (menu) menu.hidden = true;
  }

  function openPage() {
    if (isOpen) return;
    isOpen = true;
    lastFocus = document.activeElement;

    page.hidden = false;

    html.classList.add('is-locked', 'is-work-page');

    lockBehind();

    /* replay the letter entrance: clear, reflow, re-add */
    page.classList.remove('is-open');
    void page.offsetWidth;
    page.classList.add('is-open');

    /* optional title swap, restored on close */
    myTitle = document.title;
    if (WK.title) document.title = WK.title;

    page.scrollTop = 0;
    initReveal();

    var h1 = document.getElementById('wkH1Wrap');
    if (h1) {
      window.setTimeout(function () {
        h1.focus({ preventScroll: true });
        page.scrollTop = 0;
      }, reduced ? 0 : 80);
    }

    document.addEventListener('keydown', onKeydown, false);
  }

  function closePage() {
    if (!isOpen) return;
    isOpen = false;

    closeMenu();
    page.classList.remove('is-open');
    page.hidden = true;

    html.classList.remove('is-locked', 'is-work-page');
    unlockBehind();

    if (revealObserver) { revealObserver.disconnect(); revealObserver = null; }
    document.removeEventListener('keydown', onKeydown, false);

    if (myTitle !== null) { document.title = myTitle; myTitle = null; }

    if (lastFocus && lastFocus.focus) {
      try { lastFocus.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
    lastFocus = null;
  }

  /* ===================================================================
     7. KEYBOARD: Escape closes, Tab stays inside the layer
     =================================================================== */
  function focusable() {
    var sel = 'a[href],button:not([disabled]),input,select,textarea,[tabindex]:not([tabindex="-1"])';
    var all = page.querySelectorAll(sel);
    var out = [];
    for (var i = 0; i < all.length; i++) {
      var n = all[i];
      if (n.hidden) continue;
      if (n.offsetParent === null && n !== document.activeElement) continue;
      out.push(n);
    }
    return out;
  }

  function onKeydown(e) {
    if (!isOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      go('#top');
      return;
    }
    if (e.key !== 'Tab') return;
    var f = focusable();
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ===================================================================
     8. ROUTING
     =================================================================== */
  var memHash = null;   /* in-memory route, used when the URL can't be changed (sandboxed preview) */
  function isWorkHash() { return (memHash !== null ? memHash : window.location.hash) === '#/work'; }

  function sync() {
    if (isWorkHash()) openPage();
    else closePage();
  }

  /* changing just the hash keeps the Back button working */
  function go(hash) {
    if (window.location.hash === hash && memHash === null) { sync(); return; }
    try {
      window.location.hash = hash;
      memHash = null;
    } catch (err) {
      /* URL not changeable here: keep the route in memory instead */
      memHash = hash;
      sync();
    }
  }

  /* any [data-open-work] element opens the view */
  document.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== document.body) {
      if (t.nodeType === 1 && t.hasAttribute('data-open-work')) {
        e.preventDefault();
        go('#/work');
        return;
      }
      t = t.parentNode;
    }
  }, false);

  /* placeholder links must not navigate anywhere */
  page.addEventListener('click', function (e) {
    var t = e.target;
    while (t && t !== page) {
      if (t.nodeType === 1 && t.hasAttribute('data-wk-placeholder')) {
        e.preventDefault();
        return;
      }
      t = t.parentNode;
    }
  }, false);

  window.addEventListener('hashchange', sync, false);

  /* ===================================================================
     9. MOBILE MENU
     =================================================================== */
  if (menuBtn && menu) {
    menuBtn.addEventListener('click', function () {
      var open = page.classList.toggle('is-menu');
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menu.hidden = !open;
    }, false);

    menu.addEventListener('click', function (e) {
      if (e.target && e.target.tagName === 'A') closeMenu();
    }, false);
  }

  /* ===================================================================
     10. BOOT
     =================================================================== */
  function boot() {
    renderChrome();
    renderProjects();
    sync();                     /* handles a direct #/work load */
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot, false);
  } else {
    boot();
  }
}());
