# खाता · Khata — digital diary for the shop

An offline-first PWA that replaces the shop's paper credit diary. The whole app is built
around one workflow:

> **customer → khata → purchase / payment → balance updates itself**

Hindi is the default language; English is one tap away in Settings.

**Setup, step by step: [SETUP.md](SETUP.md)** — launching it, connecting Supabase, and
deploying free on Cloudflare Pages.

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
```

```bash
npm run build && npm run preview   # production build with the service worker
npm test                           # sync merge rules
```

On the shopkeeper's phone: open the URL in Chrome → **Add to Home Screen**. After the first
load the app opens and works with no network.

## What is built (P0)

- **Customers** — add (name + mobile is enough), edit, delete, village/notes, search by
  partial name, mobile digits, or village; sort by recent / highest balance / name.
- **Opening balance** — a new customer can start with what the diary says they already owe,
  recorded as a dated `opening_balance` entry.
- **Khata** — running balance per customer, chronological ledger, filter all / purchases /
  payments, tap any entry to correct it.
- **Transactions** — one screen to search every entry in the shop: by date, date range,
  customer, type, payment method, and payment account, in any combination, with totals for
  whatever is on screen. Works entirely offline against IndexedDB.
- **Voice input (optional)** — 🎤 on Home and Transactions. Speak in Hindi, Hinglish, or
  English: *"Ramesh ne do hazaar cash diye"*, *"Ramesh ka khata kholo"*, *"28 August ke saare
  transaction dikhao"*. Nothing is ever saved without an on-screen confirmation card. If the
  device has no speech recognition, the app says so and everything else works as before.
- **Purchase / payment entry** — big amount field, payment mode (cash / UPI / bank / other),
  which store account received the money, editable date, notes, confirmation sheet before
  saving, and a toast with the new balance.
- **Guards** — overpayment warning with "add anyway", duplicate mobile detection, no
  future-dated entries, unsaved-entry warning on back.
- **Dashboard** — total outstanding, today's collection, today's credit sales, today's
  activity counts, top balances, and a search box that finds a customer from the home screen.
- **Settings** — language, store name/phone, payment accounts (add / deactivate), and CSV
  export of customers, transactions, and payment accounts.
- **Offline** — everything lives in IndexedDB; the app shell is precached by a service worker.
- **Cloud backup (optional)** — Supabase free tier: email/password sign-in, automatic
  background sync of customers, transactions, and payment accounts, last-write-wins merge,
  and a one-tap restore onto a new phone. The app is fully usable with none of it configured.

## One query, two front ends

The Transactions screen and the voice commands both build the same `TransactionQuery`
(`customer_id`, `date_from`, `date_to`, `transaction_type`, `payment_method`,
`payment_account_id`) and run it through the same `applyQuery` in `src/lib/query.ts`. There is
no second filtering path, so a spoken search and a tapped search cannot disagree.

Voice parsing lives in `src/lib/voiceParse.ts` — pure functions, no recognition and no
database, covered by `npm test`. `src/lib/devanagari.ts` folds "रमेश", "Ramesh" and "Ramaysh"
onto one key so Hindi, Hinglish and English all parse through a single vocabulary.

## Ledger rule

The balance is **never stored**. It is always recomputed from the entries:

```
opening balance + purchases − payments ± corrections = current balance
```

Backdated entries are re-sorted by `transactionDate` and every running balance is recomputed,
so a payment remembered a day late lands in the right place. See `src/lib/ledger.ts`.

## Data model

`src/lib/db.ts` (Dexie/IndexedDB): `customers`, `transactions`, `paymentAccounts`, `settings`,
`auditLogs`. Every record carries `createdAt` / `updatedAt` / `deletedAt` and every transaction
also carries `deviceId` and `syncStatus` — deletes are soft and edits are written to
`auditLogs`, so cloud sync can be added later without a migration.

## Cost

₹0, and it stays that way — see [COST.md](COST.md). Every dependency is free and open-source.
Unconfigured, the app makes no network calls at all; connected, it talks only to your own
Supabase free-tier project. No AI, no SMS, no analytics, no paid service anywhere.

## Not built yet (deliberately)

Local PIN lock for daily unlocking, dedicated reports screens (the dashboard covers today), payment-account collection
reports, WhatsApp khata via a free `wa.me` deep link, receipts, staff roles, inventory, GST.
The data model already anticipates sync and audit.

Until Supabase is connected, **the CSV export is the only backup** — a weekly export saved to
Drive or WhatsApp-to-self protects against a lost or wiped phone.

## Note on the service worker

The offline service worker registers in a normal browser; it does **not** register inside
Claude's embedded preview pane (that pane blocks worker script fetches). Verify offline mode
in Chrome: build, `npm run preview`, load the page, then turn on airplane mode and reload.
