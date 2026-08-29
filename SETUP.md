# SETUP — run the app, then connect Supabase

Two independent parts. **Part A alone gives a fully working khata** (offline, on the phone,
₹0, no account anywhere). Part B adds a free cloud backup so a lost phone doesn't lose the
book. Do Part A today; Part B whenever you like.

---

# Part A — launch the app

### A1. Install Node (once, on the computer)

Node 20 or newer. Check:

```bash
node -v
```

If it prints nothing or a version below 20, install the LTS build from https://nodejs.org.

### A2. Install and run

From the project folder:

```bash
npm install
```

```bash
npm run dev
```

Open **http://localhost:5173** in the browser. That's the app. Data is stored in that
browser's IndexedDB.

### A3. Try the whole loop once

1. **+ नया ग्राहक** → name + mobile → if the diary says they already owe money, choose **हाँ**
   and type the old balance → **सेव करें**.
2. On the khata: **+ खरीद** → amount → **खरीद जोड़ें** → confirm.
3. **₹ भुगतान** → amount → cash/UPI → confirm.
4. The balance at the top updates itself. Every entry shows the running balance beside it.

Language: **सेटिंग → भाषा → English / हिंदी**. It sticks.

### A4. Put it on the shopkeeper's phone

For daily use the phone must reach the app over the shop's wifi:

```bash
npm run dev -- --host
```

Vite then prints a `Network:` line such as `http://192.168.1.5:5173`. Open **that** URL in
Chrome on the phone → menu **⋮** → **Add to Home Screen**. It opens like an app.

That works while the computer is on. For a permanent install, deploy it once (Part C) and
add *that* URL to the home screen instead — then the computer isn't needed at all.

### A5. Back up without any cloud (do this weekly until Part B is done)

**सेटिंग → CSV में निकालें** writes `customers.csv`, `transactions.csv`, and
`payment-accounts.csv`. Save them to Google Drive or send them to yourself on WhatsApp.
Until Part B, this is the only copy that survives a lost phone.

### A6. Voice input (optional)

Tap **🎤** on the Home or Transactions screen and speak. Hindi, Hinglish and English all work:

| Say this | What happens |
| --- | --- |
| "Ramesh ne do hazaar cash diye" | Payment of ₹2,000, cash, on Ramesh's khata |
| "Ramesh ne teen hazaar HDFC mein transfer kiye" | Payment of ₹3,000 into the HDFC account |
| "Ramesh ne pandrah hazaar ka cooler liya" | Purchase of ₹15,000, item "cooler" |
| "Ramesh ka khata kholo" | Opens Ramesh's khata |
| "28 August ke saare transaction dikhao" | Transactions screen filtered to that date |
| "28 August ko Ramesh ne kya diya" | Ramesh's payments on that date |

**A spoken entry is never saved on its own.** The app shows what it understood — customer,
amount, method, date — and waits for you to tap ✓. The spoken sentence is kept in the entry's
note, so it can always be checked later.

Two requirements, both outside the app's control:

- **The browser must support speech recognition.** Chrome on Android does. If it doesn't, you
  see "Voice input इस device पर उपलब्ध नहीं है।" and everything else works exactly as before.
- **The page must be on HTTPS or localhost, and online.** Browsers block the microphone on a
  plain `http://192.168.x.x` LAN address, so voice will not work in the `--host` setup from
  A4 — deploy once (Part C) and use the `https://…pages.dev` URL on the phone. Typing needs
  neither internet nor HTTPS.

---

# Part B — connect Supabase (free tier)

You need a Supabase account. Free plan, **no credit card**.

### B1. Create the project

1. Go to https://supabase.com → **Start your project** → sign in with GitHub or email.
2. **New project**.
   - **Name:** `khata`
   - **Database password:** generate one and save it in your password manager. You will not
     need it in the app, only for direct database access.
   - **Region:** `Southeast Asia (Singapore)` — closest to India, lowest latency.
   - **Plan:** Free.
3. Wait ~2 minutes for provisioning.

### B2. Create the tables

1. In the project: **SQL Editor** (left sidebar) → **New query**.
2. Open [`supabase/schema.sql`](supabase/schema.sql) from this project, copy **all** of it,
   paste it into the editor.
3. Press **Run**. It should report success.

This creates `customers`, `payment_accounts`, `transactions`, their sync indexes, and — most
importantly — **row level security policies** so that a signed-in user can only ever read and
write their own rows. Do not skip it: the app's key is a public key, and RLS is what protects
the data.

### B3. Create the shop's login (and close the door behind you)

1. **Authentication → Users → Add user → Create new user**.
   - Email: the shop's email (any real address you control).
   - Password: a strong one — this is what unlocks the backup on a new phone. Save it.
   - Tick **Auto Confirm User**. This avoids confirmation email entirely.
2. **Authentication → Sign In / Providers → Email**: turn **off** "Allow new users to sign up".
   Now nobody else can create an account against your project.

### B4. Copy the two values the app needs

**Project Settings (⚙) → API keys**

- **Project URL** — looks like `https://abcdefghijklm.supabase.co`
- **anon / public key** — a long string starting `eyJ…`

(If the dashboard shows "publishable key" instead of "anon key", that is the same thing —
copy that one. Never copy the **service_role** / **secret** key into the app; it bypasses RLS.)

### B5. Connect — pick one of two ways

**Way 1 — inside the app (no rebuild, works on the phone):**

**सेटिंग → ☁️ बैकअप → Supabase से जोड़ें** → paste the Project URL and the anon key → **जोड़ें**.
Then enter the email and password from B3 → **लॉगिन करें**.

**Way 2 — at build time (better for the deployed version):**

```bash
cp .env.example .env.local
```

Put your two values in `.env.local`:

```
VITE_SUPABASE_URL=https://abcdefghijklm.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
```

Restart `npm run dev`. The Backup screen will then only ask for email and password.

### B6. First backup

**सेटिंग → ☁️ बैकअप → अभी बैकअप करें.** You should see `बैकअप हो गया · N भेजे, 0 आए`.

Verify in Supabase: **Table Editor → transactions**. Your entries are there.

After this, backup is automatic: at app start, whenever the network comes back, and every two
minutes if anything is waiting. The screen shows the last backup time and how many entries are
still waiting. **No screen ever waits on the network** — an entry saves instantly, offline,
and travels later.

### B7. Restore onto a new phone

1. Open the app URL on the new phone → Add to Home Screen.
2. **सेटिंग → ☁️ बैकअप** → connect (B5) → sign in with the same email and password.
3. **⬇ क्लाउड से वापस लाएँ**. The whole khata downloads.

---

# Part C — deploy it free (Cloudflare Pages)

So the shop's phone doesn't depend on your computer. Free, unlimited bandwidth, no card.

1. Push this project to a GitHub repository.
2. https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** →
   pick the repo.
3. Build settings:
   - **Framework preset:** Vite
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. **Environment variables** (only if you chose Way 2 in B5): add `VITE_SUPABASE_URL` and
   `VITE_SUPABASE_ANON_KEY`.
5. **Save and Deploy.** You get a URL like `https://khata-abc.pages.dev`.

`public/_redirects` is already in the repo, so deep links like `/c/<id>` resolve correctly.
Open that URL on the phone → **Add to Home Screen**. Done — no domain purchase, ₹0 per month.

Every later `git push` redeploys automatically, and the service worker updates the phone on
next open.

---

# Troubleshooting

| What you see | What it means | Fix |
| --- | --- | --- |
| `लॉगिन नहीं हुआ` / "Could not sign in" | Wrong email/password, project unreachable, or the URL/key was pasted with a stray space | Re-check B3/B4. The URL must have no trailing slash. |
| Backup fails, entries stay "waiting" | No internet, or the Supabase project is paused | Nothing is lost — entries stay on the phone and go up on the next successful sync. |
| Supabase says the project is **paused** | Free projects pause after 7 days of no activity | Dashboard → **Restore project**, ~2 minutes, data intact. Opening the app once a week prevents it. |
| `new row violates row-level security policy` | The SQL in B2 didn't run, or you're signed out | Re-run `supabase/schema.sql`, then sign in again in the app. |
| Entries from the other phone don't appear | The pull watermark is ahead | Backup screen → **⬇ क्लाउड से वापस लाएँ** re-downloads everything. |
| The app opens but shows no data after clearing browser data | IndexedDB was wiped | Sign in on the Backup screen → **⬇ क्लाउड से वापस लाएँ**. If you never connected Supabase, import the CSVs manually. |

## What syncs and what doesn't

**Syncs:** customers, transactions, payment accounts — including deletions (soft-deleted, so a
delete on one phone reaches the other).

**Stays on the device:** language choice, store name/phone, the audit log, and the local device
id. These are per-phone settings, not the book. If you want the audit log in the cloud later,
it is one more table on the same pattern.

**Conflicts:** last edit wins, compared on the entry's `updatedAt`. An edit that hasn't been
pushed yet is never overwritten by an older cloud copy. See `src/lib/syncMerge.ts` — the rules
are 20 lines and covered by `npm test`.
