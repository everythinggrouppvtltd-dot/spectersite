/* Scroll failsafe: if the intro loader is still holding the page after 9s
   (boot error, stalled assets), release the lock so the site can always scroll. */
setTimeout(function () {
  var b = document.body, h = document.documentElement;
  if (!b.classList.contains('is-loading')) return;
  b.classList.remove('is-loading');
  var l = document.querySelector('.loader');
  if (l && l.parentNode) l.parentNode.removeChild(l);
  try { if (window.SPECTER && window.SPECTER.lenis) window.SPECTER.lenis.start(); } catch (e) {}
  h.classList.remove('lenis-stopped');
}, 9000);
