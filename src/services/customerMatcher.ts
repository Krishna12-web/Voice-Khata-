import { rom, lev } from './amountParser'

export interface Customer {
  id: string
  shop_id: string
  customer_name: string
  phone_number: string | null
  balance: number
  last_entry_at: string | null
}

const HON = /\b(ji|jee|bhai|bhaiya|sahab|sahib|uncle|aunty|didi|sir|madam)\b/g

/** Consonant-skeleton: Sharma, Sarma, शर्मा → same key. */
export const skeleton = (s: string): string =>
  rom(s.toLowerCase())
    .replace(HON, '')
    .replace(/chh|ch/g, 'C')
    .replace(/ph/g, 'f')
    .replace(/[sz]h/g, 's')
    .replace(/kh/g, 'k')
    .replace(/gh/g, 'g')
    .replace(/th/g, 't')
    .replace(/dh/g, 'd')
    .replace(/bh/g, 'b')
    .replace(/[wv]/g, 'b')
    .replace(/[zx]/g, 'j')
    .replace(/c/g, 'k')
    .replace(/[aeiouyh\s]/g, '')
    .replace(/(.)\1/g, '$1')

/** Title-case with ji preservation. */
export const prettyName = (s: string): string =>
  rom(s.toLowerCase())
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w === 'jee' || w === 'ji' ? 'ji' : w[0].toUpperCase() + w.slice(1)))
    .join(' ')

const score = (a: string, b: string): number =>
  a === b ? 1 : 1 - lev(a, b) / Math.max(a.length, b.length)

export function matchCustomer(
  name: string,
  list: Customer[],
): { best: Customer | null; ambiguous: Customer[] } {
  const k = skeleton(name)
  if (!k) return { best: null, ambiguous: [] }

  const exact = list.find((c) => c.customer_name.toLowerCase() === name.toLowerCase())
  if (exact) return { best: exact, ambiguous: [] }

  const ranked = list
    .map((c) => ({ c, s: score(k, skeleton(c.customer_name)) }))
    .filter((x) => x.s >= 0.7)
    .sort((a, b) => b.s - a.s)

  if (!ranked.length) return { best: null, ambiguous: [] }
  if (ranked.length > 1 && ranked[0].s - ranked[1].s < 0.1)
    return { best: null, ambiguous: [ranked[0].c, ranked[1].c] }
  return { best: ranked[0].c, ambiguous: [] }
}
