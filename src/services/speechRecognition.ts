export const sttSupported = (): boolean =>
  !!(
    (window as unknown as Record<string, unknown>).SpeechRecognition ||
    (window as unknown as Record<string, unknown>).webkitSpeechRecognition
  )

export interface Handlers {
  onInterim: (t: string) => void
  onFinal: (t: string) => void
  onError: (e: string) => void
  onEnd: () => void
}

/** Stops ~1.2 s after speech ends; fires no-speech after 6 s of silence. Returns a stop function. */
// Extend window type to avoid TypeScript errors on vendor prefixed API
interface SpeechRecognitionEvent extends Event {
  results: SpeechRecognitionResultList
}
interface SpeechRecognitionErrorEvent extends Event {
  error: string
}
interface SpeechRecognitionInstance {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  onresult: ((e: SpeechRecognitionEvent) => void) | null
  onerror: ((e: SpeechRecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
  abort(): void
}

export function listen(lang: string, h: Handlers): () => void {
  const Win = window as unknown as Record<string, unknown>
  const SR = (Win.SpeechRecognition || Win.webkitSpeechRecognition) as new () => SpeechRecognitionInstance

  const r = new SR()
  r.lang = lang
  r.interimResults = true
  r.continuous = false
  r.maxAlternatives = 1

  let silence: ReturnType<typeof setTimeout> | undefined
  let noSpeechTimer: ReturnType<typeof setTimeout> | undefined
  let done = false
  let got = false
  let last = ''

  const clr = () => {
    clearTimeout(silence)
    clearTimeout(noSpeechTimer)
  }

  noSpeechTimer = setTimeout(() => {
    if (!got && !done) {
      done = true
      try { r.abort() } catch { /* ignore */ }
      h.onError('no-speech')
    }
  }, 6000)

  r.onresult = (e: SpeechRecognitionEvent) => {
    got = true
    clr()
    let t = ''
    let isFinal = false
    for (let i = 0; i < e.results.length; i++) {
      t += e.results[i][0].transcript
      if (e.results[i].isFinal) isFinal = true
    }
    last = t
    h.onInterim(t)
    if (isFinal && !done) {
      done = true
      h.onFinal(t)
    } else {
      silence = setTimeout(() => {
        try { r.stop() } catch { /* ignore */ }
      }, 1200)
    }
  }

  r.onerror = (e: SpeechRecognitionErrorEvent) => {
    clr()
    if (!done && e.error !== 'aborted') {
      done = true
      h.onError(e.error)
    }
  }

  r.onend = () => {
    clr()
    if (!done) {
      done = true
      if (got && last) h.onFinal(last)
      else h.onError('no-speech')
    }
    h.onEnd()
  }

  try { r.start() } catch { h.onError('start-failed') }

  return () => { try { r.stop() } catch { /* ignore */ } }
}
