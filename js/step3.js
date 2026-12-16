/* =========================================================================
   SPECTER AUTOMATIONS — step3.js
   Final step: CRM preview, NFC configurator, Method scene, Contact flow
   and the footer. Registers window.SPECTER_STEP3_INIT, called by app.js
   once window.SPECTER exists.

   All per-frame work is registered through SPECTER.raf (the single shared
   loop) and canvases pause when they leave the viewport.
   ========================================================================= */
(function () {
  'use strict';

  var S = null, gsap = null, ST = null, reduced = false;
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
  function rupeesK(n) { return '₹' + Number(n).toLocaleString('en-IN') + 'k'; }
  function ease(t) { return 1 - Math.pow(1 - t, 3); }

  /* ===================================================================== */
  /* DEMO DATA — every person and business below is fictional.             */
  /* ===================================================================== */
  var STAGES = ['New', 'Contacted', 'Qualified', 'Proposal', 'Won'];

  var LEADS = [
    {
      id: 'meera', name: 'Meera Nair', business: 'Lotus Dental Studio', value: 45, stage: 'New',
      tags: ['WhatsApp enquiry', 'Reminders'],
      next: 'Send a short reminder-flow outline.',
      history: ['WhatsApp enquiry received', 'AI summary logged to the record', 'Added to pipeline · New']
    },
    {
      id: 'rahul', name: 'Rahul Verma', business: 'Verma Cycles', value: 18, stage: 'New',
      tags: ['Website', 'Enquiry form'],
      next: 'Ask what the site should let customers do.',
      history: ['Contact form received', 'AI summary logged to the record', 'Added to pipeline · New']
    },
    {
      id: 'anita', name: 'Amita P', business: 'Greenleaf Salon', value: 30, stage: 'Contacted',
      tags: ['NFC cards', 'Reviews'],
      next: 'Send two NFC review-card samples.',
      history: ['WhatsApp enquiry received', 'Sample options explained', 'Stage moved to Contacted']
    },
    {
      id: 'kabir', name: 'Kabir Shah', business: 'Shah & Sons Opticals', value: 60, stage: 'Contacted',
      tags: ['CRM', 'Inventory'],
      next: 'Book a call about the stock and rep-visit workflow.',
      history: ['Referral conversation', 'Requirements noted', 'Stage moved to Contacted']
    },
    {
      id: 'isha', name: 'Isha Menon', business: 'Brightside Pediatrics', value: 85, stage: 'Qualified',
      tags: ['AI assistant', 'Booking'],
      next: 'Run the clinic workshop walkthrough.',
      history: ['Discovery call held', 'Booking flow requirements listed', 'Stage moved to Qualified']
    },
    {
      id: 'dev', name: 'Dev Patel', business: 'Patel Physio Care', value: 52, stage: 'Proposal',
      tags: ['Booking bot', 'Reminders'],
      next: 'Review proposal feedback and revise scope.',
      history: ['Discovery call held', 'Proposal sent', 'Stage moved to Proposal']
    },
    {
      id: 'sana', name: 'Sana Iqbal', business: 'Café Marigold', value: 24, stage: 'Proposal',
      tags: ['Digital menu', 'Loyalty'],
      next: 'Confirm the menu content before the build starts.',
      history: ['NFC menu discussed', 'Proposal sent', 'Stage moved to Proposal']
    },
    {
      id: 'joel', name: 'Joel Dsouza', business: 'Dsouza Auto Care', value: 38, stage: 'Won',
      tags: ['WhatsApp bot', 'Follow-ups'],
      next: 'Log the kick-off notes and hand over the checklist.',
      history: ['Proposal accepted', 'Kick-off scheduled', 'Stage moved to Won']
    }
  ];

  var CONVS = {
    meera: {
      leadId: 'meera', initials: 'MN', name: 'Meera Nair', business: 'Lotus Dental Studio',
      msgs: [
        { who: 'in', text: 'Hi, we keep forgetting to remind patients about appointments. Can your system do that?', meta: 'Meera · 09:38' },
        { who: 'ai', text: 'Wants automated appointment reminders; currently doing it by hand.' },
        { who: 'out', text: 'Yes. Reminders can go out on WhatsApp 24 hours before, with a reschedule option.', meta: 'You · 09:40' },
        { who: 'in', text: 'That would save so much time. Can you send reminders before appointments?', meta: 'Meera · 09:41' }
      ]
    },
    anita: {
      leadId: 'anita', initials: 'AP', name: 'Amita P', business: 'Greenleaf Salon',
      msgs: [
        { who: 'in', text: 'Do the cards work for our salon reviews?', meta: 'Amita · 09:10' },
        { who: 'ai', text: 'Wants NFC review cards; asks whether they work for salon reviews.' },
        { who: 'out', text: 'They do. A tap opens your Google review page — no app needed on the customer side.', meta: 'You · 09:12' },
        { who: 'in', text: 'Send me a sample and I will show the team.', meta: 'Amita · 09:12' }
      ]
    },
    dev: {
      leadId: 'dev', initials: 'DP', name: 'Dev Patel', business: 'Patel Physio Care',
      msgs: [
        { who: 'in', text: 'We read the proposal. The booking flow looks right, but the reminder timing needs a change.', meta: 'Dev · Yesterday' },
        { who: 'ai', text: 'Reviewing proposal, asked about pricing and reminder timing.' },
        { who: 'out', text: 'Noted. We can make the reminder timing configurable per service. Want me to send the revised page?', meta: 'You · Yesterday' },
        { who: 'in', text: 'Can you resend the proposal summary?', meta: 'Dev · Yesterday' }
      ]
    },
    isha: {
      leadId: 'isha', initials: 'IM', name: 'Isha Menon', business: 'Brightside Pediatrics',
      msgs: [
        { who: 'in', text: 'We have a demo booked for Thursday. What should we have ready?', meta: 'Isha · Mon' },
        { who: 'ai', text: 'Qualified lead; wants a walkthrough; demo booked for Thursday.' },
        { who: 'out', text: 'Just the three questions your front desk hears most. We will run them through the assistant live.', meta: 'You · Mon' },
        { who: 'in', text: 'Perfect, see you Thursday.', meta: 'Isha · Mon' }
      ]
    }
  };

  function leadById(id) {
    for (var i = 0; i < LEADS.length; i++) if (LEADS[i].id === id) return LEADS[i];
    return null;
  }

  /* ===================================================================== */
  /* CRM                                                                  */
  /* ===================================================================== */
  function initCrm() {
    var section = q('#crm');
    if (!section) return;
    var win = q('[data-crm-window]', section);
    if (!win) return;

    /* --- flatten as it scrolls into view --- */
    if (!reduced && gsap && ST) {
      gsap.fromTo(win,
        { rotateX: 13, y: 54, scale: 0.955, opacity: 0.55 },
        {
          rotateX: 0, y: 0, scale: 1, opacity: 1, ease: 'none',
          scrollTrigger: { trigger: win, start: 'top 92%', end: 'top 46%', scrub: 0.6 }
        }
      );
    }

    /* ---------------------------- tabs ---------------------------- */
    var tabs = qa('.crm-tab', section);
    var panels = {
      inbox: q('#crmPanelInbox'), pipeline: q('#crmPanelPipeline'),
      tasks: q('#crmPanelTasks'), automations: q('#crmPanelAutomations')
    };
    var ink = q('.crm-tabs__ink', section);

    function moveInk(tab) {
      if (!ink || !tab) return;
      ink.style.width = tab.offsetWidth + 'px';
      ink.style.transform = 'translateX(' + tab.offsetLeft + 'px)';
    }

    function activate(name, focusPanel) {
      tabs.forEach(function (t) {
        var active = t.getAttribute('data-tab') === name;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
        t.setAttribute('tabindex', active ? '0' : '-1');
        if (active) moveInk(t);
      });
      Object.keys(panels).forEach(function (k) {
        var p = panels[k];
        if (!p) return;
        var active = k === name;
        p.classList.toggle('is-active', active);
        if (active) p.removeAttribute('hidden'); else p.setAttribute('hidden', '');
      });
      if (name === 'pipeline') renderTotals();
      if (name === 'tasks') paintRing();
      if (ST) setTimeout(function () { ST.refresh(); }, 60);
      if (focusPanel && panels[name]) panels[name].focus({ preventScroll: true });
    }

    tabs.forEach(function (tab, i) {
      on(tab, 'click', function () { activate(tab.getAttribute('data-tab')); });
      on(tab, 'keydown', function (e) {
        var next = null;
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = tabs[(i + 1) % tabs.length];
        else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = tabs[(i - 1 + tabs.length) % tabs.length];
        else if (e.key === 'Home') next = tabs[0];
        else if (e.key === 'End') next = tabs[tabs.length - 1];
        if (!next) return;
        e.preventDefault();
        next.focus();
        activate(next.getAttribute('data-tab'));
      });
    });

    on(window, 'resize', function () {
      var active = q('.crm-tab.is-active', section);
      if (active) moveInk(active);
    }, { passive: true });

    /* --------------------------- inbox --------------------------- */
    var log = q('[data-thread-log]', section);
    var threadName = q('[data-thread-name]', section);
    var threadBiz = q('[data-thread-business]', section);
    var threadInitials = q('[data-thread-initials]', section);
    var threadForm = q('[data-thread-form]', section);
    var threadInput = q('[data-thread-input]', section);
    var currentConv = 'meera';

    function bubbleNode(m) {
      var b = document.createElement('div');
      if (m.who === 'ai') {
        b.className = 'bubble bubble--ai';
        var p = document.createElement('p');
        var tag = document.createElement('span');
        tag.className = 'bubble__tag';
        tag.textContent = 'AI summary';
        p.appendChild(tag);
        p.appendChild(document.createTextNode(m.text));
        b.appendChild(p);
      } else {
        b.className = 'bubble bubble--' + m.who;
        var p2 = document.createElement('p');
        p2.textContent = m.text;
        b.appendChild(p2);
        if (m.meta) {
          var meta = document.createElement('span');
          meta.className = 'bubble__meta';
          meta.textContent = m.meta;
          b.appendChild(meta);
        }
      }
      return b;
    }

    function renderThread(key) {
      var conv = CONVS[key];
      if (!conv || !log) return;
      currentConv = key;
      if (threadName) threadName.textContent = conv.name;
      if (threadBiz) threadBiz.textContent = conv.business;
      if (threadInitials) threadInitials.textContent = conv.initials;
      log.innerHTML = '';
      var day = document.createElement('div');
      day.className = 'thread__day mono-label';
      day.textContent = 'Today';
      log.appendChild(day);
      conv.msgs.forEach(function (m) { log.appendChild(bubbleNode(m)); });
      log.scrollTop = log.scrollHeight;
      qa('.conv', section).forEach(function (b) {
        var active = b.getAttribute('data-conv') === key;
        b.classList.toggle('is-active', active);
        if (active) b.setAttribute('aria-current', 'true');
        else b.removeAttribute('aria-current');
      });
    }

    qa('.conv', section).forEach(function (btn) {
      on(btn, 'click', function () { renderThread(btn.getAttribute('data-conv')); });
    });

    function clock() {
      var d = new Date();
      return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    }

    if (threadForm) {
      on(threadForm, 'submit', function (e) {
        e.preventDefault();
        var text = (threadInput && threadInput.value || '').trim();
        if (!text) return;
        var conv = CONVS[currentConv];
        if (!conv) return;
        var msg = { who: 'out', text: text.slice(0, 220), meta: 'You · ' + clock() };
        conv.msgs.push(msg);
        log.appendChild(bubbleNode(msg));
        log.scrollTop = log.scrollHeight;
        if (threadInput) threadInput.value = '';

        // A scripted acknowledgement keeps the demo honest: nothing is sent.
        setTimeout(function () {
          var ack = { who: 'ai', text: 'Demo reply: your message would be queued for the customer on WhatsApp. Nothing left this page.' };
          conv.msgs.push(ack);
          log.appendChild(bubbleNode(ack));
          log.scrollTop = log.scrollHeight;
        }, reduced ? 200 : 700);
      });
    }

    /* ------------------------- slide-over ------------------------ */
    var slide = q('[data-slideover]', section);
    var slidePanel = q('.slideover__panel', slide);
    var lastFocus = null;

    function fillSlide(lead) {
      if (!lead) return;
      var set = function (sel, val) { var el = q(sel, slide); if (el) el.textContent = val; };
      set('[data-cust-name]', lead.name);
      set('[data-cust-biz]', lead.business);
      set('[data-cust-value]', rupeesK(lead.value));
      set('[data-cust-stage]', lead.stage);
      set('[data-cust-next]', lead.next);
      var tags = q('[data-cust-tags]', slide);
      if (tags) {
        tags.innerHTML = '';
        lead.tags.forEach(function (t) {
          var s = document.createElement('span');
          s.textContent = t;
          tags.appendChild(s);
        });
      }
      var hist = q('[data-cust-history]', slide);
      if (hist) {
        hist.innerHTML = '';
        lead.history.forEach(function (h) {
          var li = document.createElement('li');
          li.textContent = h;
          hist.appendChild(li);
        });
      }
    }

    function openSlide(leadId) {
      var lead = leadById(leadId) || LEADS[0];
      if (!slide) return;
      lastFocus = document.activeElement;
      fillSlide(lead);
      slide.removeAttribute('hidden');
      document.body.style.overflow = 'hidden';
      if (S && S.lenis) S.lenis.stop();
      setTimeout(function () {
        var first = q('.slideover__close', slide);
        (first || slidePanel).focus({ preventScroll: true });
      }, 60);
    }

    function closeSlide() {
      if (!slide || slide.hasAttribute('hidden')) return;
      slide.setAttribute('hidden', '');
      document.body.style.overflow = '';
      if (S && S.lenis) S.lenis.start();
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    qa('[data-open-customer]', section).forEach(function (b) {
      on(b, 'click', function () {
        var conv = CONVS[currentConv];
        openSlide(conv ? conv.leadId : 'meera');
      });
    });
    qa('[data-slideover-close]', section).forEach(function (b) {
      on(b, 'click', closeSlide);
    });

    if (slide) {
      on(document, 'keydown', function (e) {
        if (slide.hasAttribute('hidden')) return;
        if (e.key === 'Escape') { e.preventDefault(); closeSlide(); return; }
        if (e.key !== 'Tab') return;
        var focusables = qa('a[href],button:not([disabled]),input,textarea,select,[tabindex]:not([tabindex="-1"])', slide)
          .filter(function (el) { return el.offsetParent !== null; });
        if (!focusables.length) return;
        var first = focusables[0], last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      });
    }

    var followBtn = q('[data-log-followup]', slide);
    if (followBtn) {
      on(followBtn, 'click', function () {
        var hist = q('[data-cust-history]', slide);
        if (hist) {
          var li = document.createElement('li');
          li.textContent = 'Follow-up logged · ' + clock() + ' (demo)';
          hist.appendChild(li);
          li.scrollIntoView({ block: 'nearest' });
        }
        followBtn.textContent = 'Follow-up logged ✓';
        setTimeout(function () { followBtn.textContent = 'Log follow-up'; }, 1600);
      });
    }

    /* -------------------------- pipeline -------------------------- */
    var pipe = q('[data-pipe]', section);
    var openTotal = q('[data-total-open]', section);
    var wonTotal = q('[data-total-won]', section);

    function renderTotals() {
      var open = 0, won = 0;
      LEADS.forEach(function (l) {
        if (l.stage === 'Won') won += l.value; else open += l.value;
      });
      if (openTotal) openTotal.textContent = rupeesK(open);
      if (wonTotal) wonTotal.textContent = rupeesK(won);
    }

    function buildBoard() {
      if (!pipe) return;
      STAGES.forEach(function (stage) {
        var holder = q('[data-drop="' + stage + '"]', pipe);
        if (holder) holder.innerHTML = '';
      });
      LEADS.forEach(function (lead) {
        var holder = q('[data-drop="' + lead.stage + '"]', pipe);
        if (holder) holder.appendChild(makeLead(lead));
      });
      STAGES.forEach(function (stage) {
        var c = q('[data-count="' + stage + '"]', pipe);
        if (c) c.textContent = String(LEADS.filter(function (l) { return l.stage === stage; }).length);
      });
      renderTotals();
    }

    function makeLead(lead) {
      var card = document.createElement('article');
      card.className = 'lead';
      card.setAttribute('data-lead', lead.id);
      card.setAttribute('data-stage', lead.stage);
      card.setAttribute('tabindex', '0');
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', lead.name + ', ' + lead.business + ', ' + rupeesK(lead.value) + ', stage ' + lead.stage + '. Arrow keys move the stage.');
      card.innerHTML =
        '<span class="lead__grab" data-grab role="presentation">' +
          '<span class="lead__grip" aria-hidden="true">⠿</span>' +
          '<span><span class="lead__name">' + lead.name + '</span>' +
          '<span class="lead__biz" style="display:block">' + lead.business + '</span></span>' +
        '</span>' +
        '<span class="lead__foot"><span class="lead__val">' + rupeesK(lead.value) + '</span>' +
        '<span class="lead__stage">' + lead.stage + '</span></span>';
      return card;
    }

    function placeCard(lead) {
      if (!pipe) return;
      var holder = q('[data-drop="' + lead.stage + '"]', pipe);
      var card = q('[data-lead="' + lead.id + '"]', pipe);
      if (!holder || !card) return;
      holder.appendChild(card);
      card.setAttribute('data-stage', lead.stage);
      var st = q('.lead__stage', card);
      if (st) st.textContent = lead.stage;
      card.setAttribute('aria-label', lead.name + ', ' + lead.business + ', ' + rupeesK(lead.value) + ', stage ' + lead.stage + '. Arrow keys move the stage.');
      card.classList.remove('is-moved');
      void card.offsetWidth;
      card.classList.add('is-moved');
      STAGES.forEach(function (s) {
        var c = q('[data-count="' + s + '"]', pipe);
        if (c) c.textContent = String(LEADS.filter(function (l) { return l.stage === s; }).length);
      });
      renderTotals();
    }

    function moveLead(lead, dir) {
      var idx = STAGES.indexOf(lead.stage);
      var next = clamp(idx + dir, 0, STAGES.length - 1);
      if (next === idx) return;
      lead.stage = STAGES[next];
      lead.history.push('Stage moved to ' + lead.stage);
      placeCard(lead);
      if (ST) setTimeout(function () { ST.refresh(); }, 40);
    }

    if (pipe) {
      /* keyboard */
      on(pipe, 'keydown', function (e) {
        var card = e.target.closest && e.target.closest('.lead');
        if (!card) return;
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var lead = leadById(card.getAttribute('data-lead'));
          if (!lead) return;
          moveLead(lead, e.key === 'ArrowRight' ? 1 : -1);
          var again = q('[data-lead="' + lead.id + '"]', pipe);
          if (again) again.focus({ preventScroll: true });
        }
        if (e.key === 'Enter' || e.key === ' ') {
          if (e.target.closest('[data-grab]') && e.key === ' ') return; // allow drag handle
          e.preventDefault();
          openSlide(card.getAttribute('data-lead'));
        }
      });

      /* click / enter opens the profile */
      on(pipe, 'click', function (e) {
        var card = e.target.closest && e.target.closest('.lead');
        if (!card) return;
        if (dragState.moved) return;
        openSlide(card.getAttribute('data-lead'));
      });

      /* pointer drag by the handle, mouse and touch */
      var dragState = { active: false, moved: false, id: null, el: null, x: 0, y: 0, dx: 0, dy: 0 };

      function clearOver() {
        qa('.pipe__col', pipe).forEach(function (c) { c.classList.remove('is-over'); });
      }

      on(pipe, 'pointerdown', function (e) {
        var handle = e.target.closest && e.target.closest('[data-grab]');
        if (!handle || e.button > 0) return;
        var card = handle.closest('.lead');
        if (!card) return;
        dragState.active = true;
        dragState.moved = false;
        dragState.id = card.getAttribute('data-lead');
        dragState.el = card;
        dragState.x = e.clientX;
        dragState.y = e.clientY;
        dragState.dx = 0;
        dragState.dy = 0;
        try { handle.setPointerCapture(e.pointerId); } catch (err) {}
        card.style.transition = 'none';
      });

      on(pipe, 'pointermove', function (e) {
        if (!dragState.active || !dragState.el) return;
        dragState.dx = e.clientX - dragState.x;
        dragState.dy = e.clientY - dragState.y;
        if (!dragState.moved && Math.abs(dragState.dx) + Math.abs(dragState.dy) > 6) {
          dragState.moved = true;
          dragState.el.classList.add('is-dragging');
        }
        if (!dragState.moved) return;
        if (e.cancelable) e.preventDefault();
        dragState.el.style.transform = 'translate3d(' + dragState.dx + 'px,' + dragState.dy + 'px,0)';
        var under = document.elementFromPoint(e.clientX, e.clientY);
        clearOver();
        var col = under && under.closest ? under.closest('.pipe__col') : null;
        if (col) col.classList.add('is-over');
      }, { passive: false });

      function endDrag(e) {
        if (!dragState.active) return;
        var el = dragState.el;
        var id = dragState.id;
        var moved = dragState.moved;
        dragState.active = false;
        clearOver();
        if (el) {
          el.classList.remove('is-dragging');
          el.style.transform = '';
          el.style.transition = '';
        }
        if (moved && id) {
          var under = document.elementFromPoint(e.clientX, e.clientY);
          var col = under && under.closest ? under.closest('.pipe__col') : null;
          var target = col ? col.getAttribute('data-stage') : null;
          var lead = leadById(id);
          if (lead && target && STAGES.indexOf(target) !== -1 && lead.stage !== target) {
            lead.stage = target;
            lead.history.push('Stage moved to ' + target);
            placeCard(lead);
            if (ST) setTimeout(function () { ST.refresh(); }, 40);
          }
        }
        setTimeout(function () { dragState.moved = false; }, 60);
      }

      on(pipe, 'pointerup', endDrag);
      on(pipe, 'pointercancel', function () {
        dragState.active = false;
        clearOver();
        if (dragState.el) {
          dragState.el.classList.remove('is-dragging');
          dragState.el.style.transform = '';
          dragState.el.style.transition = '';
        }
        dragState.moved = false;
      });
    }

    buildBoard();
    renderThread('meera');

    /* --------------------------- tasks --------------------------- */
    var ring = q('[data-ring]', section);
    var ringValue = q('[data-ring-value]', section);
    var ringPct = q('[data-ring-pct]', section);
    var taskDoneEl = q('[data-task-done]', section);
    var taskTotalEl = q('[data-task-total]', section);
    var tasks = qa('[data-task]', section);
    var CIRC = 2 * Math.PI * 52;

    function paintRing() {
      var total = tasks.length;
      var done = tasks.filter(function (t) { return t.checked; }).length;
      var pct = total ? done / total : 0;
      if (ringValue) {
        ringValue.style.strokeDasharray = CIRC.toFixed(1);
        ringValue.style.strokeDashoffset = (CIRC * (1 - pct)).toFixed(1);
      }
      if (ringPct) ringPct.textContent = Math.round(pct * 100) + '%';
      if (taskDoneEl) taskDoneEl.textContent = String(done);
      if (taskTotalEl) taskTotalEl.textContent = String(total);
      if (ring) ring.classList.toggle('is-done', done === total);
      var label = q('svg', ring);
      if (label) label.setAttribute('aria-label', done + ' of ' + total + ' tasks done');
    }

    tasks.forEach(function (t) { on(t, 'change', paintRing); });
    paintRing();

    /* ------------------------ automations ------------------------ */
    var RULES = {
      '1': {
        name: 'Instant reply to new enquiries',
        steps: ['Trigger', 'Rule', 'Exception', 'Action'],
        log: [
          ['[trigger] ', 't-key'], ['New WhatsApp message from +91 98••• ••210', 't-val'],
          [' rule  ', 't-key'], ['Match to FAQ', 't-val'],
          [' exception ', 't-key'], ['No exception', 't-ok'],
          [' action ', 't-key'], ['Send answer from knowledge base', 't-ok']
        ]
      },
      '2': {
        name: 'Book appointment from chat',
        steps: ['Trigger', 'Rule', 'Exception', 'Action'],
        log: [
          ['[trigger] ', 't-key'], ['Booking intent detected', 't-val'],
          [' rule  ', 't-key'], ['Check free slot', 't-val'],
          [' exception ', 't-key'], ['No exception', 't-ok'],
          [' action ', 't-key'], ['Confirm and add to calendar', 't-ok']
        ]
      },
      '3': {
        name: 'Escalate complaints',
        steps: ['Trigger', 'Rule', 'Exception', 'Action'],
        log: [
          ['[trigger] ', 't-key'], ['Message received', 't-val'],
          [' rule  ', 't-key'], ['Check wording and sentiment', 't-val'],
          [' exception ', 't-key'], ['Refund / complaint wording found', 't-warn'],
          [' action ', 't-key'], ['Routed to a human on reception', 't-warn']
        ]
      }
    };

    var autoLog = q('[data-auto-log]', section);
    var timers = [];

    function logLine(pairs, cls) {
      if (!autoLog) return;
      var line = document.createElement('div');
      if (cls) line.className = cls;
      var out = '';
      pairs.forEach(function (p) { out += p[0]; });
      line.textContent = out;
      autoLog.appendChild(line);
      autoLog.scrollTop = autoLog.scrollHeight;
      while (autoLog.children.length > 80) autoLog.removeChild(autoLog.firstChild);
    }

    function logColored(pairs) {
      if (!autoLog) return;
      var line = document.createElement('div');
      pairs.forEach(function (p) {
        var span = document.createElement('span');
        span.className = p[1] || 't-dim';
        span.textContent = p[0];
        line.appendChild(span);
      });
      autoLog.appendChild(line);
      autoLog.scrollTop = autoLog.scrollHeight;
      while (autoLog.children.length > 80) autoLog.removeChild(autoLog.firstChild);
    }

    qa('.auto', section).forEach(function (card) {
      var id = card.getAttribute('data-rule');
      var rule = RULES[id];
      if (!rule) return;
      var sw = q('.switch', card);
      var test = q('[data-test-rule]', card);
      var status = q('[data-auto-status]', card);
      var nodes = qa('.auto__node', card);

      if (sw) {
        on(sw, 'click', function () {
          var now = sw.getAttribute('aria-checked') === 'true';
          sw.setAttribute('aria-checked', now ? 'false' : 'true');
          card.classList.toggle('is-off', now);
          if (status) status.textContent = now ? 'Off' : 'Idle';
        });
      }

      if (test) {
        on(test, 'click', function () {
          if (sw && sw.getAttribute('aria-checked') === 'false') {
            if (status) status.textContent = 'Rule is off';
            return;
          }
          nodes.forEach(function (n) { n.classList.remove('is-lit', 'is-done'); });
          if (status) status.textContent = 'Running…';
          test.disabled = true;
          timers.forEach(clearTimeout);
          timers = [];

          var gap = reduced ? 60 : 420;
          nodes.forEach(function (n, i) {
            timers.push(setTimeout(function () {
              nodes.forEach(function (o) { o.classList.remove('is-lit'); });
              n.classList.add('is-lit');
              if (i > 0) nodes[i - 1].classList.add('is-done');
              if (status) status.textContent = rule.steps[i];
            }, gap * (i + 1)));
          });

          timers.push(setTimeout(function () {
            nodes.forEach(function (n) { n.classList.remove('is-lit'); n.classList.add('is-done'); });
            if (status) status.textContent = 'Completed';
            if (autoLog) {
              logColored([['— rule ' + id + ': ', 't-dim'], [rule.name, 't-val']]);
              logColored(rule.log);
              logLine([[' ']]);
            }
            test.disabled = false;
            nodes.forEach(function (n) { n.classList.remove('is-done'); });
            if (status) status.textContent = 'Idle';
          }, gap * (nodes.length + 1) + (reduced ? 60 : 380)));
        });
      }
    });

    cleanups.push(function () { timers.forEach(clearTimeout); });

    activate('inbox');
    setTimeout(function () {
      var active = q('.crm-tab.is-active', section);
      if (active) moveInk(active);
    }, 120);
  }
  /* ===================================================================== */
  /* NFC                                                                  */
  /* ===================================================================== */
  function initNfc() {
    var section = q('#nfc');
    if (!section) return;

    var stage = q('[data-cfg-stage]', section);
    var card = q('[data-nfc-card]', section);
    var rings = q('[data-cfg-rings]', section);
    var burst = q('[data-cfg-burst]', section);
    var tapBtn = q('[data-nfc-tap]', section);
    var live = q('[data-nfc-live]', section);
    var phone = q('[data-cfg-phone]', section);
    var phIdle = q('[data-ph-idle]', section);
    var phSheet = q('[data-ph-sheet]', section);
    var phTitle = q('[data-ph-title]', section);
    var phBody = q('[data-ph-body]', section);
    var phFlash = q('[data-ph-flash]', section);
    var cardStamps = q('[data-card-stamps]', section);
    var views = qa('.tapout__view', section);
    var tapout = q('[data-tapout]', section);
    var wrap = q('[data-cfg-wrap]', section);
    var shadowEl = q('[data-cfg-shadow]', section);
    var contactEl = q('[data-cfg-contact]', section);
    var antennaEl = q('[data-cfg-antenna]', section);
    var ringEls = qa('i', rings);

    var purpose = 'card';
    var finish = 'obsidian';
    var running = false;
    var dragging = false;
    var tl = null;   /* active tap timeline (was undeclared: tap crashed) */

    var PURPOSE_LABEL = {
      card: 'Business card', reviews: 'Google reviews', menu: 'Digital menu',
      loyalty: 'Loyalty', staff: 'Staff profile'
    };

    /* ---------- card tilt + foil highlight ---------- */
    /* The resting pose. GSAP owns the transform so the tilt and the tap
       timeline never fight over the same inline style. */
    var REST = { rotX: 8, rotY: -16 };

    function setRest() {
      if (!card) return;
      if (gsap) {
        gsap.killTweensOf(card);
        gsap.set(card, {
          x: 0, y: 0, z: 0, scaleX: 1, scaleY: 1,
          rotateX: REST.rotX, rotateY: REST.rotY, rotateZ: 0
        });
        if (phone) gsap.set(phone, { x: 0, y: 0, scale: 1, rotateX: 0, rotateY: 0, rotateZ: 0 });
      } else {
        card.style.transform = 'rotateX(' + REST.rotX + 'deg) rotateY(' + REST.rotY + 'deg)';
        if (phone) phone.style.transform = '';
      }
      if (shadowEl) {
        if (gsap) gsap.set(shadowEl, { x: 0, y: 0, scale: 1, opacity: .85 });
        else { shadowEl.style.transform = ''; shadowEl.style.opacity = ''; }
      }
      if (contactEl) contactEl.style.opacity = '0';
    }

    if (card && !reduced) {
      on(card, 'pointermove', function (e) {
        if (running || dragging) return;
        var r = card.getBoundingClientRect();
        var px = (e.clientX - r.left) / r.width - 0.5;
        var py = (e.clientY - r.top) / r.height - 0.5;
        if (gsap) {
          gsap.set(card, {
            rotateY: REST.rotY + px * 18,
            rotateX: REST.rotX - py * 12
          });
        }
        /* the foil / gloss follows the pointer */
        card.style.setProperty('--sheen-x', (50 + px * 60).toFixed(1) + '%');
        card.style.setProperty('--sheen-y', (50 + py * 60).toFixed(1) + '%');
      }, { passive: true });
      on(card, 'pointerleave', function () { if (!running && !dragging) setRest(); });
    }

    /* ---------- purpose chips ---------- */
    var purposeLabel = q('[data-card-purpose]', section);
    var purposeChips = qa('.chip[data-purpose]', section);
    var finishChips = qa('.chip[data-finish]', section);

    /* Finish is state, not just an attribute: paintPurpose re-applies it so
       switching purpose can never drop it, and aria-pressed is derived from
       the same variable so the chip always matches what is on screen. */
    function paintFinish() {
      if (card) card.setAttribute('data-finish', finish);
      finishChips.forEach(function (c) {
        var active = c.getAttribute('data-finish') === finish;
        c.classList.toggle('is-on', active);
        c.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
    }

    function paintPurpose() {
      if (card) {
        card.setAttribute('data-purpose', purpose);
        card.setAttribute('aria-label', (PURPOSE_LABEL[purpose] || 'NFC card') +
          ' card. Press Enter to simulate a tap.');
      }
      if (purposeLabel) purposeLabel.textContent = PURPOSE_LABEL[purpose] || purpose;
      if (tapout) tapout.setAttribute('data-purpose', purpose);
      purposeChips.forEach(function (c) {
        var active = c.getAttribute('data-purpose') === purpose;
        c.classList.toggle('is-on', active);
        c.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      paintFinish();
      paintPhone();
    }

    purposeChips.forEach(function (chip) {
      on(chip, 'click', function () {
        purpose = chip.getAttribute('data-purpose');
        flipCard();
        paintPurpose();
        showPane(purpose);
      });
    });

    /* soft 3D flip so the new face reads as a physical change */
    function flipCard() {
      if (!card || reduced || !gsap) return;
      gsap.fromTo(card,
        { rotateY: REST.rotY - 58, opacity: 0.6 },
        { rotateY: REST.rotY, opacity: 1, duration: 0.62, ease: 'power3.out', overwrite: true,
          onComplete: function () { if (!running) setRest(); } });
    }

    /* ---------- finish chips ---------- */
    finishChips.forEach(function (chip) {
      on(chip, 'click', function () {
        finish = chip.getAttribute('data-finish');
        paintFinish();
      });
    });
    paintFinish();

    /* ---------- which demo panel is showing ---------- */
    function showPane(name) {
      views.forEach(function (v) {
        var active = v.getAttribute('data-view') === name;
        if (active) v.removeAttribute('hidden');
        else setHidden(v, true);
      });
      if (tapout) {
        tapout.classList.remove('is-fresh');
        void tapout.offsetWidth;
        tapout.classList.add('is-fresh');
      }
      resetView(name);
    }
    function setHidden(el, hide) {
      if (hide) el.setAttribute('hidden', '');
      else el.removeAttribute('hidden');
    }

    function resetView(name) {
      if (name === 'reviews') {
        qa('[data-star]', section).forEach(function (b) { b.classList.remove('is-on'); });
        var hint = q('[data-rv-hint]', section);
        if (hint) hint.textContent = 'Tap a star to rate your visit.';
        var pos = q('[data-rv-positive]', section);
        var priv = q('[data-rv-private]', section);
        if (pos) setHidden(pos, true);
        if (priv) setHidden(priv, true);
      }
      if (name === 'loyalty') {
        stamps = 0;
        paintStamps();
        var reward = q('[data-loyalty-reward]', section);
        if (reward) setHidden(reward, true);
      }
      if (name === 'staff') {
        qa('[data-srate]', section).forEach(function (b) { b.classList.remove('is-on'); });
        var sent = q('[data-srate-sent]', section);
        if (sent) setHidden(sent, true);
      }
      if (name === 'menu') switchMenu('coffee');
    }

    /* ---------- the phone mock ---------- */
    /* Compact previews of each result, mirroring the card's language. */
    var PHONE_COPY = {
      card:    { title: 'Aarav Mehta',    sub: 'Northwind Café · Save contact',
                 rows: ['+91 98451 51666', 'Indiranagar, Bengaluru'] },
      reviews: { title: 'Northwind Café', sub: '★★★★★ · Loved your visit?',
                 rows: ['Rate your visit', 'Opens Google reviews'] },
      menu:    { title: 'Today\u2019s menu', sub: 'Coffee · Brunch · Bakes',
                 rows: ['Filter coffee \u00b7 \u20b9120', 'Cappuccino \u00b7 \u20b9180'] },
      loyalty: { title: 'Loyalty card',   sub: 'Collect 8 · Free coffee',
                 rows: ['3 of 8 collected', 'Tap again to collect'] },
      staff:   { title: 'Meera R.',       sub: 'Barista · 4.8 rating',
                 rows: ['Rate me', 'Northwind Café team'] }
    };

    function paintPhone() {
      if (!phSheet || !phTitle || !phBody) return;
      var c = PHONE_COPY[purpose] || PHONE_COPY.card;
      phTitle.textContent = c.title;
      phBody.innerHTML = '';
      var sub = document.createElement('p');
      sub.className = 'ph__sub';
      sub.textContent = c.sub;
      phBody.appendChild(sub);
      c.rows.forEach(function (t) {
        var row = document.createElement('span');
        row.className = 'ph__row';
        row.textContent = t;
        phBody.appendChild(row);
      });
    }

    /* ---------- geometry: everything measured, nothing hard-coded ---------- */
    /* The card centre has to land where the phone's antenna is, corrected for
       where the card's own NFC icon sits inside the card. Because the icon is
       in the card's bottom-right corner, aiming the CENTRE at the antenna would
       put the icon off-target, so we offset by the measured icon distance. */
    function measure() {
      if (!card || !phone) return null;
      var saved = card.style.transform;
      card.style.transform = 'none';

      var rCard = card.getBoundingClientRect();
      var rPhone = phone.getBoundingClientRect();
      var rAnt = (antennaEl || phone).getBoundingClientRect();
      var iconEl = q('[data-nfc-icon]', section) || card;
      var rIcon = iconEl.getBoundingClientRect();

      var cardCX = rCard.left + rCard.width / 2;
      var cardCY = rCard.top + rCard.height / 2;
      var iconOffX = (rIcon.left + rIcon.width / 2) - cardCX;
      var iconOffY = (rIcon.top + rIcon.height / 2) - cardCY;
      var antCX = rAnt.left + rAnt.width / 2;
      var antCY = rAnt.top + rAnt.height / 2;

      var g = {
        /* where the card centre must travel to for the icon to meet the antenna */
        dx: antCX - cardCX - iconOffX,
        dy: antCY - cardCY - iconOffY,
        antCX: antCX,
        antCY: antCY,
        cardCX: cardCX,
        cardCY: cardCY,
        cardW: rCard.width,
        cardH: rCard.height,
        phoneW: rPhone.width,
        phoneH: rPhone.height
      };

      card.style.transform = saved;
      return g;
    }

    function announce(msg) { if (live) live.textContent = msg; }

    function setPhoneOpen(open) {
      if (!phSheet || !phIdle) return;
      if (open) { setHidden(phIdle, true); setHidden(phSheet, false); }
      else { setHidden(phSheet, true); setHidden(phIdle, false); }
    }

    function endState() {
      setPhoneOpen(true);
      showPane(purpose);
      setRest();
      if (phone) { phone.classList.remove('is-near'); phone.classList.add('is-tapped'); }
      running = false;
      if (tapBtn) tapBtn.disabled = false;
      if (stage) stage.removeAttribute('aria-busy');
      announce('Card tapped. Showing ' + (PURPOSE_LABEL[purpose] || 'result') + '.');
    }

    /* Put the ring layer exactly over the phone, with the ring origin at the
       real antenna centre. Called on every tap so resize can never leave it
       stale. */
    function positionRings() {
      if (!rings || !stage || !phone) return;
      var sr = stage.getBoundingClientRect();
      var pr = phone.getBoundingClientRect();
      var ar = (antennaEl || phone).getBoundingClientRect();
      rings.style.left = (pr.left - sr.left) + 'px';
      rings.style.top = (pr.top - sr.top) + 'px';
      rings.style.width = pr.width + 'px';
      rings.style.height = pr.height + 'px';
      var ox = (ar.left + ar.width / 2) - pr.left;
      var oy = (ar.top + ar.height / 2) - pr.top;
      ringEls.forEach(function (r) { r.style.left = ox + 'px'; r.style.top = oy + 'px'; });
    }

    function clearVisuals() {
      if (tl) { tl.kill(); tl = null; }
      running = false;
      if (tapBtn) tapBtn.disabled = false;
      if (stage) stage.removeAttribute('aria-busy');
      if (wrap) wrap.classList.remove('is-on-top');
      if (card) {
        card.classList.remove('is-pressing');
        if (gsap) gsap.set(card, { clearProps: 'willChange' });
      }
      if (phone) {
        phone.classList.remove('is-near', 'is-tapped');
        if (gsap) gsap.set(phone, { clearProps: 'willChange' });
      }
      if (contactEl) contactEl.style.opacity = '0';
      resetRings();
    }

    function resetRings() {
      ringEls.forEach(function (r) {
        if (gsap) gsap.killTweensOf(r);
        r.style.opacity = '0';
        r.style.transform = 'none';
      });
      if (rings) rings.classList.remove('is-live');
    }

    function ringPulse(count) {
      positionRings();
      if (rings) rings.classList.add('is-live');
      if (!gsap) return;
      var n = Math.min(count, ringEls.length);
      for (var i = 0; i < n; i++) {
        gsap.killTweensOf(ringEls[i]);
        gsap.fromTo(ringEls[i],
          { scale: .45, opacity: .95 },
          { scale: 5.2, opacity: 0, duration: 1.15, ease: 'power2.out',
            delay: i * (reduced ? 0 : .16) });
      }
    }

    /* ---------- the tap: approach, touch, hold, reveal ---------- */
    function doTap() {
      if (running) return;

      /* Always start from a true rest pose: this is what makes repeat presses
         and post-drag runs produce an identical result. */
      setRest();
      var g = measure();
      if (!g) return;

      running = true;
      if (tapBtn) tapBtn.disabled = true;
      if (stage) stage.setAttribute('aria-busy', 'true');
      if (navigator.vibrate) { try { navigator.vibrate(14); } catch (e) {} }

      paintPhone();
      setPhoneOpen(false);
      resetRings();
      if (phone) phone.classList.remove('is-tapped', 'is-near');

      /* Reduced motion or no GSAP: no travel, just the readable end state. */
      if (reduced || !gsap) {
        ringPulse(1);
        endState();
        return;
      }

      if (card) card.style.willChange = 'transform';
      if (phone) phone.style.willChange = 'transform';

      /* contact point in phone-screen space, for the flash */
      var pr = phone.getBoundingClientRect();
      var fx = ((g.antCX - pr.left) / pr.width) * 100;
      var fy = ((g.antCY - pr.top) / pr.height) * 100;
      if (phFlash) {
        phFlash.style.setProperty('--fx', fx.toFixed(1) + '%');
        phFlash.style.setProperty('--fy', fy.toFixed(1) + '%');
      }
      /* burst lands at the contact point in stage space */
      if (burst) {
        var sr = stage.getBoundingClientRect();
        burst.style.left = (g.antCX - sr.left) + 'px';
        burst.style.top = (g.antCY - sr.top) + 'px';
      }

      var squash = 0.02;
      tl = gsap.timeline({
        onComplete: function () { endState(); tl = null; }
      });

      /* --- 1. APPROACH (~700ms): lift, travel, phone leans in --- */
      tl.addLabel('approach', 0);
      tl.call(function () { if (wrap) wrap.classList.add('is-on-top'); }, null, 0);
      tl.to(card, {
        x: g.dx, y: g.dy, z: 46,
        rotateY: REST.rotY + 12, rotateX: REST.rotX - 4, rotateZ: -2.5,
        duration: .7, ease: 'power3.inOut'
      }, 'approach');
      tl.to(shadowEl, {
        x: g.dx * .6, y: g.dy * .6, scale: 1.4, opacity: .42,
        duration: .7, ease: 'power3.inOut'
      }, 'approach');
      tl.to(phone, {
        rotateY: -4, rotateX: 1.5,
        duration: .7, ease: 'power3.inOut'
      }, 'approach');
      tl.call(function () { if (phone) phone.classList.add('is-near'); }, null, .45);
      /* the contact shadow tracks the card and tightens as it closes in */
      tl.fromTo(contactEl,
        { opacity: 0, scaleX: .7, scaleY: .5 },
        { opacity: .5, scaleX: 1.05, scaleY: .78, duration: .7, ease: 'power3.inOut' },
        'approach');

      /* --- 2. TOUCH (~250ms): icon lands on the antenna, 2% squash --- */
      tl.addLabel('touch', '>-0.02');
      tl.to(card, {
        x: g.dx, y: g.dy, z: 0,
        scaleX: 1 - squash, scaleY: 1 - squash * 1.5,
        duration: .11, ease: 'power2.out'
      }, 'touch');
      tl.to(contactEl, {
        opacity: .78, scaleX: 1.16, scaleY: .56, filter: 'blur(3px)',
        duration: .1, ease: 'power2.out'
      }, 'touch');
      tl.to(shadowEl, { opacity: .3, duration: .12 }, 'touch');
      tl.to(card, { scaleX: 1, scaleY: 1, duration: .16, ease: 'back.out(3)' }, 'touch+=0.11');
      tl.to(card, { z: 5, duration: .07, ease: 'sine.out' }, 'touch+=0.2');
      tl.to(card, { z: 0, duration: .08, ease: 'sine.in' }, 'touch+=0.27');
      tl.call(function () { if (card) card.classList.add('is-pressing'); }, null, 'touch+=0.08');

      /* --- 3. HOLD (~900ms): rings, haptics, glow, light sweep --- */
      tl.addLabel('hold', 'touch+=0.32');
      tl.call(function () { ringPulse(3); }, null, 'hold');
      tl.to(phone, {
        keyframes: [
          { x: -2, rotateZ: -0.6, duration: .07 },
          { x: 2, rotateZ: 0.6, duration: .07 },
          { x: -1.6, rotateZ: -0.4, duration: .07 },
          { x: 1.2, rotateZ: 0.3, duration: .07 },
          { x: 0, rotateZ: 0, duration: .09 }
        ], ease: 'none'
      }, 'hold+=0.06');
      if (phFlash) {
        tl.to(phFlash, { opacity: .18, duration: .45, ease: 'sine.out' }, 'hold');
        tl.to(phFlash, { opacity: 0, duration: .35, ease: 'sine.in' }, 'hold+=0.5');
      }
      /* a band of light sweeps across the card */
      tl.fromTo(card,
        { '--sweep': '-40%' },
        { '--sweep': '140%', duration: .75, ease: 'sine.inOut' },
        'hold+=0.05');

      /* --- 4. REVEAL (~600ms): burst, sheet, retreat --- */
      tl.addLabel('reveal', 'hold+=0.72');
      tl.call(function () { if (burst) gsap.fromTo(burst, { opacity: .9, scale: .3 }, { opacity: 0, scale: 1.6, duration: .5, ease: 'power2.out' }); }, null, 'reveal');
      if (phFlash) {
        tl.to(phFlash, { opacity: .55, duration: .1, ease: 'power2.out' }, 'reveal');
        tl.to(phFlash, { opacity: 0, duration: .45, ease: 'power2.in' }, 'reveal+=0.1');
      }
      tl.call(function () { if (phone) phone.classList.remove('is-near'); }, null, 'reveal+=0.1');
      tl.call(function () { setPhoneOpen(true); }, null, 'reveal+=0.18');
      tl.call(function () { showPane(purpose); }, null, 'reveal+=0.3');
      tl.call(function () { announce('Card tapped. Showing ' + (PURPOSE_LABEL[purpose] || 'result') + '.'); }, null, 'reveal+=0.3');

      tl.to(card, {
        x: 0, y: 0, z: 0,
        rotateX: REST.rotX, rotateY: REST.rotY, rotateZ: 0,
        scaleX: 1, scaleY: 1,
        duration: .62, ease: 'power3.inOut'
      }, 'reveal+=0.06');
      tl.to(shadowEl, {
        x: 0, y: 0, scale: 1, opacity: .85,
        duration: .62, ease: 'power3.inOut'
      }, 'reveal+=0.06');
      tl.to(contactEl, { opacity: 0, scaleX: .8, scaleY: .6, duration: .5, ease: 'power2.out' }, 'reveal+=0.06');
      tl.to(phone, {
        x: 0, y: 0, rotateX: 0, rotateY: 0, rotateZ: 0,
        duration: .6, ease: 'power3.out'
      }, 'reveal+=0.06');

      /* hard-guarantee the rest pose whatever happened above */
      tl.set(card, {
        x: 0, y: 0, z: 0, scaleX: 1, scaleY: 1,
        rotateX: REST.rotX, rotateY: REST.rotY, rotateZ: 0
      });
      tl.set(shadowEl, { x: 0, y: 0, scale: 1, opacity: .85 });
      tl.set(phone, { x: 0, y: 0, rotateX: 0, rotateY: 0, rotateZ: 0 });
      tl.call(function () {
        if (wrap) wrap.classList.remove('is-on-top');
        if (card) card.classList.remove('is-pressing');
        resetRings();
      });
    }

    if (tapBtn) on(tapBtn, 'click', doTap);

    /* a resize mid-run must never strand the card */
    window.addEventListener('resize', function () {
      if (running) clearVisuals();
      setRest();
      resetRings();
    }, { passive: true });

    /* keyboard: the card itself is a button */
    if (card) {
      on(card, 'keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
        e.preventDefault();
        doTap();
      });
      on(card, 'click', function () {
        if (card._dragged) { card._dragged = false; return; }
        doTap();
      });
    }

    /* ---------- drag the card onto the phone ---------- */
    if (phone && card && stage) {
      var startX = 0, startY = 0, dragGeo = null, moved = false;
      var SNAP = 80;

      on(card, 'pointerdown', function (e) {
        if (running || reduced) return;
        if (e.button !== undefined && e.button !== 0) return;
        dragging = true;
        moved = false;
        startX = e.clientX;
        startY = e.clientY;
        card._dragged = false;
        dragGeo = measure();       /* cache once: no per-move reflow */
        if (card.setPointerCapture) { try { card.setPointerCapture(e.pointerId); } catch (err) {} }
        if (wrap) wrap.classList.add('is-on-top');
        if (gsap) gsap.set([card, phone], { willChange: 'transform' });
      });

      on(card, 'pointermove', function (e) {
        if (!dragging || !dragGeo) return;
        var mx = e.clientX - startX;
        var my = e.clientY - startY;
        if (Math.abs(mx) + Math.abs(my) > 5) moved = true;
        if (gsap) gsap.set(card, { x: mx, y: my, z: 30, rotateY: REST.rotY + 8, rotateZ: -2 });
        else card.style.transform = 'translate3d(' + mx + 'px,' + my + 'px,30px)';

        /* rings strengthen as the card closes on the antenna */
        var dist = Math.hypot(dragGeo.antCX - (dragGeo.cardCX + mx),
                              dragGeo.antCY - (dragGeo.cardCY + my));
        if (rings && !rings.classList.contains('is-live')) {
          positionRings();
          rings.classList.add('is-live');
        }
        var strength = Math.max(0, .66 - dist / 320);
        ringEls.forEach(function (r) {
          r.style.opacity = String(strength);
          r.style.transform = 'scale(' + (1 + strength * 1.6) + ')';
        });
        var near = dist < SNAP;
        phone.classList.toggle('is-near', dist < SNAP * 2.4);
        if (contactEl) contactEl.style.opacity = String(Math.min(.6, Math.max(0, 1 - dist / 300)));
        if (near && !phone._snapped) {
          phone._snapped = true;
          if (gsap) gsap.fromTo(phone, { scale: 1.02 }, { scale: 1, duration: .3, ease: 'back.out(3)' });
        } else if (!near) {
          phone._snapped = false;
        }
      });

      function endDrag() {
        if (!dragging) return;
        dragging = false;
        resetRings();
        phone.classList.remove('is-near');
        phone._snapped = false;
        if (contactEl) contactEl.style.opacity = '0';

        /* a press with no movement is a click, not a drag */
        if (!moved) {
          dragGeo = null;
          card._dragged = false;
          if (wrap) wrap.classList.remove('is-on-top');
          if (gsap) gsap.set([card, phone], { clearProps: 'willChange' });
          setRest();
          return;
        }

        var near = false;
        if (dragGeo) {
          var r = card.getBoundingClientRect();
          near = Math.hypot(dragGeo.antCX - (r.left + r.width / 2),
                            dragGeo.antCY - (r.top + r.height / 2)) < SNAP;
        }
        dragGeo = null;

        if (near) {
          /* released in the snap zone: reset to rest so doTap measures true */
          if (gsap) gsap.set(card, { x: 0, y: 0, z: 0 });
          doTap();
        } else {
          if (wrap) wrap.classList.remove('is-on-top');
          if (gsap) {
            gsap.to(card, {
              x: 0, y: 0, z: 0,
              rotateX: REST.rotX, rotateY: REST.rotY, rotateZ: 0,
              duration: .55, ease: 'power3.out',
              onComplete: function () { gsap.set([card, phone], { clearProps: 'willChange' }); }
            });
          } else {
            setRest();
          }
        }
        card._dragged = moved;
      }

      on(card, 'pointerup', endDrag);
      on(card, 'pointercancel', endDrag);
    }

    /* ---------- business card: vCard download ---------- */
    var vcardBtn = q('[data-vcard]', section);
    if (vcardBtn) {
      on(vcardBtn, 'click', function () {
        var lines = [
          'BEGIN:VCARD', 'VERSION:3.0',
          'N:Mehta;Aarav;;;',
          'FN:Aarav Mehta',
          'ORG:Northwind Cafe',
          'TITLE:Founder',
          'TEL;TYPE=CELL:+919845151666',
          'EMAIL:hello@northwindcafe.example',
          'ADR;TYPE=WORK:;;Indiranagar;Bengaluru;Karnataka;;India',
          'NOTE:Fictional demo contact generated by the Specter Automations site.',
          'END:VCARD'
        ].join('\r\n');
        var blob = new Blob([lines], { type: 'text/vcard;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'northwind-cafe-demo.vcf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        vcardBtn.textContent = 'Saved ✓';
        setTimeout(function () { vcardBtn.textContent = 'Save contact'; }, 1800);
      });
    }

    var simWa = q('[data-sim-wa]', section);
    if (simWa) {
      on(simWa, 'click', function () {
        simWa.textContent = 'Simulated only';
        setTimeout(function () { simWa.textContent = 'WhatsApp'; }, 1600);
      });
    }

    /* ---------- reviews ---------- */
    var starWrap = q('[data-rv-stars]', section);
    if (starWrap) {
      on(starWrap, 'click', function (e) {
        var btn = e.target.closest('[data-star]');
        if (!btn) return;
        var n = parseInt(btn.getAttribute('data-star'), 10);
        qa('[data-star]', starWrap).forEach(function (b) {
          b.classList.toggle('is-on', parseInt(b.getAttribute('data-star'), 10) <= n);
        });
        var hint = q('[data-rv-hint]', section);
        var pos = q('[data-rv-positive]', section);
        var priv = q('[data-rv-private]', section);
        if (hint) hint.textContent = n + ' of 5 stars selected.';
        if (n >= 4) {
          if (pos) setHidden(pos, false);
          if (priv) setHidden(priv, true);
        } else {
          if (pos) setHidden(pos, true);
          if (priv) setHidden(priv, false);
        }
      });
    }
    var googlePost = q('[data-google-post]', section);
    if (googlePost) {
      on(googlePost, 'click', function () {
        googlePost.textContent = 'Simulated ✓';
        setTimeout(function () { googlePost.textContent = 'Post on Google'; }, 1600);
      });
    }
    var rvSend = q('[data-rv-send]', section);
    if (rvSend) {
      on(rvSend, 'click', function () {
        var sent = q('[data-rv-sent]', section);
        if (sent) setHidden(sent, false);
      });
    }

    /* ---------- menu tabs ---------- */
    var menuTabs = qa('[data-menu-tab]', section);
    function switchMenu(key) {
      menuTabs.forEach(function (t) {
        var active = t.getAttribute('data-menu-tab') === key;
        t.classList.toggle('is-on', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
        t.setAttribute('tabindex', active ? '0' : '-1');
      });
      qa('[data-menu-panel]', section).forEach(function (p) {
        var active = p.getAttribute('data-menu-panel') === key;
        p.classList.toggle('is-on', active);
        setHidden(p, !active);
      });
    }
    menuTabs.forEach(function (t, i) {
      on(t, 'click', function () { switchMenu(t.getAttribute('data-menu-tab')); });
      on(t, 'keydown', function (e) {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        var next = menuTabs[(i + (e.key === 'ArrowRight' ? 1 : -1) + menuTabs.length) % menuTabs.length];
        switchMenu(next.getAttribute('data-menu-tab'));
        next.focus();
      });
    });

    /* ---------- loyalty ---------- */
    var loyaltyCard = q('[data-loyalty-card]', section);
    var stampCountEl = q('[data-stamp-count]', section);
    var stamps = 0;

    if (loyaltyCard) {
      loyaltyCard.innerHTML = '';
      for (var s = 0; s < 8; s++) {
        var slot = document.createElement('span');
        slot.className = 'ly__slot';
        slot.textContent = String(s + 1);
        loyaltyCard.appendChild(slot);
      }
    }

    function paintStamps() {
      if (loyaltyCard) {
        qa('.ly__slot', loyaltyCard).forEach(function (slot, i) {
          slot.classList.toggle('is-stamped', i < stamps);
          slot.textContent = i < stamps ? '✓' : String(i + 1);
        });
        loyaltyCard.setAttribute('aria-label', 'Stamp card, ' + stamps + ' of 8 collected');
      }
      if (stampCountEl) stampCountEl.textContent = String(stamps);
      if (cardStamps) {
        qa('i', cardStamps).forEach(function (st, i) {
          st.classList.toggle('is-on', i < Math.max(3, stamps));
        });
      }
      var reward = q('[data-loyalty-reward]', section);
      if (reward) setHidden(reward, stamps < 8);
    }

    var stampBtn = q('[data-stamp]', section);
    if (stampBtn) {
      on(stampBtn, 'click', function () {
        stamps = stamps >= 8 ? 0 : stamps + 1;
        paintStamps();
      });
    }
    paintStamps();

    /* ---------- staff ---------- */
    var staffRate = q('[data-staff-rate]', section);
    if (staffRate) {
      on(staffRate, 'click', function (e) {
        var btn = e.target.closest('[data-srate]');
        if (!btn) return;
        var n = parseInt(btn.getAttribute('data-srate'), 10);
        qa('[data-srate]', staffRate).forEach(function (b) {
          b.classList.toggle('is-on', parseInt(b.getAttribute('data-srate'), 10) <= n);
        });
      });
    }
    var srateSend = q('[data-srate-send]', section);
    if (srateSend) {
      on(srateSend, 'click', function () {
        var sent = q('[data-srate-sent]', section);
        if (sent) setHidden(sent, false);
      });
    }

    /* ---------- "also built for" tilt ---------- */
    qa('.also-card', section).forEach(function (el) {
      if (S && S.tilt) S.tilt(el);
    });

    /* ---------- boot ---------- */
    paintPurpose();
    setPhoneOpen(false);
    views.forEach(function (v) { setHidden(v, true); });
    showPane(purpose);

    cleanups.push(function () { if (tl) { tl.kill(); tl = null; } });
  }

  /* ===================================================================== */
  /* METHOD                                                               */
  /* ===================================================================== */
  function initMethod() {
    var section = q('#method');
    if (!section) return;
    if (q('[data-mx]', section)) return; /* the five-act stage lives in method-fx.js */
    var pin = q('[data-method-pin]', section);
    var sticky = q('.method__sticky', section);
    var canvas = q('#methodCanvas');
    var steps = qa('.mstep', section);
    var nums = qa('.mnum, .method__num', section);
    var nodes = qa('.mnode', section);
    var phaseEl = q('[data-method-phase]', section);
    var progressEl = q('[data-method-progress]', section);
    var railFill = q('[data-method-rail]', section);

    var PHASES = ['tangled workflow', 'traced flow', 'simplified', 'build maps', 'one clean line'];
    var activeStep = 0;
    var progress = 0;         // 0..1 target
    var drawn = 0;            // 0..1 current
    var inView = false;
    var visible = true;

    function setStep(i, fromScroll) {
      i = clamp(i, 0, steps.length - 1);
      if (i === activeStep && fromScroll) return;
      activeStep = i;
      steps.forEach(function (s, k) { s.classList.toggle('is-active', k === i); });
      nums.forEach(function (n, k) {
        var on = k === i;
        n.classList.toggle('is-active', on);
        n.classList.toggle('is-out', k < i && !on);
      });
      nodes.forEach(function (n, k) {
        n.classList.toggle('is-active', k === i);
        n.classList.toggle('is-done', k < i);
        n.setAttribute('aria-selected', k === i ? 'true' : 'false');
        n.setAttribute('tabindex', k === i ? '0' : '-1');
      });
      if (phaseEl) phaseEl.textContent = PHASES[i];
      if (railFill) railFill.style.width = ((i / (steps.length - 1)) * 100).toFixed(1) + '%';
    }

    /* ---- reduced motion: stack the steps, no pin ---- */
    if (reduced) {
      section.classList.add('method--stacked');
      if (sticky) sticky.style.position = 'static';
      steps.forEach(function (s) { s.classList.add('is-active'); });
      nums.forEach(function (n) { n.classList.add('is-active'); });
      if (railFill) railFill.style.width = '100%';
      drawStill();
      return;
    }

    /* ---- pinned scrub ---- */
    if (gsap && ST && pin && sticky) {
      ST.create({
        trigger: pin,
        start: 'top top',
        end: '+=540%',
        pin: sticky,
        pinSpacing: true,
        anticipatePin: 1,
        scrub: true,
        invalidateOnRefresh: true,
        onUpdate: function (self) {
          progress = self.progress;
          if (progressEl) progressEl.style.width = (progress * 100).toFixed(1) + '%';
          var idx = clamp(Math.floor(progress * steps.length + 0.0001), 0, steps.length - 1);
          setStep(idx, true);
        }
      });
    }

    /* ---- rail : click jumps into the pin ---- */
    nodes.forEach(function (node, i) {
      function jumpTo(idx) {
        setStep(idx);
        if (pin) {
          var startY = pin.getBoundingClientRect().top + (window.pageYOffset || 0);
          var span = window.innerHeight * 5.4;
          var target = startY + span * (idx / (steps.length - 1)) + 8;
          if (S && S.lenis) S.lenis.scrollTo(target, { duration: 1.1 });
          else window.scrollTo({ top: target, behavior: 'smooth' });
        }
      }
      on(node, 'click', function () { jumpTo(i); });
      on(node, 'keydown', function (e) {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); jumpTo(i); }
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          var next = clamp(i + (e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1), 0, nodes.length - 1);
          nodes[next].focus();
        }
      });
    });

    /* ---- canvas: 9 tangled lines resolve into one ---- */
    var ctx = canvas ? canvas.getContext('2d') : null;
    var w = 1, h = 1, dpr = 1;
    var LINES = 9;
    var RNG_SEEDS = [0.11, 0.27, 0.39, 0.52, 0.64, 0.71, 0.83, 0.91, 0.97];

    /* Palette: read the section's own three colours so the canvas can never
       drift back to the old blue/amber scheme. Falls back to the same values. */
    var PAL = { ink: '#E3E7DA', accent: '#C6A264' };
    function readPal() {
      try {
        var cs = getComputedStyle(section);
        PAL.ink = (cs.getPropertyValue('--s-ink') || PAL.ink).trim();
        PAL.accent = (cs.getPropertyValue('--s-accent') || PAL.accent).trim();
      } catch (e) {}
    }
    function rgba(hex, a) {
      var s = String(hex).trim().replace('#', '');
      if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
      var n = parseInt(s, 16);
      return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    }
    readPal();

    function size() {
      if (!canvas || !canvas.parentNode) return;
      var r = canvas.parentNode.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    size();
    if ('ResizeObserver' in window && canvas && canvas.parentNode) {
      var ro = new ResizeObserver(size);
      ro.observe(canvas.parentNode);
      cleanups.push(function () { ro.disconnect(); });
    } else {
      on(window, 'resize', size, { passive: true });
    }

    if ('IntersectionObserver' in window && sticky) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { inView = e.isIntersecting; });
      }, { rootMargin: '120px' });
      io.observe(sticky);
      cleanups.push(function () { io.disconnect(); });
    } else {
      inView = true;
    }
    on(document, 'visibilitychange', function () { visible = !document.hidden; });

    function linePath(t, seed, spread) {
      // t: 0..1 along the line, spread: how tangled (1) vs straight (0)
      var chaos = Math.sin(t * 9.3 + seed * 22) * 0.5 + Math.sin(t * 17.1 - seed * 12) * 0.34;
      var y0 = h * (0.16 + seed * 0.68);
      var yStraight = h * 0.5;
      var y = y0 + chaos * h * 0.17 * spread;
      y = y + (yStraight - y0) * (1 - spread);
      return { x: w * 0.06 + t * w * 0.84, y: y };
    }

    function draw(p) {
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      var straightness = ease(clamp(p, 0, 1));
      var lock = clamp((p - 0.72) / 0.28, 0, 1);
      var spread = 1 - straightness * 0.94;

      // faint grid
      ctx.strokeStyle = rgba(PAL.ink, 0.10);
      ctx.lineWidth = 1;
      for (var gx = 1; gx < 6; gx++) {
        ctx.beginPath();
        ctx.moveTo((w / 6) * gx, h * 0.1);
        ctx.lineTo((w / 6) * gx, h * 0.9);
        ctx.stroke();
      }

      for (var i = 0; i < LINES; i++) {
        var seed = RNG_SEEDS[i];
        var alpha = 0.16 + 0.34 * straightness;
        ctx.beginPath();
        for (var s = 0; s <= 60; s++) {
          var t = s / 60;
          var pt = linePath(t, seed, spread);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        /* flat ink: no colour ramp along the line */
        ctx.strokeStyle = rgba(PAL.ink, alpha);
        ctx.lineWidth = 1 + straightness * 0.4;
        ctx.lineCap = 'round';
        ctx.stroke();
      }

      // single resolved line — flat accent, no colour ramp
      if (straightness > 0.08) {
        var yMid = h * 0.5;
        ctx.strokeStyle = rgba(PAL.accent, 0.85 * straightness);
        ctx.lineWidth = 1.1 + straightness * 1.1;
        ctx.beginPath();
        ctx.moveTo(w * 0.06, yMid);
        ctx.lineTo(w * 0.06 + (w * 0.88) * straightness, yMid);
        ctx.stroke();

        // solid end dot (the old blurred halo is gone)
        var endX = w * 0.06 + (w * 0.88) * straightness;
        ctx.fillStyle = rgba(PAL.accent, 0.9 * straightness);
        ctx.beginPath();
        ctx.arc(endX, yMid, 3 + lock * 1.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function drawStill() {
      if (!ctx) return;
      size();
      draw(1);
    }

    raf(function (dt) {
      if (!ctx || !inView || !visible) return;
      var target = clamp(progress, 0, 1);
      drawn += (target - drawn) * Math.min(1, dt * 5);
      if (Math.abs(target - drawn) < 0.0015) drawn = target;
      draw(drawn);
    });

    setStep(0);
    setTimeout(function () { if (ST) ST.refresh(); }, 500);
  }
  /* ===================================================================== */
  /* CONTACT                                                              */
  /* ===================================================================== */
  function initContact() {
    var section = q('#contact');
    if (!section) return;

    var form = q('[data-enq]', section);
    var nameIn = q('[data-enq-name]', section);
    var nameErr = q('[data-enq-name-err]', section);
    var bizIn = q('[data-enq-biz]', section);
    var textIn = q('[data-enq-text]', section);
    var sent = q('[data-sent]', section);
    var lastFocus = null;

    /* ---- custom listbox ---- */
    var selBtn = q('[data-select-btn]', section);
    var selList = q('[data-select-list]', section);
    var selValue = q('[data-select-value]', section);
    var selInput = q('[data-select-input]', section);
    var selOpts = qa('.select__opt', section);
    var selOpen = false;
    var focusIdx = 0;

    function currentOption() {
      var v = selInput ? selInput.value : '';
      for (var i = 0; i < selOpts.length; i++) {
        if (selOpts[i].getAttribute('data-value') === v) return i;
      }
      return selOpts.length - 1;
    }

    function paintOptions(idx) {
      focusIdx = idx;
      selOpts.forEach(function (o, i) {
        o.classList.toggle('is-focus', i === idx);
        o.tabIndex = i === idx ? 0 : -1;
        if (i === idx && selOpen) o.scrollIntoView({ block: 'nearest' });
      });
    }

    function openSelect() {
      if (!selList || selOpen) return;
      selOpen = true;
      selList.removeAttribute('hidden');
      if (selBtn) selBtn.setAttribute('aria-expanded', 'true');
      paintOptions(currentOption());
    }

    function closeSelect(refocus) {
      if (!selList || !selOpen) return;
      selOpen = false;
      selList.setAttribute('hidden', '');
      if (selBtn) selBtn.setAttribute('aria-expanded', 'false');
      if (refocus && selBtn) selBtn.focus({ preventScroll: true });
    }

    function choose(idx) {
      var opt = selOpts[idx];
      if (!opt) return;
      selOpts.forEach(function (o) {
        var active = o === opt;
        o.classList.toggle('is-selected', active);
        o.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      if (selValue) selValue.textContent = opt.getAttribute('data-value');
      if (selInput) selInput.value = opt.getAttribute('data-value');
      closeSelect(true);
    }

    if (selBtn) {
      on(selBtn, 'click', function () {
        if (selOpen) closeSelect(false); else openSelect();
      });
      on(selBtn, 'keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          if (!selOpen) openSelect();
          else paintOptions(clamp(focusIdx + (e.key === 'ArrowDown' ? 1 : -1), 0, selOpts.length - 1));
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          if (selOpen) choose(focusIdx); else openSelect();
        } else if (e.key === 'Escape' && selOpen) {
          e.preventDefault();
          closeSelect(true);
        }
      });
    }

    selOpts.forEach(function (opt, i) {
      on(opt, 'click', function () { choose(i); });
      on(opt, 'pointerenter', function () { paintOptions(i); });
      on(opt, 'keydown', function (e) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          paintOptions(clamp(i + (e.key === 'ArrowDown' ? 1 : -1), 0, selOpts.length - 1));
          selOpts[Math.max(0, Math.min(selOpts.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))].focus();
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          choose(i);
        } else if (e.key === 'Escape') {
          e.preventDefault();
          closeSelect(true);
        } else if (e.key === 'Tab') {
          closeSelect(false);
        }
      });
    });

    on(document, 'click', function (e) {
      if (!selOpen) return;
      if (selList && selList.contains(e.target)) return;
      if (selBtn && selBtn.contains(e.target)) return;
      closeSelect(false);
    });

    /* ---- message building ---- */
    function values() {
      return {
        name: (nameIn && nameIn.value || '').trim(),
        biz: (bizIn && bizIn.value || '').trim(),
        need: (selInput && selInput.value || 'Not sure yet'),
        text: (textIn && textIn.value || '').trim()
      };
    }

    function body(v) {
      var b = "Hi Specter Automations, I'm " + v.name +
        (v.biz ? ' from ' + v.biz : '') +
        '. I need: ' + v.need + '. What keeps getting done by hand: ' +
        (v.text || '—') + '.';
      return b;
    }

    function validate() {
      var v = values();
      if (!v.name) {
        if (nameErr) nameErr.hidden = false;
        if (nameIn) { nameIn.classList.add('is-bad'); nameIn.focus({ preventScroll: false }); nameIn.setAttribute('aria-invalid', 'true'); }
        return null;
      }
      if (nameErr) nameErr.hidden = true;
      if (nameIn) { nameIn.classList.remove('is-bad'); nameIn.removeAttribute('aria-invalid'); }
      return v;
    }

    if (nameIn) {
      on(nameIn, 'input', function () {
        if (nameIn.value.trim()) {
          if (nameErr) nameErr.hidden = true;
          nameIn.classList.remove('is-bad');
          nameIn.removeAttribute('aria-invalid');
        }
      });
    }

    function showSent() {
      if (!sent) return;
      lastFocus = document.activeElement;
      sent.removeAttribute('hidden');
      document.body.style.overflow = 'hidden';
      if (S && S.lenis) S.lenis.stop();
      var card = q('.sent__card', sent);
      if (card) { card.setAttribute('tabindex', '-1'); card.focus({ preventScroll: true }); }
    }

    function hideSent() {
      if (!sent || sent.hasAttribute('hidden')) return;
      sent.setAttribute('hidden', '');
      document.body.style.overflow = '';
      if (S && S.lenis) S.lenis.start();
      if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    }

    if (sent) {
      qa('[data-sent-close]', section).forEach(function (b) { on(b, 'click', hideSent); });
      on(sent, 'click', function (e) {
        if (e.target === sent || (e.target.closest && e.target.closest('.sent__card'))) hideSent();
      });
      on(document, 'keydown', function (e) {
        if (!sent.hasAttribute('hidden') && e.key === 'Escape') hideSent();
      });
    }

    function openWhatsapp(v) {
      var url = 'https://wa.me/919513578910?text=' + encodeURIComponent(body(v));
      var w = window.open(url, '_blank', 'noopener');
      if (!w) window.location.href = url;
      showSent();
    }

    if (form) {
      on(form, 'submit', function (e) {
        e.preventDefault();
        var v = validate();
        if (!v) return;
        openWhatsapp(v);
      });
    }

    var mailBtn = q('[data-enq-mail]', section);
    if (mailBtn) {
      on(mailBtn, 'click', function () {
        var v = validate();
        if (!v) return;
        var subject = 'Enquiry from ' + v.name + (v.biz ? ' (' + v.biz + ')' : '');
        var href = 'mailto:spectertechnologies9@gmail.com?subject=' + encodeURIComponent(subject) +
          '&body=' + encodeURIComponent(body(v));
        window.location.href = href;
        showSent();
      });
    }

    /* ---- orbit canvas ---- */
    var canvas = q('[data-contact-orbit]', section);
    var ctx = canvas ? canvas.getContext('2d') : null;
    var w = 1, h = 1, dpr = 1;
    /* Palette from the section's own tokens, so the orbit can't drift back
       to the old blue/amber scheme. */
    var PAL = { ink: '#E7E0D1', accent: '#A6B194' };
    function readPal() {
      try {
        var cs = getComputedStyle(section);
        PAL.ink = (cs.getPropertyValue('--s-ink') || PAL.ink).trim();
        PAL.accent = (cs.getPropertyValue('--s-accent') || PAL.accent).trim();
      } catch (e) {}
    }
    function rgba(hex, a) {
      var s = String(hex).trim().replace('#', '');
      if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
      var n = parseInt(s, 16);
      return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
    }
    readPal();
    var inView = true, visible = true;
    var mx = 0.5, my = 0.5, tx = 0.5, ty = 0.5;

    function size() {
      if (!canvas || !section) return;
      var r = section.getBoundingClientRect();
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px';
      canvas.style.height = h + 'px';
    }
    size();
    if ('ResizeObserver' in window && section) {
      var ro = new ResizeObserver(size);
      ro.observe(section);
      cleanups.push(function () { ro.disconnect(); });
    } else {
      on(window, 'resize', size, { passive: true });
    }

    if ('IntersectionObserver' in window && section) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) { inView = e.isIntersecting; });
      }, { rootMargin: '140px' });
      io.observe(section);
      cleanups.push(function () { io.disconnect(); });
    }
    on(document, 'visibilitychange', function () { visible = !document.hidden; });

    if (!reduced) {
      on(section, 'pointermove', function (e) {
        var r = section.getBoundingClientRect();
        tx = clamp((e.clientX - r.left) / r.width, 0, 1);
        ty = clamp((e.clientY - r.top) / r.height, 0, 1);
      }, { passive: true });
    }

    var RINGS = 5;

    function drawOrbit(time) {
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      var cx = w * 0.74 + (mx - 0.5) * 46;
      var cy = h * 0.44 + (my - 0.5) * 40;
      var base = Math.min(w, h);

      for (var i = 0; i < RINGS; i++) {
        var rx = base * (0.16 + i * 0.115);
        var ry = rx * (0.42 + i * 0.05);
        var tilt = -0.34 + i * 0.09;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(PAL.ink, (0.16 - i * 0.021) * 1.6);
        ctx.lineWidth = 1;
        ctx.stroke();
        // travelling bead — solid accent, no halo
        var a = (time * (0.22 + i * 0.05) + i * 1.1);
        var bx = Math.cos(a) * rx;
        var by = Math.sin(a) * ry;
        ctx.fillStyle = rgba(PAL.accent, i === 2 ? 0.95 : 0.75);
        ctx.beginPath();
        ctx.arc(bx, by, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    var t0 = 0;
    raf(function (dt) {
      if (!ctx || !inView || !visible) return;
      mx += (tx - mx) * Math.min(1, dt * 2.6);
      my += (ty - my) * Math.min(1, dt * 2.6);
      t0 += reduced ? 0 : dt;
      drawOrbit(reduced ? 0 : t0);
    });
  }

  /* ===================================================================== */
  /* FOOTER                                                               */
  /* ===================================================================== */
  function initFooter() {
    var footer = q('#footer');
    if (!footer) return;

    /* ---- live projects from the shared registry ---- */
    var holder = q('[data-footer-projects]', footer);
    var col = q('[data-projects-col]', footer);
    var projects = (window.SPECTER && window.SPECTER.PROJECTS) || window.SPECTER_PROJECTS || [];
    if (holder) {
      if (!projects.length) {
        if (col) col.setAttribute('hidden', '');
      } else {
        projects.forEach(function (p) {
          var a = document.createElement('a');
          a.href = p.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = p.name;
          holder.appendChild(a);
        });
      }
    }

    /* ---- wordmark: gradient fill on scroll, per-letter glow near cursor ---- */
    var lettersEl = q('[data-wordmark-letters]', footer);
    var wordmark = q('[data-wordmark]', footer);
    if (lettersEl && !lettersEl.__split) {
      var text = lettersEl.textContent.trim();
      lettersEl.textContent = '';
      for (var i = 0; i < text.length; i++) {
        var span = document.createElement('span');
        span.textContent = text[i];
        lettersEl.appendChild(span);
      }
      lettersEl.__split = true;
    }
    var letters = lettersEl ? qa('span', lettersEl) : [];

    if (lettersEl && !reduced) {
      var target = 0, current = 0;
      if (gsap && ST) {
        gsap.to(lettersEl, {
          backgroundPosition: '100% 50%', ease: 'none',
          scrollTrigger: { trigger: wordmark, start: 'top 96%', end: 'bottom bottom', scrub: 0.7 }
        });
      }
      raf(function (dt) {
        if (Math.abs(target - current) < 0.001) return;
        current += (target - current) * Math.min(1, dt * 8);
      });
    }

    if (wordmark && letters.length && !reduced) {
      on(wordmark, 'pointermove', function (e) {
        var r = wordmark.getBoundingClientRect();
        var px = e.clientX - r.left;
        letters.forEach(function (l) {
          var lr = l.getBoundingClientRect();
          var center = lr.left - r.left + lr.width / 2;
          var dist = Math.abs(px - center);
          var near = dist < Math.max(70, lr.width * 1.1);
          l.classList.toggle('is-glow', near);
        });
      }, { passive: true });
      on(wordmark, 'pointerleave', function () {
        letters.forEach(function (l) { l.classList.remove('is-glow'); });
      });
    }

    /* ---- back to top via lenis ---- */
    qa('[data-back-to-top]', footer).forEach(function (btn) {
      on(btn, 'click', function () {
        if (S && S.lenis) S.lenis.scrollTo(0, { duration: reduced ? 0 : 1.4 });
        else window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      });
    });
  }

  /* ===================================================================== */
  /* INIT                                                                 */
  /* ===================================================================== */
  function init(api) {
    S = api || window.SPECTER || null;
    if (!S) { console.warn('[Specter] Step 3 needs window.SPECTER'); return; }
    gsap = S.gsap;
    ST = S.ScrollTrigger;
    reduced = !!S.reducedMotion;

    initCrm();
    initNfc();
    initMethod();
    initContact();
    initFooter();

    if (ST) {
      setTimeout(function () { ST.refresh(); }, 450);
      setTimeout(function () { ST.refresh(); }, 1600);
    }
  }

  window.SPECTER_STEP3_INIT = function (api) {
    init(api || window.SPECTER);
  };

  window.addEventListener('pagehide', function () {
    cleanups.forEach(function (fn) { try { fn(); } catch (e) {} });
    cleanups = [];
  });
})();
