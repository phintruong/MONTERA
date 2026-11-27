import type { Assembly, Part } from '../data/schema'

/**
 * Undo and recovery (A2 finding 3: people were stranded after undo, unsure they had to say "I'm done").
 * Undo is its own mode: the app always says which way it is going and names each transition.
 * Pure, so it runs under vitest. Ported from montera-mobile src/engine/build.ts.
 */

export interface UndoState {
  /** Steps still to take apart, in order. The head is on screen. */
  queue: number[]
  /** The step the user said went wrong. */
  target: number
  /** How many there were in total, for "2 of 3". */
  total: number
}

/**
 * Which steps to take apart, in order, to get back to `target`, starting from `current` (both 0-based,
 * `current` included: the user has started it).
 *
 * For this prototype that is every step from the current one back to the chosen one. A real build has
 * a dependency graph (a shelf can come off without the frame); replace this with a walk of that graph
 * once steps declare what they depend on.
 */
export function planUndo(current: number, target: number): number[] {
  if (target < 0 || target > current) return []
  const out: number[] = []
  for (let i = current; i >= target; i--) out.push(i)
  return out
}

export function startUndo(current: number, target: number): UndoState | null {
  const queue = planUndo(current, target)
  return queue.length ? { queue, target, total: queue.length } : null
}

/** Mark the head undone: the next undo state, or `done` with the step to rebuild from. */
export function advanceUndo(u: UndoState): { next: UndoState } | { done: number } {
  const queue = u.queue.slice(1)
  return queue.length ? { next: { ...u, queue } } : { done: u.target }
}

/** "Undoing step 3 · 2 of 3 to take apart" */
export function undoBanner(u: UndoState): string {
  const at = u.total - u.queue.length + 1
  return `Undoing step ${u.queue[0] + 1} · ${at} of ${u.total} to take apart`
}

/** The undo action bar names the transition, never "Done" or "Next". */
export function undoActionLabel(stepIndex: number): string {
  return stepIndex === 0 ? 'Step 1 undone, back to the start' : `Step ${stepIndex + 1} undone, back to step ${stepIndex}`
}

export const backOnTrack = (target: number) => `Back on track. Redo step ${target + 1}.`

const plural = (n: number, word: string) => (n === 1 || /s$/.test(word) ? word : `${word}s`)
const tag = (p: Part) => (p.letter ? ` (${p.letter})` : '')

/** "Take off: post (A) ×2, loose rod (B) ×2. Remove: 2 screws (D)." from what the step brought in. */
export function undoText(a: Assembly, stepIndex: number): string {
  const counts = new Map<string, number>()
  for (const inst of a.instances) {
    if (inst.enterStep === stepIndex) counts.set(inst.part, (counts.get(inst.part) ?? 0) + 1)
  }
  const parts: string[] = []
  const fittings: string[] = []
  for (const [id, n] of counts) {
    const p = a.parts[id]
    if (!p) continue
    const name = p.name.replace(/\s*\(.*\)$/, '').toLowerCase()
    if (p.hardware) fittings.push(`${n} ${plural(n, name)}${tag(p)}`)
    else parts.push(`${name}${tag(p)}${n > 1 ? ` ×${n}` : ''}`)
  }
  const out: string[] = []
  if (parts.length) out.push(`Take off: ${parts.join(', ')}.`)
  if (fittings.length) out.push(`Remove: ${fittings.join(', ')}.`)
  if (!out.length) {
    const t = a.steps[stepIndex].title
    out.push(`Reverse this step: ${t.charAt(0).toLowerCase()}${t.slice(1)}.`)
  }
  return out.join(' ')
}

/** A warning for steps that can damage the furniture when taken apart. */
export function undoCaution(a: Assembly, stepIndex: number): string | undefined {
  const step = a.steps[stepIndex]
  const shapes = new Set(step.tray.map((t) => a.parts[t.part]).filter((p) => p?.hardware).map((p) => p.shape))
  if (shapes.has('screw')) return 'Back the screw out slowly; the thread strips easily.'
  if (step.tray.some((t) => /dowel/i.test(a.parts[t.part]?.name ?? '')))
    return 'Pull dowels straight out. Twisting splits the wood.'
  return undefined
}

// ---------------------------------------------------------------------------------- parts bag

export interface BagRow {
  id: string
  part: Part
  /** Total in the box. */
  count: number
  /** Needed in the step on screen. */
  now: boolean
}

/**
 * What comes in the box, the current step's first, then lettered ones, then by name. Only parts a step
 * hands you (its tray) are listed: a ready-made shelf's rails and rods are part of the shelf, not loose.
 */
export function bagFor(a: Assembly, stepIndex: number): BagRow[] {
  const instances = new Map<string, number>()
  for (const inst of a.instances) instances.set(inst.part, (instances.get(inst.part) ?? 0) + 1)
  const traySum = new Map<string, number>()
  const trayMax = new Map<string, number>()
  for (const s of a.steps)
    for (const t of s.tray) {
      traySum.set(t.part, (traySum.get(t.part) ?? 0) + t.count)
      trayMax.set(t.part, Math.max(trayMax.get(t.part) ?? 0, t.count))
    }
  const now = new Set(a.steps[stepIndex].tray.map((t) => t.part))
  return [...traySum.keys()]
    .filter((id) => a.parts[id])
    .map((id) => {
      const part = a.parts[id]
      // Placed pieces count themselves. A part built from other pieces (a shelf, C) is handed out step by
      // step, so add its trays up; a tool (the Allen key) is the same one every time.
      const count = instances.get(id) || (part.letter ? traySum.get(id)! : trayMax.get(id)!)
      return { id, part, count, now: now.has(id) }
    })
    .sort(
      (x, y) =>
        Number(y.now) - Number(x.now) ||
        Number(!!y.part.letter) - Number(!!x.part.letter) ||
        (x.part.letter ?? '').localeCompare(y.part.letter ?? '') ||
        x.part.name.localeCompare(y.part.name),
    )
}

/** Fittings easy to mix up with this one: same shape, different length. */
export function lookalikes(a: Assembly, id: string): string[] {
  const p = a.parts[id]
  if (!p?.hardware) return []
  return Object.entries(a.parts)
    .filter(([k, q]) => k !== id && q.hardware && q.shape === p.shape && q.size[1] !== p.size[1])
    .map(([k]) => k)
}

/**
 * One line at the top of the parts bag answering "which screws?" for the step on screen
 * (interview task 2: stuck on step 2 with a bag of mixed screws).
 */
export function fittingsLine(a: Assembly, stepIndex: number): string {
  const tray = a.steps[stepIndex].tray.map((t) => ({ ...t, p: a.parts[t.part] })).filter((t) => t.p)
  const name = (t: { count: number; p: Part }) => `${t.count} ${plural(t.count, t.p.name.replace(/\s*\(.*\)$/, '').toLowerCase())}${tag(t.p)}`
  const fit = tray.filter((t) => t.p.hardware)
  if (fit.length) return `Step ${stepIndex + 1} uses ${fit.map(name).join(' and ')}. Tap it below to check its size.`
  const first = a.steps.findIndex((s, i) => i > stepIndex && s.tray.some((t) => a.parts[t.part]?.hardware))
  const what = tray.filter((t) => t.p.letter).map(name).join(' and ')
  const later = first >= 0 ? ` They come in at step ${first + 1}.` : ''
  return `No screws in step ${stepIndex + 1}${what ? `, only ${what}` : ''}.${later}`
}
