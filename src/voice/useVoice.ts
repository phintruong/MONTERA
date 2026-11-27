import { useCallback, useEffect, useRef, useState } from 'react'
import { parseCommand, type Command } from './commands'
import { isTalking, onTalking } from './speech'

// Minimal typing for the Web Speech API (Chrome ships it as webkitSpeechRecognition).
interface Recognition {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
  start(): void
  stop(): void
  abort(): void
}
type RecognitionCtor = new () => Recognition

const Ctor: RecognitionCtor | undefined =
  typeof window === 'undefined'
    ? undefined
    : ((window as unknown as { SpeechRecognition?: RecognitionCtor }).SpeechRecognition ??
      (window as unknown as { webkitSpeechRecognition?: RecognitionCtor }).webkitSpeechRecognition)

export const voiceSupported = !!Ctor

const MUTE_KEY = 'ikea3d.micMuted'
const readMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === '1'
  } catch {
    return false
  }
}

/** Delay before restarting after a session ends: at once after a healthy one, backing off after errors. */
export const restartDelay = (failures: number) => (failures === 0 ? 150 : Math.min(8000, 400 * 2 ** (failures - 1)))

/**
 * Always-on voice control. After arm() (the start tap) it listens continuously, restarting itself
 * when the browser ends a session, until muted. It stops while the app is talking, so it never
 * hears its own voice, and picks up again when the line ends.
 */
export function useVoice(onCommand: (cmd: Command, heard: string) => void, onError?: (error: string) => void) {
  const [muted, setMutedState] = useState(readMuted)
  const [armed, setArmed] = useState(false)
  const [listening, setListening] = useState(false)
  const [blocked, setBlocked] = useState(false)
  const [heard, setHeard] = useState('')
  const rec = useRef<Recognition | null>(null)
  const running = useRef(false) // start() called and no end yet
  const live = useRef(false) // the browser said it started: past any permission prompt
  const failures = useRef(0)
  const timer = useRef<number | undefined>(undefined)
  const want = useRef({ armed: false, muted, blocked: false })
  // iOS re-sends results it already gave (continuous mode), so each one is handled once:
  // by its index within a session, and by identical text within a couple of seconds.
  const seen = useRef(new Set<number>())
  const lastText = useRef({ text: '', at: 0 })
  const handler = useRef(onCommand)
  const errorHandler = useRef(onError)
  useEffect(() => {
    handler.current = onCommand
    errorHandler.current = onError
  }, [onCommand, onError])

  const wanted = () => voiceSupported && want.current.armed && !want.current.muted && !want.current.blocked && !isTalking()

  // Bring the recognizer in line with what's wanted. Safe to call any time, any number of times.
  const sync = useCallback(() => {
    window.clearTimeout(timer.current)
    const r = rec.current
    if (!r) return
    if (wanted() && !running.current) {
      try {
        r.start()
        running.current = true
      } catch {
        // Already started (the browser hasn't sent end yet): onend will call us again.
      }
    } else if (!wanted() && running.current && live.current) {
      // abort, not stop: drop what was half-heard, which may be the app's own voice. Not before
      // onstart, though: that could cancel the permission prompt. onstart comes back here.
      r.abort()
    }
  }, [])

  const ensureRecognizer = useCallback(() => {
    if (!Ctor || rec.current) return
    const r = new Ctor()
    r.continuous = true
    r.interimResults = false
    r.lang = 'en-US'
    r.onstart = () => {
      seen.current.clear()
      live.current = true
      setListening(true)
      if (!wanted()) sync()
    }
    r.onresult = (e) => {
      failures.current = 0
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (!e.results[i].isFinal || isTalking() || seen.current.has(i)) continue
        seen.current.add(i)
        const text = e.results[i][0].transcript.trim()
        if (!text) continue
        const now = Date.now()
        if (text.toLowerCase() === lastText.current.text && now - lastText.current.at < 2500) continue
        lastText.current = { text: text.toLowerCase(), at: now }
        setHeard(text)
        handler.current(parseCommand(text), text)
      }
    }
    r.onerror = (e) => {
      if (e.error === 'aborted' || e.error === 'no-speech') return
      errorHandler.current?.(e.error)
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        // Permission refused: retrying would only fail again. The mic button tries once more.
        want.current.blocked = true
        setBlocked(true)
      } else failures.current++
    }
    // Browsers end sessions after silence, on errors, and when we abort: restart while wanted.
    r.onend = () => {
      running.current = false
      live.current = false
      setListening(false)
      window.clearTimeout(timer.current)
      if (wanted()) timer.current = window.setTimeout(sync, restartDelay(failures.current))
    }
    rec.current = r
  }, [sync])

  /** The start tap: call from inside a user gesture, so the browser lets the mic start. */
  const arm = useCallback(() => {
    if (!voiceSupported) return
    ensureRecognizer()
    want.current.armed = true
    setArmed(true)
    // Start inside the tap even if the app is about to talk: that is when the browser asks for the mic.
    if (!want.current.muted && !want.current.blocked && rec.current && !running.current) {
      try {
        rec.current.start()
        running.current = true
      } catch {
        /* already started */
      }
    }
  }, [ensureRecognizer])

  const setMuted = useCallback(
    (m: boolean) => {
      want.current.muted = m
      setMutedState(m)
      try {
        localStorage.setItem(MUTE_KEY, m ? '1' : '0')
      } catch {
        // Private mode: the choice lasts this visit only.
      }
      if (!m) {
        // Unmuting is a tap: a fair moment to ask for a refused mic again.
        want.current.blocked = false
        setBlocked(false)
        failures.current = 0
        if (want.current.armed) ensureRecognizer()
      }
      sync()
    },
    [ensureRecognizer, sync],
  )

  // Pause while the app talks; resume shortly after it stops (a beat, so the tail isn't heard).
  useEffect(
    () =>
      onTalking((talking) => {
        window.clearTimeout(timer.current)
        if (talking) sync()
        else timer.current = window.setTimeout(sync, 250)
      }),
    [sync],
  )

  // A hedge for browsers that won't restart on their own (iOS may want a gesture): any tap retries.
  useEffect(() => {
    const kick = () => {
      if (wanted() && !running.current) sync()
    }
    window.addEventListener('pointerdown', kick)
    return () => window.removeEventListener('pointerdown', kick)
  }, [sync])

  useEffect(
    () => () => {
      window.clearTimeout(timer.current)
      want.current.armed = false
      rec.current?.abort()
    },
    [],
  )

  return { supported: voiceSupported, armed, muted, blocked, listening, heard, arm, setMuted }
}
