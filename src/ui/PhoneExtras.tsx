import { useEffect, useState } from 'react'
import { assembly, useStore } from '../store'
import { bagFor, fittingsLine, lookalikes, undoActionLabel, undoBanner, undoCaution, undoText } from '../engine/undo'
import type { VoiceFeedback } from '../useGuide'
import { TrueSize } from './TrueSize'
import { IconBack, IconChevron, IconClose, IconUndo, IconWarning } from './icons'

// The hi-fi fixes from the A2 paper-prototype study (CSC318 S3a, slide 7), for the phone layout.
// Everything opens inside the step card or the top bar, never as a modal over Back/Next.

const heading = 'text-sm font-bold text-ink'
const row = 'flex min-h-11 w-full items-center gap-2.5 border-b border-hairline py-1.5 text-left text-sm active:bg-hover'

/** IMP-4: a large corner exit, never a small text link. */
function Exit({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-hairline active:bg-hover"
      onClick={onClick}
      aria-label={label}
    >
      <IconClose />
    </button>
  )
}

function Letter({ letter }: { letter?: string }) {
  if (!letter) return <span className="h-8 w-8 shrink-0" aria-hidden />
  return (
    <span className="flex h-8 min-w-8 shrink-0 items-center justify-center rounded-full bg-blue px-1.5 text-sm font-bold text-white">
      {letter}
    </span>
  )
}

// --------------------------------------------------------------------------- parts bag

/**
 * Fix 1 + 2: parts by letter (never a six-digit code), open from step 1, each fitting tappable through
 * to a 1:1 silhouette, and a side-by-side compare for look-alikes (the 20 vs 25 mm screw pick).
 */
export function PartsBag({ onCalibrate, onClose, initial }: { onCalibrate: () => void; onClose: () => void; initial?: string }) {
  const step = useStore((s) => s.step)
  const [open, setOpen] = useState<string | null>(initial ?? null)
  const rows = bagFor(assembly, step)

  if (open) return <OneToOne id={open} onBack={() => setOpen(null)} onCalibrate={onCalibrate} />

  return (
    <section aria-labelledby="bag-title">
      <div className="flex items-center justify-between">
        <h2 id="bag-title" className={heading}>
          Parts bag
        </h2>
        <Exit onClick={onClose} label="Close the parts bag" />
      </div>
      <p className="mt-1 mb-3 rounded-lg bg-blue/10 px-3 py-2 text-sm font-bold text-blue" role="note">
        {fittingsLine(assembly, step)}
      </p>
      <ul className="border-t border-hairline">
        {rows.map(({ id, part, count, now }) => {
          const tappable = part.hardware
          const body = (
            <>
              <span className="w-9 shrink-0 text-base font-bold tabular-nums">{count}×</span>
              <Letter letter={part.letter} />
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{part.name}</span>
                <span className="block text-sm text-ink-soft">
                  {now && <span className="font-bold text-blue">This step · </span>}
                  {part.hardware ? `${part.size[1]} mm` : `${Math.max(...part.size)} mm long`}
                </span>
              </span>
              {tappable && (
                <span className="shrink-0 text-ink" aria-hidden>
                  <IconChevron />
                </span>
              )}
            </>
          )
          return (
            <li key={id}>
              {tappable ? (
                <button className={row} onClick={() => setOpen(id)} aria-label={`${part.name}${part.letter ? ` ${part.letter}` : ''}: show actual size`}>
                  {body}
                </button>
              ) : (
                <div className={row.replace(' active:bg-hover', '')}>{body}</div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function OneToOne({ id, onBack, onCalibrate }: { id: string; onBack: () => void; onCalibrate: () => void }) {
  const calibrated = useStore((s) => s.pxPerMm !== null)
  const [compare, setCompare] = useState<string | null>(null)
  const part = assembly.parts[id]
  const others = lookalikes(assembly, id)
  const other = compare ? assembly.parts[compare] : null

  useEffect(() => {
    useStore.getState().record('part_view', { part: id })
  }, [id])

  return (
    <section aria-labelledby="one-title">
      <button className="-ml-2 inline-flex h-10 items-center gap-1 px-2 text-sm font-bold" onClick={onBack}>
        <IconBack /> Parts bag
      </button>
      <div className="mt-1 flex items-center gap-3">
        <Letter letter={part.letter} />
        <h2 id="one-title" className="text-base font-bold">
          {part.name} · {part.size[1]} mm
        </h2>
      </div>
      <p className="mt-2 text-sm">
        {calibrated ? 'Hold yours against the screen. It should match exactly.' : 'Not to scale yet. Set actual size to hold yours against it.'}
      </p>
      <div className="mt-3 flex flex-col gap-4 overflow-x-auto pb-2">
        <TrueSize part={part} />
        {other && (
          <>
            <TrueSize part={other} />
            <p className="text-sm font-bold">
              {part.letter ?? part.name} is {Math.abs(part.size[1] - other.size[1])} mm {part.size[1] > other.size[1] ? 'longer' : 'shorter'} than{' '}
              {other.letter ?? other.name}.
            </p>
          </>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-2">
        <button className="h-10 rounded-full border border-ink px-5 text-sm font-bold active:bg-hover" onClick={onCalibrate}>
          {calibrated ? 'Recalibrate' : 'Set actual size'}
        </button>
        {others.map((o) => (
          <button
            key={o}
            className={`h-10 rounded-full px-5 text-sm font-bold ${compare === o ? 'bg-ink text-white' : 'border border-ink active:bg-hover'}`}
            onClick={() => {
              const on = compare !== o
              setCompare(on ? o : null)
              if (on) useStore.getState().record('part_compare', { part: id, with: o })
            }}
            aria-pressed={compare === o}
          >
            Compare with {assembly.parts[o].letter ?? assembly.parts[o].name}
          </button>
        ))}
      </div>
    </section>
  )
}

// --------------------------------------------------------------------------- undo

/** Fix 3, first half: "Something's wrong" asks which step, then takes apart back to it. */
export function WhichStep({ onClose }: { onClose: () => void }) {
  const step = useStore((s) => s.step)
  const beginUndo = useStore((s) => s.beginUndo)
  return (
    <section aria-labelledby="which-title">
      <div className="flex items-center justify-between">
        <h2 id="which-title" className={heading}>
          Which step went wrong?
        </h2>
        <Exit onClick={onClose} label="Cancel, nothing went wrong" />
      </div>
      <p className="mt-1 text-sm text-ink-soft">We take it apart back to that step, one step at a time.</p>
      <ol className="mt-2 border-t border-hairline">
        {assembly.steps.slice(0, step + 1).map((s, i) => (
          <li key={s.id}>
            <button
              className={row}
              onClick={() => {
                onClose()
                beginUndo(i, 'button')
              }}
            >
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold ${i === step ? 'bg-yellow' : 'border border-ink'}`}>
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 text-sm">{s.title}</span>
              <IconChevron />
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

/** Fix 3, second half: undo mode. Its own look, a banner saying which way it goes, and a full-width bar naming the transition. */
export function UndoCard() {
  const u = useStore((s) => s.undo)
  const cancelUndo = useStore((s) => s.cancelUndo)
  const undoDone = useStore((s) => s.undoDone)
  if (!u) return null
  const head = u.queue[0]
  const caution = undoCaution(assembly, head)
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 bg-ink px-4 py-2 text-white" role="status">
        <IconUndo />
        <p className="min-w-0 flex-1 text-sm font-bold">{undoBanner(u)}</p>
        <button className="h-9 shrink-0 rounded-full border border-white px-3 text-sm font-bold" onClick={() => cancelUndo('button')}>
          Cancel
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-2">
        <UndoStrip />
        <p className="mt-2 text-sm text-ink-soft">
          Taking apart step {head + 1}: {assembly.steps[head].title.toLowerCase()}
        </p>
        <p className="mt-1 text-base leading-snug font-bold">{undoText(assembly, head)}</p>
        {caution && (
          <div className="mt-2 flex items-start gap-2 rounded-lg bg-yellow px-3 py-2" role="alert">
            <span className="shrink-0 scale-75">
              <IconWarning />
            </span>
            <p className="text-sm leading-snug font-bold">{caution}</p>
          </div>
        )}
        <p className="mt-2 mb-2 text-sm text-ink-soft">
          {u.queue.length > 1
            ? `Then step ${u.queue[1] + 1}. You rebuild from step ${u.target + 1}.`
            : `After this you rebuild step ${u.target + 1}.`}
        </p>
      </div>
      <div className="shrink-0 border-t border-hairline px-4 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button className="inline-flex h-11 w-full items-center justify-center rounded-full bg-blue px-4 text-sm font-bold text-white active:bg-blue-hover" onClick={() => undoDone('button')}>
          {undoActionLabel(head)}
        </button>
      </div>
    </div>
  )
}

/** F-05: every step as a dot. The ones being taken apart stand out, the rest are greyed out. */
function UndoStrip() {
  const u = useStore((s) => s.undo)
  if (!u) return null
  const head = u.queue[0]
  const left = new Set(u.queue)
  return (
    <ol className="flex flex-wrap items-center gap-1.5" aria-label="Steps">
      {assembly.steps.map((s, i) => {
        const cls =
          i === head
            ? 'bg-ink text-white'
            : i === u.target
              ? 'border-2 border-ink bg-yellow text-ink'
              : left.has(i)
                ? 'border border-ink text-ink'
                : 'border border-hairline text-hairline'
        const what = i === head ? 'taking apart now' : i === u.target ? 'rebuild from here' : left.has(i) ? 'to take apart' : i > head ? 'undone' : 'stays built'
        return (
          <li key={s.id} className={`flex h-8 min-w-8 items-center justify-center rounded-full px-1 text-sm font-bold ${cls}`} aria-label={`Step ${i + 1}: ${what}`}>
            {i + 1}
          </li>
        )
      })}
    </ol>
  )
}

/** "Back on track. Redo step 2." after the last undo, until the user moves on. */
export function Notice() {
  const notice = useStore((s) => s.notice)
  const step = useStore((s) => s.step)
  const clearNotice = useStore((s) => s.clearNotice)
  const [at] = useState(step)
  useEffect(() => {
    if (step !== at) clearNotice()
  }, [step, at, clearNotice])
  if (!notice) return null
  return (
    <div className="flex items-center gap-2 bg-yellow px-4 py-2" role="status">
      <p className="min-w-0 flex-1 text-sm font-bold">{notice}</p>
      <button className="flex h-9 w-9 shrink-0 items-center justify-center" onClick={clearNotice} aria-label="Dismiss">
        <IconClose />
      </button>
    </div>
  )
}

// --------------------------------------------------------------------------- settings

/** One row of the settings menu. `on` shows a switch state instead of a chevron. */
export interface MenuItem {
  label: string
  onClick: () => void
  on?: boolean
}

/**
 * Everything secondary lives here so the build screen stays simple: sound and voice switches, replay,
 * spread out, reset view, ask, actual size. Restart sits last, behind a two-step confirm (A2 F-08 / IMP-5).
 */
export function SettingsMenu({ onClose, items }: { onClose: () => void; items: MenuItem[] }) {
  const step = useStore((s) => s.step)
  const restart = useStore((s) => s.restart)
  const [confirm, setConfirm] = useState(false)
  return (
    <div className="max-h-[70dvh] overflow-y-auto border-b border-hairline bg-canvas px-4 pb-3" role="menu" aria-label="Settings">
      {confirm ? (
        <div className="flex flex-col gap-3 pt-3">
          <p className="text-sm font-bold">Restart this build?</p>
          <p className="text-sm">
            You are on step {step + 1} of {assembly.steps.length}. Restarting loses your place and your ticks.
          </p>
          <div className="flex gap-2">
            <button className="h-10 flex-1 rounded-full border border-ink text-sm font-bold active:bg-hover" onClick={() => setConfirm(false)}>
              Keep going
            </button>
            <button
              className="h-10 flex-1 rounded-full bg-red text-sm font-bold text-white"
              onClick={() => {
                restart('settings')
                onClose()
              }}
            >
              Restart
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col">
          {items.map((it) => (
            <button
              key={it.label}
              className={row}
              role={it.on === undefined ? 'menuitem' : 'menuitemcheckbox'}
              aria-checked={it.on}
              onClick={() => {
                it.onClick()
                if (it.on === undefined) onClose()
              }}
            >
              <span className="flex-1 text-sm">{it.label}</span>
              {it.on === undefined ? (
                <IconChevron />
              ) : (
                <span
                  className={`flex h-7 w-12 shrink-0 items-center rounded-full p-0.5 transition-colors ${it.on ? 'justify-end bg-blue' : 'justify-start bg-hairline'}`}
                  aria-hidden
                >
                  <span className="h-6 w-6 rounded-full bg-white" />
                </span>
              )}
            </button>
          ))}
          <button className={`${row} border-b-0`} role="menuitem" onClick={() => setConfirm(true)}>
            <span className="flex-1 text-sm text-red">Restart this build…</span>
            <IconChevron />
          </button>
        </div>
      )}
    </div>
  )
}

// --------------------------------------------------------------------------- voice

/**
 * Fix 5: always-on "Hey IKEA" with a visible state. Calm wave while listening, a lively one with the
 * caption when it hears you, the command echoed when it acts, a flat line when it didn't understand.
 */
export function VoiceBanner({
  listening,
  heard,
  feedback,
  micOn,
}: {
  listening: boolean
  heard: string
  feedback: VoiceFeedback
  micOn: boolean
}) {
  if (!micOn) return null
  const state = feedback?.kind === 'failed' ? 'failed' : feedback ? 'acting' : heard ? 'heard' : listening ? 'listening' : 'idle'
  const text =
    feedback?.text ?? (heard ? `“${heard}”` : listening ? 'Say “Hey IKEA, next step”' : 'Mic getting ready…')
  return (
    <div
      className={`flex max-w-full items-center gap-2 rounded-full py-1.5 pr-4 pl-3 text-sm font-bold ${
        state === 'failed' ? 'border border-red bg-red-tint text-red' : state === 'acting' ? 'bg-blue text-white' : 'bg-ink text-white'
      }`}
      role="status"
      aria-live="polite"
    >
      <Wave state={state} />
      <span className="truncate">{text}</span>
    </div>
  )
}

function Wave({ state }: { state: 'idle' | 'listening' | 'heard' | 'acting' | 'failed' }) {
  const bars = [0.5, 0.8, 1, 0.7, 0.45]
  const flat = state === 'failed' || state === 'idle'
  return (
    <span className="flex h-5 w-8 shrink-0 items-center gap-[3px]" aria-hidden>
      {bars.map((h, i) => (
        <span
          key={i}
          className={`w-[3px] rounded-full bg-current ${flat ? '' : state === 'listening' ? 'wave-calm' : 'wave-live'}`}
          style={{ height: flat ? 3 : `${h * 100}%`, animationDelay: `${i * 0.12}s` }}
        />
      ))}
    </span>
  )
}
