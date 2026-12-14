/* Nakhlio — text guard: stops the worst words everywhere and outside links in public places,
   before anything is saved (App Store 1.2 "filtering objectionable material"). live.js calls NK_GUARD.check()
   in every write; the Administrator is not filtered. Lists are deliberately short and strong to avoid false alarms. */
(function () {
'use strict';
// whole words (after normalising): strong insults and sexual words in the site's main languages
const WORDS = [
  // English
  'fuck', 'fucker', 'fucking', 'motherfucker', 'cunt', 'bitch', 'whore', 'slut', 'dick', 'cock', 'pussy', 'asshole', 'bastard', 'nigger', 'nigga', 'faggot', 'retard', 'porn', 'porno', 'blowjob',
  // Arabic
  'كس', 'كسك', 'كسمك', 'كس امك', 'زب', 'زبي', 'طيز', 'شرموط', 'شرموطة', 'شرموطه', 'قحبة', 'قحبه', 'عاهرة', 'عاهره', 'منيوك', 'منيك', 'متناك', 'لوطي', 'ابن الحرام', 'ابن الكلب', 'يلعن ابوك', 'انيك', 'منيوكة', 'سكس',
  // Urdu / Hindi / Persian (script and Latin)
  'madarchod', 'behenchod', 'bhenchod', 'benchod', 'chutiya', 'chutiye', 'bhosdike', 'bhosdi', 'gandu', 'मादरचोद', 'बहनचोद', 'चूतिया', 'भोसड़ी', 'रंडी', 'गांडू', 'لعنتی', 'جنده', 'کونی', 'کیری', 'مادرجنده', 'حرومزاده',
  // Turkish
  'amk', 'orospu', 'orospu çocuğu', 'siktir', 'sikerim', 'piç', 'yarrak', 'amına', 'göt', 'ibne',
  // Indonesian / Malay / Bengali / French
  'bangsat', 'kontol', 'memek', 'pukimak', 'puki', 'মাগি', 'খানকি', 'চুদি', 'putain', 'salope', 'connard', 'enculé', 'pute', 'nique',
];
// word starts (Russian mat and a few others where endings vary)
const ROOTS = ['нахуй', 'похуй', 'охуе', 'охуи', 'ахуе', 'заеб', 'заёб', 'уеб', 'уёб', 'выеб', 'отъеб', 'долбоеб', 'долбоёб', 'распизд', 'хуй', 'хуе', 'хуё', 'хуя', 'пизд', 'ебат', 'ебан', 'ебал', 'ебл', 'ёб', 'бляд', 'блять', 'мудак', 'мудил', 'пидор', 'пидар', 'гандон', 'шлюх', 'залуп', 'сучк', 'сука', 'суки', 'fuck', 'motherf', 'شرموط', 'kontol', 'sikti', 'sikey'];
// roots that are bad even inside a longer word (no normal word contains them)
const INFIX = ['пизд', 'бляд', 'fuck'];
// links that are fine in public places: Nakhlio itself and maps
const SAFE_HOSTS = /^(?:[a-z0-9-]+\.)*(?:nakhlio\.com|maps\.google\.[a-z.]+|maps\.app\.goo\.gl|maps\.apple\.com)$/i;
const SAFE_PATH = /^(?:www\.)?google\.[a-z.]+\/maps|^goo\.gl\/maps/i;

const norm = (s) => String(s || '').toLowerCase().normalize('NFKC')
  .replace(/[ً-ْـٰ]/g, '') // Arabic marks and tatweel
  .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي')
  .replace(/(\p{L})\1{2,}/gu, '$1$1');           // fuuuuck -> fuuck
const LEET = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's' };
const tokens = (s) => s.split(/[^\p{L}\p{M}@$0-9]+/u).filter(Boolean);
const wordSet = new Set(WORDS.filter(w => !w.includes(' ')).map(norm));
const phrases = WORDS.filter(w => w.includes(' ')).map(norm);
const roots = ROOTS.map(norm);
const squeeze = (w) => w.replace(/(\p{L})\1+/gu, '$1');

function hasBad(text) {
  const n = norm(text);
  const sp = ' ' + n.replace(/[^\p{L}\p{M}]+/gu, ' ') + ' ';
  if (phrases.some(p => sp.includes(' ' + p + ' '))) return true;
  for (let w of tokens(n)) {
    const plain = w.replace(/[0-9@$]/g, c => LEET[c] || c);
    for (const v of [w, plain, squeeze(plain)]) {
      if (wordSet.has(v)) return true;
      if (roots.some(r => v.startsWith(r)) || INFIX.some(r => v.includes(r))) return true;
    }
  }
  // spaced letters: "f u c k", "х у й"
  const joined = n.replace(/(?:^|\s)((?:\p{L}\s){2,}\p{L})(?=\s|$)/gu, (m, g) => ' ' + g.replace(/\s/g, ''));
  if (joined !== n) return hasBadPlain(joined);
  return false;
}
function hasBadPlain(n) { return tokens(n).some(w => wordSet.has(w) || roots.some(r => w.startsWith(r))); }

const URLISH = /\b(?:https?:\/\/|www\.)[^\s]+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|info|biz|io|me|co|ly|link|app|site|online|store|shop|top|xyz|click|live|club|ru|su|tk|ml|ga|cf|gq|pk|in|id|my|tr|sa|ae|uk|us)(?:\/[^\s]*)?\b|\b(?:t\.me|wa\.me|bit\.ly|tinyurl\.com|telegram\.me)\/[^\s]*/gi;
function hasLink(text) {
  const found = String(text || '').replace(/[^\s@]+@[^\s@]+\.[a-z]{2,}/gi, ' ').match(URLISH) || [];
  return found.some(u => { const x = u.replace(/^https?:\/\//i, ''); const host = x.split(/[/?#]/)[0];
    if (!/^(?:https?:\/\/|www\.)/i.test(u) && /[A-Z]/.test(host)) return false; // v116: «Hello.Me» in a sentence is not a link (same rule as the server)
    return !(SAFE_HOSTS.test(host) || SAFE_PATH.test(x)); });
}

// v116 (owner): links to other sites are refused everywhere, private chats too (Nakhlio and map links are fine). pub kept for callers.
function check(text, pub) {
  if (!text || !String(text).trim()) return null;
  if (hasBad(text)) return 'bad';
  if (hasLink(text)) return 'link';
  return null;
}
function say(code) {
  const H = (window.NK_HELP || {}).ui || {}; const k = code === 'link' ? 'filt_link' : code === 'name' ? 'filt_name' : code === 'media' ? 'filt_media' : 'filt_bad';
  const lg = (window.NK && window.NK.lang) || 'en'; const o = H[k] || {}; const msg = o[lg] || o.en || 'Not allowed';
  try { if (window.NK && window.NK.toast) window.NK.toast(msg); } catch (e) {}
  window.__guardT = Date.now();
}
// names that pretend to be the site (the real Administrator is a system account); same list as the database
const RESERVED = ['администратор', 'админ', 'модератор', 'поддержка', 'нахлио', 'магаам', 'administrator', 'admin', 'moderator', 'support', 'nakhlio', 'magaam', 'yonetici', 'yönetici', 'destek', 'administrateur', 'pengurus', 'pentadbir', 'sysadmin',
  'المشرف', 'مشرف', 'الادارة', 'ادارة', 'الإدارة', 'إدارة', 'ادمن', 'أدمن', 'المدير', 'الدعم', 'نخليو', 'پشتیبانی', 'مدیرسایت', 'प्रशासक', 'एडमिन', 'অ্যাডমিন', 'এডমিন', 'প্রশাসক'];
const LAT = 'aceopxykmthbi', CYR = 'асеорхукмтнві';
const tr = (s, a, b) => [...s].map(c => { const i = a.indexOf(c); return i < 0 ? c : b[i]; }).join('');
function badName(name) {
  if (!name || !String(name).trim()) return false;
  let s = String(name).toLowerCase().normalize('NFKC');
  s = tr(s, '013457@$', 'oieastas').replace(/[^\p{L}\p{M}]+/gu, '');
  return [s, tr(s, LAT, CYR), tr(s, CYR, LAT)].some(v => RESERVED.some(r => v.includes(r)));
}
window.NK_GUARD = { check, say, badName, _hasBad: hasBad, _hasLink: hasLink };
})();
