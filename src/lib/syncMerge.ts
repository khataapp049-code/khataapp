/**
 * Pure merge rules for sync — no Dexie, no network, so they can be tested on their own.
 *
 * Last write wins on `updatedAt`. A local row that still has unsynced edits is never
 * overwritten by an older remote row: the shopkeeper's phone is the source of truth for
 * anything typed on it until that edit has been pushed.
 */

export interface Syncable {
  id: string
  updatedAt: number
  syncStatus?: 'pending' | 'synced' | 'failed'
}

export type MergeDecision = 'take-remote' | 'keep-local'

export function decideMerge(local: Syncable | undefined, remote: Syncable): MergeDecision {
  if (!local) return 'take-remote'
  if (local.syncStatus === 'pending' && local.updatedAt >= remote.updatedAt) return 'keep-local'
  if (remote.updatedAt > local.updatedAt) return 'take-remote'
  return 'keep-local'
}

/** Rows to send up: anything the device has not confirmed as stored in Postgres. */
export function pendingRows<T extends Syncable>(rows: T[]): T[] {
  return rows.filter((r) => r.syncStatus !== 'synced')
}

/**
 * Pull watermark. We re-request one second of overlap because two devices can write
 * inside the same millisecond, and a duplicate row is harmless while a missed one is not.
 */
export function nextWatermark(rows: Syncable[], previous: number): number {
  return rows.reduce((max, r) => Math.max(max, r.updatedAt), previous)
}

export const PULL_OVERLAP_MS = 1000
