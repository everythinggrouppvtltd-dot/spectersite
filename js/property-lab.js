/* =========================================================================
   SPECTER AUTOMATIONS — property-lab.js
   The real estate assistant demo inside 04 · 3D Property (#propLab).

   Modelled on the Product Lab (step2.js) and built from the same components
   and classes, but with its own state, timers, bus and guided demo, so the
   two demos never touch each other.

   Scenarios
     A  Enquiry desk          possession, amenities, RERA, location, sizes
     B  Lead qualification    budget, area, configuration, timeline, loan → score
     C  Site visit booking    configuration, weekend day, slot, name → ticket
     D  Brochure & follow-up  brochure, floor plan, 3D link, follow-up sequence,
                              handover to a sales agent
   Everything is scripted in the browser. Projects are invented samples.
   ========================================================================= */
(function () {
  'use strict';

  var WA = '919513578910';
  var doc = document;
  function q(sel, ctx) { return (ctx || doc).querySelector(sel); }
  function qa(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function safe(v, max) {
    var v2 = String(v == null ? '' : v).replace(/[<>]/g, '').trim();
    return v2.length > max ? v2.slice(0, max) + '…' : v2;
  }
  function hasAny(text, list) {
    var t = ' ' + (text || '').toLowerCase() + ' ';
    for (var i = 0; i < list.length; i++) if (t.indexOf(list[i]) !== -1) return true;
    return false;
  }
  function initials(name) {
    var p = String(name || '').trim().split(/\s+/).filter(Boolean);
    return ((p[0] || 'V').charAt(0) + (p[1] ? p[1].charAt(0) : '')).toUpperCase();
  }

  /* ----------------------------------------------------------- presets */
  var BANDS = ['Under ₹75 lakh', '₹75 lakh – 1.2 Cr', '₹1.2 – 2 Cr', 'Above ₹2 Cr'];
  var TIMES = ['Within 3 months', '3–6 months', '6–12 months', 'Just exploring'];
  var LOANS = ['Yes, need a loan', 'No, own funds', 'Not sure yet'];
  var PRESETS = {
    apartments: {
      label: 'Apartments', name: 'Velora Residences', where: 'Sarjapur Road, Bengaluru', area: 'Sarjapur Road',
      possession: 'December 2028', towers: '2 towers, 14 floors each',
      amenities: ['rooftop pool', 'clubhouse and gym', 'children’s play area', 'co-working lounge', 'EV charging', '24×7 security'],
      configs: [{ k: '2 BHK', size: '905–940 sq ft carpet', need: 1 }, { k: '3 BHK', size: '1,280–1,310 sq ft carpet', need: 2 }, { k: '4 BHK', size: '1,720 sq ft carpet', need: 3 }],
      parking: 'One covered car park with every 2 and 3 BHK, two with the 4 BHK.'
    },
    villas: {
      label: 'Villas', name: 'Velora Greens', where: 'Devanahalli, North Bengaluru', area: 'Devanahalli',
      possession: 'June 2028', towers: '64 villas on 11 acres',
      amenities: ['clubhouse', 'swimming pool', 'jogging track', 'tennis court', 'organic garden', 'gated security'],
      configs: [{ k: '3 BHK villa', size: '2,400 sq ft built-up', need: 2 }, { k: '4 BHK villa', size: '3,100 sq ft built-up', need: 3 }],
      parking: 'Private parking for two cars with every villa.'
    },
    plots: {
      label: 'Plots', name: 'Velora Meadows', where: 'Hosur Road, near Attibele', area: 'Hosur Road',
      possession: 'Registration-ready from March 2027', towers: '180 plots, layout approved',
      amenities: ['30 ft and 40 ft roads', 'underground drainage', 'park and clubhouse', 'street lighting', 'compound wall'],
      configs: [{ k: '1,200 sq ft plot', size: '30 × 40', need: 1 }, { k: '1,500 sq ft plot', size: '30 × 50', need: 1 }, { k: '2,400 sq ft plot', size: '40 × 60', need: 2 }],
      parking: 'Plots are freehold; build to the approved layout rules.'
    },
    commercial: {
      label: 'Commercial', name: 'Velora Business Park', where: 'Outer Ring Road, Bengaluru', area: 'Outer Ring Road',
      possession: 'Ready to move in, phase 1', towers: 'Grade A office tower with a retail podium',
      amenities: ['food court', 'conference centre', '100% power backup', 'EV charging', 'access-controlled lobby'],
      configs: [{ k: 'Office · 600 sq ft', size: 'plug-and-play', need: 1 }, { k: 'Office · 1,200 sq ft', size: 'bare shell', need: 2 }, { k: 'Retail · 400 sq ft', size: 'podium frontage', need: 2 }],
      parking: 'Allotted parking per 1,000 sq ft, plus visitor bays.'
    }
  };
  var PLACES_EXTRA = ['Whitefield', 'Hebbal', 'Anywhere is fine'];

  function weekendDays(n) {
    var out = [], d = new Date(), names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    for (var i = 1; i < 21 && out.length < n; i++) {
      var day = new Date(d.getTime() + i * 86400000), wd = day.getDay();
      if (wd !== 6 && wd !== 0) continue;
      out.push({ label: names[wd] + ' ' + day.getDate() + ' ' + months[day.getMonth()], short: names[wd], date: day.getDate(), key: i });
    }
    return out;
  }
  var SLOTS = ['10:30 am', '12:00 pm', '3:30 pm', '5:00 pm'];

  function parseBudget(raw) {
    var t = (raw || '').toLowerCase().replace(/,/g, '').replace(/\b[1-5]\s*-?\s*(?:bhk|bed\w*)/g, ' ');
    for (var b = 0; b < BANDS.length; b++) if (t.trim() === BANDS[b].toLowerCase()) return b;
    var nums = t.match(/\d+(?:\.\d+)?/g);
    if (!nums) return -1;
    var crore = /\bcr\b|crore|\dcr/.test(t), lakh = /lakh|lac|\bl\b|\dl\b/.test(t);
    if (!crore && !lakh && !/₹|rs|inr|budget/.test(t)) return -1;
    var max = 0;
    nums.forEach(function (n) {
      var v = parseFloat(n);
      if (v > 100000) v = v / 100000; else if (crore && v <= 50) v = v * 100;
      if (v > max) max = v;
    });
    if (hasAny(t, ['above', 'over', 'more than', 'plus', '+'])) max += 1;
    return !max ? -1 : max <= 75 ? 0 : max <= 120 ? 1 : max <= 200 ? 2 : 3;
  }

  function init() {
    var root = q('#propLab');
    if (!root || root.__plInit) return;
    root.__plInit = true;

    var S = window.SPECTER || null;
    var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var reduced = !!(mq && mq.matches);

    var log = q('[data-pl-log]', root), quick = q('[data-pl-quick]', root);
    var form = q('[data-pl-form]', root), input = q('[data-pl-input]', root);
    var phone = q('[data-pl-phone]', root);
    var nameEl = q('[data-pl-chat-name]', root), statusEl = q('[data-pl-chat-status]', root), avatarEl = q('[data-pl-avatar]', root);
    var techEl = q('[data-pl-tech]', root), techState = q('[data-pl-tech-state]', root), flowWrap = q('[data-pl-flow]', root);
    var scenWrap = q('[data-pl-scenarios]', root), tabsWrap = q('[data-pl-tabs]', root);
    var panes = { owner: q('#plOwner', root), how: q('#plFlow', root), tech: q('#plTech', root) };
    var nameInput = q('[data-pl-name]', root), typeWrap = q('[data-pl-types]', root), personD = q('[data-pl-person-d]', root);

    var LAB = { scene: 'A', type: 'apartments', name: '', busy: false, ctx: {}, state: 'idle' };
    var timers = [], typingEl = null;
    function clearTimers() { timers.forEach(clearTimeout); timers = []; }
    function later(fn, ms) {
      var id = setTimeout(function () { var i = timers.indexOf(id); if (i > -1) timers.splice(i, 1); fn(); }, ms);
      timers.push(id); return id;
    }
    function delay(ms) { return reduced ? Math.min(ms, 90) : ms; }
    function P() { return PRESETS[LAB.type] || PRESETS.apartments; }
    function project() { return LAB.name || P().name; }

    /* tiny bus */
    var L = {};
    var bus = {
      on: function (t, f) { (L[t] || (L[t] = [])).push(f); },
      emit: function (t, p) { (L[t] || []).slice().forEach(function (f) { try { f(p || {}); } catch (e) { /* keep going */ } }); }
    };

    /* ------------------------------------------------------- chat output */
    function el(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
    function now() { var d = new Date(), h = d.getHours(), m = d.getMinutes(); return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; }
    function bubble(role, text, opts) {
      opts = opts || {};
      var w = el('div', 'msg msg--' + role), b = el('div', 'msg__bubble');
      if (opts.html) b.innerHTML = text; else b.textContent = text;
      w.appendChild(b);
      if (opts.ticket && opts.ticket.length) {
        var t = el('div', 'msg__ticket');
        opts.ticket.forEach(function (l) { t.appendChild(el('span', null, l)); });
        w.appendChild(t);
      }
      w.appendChild(el('span', 'msg__time', now()));
      log.appendChild(w); log.scrollTop = log.scrollHeight;
      return w;
    }
    function typing(on) {
      if (on && !typingEl) {
        typingEl = el('div', 'msg msg--bot');
        var t = el('div', 'typing'); t.appendChild(el('i')); t.appendChild(el('i')); t.appendChild(el('i'));
        typingEl.appendChild(t); log.appendChild(typingEl); log.scrollTop = log.scrollHeight;
      } else if (!on && typingEl) { if (typingEl.parentNode) typingEl.parentNode.removeChild(typingEl); typingEl = null; }
    }
    function chips(list) {
      quick.innerHTML = '';
      (list || []).forEach(function (c) {
        var label = typeof c === 'string' ? c : c.label, value = typeof c === 'string' ? c : c.value;
        var b = el('button', 'quick', label); b.type = 'button';
        b.addEventListener('click', function () { handle(value, {}); });
        quick.appendChild(b);
      });
    }
    function say(r, opts) {
      opts = opts || {};
      if (!r) return;
      LAB.busy = true; typing(true);
      later(function () {
        typing(false);
        var w = bubble('bot', r.text, { ticket: r.ticket });
        if (r.go3d) {
          var a = el('a', 'quick', 'Walk through it in 3D ↗');
          a.href = '#property'; a.style.marginTop = '5px';
          a.addEventListener('click', function (e) { e.preventDefault(); go3d(); });
          w.appendChild(a);
        }
        if (r.link) {
          var l2 = el('a', 'quick', r.linkLabel || 'Open ↗');
          l2.href = r.link; l2.target = '_blank'; l2.rel = 'noopener noreferrer'; l2.style.marginTop = '5px';
          w.appendChild(l2);
        }
        if (r.chips) chips(r.chips);
        flow(opts.heard || '', r);
        trace(r);
        LAB.busy = false;
        bus.emit('reply', r);
      }, delay(opts.ms || 650));
    }
    function go3d() {
      var t = q('[data-prop-show]') || q('#property');
      if (!t) return;
      var y = t.getBoundingClientRect().top + (window.pageYOffset || 0) - 80;
      var lenis = S && S.lenis;
      if (lenis && lenis.scrollTo) lenis.scrollTo(y, { duration: reduced ? 0 : 1.4 });
      else window.scrollTo({ top: y, behavior: reduced ? 'auto' : 'smooth' });
    }

    /* how it works + technical */
    var stepEls = {};
    ['heard', 'understood', 'checked', 'outcome'].forEach(function (k) { stepEls[k] = q('[data-step="' + k + '"] .lab-step__v', flowWrap); });
    function flow(heard, r) {
      if (!flowWrap) return;
      var steps = qa('.lab-step', flowWrap);
      steps.forEach(function (s) { s.classList.remove('is-on', 'is-warn'); });
      if (stepEls.heard) stepEls.heard.textContent = heard ? '“' + heard.slice(0, 56) + (heard.length > 56 ? '…' : '') + '”' : 'Waiting for the first message…';
      if (stepEls.understood) stepEls.understood.textContent = r.intent || 'No rule matched';
      if (stepEls.checked) stepEls.checked.textContent = r.checked || '—';
      if (stepEls.outcome) stepEls.outcome.textContent = r.handover ? 'Passed to a sales agent · conversation attached' : 'Answered automatically · scripted reply';
      steps.forEach(function (s, i) {
        var go = function () { s.classList.add('is-on'); if (r.handover && s.getAttribute('data-step') === 'outcome') s.classList.add('is-warn'); };
        if (reduced) go(); else later(go, i * 120);
      });
    }
    function trace(r) {
      if (!techEl) return;
      var rows = [['scene', LAB.scene], ['project', project() + ' · ' + P().label], ['match', r.rule || 'none → fallback'],
        ['check', r.checked || '—'], ['outcome', r.handover ? 'handover' : 'auto-reply'], ['state', LAB.state]];
      techEl.textContent = rows.map(function (x) { return (x[0] + '            ').slice(0, 11) + x[1]; }).join('\n');
      if (techState) techState.textContent = 'scene ' + LAB.scene + ' · ' + (r.handover ? 'handover' : 'auto-reply');
    }

    /* ---------------------------------------------------------- scene A */
    function startA() {
      LAB.ctx = { asked: 0 }; LAB.state = 'A.open';
      return {
        text: 'Hi, this is ' + project() + '. I can answer questions on possession, amenities, RERA, location and sizes, and book a site visit. What would you like to know?',
        chips: ['Possession date', 'Amenities', 'RERA status', 'Location', 'Sizes', 'Talk to sales'],
        intent: 'Greeting', checked: 'nothing', rule: 'A.greeting'
      };
    }
    function answerA(raw) {
      var t = (raw || '').toLowerCase(), p = P(), c = LAB.ctx;
      c.asked = (c.asked || 0) + 1;
      var follow = ['Possession date', 'Amenities', 'RERA status', 'Location', 'Sizes', 'Book a site visit'];
      if (hasAny(t, ['agent', 'human', 'person', 'call me', 'callback', 'talk to sales', 'negotiat', 'discount', 'offer'])) {
        LAB.state = 'A.handover';
        return { text: 'Sure. A sales agent will pick this up here, with this conversation attached. Discounts and offers are theirs to discuss.', chips: follow, intent: 'Wants a person', checked: 'sales roster', rule: 'A.handover', handover: true };
      }
      if (hasAny(t, ['possession', 'handover date', 'ready', 'completion', 'when'])) return { text: 'Possession: ' + p.possession + '. ' + p.towers + '. The construction update goes out every month on WhatsApp.', chips: follow, intent: 'Possession date', checked: 'project facts', rule: 'A.possession' };
      if (hasAny(t, ['amenit', 'facilit', 'pool', 'gym', 'club'])) return { text: 'Amenities include ' + p.amenities.slice(0, -1).join(', ') + ' and ' + p.amenities[p.amenities.length - 1] + '.', chips: follow, intent: 'Amenities', checked: 'project facts', rule: 'A.amenities' };
      if (hasAny(t, ['rera', 'approval', 'approved', 'legal', 'title', 'khata', 'oc ', 'cc '])) return { text: 'The project is RERA registered; the registration number is printed on the brochure and on every ad. For approvals and title documents, a sales agent can share copies.', chips: follow, intent: 'RERA / approvals', checked: 'project facts', rule: 'A.rera' };
      if (hasAny(t, ['location', 'where', 'address', 'map', 'distance', 'metro', 'airport', 'school'])) return { text: p.name === project() ? project() + ' is on ' + p.where + '. I can send the location pin and the nearby schools, hospitals and metro distances.' : project() + ' is at ' + p.where + ' (sample). I can send the location pin.', chips: follow, intent: 'Location', checked: 'project facts', rule: 'A.location' };
      if (hasAny(t, ['size', 'bhk', 'config', 'carpet', 'sq ft', 'sqft', 'area', 'plot', 'office', 'villa'])) return { text: 'Configurations: ' + p.configs.map(function (x) { return x.k + ' (' + x.size + ')'; }).join(', ') + '.', chips: follow, intent: 'Configurations', checked: 'inventory', rule: 'A.sizes' };
      if (hasAny(t, ['price', 'cost', 'rate', 'how much', 'budget'])) return { text: 'Prices change with floor and facing, so the sales team shares the current price sheet. Tell me the configuration and I will have it sent to you.', chips: p.configs.map(function (x) { return x.k; }), intent: 'Price on request', checked: 'price policy', rule: 'A.price' };
      if (hasAny(t, ['park'])) return { text: p.parking, chips: follow, intent: 'Parking', checked: 'project facts', rule: 'A.parking' };
      if (hasAny(t, ['loan', 'bank', 'emi', 'finance'])) return { text: 'Most major banks lend on projects like this. A sales agent can help with the paperwork and connect you with a home-loan advisor.', chips: follow, intent: 'Home loan', checked: 'project facts', rule: 'A.loan' };
      if (hasAny(t, ['visit', 'see the', 'site', 'show flat', 'sample flat'])) return { text: 'Happy to. Scenario C books the visit; or tap below and I will switch to it.', chips: [{ label: 'Book a site visit', value: '__toC' }], intent: 'Site visit', checked: 'sales calendar', rule: 'A.visit' };
      if (hasAny(t, ['brochure', 'floor plan', 'pdf'])) return { text: 'I can send the brochure and floor plans right away.', chips: [{ label: 'Send the brochure', value: '__toD' }], intent: 'Brochure', checked: 'documents', rule: 'A.brochure' };
      if (hasAny(t, ['thank', 'thanks', 'ok', 'great', 'cool'])) return { text: 'You are welcome. Anything else about ' + project() + '?', chips: follow, intent: 'Thanks', checked: 'nothing', rule: 'A.thanks' };
      LAB.state = 'A.fallback';
      return { text: 'Good question. I do not have that in the project facts, so I have passed it to a sales agent; they will reply here shortly.', chips: follow, intent: 'Not in the project facts', checked: 'project facts', rule: 'A.fallback', handover: true };
    }

    /* ---------------------------------------------------------- scene B */
    function startB() {
      LAB.ctx = { step: 'cfg', lead: { cfg: '', budget: '', area: '', time: '', loan: '', score: '' } };
      LAB.state = 'B.cfg'; bus.emit('lead', LAB.ctx.lead);
      return { text: 'Hi, welcome to ' + project() + '. A few quick questions so the right homes reach you. Which configuration are you looking for?', chips: P().configs.map(function (x) { return x.k; }), intent: 'Qualification started', checked: 'inventory', rule: 'B.start' };
    }
    function scoreB(c) {
      var need = 1;
      P().configs.forEach(function (x) { if (x.k === c.lead.cfg) need = x.need; });
      var pts = 0;
      pts += c.budgetIx >= need ? 2 : 0;
      pts += (c.lead.area === P().area || /anywhere/i.test(c.lead.area)) ? 1 : 0;
      pts += c.lead.time === TIMES[0] ? 2 : c.lead.time === TIMES[1] ? 1 : 0;
      pts += /own funds/i.test(c.lead.loan) ? 1 : /need a loan/i.test(c.lead.loan) ? 1 : 0;
      return pts >= 5 ? 'Hot' : pts >= 3 ? 'Warm' : 'Nurture';
    }
    function handleB(raw) {
      var t = (raw || '').toLowerCase(), c = LAB.ctx, p = P();
      if (hasAny(t, ['start over', 'restart'])) return startB();
      if (c.step === 'cfg') {
        var pick = '';
        p.configs.forEach(function (x) { if (!pick && t.indexOf(x.k.toLowerCase().split(' ')[0]) !== -1) pick = x.k; });
        if (!pick) { var m = t.match(/([1-5])\s*-?\s*bhk/); if (m) p.configs.forEach(function (x) { if (x.k.indexOf(m[1]) === 0) pick = x.k; }); }
        if (!pick) return { text: 'Which of these fits best?', chips: p.configs.map(function (x) { return x.k; }), intent: 'Configuration unclear', checked: 'inventory', rule: 'B.cfg.retry' };
        c.lead.cfg = pick; c.step = 'budget'; LAB.state = 'B.budget'; bus.emit('lead', c.lead);
        return { text: pick + ', noted. What budget are you working with?', chips: BANDS.slice(), intent: 'Configuration captured', checked: 'inventory', rule: 'B.cfg' };
      }
      if (c.step === 'budget') {
        var b = parseBudget(raw);
        if (b < 0) return { text: 'A rough range is fine, for example “around 1.5 Cr”.', chips: BANDS.slice(), intent: 'Budget unclear', checked: 'nothing', rule: 'B.budget.retry' };
        c.budgetIx = b; c.lead.budget = BANDS[b]; c.step = 'area'; LAB.state = 'B.area'; bus.emit('lead', c.lead);
        return { text: 'Thanks. Which area do you prefer?', chips: [p.area].concat(PLACES_EXTRA), intent: 'Budget captured', checked: 'price bands', rule: 'B.budget' };
      }
      if (c.step === 'area') {
        c.lead.area = safe(raw, 32); c.step = 'time'; LAB.state = 'B.time'; bus.emit('lead', c.lead);
        return { text: 'When are you planning to buy?', chips: TIMES.slice(), intent: 'Area captured', checked: 'nothing', rule: 'B.area' };
      }
      if (c.step === 'time') {
        var tm = TIMES[3];
        if (hasAny(t, ['within', 'immediate', 'asap', 'this month', '0-3', '1 month', '2 month', '3 month'])) tm = TIMES[0];
        if (hasAny(t, ['3–6', '3-6', 'six', '6 month', 'few months'])) tm = TIMES[1];
        if (hasAny(t, ['6–12', '6-12', 'year', '12'])) tm = TIMES[2];
        TIMES.forEach(function (x) { if (t.trim() === x.toLowerCase()) tm = x; });
        c.lead.time = tm; c.step = 'loan'; LAB.state = 'B.loan'; bus.emit('lead', c.lead);
        return { text: 'And will you need a home loan?', chips: LOANS.slice(), intent: 'Timeline captured', checked: 'nothing', rule: 'B.time' };
      }
      if (c.step === 'loan') {
        c.lead.loan = hasAny(t, ['no', 'own', 'cash', 'self']) && !hasAny(t, ['not sure']) ? LOANS[1] : hasAny(t, ['yes', 'need', 'loan']) && !hasAny(t, ['not sure']) ? LOANS[0] : LOANS[2];
        c.lead.score = scoreB(c); c.step = 'done'; LAB.state = 'B.scored'; bus.emit('lead', c.lead);
        var next = c.lead.score === 'Hot' ? 'A sales agent will call within the hour to set up a site visit.'
          : c.lead.score === 'Warm' ? 'I will send the brochure and floor plan now, and invite you for a site visit this weekend.'
          : 'I will keep you posted with monthly updates, and you can ask for a visit any time.';
        return {
          text: 'Thank you, that is everything I need. ' + next, intent: 'Lead scored · ' + c.lead.score, checked: 'scoring rules', rule: 'B.score',
          ticket: ['Lead · ' + c.lead.cfg + ' · ' + c.lead.budget, 'Area · ' + c.lead.area + ' · ' + c.lead.time, 'Score · ' + c.lead.score.toUpperCase()],
          chips: [{ label: 'Start over', value: 'start over' }], handover: c.lead.score === 'Hot'
        };
      }
      return { text: 'You can start over to try different answers.', chips: [{ label: 'Start over', value: 'start over' }], intent: 'Finished', checked: 'nothing', rule: 'B.post' };
    }

    /* ---------------------------------------------------------- scene C */
    function startC() {
      LAB.ctx = { step: 'cfg', days: weekendDays(4) }; LAB.state = 'C.cfg';
      bus.emit('visit', { hint: null });
      return { text: 'Let us book your site visit to ' + project() + '. Which home would you like to see?', chips: P().configs.map(function (x) { return x.k; }), intent: 'Site visit started', checked: 'show flats', rule: 'C.start' };
    }
    function handleC(raw) {
      var t = (raw || '').toLowerCase(), c = LAB.ctx, p = P();
      if (hasAny(t, ['start over', 'restart'])) return startC();
      if (c.step === 'cfg') {
        var pick = '';
        p.configs.forEach(function (x) { if (!pick && t.indexOf(x.k.toLowerCase().split(' ')[0]) !== -1) pick = x.k; });
        c.cfg = pick || p.configs[0].k; c.step = 'day'; LAB.state = 'C.day';
        return { text: 'The ' + c.cfg + ' show flat is open on weekends. Which day suits you?', chips: c.days.map(function (d) { return d.label; }), intent: 'Show flat chosen', checked: 'sales calendar', rule: 'C.cfg' };
      }
      if (c.step === 'day') {
        var day = null;
        c.days.forEach(function (d) { if (!day && (t.trim() === d.label.toLowerCase() || t.indexOf(String(d.date)) !== -1)) day = d; });
        if (!day) c.days.forEach(function (d) { if (!day && t.indexOf(d.short.toLowerCase()) !== -1) day = d; });
        if (!day) return { text: 'Pick one of these days:', chips: c.days.map(function (d) { return d.label; }), intent: 'Day unclear', checked: 'sales calendar', rule: 'C.day.retry' };
        c.day = day; c.step = 'slot'; LAB.state = 'C.slot';
        bus.emit('visit', { hint: { day: day.key } });
        var taken = takenOn(day.key);
        return { text: day.label + ' has these slots open:', chips: SLOTS.filter(function (s) { return taken.indexOf(s) === -1; }), intent: 'Day chosen', checked: 'sales calendar', rule: 'C.day' };
      }
      if (c.step === 'slot') {
        var slot = '';
        SLOTS.forEach(function (s) { if (!slot && t.indexOf(s.split(' ')[0]) !== -1) slot = s; });
        if (!slot || takenOn(c.day.key).indexOf(slot) !== -1) return { text: 'That slot is taken. These are open:', chips: SLOTS.filter(function (s) { return takenOn(c.day.key).indexOf(s) === -1; }), intent: 'Slot unavailable', checked: 'sales calendar', rule: 'C.slot.retry' };
        c.slot = slot; c.step = 'name'; LAB.state = 'C.name';
        bus.emit('visit', { hint: { day: c.day.key, slot: slot } });
        return { text: c.day.label + ', ' + slot + ' is held for you. Who should I book it under?', chips: [], intent: 'Slot held', checked: 'sales calendar', rule: 'C.slot' };
      }
      if (c.step === 'name') {
        c.name = safe(raw, 28) || 'Guest'; c.step = 'done'; LAB.state = 'C.booked';
        var ref = 'SV-' + (1000 + Math.floor(Math.random() * 9000));
        bus.emit('visit', { booked: { day: c.day.key, label: c.day.label, slot: c.slot, name: c.name, cfg: c.cfg } });
        later(function () {
          if (LAB.scene !== 'C') return;
          say({ text: 'Reminder scheduled for the day before, and the location pin two hours before your visit. Reply here if your plans change.', intent: 'Reminders scheduled', checked: 'calendar', rule: 'C.reminders' });
        }, 1500);
        return {
          text: 'Booked. See you at ' + project() + '. (scripted: nothing real was booked)',
          ticket: ['Site visit · ' + c.day.label + ' · ' + c.slot, 'Show flat · ' + c.cfg, 'Guest · ' + c.name, 'Ref ' + ref],
          intent: 'Site visit booked', checked: 'sales calendar', rule: 'C.book', chips: [{ label: 'Start over', value: 'start over' }]
        };
      }
      return { text: 'You can start over to book another slot.', chips: [{ label: 'Start over', value: 'start over' }], intent: 'Finished', checked: 'nothing', rule: 'C.post' };
    }
    /* stable fictional bookings so the calendar looks lived-in */
    function takenOn(key) {
      var seed = { 0: ['12:00 pm'], 1: ['10:30 am', '5:00 pm'], 2: ['3:30 pm'], 3: ['12:00 pm', '3:30 pm'] };
      var days = weekendDays(4), out = [];
      days.forEach(function (d, i) { if (d.key === key) out = (seed[i] || []).slice(); });
      (booked || []).forEach(function (b) { if (b.day === key) out.push(b.slot); });
      return out;
    }
    var booked = [];

    /* ---------------------------------------------------------- scene D */
    function startD() {
      LAB.ctx = { step: 'cfg' }; LAB.state = 'D.cfg';
      bus.emit('follow', { reset: true });
      return { text: 'I can send the brochure and floor plans for ' + project() + '. Which home should the floor plan be for?', chips: P().configs.map(function (x) { return x.k; }), intent: 'Brochure request', checked: 'documents', rule: 'D.start' };
    }
    function handleD(raw) {
      var t = (raw || '').toLowerCase(), c = LAB.ctx, p = P();
      if (hasAny(t, ['start over', 'restart'])) return startD();
      if (hasAny(t, ['agent', 'human', 'person', 'call me'])) {
        c.step = 'done'; bus.emit('follow', { stage: 4 });
        return { text: 'Of course. A sales agent has this conversation and will reply here.', intent: 'Wants a person', checked: 'sales roster', rule: 'D.handover.early', handover: true, chips: [{ label: 'Start over', value: 'start over' }] };
      }
      if (c.step === 'cfg') {
        var pick = '';
        p.configs.forEach(function (x) { if (!pick && t.indexOf(x.k.toLowerCase().split(' ')[0]) !== -1) pick = x.k; });
        c.cfg = pick || p.configs[0].k; c.step = 'sent'; LAB.state = 'D.sent';
        bus.emit('follow', { stage: 1, cfg: c.cfg });
        later(function () {
          if (LAB.scene !== 'D') return;
          LAB.state = 'D.sequence'; bus.emit('follow', { stage: 2 });
          say({
            text: 'Here is what happens next, automatically:',
            ticket: ['Today · brochure + plan sent ✓', 'Day 2 · “Any questions on the plan?”', 'Day 5 · site-visit invite with open slots', 'Day 10 · current price sheet, then a sales agent'],
            intent: 'Follow-up sequence scheduled', checked: 'follow-up rules', rule: 'D.sequence'
          });
          later(function () {
            if (LAB.scene !== 'D') return;
            LAB.state = 'D.handover'; c.step = 'done'; bus.emit('follow', { stage: 4 });
            say({
              text: 'A sales agent now has your request, the plan you chose and this conversation, so nobody asks you twice. Reply here any time.',
              intent: 'Handed to sales agent', checked: 'sales roster', rule: 'D.handover', handover: true,
              chips: [{ label: 'Start over', value: 'start over' }]
            });
          }, 2600);
        }, 2000);
        return {
          text: 'Sent. The brochure and the ' + c.cfg + ' floor plan are below, and you can walk through the home in 3D.',
          ticket: ['Brochure · ' + project() + ' · PDF', 'Floor plan · ' + c.cfg + ' · PDF', 'Location pin · ' + p.where],
          go3d: true, intent: 'Documents sent', checked: 'document library', rule: 'D.send'
        };
      }
      if (c.step === 'sent') return { text: 'One moment, setting up your follow-ups…', intent: 'Busy', checked: 'nothing', rule: 'D.wait' };
      return { text: 'A sales agent has this now. You can start over to run it again.', chips: [{ label: 'Start over', value: 'start over' }], intent: 'With sales', checked: 'nothing', rule: 'D.post' };
    }

    /* -------------------------------------------------------- dispatcher */
    function handle(raw, opts) {
      opts = opts || {};
      var v = String(raw == null ? '' : raw);
      if (!v.trim() || LAB.busy) return;
      if (v === '__toC') { setScene('C', true); return; }
      if (v === '__toD') { setScene('D', true); return; }
      bubble('user', v);
      bus.emit('user', { text: v, ghost: !!opts.ghost });
      var r = LAB.scene === 'A' ? answerA(v) : LAB.scene === 'B' ? handleB(v) : LAB.scene === 'C' ? handleC(v) : handleD(v);
      say(r, { heard: v });
    }

    var STATUS = { A: 'sales desk · usually replies instantly', B: 'sales desk · new enquiry', C: 'site visits · weekends', D: 'sales desk · documents' };
    function setScene(letter, autoRun) {
      letter = /^[ABCD]$/.test(letter) ? letter : 'A';
      clearTimers(); typing(false);
      LAB.busy = false; LAB.scene = letter; LAB.ctx = {}; LAB.state = 'idle';
      if (nameEl) nameEl.textContent = project();
      if (statusEl) statusEl.textContent = STATUS[letter];
      if (avatarEl) avatarEl.textContent = initials(project());
      qa('.scenario', scenWrap).forEach(function (b) {
        var on = b.getAttribute('data-pl-scene') === letter;
        b.classList.toggle('is-active', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1;
      });
      log.innerHTML = ''; quick.innerHTML = '';
      if (techEl) techEl.textContent = 'idle       awaiting message';
      if (techState) techState.textContent = 'scene ' + letter + ' · ready';
      if (flowWrap) {
        qa('.lab-step', flowWrap).forEach(function (s) { s.classList.remove('is-on', 'is-warn'); });
        Object.keys(stepEls).forEach(function (k) { if (stepEls[k]) stepEls[k].textContent = k === 'heard' ? 'Waiting for the first message…' : '—'; });
      }
      bus.emit('scene', { scene: letter });
      if (!autoRun) return;
      LAB.busy = true;   /* the greeting is on its way; hold input until it lands */
      later(function () {
        LAB.busy = false;
        say(letter === 'A' ? startA() : letter === 'B' ? startB() : letter === 'C' ? startC() : startD(), { heard: '' });
      }, 220);
    }

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var v = input.value; input.value = '';
      handle(v, {});
    });
    var scenBtns = qa('.scenario', scenWrap);
    scenBtns.forEach(function (b, i) {
      b.addEventListener('click', function () { setScene(b.getAttribute('data-pl-scene'), true); });
      b.addEventListener('keydown', function (e) {
        if (['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft'].indexOf(e.key) === -1) return;
        e.preventDefault();
        var d = (e.key === 'ArrowDown' || e.key === 'ArrowRight') ? 1 : -1;
        var n = scenBtns[(i + d + scenBtns.length) % scenBtns.length];
        n.focus(); setScene(n.getAttribute('data-pl-scene'), true);
      });
    });
    qa('[data-pl-reset]', root).forEach(function (b) {
      b.addEventListener('click', function () { setScene(LAB.scene, true); bus.emit('reset', {}); });
    });

    /* tabs */
    function selectTab(key, focus) {
      qa('[role="tab"]', tabsWrap).forEach(function (b) {
        var on = b.getAttribute('data-pl-tab') === key;
        b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1;
        if (on && focus) b.focus();
      });
      Object.keys(panes).forEach(function (k) { if (panes[k]) { if (k === key) panes[k].removeAttribute('hidden'); else panes[k].setAttribute('hidden', ''); } });
    }
    var tabBtns = qa('[role="tab"]', tabsWrap);
    tabBtns.forEach(function (b, i) {
      b.addEventListener('click', function () { selectTab(b.getAttribute('data-pl-tab')); });
      b.addEventListener('keydown', function (e) {
        var k = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
        if (!k) return;
        e.preventDefault(); selectTab(tabBtns[(i + k + tabBtns.length) % tabBtns.length].getAttribute('data-pl-tab'), true);
      });
    });

    /* personaliser */
    var typeBtns = [];
    Object.keys(PRESETS).forEach(function (key) {
      var b = el('button', 'lab-seg__btn', PRESETS[key].label);
      b.type = 'button'; b.setAttribute('data-type', key); b.setAttribute('aria-pressed', key === LAB.type ? 'true' : 'false');
      if (key === LAB.type) b.classList.add('is-on');
      b.addEventListener('click', function () {
        typeBtns.forEach(function (x) { x.classList.remove('is-on'); x.setAttribute('aria-pressed', 'false'); });
        b.classList.add('is-on'); b.setAttribute('aria-pressed', 'true');
        LAB.pendingType = key;
        if (nameInput) nameInput.placeholder = PRESETS[key].name;
      });
      typeWrap.appendChild(b); typeBtns.push(b);
    });
    function apply(type, name) {
      LAB.type = PRESETS[type] ? type : 'apartments';
      LAB.name = safe(name, 32);
      typeBtns.forEach(function (x) { var on = x.getAttribute('data-type') === LAB.type; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      if (personD) personD.removeAttribute('open');
      booked = [];
      bus.emit('business', {});
      setScene(LAB.scene, true);
    }
    var applyBtn = q('[data-pl-apply]', root), demoBtn = q('[data-pl-reset-demo]', root);
    if (applyBtn) applyBtn.addEventListener('click', function () { apply(LAB.pendingType || LAB.type, nameInput.value); });
    if (nameInput) nameInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); apply(LAB.pendingType || LAB.type, nameInput.value); } });
    if (demoBtn) demoBtn.addEventListener('click', function () { nameInput.value = ''; LAB.pendingType = 'apartments'; apply('apartments', ''); });

    /* clock */
    function tick() {
      var d = new Date(), h = d.getHours(), m = d.getMinutes();
      qa('[data-pl-clock]', root).forEach(function (n) { n.textContent = (((h + 11) % 12) + 1) + ':' + (m < 10 ? '0' + m : m); });
    }
    tick(); setInterval(tick, 30000);

    /* ================================================== SALES CRM (owner) */
    var own = {
      main: q('[data-pl-own-main]', root), needs: q('[data-pl-needs]', root), needsList: q('[data-pl-needs-list]', root),
      auto: q('[data-pl-auto-n]', root), hand: q('[data-pl-hand-n]', root), visits: q('[data-pl-visit-n]', root), live: q('[data-pl-own-live]', root)
    };
    var O = { a: 0, h: 0, v: 0, threads: [], needs: [], lead: null, hint: null, follow: { stage: 0, cfg: '' }, last: '' };
    function node(tag, cls, text) { return el(tag, cls, text); }
    function bump(n, v) { if (!n) return; n.textContent = String(v); var m = n.parentNode; m.classList.remove('is-bump'); void m.offsetWidth; m.classList.add('is-bump'); }
    function field(card, label, value) {
      var r = node('div', 'lab-own__field' + (value ? ' is-set' : ''));
      r.appendChild(node('span', null, label)); r.appendChild(node('b', null, value || '—'));
      card.appendChild(r);
    }
    function row(av, who, when, snip, tags) {
      var r = node('div', 'lab-own__row'), b = node('div', 'lab-own__b'), top = node('div', 'lab-own__top');
      r.appendChild(node('span', 'lab-own__av', av));
      top.appendChild(node('strong', null, who)); top.appendChild(node('time', null, when)); b.appendChild(top);
      b.appendChild(node('div', 'lab-own__snip', snip));
      var tg = node('div', 'lab-own__tags');
      tags.forEach(function (t) { tg.appendChild(node('span', 'lab-own__tag' + (t[1] ? ' ' + t[1] : ''), t[0])); });
      b.appendChild(tg); r.appendChild(b);
      return r;
    }
    var SEED = [
      ['RK', 'Ravi K. (demo)', 'Property portal', 'Warm', '3 BHK · ₹1.2 – 2 Cr'],
      ['MS', 'Meera S. (demo)', 'Instagram ad', 'Hot', 'Site visit this weekend'],
      ['SP', 'Sanjay P. (demo)', 'Website', 'Nurture', 'Exploring · 6–12 months']
    ];
    function paintA() {
      if (!O.threads.length) { own.main.appendChild(node('p', 'lab-empty', 'Questions land here as they are answered.')); return; }
      O.threads.slice(-4).reverse().forEach(function (t) {
        own.main.appendChild(row('YO', 'You · website chat', t.time, t.q, [[t.intent], [t.handover ? 'Needs sales' : 'Answered', t.handover ? 'is-warn' : 'is-auto']]));
      });
    }
    function paintB() {
      var l = O.lead || {};
      var card = node('div', 'lab-own__lead'), head = node('div', 'lab-own__lead-h');
      head.appendChild(node('strong', null, 'You · website chat'));
      head.appendChild(node('span', 'lab-own__tag ' + (l.score === 'Hot' ? 'is-warn' : l.score ? 'is-auto' : ''), l.score || 'New'));
      card.appendChild(head);
      field(card, 'Configuration', l.cfg); field(card, 'Budget', l.budget); field(card, 'Area', l.area);
      field(card, 'Timeline', l.time); field(card, 'Home loan', l.loan);
      own.main.appendChild(card);
      own.main.appendChild(node('p', 'lab-own__sub', 'Pipeline · demo data'));
      SEED.forEach(function (s) { own.main.appendChild(row(s[0], s[1], s[2], s[4], [[s[3], s[3] === 'Hot' ? 'is-warn' : 'is-auto']])); });
    }
    function paintC() {
      var days = weekendDays(4), act = (O.hint && O.hint.day) || (booked.length ? booked[booked.length - 1].day : days[0].key);
      var week = node('div', 'lab-own__week');
      days.forEach(function (d) {
        var cell = node('div', 'lab-own__day' + (d.key === act ? ' is-on' : ''));
        cell.appendChild(node('b', null, d.short)); cell.appendChild(node('span', null, String(d.date)));
        week.appendChild(cell);
      });
      own.main.appendChild(week);
      var grid = node('div', 'lab-own__slots'), taken = takenOn(act);
      SLOTS.forEach(function (s) {
        var mine = booked.some(function (b) { return b.day === act && b.slot === s; });
        var hint = O.hint && O.hint.day === act && O.hint.slot === s && !mine;
        var cell = node('div', 'lab-own__slot' + (taken.indexOf(s) !== -1 ? ' is-booked' : '') + (hint ? ' is-hint' : '') + (mine && O.pop ? ' is-pop' : ''), s);
        cell.title = taken.indexOf(s) !== -1 ? (mine ? 'You · demo' : 'Booked · demo') : (hint ? 'Being picked now' : 'Open');
        grid.appendChild(cell);
      });
      own.main.appendChild(grid);
      own.main.appendChild(node('p', 'lab-own__sub', 'Sales calendar · weekends · demo data'));
      booked.slice().reverse().forEach(function (b) {
        own.main.appendChild(row('YO', b.name, b.label, b.cfg + ' show flat · ' + b.slot, [['Confirmed', 'is-auto'], ['Reminder set']]));
      });
      O.pop = false;
    }
    function paintD() {
      var f = O.follow, steps = [
        ['Brochure + floor plan', f.cfg ? f.cfg + ' · sent today' : 'waiting for a request'],
        ['Day 2 · questions on the plan', 'automatic'],
        ['Day 5 · site-visit invite', 'automatic'],
        ['Day 10 · price sheet', 'automatic'],
        ['Sales agent', 'takes over with full history']
      ];
      var done = [f.stage >= 1, f.stage >= 2, f.stage >= 2, f.stage >= 2, f.stage >= 4];
      var card = node('div', 'lab-own__lead'), head = node('div', 'lab-own__lead-h');
      head.appendChild(node('strong', null, 'Follow-up queue · You'));
      head.appendChild(node('span', 'lab-own__tag ' + (f.stage >= 4 ? 'is-warn' : f.stage ? 'is-auto' : ''), f.stage >= 4 ? 'With sales' : f.stage >= 2 ? 'Scheduled' : f.stage ? 'Sent' : 'Idle'));
      card.appendChild(head);
      steps.forEach(function (s, i) { field(card, s[0], done[i] ? (i === 0 ? s[1] : i === 4 ? 'assigned' : 'scheduled') : ''); });
      own.main.appendChild(card);
      own.main.appendChild(node('div', 'lab-own__mini', 'Every message pauses the moment the buyer replies, so nobody gets chased after they have answered.'));
    }
    function paintOwner() {
      if (!own.main) return;
      own.main.innerHTML = '';
      var s = LAB.scene;
      if (s === 'A') paintA(); else if (s === 'B') paintB(); else if (s === 'C') paintC(); else paintD();
      if (own.live) own.live.textContent = s === 'A' ? 'Watching the enquiries' : s === 'B' ? 'Watching the pipeline' : s === 'C' ? 'Watching the calendar' : 'Watching the follow-ups';
      if (own.needs) {
        if (!O.needs.length) { own.needs.setAttribute('hidden', ''); own.needsList.innerHTML = ''; }
        else {
          own.needs.removeAttribute('hidden'); own.needsList.innerHTML = '';
          O.needs.slice(-3).reverse().forEach(function (n) { own.needsList.appendChild(node('div', 'lab-own__mini', n)); });
        }
      }
    }
    bus.on('scene', function (e) {
      if (e.scene === 'A') O.threads = [];
      if (e.scene === 'B') O.lead = null;
      if (e.scene === 'C') O.hint = null;
      if (e.scene === 'D') O.follow = { stage: 0, cfg: '' };
      paintOwner();
    });
    bus.on('business', function () { O.threads = []; O.needs = []; O.lead = null; O.hint = null; O.a = O.h = O.v = 0; bump(own.auto, 0); bump(own.hand, 0); bump(own.visits, 0); });
    bus.on('reset', function () { O.needs = []; paintOwner(); });
    bus.on('user', function (e) { O.last = e.text; });
    bus.on('reply', function (r) {
      if (r.handover) {
        O.h++; bump(own.hand, O.h);
        O.needs.push(LAB.scene === 'B' && O.lead ? 'Hot lead · ' + O.lead.cfg + ' · ' + O.lead.budget
          : LAB.scene === 'D' ? 'Follow-up lead · ' + (O.follow.cfg || 'brochure request')
          : O.last ? '“' + O.last.slice(0, 60) + '”' : 'Conversation flagged');
      } else { O.a++; bump(own.auto, O.a); }
      if (LAB.scene === 'A' && O.last && r.rule !== 'A.greeting') O.threads.push({ q: O.last, intent: r.intent, handover: !!r.handover, time: now() });
      paintOwner();
    });
    bus.on('lead', function (l) { O.lead = JSON.parse(JSON.stringify(l)); if (LAB.scene === 'B') paintOwner(); });
    bus.on('visit', function (v) {
      if (v.hint !== undefined) O.hint = v.hint;
      if (v.booked) { booked.push(v.booked); O.hint = { day: v.booked.day }; O.pop = true; O.v++; bump(own.visits, O.v); }
      if (LAB.scene === 'C') paintOwner();
    });
    bus.on('follow', function (f) {
      if (f.reset) O.follow = { stage: 0, cfg: '' };
      if (f.stage) O.follow.stage = Math.max(O.follow.stage, f.stage);
      if (f.cfg) O.follow.cfg = f.cfg;
      if (LAB.scene === 'D') paintOwner();
    });

    /* ================================================================ CTA */
    var cta = q('[data-pl-cta]', root), ctaShown = false;
    function waHref() {
      var names = { A: 'the enquiry desk', B: 'lead qualification', C: 'site visit booking', D: 'the brochure and follow-up flow' };
      var t = 'Hi Specter Automations, I tried ' + names[LAB.scene] + ' in your real estate assistant demo';
      if (LAB.name) t += ' with my project name, ' + LAB.name;
      t += ' (' + P().label.toLowerCase() + '). I would like to talk about something similar.';
      return 'https://wa.me/' + WA + '?text=' + encodeURIComponent(t);
    }
    function paintWa() { qa('[data-pl-cta-wa],[data-pl-cta-mini]', root).forEach(function (a) { a.href = waHref(); }); }
    function showCta() { if (ctaShown || !cta) return; ctaShown = true; paintWa(); cta.classList.add('is-on'); }
    var repliesA = 0;
    bus.on('reply', function (r) {
      paintWa();
      if (LAB.scene === 'A' && ++repliesA >= 4) showCta();
      if (/Lead scored|Site visit booked|Handed to sales/.test(r.intent || '')) showCta();
    });
    var cta3d = q('[data-pl-cta-3d]', root);
    if (cta3d) cta3d.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); go3d(); });

    /* ========================================================= GHOST DEMO */
    var playBtn = q('[data-pl-play]', root), playLabel = q('[data-pl-play-label]', root);
    var autoBox = q('[data-pl-auto]', root), ghostStatus = q('[data-pl-status]', root);
    var G = { playing: false, finished: false, ran: false, touched: false, seen: false, steps: [], idx: 0, injecting: false, timer: null };
    function gStatus(t) { if (ghostStatus) ghostStatus.textContent = t; }
    function gPaint() {
      if (!playLabel) return;
      playLabel.textContent = G.playing ? 'Skip' : G.finished ? '↻ Replay' : '▶ Watch demo';
      playBtn.setAttribute('aria-label', G.playing ? 'Skip the guided demo' : G.finished ? 'Replay the guided demo' : 'Watch a guided demo of this scenario');
      playBtn.classList.toggle('is-busy', G.playing);
    }
    function script(scene) {
      var p = P(), cfg = p.configs[Math.min(1, p.configs.length - 1)].k, days = weekendDays(4);
      if (scene === 'A') return [['When is possession?', 1500], ['Which amenities are there?', 1500], ['Is it RERA registered?', 1500], ['Can I talk to someone about offers?', 1400]];
      if (scene === 'B') return [[cfg, 1300], ['Around 1.5 Cr', 1300], [p.area, 1300], ['Within 3 months', 1300], ['Yes, need a loan', 1400]];
      if (scene === 'C') return [[cfg, 1300], [days[0].label, 1300], ['3:30 pm', 1300], ['Anita (demo)', 1400]];
      return [[cfg, 6500]];
    }
    function typeInto(text, done) {
      input.value = '';
      var i = 0, per = reduced ? 0 : 32;
      (function step() {
        if (!G.playing) { input.value = ''; return; }
        i++; input.value = text.slice(0, i);
        if (i < text.length) G.timer = later(step, per);
        else G.timer = later(function () { if (!G.playing) return; input.value = ''; done(text); }, reduced ? 30 : 300);
      })();
    }
    function runStep() {
      if (!G.playing) return;
      if (G.idx >= G.steps.length) { gFinish(); return; }
      var st = G.steps[G.idx++];
      typeInto(st[0], function (v) {
        if (!G.playing) return;
        G.injecting = true; handle(v, { ghost: true }); G.injecting = false;
        G.timer = later(runStep, reduced ? 80 : st[1]);
      });
    }
    function gStart(auto) {
      if (G.playing) return;
      G.playing = true; G.finished = false; G.idx = 0; G.ran = true;
      G.steps = script(LAB.scene);
      if (phone) phone.classList.add('is-ghost');
      log.setAttribute('aria-live', 'off');
      gPaint(); gStatus(auto ? 'Demo playing · tap anywhere to take over' : 'Demo playing');
      later(runStep, reduced ? 60 : 600);
    }
    function gStop(reason) {
      var was = G.playing;
      G.playing = false;
      if (G.timer) { clearTimeout(G.timer); G.timer = null; }
      input.value = ''; input.placeholder = 'Type a message…';
      if (phone) phone.classList.remove('is-ghost');
      log.removeAttribute('aria-live');
      gPaint();
      if (was && reason === 'user') gStatus('Your turn — the demo stopped');
    }
    function gFinish() {
      G.playing = false; G.finished = true;
      if (phone) phone.classList.remove('is-ghost');
      log.removeAttribute('aria-live');
      input.placeholder = 'Now try your own…';
      gPaint(); gStatus('Demo finished — your turn');
    }
    if (playBtn) playBtn.addEventListener('click', function () {
      G.touched = true;
      if (G.playing) { gStop('manual'); gStatus('Demo skipped — your turn'); }
      else if (G.finished) { setScene(LAB.scene, true); G.finished = false; later(function () { gStart(false); }, reduced ? 80 : 700); }
      else gStart(false);
    });
    if (autoBox) autoBox.addEventListener('change', function () { gStatus(autoBox.checked ? '' : 'Auto-play off'); if (autoBox.checked) maybeAuto(); });
    root.addEventListener('click', function (e) {
      if (!(e.target instanceof Element) || e.target.closest('[data-pl-play],[data-pl-auto],.lab-switch')) return;
      G.touched = true;
      if (G.playing && !G.injecting) gStop('user');
    }, true);
    root.addEventListener('keydown', function () { G.touched = true; if (G.playing && !G.injecting) gStop('user'); }, true);
    bus.on('scene', function () { if (G.playing && !G.injecting) gStop('scene'); });
    function maybeAuto() {
      if (reduced || !autoBox || !autoBox.checked || G.ran || G.playing || G.touched || !G.seen) return;
      var c = navigator.connection; if (c && c.saveData) return;
      gStart(true);
    }
    if ('IntersectionObserver' in window && phone) {
      new IntersectionObserver(function (en) {
        en.forEach(function (e) {
          if (e.isIntersecting && e.intersectionRatio >= 0.6) { G.seen = true; maybeAuto(); }
          else if (!e.isIntersecting && G.playing) { gStop('viewport'); setScene(LAB.scene, true); G.ran = true; gStatus(''); }
        });
      }, { threshold: [0, 0.6] }).observe(phone);
    }
    doc.addEventListener('visibilitychange', function () { if (doc.hidden && G.playing) gStop('hidden'); });

    /* ------------------------------------------------------------ start */
    setScene('A', true);
    gPaint();

    window.__specterPropertyLab = {
      setScene: setScene,
      handle: function (t) { handle(t, {}); },
      state: function () { return { scene: LAB.scene, busy: LAB.busy, state: LAB.state, ctx: JSON.parse(JSON.stringify(LAB.ctx)) }; },
      ghost: { play: function () { G.touched = true; gStart(false); }, stop: function () { gStop('manual'); }, isPlaying: function () { return G.playing; } }
    };
  }

  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
