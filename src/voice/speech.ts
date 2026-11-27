// The app's own voice: pre-recorded ElevenLabs clips for the bundled guides (scripts/gen-voice.mjs),
// the browser's speechSynthesis for everything else (generated guides, answers, short replies).
import manifest from '../data/voice.json'

export interface VoiceManifest {
  clips: Record<string, { file: string; text: string }>
}

/** What is read out for a step. Keep in step with spokenText in scripts/gen-voice.mjs. */
export const spokenText = (step: { instruction: string; warning?: string }) =>
  (step.warning ? `${step.instruction} ${step.warning}` : step.instruction).trim()

/** Text -> clip URL. Keyed by the text itself, so the browser never has to hash (crypto.subtle needs https). */
export function clipIndex(m: VoiceManifest, base: string): Map<string, string> {
  return new Map(Object.values(m.clips).map((c) => [c.text, `${base}voice/${c.file}`]))
}

const clips = clipIndex(manifest, import.meta.env.BASE_URL)
export const clipFor = (text: string) => clips.get(text.trim())

// ---------- speech on/off (persisted) ----------
const SPEECH_KEY = 'ikea3d.speech'
let speechOn = (() => {
  try {
    return localStorage.getItem(SPEECH_KEY) !== 'off'
  } catch {
    return true
  }
})()
export const isSpeechOn = () => speechOn

// ---------- talking state, so the mic can stop listening to the app itself ----------
let talking = false
const listeners = new Set<(talking: boolean) => void>()
export const isTalking = () => talking
export function onTalking(cb: (talking: boolean) => void) {
  listeners.add(cb)
  return () => void listeners.delete(cb)
}
function setTalking(on: boolean) {
  if (on === talking) return
  talking = on
  for (const cb of listeners) cb(on)
}

// One element for every clip: iOS unlocks the element that played inside a tap, and later src
// changes on it may play without one.
let audio: HTMLAudioElement | null = null
let utterance: SpeechSynthesisUtterance | null = null
let turns = 0 // bumped by every say(), so a late failure of an old clip is ignored
const player = () => {
  if (!audio && typeof Audio !== 'undefined') {
    audio = new Audio()
    audio.preload = 'auto'
    // No onpause: hush() pauses the old clip, and its late pause event would end the new one.
    audio.onended = () => setTalking(false)
    audio.onerror = () => setTalking(false)
  }
  return audio
}
const synth = () => (typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null)

// ---------- pause / resume the read-aloud (the "Pause reading" button) ----------
let paused = false
const pauseListeners = new Set<(paused: boolean) => void>()
export const isPaused = () => paused
export function onPaused(cb: (paused: boolean) => void) {
  pauseListeners.add(cb)
  return () => void pauseListeners.delete(cb)
}
function setPaused(on: boolean) {
  if (on === paused) return
  paused = on
  for (const cb of pauseListeners) cb(on)
}

/** Pause what is being said, mid-sentence. The mic listens again while paused. */
export function pauseSpeech() {
  if (!talking) return
  if (audio && !audio.paused) audio.pause()
  else synth()?.pause()
  setPaused(true)
  setTalking(false)
}

/** Carry on from where it was paused. */
export function resumeSpeech() {
  if (!paused) return
  setPaused(false)
  setTalking(true)
  if (audio && audio.src && audio.paused && !audio.ended && audio.currentTime > 0) void audio.play().catch(() => setTalking(false))
  else if (synth()?.paused) synth()!.resume()
  else setTalking(false)
}

/** Stop whatever is being said. */
export function hush() {
  turns++
  setPaused(false)
  if (audio && !audio.paused) audio.pause()
  utterance = null
  synth()?.cancel()
  setTalking(false)
}

/** Called when a clip can't play (e.g. still locked); the caller logs it. */
let onFail: ((why: string) => void) | null = null
export const onSpeechFail = (cb: (why: string) => void) => {
  onFail = cb
}

function speakSynth(text: string) {
  const s = synth()
  if (!s) return
  const u = new SpeechSynthesisUtterance(text)
  u.rate = 1.05
  u.lang = 'en-US'
  // A cancelled utterance ends late, maybe after the next one started: only the current one counts.
  const done = () => utterance === u && setTalking(false)
  u.onend = done
  u.onerror = done
  utterance = u
  setTalking(true)
  s.speak(u)
}

/** Say a line, cutting off anything still playing. Clip if there is one, else the browser voice. */
export function say(text: string) {
  if (!speechOn || !text.trim()) return
  hush()
  const url = clipFor(text)
  const a = url ? player() : null
  if (!a || !url) return speakSynth(text)
  const turn = ++turns
  a.src = url
  setTalking(true)
  a.play().catch((err: unknown) => {
    // Cut off by the next line (a quick Next): that one is playing now.
    if (turn !== turns) return
    setTalking(false)
    onFail?.(err instanceof Error ? err.name : String(err))
    // Blocked (no tap yet) or missing file: say it with the browser voice instead.
    speakSynth(text)
  })
}

/**
 * Inside a tap: unlock audio for the rest of the session. A silent utterance wakes iOS's
 * speechSynthesis; the clip element is unlocked by the say() that follows in the same tap.
 */
export function unlockAudio() {
  const s = synth()
  if (s) {
    const u = new SpeechSynthesisUtterance(' ')
    u.volume = 0
    s.speak(u)
  }
  player()
}

export function setSpeechOn(on: boolean) {
  speechOn = on
  try {
    localStorage.setItem(SPEECH_KEY, on ? 'on' : 'off')
  } catch {
    // Private mode: the choice lasts this visit only.
  }
  if (!on) hush()
}
