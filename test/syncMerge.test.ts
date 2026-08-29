// Run with: npm test   (node --experimental-strip-types, no test framework needed)
import assert from 'node:assert/strict'
import { decideMerge, nextWatermark, pendingRows } from '../src/lib/syncMerge.ts'

const row = (id: string, updatedAt: number, syncStatus?: 'pending' | 'synced' | 'failed') => ({
  id,
  updatedAt,
  syncStatus,
})

// A row this device has never seen is always taken.
assert.equal(decideMerge(undefined, row('a', 100)), 'take-remote')

// Newer remote wins over an already-synced local row.
assert.equal(decideMerge(row('a', 100, 'synced'), row('a', 200)), 'take-remote')

// Older remote never clobbers a newer local row.
assert.equal(decideMerge(row('a', 300, 'synced'), row('a', 200)), 'keep-local')

// An unpushed local edit survives a remote row of the same age — the phone in the
// shopkeeper's hand is the one that just typed it.
assert.equal(decideMerge(row('a', 200, 'pending'), row('a', 200)), 'keep-local')

// ...but a genuinely newer edit from the other device still wins.
assert.equal(decideMerge(row('a', 200, 'pending'), row('a', 500)), 'take-remote')

// Equal timestamps on a synced row change nothing (no write amplification).
assert.equal(decideMerge(row('a', 200, 'synced'), row('a', 200)), 'keep-local')

// Push set = anything not confirmed stored, including previously failed pushes.
assert.deepEqual(
  pendingRows([row('a', 1, 'synced'), row('b', 2, 'pending'), row('c', 3, 'failed'), row('d', 4)]).map(
    (r) => r.id,
  ),
  ['b', 'c', 'd'],
)

// Watermark only ever moves forward.
assert.equal(nextWatermark([row('a', 50), row('b', 90)], 70), 90)
assert.equal(nextWatermark([row('a', 10)], 70), 70)
assert.equal(nextWatermark([], 70), 70)

console.log('sync merge rules: 10 assertions passed')
