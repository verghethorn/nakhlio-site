/* Nakhlio — first script (no inline scripts on the page, so the Content-Security-Policy can forbid them) */
window.MG_APP = false;
window.NAKHLIO_V = 130;
/* v102: open to search engines. Each language of the home page has its own address (/?lang=xx, English = /).
   Personal addresses (chats, profiles, personal links/QR, shops, admin, demo, verification) never go into search. */
window.NK_BOT = /googlebot|google-inspectiontool|bingbot|yandexbot|duckduckbot|baiduspider|applebot|petalbot|crawler|spider/i.test(navigator.userAgent || '');
(function () {
  var q = location.search, head = document.head;
  var add = function (tag, attrs) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); head.appendChild(e); };
  if (/[?&](chat|u|c|i|shop|adm|demo)=|[?&]go=(passport|operator|verify|reports)/.test(q)) { var r = document.querySelector('meta[name=robots]'); if (r) r.setAttribute('content', 'noindex, nofollow'); else add('meta', { name: 'robots', content: 'noindex, nofollow' }); var c0 = document.querySelector('link[rel=canonical]'); if (c0) c0.remove(); return; }
  var m = /[?&]lang=([a-z]{2})(?:&|$)/.exec(q), codes = ['ar', 'ru', 'ur', 'id', 'ms', 'tr', 'bn', 'hi', 'fa', 'fr'];
  var l = m && codes.indexOf(m[1]) >= 0 ? m[1] : '';
  var cn = document.querySelector('link[rel=canonical]'), href = 'https://nakhlio.com/' + (l ? '?lang=' + l : ''); /* v127: update the static one, never add a second */
  if (cn) cn.setAttribute('href', href); else add('link', { rel: 'canonical', href: href });
  if (l) document.documentElement.setAttribute('lang', l);
})();
(function () {
  // fonts stylesheet loads without blocking the first paint
  var gf = document.getElementById('gf');
  if (gf) { var on = function () { gf.media = 'all'; }; if (gf.sheet) on(); else gf.addEventListener('load', on); }
  // splash screen
  var t0 = Date.now(), done = false;
  window.__hideSplash = function () { if (done) return; done = true; var s = document.getElementById('splash'); if (!s) return; var w = Math.max(0, 1600 - (Date.now() - t0)); if (sessionStorage.getItem('nk_sp')) w = 0; try { sessionStorage.setItem('nk_sp', '1'); } catch (e) {} setTimeout(function () { s.classList.add('out'); setTimeout(function () { s.remove(); }, 400); }, w); };
  setTimeout(window.__hideSplash, 8000);
  document.addEventListener('DOMContentLoaded', function () { var r = document.getElementById('root'); if (!r) return; if (r.firstElementChild) return window.__hideSplash(); new MutationObserver(function (m, ob) { if (r.firstElementChild) { ob.disconnect(); window.__hideSplash(); } }).observe(r, { childList: true }); });
  // small behaviours that used to be inline handlers
  document.addEventListener('error', function (e) { var t = e.target; if (t && t.tagName === 'IMG' && t.hasAttribute('data-rmerr')) t.remove(); }, true);
  document.addEventListener('input', function (e) { var t = e.target; if (!t || !t.dataset || !t.dataset.filt) return; var q = t.value.toLowerCase(); document.querySelectorAll(t.dataset.filt).forEach(function (x) { x.hidden = (x.dataset.nm || '').indexOf(q) < 0; }); });
  document.addEventListener('submit', function (e) { var f = e.target; if (!f || !f.dataset || !f.dataset.sub) return; e.preventDefault(); var b = document.getElementById(f.dataset.sub); if (b) b.click(); });
  document.addEventListener('keydown', function (e) { var t = e.target; if (e.key === 'Enter' && t && t.hasAttribute && t.hasAttribute('data-enter-next')) { e.preventDefault(); if (t.nextElementSibling) t.nextElementSibling.click(); } });
  document.addEventListener('scroll', function (e) { var t = e.target; if (!t || !t.hasAttribute || !t.hasAttribute('data-dots')) return; var i = Math.round(Math.abs(t.scrollLeft) / t.clientWidth); if (t.nextElementSibling) t.nextElementSibling.querySelectorAll('i').forEach(function (d, j) { d.classList.toggle('on', i === j); }); }, true);
})();
