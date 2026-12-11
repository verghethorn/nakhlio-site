/* Nakhlio — bridge to the iOS / Android app (Capacitor shell around nakhlio.com).
   On the website this file does nothing. Inside the app it gives: native notifications (FCM / APNs),
   the system share sheet, a QR scanner for Magaam contact links, the Android back button and app links. */
(function () {
'use strict';
const C = window.Capacitor;
const on = !!(C && C.isNativePlatform && C.isNativePlatform());
const P = on ? (C.Plugins || {}) : {};
const platform = on && C.getPlatform ? C.getPlatform() : 'web';
const NN = { on, platform };
window.NK_NATIVE = NN;
if (!on) return;
document.documentElement.classList.add('native', 'native-' + platform);

/* share: the site calls navigator.share everywhere; inside the app it opens the system share sheet */
if (P.Share) {
  navigator.share = (d) => P.Share.share({ title: d && d.title, text: d && d.text, url: d && d.url, dialogTitle: d && d.title }).then(() => undefined);
  navigator.canShare = () => true;
}
NN.haptic = (style) => { try { if (P.Haptics) P.Haptics.impact({ style: style || 'LIGHT' }); } catch (e) {} };

/* notifications: the token is kept in push_subs like a web subscription (endpoint "fcm:…" / "apns:…") */
const PN = P.PushNotifications;
let tokenWait = null, lastToken = '';
// iOS: APNs always works. Android: only when the build has Firebase (google-services.json), otherwise the plugin would crash.
NN.canPush = !!PN && platform === 'ios';
if (PN && platform === 'android' && P.NakhlioInfo) P.NakhlioInfo.info().then(r => { NN.canPush = !!(r && r.push); }).catch(() => {});
const endpointOf = (tok) => (platform === 'ios' ? 'apns:' : 'fcm:') + tok;
if (PN) {
  PN.addListener('registration', (t) => { lastToken = t && t.value || ''; if (tokenWait) { tokenWait.ok(lastToken); tokenWait = null; } });
  PN.addListener('registrationError', (e) => { if (tokenWait) { tokenWait.no(new Error((e && e.error) || 'push_reg')); tokenWait = null; } });
  PN.addListener('pushNotificationActionPerformed', (a) => { const d = (a && a.notification && a.notification.data) || {}; const url = d.url || (d.aps && d.aps.url); if (url) open(url); });
  if (platform === 'android' && PN.createChannel) PN.createChannel({ id: 'messages', name: 'Messages', importance: 4, visibility: 1, sound: 'default', vibration: true }).catch(() => {});
}
NN.pushPermission = async () => { if (!PN) return 'denied'; const r = await PN.checkPermissions(); return r.receive; };
NN.pushEnable = async (sb, uid, app) => {
  if (!PN || !NN.canPush) throw new Error('unsupported');
  let perm = (await PN.checkPermissions()).receive;
  if (perm === 'prompt' || perm === 'prompt-with-rationale') perm = (await PN.requestPermissions()).receive;
  if (perm !== 'granted') throw new Error('denied');
  const tok = await new Promise((ok, no) => { tokenWait = { ok, no }; PN.register().catch(no); setTimeout(() => { if (tokenWait) { tokenWait = null; lastToken ? ok(lastToken) : no(new Error('push_timeout')); } }, 15000); });
  const r = await sb.from('push_subs').upsert({ user_id: uid, app: app || 'nakhlio', endpoint: endpointOf(tok), p256dh: '', auth: '' }, { onConflict: 'endpoint' });
  if (r.error) throw r.error;
  try { localStorage.setItem('nk_native_push', endpointOf(tok)); } catch (e) {}
};
NN.pushDisable = async (sb) => {
  let ep = ''; try { ep = localStorage.getItem('nk_native_push') || ''; localStorage.removeItem('nk_native_push'); } catch (e) {}
  if (ep && sb) await sb.from('push_subs').delete().eq('endpoint', ep);
  if (PN) await PN.unregister().catch(() => {});
};
NN.clearBadge = () => { if (PN && PN.removeAllDeliveredNotifications) PN.removeAllDeliveredNotifications().catch(() => {}); };

/* QR scanner (Google ML Kit on Android, Apple Vision on iOS) */
const BS = P.BarcodeScanner;
NN.canScan = !!BS;
NN.scan = async () => {
  if (!BS) throw new Error('unsupported');
  const perm = await BS.requestPermissions(); if (perm.camera !== 'granted' && perm.camera !== 'limited') throw new Error('denied');
  if (platform === 'android' && BS.isGoogleBarcodeScannerModuleAvailable) { const m = await BS.isGoogleBarcodeScannerModuleAvailable(); if (!m.available) { await BS.installGoogleBarcodeScannerModule(); } }
  const r = await BS.scan({ formats: ['QR_CODE'] });
  const b = (r && r.barcodes || [])[0]; NN.haptic('MEDIUM');
  return b ? (b.rawValue || b.displayValue || '') : '';
};

/* links: our own pages open inside the app, everything else in the browser */
function open(url) {
  let u; try { u = new URL(url, 'https://nakhlio.com/'); } catch (e) { return; }
  if (/(^|\.)nakhlio\.com$/i.test(u.hostname)) {
    if (window.NK && window.NK.openDeep && u.pathname === '/' && /[?&](go|chat|shop|u)=/.test(u.search) && !/[?&][ci]=/.test(u.search)) { window.NK.openDeep(u.href); }
    else location.href = u.pathname + u.search + u.hash;
  } else if (P.App) { window.open(u.href, '_system'); }
}
NN.open = open;
if (P.App) {
  P.App.addListener('appUrlOpen', (e) => { if (e && e.url) open(e.url); });
  // Android back button: close a sheet, then go back in the app, then leave the app from the first screen
  P.App.addListener('backButton', () => {
    const sw = document.querySelectorAll('.sheet-wrap'); if (sw.length) { sw[sw.length - 1].click(); return; }
    const cam = document.querySelector('.camwrap'); if (cam) { const x = cam.querySelector('[data-close], .camx, button'); if (x) x.click(); else cam.remove(); return; }
    if (location.pathname !== '/') { history.back(); return; }
    if (window.NK && window.NK.canBack && window.NK.canBack()) { window.NK.back(); return; }
    P.App.minimizeApp ? P.App.minimizeApp() : P.App.exitApp();
  });
  P.App.addListener('resume', () => NN.clearBadge());
}
if (P.StatusBar && platform === 'android') { P.StatusBar.setOverlaysWebView({ overlay: true }).catch(() => {}); P.StatusBar.setStyle({ style: 'DARK' }).catch(() => {}); }
NN.clearBadge();
})();
