// Run with: npm test
import assert from 'node:assert/strict'
import { parseVoice, type VoiceContext } from '../src/lib/voiceParse.ts'
import { fuzzyKey, latinize } from '../src/lib/devanagari.ts'

const ctx: VoiceContext = {
  today: '2026-08-28',
  customers: [
    { id: 'c1', name: 'Ramesh Kumar' },
    { id: 'c2', name: 'Mohan' },
    { id: 'c3', name: 'Suresh Patel' },
  ],
  accounts: [
    { id: 'a-cash', name: 'Cash', type: 'cash' },
    { id: 'a-sbi', name: 'SBI', type: 'bank' },
    { id: 'a-hdfc', name: 'HDFC', type: 'bank' },
    { id: 'a-ppe', name: 'PhonePe', type: 'upi' },
  ],
}

const parse = (s: string) => parseVoice(s, ctx)

// ---------- transliteration ----------
assert.equal(fuzzyKey('रमेश'), fuzzyKey('Ramesh'))
assert.equal(fuzzyKey('पंद्रह'), fuzzyKey('pandrah'))
assert.equal(fuzzyKey('हजार'), fuzzyKey('hazaar'))
assert.ok(latinize('मोहन').startsWith('moh'))

// ---------- D. voice transaction entry (the addendum's own examples) ----------
{
  const i = parse('Ramesh ne do hazaar cash diye')
  assert.equal(i.kind, 'add_payment')
  assert.equal(i.customerId, 'c1')
  assert.equal(i.amount, 2000)
  assert.equal(i.mode, 'cash')
}
{
  const i = parse('Ramesh ne teen hazaar HDFC mein transfer kiye')
  assert.equal(i.kind, 'add_payment')
  assert.equal(i.amount, 3000)
  assert.equal(i.accountId, 'a-hdfc')
  assert.equal(i.mode, 'bank')
}
{
  const i = parse('Ramesh ne pandrah hazaar ka cooler liya')
  assert.equal(i.kind, 'add_purchase')
  assert.equal(i.amount, 15000)
  assert.equal(i.description, 'cooler')
}

// ---------- F. Hindi, Hinglish, English, both number systems ----------
{
  const i = parse('रमेश ने दो हजार नकद दिए')
  assert.equal(i.kind, 'add_payment')
  assert.equal(i.customerId, 'c1')
  assert.equal(i.amount, 2000)
  assert.equal(i.mode, 'cash')
}
{
  const i = parse('Mohan ne 2000 rupaye diye')
  assert.equal(i.kind, 'add_payment')
  assert.equal(i.customerId, 'c2')
  assert.equal(i.amount, 2000)
}
assert.equal(parse('Mohan ne dhai hazaar diye').amount, 2500)
assert.equal(parse('Mohan ne sadhe teen hazaar diye').amount, 3500)
assert.equal(parse('Mohan ne do hazaar paanch sau diye').amount, 2500)
assert.equal(parse('Mohan ne do lakh diye').amount, 200000)
assert.equal(parse('मोहन ने ढाई हजार दिए').amount, 2500)
assert.equal(parse('Mohan ne pachas hazaar ka fridge liya').amount, 50000)
{
  const i = parse('Mohan ne paanch hazaar PhonePe par diye')
  assert.equal(i.kind, 'add_payment')
  assert.equal(i.accountId, 'a-ppe')
  assert.equal(i.mode, 'upi') // the account itself implies UPI
}

// ---------- C. voice search ----------
{
  const i = parse('Ramesh ka khata kholo')
  assert.equal(i.kind, 'open_customer')
  assert.equal(i.customerId, 'c1')
}
{
  const i = parse('Ramesh ke transaction dikhao')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.customer_id, 'c1')
  assert.equal(i.query.date_from, undefined)
}
{
  const i = parse('28 August ke saare transaction dikhao')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.date_from, '2026-08-28')
  assert.equal(i.query.date_to, '2026-08-28')
  assert.equal(i.query.customer_id, undefined)
}
{
  const i = parse('28 August ko Ramesh ne kya diya?')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.customer_id, 'c1')
  assert.equal(i.query.date_from, '2026-08-28')
  assert.equal(i.query.transaction_type, 'payment')
}
{
  const i = parse('aaj ke saare payment dikhao')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.date_from, '2026-08-28')
  assert.equal(i.query.transaction_type, 'payment')
}
{
  const i = parse('kal ki kharid dikhao')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.date_from, '2026-08-27') // "kal" = yesterday; future is not allowed
}
{
  const i = parse('HDFC ke payment dikhao')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.payment_account_id, 'a-hdfc')
  assert.equal(i.query.transaction_type, 'payment')
}
{
  const i = parse('cash ke transaction dikhao')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.payment_method, 'cash')
}
{
  // A date spoken without a year is the most recent one, never in the future.
  const i = parse('30 December ke transaction dikhao')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.date_from, '2025-12-30')
}
{
  const i = parse('इस महीने के लेनदेन दिखाओ')
  assert.equal(i.kind, 'search')
  assert.equal(i.query.date_from, '2026-08-01')
}

// ---------- refusals: never guess about money ----------
assert.equal(parse('do hazaar cash diye').reason, 'no_customer')
assert.equal(parse('Ramesh ne diye').reason, 'no_amount')
assert.equal(parse('namaste kaise ho').reason, 'not_understood')
assert.equal(parse('').reason, 'not_understood')

// Recognisers mangle names, so one letter of slack is deliberate: "Rakesh" resolves to
// Ramesh, and the confirmation card shows the resolved name before anything is saved.
{
  const i = parse('Rakesh ne do hazaar diye')
  assert.equal(i.kind, 'add_payment')
  assert.equal(i.customerName, 'Ramesh Kumar')
}
// A name that belongs to nobody is refused rather than guessed at.
assert.equal(parse('Jitendra ne do hazaar diye').reason, 'no_customer')

// Purchase vs payment must never be decided by fuzziness: liya/diya differ by one letter.
assert.equal(parse('Mohan ne do hazaar ka cooler liya').kind, 'add_purchase')
assert.equal(parse('Mohan ne do hazaar diya').kind, 'add_payment')

console.log('voice parser: all assertions passed')
