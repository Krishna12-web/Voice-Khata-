import { useCallback, useEffect, useRef, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  AlertCircle,
  ChevronLeft,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  Mail,
  MessageCircle,
  Mic,
  Search,
  ShieldCheck,
  Square,
  Store,
} from 'lucide-react'
import { supabase } from './services/supabase'
import { listen, sttSupported } from './services/speechRecognition'
import { cancelSpeech, speak } from './services/speechSynthesis'
import { amountWords, parseAmount, tokens } from './services/amountParser'
import { matchCustomer } from './services/customerMatcher'
import type { Customer } from './services/customerMatcher'
import { isNo, isYes, parseCommand } from './services/voiceParser'
import {
  addCustomer,
  addEntry,
  clearShop,
  entriesFor,
  getShop,
  lastEntry,
  loadCustomers,
  setPhone,
  voidEntry,
} from './services/ledgerService'
import type { Entry, Kind } from './services/ledgerService'
import { whatsappLink } from './services/whatsappService'

// ── Formatting helpers ───────────────────────────────────────────────────────
const inr = (n: number): string => '₹' + n.toLocaleString('en-IN')
const rp = (n: number): string => n.toLocaleString('en-IN') + ' rupaye'
const when = (s: string): string =>
  new Date(s).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })

// ── Tailwind shorthand ───────────────────────────────────────────────────────
const btn = 'h-12 px-4 rounded border border-navy text-navy font-semibold text-base'
const btnP = 'h-12 px-4 rounded bg-navy text-white font-semibold text-base'

// ── Pending-state discriminated union ────────────────────────────────────────
type Pending = { prompt: string; failed?: boolean } & (
  | { kind: 'txn'; id: string; c: Customer; type: Kind; amount: number }
  | { kind: 'big'; c: Customer; type: Kind; amount: number }
  | { kind: 'newcust'; name: string; type: Kind; amount: number }
  | { kind: 'pick'; options: Customer[]; next: (c: Customer) => void }
  | { kind: 'amount'; type: Kind; name: string }
  | { kind: 'undo'; e: Entry }
  | { kind: 'askphone'; c: Customer }
  | { kind: 'phone'; c: Customer; phone: string }
)

// ════════════════════════════════════════════════════════════════════════════
//  Root — decides Auth vs Home
// ════════════════════════════════════════════════════════════════════════════
export default function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      clearShop()
      setSession(s)
    })
    return () => data.subscription.unsubscribe()
  }, [])

  if (!ready)
    return (
      <div className="flex items-center justify-center min-h-screen">
        <p className="text-lg text-slate-600">Load ho raha hai…</p>
      </div>
    )

  return session ? <Home key={session.user.id} /> : <AuthScreen />
}

// ════════════════════════════════════════════════════════════════════════════
//  Auth screen (login / sign-up)
// ════════════════════════════════════════════════════════════════════════════
function AuthScreen() {
  const [mode, setMode] = useState<'in' | 'up'>('in')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [shop, setShop] = useState('')
  const [msg, setMsg] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)

  const switchMode = (next: 'in' | 'up') => {
    setMode(next)
    setMsg('')
    setInfo('')
  }

  const go = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy || !email.trim() || pw.length < 6) return
    setBusy(true)
    setMsg('')
    setInfo('')
    try {
      const r =
        mode === 'in'
          ? await supabase.auth.signInWithPassword({ email: email.trim(), password: pw })
          : await supabase.auth.signUp({
              email: email.trim(),
              password: pw,
              options: { data: { shop_name: shop.trim() } },
            })
      if (r.error) {
        if (r.error.message === 'Failed to fetch') {
          setMsg(
            'Server se connect nahi ho paya. Internet aur .env mein Supabase URL/key check karein.',
          )
        } else {
          setMsg(r.error.message)
        }
      } else if (mode === 'up' && !r.data.session) {
        setInfo('Email par confirmation link bheja gaya hai. Kholein aur login karein.')
      }
    } catch {
      setMsg('Server se connect nahi ho paya. Internet aur .env settings check karein.')
    } finally {
      setBusy(false)
    }
  }

  const inp =
    'w-full h-12 pl-11 pr-4 border-2 border-slate-300 rounded-lg text-base text-slate-900 bg-white focus:border-navy focus:outline-none'

  return (
    <div className="min-h-screen bg-white flex flex-col justify-center px-4 py-8">
      <main className="mx-auto w-full max-w-md">
        {/* Brand header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-16 h-16 rounded-2xl bg-navy text-white flex items-center justify-center mb-3">
            <Mic size={32} />
          </div>
          <h1 className="text-3xl font-bold text-navy tracking-tight">Voice Khata</h1>
          <p className="mt-1 text-base text-slate-700">
            Aap boliye, hisaab sambhalega.
          </p>
        </div>

        {/* Auth card */}
        <div className="border-2 border-navy rounded-2xl p-6 bg-white">
          {/* Segmented mode tabs */}
          <div className="grid grid-cols-2 gap-2 p-1 border border-slate-300 rounded-xl bg-slate-50 mb-5">
            <button
              type="button"
              onClick={() => switchMode('in')}
              className={
                'h-11 rounded-lg text-base font-semibold ' +
                (mode === 'in' ? 'bg-navy text-white' : 'text-navy')
              }
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => switchMode('up')}
              className={
                'h-11 rounded-lg text-base font-semibold ' +
                (mode === 'up' ? 'bg-navy text-white' : 'text-navy')
              }
            >
              Naya Account
            </button>
          </div>

          <form onSubmit={go} className="space-y-4">
            {mode === 'up' && (
              <div>
                <label className="block text-base font-semibold text-slate-800 mb-1.5">
                  Dukaan ka naam
                </label>
                <div className="relative">
                  <Store
                    size={20}
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
                  />
                  <input
                    className={inp}
                    placeholder="Jaise: Sharma Kirana Store"
                    value={shop}
                    onChange={(e) => setShop(e.target.value)}
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-base font-semibold text-slate-800 mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail
                  size={20}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
                />
                <input
                  className={inp}
                  type="email"
                  placeholder="aapka@email.com"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
            </div>

            <div>
              <label className="block text-base font-semibold text-slate-800 mb-1.5">
                Password
              </label>
              <div className="relative">
                <Lock
                  size={20}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500"
                />
                <input
                  className={inp + ' pr-12'}
                  type={showPw ? 'text' : 'password'}
                  placeholder="Kam se kam 6 akshar"
                  autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
                  value={pw}
                  onChange={(e) => setPw(e.target.value)}
                  required
                />
                <button
                  type="button"
                  aria-label={showPw ? 'Password chupayein' : 'Password dikhayein'}
                  onClick={() => setShowPw(!showPw)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-slate-600"
                >
                  {showPw ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            {msg && (
              <div
                className="flex items-start gap-2.5 p-3 border-2 border-red-700 bg-red-50 text-red-800 rounded-lg text-base"
                role="alert"
              >
                <AlertCircle size={20} className="shrink-0 mt-0.5" />
                <span>{msg}</span>
              </div>
            )}

            {info && (
              <div
                className="flex items-start gap-2.5 p-3 border-2 border-navy bg-slate-50 text-navy rounded-lg text-base"
                role="status"
              >
                <ShieldCheck size={20} className="shrink-0 mt-0.5" />
                <span>{info}</span>
              </div>
            )}

            <button
              type="submit"
              className="w-full h-14 rounded-xl bg-navy text-white text-lg font-bold disabled:opacity-50"
              disabled={busy || !email.trim() || pw.length < 6}
            >
              {busy
                ? 'Rukiye…'
                : mode === 'in'
                  ? 'Dukaan Kholein'
                  : 'Account Banayein'}
            </button>
          </form>
        </div>

        {/* Simple trust footer */}
        <div className="mt-5 flex items-center justify-center gap-2 text-base text-slate-700">
          <ShieldCheck size={20} className="text-navy shrink-0" />
          <span>Aapka udhaar hisaab 100% surakshit hai</span>
        </div>
      </main>
    </div>
  )
}

// ════════════════════════════════════════════════════════════════════════════
//  Home — main app shell
// ════════════════════════════════════════════════════════════════════════════
function Home() {
  // ── data state ───────────────────────────────────────────────────────────
  const [shopName, setShopName] = useState('')
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState('')

  // ── UI state ─────────────────────────────────────────────────────────────
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [entries, setEntries] = useState<Entry[]>([])
  const [filter, setFilter] = useState<'' | Kind>('')
  const [phoneInput, setPhoneInput] = useState('')

  // ── voice state ───────────────────────────────────────────────────────────
  const [transcript, setTranscript] = useState('')
  const [reply, setReply] = useState('')
  const [listening, setListening] = useState(false)
  const [pending, setPending] = useState<Pending | null>(null)
  const [busy, setBusy] = useState(false)
  const [waLink, setWaLink] = useState('')

  // ── manual fallback ───────────────────────────────────────────────────────
  const [manualOpen, setManualOpen] = useState(false)
  const [manualCustId, setManualCustId] = useState('')
  const [manualType, setManualType] = useState<Kind>('credit')
  const [manualDigits, setManualDigits] = useState('')

  // ── refs (avoid stale closures) ───────────────────────────────────────────
  const pendingRef = useRef<Pending | null>(null)
  const customersRef = useRef<Customer[]>([])
  const failsRef = useRef(0)
  const stopRef = useRef<(() => void) | null>(null)
  const handleTextRef = useRef<(t: string) => void>(() => {})
  const shopNameRef = useRef('')

  // ── data loading ──────────────────────────────────────────────────────────
  const refresh = useCallback(async (): Promise<Customer[]> => {
    try {
      const c = await loadCustomers()
      setCustomers(c)
      customersRef.current = c
      setErr('')
      return c
    } catch {
      setErr('Data load nahi hua. Internet check karein.')
      return customersRef.current
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    getShop()
      .then((s) => { setShopName(s.shop_name); shopNameRef.current = s.shop_name })
      .catch(() => setErr('Dukaan load nahi hui.'))
    refresh()
  }, [refresh])

  useEffect(() => {
    if (selectedId) {
      entriesFor(selectedId)
        .then(setEntries)
        .catch(() => setErr('History load nahi hui.'))
    }
  }, [selectedId, customers])

  // ── pending helpers ────────────────────────────────────────────────────────
  const setPend = (p: Pending | null) => { pendingRef.current = p; setPending(p) }

  function say(text: string): Promise<void> {
    setReply(text)
    return speak(text)
  }

  function ask(p: Pending) {
    setPend(p)
    say(p.prompt).then(() => {
      if (pendingRef.current === p && !p.failed) startListening()
    })
  }

  // ── transaction helpers ────────────────────────────────────────────────────
  function txnPrompt(c: Customer, t: Kind, a: number): string {
    return t === 'credit'
      ? `${c.customer_name}, ${rp(a)} udhaar, sahi hai?`
      : `${c.customer_name} se ${rp(a)} mile, sahi hai?`
  }

  function confirmTxn(c: Customer, type: Kind, amount: number) {
    if (amount > 10000)
      return ask({
        kind: 'big',
        c,
        type,
        amount,
        prompt: `${amountWords(amount)} rupaye. Itni badi rakam hai, pakka sahi hai?`,
      })
    ask({ kind: 'txn', id: crypto.randomUUID(), c, type, amount, prompt: txnPrompt(c, type, amount) })
  }

  function pickAsk(options: Customer[], next: (c: Customer) => void) {
    ask({ kind: 'pick', options, next, prompt: options.map((c) => c.customer_name).join(' ya ') + '?' })
  }

  function startTxn(type: Kind, name: string, amount: number) {
    const m = matchCustomer(name, customersRef.current)
    if (m.ambiguous.length) return pickAsk(m.ambiguous, (c) => confirmTxn(c, type, amount))
    if (m.best) return confirmTxn(m.best, type, amount)
    ask({ kind: 'newcust', name, type, amount, prompt: `Naya customer hai? ${name} ko jodun?` })
  }

  function withCust(name: string, next: (c: Customer) => void) {
    const m = matchCustomer(name, customersRef.current)
    if (m.ambiguous.length) return pickAsk(m.ambiguous, next)
    if (!m.best) return say(`${name} naam ka koi customer nahi mila.`)
    next(m.best)
  }

  function remind(c: Customer) {
    if (!c.phone_number)
      return ask({ kind: 'askphone', c, prompt: `${c.customer_name} ka phone number boliye.` })
    setWaLink(whatsappLink(c, shopNameRef.current))
    say(`${c.customer_name} ka reminder taiyar hai. WhatsApp kholne ke liye neeche button dabayein.`)
  }

  function askUndo(e: Entry) {
    const n =
      e.customers?.customer_name ||
      customersRef.current.find((x) => x.id === e.customer_id)?.customer_name ||
      ''
    ask({
      kind: 'undo',
      e: { ...e, customers: { customer_name: n } },
      prompt: `${n} ki ${rp(e.amount)} ${e.transaction_type === 'credit' ? 'udhaar' : 'jama'} wali entry hatani hai, sahi hai?`,
    })
  }

  // ── voice command dispatcher ───────────────────────────────────────────────
  function handleText(text: string) {
    failsRef.current = 0
    setTranscript(text)
    const p = pendingRef.current

    if (p) {
      if (p.kind === 'askphone') {
        const digits = text.replace(/\D/g, '')
        if (digits.length === 10)
          return ask({
            kind: 'phone',
            c: p.c,
            phone: digits,
            prompt: `Number ${digits.split('').join(' ')} hai, sahi hai?`,
          })
        return say('10 ank ka number dobara boliye.')
      }
      if (p.kind === 'amount') {
        const a = parseAmount(tokens(text))
        if (a) { setPend(null); return startTxn(p.type, p.name, a.value) }
        return say('Rupaye kitne? Sirf amount boliye.')
      }
      if (p.kind === 'pick') {
        const m = matchCustomer(text, p.options)
        if (m.best) { setPend(null); return p.next(m.best) }
        return say(p.prompt)
      }
      if (isYes(text)) return confirm(p)
      if (isNo(text)) return cancelPending()
      return say('Haan ya nahi boliye.')
    }

    const cmd = parseCommand(text)
    switch (cmd.kind) {
      case 'txn': return startTxn(cmd.type, cmd.name, cmd.amount)
      case 'missingAmount':
        return ask({ kind: 'amount', type: cmd.type, name: cmd.name, prompt: 'Rupaye kitne? Sirf amount boliye.' })
      case 'balance':
        return withCust(cmd.name, (x) => {
          setSelectedId(x.id)
          say(
            x.balance > 0
              ? `${x.customer_name} ka kul baaki ${rp(x.balance)}.`
              : `${x.customer_name} ka koi baaki nahi hai.`,
          )
        })
      case 'top': {
        const top = [...customersRef.current]
          .filter((x) => x.balance > 0)
          .sort((a, b) => b.balance - a.balance)
          .slice(0, 3)
        return say(
          top.length
            ? 'Sabse zyada baaki: ' + top.map((x) => `${x.customer_name} ${rp(x.balance)}`).join(', ') + '.'
            : 'Abhi kisi ka udhaar baaki nahi hai.',
        )
      }
      case 'reminder': return withCust(cmd.name, remind)
      case 'undo':
        return lastEntry()
          .then((e) => { if (!e) return say('Hatane ke liye koi entry nahi hai.'); askUndo(e) })
          .catch(() => say('Network mein dikkat hai. Dobara try karein.'))
      default:
        return say(
          'Samajh nahi aaya. Naam aur rakam ke saath boliye, jaise: Sharma ji ko 450 rupaye udhaar diya.',
        )
    }
  }

  handleTextRef.current = handleText

  // ── confirm / cancel ──────────────────────────────────────────────────────
  function cancelPending() { setPend(null); say('Theek hai, nahi likha.') }

  const getBalance = (cs: Customer[], id: string) => cs.find((x) => x.id === id)?.balance ?? 0

  async function run(p: Pending, fn: () => Promise<string | void>) {
    setBusy(true)
    try {
      const m = await fn()
      setPend(null)
      if (m) say(m)
    } catch {
      const f = { ...p, failed: true } as Pending
      setPend(f)
      say('Network mein dikkat hai. Ye abhi save nahi hua. Dobara try karein.')
    } finally {
      setBusy(false)
    }
  }

  function confirm(p: Pending) {
    if (busy) return
    switch (p.kind) {
      case 'newcust':
        return run(p, async () => {
          const nc = await addCustomer(p.name)
          await refresh()
          setTimeout(() => confirmTxn(nc, p.type, p.amount), 0)
        })
      case 'big':
        setPend(null)
        return confirmTxn(p.c, p.type, p.amount)
      case 'pick':
        return
      case 'txn':
        return run(p, async () => {
          await addEntry({ id: p.id, customer_id: p.c.id, type: p.type, amount: p.amount })
          const c2 = await refresh()
          return `${p.type === 'credit' ? 'Likh diya' : 'Jama kar liya'}. ${p.c.customer_name} ka kul baaki ${rp(getBalance(c2, p.c.id))}.`
        })
      case 'undo':
        return run(p, async () => {
          await voidEntry(p.e.id)
          const c2 = await refresh()
          return `Hata diya. ${p.e.customers?.customer_name || ''} ka kul baaki ${rp(getBalance(c2, p.e.customer_id))}.`
        })
      case 'phone':
        return run(p, async () => {
          await setPhone(p.c.id, p.phone)
          const c2 = await refresh()
          const updated = c2.find((x) => x.id === p.c.id)
          if (updated) setWaLink(whatsappLink(updated, shopNameRef.current))
          return 'Number save ho gaya. WhatsApp kholne ke liye neeche button dabayein.'
        })
      default:
        return
    }
  }

  // ── microphone ────────────────────────────────────────────────────────────
  function startListening() {
    if (listening) { stopRef.current?.(); return }
    if (!sttSupported()) {
      setManualOpen(true)
      say('Is browser mein voice nahi chalega. Neeche number pad se darj karein.')
      return
    }
    cancelSpeech()
    setListening(true)
    setTranscript('')
    setWaLink('')
    const lang = failsRef.current % 2 === 0 ? 'hi-IN' : 'en-IN'
    stopRef.current = listen(lang, {
      onInterim: setTranscript,
      onFinal: (t) => handleTextRef.current(t),
      onEnd: () => setListening(false),
      onError: (e) => {
        failsRef.current++
        if (e === 'not-allowed' || e === 'service-not-allowed') {
          setManualOpen(true)
          say('Mic ki permission band hai. Browser mein mic allow karein.')
          return
        }
        say('Awaaz saaf nahi aayi, dobara boliye.')
        if (failsRef.current >= 2) setManualOpen(true)
      },
    })
  }

  // ── manual fallback ────────────────────────────────────────────────────────
  function manualSubmit() {
    const a = parseInt(manualDigits, 10)
    if (!(a > 0)) return
    const c = customers.find((x) => x.id === manualCustId)
    setManualDigits('')
    if (c) confirmTxn(c, manualType, a)
    else say('Pehle customer chunein.')
  }

  async function savePhoneManual(c: Customer) {
    if (!/^\d{10}$/.test(phoneInput)) { setErr('10 ank ka number daalein.'); return }
    try {
      await setPhone(c.id, phoneInput)
      await refresh()
      setErr('')
    } catch {
      setErr('Number save nahi hua.')
    }
  }

  // ── computed ───────────────────────────────────────────────────────────────
  const sorted = [...customers].sort(
    (a, b) => b.balance - a.balance || a.customer_name.localeCompare(b.customer_name),
  )
  const list = sorted.filter((c) =>
    c.customer_name.toLowerCase().includes(query.toLowerCase()),
  )
  const totalOutstanding = customers.reduce((t, c) => t + Math.max(0, c.balance), 0)
  const currentCustomer = customers.find((c) => c.id === selectedId)

  // ── render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-white text-slate-900">
      <div className="mx-auto max-w-xl px-4 pb-48">

        {/* ── Header ── */}
        <header className="flex items-center justify-between py-4 border-b-2 border-navy">
          <div>
            <p className="text-xl font-bold text-navy">🎙️ Voice Khata</p>
            <p className="text-sm text-slate-600">{shopName}</p>
          </div>
          <button
            className={btn + ' flex items-center gap-2'}
            onClick={() => supabase.auth.signOut()}
          >
            <LogOut size={18} /> Logout
          </button>
        </header>

        {/* ── Error banner ── */}
        {err && (
          <p className="mt-3 p-3 border border-red-700 text-red-700 rounded" role="alert">
            {err}
          </p>
        )}

        {/* ── Customer detail view ── */}
        {currentCustomer ? (
          <section className="mt-4">
            <button
              className="flex items-center gap-1 text-navy font-semibold h-11"
              onClick={() => { setSelectedId(null); setFilter(''); setPhoneInput('') }}
            >
              <ChevronLeft size={20} /> Wapas
            </button>

            <h2 className="text-2xl font-bold text-navy">{currentCustomer.customer_name}</h2>
            <p className="text-3xl font-bold mt-1">
              {inr(currentCustomer.balance)}{' '}
              <span className="text-base font-normal text-slate-600">baaki</span>
            </p>

            {/* Phone input */}
            <div className="flex gap-2 mt-3">
              <input
                className="flex-1 h-12 px-3 border border-slate-400 rounded text-base"
                inputMode="numeric"
                placeholder={
                  currentCustomer.phone_number
                    ? `Number: ${currentCustomer.phone_number}`
                    : 'WhatsApp number (10 ank)'
                }
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value.replace(/\D/g, '').slice(0, 10))}
              />
              <button className={btn} onClick={() => savePhoneManual(currentCustomer)}>
                Save
              </button>
            </div>

            {/* WhatsApp reminder button */}
            {currentCustomer.phone_number && currentCustomer.balance > 0 && (
              <a
                className={btnP + ' mt-3 flex items-center justify-center gap-2'}
                target="_blank"
                rel="noopener noreferrer"
                href={whatsappLink(currentCustomer, shopName)}
              >
                <MessageCircle size={20} /> WhatsApp reminder
              </a>
            )}

            {/* Transaction filter tabs */}
            <div className="flex gap-2 mt-5">
              {([['', 'Sabhi'], ['credit', 'Udhaar'], ['payment', 'Jama']] as const).map(
                ([k, l]) => (
                  <button
                    key={k}
                    className={(filter === k ? btnP : btn) + ' flex-1'}
                    onClick={() => setFilter(k)}
                  >
                    {l}
                  </button>
                ),
              )}
            </div>

            {/* Transaction list */}
            <ul className="mt-2">
              {entries
                .filter((e) => !filter || e.transaction_type === filter)
                .map((e) => (
                  <li
                    key={e.id}
                    className="flex items-center justify-between gap-2 py-3 border-b border-slate-200"
                  >
                    <div className={e.voided_at ? 'line-through text-slate-500' : ''}>
                      <p className="font-semibold">
                        {e.transaction_type === 'credit' ? '↑ Udhaar' : '↓ Jama'}{' '}
                        {inr(e.amount)}
                      </p>
                      <p className="text-sm text-slate-600">
                        {when(e.created_at)}
                        {e.voided_at ? ' (hata diya)' : ''}
                      </p>
                    </div>
                    {!e.voided_at && (
                      <button className={btn + ' h-10 text-sm'} onClick={() => askUndo(e)}>
                        Hatao
                      </button>
                    )}
                  </li>
                ))}
              {!entries.length && (
                <li className="py-4 text-slate-600">Abhi koi entry nahi hai.</li>
              )}
            </ul>
          </section>
        ) : (
          /* ── Customer list view ── */
          <section>
            {/* Outstanding total */}
            <div className="mt-4 p-4 border-2 border-navy rounded">
              <p className="text-slate-600 text-sm">Kul baaki</p>
              <p className="text-4xl font-bold text-navy">{inr(totalOutstanding)}</p>
            </div>

            {/* Search */}
            <div className="relative mt-4">
              <Search className="absolute left-3 top-3.5 text-slate-500" size={20} />
              <input
                className="w-full h-12 pl-10 pr-3 border border-slate-400 rounded text-base"
                placeholder="Customer dhundhein"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>

            {/* Customer list */}
            <ul className="mt-2">
              {loading ? (
                <li className="py-6 text-slate-600">Load ho raha hai…</li>
              ) : (
                list.map((c) => (
                  <li key={c.id}>
                    <button
                      className="w-full flex items-center justify-between py-4 border-b border-slate-200 text-left"
                      onClick={() => { setSelectedId(c.id); setPhoneInput('') }}
                    >
                      <span>
                        <span className="block text-lg font-semibold">{c.customer_name}</span>
                        <span className="block text-sm text-slate-600">
                          {c.last_entry_at ? when(c.last_entry_at) : 'Koi entry nahi'}
                        </span>
                      </span>
                      <span
                        className={'text-xl font-bold ' + (c.balance > 0 ? 'text-red-700' : 'text-navy')}
                      >
                        {inr(c.balance)}
                      </span>
                    </button>
                  </li>
                ))
              )}
              {!loading && !customers.length && (
                <li className="py-10 text-center text-lg text-slate-700">
                  Abhi koi udhaar nahi hai
                </li>
              )}
            </ul>
          </section>
        )}

        {/* ── Voice feedback area ── */}
        <section className="mt-6" aria-live="polite">
          {transcript && (
            <p className="text-slate-600 text-base">
              <span className="font-semibold text-slate-700">Suna:</span> {transcript}
            </p>
          )}
          {reply && (
            <p className="mt-2 text-2xl font-semibold text-navy leading-snug">{reply}</p>
          )}

          {/* Confirmation panel */}
          {pending && (
            <div className="mt-4 p-4 border-2 border-navy rounded">
              <p className="text-lg font-semibold">{pending.prompt}</p>
              <div className="flex flex-wrap gap-3 mt-3">
                {pending.kind === 'pick' ? (
                  pending.options.map((o) => (
                    <button
                      key={o.id}
                      className={btnP}
                      onClick={() => { const p = pending; setPend(null); p.next(o) }}
                    >
                      {o.customer_name}
                    </button>
                  ))
                ) : pending.kind === 'askphone' || pending.kind === 'amount' ? null : (
                  <button
                    className={btnP}
                    disabled={busy}
                    onClick={() => confirm(pending)}
                  >
                    {pending.failed ? 'Dobara try karein' : 'Haan ✓'}
                  </button>
                )}
                <button className={btn} onClick={cancelPending}>
                  Nahi ✗
                </button>
              </div>
            </div>
          )}

          {/* WhatsApp link */}
          {waLink && (
            <a
              className={btnP + ' mt-4 flex items-center justify-center gap-2'}
              target="_blank"
              rel="noopener noreferrer"
              href={waLink}
            >
              <MessageCircle size={20} /> WhatsApp kholein
            </a>
          )}
        </section>

        {/* ── Manual fallback number pad ── */}
        {manualOpen && (
          <section className="mt-6 p-4 border border-slate-400 rounded">
            <div className="flex justify-between items-center">
              <p className="font-semibold">Haath se darj karein</p>
              <button className="text-navy underline" onClick={() => setManualOpen(false)}>
                Band karein
              </button>
            </div>

            <select
              className="w-full h-12 mt-3 px-2 border border-slate-400 rounded text-base"
              value={manualCustId}
              onChange={(e) => setManualCustId(e.target.value)}
            >
              <option value="">Customer chunein</option>
              {sorted.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.customer_name}
                </option>
              ))}
            </select>

            <div className="flex gap-2 mt-3">
              {(['credit', 'payment'] as const).map((k) => (
                <button
                  key={k}
                  className={(manualType === k ? btnP : btn) + ' flex-1'}
                  onClick={() => setManualType(k)}
                >
                  {k === 'credit' ? 'Udhaar diya' : 'Paisa mila'}
                </button>
              ))}
            </div>

            <p className="mt-3 text-3xl font-bold text-navy">
              {manualDigits ? inr(parseInt(manualDigits, 10)) : '₹0'}
            </p>

            <div className="grid grid-cols-3 gap-2 mt-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Clear', '0', 'Del'].map((k) => (
                <button
                  key={k}
                  className={btn + ' h-14 text-xl'}
                  onClick={() =>
                    setManualDigits(
                      k === 'Clear'
                        ? ''
                        : k === 'Del'
                        ? manualDigits.slice(0, -1)
                        : (manualDigits + k).replace(/^0+/, '').slice(0, 7),
                    )
                  }
                >
                  {k}
                </button>
              ))}
            </div>

            <button className={btnP + ' w-full mt-3'} onClick={manualSubmit}>
              Aage badhein →
            </button>
          </section>
        )}
      </div>

      {/* ── Fixed mic button ── */}
      <div
        className="fixed bottom-0 inset-x-0 bg-white border-t-2 border-navy p-3"
        style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
      >
        <div className="mx-auto max-w-xl">
          <button
            disabled={busy}
            onClick={startListening}
            className={
              'w-full h-16 rounded flex items-center justify-center gap-3 text-xl font-bold text-white ' +
              (listening ? 'bg-red-700' : 'bg-navy')
            }
          >
            {listening ? <Square size={22} /> : <Mic size={24} />}
            {listening ? 'Sun raha hoon — rokne ke liye dabayein' : 'Bolna shuru karein'}
          </button>
        </div>
      </div>
    </div>
  )
}
