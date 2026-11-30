let voiceLoaded = false

function ensureVoice(u: SpeechSynthesisUtterance) {
  const v = speechSynthesis
    .getVoices()
    .find((x) => x.lang.replace('_', '-') === 'hi-IN')
  if (v) u.voice = v
}

/** Speaks text in Hindi. Resolves when done or after 20 s fallback. */
export function speak(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) { resolve(); return }
    try {
      speechSynthesis.cancel()
      const u = new SpeechSynthesisUtterance(text)
      u.lang = 'hi-IN'
      u.rate = 0.95
      if (voiceLoaded) {
        ensureVoice(u)
        u.onend = () => resolve()
        u.onerror = () => resolve()
        speechSynthesis.speak(u)
        setTimeout(resolve, 20000)
      } else {
        // Voices may not be loaded on first call
        const trySpeak = () => {
          voiceLoaded = true
          ensureVoice(u)
          u.onend = () => resolve()
          u.onerror = () => resolve()
          speechSynthesis.speak(u)
          setTimeout(resolve, 20000)
        }
        if (speechSynthesis.getVoices().length) {
          trySpeak()
        } else {
          speechSynthesis.onvoiceschanged = trySpeak
          setTimeout(trySpeak, 300)
        }
      }
    } catch { resolve() }
  })
}

export const cancelSpeech = (): void => {
  try { speechSynthesis.cancel() } catch { /* ignore */ }
}
