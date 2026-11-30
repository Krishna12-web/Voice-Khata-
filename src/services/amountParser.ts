// Devanagari consonant map
const C: Record<string, string> = {
  'क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'n',
  'च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'n',
  'ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n',
  'त':'t','थ':'th','द':'d','ध':'dh','न':'n',
  'प':'p','फ':'f','ब':'b','भ':'bh','म':'m',
  'य':'y','र':'r','ल':'l','व':'v',
  'श':'sh','ष':'sh','स':'s','ह':'h',
}
// Devanagari vowel map
const V: Record<string, string> = {
  'अ':'a','आ':'aa','इ':'i','ई':'ee','उ':'u','ऊ':'oo',
  'ए':'e','ऐ':'ai','ओ':'o','औ':'au',
  'ा':'aa','ि':'i','ी':'ee','ु':'u','ू':'oo','े':'e','ै':'ai','ो':'o','ौ':'au',
}
const M: Record<string, number> = { 'ं': 1, 'ँ': 1, 'ः': 1 }
const DG = '०१२३४५६७८९'

/** Devanagari → Latin, so Hindi script and Hinglish share one code path. */
export const rom = (s: string): string =>
  s
    .replace(/[०-९]/g, (d) => String(DG.indexOf(d)))
    .replace(/\u093c/g, '')
    .replace(/[\u0900-\u097f]+/g, (w: string) => {
      let o = ''
      for (let i = 0; i < w.length; i++) {
        const ch = w[i], n = w[i + 1] ?? ''
        if (C[ch]) {
          o += C[ch]
          if (n !== '\u094d' && !V[n] && i + 1 < w.length && !M[n]) o += 'a'
          if (M[n]) o += 'a'
        } else if (V[ch]) {
          o += V[ch]
        } else if (M[ch]) {
          o += 'n'
        }
      }
      return o
    })

/** Normalised word: romanise + collapse double-letters + strip non-alpha */
export const nw = (w: string): string =>
  rom(w.toLowerCase())
    .replace(/aa/g, 'a')
    .replace(/ee/g, 'i')
    .replace(/oo/g, 'u')
    .replace(/(.)\1/g, '$1')
    .replace(/[^a-z0-9]/g, '')

/** Levenshtein distance */
export const lev = (a: string, b: string): number => {
  let p = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const c = [i]
    for (let j = 1; j <= b.length; j++)
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    p = c
  }
  return p[b.length]
}

/** Tokenise raw speech: split on non-word chars, strip thousands commas. */
export const tokens = (s: string): string[] =>
  s
    .split(/[^0-9A-Za-z.,\u0900-\u097f]+/)
    .filter(Boolean)
    .map((t) => t.replace(/(\d),(?=\d)/g, '$1'))

// ── Hindi number words ──────────────────────────────────────────────────
const HL = (
  'ek do teen char panch chhe saat aath nau das gyarah barah terah chaudah pandrah ' +
  'solah satrah atharah unnis bees ikkis baais teis chaubis pachis chhabbis sattais ' +
  'atthais untis tees ikatis battis tetis chautis paintis chhattis saintis adtis ' +
  'untalis chalis iktalis bayalis tetalis chavalis paitalis chiyalis saintalis adtalis ' +
  'unchas pachas ikyavan bavan tirepan chauvan pachpan chappan sattavan atthavan ' +
  'unsath saath iksath basath tirsath chausath painsath chiyasath sarsath adsath ' +
  'unhattar sattar ikhattar bahattar tihattar chauhattar pichhattar chhihattar ' +
  'satattar athattar unasi assi ikyasi bayasi tirasi chaurasi pachasi chiyasi ' +
  'sattasi atthasi navasi nabbe ikyanave baanave tiranave chauranave panchanave ' +
  'chhiyanave sattanave atthanave ninyanave'
).split(' ')

const NUM: Record<string, number> = {}
HL.forEach((w, i) => { NUM[nw(w)] = i + 1 })
Object.assign(NUM, {
  aik:1, tinn:3, pach:5, che:6, chah:6, cheh:6, sat:7, nou:9, nao:9, dus:10, bis:20, tis:30,
  one:1, two:2, three:3, four:4, five:5, six:6, seven:7, eight:8, nine:9, ten:10,
  eleven:11, twelve:12, fifteen:15, twenty:20, thirty:30, forty:40,
  fifty:50, sixty:60, seventy:70, eighty:80, ninety:90,
})

const UNIT: Record<string, number> = {
  sau:100, so:100, hundred:100,
  hazar:1000, hajar:1000, thousand:1000,
  lakh:100000, lak:100000,
}
const MOD: Record<string, number> = { sawa:.25, sadhe:.5, paune:-.25, poune:-.25 }
const HALF: Record<string, number> = { dhai:2.5, adhai:2.5, dedh:1.5, derh:1.5 }
const KEYS = Object.keys(NUM)

type Cls = ['n' | 'u' | 'm', number] | null

function cls(raw: string): Cls {
  const t = raw.toLowerCase().replace(/[०-९]/g, (d) => String(DG.indexOf(d)))
  if (/^\d+(\.\d+)?$/.test(t)) return ['n', +t]
  const w = nw(t)
  if (!w) return null
  if (UNIT[w] !== undefined) return ['u', UNIT[w]]
  if (MOD[w] !== undefined) return ['m', MOD[w]]
  if (HALF[w] !== undefined) return ['n', HALF[w]]
  if (NUM[w] !== undefined) return ['n', NUM[w]]
  if (w.length >= 5) {
    let best: string | null = null
    for (const k of KEYS) {
      if (k.length >= 4 && lev(w, k) <= 1) {
        if (best && NUM[best] !== NUM[k]) return null
        best = k
      }
    }
    if (best) return ['n', NUM[best]]
  }
  return null
}

interface Run { tot: number; cur: number; mod: number; idx: number[]; seen: boolean; unit: boolean }

/** Parses 450, "chaar sau pachaas", "dhai sau", "sawa sau", "four fifty".
 *  Picks the largest number run. */
export function parseAmount(tk: string[]): { value: number; idx: number[] } | null {
  let best: { value: number; idx: number[] } | null = null
  let run: Run | null = null

  const end = () => {
    if (run && run.seen) {
      const v = Math.round(run.tot + run.cur)
      if (v > 0 && (!best || v > best.value)) best = { value: v, idx: run.idx }
    }
    run = null
  }

  tk.forEach((t, i) => {
    const c = cls(t)
    if (!c) { end(); return }
    if (!run) run = { tot: 0, cur: 0, mod: 0, idx: [], seen: false, unit: false }
    const r: Run = run
    r.idx.push(i)
    if (c[0] === 'm') {
      r.mod = c[1]; r.seen = true
    } else if (c[0] === 'n') {
      // "four fifty" pattern: 4 followed by 50 → 450
      if (r.cur >= 1 && r.cur <= 9 && Number.isInteger(r.cur) && !r.unit && r.mod === 0
          && c[1] >= 20 && c[1] <= 90 && c[1] % 10 === 0) {
        r.cur = r.cur * 100 + c[1]
      } else {
        r.cur += c[1] + r.mod
      }
      r.mod = 0; r.seen = true
    } else {
      if (r.mod) { r.cur += 1 + r.mod; r.mod = 0 }
      if (c[1] === 100) { r.cur = (r.cur || 1) * 100 }
      else { r.tot += (r.cur || 1) * c[1]; r.cur = 0 }
      r.seen = true; r.unit = true
    }
  })
  end()
  return best
}

/** Converts a rupee amount to Hindi words for TTS confirmation. */
export function amountWords(n: number): string {
  const parts: string[] = []
  const l = Math.floor(n / 100000)
  const h = Math.floor((n % 100000) / 1000)
  const s = Math.floor((n % 1000) / 100)
  const r = n % 100
  if (l) parts.push(l + ' lakh')
  if (h) parts.push(h + ' hazaar')
  if (s) parts.push(s + ' sau')
  if (r) parts.push(String(r))
  return parts.join(' ')
}
