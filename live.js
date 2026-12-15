/* Nakhlio live backend (Supabase). Data access only — UI lives in app.js / magaam.js.
   The publishable key is meant to be public; access is enforced by row-level security on the server. */
(function () {
const URL_ = 'https://agabolhotzwytvsbwhmw.supabase.co';
const KEY = 'sb_publishable_0nRVs3oYxFw8merCHgTs0g_a_AXYWLC';
const DEMO = !!window.NAKHLIO_DEMO || /[?&]demo=1/.test(location.search);
if (DEMO || !window.supabase) { window.LIVE = null; return; }
const sb = window.supabase.createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'nakhlio_auth' } });
const L = { sb, user: null, profile: null, ready: false, listeners: [] };
// v101: the database refuses bad words and reserved names too; show the same short message as the site's own check
const ok = (r) => { if (r.error) { const m = String(r.error.message || ''); const G = window.NK_GUARD;
  if (G && /bad_words|reserved_name|bad_media_url/.test(m)) { G.say(/reserved_name/.test(m) ? 'name' : /bad_media/.test(m) ? 'media' : /bad_words: link/.test(m) ? 'link' : 'bad'); r.error.code = 'filtered'; }
  throw r.error; } return r.data; };
// v100: text guard before every write (guard.js); the Administrator is not filtered. pub = public place (links not allowed).
const TXT_KEYS = ['name', 'title', 'descr', 'body', 'about', 'job', 'caption', 'mg_name', 'mg_bio', 'place', 'when_text', 'route_from', 'route_to', 'topic'];
const guard = (text, pub) => { if (L.asAdmin && L.asAdmin()) return; const G = window.NK_GUARD; const r = G && G.check(text, pub); if (r) { G.say(r); const e = new Error('filtered'); e.code = 'filtered'; throw e; } };
const guardF = (f, pub) => { if (f && !(L.asAdmin && L.asAdmin()) && window.NK_GUARD && window.NK_GUARD.badName && ['name', 'mg_name', 'shop_name', 'mg_handle'].some(k => window.NK_GUARD.badName(f[k]))) { window.NK_GUARD.say('name'); const e = new Error('filtered'); e.code = 'filtered'; throw e; }
  if (f) guard(TXT_KEYS.filter(k => typeof f[k] === 'string').map(k => f[k]).join(' \n '), pub); };

/* Staying signed in (like Instagram): the session lives in this browser until the person taps «Sign out».
   The token is refreshed by itself. If the phone starts without network, the saved session is kept and checked again when it is back. */
const hasSaved = () => { try { return !!localStorage.getItem('nakhlio_auth'); } catch (e) { return false; } };
const keep = () => { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {} };
let watching = false;
L.init = async () => {
  const { data, error } = await sb.auth.getSession();
  L.user = data && data.session ? data.session.user : null;
  L.offline = !L.user && !!error && hasSaved();
  if (L.user) { keep(); L.profile = await L.fetchProfile(L.user.id); }
  L.ready = true;
  if (!watching) { watching = true; sb.auth.onAuthStateChange((ev, s) => { L.user = s ? s.user : null; if (!s) L.profile = null; if (s) L.offline = false; }); }
  return L.profile;
};
/* the person deletes their own account: their files first (only they may remove them), then everything else in the database */
L.deleteAccount = async () => {
  if (!L.user) throw new Error('no_user');
  if (L.profile && (L.profile.is_admin || L.profile.is_owner)) { const e = new Error('admin'); e.code = 'admin'; throw e; }
  const uid = L.user.id;
  for (const b of ['media', 'chat', 'verify']) {
    for (let i = 0; i < 50; i++) {
      const r = await sb.storage.from(b).list(uid, { limit: 1000 }).catch(() => ({}));
      const files = (r && r.data || []).filter(f => f && f.name && f.id);
      if (!files.length) break;
      const d = await sb.storage.from(b).remove(files.map(f => uid + '/' + f.name)).catch(() => ({ error: 1 }));
      if (d.error || files.length < 1000) break;
    }
  }
  const r = await sb.rpc('delete_my_account');
  if (r.error) { const e = new Error(r.error.message || 'del_fail'); e.code = /admin/.test(r.error.message || '') ? 'admin' : 'del_fail'; throw e; }
  try { const reg = await navigator.serviceWorker.getRegistration(); const sub = reg && await reg.pushManager.getSubscription(); if (sub) await sub.unsubscribe(); } catch (e) {}
  /* v125: the account no longer exists on the server, so drop the session here without a network call (was: a 403 on /logout in the console) */
  try { if (sb.auth._removeSession) await sb.auth._removeSession(); else await sb.auth.signOut({ scope: 'local' }); } catch (e) {}
  L.user = null; L.profile = null; L.trClear && L.trClear();
};
/* Sign-in codes are sent by our own server function (through Brevo). If it is not set up yet, Supabase's built-in email is used. */
const FN = URL_ + '/functions/v1/login-code';
const fn = async (body) => { const r = await fetch(FN, { method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY }, body: JSON.stringify(body) }); let j = {}; try { j = await r.json(); } catch (e) {} return j; };
let builtin = false;
L.sendCode = async (email, lang, app) => {
  const j = await fn({ action: 'send', email, lang, app: app || (window.MG_APP ? 'magaam' : 'nakhlio') }).catch(() => ({ error: 'not_configured' }));
  if (j.ok) { builtin = false; return true; }
  if (j.error === 'not_configured') { builtin = true; return sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true } }).then(ok); }
  const e = new Error(j.error || 'send_failed'); e.code = j.error; throw e;
};
L.verifyCode = async (email, token) => {
  let r;
  if (!builtin) {
    const j = await fn({ action: 'verify', email, code: token });
    if (!j.token_hash) { const e = new Error(j.error || 'code_bad'); e.code = 'code_bad'; throw e; }
    r = await sb.auth.verifyOtp({ token_hash: j.token_hash, type: 'magiclink' });
  } else {
    r = await sb.auth.verifyOtp({ email, token, type: 'email' });
    if (r.error) r = await sb.auth.verifyOtp({ email, token, type: 'signup' });
  }
  ok(r); L.user = r.data.user; L.profile = await L.fetchProfile(L.user.id); return L.profile;
};
L.fetchProfile = async (id) => ok(await sb.from(L.user && id === L.user.id ? 'profiles' : 'profiles_pub').select('*').eq('id', id).maybeSingle());
L.createProfile = async (f) => { guardF(f, false); L.profile = ok(await sb.from('profiles').insert(Object.assign({ id: L.user.id }, f)).select().single()); return L.profile; };
L.setBirthYear = async (y) => ok(await sb.from('profile_private').insert({ id: L.user.id, birth_year: y }));
/* v120: birth year + name as in the passport (private: only the person and the admin read it; locked once verified) */
L.setPrivate = async (byear, pname) => ok(await sb.rpc('set_private', { p_byear: byear || null, p_pname: pname || null }));
L.myPrivate = async () => { const r = await sb.from('profile_private').select('birth_year,passport_name').eq('id', L.user.id).maybeSingle(); return r.data || null; };
L.updateProfile = async (f) => { guardF(f, true); L.profile = ok(await sb.from('profiles').update(f).eq('id', L.user.id).select().single()); return L.profile; };
L.signInPw = async (email, password) => { const r = await sb.auth.signInWithPassword({ email, password }); ok(r); L.user = r.data.user; L.profile = await L.fetchProfile(L.user.id); return L.profile; };
/* v108: the free plan has no leaked-password check, so we do it ourselves (k-anonymity: only the first 5 characters of the SHA-1 hash leave the device) */
L.pwLeaked = async (pw) => { try { const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw)))).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  const r = await fetch('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' } }); if (!r.ok) return false; const tail = h.slice(5);
  return (await r.text()).split('\n').some(l => { const [sfx, n] = l.trim().split(':'); return sfx === tail && +n > 0; }); } catch (e) { return false; } };
L.setPassword = async (password) => { const d = ok(await sb.auth.updateUser({ password, data: { has_pw: true } })); if (d && d.user) L.user = d.user; return true; };
L.hasPw = () => !!(L.user && L.user.user_metadata && L.user.user_metadata.has_pw);
L.signOut = async () => { await sb.auth.signOut(); L.user = null; L.profile = null; L.trClear && L.trClear(); };
L.email = () => (L.user && L.user.email) || '';

const b64ToBlob = (d) => { const [h, b] = d.split(','); const bin = atob(b); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type: (h.match(/data:([^;]+)/) || [])[1] || 'image/jpeg' }); };
/* ===== Media standards (v83): one place for every upload on the site =====
   photo: the long side is cut down to the size below, JPEG quality 85%; smaller than MIN_SIDE on the short side is refused.
   video: MP4 / MOV / WebM, up to 50 MB on the server; a bigger video is first made smaller here (1080p up to 6 Mbit/s when it fits, 720p for long videos). */
const STD = {
  avatar: 800, mg_avatar: 800, cover: 1600, photo: 1440, post: 1440, story: 1920, item: 1600, ad: 1600, chat: 2048, m: 1600,
  VIDEO_ON: false, MIN_SIDE: 320, MAX_IN_MB: 25, MAX_MB: 50, SHRINK_MB: 45,
  VIDEO_SEC: { reel: 60, story: 30, post: 60, chat: 180 }
};
L.STD = STD;
/* v115: the same photo rule under every photo picker (min side, max file) */
L.photoHint = () => ut('hint');
const UT = { up: { ru: 'Загрузка', en: 'Uploading', ar: 'جارٍ الرفع', fr: 'Envoi', tr: 'Yükleniyor', ur: 'اپ لوڈ ہو رہا ہے', id: 'Mengunggah', ms: 'Memuat naik', bn: 'আপলোড হচ্ছে', hi: 'अपलोड हो रहा है', fa: 'در حال بارگذاری' }, shrink: { ru: 'Сжимаем видео', en: 'Making the video smaller', ar: 'نصغّر الفيديو' }, done: { ru: 'Готово', en: 'Done', ar: 'تم', fr: 'Terminé', tr: 'Tamam', ur: 'ہو گیا', id: 'Selesai', ms: 'Selesai', bn: 'সম্পন্ন', hi: 'हो गया', fa: 'انجام شد' },
  small: { ru: 'Фото слишком маленькое: нужно не меньше 320 пикселей по короткой стороне.', en: 'The photo is too small: at least 320 pixels on the short side.', ar: 'الصورة صغيرة جدًا: 320 بكسل على الأقل للضلع القصير.', fr: 'La photo est trop petite : au moins 320 pixels sur le petit côté.', tr: 'Fotoğraf çok küçük: kısa kenarı en az 320 piksel olmalı.', ur: 'تصویر بہت چھوٹی ہے: چھوٹی سائیڈ کم از کم 320 پکسل ہونی چاہیے۔', id: 'Foto terlalu kecil: minimal 320 piksel di sisi pendek.', ms: 'Foto terlalu kecil: sekurang-kurangnya 320 piksel pada sisi pendek.', bn: 'ছবিটি খুব ছোট: ছোট দিকে কমপক্ষে 320 পিক্সেল দরকার।', hi: 'फ़ोटो बहुत छोटी है: छोटी साइड कम से कम 320 पिक्सेल होनी चाहिए।', fa: 'عکس خیلی کوچک است: ضلع کوتاه دست‌کم 320 پیکسل.' },
  bigph: { ru: 'Фото больше 25 МБ. Выберите другое фото.', en: 'The photo is over 25 MB. Pick another one.', ar: 'الصورة أكبر من 25 ميغابايت. اختر صورة أخرى.', fr: 'La photo dépasse 25 Mo. Choisissez-en une autre.', tr: 'Fotoğraf 25 MB’tan büyük. Başka bir fotoğraf seçin.', ur: 'تصویر 25 MB سے بڑی ہے۔ کوئی اور تصویر چنیں۔', id: 'Foto lebih dari 25 MB. Pilih foto lain.', ms: 'Foto melebihi 25 MB. Pilih foto lain.', bn: 'ছবিটি 25 MB-এর বেশি। অন্য ছবি বেছে নিন।', hi: 'फ़ोटो 25 MB से बड़ी है। दूसरी फ़ोटो चुनें।', fa: 'عکس بزرگ‌تر از 25 مگابایت است. عکس دیگری انتخاب کنید.' },
  bigv: { ru: 'Видео больше 50 МБ, а этот телефон не умеет его сжать. Снимите в 1080p или укоротите видео.', en: 'The video is over 50 MB and this phone cannot shrink it. Film in 1080p or make it shorter.', ar: 'الفيديو أكبر من 50 ميغابايت ولا يمكن تصغيره هنا. صوّر بدقة 1080p أو اجعله أقصر.' },
  novid: { ru: 'Видео пока не принимаем — можно загрузить только фото.', en: 'Videos are not accepted for now — photos only.', ar: 'لا نقبل الفيديو حاليًا — الصور فقط.', fr: 'Les vidéos ne sont pas acceptées pour l’instant — photos uniquement.', tr: 'Şimdilik video kabul edilmiyor — yalnızca fotoğraf.', ur: 'فی الحال ویڈیو قبول نہیں — صرف تصاویر۔', id: 'Video belum diterima — hanya foto.', ms: 'Video belum diterima — foto sahaja.', bn: 'এখন ভিডিও নেওয়া হচ্ছে না — শুধু ছবি।', hi: 'अभी वीडियो स्वीकार नहीं — सिर्फ़ फ़ोटो।', fa: 'فعلاً ویدیو پذیرفته نمی‌شود — فقط عکس.' },
  longv: { ru: 'Видео слишком длинное. Можно до {n} секунд.', en: 'The video is too long. Up to {n} seconds.', ar: 'الفيديو طويل جدًا. حتى {n} ثانية.' },
  net: { ru: 'Не удалось загрузить. Проверьте интернет и попробуйте ещё раз.', en: 'Upload failed. Check the internet and try again.', ar: 'تعذّر الرفع. تحقّق من الإنترنت وحاول مجددًا.', fr: 'Échec de l’envoi. Vérifiez internet et réessayez.', tr: 'Yüklenemedi. İnternetinizi kontrol edip tekrar deneyin.', ur: 'اپ لوڈ نہیں ہو سکا۔ انٹرنیٹ چیک کر کے دوبارہ کوشش کریں۔', id: 'Gagal mengunggah. Periksa internet lalu coba lagi.', ms: 'Gagal memuat naik. Semak internet dan cuba lagi.', bn: 'আপলোড হয়নি। ইন্টারনেট দেখে আবার চেষ্টা করুন।', hi: 'अपलोड नहीं हुआ। इंटरनेट जाँचें और फिर कोशिश करें।', fa: 'بارگذاری نشد. اینترنت را بررسی کنید و دوباره تلاش کنید.' } };
UT.hint = { ru: 'Фото: от 320 px по короткой стороне, файл до 25 МБ. Большие фото уменьшим сами.', en: 'Photos: at least 320 px on the short side, files up to 25 MB. We shrink big photos for you.', ar: 'الصور: 320 بكسل على الأقل للضلع القصير، والملف حتى 25 ميغابايت. نصغّر الصور الكبيرة تلقائيًا.', fr: 'Photos : au moins 320 px sur le petit côté, fichier jusqu’à 25 Mo. Nous réduisons les grandes photos nous-mêmes.', tr: 'Fotoğraf: kısa kenarı en az 320 px, dosya en fazla 25 MB. Büyük fotoğrafları biz küçültürüz.', ur: 'تصاویر: چھوٹی سائیڈ کم از کم 320 px، فائل زیادہ سے زیادہ 25 MB۔ بڑی تصاویر ہم خود چھوٹی کر دیتے ہیں۔', id: 'Foto: minimal 320 px di sisi pendek, file maksimal 25 MB. Foto besar kami perkecil otomatis.', ms: 'Foto: sekurang-kurangnya 320 px pada sisi pendek, fail maksimum 25 MB. Foto besar kami kecilkan sendiri.', bn: 'ছবি: ছোট দিকে কমপক্ষে 320 px, ফাইল সর্বোচ্চ 25 MB। বড় ছবি আমরা নিজেরাই ছোট করে দিই।', hi: 'फ़ोटो: छोटी साइड कम से कम 320 px, फ़ाइल अधिकतम 25 MB. बड़ी फ़ोटो हम खुद छोटी कर देते हैं।', fa: 'عکس: ضلع کوتاه دست‌کم 320 px، فایل حداکثر 25 مگابایت. عکس‌های بزرگ را خودمان کوچک می‌کنیم.' };
const ut = (k, n) => { const lg = (window.NK && window.NK.lang) || document.documentElement.lang || 'ru'; const d = UT[k]; return (d[lg] || d.en || d.ru).replace('{n}', n); };
const upBar = { el: null,
  show(label, frac) { let e = this.el; if (!e) { e = this.el = document.createElement('div'); e.className = 'upbar'; e.innerHTML = '<div class="upbar-in"><span class="upbar-t"></span><b class="upbar-p num"></b><i class="upbar-f"><s></s></i></div>'; document.body.appendChild(e); }
    e.classList.remove('bad', 'ok'); e.querySelector('.upbar-t').textContent = label; const p = Math.max(0, Math.min(1, frac || 0)); e.querySelector('.upbar-p').textContent = Math.round(p * 100) + '%'; e.querySelector('.upbar-f s').style.width = (p * 100).toFixed(1) + '%'; },
  done() { const e = this.el; if (!e) return; e.classList.add('ok'); e.querySelector('.upbar-t').textContent = ut('done'); e.querySelector('.upbar-p').textContent = '100%'; e.querySelector('.upbar-f s').style.width = '100%'; setTimeout(() => { if (this.el === e) { e.remove(); this.el = null; } }, 900); },
  fail(msg) { let e = this.el; if (!e) { this.show('', 0); e = this.el; } e.classList.add('bad'); e.querySelector('.upbar-t').textContent = msg; e.querySelector('.upbar-p').textContent = ''; setTimeout(() => { if (this.el === e) { e.remove(); this.el = null; } }, 6000); } };
L.upBar = upBar;
const uErr = (msg) => { upBar.fail(msg); const er = new Error(msg); er.shown = true; return er; };
const loadImg = (blob) => new Promise((res, rej) => { const u = URL.createObjectURL(blob); const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('img')); im.src = u; });
async function fitPhoto(blob, kind) {
  if (blob.size > STD.MAX_IN_MB * 1048576) throw uErr(ut('bigph'));
  if (/gif/.test(blob.type)) return blob;
  let im; try { im = await loadImg(blob); } catch (e) { return blob; }
  if (Math.min(im.width, im.height) < STD.MIN_SIDE) throw uErr(ut('small'));
  const max = STD[kind] || 1600; const k = Math.min(1, max / Math.max(im.width, im.height));
  if (k === 1 && /jpe?g/.test(blob.type) && blob.size < 900 * 1024) return blob;
  const c = document.createElement('canvas'); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
  return await new Promise(res => c.toBlob(b => res(b || blob), 'image/jpeg', 0.85));
}
const vMeta = (blob) => new Promise((res) => { const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.playsInline = true; v.onloadedmetadata = () => res({ dur: v.duration || 0, w: v.videoWidth, h: v.videoHeight }); v.onerror = () => res({ dur: 0, w: 0, h: 0 }); v.src = URL.createObjectURL(blob); });
/* re-record the video in the browser (takes as long as the video plays): 1080p when the length allows a sharp picture under the server limit, else 720p */
async function shrinkVideo(blob, meta) {
  if (!window.MediaRecorder || !HTMLCanvasElement.prototype.captureStream) return null;
  const mime = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find(m => { try { return MediaRecorder.isTypeSupported(m); } catch (e) { return false; } });
  if (!mime) return null;
  const v = document.createElement('video'); v.playsInline = true; v.preload = 'auto'; v.src = URL.createObjectURL(blob);
  await new Promise(r => { v.onloadeddata = r; v.onerror = r; });
  const dur = meta.dur || v.duration || 60; const vbr = Math.min(6000000, Math.floor((STD.SHRINK_MB - 1) * 8388608 * 0.92 / dur) - 128000); const side = vbr >= 3000000 ? 1920 : 1280; const k = Math.min(1, side / Math.max(meta.w || side, meta.h || side)); const W = Math.round((meta.w || 1280) * k / 2) * 2, H = Math.round((meta.h || 720) * k / 2) * 2;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const ctx = c.getContext('2d'); const st = c.captureStream(30);
  let ac = null; try { const AC = window.AudioContext || window.webkitAudioContext; ac = new AC(); const src = ac.createMediaElementSource(v); const dst = ac.createMediaStreamDestination(); src.connect(dst); dst.stream.getAudioTracks().forEach(t => st.addTrack(t)); await ac.resume(); } catch (e) { ac = null; }
  const rec = new MediaRecorder(st, { mimeType: mime, videoBitsPerSecond: Math.max(1200000, vbr), audioBitsPerSecond: 128000 }); const parts = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) parts.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });
  let on = true; const draw = () => { if (!on) return; ctx.drawImage(v, 0, 0, W, H); upBar.show(ut('shrink'), (v.currentTime / (meta.dur || v.duration || 1)) * 0.98); (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(draw) : requestAnimationFrame(draw)); };
  try { await v.play(); } catch (e) { try { if (ac) ac.close(); } catch (e2) {} return null; }
  rec.start(1000); draw();
  await new Promise(r => { v.onended = r; });
  on = false; rec.stop(); await stopped; try { if (ac) ac.close(); } catch (e) {}
  const out = new Blob(parts, { type: mime.split(';')[0] });
  return out.size > 0 ? out : null;
}
async function fitVideo(blob, kind) {
  const meta = await vMeta(blob); const lim = STD.VIDEO_SEC[kind] || 180;
  if (meta.dur && meta.dur > lim + 1) throw uErr(ut('longv', lim));
  if (blob.size <= STD.SHRINK_MB * 1048576) return blob;
  upBar.show(ut('shrink'), 0);
  let out = null; try { out = await shrinkVideo(blob, meta); } catch (e) { console.warn(e); }
  if (!out || out.size > STD.MAX_MB * 1048576) throw uErr(ut('bigv'));
  return out;
}
/* upload with a progress bar the person can see */
const putFile = (path, blob, type, bucket) => new Promise(async (res, rej) => {
  const { data } = await sb.auth.getSession(); const tok = data && data.session ? data.session.access_token : KEY;
  const x = new XMLHttpRequest(); x.open('POST', URL_ + '/storage/v1/object/' + (bucket || 'media') + '/' + path);
  x.setRequestHeader('Authorization', 'Bearer ' + tok); x.setRequestHeader('apikey', KEY); x.setRequestHeader('x-upsert', 'false'); x.setRequestHeader('cache-control', 'max-age=31536000'); x.setRequestHeader('Content-Type', type);
  x.upload.onprogress = (e) => { if (e.lengthComputable) upBar.show(ut('up'), e.loaded / e.total); };
  x.onload = () => (x.status >= 200 && x.status < 300 ? res() : rej(new Error('upload ' + x.status + ' ' + x.responseText.slice(0, 200))));
  x.onerror = () => rej(new Error('network')); x.send(blob); });
/* chatId given: the file goes to the private bucket "chat" (only the two people in the chat can open it, through short-lived links) */
L.upload = async (fileOrData, kind, chatId) => {
  let blob = typeof fileOrData === 'string' ? b64ToBlob(fileOrData) : fileOrData;
  let type = (blob.type || '').split(';')[0];
  if (!type && blob.name) type = /\.mov$/i.test(blob.name) ? 'video/quicktime' : /\.(mp4|m4v)$/i.test(blob.name) ? 'video/mp4' : /\.webm$/i.test(blob.name) ? 'video/webm' : /\.(png)$/i.test(blob.name) ? 'image/png' : 'image/jpeg';
  if (type.startsWith('image/') && !/heic/.test(type)) { blob = await fitPhoto(blob, kind); type = (blob.type || type).split(';')[0]; }
  else if (type.startsWith('video/')) { if (!STD.VIDEO_ON) throw uErr(ut('novid')); blob = await fitVideo(blob, kind); type = (blob.type || type).split(';')[0]; }
  if (blob.size > STD.MAX_MB * 1048576) throw uErr(type.startsWith('video') ? ut('bigv') : ut('bigph'));
  const ext = ((type.split('/')[1]) || 'jpg').replace('quicktime', 'mov').replace('jpeg', 'jpg').replace('x-m4a', 'm4a');
  const fname = (kind || 'm') + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '.' + ext;
  const path = L.user.id + '/' + (chatId ? chatId + '_' : '') + fname;
  upBar.show(ut('up'), 0);
  /* v115: a storage hiccup (5xx / dropped connection) is retried twice; 409 after a retry means the first try did land */
  try { for (let a = 0; ; a++) { try { await putFile(path, blob, type, chatId ? 'chat' : 'media'); break; } catch (e) { const st = +((String(e && e.message).match(/^upload (\d+)/) || [])[1] || 0); if (st === 409 && a > 0) break; if (a >= 2 || (st >= 400 && st < 500)) throw e; await new Promise(r => setTimeout(r, 1200 * (a + 1))); } } } catch (e) { console.warn(e); throw uErr(ut('net')); }
  upBar.done();
  if (chatId) { const raw = 'chat:' + path; const u = URL.createObjectURL(blob); SIGNED.set(raw, { u, exp: Date.now() + 6 * 3600e3 }); return raw; }
  return sb.storage.from('media').getPublicUrl(path).data.publicUrl;
};

/* profiles cache */
const PC = {};
L.prof = async (ids) => { const need = [...new Set(ids.filter(id => id && !PC[id]))]; if (need.length) { const rows = ok(await sb.from('profiles_pub').select('*').in('id', need)); rows.forEach(r => PC[r.id] = r); } sysFix(); return PC; };
L.cached = (id) => { if (id === L.SYS && !PC[id]) { PC[id] = { id }; sysFix(); } return PC[id] || null; };
/* v94: in admin mode everything goes out from the shared system account "Administrator" (logo, no name) */
L.SYS = '0a11d000-0000-4000-8000-00000000a11d';
L.DEL = '0de1e7ed-0000-4000-8000-0000000de1e7'; /* v108: placeholder for a deleted account */
L.asAdmin = () => false; L.sysLabel = () => 'Administrator'; L.delLabel = () => 'Account deleted'; L.isSys = (id) => id === L.SYS || id === L.DEL;
const sysFix = () => { const q = PC[L.DEL]; if (q) { q.name = q.mg_name = L.delLabel(); q.photo_url = q.mg_avatar = null; q.gender = null; q.about = q.mg_bio = ''; q.verified = false; q.ui_lang = null; q.created_at = null; q.mg_handle = null; } const p = PC[L.SYS]; if (p) { p.name = p.mg_name = L.sysLabel(); p.photo_url = p.mg_avatar = 'icon-192.png'; p.gender = null; p.about = p.mg_bio = ''; p.ui_lang = null; p.created_at = null; p.mg_handle = null; p.country = p.city = null; p.dist = ''; p.job = ''; } };
L.isSys = (id) => id === L.SYS || id === L.DEL; /* v108: also the deleted-account placeholder */
L.admWait = async () => { const r = await sb.rpc('adm_wait'); return r.error ? 0 : Number(r.data || 0); };
L.meAs = () => (L.asAdmin() ? L.SYS : L.user && L.user.id);

/* chats */
L.myChats = async () => {
  const me = L.user.id;
  if (L.asAdmin()) { /* v131: the admin inbox comes in one request (was one request per chat), only chats this admin may see (women's — owner and female admins) */
    const [own, inbox] = await Promise.all([sb.from('chats').select('*').or(`user1.eq.${me},user2.eq.${me}`).order('last_at', { ascending: false }).limit(50), sb.rpc('adm_support_inbox')]);
    const mine = ok(own); const ownLast = await Promise.all(mine.map(c => sb.from('messages').select('*').eq('chat_id', c.id).order('created_at', { ascending: false }).limit(1).then(r => (r.data || [])[0] || null)));
    mine.forEach((c, i) => c.last = ownLast[i]);
    const sup = ok(inbox).filter(r => !mine.some(c => c.id === r.id)).map(r => ({ id: r.id, kind: 'support', user1: r.user1, user2: null, topic: r.topic, last_at: r.last_created || r.last_at, waiting: r.waiting,
      last: r.last_id ? { id: r.last_id, chat_id: r.id, body: r.last_body, sender: r.last_sender, lang: r.last_lang, created_at: r.last_created } : null }));
    const all = mine.concat(sup); await L.prof(all.map(c => c.user1)); return { mine, all };
  }
  let q = sb.from('chats').select('*').or(`user1.eq.${me},user2.eq.${me},kind.eq.support`).order('last_at', { ascending: false });
  const rows = ok(await q);
  const mine = rows.filter(c => c.user1 === me || c.user2 === me);
  await L.prof(rows.flatMap(c => [c.user1, c.user2]));
  const last = await Promise.all(rows.map(c => sb.from('messages').select('*').eq('chat_id', c.id).order('created_at', { ascending: false }).limit(1).then(r => (r.data || [])[0] || null)));
  rows.forEach((c, i) => c.last = last[i]);
  return { mine, all: rows };
};
L.supportChat = async (topic) => {
  const me = L.user.id; topic = topic || '';
  let c = ok(await sb.from('chats').select('*').eq('kind', 'support').eq('user1', me).eq('topic', topic).maybeSingle());
  if (!c) c = ok(await sb.from('chats').insert({ kind: 'support', user1: me, user2: null, topic }).select().single());
  return c;
};
L.supportChatFor = async (userId) => {
  let c = ok(await sb.from('chats').select('*').eq('kind', 'support').eq('user1', userId).eq('topic', '').maybeSingle());
  if (!c) c = ok(await sb.from('chats').insert({ kind: 'support', user1: userId, user2: null, topic: '' }).select().single());
  return c;
};
L.chat = async (id) => ok(await sb.from('chats').select('*').eq('id', id).maybeSingle());
L.messages = async (chatId) => ok(await sb.from('messages').select('*').eq('chat_id', chatId).order('created_at', { ascending: true }).limit(500));
L.send = async (chatId, body, lang) => (guard(body, false), L.asAdmin()) ? ok(await sb.rpc('adm_send', { p_chat: chatId, p_body: body, p_lang: L.detectLang(body, lang) })) : ok(await sb.from('messages').insert({ chat_id: chatId, sender: L.user.id, body, lang: L.detectLang(body, lang) }).select().single());
L.deleteMessage = async (id) => { const r = ok(await sb.from('messages').delete().eq('id', id).select('id')); if (!r || !r.length) throw new Error('not_deleted'); return r; }; /* v124: 0 rows = not deleted */
let chan = null;
L.onMessage = (cb) => { L.listeners.push(cb); if (chan) return; chan = sb.channel('msgs').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (p) => L.listeners.forEach(f => { try { f(p.new); } catch (e) {} })).subscribe(); };

/* Magaam: invites, own profile, messenger */
L.inviteInfo = async (code) => { const r = await sb.rpc('invite_info', { code }); return r.error ? null : r.data; };
L.acceptInvite = async (code) => ok(await sb.rpc('accept_invite', { code }));
L.mgPeople = async (q) => { /* v107: no open people search — only an exact @handle */ const c = String(q || '').replace(/^@/, '').trim().toLowerCase(); if (!/^[a-z0-9_.]{3,24}$/.test(c)) return []; const rows = ok(await sb.from('profiles_pub').select('*').eq('mg_on', true).eq('banned', false).eq('mg_handle', c).limit(1)); rows.forEach(r => PC[r.id] = r); return rows; };
L.mgInbox = async () => { const rows = ok(await sb.rpc(L.asAdmin() ? 'adm_mg_inbox' : 'mg_inbox')); await L.prof(rows.map(r => r.other)); return rows; };
L.mgChat = async (other) => { if (L.asAdmin()) return ok(await sb.rpc('adm_mg_chat', { other })); const me = L.user.id;
  const rows = ok(await sb.from('mg_chats').select('*').or(`and(user1.eq.${me},user2.eq.${other}),and(user1.eq.${other},user2.eq.${me})`));
  if (rows[0]) return rows[0]; return ok(await sb.from('mg_chats').insert({ user1: me, user2: other }).select().single()); };
L.mgUserChats = async (uid) => { const rows = ok(await sb.from('mg_chats').select('*').or(`user1.eq.${uid},user2.eq.${uid}`).order('last_at', { ascending: false }).limit(100)); await L.prof(rows.flatMap(c => [c.user1, c.user2])); return rows; };
L.mgChatById = async (id) => ok(await sb.from('mg_chats').select('*').eq('id', id).maybeSingle());
/* chat files: "chat:<path>" in the database, turned into a short-lived link only for the people in the chat */
const SIGNED = new Map();
L.signChat = async (rows) => {
  const list = (rows || []).filter(r => r && typeof r.media_url === 'string' && r.media_url.startsWith('chat:'));
  const need = [...new Set(list.map(r => r.media_url).filter(u => { const c = SIGNED.get(u); return !c || c.exp < Date.now() + 60e3; }))];
  if (need.length) { const r = await sb.storage.from('chat').createSignedUrls(need.map(u => u.slice(5)), 6 * 3600).catch(() => ({}));
    (r && r.data || []).forEach((x, i) => { if (x && x.signedUrl) SIGNED.set(need[i], { u: x.signedUrl, exp: Date.now() + 6 * 3600e3 }); }); }
  list.forEach(r => { const c = SIGNED.get(r.media_url); r.media_raw = r.media_url; r.media_url = c ? c.u : null; });
  return rows; };
L.mgMessages = async (chatId) => { const rows = ok(await sb.from('mg_messages').select('*').eq('chat_id', chatId).order('created_at', { ascending: false }).limit(300)); await L.signChat(rows); return rows.reverse(); };
L._mgSend = async (chatId, body, lang, media_url, reply_to, media_kind, media_meta, product_id) => (guard(body, false), L.asAdmin()) ? ok(await sb.rpc('adm_mg_send', { p_chat: chatId, p_body: body || '', p_lang: L.detectLang(body, lang) || '', p_media_url: media_url || null, p_reply_to: reply_to || null, p_media_kind: media_kind || (media_url ? 'image' : null), p_media_meta: media_meta || null, p_product_id: product_id || null })) : ok(await sb.from('mg_messages').insert({ chat_id: chatId, sender: L.user.id, body: body || '', lang: L.detectLang(body, lang) || '', media_url: media_url || null, reply_to: reply_to || null, media_kind: media_kind || (media_url ? 'image' : null), media_meta: media_meta || null, product_id: product_id || null }).select().single());
L.mgSend = async (...a) => { const m = await L._mgSend(...a); try { await L.signChat([m]); } catch (e) {} return m; };
L.explore = async (n) => { const rows = ok(await sb.from('mg_posts').select(POSTSEL).in('type', ['post', 'reel']).neq('media_type', 'video').eq('hidden', false).order('created_at', { ascending: false }).range(0, (n || 30) - 1)).map(norm); await L.prof(rows.map(r => r.author)); return rows; };
/* verification ("blue check") requests */
L.geoCheck = async (pos) => { const r = await sb.functions.invoke('geo-check', { body: pos || {} }); if (r.error) throw r.error; return r.data; };
L.verifyMine = async () => { const r = await sb.from('verify_requests').select('*').eq('user_id', L.user.id).order('created_at', { ascending: false }).limit(1); return (r.data || [])[0] || null; };
L.verifySubmit = async (blob, app, purpose, selfie, docNo) => {
  // v119: no upload while a request is still waiting; v120: a live selfie with the passport goes with it; a refused insert removes both photos
  const last = await L.verifyMine(); if (last && last.status === 'pending') return last;
  const ts = Date.now(), path = `${L.user.id}/doc-${ts}.jpg`, spath = `${L.user.id}/selfie-${ts}.jpg`;
  ok(await sb.storage.from('verify').upload(path, blob, { contentType: 'image/jpeg', upsert: false }));
  const s1 = await sb.storage.from('verify').upload(spath, selfie, { contentType: 'image/jpeg', upsert: false });
  if (s1.error) { await sb.storage.from('verify').remove([path]).catch(() => {}); ok(s1); }
  const r = await sb.from('verify_requests').insert({ user_id: L.user.id, doc_path: path, selfie_path: spath, app: app || 'nakhlio', purpose: purpose || null, doc_no: docNo || null }).select().single();
  if (r.error) await sb.storage.from('verify').remove([path, spath]).catch(() => {}); return ok(r); };
L.verifyList = async () => { const rows = ok(await sb.from('verify_requests').select('*').eq('status', 'pending').order('created_at').limit(50)); await L.prof(rows.map(r => r.user_id));
  const bp = rows.length ? ((await sb.from('profile_private').select('id,birth_year,passport_name').in('id', rows.map(r => r.user_id))).data || []) : []; rows.forEach(r => { const b = bp.find(x => x.id === r.user_id); r.byear = b ? b.birth_year : null; r.pname = b ? b.passport_name : null; });
  L.verifySweep().catch(() => {}); return rows; };
/* v120: photos of decided requests that are still in storage (the admin's page closed too early) are deleted here */
L.verifySweep = async () => { const r = await sb.from('verify_requests').select('id,purge').not('purge', 'is', null).limit(100);
  for (const x of (r.data || [])) { const d = await sb.storage.from('verify').remove(x.purge || []); if (!d.error) await sb.rpc('verify_purged', { p_id: x.id }); } };
L.verifyDoc = async (path) => { const r = await sb.storage.from('verify').createSignedUrl(path, 600); return r.data ? r.data.signedUrl : null; };
L.verifyDecide = async (req, approve, note) => {
  // one transaction in the DB: request status + verified flag
  const paths = ok(await sb.rpc('verify_decide', { p_id: req.id, p_approve: !!approve, p_note: note || '' })) || [];
  // v120: both photos leave storage right away; the request forgets them only when the delete went through (else the next sweep retries)
  const d = await sb.storage.from('verify').remove(paths.length ? paths : [req.doc_path, req.selfie_path].filter(Boolean)); if (!d.error) await sb.rpc('verify_purged', { p_id: req.id }); };
L.mgDelete = async (id) => { const r = ok(await sb.from('mg_messages').update({ deleted: true, body: '', media_url: null }).eq('id', id).select('id')); if (!r || !r.length) throw new Error('not_deleted'); return r; }; /* v115: 0 rows = not deleted, say so */
L.mgRead = async (chatId) => L.asAdmin() ? sb.rpc('adm_mg_read', { p_chat: chatId }) : sb.from('mg_reads').upsert({ chat_id: chatId, user_id: L.user.id, read_at: new Date().toISOString() });
L.mgOtherRead = async (chatId) => { const r = await sb.from('mg_reads').select('*').eq('chat_id', chatId).neq('user_id', L.user.id).neq('user_id', L.SYS).maybeSingle(); return r.data ? r.data.read_at : null; };
let mgchan = null; L.mgListeners = [];
L.onMg = (cb) => { L.mgListeners.push(cb); if (mgchan) return; mgchan = sb.channel('mgmsg')
  .on('postgres_changes', { event: '*', schema: 'public', table: 'mg_messages' }, async (p) => { try { if (p.new) await L.signChat([p.new]); } catch (e) {} L.mgListeners.forEach(f => { try { f('msg', p.new, p.eventType); } catch (e) {} }); })
  .on('postgres_changes', { event: '*', schema: 'public', table: 'mg_reads' }, (p) => L.mgListeners.forEach(f => { try { f('read', p.new, p.eventType); } catch (e) {} })).subscribe(); };
L.mgTyping = (chatId, onTyping) => { const ch = sb.channel('mgt:' + chatId, { config: { broadcast: { self: false } } }); ch.on('broadcast', { event: 't' }, (p) => { if (p.payload && p.payload.u !== L.user.id) onTyping(); }).subscribe();
  let last = 0; return { send: () => { if (Date.now() - last < 2500) return; last = Date.now(); ch.send({ type: 'broadcast', event: 't', payload: { u: L.user.id } }); }, leave: () => sb.removeChannel(ch) }; };

/* Magaam marketplace: shops and products */
const clean = (q) => String(q || '').replace(/[%_,()]/g, '').trim();
L.products = async (o) => { o = o || {}; let s = sb.from('mg_products').select('*');
  if (o.seller) s = s.eq('seller', o.seller).neq('status', 'hidden'); else s = s.eq('status', 'active');
  if (o.cat) s = s.eq('cat', o.cat); if (o.sub) s = s.eq('sub', o.sub); if (o.country) s = s.eq('country', o.country); if (o.city) s = s.eq('city', o.city);
  if (o.q) { const q = clean(o.q); s = s.or(`title.ilike.%${q}%,descr.ilike.%${q}%`); }
  const rows = ok(await s.order('created_at', { ascending: false }).limit(o.n || 40)); await L.prof(rows.map(r => r.seller)); return rows; };
L.product = async (id) => { const p = ok(await sb.from('mg_products').select('*').eq('id', id).maybeSingle()); if (p) await L.prof([p.seller]); return p; };
L.addProduct = async (f) => (guardF(f, true), ok(await sb.from('mg_products').insert(Object.assign({ seller: L.user.id }, f)).select().single()));
L.updProduct = async (id, f) => (guardF(f, true), ok(await sb.from('mg_products').update(Object.assign({ updated_at: new Date().toISOString() }, f)).eq('id', id).select().single()));
L.delProduct = async (id) => ok(await sb.from('mg_products').delete().eq('id', id));
L.shops = async (o) => { o = o || {}; let s = sb.from('profiles_pub').select('*').eq('shop_on', true).eq('banned', false);
  if (o.cat) s = s.eq('shop_cat', o.cat); if (o.sub) s = s.eq('shop_sub', o.sub); if (o.country) s = s.eq('country', o.country); if (o.city) s = s.eq('city', o.city);
  if (o.q) { const q = clean(o.q).replace(/^@/, ''); s = s.or(`shop_name.ilike.%${q}%,mg_handle.ilike.%${q}%,shop_about.ilike.%${q}%`); }
  const rows = ok(await s.order('created_at', { ascending: false }).limit(o.n || 30)); rows.forEach(r => PC[r.id] = r); return rows; };
L.nameFree = async (n) => { const r = await sb.rpc('name_free', { n }); if (r.error) throw r.error; return !!r.data; };
L.handleFree = async (h) => { const r = await sb.rpc('handle_free', { h }); if (r.error) throw r.error; return !!r.data; };
L.byHandle = async (h) => { const r = await sb.from('profiles_pub').select('*').eq('mg_handle', String(h).toLowerCase().replace(/^@/, '')).maybeSingle(); if (r.data) PC[r.data.id] = r.data; return r.data; };
L.favIds = async () => { const r = await sb.from('mg_favs').select('product_id'); return new Set((r.data || []).map(x => x.product_id)); };
L.favs = async () => { const ids = [...await L.favIds()]; if (!ids.length) return []; const rows = ok(await sb.from('mg_products').select('*').in('id', ids)); await L.prof(rows.map(r => r.seller)); return rows; };
L.fav = async (id, on) => on ? sb.from('mg_favs').upsert({ user_id: L.user.id, product_id: id }) : sb.from('mg_favs').delete().eq('user_id', L.user.id).eq('product_id', id);
L.openShop = async (f) => L.updateProfile(Object.assign({ shop_on: true, mg_on: true }, f));

/* friends & follows */
L.rel = async () => {
  const me = L.user.id;
  const fr = ok(await sb.from('friend_requests').select('*').or(`from_id.eq.${me},to_id.eq.${me}`));
  const fo = ok(await sb.from('follows').select('*').eq('follower', me));
  const friends = new Set(), out = new Set(), inc = [];
  fr.forEach(r => { const o = r.from_id === me ? r.to_id : r.from_id; if (r.status === 'accepted') friends.add(o); else if (r.status === 'pending') { if (r.from_id === me) out.add(o); else inc.push(r); } });
  const ct = await sb.from('mg_contacts').select('contact').eq('owner', me); const contacts = new Set((ct.data || []).map(x => x.contact)); contacts.forEach(c => friends.add(c));
  const bl = await sb.from('mg_blocks').select('blocked').eq('blocker', me); const blocked = new Set((bl.data || []).map(x => x.blocked));
  L.R = { friends, out, inc, contacts, blocked, follow: new Set(fo.map(x => x.followee)) };
  return L.R;
};
L.follow = async (id, on) => { if (on) ok(await sb.from('follows').insert({ follower: L.user.id, followee: id })); else ok(await sb.from('follows').delete().eq('follower', L.user.id).eq('followee', id)); };
L.myPhone = async () => { const r = await sb.from('mg_phones').select('phone').eq('user_id', L.user.id).maybeSingle(); return r.data ? r.data.phone : ''; };
L.setPhone = async (p) => p ? ok(await sb.from('mg_phones').upsert({ user_id: L.user.id, phone: p })) : ok(await sb.from('mg_phones').delete().eq('user_id', L.user.id));
L.findPhone = async (p) => { const r = await sb.rpc('mg_find_phone', { p }); if (r.error) throw r.error; const row = (r.data || [])[0] || null; if (row) PC[row.id] = Object.assign(PC[row.id] || {}, { id: row.id, mg_name: row.name, name: row.name, mg_avatar: row.avatar, mg_on: true }); return row; };
L.addContact = async (id) => ok(await sb.from('mg_contacts').upsert({ owner: L.user.id, contact: id }));
L.removeContact = async (id) => ok(await sb.from('mg_contacts').delete().eq('owner', L.user.id).eq('contact', id));
L.block = async (id, on) => on ? ok(await sb.from('mg_blocks').upsert({ blocker: L.user.id, blocked: id })) : ok(await sb.from('mg_blocks').delete().eq('blocker', L.user.id).eq('blocked', id));
L.friendRequest = async (id) => ok(await sb.from('friend_requests').insert({ from_id: L.user.id, to_id: id }));
L.answerRequest = async (reqId, accept) => ok(await sb.from('friend_requests').update({ status: accept ? 'accepted' : 'declined' }).eq('id', reqId));
L.counts = async (id) => {
  const c = (q) => q.then(r => r.count || 0);
  const [posts, followers, following] = await Promise.all([
    c(sb.from('mg_posts').select('id', { count: 'exact', head: true }).eq('author', id).eq('type', 'post')),
    c(sb.from('follows').select('follower', { count: 'exact', head: true }).eq('followee', id)),
    c(sb.from('follows').select('followee', { count: 'exact', head: true }).eq('follower', id))]);
  return [posts, followers, following];
};

/* Magaam */
const POSTSEL = '*, like_count, mg_likes(user_id), mg_comments(count)'; /* v111: mg_likes returns only my own row; count via like_count */
const norm = (p) => { const me = L.user && L.user.id; return Object.assign(p, { likes: p.like_count != null ? p.like_count : (p.mg_likes || []).length, liked: (p.mg_likes || []).some(x => x.user_id === me), ncm: ((p.mg_comments || [])[0] || {}).count || 0 }); };
L.posts = async (type, author) => { if (type === 'story') return [];
  let q = sb.from('mg_posts').select(POSTSEL); q = type === 'grid' ? q.in('type', ['post', 'reel']) : q.eq('type', type || 'post'); q = q.neq('media_type', 'video').order('created_at', { ascending: false }).limit(60);
  if (author) q = q.eq('author', author);
  if (type === 'story') q = q.gte('created_at', new Date(Date.now() - 864e5).toISOString());
  const rows = ok(await q).map(norm); await L.prof(rows.map(r => r.author)); return rows;
};
/* followers (which = 'in') or following ('out') of a person: ids, with profiles loaded */
L.followList = async (id, which) => { const rows = ok(await sb.from('follows').select('follower,followee').eq(which === 'in' ? 'followee' : 'follower', id).limit(500)); const ids = rows.map(r => which === 'in' ? r.follower : r.followee); await L.prof(ids); return ids; };
L.post = async (id) => { const p = ok(await sb.from('mg_posts').select(POSTSEL).eq('id', id).maybeSingle()); if (!p || p.media_type === 'video') return null; norm(p);
  p.comments = ok(await sb.from('mg_comments').select('*').eq('post_id', id).order('created_at')); await L.prof([p.author].concat(p.comments.map(c => c.author))); return p; };
L.createPost = async (f) => (guardF(f, true), ok(await sb.from('mg_posts').insert(Object.assign({ author: L.user.id }, f)).select().single()));
L.like = async (id, on) => { if (on) await sb.from('mg_likes').insert({ post_id: id, user_id: L.user.id }); else await sb.from('mg_likes').delete().eq('post_id', id).eq('user_id', L.user.id); };
L.comment = async (id, body, lang) => (guard(body, true), ok(await sb.from('mg_comments').insert({ post_id: id, author: L.user.id, body, lang: L.detectLang(body, lang) }).select().single()));
L.report = async (type, id, reason, extra) => ok(await sb.from('reports').insert(Object.assign({ reporter: L.user.id, target_type: type, target_id: String(id), reason: reason || '' }, extra || {})));

/* admin */
L.reports = async () => { const rows = ok(await sb.from('reports').select('*').order('status', { ascending: false }).order('created_at', { ascending: false }).limit(100)); await L.prof(rows.map(r => r.reporter).concat(rows.map(r => r.target_author), rows.filter(r => r.target_type === 'user').map(r => r.target_id))); return rows; };
L.stats = async () => ok(await sb.rpc('admin_stats'));
L.usage = async () => ok(await sb.rpc('admin_usage'));
L.searchUsers = async (q, f, n) => { let s = sb.from('profiles').select('*', { count: 'exact' }).not('id', 'in', `(${L.SYS},${L.DEL})`); /* v109: service profiles are not people */
  const qq = String(q || '').replace(/[%_,()*\\"]/g, '').trim(); if (qq) s = s.or(['name', 'mg_name', 'mg_handle', 'invite_code'].map(c => c + '.ilike.%' + qq + '%').join(','));
  if (f === 'admins') s = s.eq('is_admin', true); else if (f === 'banned') s = s.eq('banned', true); else if (f === 'verified') s = s.eq('verified', true); else if (f === 'mg') s = s.eq('mg_on', true); else if (f === 'new7') s = s.gte('created_at', new Date(Date.now() - 7 * 864e5).toISOString());
  const r = await s.order('created_at', { ascending: false }).range(0, (n || 50) - 1); if (r.error) throw r.error; r.data.forEach(p => PC[p.id] = p); return { rows: r.data, count: r.count || 0 }; };
L.userDms = async (uid) => { const rows = ok(await sb.from('chats').select('*').eq('kind', 'dm').or(`user1.eq.${uid},user2.eq.${uid}`).order('last_at', { ascending: false }).limit(100)); await L.prof(rows.flatMap(c => [c.user1, c.user2]));
  const last = await Promise.all(rows.map(c => sb.from('messages').select('*').eq('chat_id', c.id).order('created_at', { ascending: false }).limit(1).then(r => (r.data || [])[0] || null))); rows.forEach((c, i) => c.last = last[i]); return rows; };
L.delReported = async (rid) => ok(await sb.rpc('adm_del_reported', { p_report: +rid })); /* v124: delete the reported message, close its reports */
L.closeReport = async (id) => ok(await sb.from('reports').update({ status: 'done' }).eq('id', id));
L.hidePost = async (id, hidden) => ok(await sb.from('mg_posts').update({ hidden }).eq('id', id));
L.deletePost = async (id) => ok(await sb.from('mg_posts').delete().eq('id', id));
L.deleteComment = async (id) => ok(await sb.from('mg_comments').delete().eq('id', id));
L.setFlag = async (uid, f) => { const r = ok(await sb.from('profiles').update(f).eq('id', uid).select().single()); PC[uid] = r; return r; };
L.warn = async (uid, text, lang) => { const c = await L.supportChatFor(uid); return L.send(c.id, text, lang); };

/* translation: Supabase function `translate` (Gemini) only */
const TC = (() => { try { return JSON.parse(localStorage.getItem('nakhlio_tr') || '{}'); } catch (e) { return {}; } })();
L.trClear = () => { Object.keys(TC).forEach(k => delete TC[k]); try { localStorage.removeItem('nakhlio_tr'); } catch (e) {} };
L.translate = async (text, from, to, keep) => { /* v121: keep = public text (listing, review, comment): the server stores its translation once for everyone; chats never */
  if (!text || !from || !to || from === to) return null;
  const k = from + '|' + to + '|' + text; if (TC[k]) return TC[k];
  try { const tok = ((await sb.auth.getSession()).data.session || {}).access_token; const r = await fetch(URL_ + '/functions/v1/translate', { method: 'POST', headers: Object.assign({ 'content-type': 'application/json', apikey: KEY }, tok ? { authorization: 'Bearer ' + tok } : {}), body: JSON.stringify(keep ? { text, from, to, keep: true } : { text, from, to }) });
    const j = await r.json(); if (j && j.text) { TC[k] = j.text; try { localStorage.setItem('nakhlio_tr', JSON.stringify(TC)); } catch (e) {} return j.text; } } catch (e) {}
  return null; // v107: translation only through our Gemini function, no third-party fallback
};

/* community: Majlis/family, classifieds, parcels, rooms, events */
L.byName = (n) => { if (typeof n === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(n)) return PC[n] || null; /* v136: a name is not an address — two people may share one; only a single match counts */ const m = Object.values(PC).filter(p => p.name === n); return m.length === 1 ? m[0] : null; };
L.forum = async () => { const rows = ok(await sb.from('forum_posts').select('*').order('created_at', { ascending: false }).limit(500)); await L.prof(rows.map(r => r.author)); return rows; };
L.forumPost = async (topic, kind, body, lang) => (guard(body, true), ok(await sb.from('forum_posts').insert({ author: L.user.id, topic, kind, body, lang: L.detectLang(body, lang) }).select().single()));
L.items = async () => { const rows = ok(await sb.from('items').select('*').order('created_at', { ascending: false }).limit(300)); await L.prof(rows.map(r => r.author)); return rows; };
L.detectLang = (text, fb) => { const t = String(text || ''); const n = (re) => (t.match(re) || []).length;
  const cyr = n(/[\u0400-\u04FF]/g), arab = n(/[\u0600-\u06FF]/g), beng = n(/[\u0980-\u09FF]/g), deva = n(/[\u0900-\u097F]/g), lat = n(/[A-Za-z\u00C0-\u024F]/g);
  const top = Math.max(cyr, arab, beng, deva, lat); if (!top) return fb || '';
  if (top === cyr) return 'ru'; if (top === beng) return 'bn'; if (top === deva) return 'hi';
  if (top === arab) { if (n(/[\u0679\u0688\u0691\u06BA\u06BE\u06C1\u06D2]/g)) return 'ur'; if (n(/[\u067E\u0686\u0698\u06AF\u06CC\u06A9]/g) && !n(/[\u0629\u0649]/g)) return 'fa'; return 'ar'; }
  if (n(/[\u011F\u0131\u015F\u0130]/g)) return 'tr'; if (n(/[\u00E0\u00E2\u00E7\u00E8\u00E9\u00EA\u00EB\u00EE\u00EF\u00F4\u00F9\u00FB\u0153]/g)) return 'fr';
  return ['en', 'fr', 'tr', 'id', 'ms'].includes(fb) ? fb : 'en'; };
L.addItem = async (f) => (guardF(f, true), ok(await sb.from('items').insert(Object.assign({ author: L.user.id }, f, f.title || f.descr ? { lang: L.detectLang((f.title || '') + ' ' + (f.descr || ''), f.lang) } : {})).select().single()));
/* v122: the author edits a listing (the server checks text, photos, category and the ✓ like on insert; kind and section stay).
   Photos taken out of a listing (edit or delete) are removed from storage when they are the author's own files. */
const rmOwnMedia = async (urls, owner) => { const me = owner || (L.user && L.user.id); if (!me) return; /* v127: an admin removing a listing also removes its author's photos (storage policy allows admins) */ const mark = '/storage/v1/object/public/media/';
  const paths = (urls || []).map(u => String(u || '')).filter(u => u.includes(mark)).map(u => decodeURIComponent(u.split(mark)[1].split('?')[0])).filter(pth => pth.startsWith(me + '/'));
  if (paths.length) await sb.storage.from('media').remove(paths).catch(() => {}); };
L.updItem = async (id, f, oldPhotos) => { guardF(f, true);
  const row = ok(await sb.from('items').update(Object.assign({}, f, f.title || f.descr ? { lang: L.detectLang((f.title || '') + ' ' + (f.descr || ''), f.lang) } : {})).eq('id', id).select().single());
  await rmOwnMedia((oldPhotos || []).filter(u => !(row.photos || []).includes(u))); return row; };
const gone = (r) => { if (!r || !r.length) throw new Error('not_deleted'); return r; }; /* v124: 0 rows = nothing was deleted, never show ✓ */
L.delItem = async (id) => { const was = await sb.from('items').select('photos,author').eq('id', id).maybeSingle(); gone(ok(await sb.from('items').delete().eq('id', id).select('id')));
  if (was.data && L.user && (was.data.author === L.user.id || (L.profile && L.profile.is_admin))) await rmOwnMedia(was.data.photos, was.data.author); return null; };
L.delForum = async (id) => gone(ok(await sb.from('forum_posts').delete().eq('id', id).select('id')));
L.comments = async (prefix) => { const rows = ok(await sb.from('comments').select('*').like('target', prefix + '%').order('created_at').limit(2000)); await L.prof(rows.map(r => r.author)); return rows; };
L.addComment = async (target, body, lang, to_name, as_admin) => (as_admin || guard(body, true), as_admin) ? ok(await sb.rpc('adm_comment', { p_target: target, p_body: body, p_lang: L.detectLang(body, lang), p_to_name: to_name || '' })) : ok(await sb.from('comments').insert({ target, author: L.user.id, body, lang: L.detectLang(body, lang), to_name: to_name || '', as_admin: !!as_admin }).select().single());
L.delComment2 = async (id) => gone(ok(await sb.from('comments').delete().eq('id', id).select('id')));
L.badgeStats = async (uids) => ok(await sb.rpc('badge_stats', { uids }));
/* v112: reviews on listings. Reading goes through server functions only (no author ids), writing is checked by RLS. */
const RSC = {}; // review stats cache: 'i:<item>' / 's:<seller>' -> {n, avg, d5..d1}
L.reviews = async (seller, sort, offset) => ok(await sb.rpc('review_list', { p_seller: seller, p_sort: sort || 'new', p_limit: 20, p_offset: offset || 0 }));
L.itemReviews = async (item, sort, offset, limit) => ok(await sb.rpc('review_list', { p_item: item, p_sort: sort || 'new', p_limit: limit || 20, p_offset: offset || 0 }));
L.reviewStats = async (items, sellers) => { items = [...new Set((items || []).filter(Boolean))]; sellers = [...new Set((sellers || []).filter(Boolean))];
  const ni = items.filter(i => !RSC['i:' + i]), ns = sellers.filter(s => !RSC['s:' + s]);
  if (ni.length || ns.length) { const rows = ok(await sb.rpc('review_stats', { p_items: ni, p_sellers: ns })) || [];
    ni.forEach(i => RSC['i:' + i] = { n: 0 }); ns.forEach(x => RSC['s:' + x] = { n: 0 });
    rows.forEach(r => { RSC[(r.kind === 'item' ? 'i:' : 's:') + r.id] = { n: r.n, avg: Number(r.avg), d: [r.d1, r.d2, r.d3, r.d4, r.d5] }; }); }
  return RSC; };
L.rstat = (kind, id) => RSC[(kind === 'item' ? 'i:' : 's:') + id] || null;
L.rstatDrop = () => Object.keys(RSC).forEach(k => delete RSC[k]);
L.sellerCard = async (uid) => ok(await sb.rpc('seller_card', { p_seller: uid }));
L.canReview = async (item) => { if (!L.user) return { ok: false, reason: 'auth' }; return ok(await sb.rpc('can_review', { p_item: item })); };
L.reviewTargets = async (seller) => ok(await sb.rpc('review_targets', { p_seller: seller }));
L.reviewNudge = async (chat) => (ok(await sb.rpc('review_nudge', { p_chat: chat })) || [])[0] || null;
L.saveReview = async (f) => { guard(f.body || '', true); const r = ok(await sb.rpc('review_save', { p_seller: f.seller, p_item: f.item_id || null, p_stars: f.stars, p_body: f.body || '', p_lang: f.body ? L.detectLang(f.body, f.lang) : (f.lang || null) })); L.rstatDrop(); return r; };
L.replyReview = async (id, txt, lang) => { if (txt) guard(txt, true); const r = ok(await sb.rpc('review_reply', { review_id: id, txt: txt || '', lang: txt ? L.detectLang(txt, lang) : null })); return r; };
L.hideReview = async (id, on) => { const r = ok(await sb.rpc('review_hide', { review_id: id, on_: !!on })); L.rstatDrop(); return r; };
L.delReview = async (id) => { const r = ok(await sb.from('reviews').delete().eq('id', id)); L.rstatDrop(); return r; };
L.badgeOff = async (uid, badge, off) => ok(await sb.rpc('badge_off', { uid, badge, off }));
/* v111: counts only, no user ids (helpful_counts RPC) */
L.helpful = async (prefix) => ok(await sb.rpc('helpful_counts', { prefix: prefix || '' }));
L.setHelpful = async (target, on) => { if (on) await sb.from('helpful').insert({ target, user_id: L.user.id }); else await sb.from('helpful').delete().eq('target', target).eq('user_id', L.user.id); };
L.roomMsgs = async (space) => { const rows = ok(await sb.from('room_messages').select('*').like('room', space + ':%').order('created_at').limit(2000)); await L.prof(rows.map(r => r.author)); return rows; };
L.roomSend = async (room, body, lang, to_name, as_admin) => (as_admin || guard(body, true), as_admin) ? ok(await sb.rpc('adm_room', { p_room: room, p_body: body, p_lang: L.detectLang(body, lang), p_to_name: to_name || '' })) : ok(await sb.from('room_messages').insert({ room, author: L.user.id, body, lang: L.detectLang(body, lang), to_name: to_name || '', as_admin: !!as_admin }).select().single());
L.delRoomMsg = async (id) => gone(ok(await sb.from('room_messages').delete().eq('id', id).select('id')));
L.events = async () => { const rows = ok(await sb.from('events').select('*, event_going(user_id)').order('created_at', { ascending: false }).limit(200)); await L.prof(rows.map(r => r.author)); return rows; };
L.addEvent = async (f) => (guardF(f, true), ok(await sb.from('events').insert(Object.assign({ author: L.user.id }, f)).select().single()));
L.delEvent = async (id) => gone(ok(await sb.from('events').delete().eq('id', id).select('id')));
L.going = async (id, on) => { if (on) await sb.from('event_going').insert({ event_id: id, user_id: L.user.id }); else await sb.from('event_going').delete().eq('event_id', id).eq('user_id', L.user.id); };
let rchan = null; L.roomListeners = [];
L.onRoom = (cb) => { L.roomListeners.push(cb); if (rchan) return; rchan = sb.channel('rooms').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages' }, (p) => L.roomListeners.forEach(f => { try { f(p.new); } catch (e) {} })).subscribe(); };

/* v94: in admin mode nothing may be posted from the admin's personal account (only from "Administrator") */
['createPost', 'comment', 'forumPost', 'addItem', 'saveReview', 'replyReview', 'addEvent'].forEach(k => { const f = L[k]; if (typeof f === 'function') L[k] = function () { if (L.asAdmin()) return Promise.reject(new Error('admin_mode')); return f.apply(this, arguments); }; });
window.LIVE = L;
})();

