# Nakhlio site — rules for Claude

Read this first. Talk to the owner in Russian, informally («ты»), short and honest; finish the job and show the result.

## What this repo is
- The only source of https://nakhlio.com. GitHub Pages serves `main` (domain in `CNAME`). Merge to `main` = live in 1–2 minutes.
- **Public repo.** Everything here is visible on GitHub and on nakhlio.com. Never put keys, passwords, business plans, internal docs, DB migrations or moderation details here.
- Private material (architecture, sensitive rules, decision log, DB migrations, Supabase functions, mobile app shell) lives in the private repo `verghethorn/nakhlio`. **Read `CLAUDE.md` and `docs/architecture/` there before changing data access, chats, admin features or anything gender-related.** Owner decisions go to `docs/DECISIONS.md` there.
- Old code in `verghethorn/nakhlio` (v92) and its `scripts/publish.sh` are dead: never copy old code here, never run that script.

## Layout (plain static site, no build step)
| File | What |
|---|---|
| `index.html` | the whole app shell, CSS, Content-Security-Policy (no inline scripts allowed) |
| `boot.js` | first script: `window.NAKHLIO_V`, early setup |
| `app.js` | Nakhlio UI: home, housing, transport, services, listings, Majlis, profile, sign-in |
| `magaam.js` | Magaam messenger inside the site: chats, contacts, personal link/QR, chat requests, shops |
| `live.js` | all Supabase calls (data only, no UI). Publishable key is public; access is enforced by RLS on the server |
| `guard.js` | bad-word / outside-link filter before any write |
| `i18n.js`, `tr/*.js`, `help.js` | texts in 11 languages (ar, en, ru full; ur, id, ms, tr, bn, hi, fa, fr). `tr/src` = sources for `tr/*.js` |
| `native.js` | bridge to the Capacitor app (push, share, QR scanner, back button); no-op on the web |
| `sw.js` | service worker / offline cache |
| `data.js`, `community.js`, `services.js`, `mgdata.js` | static texts, categories, districts |
| `housing/ transport/ services/ ads/ majlis/` | SEO landing pages |
| `ru/ ar/ en/` | SEO guides (articles about life in Medina) — generated in the private repo, `tools/guides/build.py`; don't edit by hand |
| `privacy/ terms/ support/ delete-account/` | legal pages (generated in the private repo, `tools/legal/build.py`) |
| `vendor/` | pinned third-party libs (supabase-js, qrcode) — keep local, CSP forbids CDNs |

## Must not break (product rules)
- Men's and women's spaces are separated by the server; never add a UI path that mixes them.
- Gender is chosen at sign-up and cannot be changed.
- No public people search; people connect by personal link/QR or via a listing.
- Admin is always shown as «Администратор» (no name, photo or gender).
- Follower/user counts and site stats are shown to the admin only.
- Translation of user texts goes through the Supabase `translate` function (Gemini).
- The site is open to Google since 11.12.2026 (v102). Personal addresses (chats, profiles, personal links/QR, shops, admin, demo) stay out: `robots.txt` Disallow + `noindex` from `boot.js`. A new personal URL parameter must be added to both.
- Every user-facing string exists in all 11 languages (missing ones fall back to English); RTL for ar/ur/fa.

## How to change and publish
1. Work on a branch. Bump the version by 1 everywhere: `window.NAKHLIO_V` in `boot.js`, every `?v=N` in `index.html`, `CACHE` and `V` in `sw.js`.
2. Run it: `python3 -m http.server 8080` in the repo root, open with Playwright (Chromium is preinstalled).
3. Check: no console errors; screenshots at **1280 px** and **375 px** (phone emulation, e.g. `devices['iPhone 13']`, shows the install gate first — press «Продолжить в браузере»); check at least ru, en, ar (RTL).
4. DB changes go to the private repo as a migration first; the site must not rely on a migration that is not applied.
5. Pull request to `main`, then merge. Check the live site after 1–2 minutes.
