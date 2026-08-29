/**
 * Thin wrapper over the browser's own speech recognition (Web Speech API).
 *
 * Free and device/browser-native — no API key, no per-minute billing, no audio ever sent
 * anywhere by us. Chrome on Android supports it; some browsers do not, and the app must
 * simply say so and carry on: voice is an input shortcut, never a requirement.
 */

interface RecognitionAlternative {
  transcript: string
}
interface RecognitionResult {
  0: RecognitionAlternative
  isFinal: boolean
  length: number
}
interface RecognitionEvent {
  resultIndex: number
  results: { length: number; [index: number]: RecognitionResult }
}
interface RecognitionErrorEvent {
  error: string
}
interface RecognitionLike {
  lang: string
  continuous: boolean
  interimResults: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onresult: ((e: RecognitionEvent) => void) | null
  onerror: ((e: RecognitionErrorEvent) => void) | null
  onend: (() => void) | null
  onstart: (() => void) | null
}

type RecognitionCtor = new () => RecognitionLike

function ctor(): RecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

export const isVoiceSupported = (): boolean => ctor() !== null

export type VoiceError = 'no-speech' | 'not-allowed' | 'network' | 'unsupported' | 'other'

export interface ListenHandlers {
  lang: 'hi' | 'en'
  onPartial?: (text: string) => void
  onFinal: (text: string) => void
  onError: (error: VoiceError) => void
  onEnd?: () => void
}

export interface VoiceSession {
  stop: () => void
}

export function listen(handlers: ListenHandlers): VoiceSession {
  const Ctor = ctor()
  if (!Ctor) {
    handlers.onError('unsupported')
    return { stop: () => {} }
  }

  const recognition = new Ctor()
  // hi-IN copes with Hinglish better than en-IN does: shopkeepers mix scripts mid-sentence.
  recognition.lang = handlers.lang === 'hi' ? 'hi-IN' : 'en-IN'
  recognition.continuous = false
  recognition.interimResults = true
  recognition.maxAlternatives = 1

  let finalText = ''
  let stopped = false

  recognition.onresult = (event) => {
    let interim = ''
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i]
      const text = result[0]?.transcript ?? ''
      if (result.isFinal) finalText += text
      else interim += text
    }
    if (interim) handlers.onPartial?.(finalText + interim)
    else if (finalText) handlers.onPartial?.(finalText)
  }

  recognition.onerror = (event) => {
    const map: Record<string, VoiceError> = {
      'no-speech': 'no-speech',
      'not-allowed': 'not-allowed',
      'service-not-allowed': 'not-allowed',
      network: 'network',
    }
    handlers.onError(map[event.error] ?? 'other')
  }

  recognition.onend = () => {
    handlers.onEnd?.()
    if (!stopped && finalText.trim()) handlers.onFinal(finalText.trim())
    else if (!stopped && !finalText.trim()) handlers.onError('no-speech')
  }

  try {
    recognition.start()
  } catch {
    handlers.onError('other')
  }

  return {
    stop: () => {
      stopped = true
      try {
        recognition.abort()
      } catch {
        // already stopped
      }
    },
  }
}
