import { rom, nw, parseAmount, tokens } from './amountParser'
import { prettyName } from './customerMatcher'

export type Kind = 'credit' | 'payment'

export type Cmd =
  | { kind: 'txn'; type: Kind; name: string; amount: number }
  | { kind: 'missingAmount'; type: Kind; name: string }
  | { kind: 'balance'; name: string }
  | { kind: 'top' }
  | { kind: 'reminder'; name: string }
  | { kind: 'undo' }
  | { kind: 'unknown' }

// Words that terminate name extraction
const STOP =
  /^(ko|ne|ka|ki|ke|se|kitna|kitana|kitne|kitane|baki|baaki|udhar|udhaar|saman|samaan|diya|diye|jama|undo|hatao|hata|reminder|sabse|kul|hai|kya|batao|bolo|bhejo|yaad|galat|wapas|rupaye|rupay|rs|whatsapp|message|dila|dilao|likh|likh)$/

// Filler words to skip at the START of a name sequence
const FILL = /^(aaj|abhi|are|arre|suno|mera|mere|ek|haan|ha|please|bhai)$/

export const isYes = (t: string): boolean => {
  const a = t.toLowerCase() + ' ' + rom(t.toLowerCase())
  return (
    /\b(haan|han|ha|yes|sahi|theek|thik|ok|okay|correct|kar do|likh do)\b|हाँ|हां|सही|ठीक|करो|लिख/.test(a) &&
    !isNo(t)
  )
}

export const isNo = (t: string): boolean => {
  const a = t.toLowerCase() + ' ' + rom(t.toLowerCase())
  return /\b(nahi|nahin|no|na|galat|cancel|ruko|mat)\b|नहीं|नही|गलत|रुको|मत/.test(a)
}

export function parseCommand(raw: string): Cmd {
  const text = raw.trim()
  const all = text.toLowerCase() + ' ' + rom(text.toLowerCase())
  const tk = tokens(text)
  const a = parseAmount(tk)
  const used = new Set<number>(a ? a.idx : [])
  const nm: string[] = []

  for (let i = 0; i < tk.length; i++) {
    if (used.has(i)) continue
    const w = nw(tk[i])
    if (STOP.test(w)) break
    if (!nm.length && FILL.test(w)) continue
    nm.push(tk[i])
    if (nm.length >= 3) break
  }

  const name = nm.length ? prettyName(nm.join(' ')) : ''

  // Undo / galat
  if (!a && /galat|undo|hatao|wapas kar|hata do|गलत|वापस कर|हटा|पिछली/.test(all))
    return { kind: 'undo' }

  // Top outstanding
  if (/sabse (zyada|jyada|jada)|सबसे/.test(all))
    return { kind: 'top' }

  // WhatsApp reminder
  if (/reminder|yaad|whatsapp|रिमाइंडर|याद|व्हाट्सएप/.test(all))
    return name ? { kind: 'reminder', name } : { kind: 'unknown' }

  // Payment keywords: "ne ... diye/mila/jama" but not "ko ... udhaar"
  const pay =
    /jama|जमा|chuk|चुक|paid|payment|पेमेंट|\bmil|मिल|aaye|आए|received/.test(all) ||
    (/\bne\b|\bने\b/.test(all) && !/\bko\b|\bको\b/.test(all))

  // Credit keywords
  const cr =
    /udh?aar|उधार|credit|saman|सामान|क्रेडिट|\bko\b|\bको\b/.test(all)

  if (name && (pay || cr) && !/kitn|baaki|baki|कितन|बाकी/.test(all)) {
    const type: Kind = pay ? 'payment' : 'credit'
    return a ? { kind: 'txn', type, name, amount: a.value } : { kind: 'missingAmount', type, name }
  }

  // Balance query
  if (name && /kitn|baaki|baki|balance|hisaab|कितन|बाकी|हिसाब/.test(all))
    return { kind: 'balance', name }

  return { kind: 'unknown' }
}
