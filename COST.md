# COST.md — every external dependency, and what it costs

**Target: ₹0 recurring cost, forever, at the scale of one electronics store.**

Scale this document assumes: 1 shop, 1 primary shopkeeper (plus perhaps 2–3 staff later),
a few thousand customers, and years of transactions — on the order of tens of thousands of
rows and a few tens of MB of data in total.

## Status today

**The app costs ₹0 and requires no credit card anywhere.** It runs completely without an
account and without a network: all data lives in the browser's IndexedDB on the shopkeeper's
phone, and every screen works offline.

Cloud backup to the **Supabase free tier is implemented and optional** — see
[SETUP.md](SETUP.md) Part B. With nothing configured the app makes **zero** outbound network
requests; once connected, it talks to exactly one host (your own Supabase project) and to
nothing else. There are no other network calls in the codebase.

There is **no AI dependency of any kind**. No OpenAI, Gemini, Claude, or other model API is
used or needed — the app is arithmetic over a ledger.

There is **no SMS, no WhatsApp Business API, no payment gateway, no analytics, no error
reporting, no font CDN, no map, no tracker.**

---

## 1. Runtime dependencies (shipped to the phone)

All are free and open-source, installed once at build time and bundled into the static files.
No runtime service, no API key, no account.

| Package | Why it is needed | Licence | Cost |
| --- | --- | --- | --- |
| `react`, `react-dom` | UI rendering | MIT | ₹0 |
| `react-router-dom` | Screen navigation inside the PWA | MIT | ₹0 |
| `dexie`, `dexie-react-hooks` | IndexedDB wrapper — the actual database | Apache-2.0 | ₹0 |
| `@supabase/supabase-js` | Client for the optional free-tier backup | MIT | ₹0 |

Licence audit of the entire installed tree (365 packages, including build tooling):
320 MIT · 14 ISC · 9 Apache-2.0 · 8 BlueOak-1.0.0 · 5 BSD-3-Clause · 4 BSD-2-Clause ·
2 MPL-2.0 (`lightningcss`, build-time only) · 1 CC-BY-4.0 (`caniuse-lite`, browser data) ·
1 0BSD · 1 (MIT OR CC0-1.0). Nothing proprietary, nothing with a commercial licence, nothing
that phones home.

## 2. Build tooling (developer machine only)

Vite, TypeScript, `@vitejs/plugin-react`, `vite-plugin-pwa` (Workbox), oxlint — all MIT/Apache,
all run locally. **Cost ₹0, no account, no credit card.**

## 3. Browser-native capabilities (no service, no cost)

| Capability | Used for | Limit | If exceeded |
| --- | --- | --- | --- |
| IndexedDB | The whole database | Chrome allows roughly 60% of free disk per origin. This app writes ~200 bytes per transaction — 100,000 transactions is about 20 MB. | Not reachable at this scale. If storage were ever pressured, export to CSV and delete cleared years. |
| Service worker / Cache API | Offline app shell | ~400 KB precached | n/a |
| `localStorage` | Language choice, device id | 5 MB | n/a |
| Blob download | CSV export | none | n/a |
| Web Speech API | Optional voice input | Free, no key, no account. Chrome/Android and Safari support it; other browsers may not. | The app shows "Voice input इस device पर उपलब्ध नहीं है।" and everything else works normally. |
| `tel:` links | Calling a customer from their khata | none | n/a |

**Data safety note:** IndexedDB is durable but it lives on one phone. If the phone is lost,
reset, or the user clears site data, the local khata is gone — which is exactly what the
Supabase backup in §5 is for. Whether or not that is configured, the CSV export is a
second, provider-independent backup — it writes `customers.csv`, `transactions.csv`, and
`payment-accounts.csv`, which the shopkeeper can save to Google Drive / WhatsApp-to-self for
free. Doing this weekly is the recommended habit.

---

## 3b. Voice input — free, browser-native, and optional

Voice uses the **Web Speech API built into the browser**. No speech-to-text service is
integrated, no API key exists, and there is no per-minute or per-request billing — ever.

Two honest caveats, neither of them a cost:

1. **It is not on-device in Chrome.** Chrome performs recognition on Google's servers, so the
   spoken audio leaves the phone while the mic is active. Nothing else in this app sends
   anything anywhere. If that is not acceptable for a given shop, the mic button simply does
   not get used — every screen works by typing.
2. **It needs internet, and a secure context.** With no network, speech recognition fails and
   the app says so; recording entries by typing is unaffected, offline, as always. The mic
   also requires HTTPS or localhost — see [SETUP.md](SETUP.md) — which the free Cloudflare
   Pages URL provides.

Paid speech APIs (OpenAI Whisper API, Google Cloud Speech, Azure Speech, Deepgram) are **not**
used and are not required.

## 4. Hosting — planned, free

| Option | Free tier | Credit card? | Notes |
| --- | --- | --- | --- |
| **Cloudflare Pages** (recommended) | Unlimited sites, unlimited bandwidth, 500 builds/month | **No** | `public/_redirects` is already in the repo so deep links (`/c/<id>`) resolve. Build: `npm run build`, output dir `dist`. |
| GitHub Pages | 1 GB site, 100 GB bandwidth/month | No | Works, but a project page is served from `/<repo>/`, which needs `base` set in `vite.config.ts` **and** a hash router (or a `404.html` fallback), because GitHub Pages cannot serve `index.html` for unknown paths. Use a user/org page (`<user>.github.io`) to avoid this entirely. |
| Netlify free | 100 GB bandwidth/month, 300 build-min | No | Same `_redirects` file works as-is. |

This app is a few hundred KB of static files loaded once, then served from the service worker
cache. Bandwidth for one shop is effectively zero. **No domain purchase for MVP** — the free
`*.pages.dev` URL is fine; the shopkeeper taps a home-screen icon, not a URL.

**If a host ever changed its terms:** the build output is plain static files. Moving to another
free static host is a drag-and-drop, with no code change beyond the redirect file.

## 5. Backend — implemented, free tier, optional by design

Cloud sync is for **backup and multi-device recovery only**. Recording a purchase or payment
never waits on it, and the app stays fully usable if the backend is unreachable, paused, or
never configured at all — verified by running the app against a dead endpoint: entries kept
saving, the failure surfaced as one readable line on the Backup screen, and nothing else in
the app changed. Setup steps are in [SETUP.md](SETUP.md).

**Supabase Free Tier**

| What | Free-tier limit | Our expected usage |
| --- | --- | --- |
| Postgres database | 500 MB | Under 50 MB after years — a transaction row is ~200 bytes |
| Auth users | 50,000 monthly active | 1–4 users |
| API requests | Unlimited | A few hundred syncs a day |
| Egress | 5 GB/month | A few MB/month (deltas only, not full re-downloads) |
| Storage / file uploads | 1 GB (unused) | 0 — no images or attachments |

**Credit card:** not required for the free plan.

**Project pausing — the one real free-tier catch:** Supabase pauses a free project after
7 days with no activity. A paused project is restored from the dashboard in a couple of
minutes with data intact. Because the app is local-first, a paused backend is invisible to the
shopkeeper — entries keep saving on the phone and sync when the project is live again.

**If the free limit were ever reached:** the sync layer is the only thing affected; the app
keeps working offline. Replacements are all free and swap behind the same sync interface —
self-hosted Supabase or plain Postgres on any machine, PocketBase (single binary, free),
Cloudflare D1 free tier, or simply relying on scheduled CSV export to Drive with no backend
at all.

**Data minimisation:** we sync only what the diary needs — customers, transactions, and
payment accounts. Language, store details, and the audit log stay on the device. No telemetry,
no device fingerprints, no customer behaviour tracking, no images. Sync sends only rows changed
since the last run, so egress stays in kilobytes per day.

## 6. Authentication — implemented (email/password), free, no SMS

**Phone OTP from the original PRD is dropped.** Every OTP provider (Twilio, MSG91,
Supabase's own SMS integrations) bills per message and needs a card — that violates the ₹0
requirement.

Instead, for this private internal app:

1. **Email + password** (Supabase Auth, free tier) — *built*. Used once, when setting up a
   phone or restoring onto a new one; the session then persists. The single shop user is
   created from the Supabase dashboard with "Auto Confirm User", so not even a confirmation
   email is sent, and public sign-ups are switched off.
2. **A 4-digit local PIN** for daily unlocking — *not built yet*. Will be hashed on the
   device with the browser's own WebCrypto, no network call, so it works offline.
3. Optional later: **magic link** by email (free, rate-limited, and a shop signs in perhaps
   twice a year), or WebAuthn / device biometrics, which are browser-native and free.

**If no backend is configured at all:** the PIN alone gates the app. That is a legitimate
configuration for a single-phone shop and costs nothing.

## 7. Sharing a khata over WhatsApp — planned, free

If "send khata to customer" is built later, it will use the device's own WhatsApp via a
`https://wa.me/<number>?text=...` deep link, which opens the shopkeeper's installed WhatsApp
with the message prefilled. **The WhatsApp Business API is not used and will not be** — it is
per-message billed. The deep link costs ₹0 and needs no approval, no template, no account.

Receipts, likewise, will be a share sheet or a printed page from the browser, not a paid
document service.

## 8. Things deliberately not installed

| Category | Decision |
| --- | --- |
| Analytics (GA, Mixpanel, Posthog, Plausible) | None. One shop; the owner is the only user, and he can be asked directly. |
| Paid speech-to-text (Whisper API, Google Cloud Speech, Deepgram) | None. The browser's own free Web Speech API does the job, and voice is optional anyway. |
| Error reporting (Sentry) | None for MVP. Errors surface as readable messages in the UI. |
| Push notifications (FCM/OneSignal) | None. Web Push is free but needs a service worker backend; collection reminders can be an in-app list instead. |
| Fonts (Google Fonts CDN) | None — the app uses the phone's own system fonts, which also renders Devanagari correctly offline. |
| Payment gateway | None. The shop records money it received in person; it does not collect money through the app. |
| AI / LLM APIs | None, at any point. |

---

## Summary

| Line item | Local only | With Supabase backup connected |
| --- | --- | --- |
| Software licences | ₹0 | ₹0 |
| Hosting | ₹0 (not yet deployed) | ₹0 — Cloudflare Pages free |
| Database | ₹0 — on-device IndexedDB | ₹0 — Supabase free tier, 500 MB |
| Auth | ₹0 — none needed | ₹0 — email/password, no SMS |
| SMS / WhatsApp | ₹0 — not used | ₹0 — device deep link only |
| Analytics / monitoring | ₹0 — not used | ₹0 — not used |
| Domain | ₹0 — free subdomain | ₹0 |
| **Total recurring** | **₹0** | **₹0** |

No credit card is required at any step. No dependency in this project has a paid tier that the
app would silently roll into at this scale.
