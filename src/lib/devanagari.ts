/**
 * Rough Devanagari → Latin transliteration, used only for *matching* spoken words against
 * customer names and keywords. It does not need to be a correct romanisation — it needs
 * "रमेश" and "Ramesh" to land on the same key.
 */

const CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'kh', ग: 'g', घ: 'gh', ङ: 'n',
  च: 'ch', छ: 'chh', ज: 'j', झ: 'jh', ञ: 'n',
  ट: 't', ठ: 'th', ड: 'd', ढ: 'dh', ण: 'n',
  त: 't', थ: 'th', द: 'd', ध: 'dh', न: 'n',
  प: 'p', फ: 'ph', ब: 'b', भ: 'bh', म: 'm',
  य: 'y', र: 'r', ल: 'l', व: 'v', ळ: 'l',
  श: 'sh', ष: 'sh', स: 's', ह: 'h',
  क़: 'k', ख़: 'kh', ग़: 'g', ज़: 'z', ड़: 'r', ढ़: 'rh', फ़: 'f',
}

const VOWELS: Record<string, string> = {
  अ: 'a', आ: 'aa', इ: 'i', ई: 'ee', उ: 'u', ऊ: 'oo',
  ऋ: 'ri', ए: 'e', ऐ: 'ai', ओ: 'o', औ: 'au', ऑ: 'o',
}

const MATRAS: Record<string, string> = {
  'ा': 'aa', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ॉ': 'o',
}

const HALANT = '्'
const NASALS = new Set(['ं', 'ँ']) // anusvara, chandrabindu
const DROP = new Set(['ः', '़', '‍', '‌']) // visarga, nukta, ZW joiners

export const DEVANAGARI_DIGITS = '०१२३४५६७८९'

export function normalizeDigits(text: string): string {
  return text.replace(/[०-९]/g, (d) => String(DEVANAGARI_DIGITS.indexOf(d)))
}

export function latinize(text: string): string {
  let out = ''
  const chars = [...normalizeDigits(text)]
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (DROP.has(ch)) continue
    if (NASALS.has(ch)) {
      out += 'n'
      continue
    }
    if (ch === HALANT) continue
    if (CONSONANTS[ch]) {
      out += CONSONANTS[ch]
      const next = chars[i + 1]
      // A bare consonant carries an inherent "a" unless a matra or halant follows.
      if (next && (MATRAS[next] || next === HALANT)) continue
      out += 'a'
      continue
    }
    if (MATRAS[ch]) {
      out += MATRAS[ch]
      continue
    }
    if (VOWELS[ch]) {
      out += VOWELS[ch]
      continue
    }
    out += ch
  }
  return out
}

/**
 * Collapses the spelling differences that separate "Ramesh", "रमेश" and "ramaysh":
 * long/short vowels, doubled letters, and a trailing inherent "a".
 */
export function fuzzyKey(text: string): string {
  let s = latinize(text).toLowerCase()
  s = s.replace(/[^a-z0-9]/g, '')
  s = s
    .replace(/aa+/g, 'a')
    .replace(/ee+/g, 'i')
    .replace(/ii+/g, 'i')
    .replace(/oo+/g, 'u')
    .replace(/uu+/g, 'u')
    .replace(/ai/g, 'e')
    .replace(/au/g, 'o')
    .replace(/v/g, 'w')
    .replace(/z/g, 'j')
    .replace(/(.)\1+/g, '$1')
  s = s.replace(/a$/, '')
  return s
}

export function editDistance(a: string, b: string): number {
  if (a === b) return 0
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let last = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(
        prev[j] + 1,
        prev[j - 1] + 1,
        last + (a[i - 1] === b[j - 1] ? 0 : 1),
      )
      last = tmp
    }
  }
  return prev[b.length]
}

/** Same word, allowing for one slip in short words and two in longer ones. */
export function looseMatch(a: string, b: string): boolean {
  const x = fuzzyKey(a)
  const y = fuzzyKey(b)
  if (!x || !y) return false
  if (x === y) return true
  if (x.length >= 4 && y.length >= 4 && (x.includes(y) || y.includes(x))) return true
  const tolerance = Math.min(x.length, y.length) <= 4 ? 1 : 2
  return editDistance(x, y) <= tolerance
}
