import { useCallback, useEffect, useRef, useState } from 'react'
import { assembly, useStore } from './store'
import { ask, type Answer } from './ask/ask'
import { useVoice } from './voice/useVoice'
import { hush, isSpeechOn, onSpeechFail, say as speak, setSpeechOn, spokenText, unlockAudio } from './voice/speech'
import { useStepBuzz, useWakeLock } from './ui/mobile'
import { hasWake, type Command } from './voice/commands'
import { chime, miss, unlockChime } from './voice/chime'
import { undoCaution, undoText } from './engine/undo'

export type ShownAnswer = Answer & { question: string; step: number }

/** What the voice banner shows after the mic heard something. Listening is the resting state. */
export type VoiceFeedback = { kind: 'wake' | 'acting' | 'failed'; text: string; at: number } | null

/** Panels a voice command can open on the phone layout. */
export type Panel = 'parts' | 'undo'

const ECHO: Partial<Record<Command['type'], string>> = {
  next: 'Next step',
  back: 'Previous step',
  replay: 'Showing this step again',
  done: 'Checked',
  explode: 'Spreading out the parts',
  pause: 'Paused',
  undo: 'Something’s wrong: which step?',
  parts: 'Opening the parts bag',
  ask: 'Looking that up',
}

/**
 * Everything the desktop and phone layouts share: asking, voice commands, reading steps aloud,
 * the sound/mic toggles, the start tap and the keyboard. `onWantDetails` fires when something
 * the step panel shows needs to be seen (an answer arrived, or Next is waiting on the checks).
 */
export function useGuide(onWantDetails: () => void, onPanel?: (p: Panel) => void) {
  const [pending, setPending] = useState(false)
  const [feedback, setFeedback] = useState<VoiceFeedback>(null)
  const feedbackTimer = useRef<number | undefined>(undefined)
  const lastMiss = useRef(0)
  const showFeedback = useCallback((f: NonNullable<VoiceFeedback>) => {
    setFeedback(f)
    window.clearTimeout(feedbackTimer.current)
    feedbackTimer.current = window.setTimeout(() => setFeedback(null), f.kind === 'wake' ? 6000 : 2600)
  }, [])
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
      st.record('voice', { heard, command: cmd.type, wake: hasWake(heard) })
      if (cmd.type === 'unknown') {
        // Speech not aimed at the app (talking to someone, noise, half a sentence) is ignored quietly.
        // Only "Hey IKEA" followed by something it can't use gets the "didn't catch that" tone, and that
        // tone plays at most once every few seconds (testers heard it ring over and over).
        if (!hasWake(heard)) {
          // not for us: no sound, no banner
        } else if (heard.trim().split(/\s+/).length <= 3) {
          // Just "Hey IKEA": awake, waiting for the command.
          chime()
          showFeedback({ kind: 'wake', text: 'Listening… say “next”, “back” or “I made a mistake”', at: Date.now() })
        } else {
          const now = Date.now()
          if (now - lastMiss.current > 5000) {
            lastMiss.current = now
            miss()
          }
          showFeedback({ kind: 'failed', text: 'Didn’t catch that. Tap Next or try again.', at: now })
        }
      } else {
        chime()
        const echo = st.undo && (cmd.type === 'next' || cmd.type === 'done') ? 'Step undone' : ECHO[cmd.type]
        if (echo) showFeedback({ kind: 'acting', text: echo, at: Date.now() })
      }
      switch (cmd.type) {
        case 'undo':
          onPanel?.('undo')
          break
        case 'parts':
          onPanel?.('parts')
          break
        case 'next':
          if (!st.next('voice')) {
            const last = st.step === assembly.steps.length - 1
            if (last) speak('That was the last step. Nice work.')
          }
          break
        case 'back':
          st.back('voice')
          break
        case 'replay':
          st.replay('voice')
          break
        case 'done':
          if (st.undo) {
            st.undoDone('voice')
            break
          }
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
    [runAsk, onPanel, showFeedback],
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
      unlockChime()
      speak(spokenText(assembly.steps[st.step]))
      unlockAudio()
      st.record('voice_start', { how, speech: isSpeechOn(), mic: voice.supported && !voice.muted })
    },
    [voice],
  )
  // Any first tap, click or key starts it. "click" (not pointerdown) because iOS only counts a finished tap as a gesture.
  useEffect(() => {
    if (started) return
    const onFirst = (e: Event) => {
      // The mic button starts voice itself; counting its tap here too would turn voice on and then
      // straight off again (its own handler would see voice already on and toggle it).
      if (e.target instanceof Element && e.target.closest('[data-voice-toggle]')) return
      begin('first_input')
    }
    window.addEventListener('click', onFirst, { capture: true })
    window.addEventListener('keydown', onFirst)
    return () => {
      window.removeEventListener('click', onFirst, { capture: true })
      window.removeEventListener('keydown', onFirst)
    }
  }, [started, begin])

  // Read each step out as it's entered, and again on replay ("again").
  useEffect(() => {
    if (!started) return
    return useStore.subscribe((s, prev) => {
      if (s.step === prev.step && s.replayNonce === prev.replayNonce && s.undo === prev.undo) return
      if (s.undo) {
        const caution = undoCaution(assembly, s.step)
        speak(`Undo step ${s.step + 1}. ${undoText(assembly, s.step)}${caution ? ` ${caution}` : ''}`)
      } else if (prev.undo && s.notice) speak(`${s.notice} ${spokenText(assembly.steps[s.step])}`)
      else if (s.step !== prev.step || s.replayNonce !== prev.replayNonce) speak(spokenText(assembly.steps[s.step]))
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

  return { runAsk, pending, answer, voice, speechOn, toggleSpeech, toggleMic, micOn, started, begin, feedback }
}

/** Phones get their own layout, chosen once at load. `?ui=mobile` / `?ui=desktop` forces one (for testing). */
export function isPhone(): boolean {
  const forced = new URLSearchParams(location.search).get('ui')
  if (forced === 'mobile') return true
  if (forced === 'desktop') return false
  return matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600
}
