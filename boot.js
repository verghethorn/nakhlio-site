/* Nakhlio — first script (no inline scripts on the page, so the Content-Security-Policy can forbid them) */
window.MG_APP = false;
window.NAKHLIO_V = 114;
/* v102: open to search engines. Each language of the home page has its own address (/?lang=xx, English = /).
   Personal addresses (chats, profiles, personal links/QR, shops, admin, demo, verification) never go into search. */
window.NK_BOT = /googlebot|google-inspectiontool|bingbot|yandexbot|duckduckbot|baiduspider|applebot|petalbot|crawler|spider/i.test(navigator.userAgent || '');
(function () {
  var q = location.search, head = document.head;
  var add = function (tag, attrs) { var e = document.createElement(tag); for (var k in attrs) e.setAttribute(k, attrs[k]); head.appendChild(e); };
  if (/[?&](chat|u|c|i|shop|adm|demo)=|[?&]go=passport/.test(q)) { var r = document.querySelector('meta[name=robots]'); if (r) r.setAttribute('content', 'noindex, nofollow'); else add('meta', { name: 'robots', content: 'noindex, nofollow' }); return; }
  var m = /[?&]lang=([a-z]{2})(?:&|$)/.exec(q), codes = ['ar', 'ru', 'ur', 'id', 'ms', 'tr', 'bn', 'hi', 'fa', 'fr'];
  var l = m && codes.indexOf(m[1]) >= 0 ? m[1] : '';
  add('link', { rel: 'canonical', href: 'https://nakhlio.com/' + (l ? '?lang=' + l : '') });
})();
/* v114: temporary maintenance screen while the big test runs. Not for search bots (pages stay indexed).
   Tester bypass: ?nkqa=on (remembered on this device), ?nkqa=off to drop it. Works only on the live host. */
(function () {
  if (window.NK_BOT || !/nakhlio\.com$/.test(location.hostname)) return;
  var q = /[?&]nkqa=(on|off)/.exec(location.search);
  try { if (q) { if (q[1] === 'on') localStorage.setItem('nk_qa', '1'); else localStorage.removeItem('nk_qa'); } if (localStorage.getItem('nk_qa') === '1') return; } catch (e) {}
  window.NK_MAINT = true;
  var T = {
    ru: ['Идёт проверка сайта', 'Мы проводим техническую проверку. Сайт скоро снова откроется — загляните чуть позже.'],
    en: ['Site check in progress', 'We are running a technical check. Nakhlio will be back shortly — please come back a little later.'],
    ar: ['جارٍ فحص الموقع', 'نقوم بفحص تقني. سيعود نخليو قريبًا — يرجى العودة بعد قليل.'],
    ur: ['سائٹ کی جانچ جاری ہے', 'ہم تکنیکی جانچ کر رہے ہیں۔ نخلیو جلد واپس آئے گا — براہ کرم تھوڑی دیر بعد آئیں۔'],
    fa: ['بررسی سایت در جریان است', 'در حال بررسی فنی هستیم. نخلیو به‌زودی برمی‌گردد — لطفاً کمی بعد سر بزنید.'],
    tr: ['Site kontrol ediliyor', 'Teknik bir kontrol yapıyoruz. Nakhlio kısa süre içinde geri dönecek — lütfen biraz sonra tekrar bakın.'],
    fr: ['Vérification du site en cours', 'Nous effectuons une vérification technique. Nakhlio revient très vite — merci de repasser un peu plus tard.'],
    id: ['Pemeriksaan situs sedang berlangsung', 'Kami sedang melakukan pemeriksaan teknis. Nakhlio akan segera kembali — silakan kembali sebentar lagi.'],
    ms: ['Pemeriksaan laman sedang dijalankan', 'Kami sedang membuat pemeriksaan teknikal. Nakhlio akan kembali tidak lama lagi — sila datang semula sebentar lagi.'],
    bn: ['সাইট পরীক্ষা চলছে', 'আমরা একটি কারিগরি পরীক্ষা করছি। নাখলিও শিগগিরই ফিরে আসবে — একটু পরে আবার দেখুন।'],
    hi: ['साइट की जाँच चल रही है', 'हम तकनीकी जाँच कर रहे हैं। नख़लियो जल्द ही वापस आएगा — कृपया थोड़ी देर बाद आएँ।']
  };
  var m = /[?&]lang=([a-z]{2})/.exec(location.search), l = (m && m[1]) || (navigator.language || 'en').slice(0, 2).toLowerCase();
  if (!T[l]) l = 'en';
  var rtl = /^(ar|ur|fa)$/.test(l), t = T[l], h = document.documentElement;
  var st = document.createElement('style');
  st.textContent = 'body{display:none!important}#nkmaint{position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;background:#F6F3EC;color:#1E2B26;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;text-align:center;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}#nkmaint .b{max-width:420px}#nkmaint img{display:block;width:72px;height:72px;border-radius:18px;margin:0 auto 18px}#nkmaint h1{font-size:22px;margin:0 0 10px}#nkmaint p{margin:0;color:#5A6862}';
  document.head.appendChild(st);
  var d = document.createElement('div'); d.id = 'nkmaint'; d.setAttribute('dir', rtl ? 'rtl' : 'ltr'); d.setAttribute('lang', l);
  d.innerHTML = '<div class="b"><img src="/icon-192.png" alt=""><h1></h1><p></p></div>';
  d.querySelector('h1').textContent = t[0]; d.querySelector('p').textContent = t[1];
  h.appendChild(d);
  document.title = 'Nakhlio — ' + t[0];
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
