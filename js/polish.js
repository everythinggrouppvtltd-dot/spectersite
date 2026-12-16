/* =========================================================================
   SPECTER AUTOMATIONS — polish.js
   Light that follows the cursor across cards. Pointer only, one listener,
   rAF-throttled. Skips the hero, the Manifesto and the footer.
   ========================================================================= */
(function () {
  'use strict';
  var doc = document;
  function init() {
    if (!window.matchMedia || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    var SEL = [
      '#lab .scenario', '#lab .lab__panel', '#lab .lab-prop__step', '#lab .lab-cta',
      '#property .scenario', '#property .lab__panel', '#property .prop-shot', '#property .lab-cta',
      '#work .beyond__row', '#work .rx__chat',
      '#crm .crm-panel', '#crm .auto', '#crm .task',
      '#nfc .cfg__group',
      '#contact .sx__card', '#contact .enq'
    ].join(',');
    var LIFT = /scenario|lab-prop__step|prop-shot|sx__card|auto\b|task\b/;
    doc.querySelectorAll(SEL).forEach(function (el) {
      if (el.closest('#manifesto,.hero,#footer')) return;
      if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
      el.classList.add('pg-host');
      if (LIFT.test(el.className)) el.classList.add('pg-lift');
      var g = doc.createElement('span');
      g.className = 'pg-glow'; g.setAttribute('aria-hidden', 'true');
      el.insertBefore(g, el.firstChild);
    });
    var pend = null, host = null;
    doc.addEventListener('pointermove', function (e) {
      pend = e;
      if (host === null) {
        host = requestAnimationFrame(function () {
          host = null;
          var t = pend.target && pend.target.closest ? pend.target.closest('.pg-host') : null;
          if (!t) return;
          var r = t.getBoundingClientRect();
          t.style.setProperty('--gx', (pend.clientX - r.left).toFixed(0) + 'px');
          t.style.setProperty('--gy', (pend.clientY - r.top).toFixed(0) + 'px');
        });
      }
    }, { passive: true });
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
