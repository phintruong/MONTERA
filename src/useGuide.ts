import { useCallback, useEffect, useRef, useState } from 'react'
import { assembly, useStore } from './store'
import { ask, type Answer } from './ask/ask'
import { useVoice } from './voice/useVoice'
import { hush, isSpeechOn, onSpeechFail, say as speak, setSpeechOn, spokenText, unlockAudio } from './voice/speech'
import { useStepBuzz, useWakeLock } from './ui/mobile'
import type { Command } from './voice/commands'

export type ShownAnswer = Answer & { question: string; step: number }

/**
 * Everything the desktop and phone layouts share: asking, voice commands, reading steps aloud,
 * the sound/mic toggles, the start tap and the keyboard. `onWantDetails` fires when something
 * the step panel shows needs to be seen (an answer arrived, or Next is waiting on the checks).
 */
export function useGuide(onWantDetails: () => void) {
  const [pending, setPending] = useState(false)
  const [answer, setAnswer] = useState<ShownAnswer | null>(null)

  const runAsk = useCallback(
    async (question: string, how: 'text' | 'voice') => {
      const st = useStore.getState()
      setPending(true)
      const a = await ask(st.step, question)
      setPending(false)
      setAnswer({ ...a, question, step: st.step })
      onWantDetails()
      st.record('question', { question, how, source: a.source, answer: a.text })
      speak(a.text)
    },
    [onWantDetails],
  )

  const onCommand = useCallback(
    (cmd: Command, heard: string) => {
      const st = useStore.getState()
      st.record('voice', { heard, command: cmd.type })
      switch (cmd.type) {
        case 'next':
          if (!st.next('voice')) {
            const last = st.step === assembly.steps.length - 1
            speak(last ? 'That was the last step. Nice work.' : 'Check the list first, then say next again.')
          }
          break
        case 'back':
          st.back('voice')
          break
        case 'replay':
          st.replay('voice')
          break
        case 'done':
          st.checkAll('voice')
          speak('Checked. Say next when ready.')
          break
        case 'explode':
          st.toggleExplode('voice')
          break
        case 'pause':
          hush()
          if (st.playing) st.togglePlay()
          break
        case 'ask':
          void runAsk(cmd.text, 'voice')
          break
        case 'unknown':
          st.record('voice_miss', { heard })
          break
      }
    },
    [runAsk],
  )
  useEffect(
    () => useStore.subscribe((s, prev) => s.nudged !== null && prev.nudged === null && onWantDetails()),
    [onWantDetails],
  )
  const onMicError = useCallback((error: string) => useStore.getState().record('mic_error', { error }), [])
  const voice = useVoice(onCommand, onMicError)
  const [speechOn, setSpeechOnState] = useState(isSpeechOn)
  const [started, setStarted] = useState(false)
  // A ref as well: the first tap reaches both the window listener and the button it landed on.
  const startedRef = useRef(false)

  // The tap that turns sound and voice on. Everything here must run inside the gesture.
  const begin = useCallback(
    (how: string) => {
      if (startedRef.current) return
      startedRef.current = true
      const st = useStore.getState()
      setStarted(true)
      voice.arm()
      speak(spokenText(assembly.steps[st.step]))
      unlockAudio()
      st.record('voice_start', { how, speech: isSpeechOn(), mic: voice.supported && !voice.muted })
    },
    [voice],
  )
  // Any first tap, click or key starts it. "click" (not pointerdown) because iOS only counts a finished tap as a gesture.
  useEffect(() => {
    if (started) return
    const onFirst = () => begin('first_input')
    window.addEventListener('click', onFirst, { once: true, capture: true })
    window.addEventListener('keydown', onFirst, { once: true })
    return () => {
      window.removeEventListener('click', onFirst, { capture: true })
      window.removeEventListener('keydown', onFirst)
    }
  }, [started, begin])

  // Read each step out as it's entered, and again on replay ("again").
  useEffect(() => {
    if (!started) return
    return useStore.subscribe((s, prev) => {
      if (s.step !== prev.step || s.replayNonce !== prev.replayNonce) speak(spokenText(assembly.steps[s.step]))
    })
  }, [started])
  useEffect(() => onSpeechFail((why) => useStore.getState().record('speech_error', { error: why })), [])

  const toggleSpeech = () => {
    const on = !speechOn
    setSpeechOn(on)
    setSpeechOnState(on)
    const st = useStore.getState()
    st.record('speech_toggle', { on, how: 'button' })
    // Turning it back on reads the current step, so you hear that it works.
    if (on && started) speak(spokenText(assembly.steps[st.step]))
  }
  const toggleMic = () => {
    const on = voice.muted || voice.blocked
    voice.setMuted(!on)
    useStore.getState().record('mic_toggle', { on, how: 'button' })
  }
  const micOn = !voice.muted && !voice.blocked
  useWakeLock()
  useStepBuzz()

  // Keyboard: arrows, space, R, E.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement && e.target.type !== 'range' && e.target.type !== 'checkbox') return
      const st = useStore.getState()
      if (e.key === 'ArrowRight') st.next('key')
      else if (e.key === 'ArrowLeft') st.back('key')
      else if (e.key === ' ') {
        e.preventDefault()
        st.togglePlay()
      } else if (e.key === 'r' || e.key === 'R') st.replay('key')
      else if (e.key === 'e' || e.key === 'E') st.toggleExplode('key')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return { runAsk, pending, answer, voice, speechOn, toggleSpeech, toggleMic, micOn, started, begin }
}

/** Phones get their own layout, chosen once at load. `?ui=mobile` / `?ui=desktop` forces one (for testing). */
export function isPhone(): boolean {
  const forced = new URLSearchParams(location.search).get('ui')
  if (forced === 'mobile') return true
  if (forced === 'desktop') return false
  return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600
}
