// A short two-note chime when the app hears "Hey IKEA" or a command (A2 finding 4: a tester tapped
// Voice twice because nothing told them it was listening). Web Audio, so there is no file to load;
// the context is created inside the start tap, which is what unlocks it on iOS.

type Ctx = AudioContext
let ctx: Ctx | null = null

/** Call inside a user gesture (the start tap). */
export function unlockChime() {
  if (ctx) return
  const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!C) return
  try {
    ctx = new C()
    void ctx.resume()
  } catch {
    ctx = null
  }
}

function note(freq: number, at: number, dur: number, gain: number) {
  if (!ctx) return
  const o = ctx.createOscillator()
  const g = ctx.createGain()
  o.type = 'sine'
  o.frequency.value = freq
  const t = ctx.currentTime + at
  g.gain.setValueAtTime(0, t)
  g.gain.linearRampToValueAtTime(gain, t + 0.015)
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
  o.connect(g).connect(ctx.destination)
  o.start(t)
  o.stop(t + dur + 0.02)
}

/** Rising two notes: heard you. */
export function chime() {
  if (!ctx) return
  if (ctx.state === 'suspended') void ctx.resume()
  note(880, 0, 0.18, 0.18)
  note(1320, 0.09, 0.22, 0.14)
}

/** One low note: didn't catch that. */
export function miss() {
  if (!ctx) return
  if (ctx.state === 'suspended') void ctx.resume()
  note(330, 0, 0.25, 0.12)
}
